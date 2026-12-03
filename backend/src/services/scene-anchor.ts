import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { and, asc, desc, eq, isNull, lt, or } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'

const { episodes, storyboards } = schema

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

export async function incomingSceneAnchor(episodeId: number, shotId: number) {
  const episodeShots = and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt))
  const shot = db.select().from(storyboards).where(and(episodeShots, eq(storyboards.id, shotId))).get()
  if (!shot) return undefined
  const previousShot = () => db.select().from(storyboards).where(and(episodeShots, or(
    lt(storyboards.storyboardNumber, shot.storyboardNumber),
    and(eq(storyboards.storyboardNumber, shot.storyboardNumber), lt(storyboards.id, shotId)),
  ))).orderBy(desc(storyboards.storyboardNumber), desc(storyboards.id)).get()
  const predecessor = previousShot()
  if (predecessor) {
    const anchor = await resolveShotAnchor(predecessor)
    return previousShot()?.id === predecessor.id ? anchor?.lastFrameImage || undefined : undefined
  }
  const episode = db.select().from(episodes).where(eq(episodes.id, episodeId)).get()
  const previous = episode && adjacentEpisode(episode, -1)
  if (!previous) return undefined
  const anchor = await resolveSceneAnchor(previous.id)
  if (episodeShot(episodeId, false)?.id === shotId) return anchor?.lastFrameImage || undefined
}

export function sceneAnchorTarget(episode: typeof episodes.$inferSelect) {
  const next = adjacentEpisode(episode, 1)
  return next && episodeShot(next.id, false)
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
