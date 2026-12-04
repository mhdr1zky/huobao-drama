import { createHash } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { previousSceneShot, type OpeningReference } from './scene-anchor.js'
import { getEpisodeAudioRevision, matchesLockedShot } from './episode-audio.js'

type Shot = typeof schema.storyboards.$inferSelect
type ReviewReason = 'opening_changed' | 'dialogue_audio_changed'
interface RenderInputs {
  firstFrameUrl?: string
  imageUrl?: string
  referenceImageUrls?: string[]
  openingReference?: OpeningReference
  dialogueAudioVersion?: string | null
  drivenAudioUrl?: string
}

const { archivedRenderInputs, sysTask } = schema
const version = (url?: string | null) => url?.replace(/^\/(?=static\/)/, '') || null
const isAutomaticAnchor = (image?: string | null) => Boolean(version(image)?.match(/^static\/images\/anchor-\d+-/))

function parseInputs(params?: string | null): RenderInputs | undefined {
  if (!params) return undefined
  try {
    const { firstFrameUrl, imageUrl, referenceImageUrls, openingReference, dialogueAudioVersion, drivenAudioUrl } = JSON.parse(params)
    return { firstFrameUrl, imageUrl, referenceImageUrls, openingReference, dialogueAudioVersion, drivenAudioUrl }
  } catch {
    return undefined
  }
}

export function renderInputArchive(task: typeof sysTask.$inferSelect) {
  if (task.type !== 'video' || task.status !== 'completed' || !task.storyboardId || !task.localPath) return undefined
  const inputs = parseInputs(task.params)
  if (!inputs) return undefined
  return { storyboardId: task.storyboardId, videoUrl: task.localPath, inputs: JSON.stringify(inputs) }
}

function taskInputs(shotId: number, video?: string | null): RenderInputs | undefined {
  if (!video) return undefined
  const task = db.select({ params: sysTask.params }).from(sysTask)
    .where(and(eq(sysTask.storyboardId, shotId), eq(sysTask.type, 'video'), eq(sysTask.status, 'completed'), eq(sysTask.localPath, video)))
    .orderBy(desc(sysTask.id)).get()
  if (task) return parseInputs(task.params)
  const archived = db.select({ inputs: archivedRenderInputs.inputs }).from(archivedRenderInputs)
    .where(and(eq(archivedRenderInputs.storyboardId, shotId), eq(archivedRenderInputs.videoUrl, video))).get()
  return parseInputs(archived?.inputs)
}
export function reviewRenderInputs(shot: Shot, useMixedAudio = true) {
  const video = useMixedAudio ? shot.composedVideoUrl || shot.lipSyncVideoUrl || shot.videoUrl : shot.videoUrl || shot.composedVideoUrl
  const rawInputs = taskInputs(shot.id, shot.videoUrl)
  const selectedInputs = video === shot.videoUrl ? rawInputs : taskInputs(shot.id, video)
  const visualInputs = rawInputs || selectedInputs
  const openingReference = visualInputs?.openingReference
  const legacyFrame = visualInputs?.firstFrameUrl || visualInputs?.imageUrl
    || (Array.isArray(visualInputs?.referenceImageUrls) ? visualInputs.referenceImageUrls.find(isAutomaticAnchor) : undefined)
  const usedFrame = version(openingReference?.frame || legacyFrame)
  const currentManualFrame = version(shot.firstFrameImage)
  const automatic = Boolean(openingReference?.source || isAutomaticAnchor(usedFrame))
  const predecessor = automatic ? previousSceneShot(shot) : undefined
  const currentOpening = currentManualFrame || version(predecessor?.lastFrameImage)
  const predecessorVideo = version(predecessor?.videoUrl || predecessor?.composedVideoUrl)
  const source = openingReference?.source
  const sourceChanged = source && (source.shotId !== predecessor?.id || version(source.video) !== predecessorVideo)
  const openingChanged = automatic
    ? Boolean(sourceChanged || usedFrame !== currentOpening)
    : Boolean((currentManualFrame && visualInputs && usedFrame !== currentManualFrame)
      || (openingReference && usedFrame !== currentManualFrame))
  const dialogueInput = selectedInputs || (useMixedAudio ? taskInputs(shot.id, shot.lipSyncVideoUrl) : undefined) || rawInputs
  const audioVersion = dialogueInput?.dialogueAudioVersion !== undefined
    ? dialogueInput.dialogueAudioVersion : dialogueInput?.drivenAudioUrl
  const currentAudio = version(shot.audioUrl)
  const active = getEpisodeAudioRevision(shot.episodeId)
  const expected = active?.timeline.find(item => item.shotId === shot.id)
  const lockMismatch = Boolean(active && video && (!matchesLockedShot(shot, expected) || !audioVersion))
  const dialogueChanged = lockMismatch || (audioVersion !== undefined && version(audioVersion) !== currentAudio)
  const reasons: ReviewReason[] = []
  if (openingChanged) reasons.push('opening_changed')
  if (dialogueChanged) reasons.push('dialogue_audio_changed')

  return {
    storyboard_id: shot.id, shot_number: shot.storyboardNumber, reasons,
    // Bind an export acknowledgement to the exact take and input versions without exposing paths to the client.
    revision: createHash('sha256').update(JSON.stringify([
      video, usedFrame, currentOpening, predecessor?.id, predecessorVideo, audioVersion, currentAudio,
      active?.id, active ? shot.dialogue : undefined, active ? shot.storyboardNumber : undefined,
    ])).digest('hex'),
  }
}

export class RenderInputReviewRequired extends Error {
  constructor(
    readonly issues: ReturnType<typeof reviewRenderInputs>[],
    readonly reviewToken: string,
  ) {
    super('Frame acuan atau audio berubah sejak render. Tinjau shot sebelum mengekspor.')
  }
}

export function verifyRenderInputs(shots: Shot[], useMixedAudio: boolean, reviewedToken?: string, requireLockedAudio = false) {
  const reviews = shots.map(shot => reviewRenderInputs(shot, useMixedAudio))
  const issues = reviews.filter(review => review.reasons.length)
  if (requireLockedAudio) {
    const wrongAudio = issues.filter(review => review.reasons.includes('dialogue_audio_changed'))
    if (wrongAudio.length) throw new Error(`Audio Induk berubah pada shot ${wrongAudio.map(review => review.shot_number).join(', ')}. Render ulang dengan WAV terkunci sebelum ekspor.`)
  }
  if (!issues.length) return
  const token = createHash('sha256').update(JSON.stringify(reviews)).digest('hex')
  if (token !== reviewedToken) throw new RenderInputReviewRequired(issues, token)
}
