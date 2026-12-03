import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import { success, created, now, badRequest } from '../utils/response.js'
import { toSnakeCase } from '../utils/transform.js'
import { logTaskPayload, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import { HTTPException } from 'hono/http-exception'
import { generateShotAudio, planShotAudio } from '../services/shot-audio.js'
import { muxShotAudio } from '../services/ffmpeg-audio-mix.js'
import { prepareShotSfx } from '../services/shot-sfx.js'
import { generateVideo } from '../services/generation.js'
import { queueSceneAnchor } from '../services/scene-anchor.js'

const app = new Hono()

app.get('/:id/audio-plan', async c => {
  try {
    const { shot, payload } = await planShotAudio(Number(c.req.param('id')))
    return success(c, { ready: true, has_audio: !!shot.audioUrl, characters: payload.inputs.reduce((sum, input) => sum + input.text.length, 0) })
  } catch (error) {
    if (error instanceof HTTPException) return c.json({ code: error.status, message: error.message }, error.status)
    return badRequest(c, (error as Error).message)
  }
})
app.post('/:id/generate-audio', async c => {
  const body = await c.req.json().catch(() => null)
  if (!body || typeof body.replace !== 'boolean') return badRequest(c, 'Parameter replace harus boolean.')
  try { return success(c, await generateShotAudio(Number(c.req.param('id')), body.replace)) }
  catch (error) {
    if (error instanceof HTTPException) return c.json({ code: error.status, message: error.message }, error.status)
    return badRequest(c, (error as Error).message)
  }
})

app.post('/:id/generate-sfx', async c => {
  try { return success(c, { generated: await prepareShotSfx(Number(c.req.param('id'))) }) }
  catch (error) { return badRequest(c, (error as Error).message) }
})

app.post('/:id/mux-audio', async c => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  try {
    const result = await muxShotAudio(id, {
      keepVideoAudio: body?.keep_video_audio !== undefined ? Boolean(body.keep_video_audio) : undefined,
      videoAudioVolume: typeof body?.video_audio_volume === 'number' ? body.video_audio_volume : undefined,
      dialogueVolume: typeof body?.dialogue_volume === 'number' ? body.dialogue_volume : undefined,
      sfxVolume: typeof body?.sfx_volume === 'number' ? body.sfx_volume : undefined,
      autoDucking: body?.auto_ducking !== undefined ? Boolean(body.auto_ducking) : undefined,
    })
    return success(c, result)
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.post('/:id/lipsync', async c => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  try {
    const [sb] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id))
    if (!sb) return badRequest(c, 'Storyboard tidak ditemukan')
    if (!sb.videoUrl) return badRequest(c, 'Shot belum memiliki video untuk disinkronkan')
    if (!sb.audioUrl) return badRequest(c, 'Shot belum memiliki audio dialog (audio_url)')
    const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, sb.episodeId))
    const taskId = await generateVideo({
      storyboardId: sb.id,
      dramaId: ep?.dramaId,
      prompt: sb.videoPrompt || sb.description || 'Lip-sync pass',
      referenceVideoUrls: [sb.videoUrl],
      drivenAudioUrl: sb.audioUrl,
      audioDrivenMode: 'lipsync_postpass',
      workflowPreset: 'lipsync_postpass',
      configId: body?.config_id || ep?.videoConfigId || undefined,
      forceNew: true,
    })
    return success(c, { task_id: taskId, status: 'processing' })
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

async function syncStoryboardCharacters(storyboardId: number, characterIds: number[]) {
  await db.delete(schema.storyboardCharacters)
    .where(eq(schema.storyboardCharacters.storyboardId, storyboardId))


  const uniqueIds = [...new Set((characterIds || []).filter(Boolean))]
  if (!uniqueIds.length) return

  for (const characterId of uniqueIds) {
    await db.insert(schema.storyboardCharacters).values({
      storyboardId,
      characterId,
    })
  }
}

async function getStoryboardCharacterIds(storyboardId: number) {
  const links = await db.select().from(schema.storyboardCharacters)
    .where(eq(schema.storyboardCharacters.storyboardId, storyboardId))
  return links.map(link => link.characterId)
}

async function syncStoryboardProps(storyboardId: number, propIds: number[]) {
  await db.delete(schema.storyboardProps)
    .where(eq(schema.storyboardProps.storyboardId, storyboardId))

  const uniqueIds = [...new Set((propIds || []).filter(Boolean))]
  if (!uniqueIds.length) return

  for (const propId of uniqueIds) {
    await db.insert(schema.storyboardProps).values({
      storyboardId,
      propId,
    })
  }
}

async function getStoryboardPropIds(storyboardId: number) {
  const links = await db.select().from(schema.storyboardProps)
    .where(eq(schema.storyboardProps.storyboardId, storyboardId))
  return links.map(link => link.propId)
}

async function validateStoryboardBindings(episodeId: number, sceneId: number | null | undefined, characterIds: number[] | undefined, propIds?: number[] | undefined) {
  const sceneLinks = await db.select().from(schema.episodeScenes)
    .where(eq(schema.episodeScenes.episodeId, episodeId))
  const episodeSceneIds = new Set(sceneLinks.map(link => link.sceneId))
  const characterLinks = await db.select().from(schema.episodeCharacters)
    .where(eq(schema.episodeCharacters.episodeId, episodeId))
  const episodeCharacterIds = new Set(characterLinks.map(link => link.characterId))
  const propLinks = await db.select().from(schema.episodeProps)
    .where(eq(schema.episodeProps.episodeId, episodeId))
  const episodePropIds = new Set(propLinks.map(link => link.propId))

  if (sceneId != null && !episodeSceneIds.has(sceneId)) {
    throw new Error('scene_id 必须来自当前集已关联场景')
  }

  const invalidCharacterIds = (characterIds || []).filter(id => !episodeCharacterIds.has(id))
  if (invalidCharacterIds.length) {
    throw new Error('character_ids 必须来自当前集已关联角色')
  }

  const invalidPropIds = (propIds || []).filter(id => !episodePropIds.has(id))
  if (invalidPropIds.length) {
    throw new Error('prop_ids 必须来自当前集已关联道具')
  }
}

// POST /storyboards
app.post('/', async (c) => {
  const body = await c.req.json()
  const ts = now()
  logTaskStart('StoryboardAPI', 'create', {
    episodeId: body.episode_id,
    shotNumber: body.storyboard_number || 1,
    sceneId: body.scene_id,
    characterIds: body.character_ids,
  })
  logTaskPayload('StoryboardAPI', 'create body', body)
  await validateStoryboardBindings(body.episode_id, body.scene_id, body.character_ids, body.prop_ids)
  const res = await db.insert(schema.storyboards).values({
    episodeId: body.episode_id,
    storyboardNumber: body.storyboard_number || 1,
    title: body.title,
    description: body.description,
    sceneId: body.scene_id,
    duration: body.duration || 10,
    createdAt: ts,
    updatedAt: ts,
  })
  await syncStoryboardCharacters(getInsertId(res), body.character_ids || [])
  await syncStoryboardProps(getInsertId(res), body.prop_ids || [])
  const [result] = await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.id, getInsertId(res)))
  logTaskSuccess('StoryboardAPI', 'create', {
    storyboardId: result.id,
    episodeId: result.episodeId,
    shotNumber: result.storyboardNumber,
  })
  return created(c, {
    ...toSnakeCase(result),
    character_ids: await getStoryboardCharacterIds(result.id),
    prop_ids: await getStoryboardPropIds(result.id),
  })
})

