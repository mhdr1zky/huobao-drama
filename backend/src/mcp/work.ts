import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { and, asc, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm'
import sharp from 'sharp'
import { db, schema } from '../db/index.js'
import { getContentLanguage } from '../services/app-settings.js'
import { getActiveConfigId } from '../services/ai.js'
import { importAllAssets } from '../services/asset-import.js'
import { createStoryboardDraft, finalizeStoryboardDraft, type StoryboardDraftRow } from '../services/storyboard-draft.js'
import { safeTaskError } from '../services/video-download.js'
import { now } from '../utils/response.js'
import { generateImageThumb, getAbsolutePath, saveUploadedFile } from '../utils/storage.js'
import { agentInbox, agentModeEnabled } from './connection.js'

export class WorkError extends Error {}

type AssetKind = 'character' | 'prop' | 'scene'
const assetTables = { character: schema.characters, prop: schema.props, scene: schema.scenes }

export function findProjects(afterId: number) {
  return db.select({ id: schema.dramas.id, title: schema.dramas.title }).from(schema.dramas)
    .where(and(isNull(schema.dramas.deletedAt), gt(schema.dramas.id, afterId)))
    .orderBy(schema.dramas.id).limit(50).all()
}

export function findEpisodes(dramaId: number, afterId: number) {
  const table = schema.episodes
  return db.select({ id: table.id, number: table.episodeNumber, title: table.title }).from(table)
    .where(and(eq(table.dramaId, dramaId), isNull(table.deletedAt), gt(table.id, afterId)))
    .orderBy(table.id).limit(100).all()
}

export async function importChapter(input: {
  novel_title: string; chapter_number: number; chapter_title: string; source_text: string
}) {
  const videoConfigId = await getActiveConfigId('video')
  const { dramas, episodes } = schema

  return db.transaction(() => {
    if (!agentModeEnabled()) throw new WorkError('Mode Agent AI is disabled.')

    const projects = db.select({ id: dramas.id }).from(dramas)
      .where(and(eq(dramas.title, input.novel_title), isNull(dramas.deletedAt))).limit(2).all()
    if (projects.length > 1) throw new WorkError('Multiple active projects have this novel title. Resolve the duplicate titles before importing.')

    const timestamp = now()
    const project = projects[0] ?? db.insert(dramas).values({
      title: input.novel_title, createdAt: timestamp, updatedAt: timestamp,
    }).returning({ id: dramas.id }).get()

    const existing = db.select({ id: episodes.id, title: episodes.title, content: episodes.content }).from(episodes)
      .where(and(eq(episodes.dramaId, project.id), eq(episodes.episodeNumber, input.chapter_number), isNull(episodes.deletedAt)))
      .limit(2).all()
    const chapter = existing[0]
    if (chapter) {
      if (existing.length > 1 || chapter.title !== input.chapter_title || chapter.content !== input.source_text) {
        throw new WorkError('This chapter number already exists with different or ambiguous content. The existing episode was kept.')
      }
      return { projectId: project.id, episodeId: chapter.id, created: false }
    }

    const episode = db.insert(episodes).values({
      dramaId: project.id, episodeNumber: input.chapter_number, title: input.chapter_title,
      content: input.source_text, videoConfigId, createdAt: timestamp, updatedAt: timestamp,
    }).returning({ id: episodes.id }).get()
    db.update(dramas).set({ updatedAt: timestamp }).where(eq(dramas.id, project.id)).run()
    return { projectId: project.id, episodeId: episode.id, created: true }
  }, { behavior: 'immediate' })
}

function readEpisode(episodeId: number) {
  const episode = db.select({
    id: schema.episodes.id, dramaId: schema.episodes.dramaId, title: schema.episodes.title,
    videoLanguage: schema.episodes.videoLanguage, content: schema.episodes.content, scriptContent: schema.episodes.scriptContent,
    description: schema.episodes.description, number: schema.episodes.episodeNumber,
  }).from(schema.episodes).where(and(eq(schema.episodes.id, episodeId), isNull(schema.episodes.deletedAt))).get()
  if (!episode) throw new WorkError('Episode not found.')
  const project = db.select({
    id: schema.dramas.id, title: schema.dramas.title, description: schema.dramas.description,
    style: schema.dramas.style, aspectRatio: schema.dramas.aspectRatio, genre: schema.dramas.genre, mood: schema.dramas.mood,
  }).from(schema.dramas).where(and(eq(schema.dramas.id, episode.dramaId), isNull(schema.dramas.deletedAt))).get()
  if (!project) throw new WorkError('Project not found.')
  return { episode, project }
}

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function linkedIds(episodeId: number) {
  return {
    characters: db.select({ id: schema.episodeCharacters.characterId }).from(schema.episodeCharacters)
      .where(eq(schema.episodeCharacters.episodeId, episodeId)).orderBy(schema.episodeCharacters.characterId).all().map(row => row.id),
    props: db.select({ id: schema.episodeProps.propId }).from(schema.episodeProps)
      .where(eq(schema.episodeProps.episodeId, episodeId)).orderBy(schema.episodeProps.propId).all().map(row => row.id),
    scenes: db.select({ id: schema.episodeScenes.sceneId }).from(schema.episodeScenes)
      .where(eq(schema.episodeScenes.episodeId, episodeId)).orderBy(schema.episodeScenes.sceneId).all().map(row => row.id),
  }
}

export function episodeContext(episodeId: number) {
  const { episode, project } = readEpisode(episodeId)
  const characters = db.select().from(schema.characters)
    .where(and(eq(schema.characters.dramaId, project.id), isNull(schema.characters.deletedAt))).orderBy(schema.characters.id).all()
  const props = db.select().from(schema.props)
    .where(and(eq(schema.props.dramaId, project.id), isNull(schema.props.deletedAt))).orderBy(schema.props.id).all()
  const scenes = db.select().from(schema.scenes)
    .where(and(eq(schema.scenes.dramaId, project.id), isNull(schema.scenes.deletedAt))).orderBy(schema.scenes.id).all()
  const shots = db.select().from(schema.storyboards)
    .where(and(eq(schema.storyboards.episodeId, episodeId), isNull(schema.storyboards.deletedAt)))
    .orderBy(asc(schema.storyboards.storyboardNumber), asc(schema.storyboards.id)).all()
  const shotCharacters = db.select({ shotId: schema.storyboardCharacters.storyboardId, assetId: schema.storyboardCharacters.characterId })
    .from(schema.storyboardCharacters).innerJoin(schema.storyboards, eq(schema.storyboardCharacters.storyboardId, schema.storyboards.id))
    .where(and(eq(schema.storyboards.episodeId, episodeId), isNull(schema.storyboards.deletedAt)))
    .orderBy(schema.storyboardCharacters.storyboardId, schema.storyboardCharacters.characterId).all()
  const shotProps = db.select({ shotId: schema.storyboardProps.storyboardId, assetId: schema.storyboardProps.propId })
    .from(schema.storyboardProps).innerJoin(schema.storyboards, eq(schema.storyboardProps.storyboardId, schema.storyboards.id))
    .where(and(eq(schema.storyboards.episodeId, episodeId), isNull(schema.storyboards.deletedAt)))
    .orderBy(schema.storyboardProps.storyboardId, schema.storyboardProps.propId).all()
  const links = linkedIds(episodeId)
  const language = getContentLanguage(episodeId)
  const revision = fingerprint({ episode, project, characters, props, scenes, shots, shotCharacters, shotProps, links, language })
  return {
    revision, episode, project, language,
    characters: characters.map(({ id, name, role, description, appearance, styling, finalPrompt, imageUrl, referenceImages }) =>
      ({ id, name, role, description, appearance, styling, finalPrompt, imageUrl, referenceImages, linked: links.characters.includes(id) })),
    props: props.map(({ id, name, type, description, prompt, finalPrompt, imageUrl, referenceImages }) =>
      ({ id, name, type, description, prompt, finalPrompt, imageUrl, referenceImages, linked: links.props.includes(id) })),
    scenes: scenes.map(({ id, location, time, prompt, finalPrompt, lighting, imageUrl }) =>
      ({ id, location, time, prompt, finalPrompt, lighting, imageUrl, linked: links.scenes.includes(id) })),
    shots: shots.map(({ id, storyboardNumber, description, title, location, time, shotType, angle, movement, atmosphere,
      duration, dialogue, imagePrompt, videoPrompt, sceneId, composedImage, firstFrameImage, videoUrl }) => ({
      id, storyboardNumber, description, title, location, time, shotType, angle, movement, atmosphere,
      duration, dialogue, imagePrompt, videoPrompt, sceneId, composedImage, firstFrameImage, videoUrl,
      characterIds: shotCharacters.filter(item => item.shotId === id).map(item => item.assetId),
      propIds: shotProps.filter(item => item.shotId === id).map(item => item.assetId),
    })),
  }
}

type EpisodeContext = ReturnType<typeof episodeContext>

export function inspectEpisode(episodeId: number) {
  const { revision, episode, characters, props, scenes, shots } = episodeContext(episodeId)
  const tasks = schema.sysTask
  const render = db.select({
    id: tasks.id, shotId: tasks.storyboardId, type: tasks.type, provider: tasks.provider, model: tasks.model,
    stage: tasks.stage, status: tasks.status, errorCode: tasks.errorCode, error: tasks.errorMsg, updatedAt: tasks.updatedAt,
  }).from(tasks).where(and(eq(tasks.dramaId, episode.dramaId), or(
    inArray(tasks.storyboardId, shots.map(row => row.id)),
    inArray(tasks.characterId, characters.filter(row => row.linked).map(row => row.id)),
    inArray(tasks.propId, props.filter(row => row.linked).map(row => row.id)),
    inArray(tasks.sceneId, scenes.filter(row => row.linked).map(row => row.id)),
  ))).orderBy(desc(tasks.id)).limit(25).all()
  return {
    revision, hasSource: Boolean(episode.content?.trim()), hasRewrite: Boolean(episode.scriptContent?.trim()),
    shotCount: shots.length,
    missingCharacterImages: characters.filter(row => row.linked && !row.imageUrl).map(({ id, name }) => ({ id, name })),
    missingPropImages: props.filter(row => row.linked && !row.imageUrl).map(({ id, name }) => ({ id, name })),
    missingSceneImages: scenes.filter(row => row.linked && !row.imageUrl).map(({ id, location }) => ({ id, location })),
    shotsMissingVideoPrompt: shots.filter(row => !row.videoPrompt?.trim()).map(row => row.id),
    shotsMissingImagePrompt: shots.filter(row => !row.imagePrompt?.trim()).map(row => row.id),
    shotsMissingKeyframe: shots.filter(row => !row.firstFrameImage && !row.composedImage).map(row => row.id),
    recentGenerationTasks: render.map(row => ({ ...row, error: row.error ? safeTaskError(row.error) : null })),
  }
}

export function listWork(episodeId: number) {
  readEpisode(episodeId)
  return db.select().from(schema.agentWork).where(eq(schema.agentWork.episodeId, episodeId))
    .orderBy(desc(schema.agentWork.updatedAt), desc(schema.agentWork.id)).limit(30).all()
}

function readWork(workId: string) {
  const task = db.select().from(schema.agentWork).where(eq(schema.agentWork.id, workId)).get()
  if (!task) throw new WorkError('Agent work not found. Check the ID or use list_work.')
  return task
}

export function startWork(input: { work_id: string; episode_id: number; objective: string }) {
  readEpisode(input.episode_id)
  const timestamp = now()
  db.insert(schema.agentWork).values({
    id: input.work_id, episodeId: input.episode_id, objective: input.objective, handoff: '',
    status: 'in_progress', version: 1, createdAt: timestamp, updatedAt: timestamp,
  }).onConflictDoNothing().run()
  const work = readWork(input.work_id)
  if (work.episodeId !== input.episode_id || work.objective !== input.objective) {
    throw new WorkError('This work ID already belongs to another objective or episode.')
  }
  return { work, revision: episodeContext(work.episodeId).revision }
}

export function getWork(workId: string) {
  const work = readWork(workId)
  const context = episodeContext(work.episodeId)
  const writes = db.select({
    requestId: schema.agentWorkWrites.requestId, tool: schema.agentWorkWrites.tool,
    result: schema.agentWorkWrites.result, createdAt: schema.agentWorkWrites.createdAt,
  }).from(schema.agentWorkWrites).where(eq(schema.agentWorkWrites.workId, workId))
    .orderBy(desc(schema.agentWorkWrites.createdAt), desc(schema.agentWorkWrites.requestId)).limit(30).all()
  return { work, context, recentWrites: writes.map(write => ({ ...write, result: JSON.parse(write.result) as object })) }
}

type WorkWrite = { work_id: string; request_id: string }
type EpisodeWrite = WorkWrite & { expected_revision: string }

function priorResult(input: WorkWrite, tool: string) {
  const previous = db.select().from(schema.agentWorkWrites)
    .where(and(eq(schema.agentWorkWrites.workId, input.work_id), eq(schema.agentWorkWrites.requestId, input.request_id))).get()
  if (!previous) return null
  if (previous.tool !== tool || previous.fingerprint !== fingerprint(input)) {
    throw new WorkError('This request ID was used with different arguments. Use a new request ID for a new operation.')
  }
  return JSON.parse(previous.result) as Record<string, unknown>
}

function recordWrite(input: WorkWrite, tool: string, result: object, createdAt: string) {
  db.insert(schema.agentWorkWrites).values({
    workId: input.work_id, requestId: input.request_id, tool, fingerprint: fingerprint(input),
    result: JSON.stringify(result), createdAt,
  }).run()
}

export function checkpointWork(input: WorkWrite & {
  expected_version: number; status: 'in_progress' | 'blocked' | 'completed'; handoff: string
}) {
  return db.transaction(() => {
    const work = readWork(input.work_id)
    readEpisode(work.episodeId)
    const previous = priorResult(input, 'checkpoint_work')
    if (previous) return previous
    if (work.version !== input.expected_version) {
      throw new WorkError('Work changed. Call get_work and merge the latest handoff before updating it.')
    }
    const timestamp = now()
    const version = work.version + 1
    db.update(schema.agentWork).set({ status: input.status, handoff: input.handoff, version, updatedAt: timestamp })
      .where(eq(schema.agentWork.id, work.id)).run()
    const result = { workId: work.id, version, status: input.status }
    recordWrite(input, 'checkpoint_work', result, timestamp)
    return result
  })
}

function writeEpisode(input: EpisodeWrite, tool: string, apply: (context: EpisodeContext, timestamp: string) => object) {
  return db.transaction(() => {
    if (!agentModeEnabled()) throw new WorkError('Mode Agent AI is disabled.')
    const work = readWork(input.work_id)
    const context = episodeContext(work.episodeId)
    const previous = priorResult(input, tool)
    if (previous) return previous
    if (work.status === 'completed') throw new WorkError('This work is completed. Reopen it with checkpoint_work or start a new task.')
    if (input.expected_revision !== context.revision) {
      throw new WorkError('Episode changed. Reload get_episode_context and reconcile edits before retrying.')
    }
    const timestamp = now()
    const result = { ...apply(context, timestamp), revision: episodeContext(work.episodeId).revision }
    db.update(schema.agentWork).set({ updatedAt: timestamp, version: work.version + 1 })
      .where(eq(schema.agentWork.id, work.id)).run()
    recordWrite(input, tool, result, timestamp)
    return result
  })
}

export function saveScript(input: EpisodeWrite & { script: string; replace_existing?: boolean }) {
  return writeEpisode(input, 'save_script', ({ episode }, updatedAt) => {
    if (!episode.videoLanguage && !episode.scriptContent?.trim()) throw new WorkError('Pilih bahasa video di AI Writer terlebih dahulu.')
    if (episode.scriptContent?.trim() && episode.scriptContent !== input.script && !input.replace_existing) {
      throw new WorkError('A rewrite already exists. Ask the user before setting replace_existing.')
    }
    db.update(schema.episodes).set({ scriptContent: input.script, updatedAt }).where(eq(schema.episodes.id, episode.id)).run()
    return { episodeId: episode.id, saved: true }
  })
}

export function saveAssets(input: EpisodeWrite & { assets: Parameters<typeof importAllAssets>[2]; update_existing?: boolean }) {
  return writeEpisode(input, 'save_assets', ({ episode }) =>
    importAllAssets(episode.dramaId, episode.id, input.assets, input.update_existing ?? false))
}

export function saveStoryboard(input: EpisodeWrite & { shots: StoryboardDraftRow[]; replace_existing?: boolean }) {
  return writeEpisode(input, 'save_storyboard', ({ episode, shots }) => {
    if (shots.length) {
      if (!input.replace_existing) {
        throw new WorkError('Storyboard exists. Use update_shot_prompts for gaps or get explicit approval to replace the full storyboard.')
      }
      const audio = schema.episodeAudioRevisions
      const lockedAudio = db.select({ id: audio.id }).from(audio)
        .where(and(eq(audio.episodeId, episode.id), isNull(audio.releasedAt))).get()
      const tasks = schema.sysTask
      const render = db.select({ id: tasks.id }).from(tasks).where(and(
        inArray(tasks.storyboardId, shots.map(row => row.id)),
        inArray(tasks.status, ['processing', 'pending', 'running', 'completed']),
      )).get()
      if (lockedAudio || render || shots.some(row => row.composedImage || row.firstFrameImage || row.videoUrl)) {
        throw new WorkError('This storyboard has attached or active production work. Edit its existing shots before regenerating the whole storyboard.')
      }
    }
    const draft = createStoryboardDraft({ episodeId: episode.id, dramaId: episode.dramaId })
    draft.rows = new Map(input.shots.map(shot => [shot.shot_number, shot]))
    if (draft.rows.size !== input.shots.length) throw new WorkError('Duplicate shot numbers.')
    draft.finalized = true
    return finalizeStoryboardDraft(draft)
  })
}

export function updateShotPrompts(input: EpisodeWrite & { shots: { shot_id: number; image_prompt?: string; video_prompt?: string }[]; replace_existing?: boolean }) {
  return writeEpisode(input, 'update_shot_prompts', ({ shots }, updatedAt) => {
    for (const patch of input.shots) {
      const shot = shots.find(row => row.id === patch.shot_id)
      if (!shot) throw new WorkError(`Shot ${patch.shot_id} does not belong to this episode.`)
      if (!input.replace_existing && (
        (patch.image_prompt !== undefined && shot.imagePrompt && shot.imagePrompt !== patch.image_prompt) ||
        (patch.video_prompt !== undefined && shot.videoPrompt && shot.videoPrompt !== patch.video_prompt)
      )) throw new WorkError(`Shot ${shot.id} already has a prompt. Ask the user before overwriting.`)
      db.update(schema.storyboards).set({ imagePrompt: patch.image_prompt, videoPrompt: patch.video_prompt, updatedAt })
        .where(eq(schema.storyboards.id, shot.id)).run()
    }
    return { updated: input.shots.length }
  })
}

function resolveStaticPath(url: string | null | undefined) {
  const referenceFile = url?.replace(/^\//, '')
  return referenceFile && /^static\/[\w./-]+$/.test(referenceFile) && !referenceFile.split('/').includes('..')
    ? getAbsolutePath(referenceFile) : null
}

export function getAssetBrief(workId: string, kind: AssetKind, assetId: number) {
  const work = readWork(workId)
  const { project, characters, props, scenes, language, revision } = episodeContext(work.episodeId)
  const asset = { character: characters, prop: props, scene: scenes }[kind].find(row => row.id === assetId)
  if (!asset) throw new WorkError('Asset does not belong to the project.')
  return {
    kind, asset, project, language, revision, inbox: agentInbox(workId),
    referenceFile: resolveStaticPath(asset.imageUrl),
  }
}

export function getShotBrief(workId: string, shotId: number) {
  const work = readWork(workId)
  const { project, characters, props, scenes, shots, language, revision } = episodeContext(work.episodeId)
  const shot = shots.find(row => row.id === shotId)
  if (!shot) throw new WorkError('Shot does not belong to this episode.')
  return {
    shot,
    scene: shot.sceneId ? scenes.find(row => row.id === shot.sceneId) ?? null : null,
    characters: characters.filter(row => shot.characterIds.includes(row.id)),
    props: props.filter(row => shot.propIds.includes(row.id)),
    project,
    language,
    revision,
    inbox: agentInbox(workId),
    existingFrames: {
      firstFrame: resolveStaticPath(shot.firstFrameImage),
      composed: resolveStaticPath(shot.composedImage),
    },
  }
}

const imageLimit = 20 * 1024 * 1024

async function loadInboxImage(inbox: string, filename: string) {
  const target = path.join(inbox, filename)
  let handle: fs.promises.FileHandle | undefined
  try {
    if ((await fs.promises.realpath(target)) !== path.join(await fs.promises.realpath(inbox), filename) ||
        !(await fs.promises.lstat(target)).isFile()) throw new Error('Not a regular inbox file')
    handle = await fs.promises.open(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0))
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size === 0 || stat.size > imageLimit) throw new Error('Invalid image size')
    const bytes = Buffer.alloc(stat.size)
    if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw new Error('Incomplete image')
    const image = sharp(bytes, { limitInputPixels: 25_000_000, failOn: 'error' })
    const metadata = await image.metadata()
    if (!['png', 'jpeg', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) > 1) throw new Error('Unsupported image')
    return await image.rotate().webp({ quality: 92 }).toBuffer()
  } catch {
    throw new WorkError('Place a readable PNG, JPEG, or WebP file in this work inbox (max 20 MiB and 25 megapixels).')
  } finally {
    await handle?.close()
  }
}

