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
import { GEMINI_VOICES, getGeminiTtsKey, synthesizeGeminiTurn } from './gemini-tts.js'
import { isNoMusicCue, isSilentSoundEffect, sanitizeSoundEffect } from '../../../shared/video-audio.mjs'
import { planShotAudio } from './shot-audio.js'
import { parseDialogueLine, splitDialogueTakes } from './elevenlabs-dialogue.js'
import { extractEpisodeDialogue } from './episode-dialogue-extract.js'
import { buildBgmSegmentsFromEpisode, buildEpisodeAudioMixFilter } from './ffmpeg-merge.js'
import { detectSilences } from './audio-chunking.js'
import { alignEpisodeDialogue, findDialogueCut, type TimedTurn } from './episode-dialogue-alignment.js'
import { getContentLanguage } from './app-settings.js'
import { AUDIO_MASTER_BGM_NAME, cutWav, episodeAudioState, getEpisodeAudioRevision, lockEpisodeAudio } from './episode-audio.js'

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
  turns?: Pick<TimedTurn, 'startMs' | 'endMs'>[]
}

type GeminiLine = { text: string; voice: string; style: string }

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

function planGeminiDialogue(shots: ReturnType<typeof episodeAudioState>['shots']): Map<number, GeminiLine[]> {
  const voices = new Map<string, string>()
  return new Map(shots.map(shot => [shot.id, shot.lines.map(line => {
    const turn = parseDialogueLine(line)
    const directions = [...(turn?.text.matchAll(/\[([^\]]+)\]/g) ?? [])].map(match => match[1].trim())
    const text = turn?.text.replace(/\[[^\]]*\]/g, '').trim()
    if (!turn?.speaker || !text) throw new Error(`Shot ${shot.number}: gunakan format Nama Karakter: ucapan.`)
    const speaker = turn.speaker.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
    const voice = voices.get(speaker) ?? GEMINI_VOICES[voices.size % GEMINI_VOICES.length]
    voices.set(speaker, voice)
    const style = ['Natural dramatic dialogue with clear diction', ...directions].join('. ')
    return { text, voice, style }
  })]))
}

async function generateGeminiShot(
  shotId: number, lines: GeminiLine[],
  temp: string, apiKey: string, minimumMs: number,
) {
  const clips: Segment[] = []
  const turns: NonNullable<Segment['turns']> = []
  let cursor = 0
  for (const [index, line] of lines.entries()) {
    const file = path.join(temp, `gemini-${shotId}-${index}.wav`)
    await fs.writeFile(file, await synthesizeGeminiTurn(apiKey, line.voice, line.text, line.style))
    const durationMs = await probeDurationMs(file)
    if (durationMs < 1) throw new Error('Google AI Studio mengembalikan klip yang terlalu pendek.')
    const silences = await detectSilences(file, 0.08)
    const leading = silences[0]
    const trailing = silences[silences.length - 1]
    const start = leading?.start === 0 ? Math.round(leading.end * 1000) : 0
    const end = trailing && trailing.end * 1000 >= durationMs - 1 ? Math.round(trailing.start * 1000) : durationMs
    if (start >= end) throw new Error('Google AI Studio mengembalikan klip dialog hening.')
    clips.push({ shotId, file, durationMs })
    turns.push({ startMs: cursor + start, endMs: cursor + end })
    cursor += durationMs
  }
  if (cursor < minimumMs) {
    const file = path.join(temp, `gemini-${shotId}-padding.wav`)
    await writeSilenceWav(file, minimumMs - cursor)
    clips.push({ shotId, file, durationMs: minimumMs - cursor })
  }
  const file = path.join(temp, `gemini-${shotId}.wav`)
  await concatSegmentsToWav(clips, file)
  return { file, turns, durationMs: Math.max(cursor, minimumMs) }
}

