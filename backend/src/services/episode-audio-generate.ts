import { randomUUID } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { db, schema } from '../db/index.js'
import { checkFfmpegSuite, ffmpeg } from '../utils/ffmpeg.js'
import { probeMedia, resolveMediaAbsPath } from './ffmpeg-audio-mix.js'
import { callSoundEffects, callTextToDialogue, getElevenLabsSettings, transcribeDialogue, withElevenLabsKeys } from './elevenlabs.js'
import { isSilentSoundEffect } from '../../../shared/video-audio.mjs'
import { planShotAudio } from './shot-audio.js'
import { detectSilences } from './audio-chunking.js'
import { alignEpisodeDialogue, findDialogueCut, type TimedTurn } from './episode-dialogue-alignment.js'
import { getContentLanguage } from './app-settings.js'
import { cutWav, episodeAudioState, getEpisodeAudioRevision, lockEpisodeAudio } from './episode-audio.js'

const { episodes, storyboards } = schema

/** Durasi senyap untuk shot visual/tanpa dialog (bila storyboard belum punya durasi). */
const SILENT_DEFAULT_MS = 2000

const active = new Set<number>()

interface Segment {
  shotId: number
  /** Durasi segmen dalam milidetik (exact untuk pembentukan WAV). */
  durationMs: number
  /** File WAV segmen siap dirangkai. */
  file: string
}

function probeDurationMs(file: string): Promise<number> {
  return probeMedia(file).then(media => {
    if (!media.hasAudio || !media.duration) throw new Error('Hasil audio tidak dapat dibaca.')
    return Math.floor(media.duration * 1000 + 0.001)
  })
}

/** WAV senyap 48kHz stereo 16-bit, durasi pasti (dipakai untuk shot tanpa dialog). */
async function writeSilenceWav(file: string, durationMs: number) {
  const sampleRate = 48000
  const channels = 2
  const bytesPerSample = 2
  const samples = Math.max(1, Math.round((durationMs / 1000) * sampleRate))
  const dataSize = samples * channels * bytesPerSample
  const buffer = Buffer.alloc(44 + dataSize)
  buffer.write('RIFF', 0, 'ascii')
  buffer.writeUInt32LE(36 + dataSize, 4)
  buffer.write('WAVE', 8, 'ascii')
  buffer.write('fmt ', 12, 'ascii')
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * channels * bytesPerSample, 28)
  buffer.writeUInt16LE(channels * bytesPerSample, 32)
  buffer.writeUInt16LE(bytesPerSample * 8, 34)
  buffer.write('data', 36, 'ascii')
  buffer.writeUInt32LE(dataSize, 40)
  await fs.writeFile(file, buffer)
}

/** Rangkai semua segmen (tiap segmen dipangkas/dipanjangkan ke durasinya) menjadi satu WAV. */
function concatSegmentsToWav(segments: Segment[], outputAbs: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = ffmpeg()
    const parts: string[] = []
    segments.forEach((segment, index) => {
      cmd.input(segment.file)
      const dur = (segment.durationMs / 1000).toFixed(6)
      parts.push(
        `[${index}:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,apad,atrim=duration=${dur},asetpts=PTS-STARTPTS[ain${index}]`,
      )
    })
    const concatIn = segments.map((_, index) => `[ain${index}]`).join('')
    parts.push(`${concatIn}concat=n=${segments.length}:v=0:a=1[aout]`)
    cmd.complexFilter(parts)
    cmd.outputOptions(['-map', '[aout]', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2'])
    cmd.output(outputAbs).on('end', () => resolve()).on('error', reject).run()
  })
}

