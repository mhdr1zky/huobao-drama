import { createHash } from 'node:crypto'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { isNarratorCharacter, selectShotReferences } from '../../../shared/shot-reference-selection.mjs'
import { db, schema } from '../db/index.js'
import { getEpisodeAudioRevision, matchesLockedShot } from './episode-audio.js'
import { canContinueScene, previousSceneShot } from './scene-anchor.js'

const { characters, dramas, episodes, episodeCharacters, episodeProps, episodeScenes, props, scenes,
  storyboards, storyboardCharacters, storyboardProps } = schema
type Shot = typeof storyboards.$inferSelect

function groupBindings<T>(links: T[], shotId: (link: T) => number, assetId: (link: T) => number) {
  const groups = new Map<number, number[]>()
  for (const link of links) {
    const id = shotId(link)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(assetId(link))
  }
  return groups
}

export function episodeKeyframeReviews(episodeId: number, shots?: Shot[]) {
  const episode = db.select({ episode: episodes, style: dramas.style, aspectRatio: dramas.aspectRatio }).from(episodes)
    .leftJoin(dramas, eq(dramas.id, episodes.dramaId))
    .where(and(eq(episodes.id, episodeId), isNull(episodes.deletedAt))).get()
  if (!episode) return new Map()
  const rows = shots ?? db.select().from(storyboards)
    .where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
  if (!rows.length) return new Map()
  const catalog = {
    characters: db.select({ asset: characters }).from(episodeCharacters)
      .innerJoin(characters, eq(episodeCharacters.characterId, characters.id))
      .where(and(eq(episodeCharacters.episodeId, episodeId), isNull(characters.deletedAt)))
      .orderBy(characters.id).all().map(row => row.asset).filter(character => !isNarratorCharacter(character)),
    scenes: db.select({ asset: scenes }).from(episodeScenes)
      .innerJoin(scenes, eq(episodeScenes.sceneId, scenes.id))
      .where(and(eq(episodeScenes.episodeId, episodeId), isNull(scenes.deletedAt)))
      .orderBy(scenes.id).all().map(row => row.asset),
    props: db.select({ asset: props }).from(episodeProps)
      .innerJoin(props, eq(episodeProps.propId, props.id))
      .where(and(eq(episodeProps.episodeId, episodeId), isNull(props.deletedAt)))
      .orderBy(props.id).all().map(row => row.asset),
  }
  const charIds = groupBindings(db.select({ link: storyboardCharacters }).from(storyboardCharacters)
    .innerJoin(storyboards, eq(storyboardCharacters.storyboardId, storyboards.id))
    .where(eq(storyboards.episodeId, episodeId)).all(), row => row.link.storyboardId, row => row.link.characterId)
  const propIds = groupBindings(db.select({ link: storyboardProps }).from(storyboardProps)
    .innerJoin(storyboards, eq(storyboardProps.storyboardId, storyboards.id))
    .where(eq(storyboards.episodeId, episodeId)).all(), row => row.link.storyboardId, row => row.link.propId)
  const audio = getEpisodeAudioRevision(episodeId)
  const lockedShots = new Map(audio?.timeline.map(item => [item.shotId, item]))

  return new Map(rows.map((shot, index) => {
    const previous = rows[index - 1]
    const predecessor = previous ? (canContinueScene(previous, shot) ? previous : undefined) : previousSceneShot(shot)
    const automaticSource = shot.visualContinuity?.customOpening ? undefined : predecessor
    const openingFrame = shot.firstFrameImage || automaticSource?.lastFrameImage || null
    const locked = lockedShots.get(shot.id)
    const timelineStale = Boolean(audio && !matchesLockedShot(shot, locked))
    const timeline = locked && !timelineStale ? { startMs: locked.startMs, endMs: locked.endMs,
      turns: locked.turns.map(({ startMs, endMs }) => ({ startMs, endMs })) } : null
    const assets = selectShotReferences({ ...shot, videoPrompt: shot.videoPrompt || '',
      characterIds: charIds.get(shot.id) || [], propIds: propIds.get(shot.id) || [] }, catalog)
    const scene = assets.scene
    const revision = createHash('sha256').update(JSON.stringify([
      shot.id, shot.storyboardNumber, episode.aspectRatio, episode.style, episode.episode.audioMode,
      openingFrame, shot.firstFrameImage ? 'manual' : automaticSource?.id,
      shot.firstFrameImage ? null : automaticSource?.videoUrl || automaticSource?.composedVideoUrl,
      shot.description, shot.imagePrompt, shot.location, shot.time, shot.shotType, shot.angle, shot.movement,
      shot.atmosphere, shot.duration, shot.facialContinuity, shot.blenderBlockingUrl, shot.blenderParams,
      !shot.description && !shot.imagePrompt ? shot.videoPrompt : null,
      shot.dialogue, shot.audioUrl, shot.dialogueTiming, audio?.id, locked,
      scene && [scene.id, scene.location, scene.time, scene.imageUrl],
      assets.characters.map(asset => [asset.id, asset.name, asset.imageUrl, asset.faceImageUrl]),
      assets.props.map(asset => [asset.id, asset.name, asset.imageUrl]),
      ...(shot.visualContinuity ? [shot.visualContinuity] : []),
    ])).digest('hex')
    const status = shot.keyframeReviewRevision
      ? (openingFrame && !timelineStale && revision === shot.keyframeReviewRevision ? 'approved' : 'stale')
      : (openingFrame ? 'review' : 'missing')
    return [shot.id, { status, revision, openingFrame, timeline, timelineStale }]
  }))
}
