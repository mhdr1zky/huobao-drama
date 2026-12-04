import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { and, asc, desc, eq, isNull, lt, or } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'

const { episodes, storyboards } = schema
type Shot = typeof storyboards.$inferSelect
export interface OpeningReference {
  frame: string
  source?: { shotId: number; video: string | null }
}

export function canContinueScene(previous: Shot, next: Shot) {
  if (previous.sceneId != null && next.sceneId != null) return previous.sceneId === next.sceneId
  const different = (a: string | null, b: string | null) =>
    Boolean(a?.trim() && b?.trim() && a.trim().toLowerCase() !== b.trim().toLowerCase())
  return !different(previous.location, next.location) && !different(previous.time, next.time)
}

function episodeShot(episodeId: number, ending: boolean) {
  const order = ending ? desc : asc
  return db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(order(storyboards.storyboardNumber), order(storyboards.id)).get()
}

function adjacentEpisode(episode: typeof episodes.$inferSelect, offset: number) {
  return db.select().from(episodes).where(and(eq(episodes.dramaId, episode.dramaId),
    eq(episodes.episodeNumber, episode.episodeNumber + offset), isNull(episodes.deletedAt))).orderBy(asc(episodes.id)).get()
}

const pendingFrames = new Map<string, Promise<void>>()

async function saveEndingFrame(shot: typeof storyboards.$inferSelect, video: string) {
  const root = await fs.realpath(STORAGE_ROOT)
  const source = await fs.realpath(path.resolve(root, video.replace(/^\/?static\//, '')))
  const relative = path.relative(root, source)
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return
  if (!(await fs.stat(source)).isFile()) return
  const name = `anchor-${shot.id}-${randomUUID()}.jpg`
  const folder = path.join(root, 'images')
  const output = path.join(folder, name)
  await fs.mkdir(folder, { recursive: true })
  let saved = false
  try {
    await new Promise<void>((resolve, reject) => {
      ffmpeg(source, { timeout: 20 }).inputOptions(['-sseof -1']).noAudio()
        .outputOptions(['-map 0:v:0', '-update 1', '-q:v 2'])
        .on('end', () => resolve()).on('error', reject).save(output)
    })
    await fs.access(output)
    const result = db.update(storyboards).set({ lastFrameImage: `static/images/${name}` })
      .where(and(eq(storyboards.id, shot.id),
        shot.videoUrl ? eq(storyboards.videoUrl, video) : and(isNull(storyboards.videoUrl), eq(storyboards.composedVideoUrl, video)),
        isNull(storyboards.lastFrameImage))).run()
    saved = result.changes > 0
  } finally {
    if (!saved) await fs.rm(output, { force: true })
  }
}

async function resolveShotAnchor(shot: typeof storyboards.$inferSelect | undefined) {
  if (!shot || shot.lastFrameImage) return shot
  const video = shot.videoUrl || shot.composedVideoUrl
  if (!video || !/^\/?static\//.test(video)) return shot
  const key = JSON.stringify([shot.id, video])
  let task = pendingFrames.get(key)
  if (!task) {
    task = saveEndingFrame(shot, video).catch(error => {
      console.warn('[SceneAnchor] Gagal mengekstrak frame akhir:', (error as Error).message)
    }).finally(() => { pendingFrames.delete(key) })
    pendingFrames.set(key, task)
  }
  await task
  return db.select().from(storyboards)
    .where(and(eq(storyboards.id, shot.id), isNull(storyboards.deletedAt))).get()
}

export function resolveSceneAnchor(episodeId: number) {
  return resolveShotAnchor(episodeShot(episodeId, true))
}

export function previousEpisodeEndingShot(episode: typeof episodes.$inferSelect) {
  const previous = adjacentEpisode(episode, -1)
  return previous && episodeShot(previous.id, true)
}

export function previousSceneShot(shot: Shot) {
  const previous = db.select().from(storyboards).where(and(
    eq(storyboards.episodeId, shot.episodeId), isNull(storyboards.deletedAt), or(
      lt(storyboards.storyboardNumber, shot.storyboardNumber),
      and(eq(storyboards.storyboardNumber, shot.storyboardNumber), lt(storyboards.id, shot.id)),
    ),
  )).orderBy(desc(storyboards.storyboardNumber), desc(storyboards.id)).get()
  if (previous) return canContinueScene(previous, shot) ? previous : undefined
  const episode = db.select().from(episodes).where(eq(episodes.id, shot.episodeId)).get()
  const ending = episode && previousEpisodeEndingShot(episode)
  return ending && canContinueScene(ending, shot) ? ending : undefined
}

export async function incomingSceneAnchorSource(shot: Shot) {
  const predecessor = previousSceneShot(shot)
  if (!predecessor) return undefined
  await resolveShotAnchor(predecessor)
  const currentShot = db.select().from(storyboards)
    .where(and(eq(storyboards.id, shot.id), isNull(storyboards.deletedAt))).get()
  const source = currentShot && previousSceneShot(currentShot)
  if (source?.id === predecessor.id && source.lastFrameImage) {
    return { shotId: source.id, video: source.videoUrl || source.composedVideoUrl, frame: source.lastFrameImage }
  }
}

export async function incomingSceneAnchor(episodeId: number, shotId: number) {
  const shot = db.select().from(storyboards).where(and(eq(storyboards.episodeId, episodeId),
    eq(storyboards.id, shotId), isNull(storyboards.deletedAt))).get()
  return shot ? (await incomingSceneAnchorSource(shot))?.frame : undefined
}

export function sceneAnchorTarget(episode: typeof episodes.$inferSelect) {
  const next = adjacentEpisode(episode, 1)
  const ending = episodeShot(episode.id, true)
  const opening = next && episodeShot(next.id, false)
  return ending && opening && canContinueScene(ending, opening) ? opening : undefined
}

export function queueSceneAnchor(episodeId: number, shotId?: number) {
  const task = shotId === undefined ? resolveSceneAnchor(episodeId) : resolveShotAnchor(
    db.select().from(storyboards).where(and(eq(storyboards.id, shotId),
      eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt))).get(),
  )
  void task.catch(error => {
    console.warn('[SceneAnchor] Gagal menyiapkan jangkar:', (error as Error).message)
  })
}
