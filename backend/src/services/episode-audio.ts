import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { db, schema } from '../db/index.js'
import { checkFfmpegSuite, ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { now } from '../utils/response.js'
import { logTaskError } from '../utils/task-logger.js'
import { parseDialogueLine } from './elevenlabs-dialogue.js'
import { probeMedia, resolveMediaAbsPath } from './ffmpeg-audio-mix.js'
import { dialogueLines } from './shot-lip-sync.js'
import { checkShotActionTiming } from './shot-action-timing.js'

const { episodes, episodeAudioRevisions, storyboards } = schema

/** Nama penanda master AI yang sudah memiliki BGM di dalamnya (jangan dicampur dua kali saat ekspor). */
export const AUDIO_MASTER_BGM_NAME = 'audio-induk-ai-bgm.wav'
const milliseconds = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER / 48)
const range = z.object({ startMs: milliseconds, endMs: milliseconds })
const turn = range.extend({ words: z.array(range.extend({ text: z.string().min(1) })).optional() })
const shotRange = range.extend({ shotId: z.number().int().positive(), turns: z.array(turn) })

export const episodeAudioInput = z.object({
  version: z.string(),
  audioUrl: z.string(),
  audioName: z.string().trim().min(1).max(255),
  shots: z.array(shotRange).min(1),
})

type Timeline = Array<z.infer<typeof shotRange> & {
  storyboardNumber: number
  dialogue: string
  audioUrl: string
}>
type Shot = typeof storyboards.$inferSelect

export function getEpisodeAudioRevision(episodeId: number) {
  const revision = db.select().from(episodeAudioRevisions).where(and(
    eq(episodeAudioRevisions.episodeId, episodeId), isNull(episodeAudioRevisions.releasedAt),
  )).get()
  return revision && { ...revision, timeline: JSON.parse(revision.timeline) as Timeline }
}

export function matchesLockedShot(shot: Shot, saved: Timeline[number] | undefined) {
  return saved && saved.storyboardNumber === shot.storyboardNumber && saved.dialogue === (shot.dialogue ?? '') && saved.audioUrl === shot.audioUrl
}

export function lockedShotAudio(shot: Shot) {
  const revision = getEpisodeAudioRevision(shot.episodeId)
  if (!revision) return undefined
  const locked = revision.timeline.find(item => item.shotId === shot.id)
  if (!locked || !matchesLockedShot(shot, locked)) {
    throw new Error('Storyboard atau audio shot berubah. Tinjau dan kunci ulang Audio Induk sebelum merender.')
  }
  return { ...locked, revisionId: revision.id }
}

export const localShotTimings = (item: Pick<Timeline[number], 'startMs' | 'turns'>) => item.turns.map(turn => ({
  startSec: (turn.startMs - item.startMs) / 1000,
  endSec: (turn.endMs - item.startMs) / 1000,
  ...(turn.words?.length ? { words: turn.words.map(word => ({
    text: word.text, startSec: (word.startMs - item.startMs) / 1000, endSec: (word.endMs - item.startMs) / 1000,
  })) } : {}),
}))

function episodeContext(episodeId: number) {
  const episode = db.select().from(episodes).where(and(eq(episodes.id, episodeId), isNull(episodes.deletedAt))).get()
  if (!episode) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  const shots = db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
  const revision = getEpisodeAudioRevision(episodeId)
  const version = createHash('sha256').update(JSON.stringify([
    episode.audioMode, revision?.id, shots.map(shot => [
      shot.id, shot.storyboardNumber, shot.dialogue, shot.audioUrl, shot.dialogueTiming, shot.duration, shot.soundEffect,
    ]),
  ])).digest('hex')
  return { episode, revision, shots, version }
}

export function episodeAudioState(episodeId: number) {
  const { shots, revision, version } = episodeContext(episodeId)
  const lockedShots = new Map(revision?.timeline.map(item => [item.shotId, item]))
  return {
    version,
    revision: revision ?? null,
    stale: Boolean(revision && (lockedShots.size !== shots.length || shots.some(shot => !matchesLockedShot(shot, lockedShots.get(shot.id))))),
    shots: shots.map(shot => ({
      id: shot.id, number: shot.storyboardNumber, title: shot.title, lines: dialogueLines(shot.dialogue ?? ''),
      durationMs: Number(shot.duration) > 0 ? Math.round(Number(shot.duration) * 1000) : 2000,
    })),
  }
}