// PUT /storyboards/:id
app.put('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json()
  const [storyboard] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id))
  if (!storyboard) return badRequest(c, '镜头不存在')
  logTaskStart('StoryboardAPI', 'update', {
    storyboardId: id,
    episodeId: storyboard.episodeId,
    fields: Object.keys(body),
  })
  logTaskPayload('StoryboardAPI', 'update body', body)

  const fieldMap: Record<string, string> = {
    title: 'title', description: 'description', shot_type: 'shotType',
    angle: 'angle', movement: 'movement', duration: 'duration',
    video_prompt: 'videoPrompt',
    image_prompt: 'imagePrompt', scene_id: 'sceneId', location: 'location',
    time: 'time', atmosphere: 'atmosphere', result: 'result',
    dialogue: 'dialogue',
    bgm_prompt: 'bgmPrompt', sound_effect: 'soundEffect',
    video_url: 'videoUrl', audio_url: 'audioUrl', audio_name: 'audioName',
    sfx_audio_url: 'sfxAudioUrl', sfx_audio_name: 'sfxAudioName',
    first_frame_image: 'firstFrameImage', last_frame_image: 'lastFrameImage',
  }

  const updates: Record<string, any> = { updatedAt: now() }
  if (Object.hasOwn(body, 'facial_continuity')) {
    if (typeof body.facial_continuity !== 'string' || body.facial_continuity.length > 500) {
      return badRequest(c, 'Kondisi wajah maksimal 500 karakter.')
    }
    updates.facialContinuity = body.facial_continuity.trim() || null
  }
  for (const [snakeKey, camelKey] of Object.entries(fieldMap)) {
    if (snakeKey in body) updates[camelKey] = body[snakeKey]
  }
  if ('video_url' in body && body.video_url !== storyboard.videoUrl && !('last_frame_image' in body)) {
    updates.lastFrameImage = null
  }

  await validateStoryboardBindings(
    storyboard.episodeId,
    'scene_id' in body ? body.scene_id : storyboard.sceneId,
    'character_ids' in body ? body.character_ids : await getStoryboardCharacterIds(id),
    'prop_ids' in body ? body.prop_ids : await getStoryboardPropIds(id),
  )

  await db.update(schema.storyboards).set(updates).where(eq(schema.storyboards.id, id))
  if ('video_url' in body || 'last_frame_image' in body) queueSceneAnchor(storyboard.episodeId, id)
  if ('character_ids' in body) await syncStoryboardCharacters(id, body.character_ids || [])
  if ('prop_ids' in body) await syncStoryboardProps(id, body.prop_ids || [])
  logTaskSuccess('StoryboardAPI', 'update', {
    storyboardId: id,
    updatedFields: Object.keys(updates),
    characterIds: body.character_ids,
    propIds: body.prop_ids,
  })
  return success(c)
})

// DELETE /storyboards/:id
app.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  logTaskStart('StoryboardAPI', 'delete', { storyboardId: id })
  const shot = db.select({ episodeId: schema.storyboards.episodeId }).from(schema.storyboards)
    .where(eq(schema.storyboards.id, id)).get()
  await db.delete(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, id))
  await db.delete(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, id))
  await db.delete(schema.storyboards).where(eq(schema.storyboards.id, id))
  if (shot) queueSceneAnchor(shot.episodeId)
  logTaskSuccess('StoryboardAPI', 'delete', { storyboardId: id })
  return success(c)
})

export default app
