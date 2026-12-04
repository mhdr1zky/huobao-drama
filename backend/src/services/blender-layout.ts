import { and, asc, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '../db/index.js'
import { previousSceneShot } from './scene-anchor.js'

export const blockingActorsSchema = z.array(z.object({
  character_id: z.number().int().positive(),
  x_m: z.number().min(-2.5).max(2.5),
  y_m: z.number().min(0).max(2.5),
  yaw_deg: z.number().min(-180).max(180),
  pose: z.enum(['standing', 'sitting']),
})).min(1).max(8).refine(actors =>
  new Set(actors.map(actor => actor.character_id)).size === actors.length,
  'Setiap karakter hanya boleh tercantum sekali.')

export type BlockingActor = z.infer<typeof blockingActorsSchema>[number]
type Shot = typeof schema.storyboards.$inferSelect

export function readSavedBlocking(shot: Pick<Shot, 'blenderParams'>) {
  try {
    const json: unknown = JSON.parse(shot.blenderParams || 'null')
    return json && typeof json === 'object' && !Array.isArray(json) ? json as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

export function savedBlockingActors(shot: Pick<Shot, 'blenderParams'>) {
  return blockingActorsSchema.safeParse(readSavedBlocking(shot).actors).data
}

export function readBlockingShot(storyboardId: number) {
  const { storyboards, episodes } = schema
  return db.select({ shot: storyboards, episode: episodes }).from(storyboards)
    .innerJoin(episodes, eq(episodes.id, storyboards.episodeId))
    .where(and(eq(storyboards.id, storyboardId), isNull(storyboards.deletedAt), isNull(episodes.deletedAt))).get()
}

function linkedCast(storyboardId: number, dramaId: number) {
  const { characters, storyboardCharacters } = schema
  return db.select({ id: characters.id, name: characters.name }).from(storyboardCharacters)
    .innerJoin(characters, eq(characters.id, storyboardCharacters.characterId))
    .where(and(eq(storyboardCharacters.storyboardId, storyboardId), eq(characters.dramaId, dramaId),
      isNull(characters.deletedAt))).orderBy(asc(characters.id)).all()
}

export function verifyBlockingCast(actors: BlockingActor[], storyboardId: number, dramaId: number) {
  const ids = new Set(linkedCast(storyboardId, dramaId).map(actor => actor.id))
  if (actors.some(actor => !ids.has(actor.character_id))) {
    throw new Error('Semua karakter pada denah harus terhubung ke shot ini.')
  }
}

export function getStoryboardBlockingLayout(storyboardId: number) {
  const row = readBlockingShot(storyboardId)
  if (!row) throw new Error('Storyboard tidak ditemukan')
  const { shot, episode } = row
  const cast = linkedCast(shot.id, episode.dramaId)
  const castIds = new Set(cast.map(actor => actor.id))
  const saved = readSavedBlocking(shot)
  const savedActors = savedBlockingActors(shot)?.filter(actor => castIds.has(actor.character_id))
  const defaults = cast.slice(0, 8).map(({ id }, index, selected): BlockingActor => {
    const standing = saved.pose !== 'sitting'
    const facing = saved.pose === 'facing' && selected.length === 2
    const space = typeof saved.distanceM === 'number' && selected.length === 2 ? Math.max(0.2, Math.min(5, saved.distanceM)) : 0.65
    return {
      character_id: id,
      x_m: (index - (selected.length - 1) / 2) * space,
      y_m: standing ? 0.6 : 0,
      yaw_deg: facing ? (index === 0 ? -90 : 90) : 0,
      pose: standing ? 'standing' : 'sitting',
    }
  })
  const previous = previousSceneShot(shot)
  const norm = (value: string | null) => value?.trim().toLowerCase() || ''
  const sameKnownLocation = previous && (
    (shot.sceneId != null && previous.sceneId === shot.sceneId)
    || (norm(shot.location) && norm(shot.location) === norm(previous.location)
      && norm(shot.time) && norm(shot.time) === norm(previous.time))
  )
  const sameTime = previous && (!norm(shot.time) || !norm(previous.time) || norm(shot.time) === norm(previous.time))
  const fromPrevious = previous && sameKnownLocation && sameTime
    ? savedBlockingActors(previous)?.filter(actor => castIds.has(actor.character_id)) ?? []
    : []
  return {
    cast,
    actors: savedActors?.length ? savedActors : defaults,
    previous: previous && fromPrevious.length ? {
      shot_number: previous.storyboardNumber,
      from_previous_episode: previous.episodeId !== shot.episodeId,
      actors: fromPrevious,
    } : null,
    camera_angle: saved.cameraAngle,
    camera_azimuth_deg: saved.cameraAzimuthDeg,
    lens_mm: saved.lensMm,
    pose: saved.pose,
    distance_m: saved.distanceM,
  }
}