/** Campur trek dialog dan SFX (ducking SFX terhadap dialog) menjadi satu file audio per shot. */
function mixShotSegment(params: { dialogue: string | null; sfx: string | null; output: string }): Promise<void> {
  const hasDialogue = Boolean(params.dialogue)
  const hasSfx = Boolean(params.sfx)
  return new Promise((resolve, reject) => {
    const cmd = ffmpeg()
    if (params.dialogue) cmd.input(params.dialogue)
    if (params.sfx) cmd.input(params.sfx)
    const filters: string[] = []
    if (hasDialogue) filters.push('[0:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo[dlg]')
    if (hasSfx) filters.push(`[${hasDialogue ? 1 : 0}:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,volume=0.45[sfx]`)
    if (hasDialogue && hasSfx) {
      filters.push('[dlg]asplit=2[dlg_main][dlg_sc]')
      filters.push('[sfx][dlg_sc]sidechaincompress=threshold=0.03:ratio=4:attack=120:release=400[sfx_ducked]')
      filters.push('[dlg_main][sfx_ducked]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
    } else if (hasDialogue) {
      filters.push('[dlg]loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
    } else {
      filters.push('[sfx]loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
    }
    cmd.complexFilter(filters)
    cmd.outputOptions(['-map', '[aout]', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2'])
    cmd.output(params.output).on('end', () => resolve()).on('error', reject).run()
  })
}

async function measureDialogue(file: string, lines: string[], durationMs: number, language: string) {
  const blob = await openAsBlob(file, { type: 'audio/wav' })
  const words = await withElevenLabsKeys(key => transcribeDialogue(blob, 'dialog.wav', key, language))
  return alignEpisodeDialogue(lines, words, durationMs, language)
}

function mapShotTurns(shots: Array<{ lines: string[] }>, turns: TimedTurn[]) {
  let cursor = 0
  return shots.map(shot => {
    const start = cursor
    cursor += shot.lines.length
    return turns.slice(start, cursor)
  })
}

function requireIdle(episodeId: number) {
  if (active.has(episodeId)) throw new HTTPException(409, { message: 'Audio Induk episode ini sedang diproses. Tunggu sampai selesai.' })
}

export async function verifyEpisodeAudioMaster(episodeId: number, version: string) {
  requireIdle(episodeId)
  const state = episodeAudioState(episodeId)
  if (state.version !== version || !state.revision || state.stale) {
    throw new HTTPException(409, { message: 'Muat ulang atau kunci kembali Audio Induk sebelum memverifikasi waktu.' })
  }
  const { revision, shots } = state
  const lines = shots.flatMap(shot => shot.lines)
  if (!lines.length) return state
  active.add(episodeId)
  try {
    const file = resolveMediaAbsPath(revision.audioUrl)
    const { turns } = await measureDialogue(file, lines, revision.durationMs, await getContentLanguage())
    const byShot = mapShotTurns(shots, turns)
    return await lockEpisodeAudio(episodeId, {
      version, audioUrl: revision.audioUrl, audioName: revision.audioName,
      shots: revision.timeline.map((shot, index) => ({ ...shot, turns: byShot[index] })),
    })
  } finally {
    active.delete(episodeId)
  }
}

export async function generateEpisodeAudioMaster(episodeId: number, options: { includeSfx?: boolean } = {}) {
  const includeSfx = options.includeSfx ?? true
  if (!Number.isSafeInteger(episodeId) || episodeId <= 0) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  requireIdle(episodeId)
  const episode = db.select().from(episodes).where(and(eq(episodes.id, episodeId), isNull(episodes.deletedAt))).get()
  if (!episode) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  if (episode.audioMode === 'native') throw new HTTPException(400, { message: 'Pilih mode audio terpisah untuk memakai Audio Induk.' })
  if (getEpisodeAudioRevision(episodeId)) throw new HTTPException(409, { message: 'Lepas kunci Audio Induk sebelum membuat ulang dengan AI.' })
  if (!getElevenLabsSettings().configured) throw new Error('Simpan API key ElevenLabs pada pengaturan suara terlebih dahulu.')

  const shots = db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
  if (!shots.length) throw new Error('Buat storyboard terlebih dahulu sebelum membuat Audio Induk.')

  const initial = episodeAudioState(episodeId)
  const lines = initial.shots.flatMap(shot => shot.lines)
  active.add(episodeId)
  let tmpDir: string | undefined
  let masterAbs: string | undefined
  try {
    const suite = await checkFfmpegSuite()
    if (!suite.ffmpeg || !suite.ffprobe) throw new Error('Audio Induk memerlukan FFmpeg dan FFprobe.')
    const temp = tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-induk-'))
    const language = await getContentLanguage()
    const spokenShots = initial.shots.filter(shot => shot.lines.length)
    const sources = new Map<number, { startMs: number; endMs: number }>()
    let takeWav = ''
    if (spokenShots.length) {
      const plans: Array<Awaited<ReturnType<typeof planShotAudio>>> = []
      for (const shot of spokenShots) plans.push(await planShotAudio(shot.id))
      const inputs = plans.flatMap(plan => plan.payload.inputs)
      if (inputs.reduce((sum, input) => sum + input.text.length, 0) > 2000 ||
        new Set(inputs.map(input => input.voice_id)).size > 10) {
        throw new Error('Satu take ElevenLabs mendukung hingga 2.000 karakter dan 10 suara. Bagi episode atau unggah satu take yang sudah direkam.')
      }
      if (episodeAudioState(episodeId).version !== initial.version) {
        throw new HTTPException(409, { message: 'Storyboard berubah. Muat ulang sebelum membuat Audio Induk.' })
      }
      const { audio } = await withElevenLabsKeys(key => callTextToDialogue({ ...plans[0].payload, inputs }, key))
      const takeMp3 = path.join(temp, 'take.mp3')
      takeWav = path.join(temp, 'take.wav')
      await fs.writeFile(takeMp3, audio)
      await new Promise<void>((resolve, reject) => {
        ffmpeg(takeMp3).noVideo().audioCodec('pcm_s16le').audioFrequency(48000).audioChannels(2)
          .output(takeWav).on('end', () => resolve()).on('error', reject).run()
      })
      const duration = await probeDurationMs(takeWav)
      const { turns, events } = await measureDialogue(takeWav, lines, duration, language)
      const silences = await detectSilences(takeWav, 0.04)
      const speech = mapShotTurns(spokenShots, turns)
      let startMs = 0
      for (const [index, shot] of spokenShots.entries()) {
        const following = speech[index + 1]
        const endMs = following ? findDialogueCut(speech[index][speech[index].length - 1], following[0], silences, events) : duration
        if (endMs === undefined) {
          throw new Error(`Tidak ditemukan jeda hening antara shot ${shot.number} dan ${spokenShots[index + 1].number}. Buat take dengan jeda yang lebih jelas.`)
        }
        sources.set(shot.id, { startMs, endMs })
        startMs = endMs
      }
    }

    const segments: Segment[] = []
    for (const shot of shots) {
      const soundEffect = (shot.soundEffect ?? '').trim()
      const wantsSfx = includeSfx && !isSilentSoundEffect(soundEffect) && soundEffect.length > 0
      const source = sources.get(shot.id)
      let dialogueFile: string | null = null
      let durationMs = Number(shot.duration) > 0 ? Math.round(Number(shot.duration) * 1000) : SILENT_DEFAULT_MS
      if (source) {
        dialogueFile = path.join(temp, `shot-${shot.id}-dlg.wav`)
        await cutWav(takeWav, dialogueFile, source.startMs, source.endMs)
        durationMs = source.endMs - source.startMs
      }

      // 2) SFX (bila ada cue efek suara non-hening).
      let sfxFile: string | null = null
      if (wantsSfx) {
        // ElevenLabs menolak prompt di atas 450 karakter; sisakan ruang untuk instruksi tetap.
        const prefix = 'Create environmental ambience and Foley based on this storyboard. Exclude speech and music. '
        const prompt = `${prefix}${soundEffect.slice(0, 450 - prefix.length)}`
        const sfx = await withElevenLabsKeys(key => callSoundEffects(prompt, Math.max(0.5, durationMs / 1000), key))
        sfxFile = path.join(temp, `shot-${shot.id}-sfx.mp3`)
        await fs.writeFile(sfxFile, sfx)
      }

      // 3) Campur dialog + SFX menjadi satu segmen (atau senyap bila keduanya kosong).
      if (!dialogueFile && !sfxFile) {
        const file = path.join(temp, `silence-${shot.id}.wav`)
        await writeSilenceWav(file, durationMs)
        segments.push({ shotId: shot.id, durationMs, file })
        continue
      }
      const file = path.join(temp, `shot-${shot.id}.wav`)
      await mixShotSegment({ dialogue: dialogueFile, sfx: sfxFile, output: file })
      segments.push({ shotId: shot.id, durationMs, file })
    }

    // Tulis WAV induk ke lokasi upload agar lolos validasi lockEpisodeAudio.
    const masterUrl = `static/uploads/${randomUUID()}.wav`
    masterAbs = resolveMediaAbsPath(masterUrl)
    await fs.mkdir(path.dirname(masterAbs), { recursive: true })
    await concatSegmentsToWav(segments, masterAbs)
    const masterMs = await probeDurationMs(masterAbs)

    // Measure the final WAV with its inserted visual pauses and mixed sound effects.
    const finalTurns = lines.length ? (await measureDialogue(masterAbs, lines, masterMs, language)).turns : []
    const byShot = mapShotTurns(initial.shots, finalTurns)
    let cursor = 0
    const timelineShots = segments.map((segment, index) => {
      const startMs = cursor
      const endMs = index === segments.length - 1 ? masterMs : cursor + segment.durationMs
      cursor = endMs
      return { shotId: segment.shotId, startMs, endMs, turns: byShot[index] }
    })

    return await lockEpisodeAudio(episodeId, {
      version: initial.version,
      audioUrl: masterUrl,
      audioName: 'audio-induk-ai.wav',
      shots: timelineShots,
    })
  } finally {
    active.delete(episodeId)
    // WAV induk sudah disalin & dipotong oleh lockEpisodeAudio; upload sementara tidak dibutuhkan lagi.
    if (masterAbs) await fs.unlink(masterAbs).catch(() => {})
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  }
}