async function importInboxImage<T extends { url: string }>(
  input: EpisodeWrite & { filename: string },
  toolName: string,
  subDir: string,
  resolveInbox: () => string,
  apply: (context: EpisodeContext, stored: string) => T,
) {
  const previous = priorResult(input, toolName)
  if (previous) {
    readEpisode(readWork(input.work_id).episodeId)
    return previous
  }
  const inbox = resolveInbox()
  const bytes = await loadInboxImage(inbox, input.filename)
  const stored = await saveUploadedFile(Uint8Array.from(bytes).buffer, subDir, 'agent.webp')
  try {
    const result = writeEpisode(input, toolName, context => apply(context, stored))
    if ('url' in result && result.url === '/' + stored) {
      await generateImageThumb(stored)
    } else {
      await fs.promises.rm(getAbsolutePath(stored), { force: true })
    }
    return result
  } catch (error) {
    await fs.promises.rm(getAbsolutePath(stored), { force: true })
    throw error
  }
}

export async function attachImage(input: EpisodeWrite & { kind: AssetKind; asset_id: number; filename: string; replace_existing?: boolean }) {
  return importInboxImage(
    input,
    'attach_asset_image',
    'uploads',
    () => getAssetBrief(input.work_id, input.kind, input.asset_id).inbox,
    (context, stored) => {
      const assets = { character: context.characters, prop: context.props, scene: context.scenes }[input.kind]
      const asset = assets.find(row => row.id === input.asset_id)
      if (!asset) throw new WorkError('Asset does not belong to the project.')
      if (asset.imageUrl && !input.replace_existing) throw new WorkError('Asset already has an image. Ask the user before replacing it.')
      const table = assetTables[input.kind]
      db.update(table).set({ imageUrl: '/' + stored, localPath: stored, updatedAt: now() }).where(eq(table.id, asset.id)).run()
      return { assetId: asset.id, url: '/' + stored }
    },
  )
}

type ShotFrameKind = 'first_frame' | 'composed'

export async function attachShotImage(input: EpisodeWrite & { shot_id: number; frame_type?: ShotFrameKind; filename: string; replace_existing?: boolean }) {
  const frameType: ShotFrameKind = input.frame_type ?? 'first_frame'
  return importInboxImage(
    input,
    'attach_shot_image',
    'images',
    () => getShotBrief(input.work_id, input.shot_id).inbox,
    (context, stored) => {
      const shot = context.shots.find(row => row.id === input.shot_id)
      if (!shot) throw new WorkError('Shot does not belong to this episode.')
      const current = frameType === 'first_frame' ? shot.firstFrameImage : shot.composedImage
      if (current && !input.replace_existing) throw new WorkError(`Shot already has a ${frameType} image. Ask the user before replacing it.`)
      const patch = frameType === 'first_frame' ? { firstFrameImage: stored } : { composedImage: stored }
      db.update(schema.storyboards).set({ ...patch, updatedAt: now() }).where(eq(schema.storyboards.id, shot.id)).run()
      return { shotId: shot.id, frameType, url: '/' + stored }
    },
  )
}