async function uploadedWav(url: string, currentUrl?: string) {
  const clean = url.replace(/^\//, '')
  if (clean !== currentUrl && !/^static\/uploads\/[\da-f-]{36}\.wav$/i.test(clean)) {
    throw new HTTPException(400, { message: 'Unggah WAV untuk Audio Induk episode ini.' })
  }
  const source = resolveMediaAbsPath(clean)
  const real = await fs.realpath(source).catch(() => undefined)
  const root = await fs.realpath(STORAGE_ROOT).catch(() => undefined)
  const fromRoot = real && root ? path.relative(root, real) : '..'
  if (!real || !fromRoot || path.isAbsolute(fromRoot) || fromRoot.split(path.sep)[0] === '..') {
    throw new HTTPException(400, { message: 'File WAV Audio Induk tidak ditemukan.' })
  }
  const file = await fs.open(real, 'r')
  try {
    const header = Buffer.alloc(12)
    await file.read(header)
    if (!['RIFF', 'RF64'].includes(header.toString('ascii', 0, 4)) || header.toString('ascii', 8, 12) !== 'WAVE') {
      throw new HTTPException(400, { message: 'Audio Induk harus berupa file WAV yang valid.' })
    }
  } finally {
    await file.close()
  }
  return real
}

function insideRanges(ranges: Array<z.infer<typeof range>>, startMs: number, endMs: number) {
  return ranges.every((item, index) => item.startMs >= (ranges[index - 1]?.endMs ?? startMs) &&
    item.endMs > item.startMs && item.endMs <= endMs)
}

function planTimeline(shots: Shot[], input: z.infer<typeof episodeAudioInput>, durationMs: number) {
  if (shots.length !== input.shots.length) {
    throw new HTTPException(400, { message: 'Isi batas waktu untuk semua shot di storyboard.' })
  }
  return shots.map((shot, index) => {
    const item = input.shots[index]
    const dialogue = shot.dialogue ?? ''
    const lines = dialogueLines(dialogue)
    if (item.shotId !== shot.id || item.startMs !== (input.shots[index - 1]?.endMs ?? 0) ||
      item.endMs <= item.startMs || item.endMs > durationMs || (index === shots.length - 1 && item.endMs !== durationMs)) {
      throw new HTTPException(400, { message: `Shot ${shot.storyboardNumber}: susun batas klip berurutan dari awal sampai akhir WAV.` })
    }
    if (lines.length !== item.turns.length || lines.some(line => !parseDialogueLine(line)?.text) ||
      !insideRanges(item.turns, item.startMs, item.endMs) ||
      item.turns.some(turn => turn.words && !insideRanges(turn.words, turn.startMs, turn.endMs))) {
      throw new HTTPException(400, { message: `Shot ${shot.storyboardNumber}: cocokkan giliran dengan dialog «Nama: ucapan» dan jaga semua kata tetap di dalam klip.` })
    }
    const actionIssue = checkShotActionTiming(shot.videoPrompt, shot.storyboardNumber, item)
    if (actionIssue) throw new HTTPException(400, { message: actionIssue })
    return { ...item, storyboardNumber: shot.storyboardNumber, dialogue }
  })
}

export function cutWav(source: string, output: string, startMs: number, endMs: number) {
  return new Promise<void>((resolve, reject) => {
    ffmpeg(source).noVideo().audioFilters([
      'aresample=48000', `atrim=start_sample=${startMs * 48}:end_sample=${endMs * 48}`, 'asetpts=PTS-STARTPTS',
    ]).audioCodec('pcm_s16le').format('wav').output(output).on('end', () => resolve()).on('error', reject).run()
  })
}

const conflict = () => new HTTPException(409, { message: 'Storyboard atau Audio Induk berubah. Muat ulang sebelum melanjutkan.' })

export async function lockEpisodeAudio(episodeId: number, input: z.infer<typeof episodeAudioInput>) {
  const initial = episodeContext(episodeId)
  if (input.version !== initial.version) throw conflict()
  if (initial.episode.audioMode === 'native') {
    throw new HTTPException(400, { message: 'Pilih mode audio terpisah untuk memakai Audio Induk.' })
  }
  const source = await uploadedWav(input.audioUrl, initial.revision?.audioUrl)
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) throw new HTTPException(400, { message: 'Audio Induk memerlukan FFmpeg dan FFprobe.' })
  const media = await probeMedia(source).catch(() => undefined)
  if (!media?.hasAudio || media.hasVideo || !media.duration) {
    throw new HTTPException(400, { message: 'WAV Audio Induk tidak dapat dibaca.' })
  }
  const durationMs = Math.floor(media.duration * 1000 + 0.001)
  const planned = planTimeline(initial.shots, input, durationMs)
  const sameMaster = initial.revision?.audioUrl === input.audioUrl.replace(/^\//, '') ? initial.revision : undefined
  const previous = new Map(sameMaster?.timeline.map(item => [item.shotId, item]))
  const id = randomUUID()
  const folder = `static/audio/episode-${episodeId}-${id}`
  const directory = resolveMediaAbsPath(folder)
  await fs.mkdir(directory, { recursive: true })
  const audioUrl = sameMaster?.audioUrl ?? `${folder}/master.wav`
  const masterPath = sameMaster ? source : resolveMediaAbsPath(audioUrl)
  const files: string[] = []
  try {
    if (!sameMaster) {
      files.push(masterPath)
      await fs.copyFile(source, masterPath)
    }
    const timeline: Timeline = []
    for (const item of planned) {
      const old = previous.get(item.shotId)
      if (old && old.startMs === item.startMs && old.endMs === item.endMs && old.dialogue === item.dialogue &&
        JSON.stringify(old.turns) === JSON.stringify(item.turns) &&
        await fs.stat(resolveMediaAbsPath(old.audioUrl)).then(file => file.isFile()).catch(() => false)) {
        timeline.push({ ...item, audioUrl: old.audioUrl })
        continue
      }
      const shotUrl = `${folder}/shot-${item.shotId}.wav`
      const target = resolveMediaAbsPath(shotUrl)
      files.push(target)
      await cutWav(masterPath, target, item.startMs, item.endMs)
      timeline.push({ ...item, audioUrl: shotUrl })
    }
    db.transaction(tx => {
      if (episodeContext(episodeId).version !== initial.version) throw conflict()
      const timestamp = now()
      if (initial.revision) {
        tx.update(episodeAudioRevisions).set({ releasedAt: timestamp }).where(eq(episodeAudioRevisions.id, initial.revision.id)).run()
      }
      tx.insert(episodeAudioRevisions).values({ id, episodeId, audioUrl, audioName: input.audioName,
        durationMs, timeline: JSON.stringify(timeline), createdAt: timestamp }).run()
      for (const [index, item] of timeline.entries()) {
        if (initial.shots[index].audioUrl === item.audioUrl) continue
        tx.update(storyboards).set({
          audioUrl: item.audioUrl,
          audioName: `audio-induk-${item.storyboardNumber}.wav`,
          lipSyncVideoUrl: null,
          sfxAudioUrl: null,
          sfxAudioName: null,
          dialogueTiming: item.turns.length ? JSON.stringify({
            audioUrl: item.audioUrl, dialogue: item.dialogue, timings: localShotTimings(item),
          }) : null,
          duration: Math.ceil((item.endMs - item.startMs) / 1000),
          updatedAt: timestamp,
        }).where(eq(storyboards.id, item.shotId)).run()
      }
    })
  } catch (error) {
    await Promise.all(files.map(file => fs.unlink(file).catch(() => {})))
    await fs.rmdir(directory).catch(() => {})
    throw error
  }
  if (!files.length) await fs.rmdir(directory).catch(() => {})
  return episodeAudioState(episodeId)
}

export function releaseEpisodeAudio(episodeId: number, version: string) {
  const current = episodeContext(episodeId)
  if (version !== current.version) throw conflict()
  if (current.revision) {
    db.update(episodeAudioRevisions).set({ releasedAt: now() }).where(eq(episodeAudioRevisions.id, current.revision.id)).run()
  }
  return episodeAudioState(episodeId)
}

export async function deleteEpisodeAudio(episodeId: number, version: string) {
  const { revision, version: currentVersion } = episodeContext(episodeId)
  if (version !== currentVersion) throw conflict()
  if (!revision) return { ...episodeAudioState(episodeId), cleanupFailed: false }

  const sameTake = and(eq(episodeAudioRevisions.episodeId, episodeId), eq(episodeAudioRevisions.audioUrl, revision.audioUrl))
  const audioUrls = new Set([revision.audioUrl])
  db.transaction(tx => {
    const timestamp = now()
    const revisions = tx.select({ timeline: episodeAudioRevisions.timeline }).from(episodeAudioRevisions).where(sameTake).all()
    for (const saved of revisions) {
      for (const item of JSON.parse(saved.timeline) as Timeline) {
        if (audioUrls.has(item.audioUrl)) continue
        audioUrls.add(item.audioUrl)
        tx.update(storyboards).set({
          audioUrl: null,
          audioName: null,
          dialogueTiming: null,
          composedVideoUrl: sql`CASE WHEN nullif(${storyboards.videoUrl}, '') IS NOT NULL THEN NULL ELSE ${storyboards.composedVideoUrl} END`,
          lipSyncVideoUrl: null,
          updatedAt: timestamp,
        }).where(and(
          eq(storyboards.episodeId, episodeId), eq(storyboards.id, item.shotId), eq(storyboards.audioUrl, item.audioUrl),
        )).run()
      }
    }
    tx.delete(episodeAudioRevisions).where(sameTake).run()
  })

  // The original upload can be reused. Only remove the episode's own WAV copies.
  const managedUrl = new RegExp(`^static/audio/episode-${episodeId}-[a-f0-9-]{36}/(?:master|shot-\\d+)\\.wav$`)
  const directories = new Set<string>()
  let cleanupFailed = false
  for (const url of audioUrls) {
    if (!managedUrl.test(url) || db.select({ id: storyboards.id }).from(storyboards).where(eq(storyboards.audioUrl, url)).get()) continue
    const file = resolveMediaAbsPath(url)
    try {
      const root = await fs.realpath(STORAGE_ROOT)
      const directory = await fs.realpath(path.dirname(file))
      // A storage symlink may move the root, but an episode folder must resolve inside it.
      if (directory !== path.join(root, 'audio', path.basename(path.dirname(file)))) {
        throw new Error('Folder audio berada di luar lokasi penyimpanan episode.')
      }
      directories.add(directory)
      await fs.unlink(path.join(directory, path.basename(file)))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      cleanupFailed = true
      logTaskError('EpisodeAudio', 'delete-wav', { episodeId, url, error: (error as Error).message })
    }
  }
  await Promise.all([...directories].map(directory => fs.rmdir(directory).catch(() => {})))
  return { ...episodeAudioState(episodeId), cleanupFailed }
}