/** Campur trek dialog dan SFX (ducking SFX terhadap dialog) menjadi satu file audio per shot. */
function mixShotSegment(params: {
  dialogue: string | null
  sfx: { file: string; startMs: number; endMs: number }[]
  output: string
}): Promise<void> {
  const hasDialogue = Boolean(params.dialogue)
  const hasSfx = params.sfx.length > 0
  return new Promise((resolve, reject) => {
    const cmd = ffmpeg()
    if (params.dialogue) cmd.input(params.dialogue)
    const filters: string[] = []
    if (hasDialogue) filters.push('[0:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo[dlg]')
    if (hasSfx) {
      const labels = params.sfx.map(({ file, startMs, endMs }, index) => {
        cmd.input(file)
        const label = `[sfx${index}]`
        filters.push(`[${index + Number(hasDialogue)}:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,atrim=duration=${(endMs - startMs) / 1000},asetpts=PTS-STARTPTS,adelay=${startMs}:all=1,volume=0.45${label}`)
        return label
      })
      filters.push(labels.length === 1 ? `${labels[0]}anull[sfx]` : `${labels.join('')}amix=inputs=${labels.length}:duration=longest:normalize=0[sfx]`)
    }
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

/** Campur BGM episode ke WAV induk dengan ducking terhadap dialog. */
async function mixMasterBgm(params: {
  episode: typeof schema.episodes.$inferSelect
  master: string
  output: string
  clipTimings: { startSec: number; endSec: number }[]
  silentRanges: { startSec: number; endSec: number }[]
  durationSec: number
}): Promise<boolean> {
  const bgmSegments = buildBgmSegmentsFromEpisode(params.episode, params.clipTimings, params.durationSec)
  if (!bgmSegments.length) return false
  const plan = buildEpisodeAudioMixFilter({
    totalDuration: params.durationSec,
    bgmSegments,
    bgmVolume: 0.25,
    silentBgmRanges: params.silentRanges,
    autoDucking: true,
    keepVideoAudio: true,
  })
  if (!plan) return false
  const cmd = ffmpeg().input(params.master)
  plan.inputFiles.forEach((file, index) => {
    cmd.input(file)
    if (plan.loopFlags[index]) cmd.inputOptions(['-stream_loop', '-1'])
  })
  cmd.complexFilter(plan.filter)
  cmd.outputOptions(['-map', '[aout]', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2'])
  await new Promise<void>((resolve, reject) => {
    cmd.output(params.output).on('end', () => resolve()).on('error', reject).run()
  })
  return true
}

function shotEffectCues(text: string, durationMs: number, shotNumber: number | null) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).reduce<
    { startMs: number; endMs: number; prompt: string }[]
  >((cues, line) => {
    const parts = line.match(/^\[SFX\s+(\d+(?:\.\d{1,3})?)\s*[-–]\s*(\d+(?:\.\d{1,3})?)\s*s?\]\s*(.+)$/i)
    if (!parts) {
      if (/^\[SFX\s/i.test(line)) throw new Error(`Shot ${shotNumber}: gunakan format [SFX 0.200-0.800] deskripsi efek.`)
      const untimed = cues.find(cue => cue.startMs === 0 && cue.endMs === durationMs)
      if (untimed) untimed.prompt += `\n${line}`
      else cues.push({ startMs: 0, endMs: durationMs, prompt: line })
      return cues
    }
    const startMs = Math.round(Number(parts[1]) * 1000)
    const endMs = Math.round(Number(parts[2]) * 1000)
    if (endMs <= startMs || endMs > durationMs) throw new Error(`Shot ${shotNumber}: waktu SFX «${parts[3]}» berada di luar durasi shot.`)
    cues.push({ startMs, endMs, prompt: parts[3] })
    return cues
  }, [])
}

async function generateDialogueTake(
  episodeId: number,
  version: string,
  shots: { id: number }[],
  folder: string,
) {
  const plans: Awaited<ReturnType<typeof planShotAudio>>[] = []
  for (const shot of shots) plans.push(await planShotAudio(shot.id, { allowMultipleTakes: true }))
  const batches = splitDialogueTakes(plans.flatMap(plan => plan.payload.inputs))
  const parts = []
  for (const [index, inputs] of batches.entries()) {
    if (episodeAudioState(episodeId).version !== version) {
      throw new HTTPException(409, { message: 'Storyboard berubah. Muat ulang sebelum membuat Audio Induk.' })
    }
    const { audio } = await withElevenLabsKeys(
      key => callTextToDialogue({ ...plans[0].payload, inputs }, key),
      `Pembuatan dialog (bagian ${index + 1}/${batches.length})`,
    )
    const mp3 = path.join(folder, `take-${index}.mp3`)
    const wav = path.join(folder, `take-${index}.wav`)
    await fs.writeFile(mp3, audio)
    await new Promise<void>((resolve, reject) => {
      ffmpeg(mp3).noVideo().audioCodec('pcm_s16le').audioFrequency(48000).audioChannels(2)
        .output(wav).on('end', () => resolve()).on('error', reject).run()
    })
    if (batches.length === 1) return wav
    const pad = index < batches.length - 1 ? 150 : 0
    parts.push({ shotId: 0, file: wav, durationMs: await probeDurationMs(wav) + pad })
  }
  const joined = path.join(folder, 'take.wav')
  await concatSegmentsToWav(parts, joined)
  return joined
}

async function measureDialogue(file: string, lines: string[], durationMs: number, language: string, stage: string) {
  const blob = await openAsBlob(file, { type: 'audio/wav' })
  const words = await withElevenLabsKeys(key => transcribeDialogue(blob, 'dialog.wav', key, language), stage)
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
    const { turns } = await measureDialogue(file, lines, revision.durationMs, await getContentLanguage(), 'Transkripsi untuk verifikasi waktu')
    const byShot = mapShotTurns(shots, turns)
    return await lockEpisodeAudio(episodeId, {
      version, audioUrl: revision.audioUrl, audioName: revision.audioName,
      shots: revision.timeline.map((shot, index) => ({ ...shot, turns: byShot[index] })),
    })
  } finally {
    active.delete(episodeId)
  }
}

export async function generateEpisodeAudioMaster(
  episodeId: number,
  options: { provider?: 'elevenlabs' | 'gemini'; includeSfx?: boolean; includeBgm?: boolean; autoExtract?: boolean } = {},
) {
  const useGemini = options.provider === 'gemini'
  const includeSfx = options.includeSfx ?? true
  const includeBgm = options.includeBgm ?? true
  const autoExtract = options.autoExtract ?? true
  if (!Number.isSafeInteger(episodeId) || episodeId <= 0) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  requireIdle(episodeId)
  const episode = db.select().from(episodes).where(and(eq(episodes.id, episodeId), isNull(episodes.deletedAt))).get()
  if (!episode) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  if (episode.audioMode === 'native') throw new HTTPException(400, { message: 'Pilih mode audio terpisah untuk memakai Audio Induk.' })
  if (getEpisodeAudioRevision(episodeId)) throw new HTTPException(409, { message: 'Lepas kunci Audio Induk sebelum membuat ulang dengan AI.' })
  const geminiKey = useGemini ? getGeminiTtsKey() : ''
  if (useGemini && !geminiKey) throw new Error('Simpan API key Google AI Studio di Audio Induk terlebih dahulu.')
  if (!useGemini && !getElevenLabsSettings().configured) throw new Error('Simpan API key ElevenLabs pada pengaturan suara terlebih dahulu.')

  let shots = db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
  if (!shots.length) throw new Error('Buat storyboard terlebih dahulu sebelum membuat Audio Induk.')
  const effectFor = (shot: typeof shots[number]) => sanitizeSoundEffect(shot.soundEffect ?? '', shot.description ?? '').trim()
  const wantsEffect = (cue: string) => includeSfx && cue.length > 0 && !isSilentSoundEffect(cue)
  if (useGemini && shots.some(shot => wantsEffect(effectFor(shot)))
    && !getElevenLabsSettings().configured) {
    throw new Error('Efek suara memerlukan API key ElevenLabs. Tambahkan key di pengaturan suara, atau nonaktifkan SFX untuk membuat dialog saja.')
  }

  // Mark the episode busy before the (possibly slow) AI extraction step.
  active.add(episodeId)
  let initial: ReturnType<typeof episodeAudioState>
  try {
    // Jika seluruh shot belum punya dialog, isi dulu dari naskah agar Audio Induk
    // tidak berisi SFX/senyap saja. Sebagian dialog yang sudah ada tidak ditimpa.
    if (autoExtract && shots.every(shot => !(shot.dialogue ?? '').trim())) {
      const extraction = await extractEpisodeDialogue(episodeId)
      if (extraction.filled) {
        shots = db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
          .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
      } else if (extraction.reason === 'empty-output') {
        throw new HTTPException(400, { message: 'Dialog belum berhasil diekstrak dari naskah. Periksa model teks pada pengaturan, atau isi dialog manual lalu coba lagi.' })
      }
    }
    initial = episodeAudioState(episodeId)
  } catch (error) {
    active.delete(episodeId)
    throw error
  }

  const lines = initial.shots.flatMap(shot => shot.lines)
  let tmpDir: string | undefined
  let masterAbs: string | undefined
  try {
    const suite = await checkFfmpegSuite()
    if (!suite.ffmpeg || !suite.ffprobe) throw new Error('Audio Induk memerlukan FFmpeg dan FFprobe.')
    const temp = tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'audio-induk-'))
    const language = await getContentLanguage()
    const spokenShots = initial.shots.filter(shot => shot.lines.length)
    const geminiPlan = useGemini ? planGeminiDialogue(spokenShots) : undefined
    const sources = new Map<number, { startMs: number; endMs: number }>()
    let takeWav = ''
    if (!useGemini && spokenShots.length) {
      takeWav = await generateDialogueTake(episodeId, initial.version, spokenShots, temp)
      const duration = await probeDurationMs(takeWav)
      const { turns, events } = await measureDialogue(takeWav, lines, duration, language, 'Transkripsi dialog awal')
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
      const soundEffect = effectFor(shot)
      const wantsSfx = wantsEffect(soundEffect)
      const source = sources.get(shot.id)
      let dialogueFile: string | null = null
      let durationMs = Number(shot.duration) > 0 ? Math.round(Number(shot.duration) * 1000) : SILENT_DEFAULT_MS
      let geminiTurns: Segment['turns']
      const geminiLines = geminiPlan?.get(shot.id)
      if (geminiLines?.length) {
        const rendered = await generateGeminiShot(shot.id, geminiLines, temp, geminiKey, durationMs)
          .catch(error => { throw new Error(`Shot ${shot.storyboardNumber ?? shot.id}: ${(error as Error).message}`) })
        dialogueFile = rendered.file
        durationMs = rendered.durationMs
        geminiTurns = rendered.turns
      } else if (source) {
        dialogueFile = path.join(temp, `shot-${shot.id}-dlg.wav`)
        await cutWav(takeWav, dialogueFile, source.startMs, source.endMs)
        durationMs = source.endMs - source.startMs
      }

      // 2) SFX (bila ada cue efek suara non-hening).
      const effects: Parameters<typeof mixShotSegment>[0]['sfx'] = []
      if (wantsSfx) {
        // ElevenLabs menolak prompt di atas 450 karakter; sisakan ruang untuk instruksi tetap.
        const prefix = 'Create environmental ambience and Foley based on this storyboard. Exclude speech and music. '
        for (const cue of shotEffectCues(soundEffect, durationMs, shot.storyboardNumber)) {
          const prompt = `${prefix}${cue.prompt.slice(0, 450 - prefix.length)}`
          const sfx = await withElevenLabsKeys(
            key => callSoundEffects(prompt, Math.max(0.5, (cue.endMs - cue.startMs) / 1000), key),
            `Pembuatan efek suara shot ${shot.storyboardNumber ?? shot.id}`,
          )
          const file = path.join(temp, `shot-${shot.id}-sfx-${effects.length}.mp3`)
          await fs.writeFile(file, sfx)
          effects.push({ file, startMs: cue.startMs, endMs: cue.endMs })
        }
      }

      // 3) Campur dialog + SFX menjadi satu segmen (atau senyap bila keduanya kosong).
      if (!dialogueFile && !effects.length) {
        const file = path.join(temp, `silence-${shot.id}.wav`)
        await writeSilenceWav(file, durationMs)
        segments.push({ shotId: shot.id, durationMs, file })
        continue
      }
      const file = path.join(temp, `shot-${shot.id}.wav`)
      await mixShotSegment({ dialogue: dialogueFile, sfx: effects, output: file })
      segments.push({ shotId: shot.id, durationMs, file, turns: geminiTurns })
    }

    // Rangkai dialog + SFX dulu, lalu campur BGM (bila ada) sebelum dikunci.
    const rawMasterAbs = path.join(temp, 'master-raw.wav')
    await concatSegmentsToWav(segments, rawMasterAbs)
    const rawMs = await probeDurationMs(rawMasterAbs)
    const clipTimings: { startSec: number; endSec: number }[] = []
    let cursorSec = 0
    for (const segment of segments) {
      const durationSec = segment.durationMs / 1000
      clipTimings.push({ startSec: cursorSec, endSec: cursorSec + durationSec })
      cursorSec += durationSec
    }
    const silentRanges = shots.flatMap((shot, index) => isNoMusicCue(shot.bgmPrompt) ? [clipTimings[index]] : [])
    const masterUrl = `static/uploads/${randomUUID()}.wav`
    masterAbs = resolveMediaAbsPath(masterUrl)
    await fs.mkdir(path.dirname(masterAbs), { recursive: true })
    let bgmMixed = false
    if (includeBgm) {
      bgmMixed = await mixMasterBgm({
        episode, master: rawMasterAbs, output: masterAbs,
        clipTimings, silentRanges, durationSec: rawMs / 1000,
      }).catch(error => {
        throw new Error(`BGM Audio Induk gagal dicampur: ${(error as Error).message}`)
      })
    }
    if (!bgmMixed) await fs.copyFile(rawMasterAbs, masterAbs)
    const masterMs = await probeDurationMs(masterAbs)

    // Measure the dialogue/SFX master before BGM so music lyrics cannot shift word alignment.
    const finalTurns = !useGemini && lines.length
      ? (await measureDialogue(rawMasterAbs, lines, masterMs, language, 'Transkripsi Audio Induk akhir')).turns
      : []
    const byShot = mapShotTurns(initial.shots, finalTurns)
    let cursor = 0
    const timelineShots = segments.map((segment, index) => {
      const startMs = cursor
      const endMs = index === segments.length - 1 ? masterMs : cursor + segment.durationMs
      cursor = endMs
      const turns = useGemini ? (segment.turns ?? []).map(turn => ({
        startMs: startMs + turn.startMs, endMs: startMs + turn.endMs,
      })) : byShot[index]
      return { shotId: segment.shotId, startMs, endMs, turns }
    })

    return await lockEpisodeAudio(episodeId, {
      version: initial.version,
      audioUrl: masterUrl,
      // Suffix marks that BGM is already baked in, so export must not mix it twice.
      audioName: bgmMixed ? AUDIO_MASTER_BGM_NAME : useGemini ? 'audio-induk-gemini.wav' : 'audio-induk-ai.wav',
      shots: timelineShots,
    })
  } finally {
    active.delete(episodeId)
    // WAV induk sudah disalin & dipotong oleh lockEpisodeAudio; upload sementara tidak dibutuhkan lagi.
    if (masterAbs) await fs.unlink(masterAbs).catch(() => {})
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  }
}
