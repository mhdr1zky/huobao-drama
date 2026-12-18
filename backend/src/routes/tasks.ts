import { Hono } from 'hono'
import { and, desc, eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { success, created, badRequest } from '../utils/response.js'
import { cancelVideoTask, findVideoRequest, generateImage, generateVideo, recoverVideoTask, resolveDramaAspectRatio } from '../services/generation.js'
import { safeTaskError } from '../services/video-download.js'
import { getActiveConfig, getConfigById } from '../services/ai.js'
import { resolveStoryboardVoiceReferences } from '../services/character-voice-references.js'
import { incomingSceneAnchorSource, type OpeningReference } from '../services/scene-anchor.js'
import { renderInputArchive } from '../services/render-input-review.js'
import { nativeVisualPrompt } from '../../../shared/video-audio.mjs'
import { logTaskError, logTaskPayload, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'

const app = new Hono()

app.post('/:id/cancel', async c => {
  const id = Number(c.req.param('id'))
  if (!Number.isSafeInteger(id) || id < 1) return badRequest(c, 'ID render tidak valid.')
  try {
    await cancelVideoTask(id)
    return success(c, { id, status: 'cancelled' })
  } catch (error) { return c.json({ code: 409, message: safeTaskError(error) }, 409) }
})

app.post('/:id/recover', async c => {
  try {
    await recoverVideoTask(Number(c.req.param('id')))
    return success(c, { id: Number(c.req.param('id')) })
  } catch (error) { return badRequest(c, safeTaskError(error)) }
})

app.get('/:id/diagnostics', async c => {
  const [task] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, Number(c.req.param('id'))))
  if (!task) return badRequest(c, '任务不存在')
  return success(c, { id: task.id, upstreamTaskId: task.taskId, provider: task.provider, model: task.model,
    status: task.status, stage: task.stage, errorCode: task.errorCode, error: safeTaskError(task.errorMsg),
    hasResult: !!task.resultUrl, hasLocalFile: !!task.localPath, createdAt: task.createdAt, updatedAt: task.updatedAt,
    version: process.env.HUOBAO_VERSION || 'development' })
})

type TaskType = 'image' | 'video'

const WAN_MEDIA_TYPES = new Set([
  'first_frame',
  'last_frame',
  'reference_image',
  'reference_video',
  'reference_audio',
  'file',
  'link',
])

/**
 * 兼容项目原有扁平入参，也支持 Wan 3.0 官方 model/input/parameters 结构。
 */
function normalizeVideoRequest(body: any) {
  const input = body.input && typeof body.input === 'object' && !Array.isArray(body.input) ? body.input : {}
  const parameters = body.parameters && typeof body.parameters === 'object' && !Array.isArray(body.parameters)
    ? body.parameters
    : {}
  const media = Array.isArray(input.media) ? input.media : []

  const mediaUrls = (type: string) => media
    .filter((item: any) => item?.type === type)
    .map((item: any) => item?.url)

  return {
    ...body,
    prompt: body.prompt ?? input.prompt ?? '',
    reference_image_urls: body.reference_image_urls ?? mediaUrls('reference_image'),
    reference_video_urls: body.reference_video_urls ?? mediaUrls('reference_video'),
    reference_audio_urls: body.reference_audio_urls ?? mediaUrls('reference_audio'),
    first_frame_url: body.first_frame_url ?? mediaUrls('first_frame')[0],
    last_frame_url: body.last_frame_url ?? mediaUrls('last_frame')[0],
    file_url: body.file_url ?? mediaUrls('file')[0],
    link_url: body.link_url ?? mediaUrls('link')[0],
    generate_audio: body.generate_audio ?? parameters.audio,
    duration: body.duration ?? parameters.duration,
    aspect_ratio: body.aspect_ratio ?? parameters.ratio,
    resolution: body.resolution ?? parameters.resolution,
    seed: body.seed ?? parameters.seed,
    prompt_extend: body.prompt_extend ?? parameters.prompt_extend,
    watermark: body.watermark ?? parameters.watermark,
    driven_audio_url: body.driven_audio_url,
    audio_driven_mode: body.audio_driven_mode,
    workflow_preset: body.workflow_preset,
    blender_sequence_dir: body.blender_sequence_dir,
    official_media: media,
  }
}

function validateVideoRequest(body: any, provider?: string): string | null {
  for (const key of ['reference_image_urls', 'reference_video_urls', 'reference_audio_urls']) {
    if (body[key] !== undefined && !Array.isArray(body[key])) return `${key} 必须为数组`
    if (Array.isArray(body[key]) && body[key].some((url: any) => typeof url !== 'string' || !url.trim())) {
      return `${key} 中的每个 URL 都必须为非空字符串`
    }
  }

  if (body.official_media.length) {
    for (const item of body.official_media) {
      if (!item || typeof item !== 'object' || !WAN_MEDIA_TYPES.has(item.type) || typeof item.url !== 'string' || !item.url.trim()) {
        return 'input.media 中的每项都必须包含官方支持的 type 和非空 url'
      }
    }
    for (const type of ['first_frame', 'last_frame', 'file', 'link']) {
      if (body.official_media.filter((item: any) => item.type === type).length > 1) {
        return `Wan 3.0 input.media 中 ${type} 最多 1 项`
      }
    }
  }

  const imgs = body.reference_image_urls.length
  const vids = body.reference_video_urls.length
  const auds = body.reference_audio_urls.length
  const first = Boolean(body.first_frame_url)
  const last = Boolean(body.last_frame_url)
  const file = Boolean(body.file_url)
  const link = Boolean(body.link_url)

  if ((provider || '').toLowerCase() === 'aliyun') {
    if (imgs > 10 || vids > 5 || auds > 5) return 'Wan 3.0 参考素材超限：图片≤10、视频≤5、音频≤5'
    if (last && !first) return 'Wan 3.0 尾帧必须与首帧同时传入'
    if (file && link) return 'Wan 3.0 file 与 link 不能同时传入'
    if ((first || last) && (imgs + vids + auds > 0 || file || link)) {
      return 'Wan 3.0 的 first_frame/last_frame 不能与 reference_image/reference_video/reference_audio/file/link 混用'
    }
    const total = imgs + vids + auds + Number(first) + Number(last) + Number(file) + Number(link)
    if (total > 20) return 'Wan 3.0 input.media 最多 20 项'
  } else {
    if (imgs > 9 || vids > 3 || auds > 3) return '参考素材超限：图片≤9、视频≤3、音频≤3'
    if (auds > 0 && imgs + vids === 0) return '参考音频需要至少 1 个参考图片或视频'
  }

  if (!String(body.prompt || '').trim() && imgs + vids + auds === 0 && !first && !last && !file && !link) {
    return '视频生成需要至少一个参考素材或 prompt'
  }
  return null
}

// POST /tasks — 发起生成任务（body.type: image | video）
app.post('/', async (c) => {
  const body = await c.req.json()
  const type = body.type as TaskType
  if (type !== 'image' && type !== 'video') return badRequest(c, 'type 必须为 image 或 video')

  if (type === 'image') {
    if (!body.prompt) return badRequest(c, '提示词必填')
  }

  const videoBody = type === 'video' ? normalizeVideoRequest(body) : null
  if (videoBody && [body.vast_instance_id, body.vast_offer_id].some(id =>
    id != null && (!Number.isSafeInteger(id) || id < 1))) {
    return badRequest(c, 'ID instance atau penawaran Vast.ai tidak valid.')
  }

  try {
    if (type === 'video' && body.storyboard_id) {
      if (body.request_id != null) {
        if (typeof body.request_id !== 'string' || !/^[0-9a-f]{32}$/i.test(body.request_id)) {
          return badRequest(c, 'ID permintaan video tidak valid.')
        }
        const existing = findVideoRequest(Number(body.storyboard_id), body.request_id)
        if (existing) return created(c, existing)
      }
      const latest = db.select().from(schema.sysTask).where(and(
        eq(schema.sysTask.type, 'video'), eq(schema.sysTask.storyboardId, Number(body.storyboard_id))
      )).orderBy(desc(schema.sysTask.id)).limit(1).get()
      if (latest?.status === 'processing') return badRequest(c, '该分镜已有运行中的任务，请等待结果')
      if (latest?.status === 'failed' && body.force_new !== true) {
        return badRequest(c, '请先恢复原任务；重新生成需明确确认可能再次计费')
      }
    }
    // 请求显式指定 config_id（工作台模型下拉跨厂商切换）时优先；
    // 未指定才回退到集锁定配置，避免锁定配置与所选模型错配（如锁定 Seedance 却传 MiniMax 模型名）
    let configId: number | undefined = body.config_id
    let episodeResolution: string | undefined
    let storyboardDramaId: number | undefined
    let videoShot: typeof schema.storyboards.$inferSelect | undefined
    let nativeAudio = false
    let openingReference: OpeningReference | undefined
    if (body.storyboard_id) {
      const [sb] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, Number(body.storyboard_id)))
      if (sb) {
        if (type === 'video') videoShot = sb
        const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, sb.episodeId))
        const locked = type === 'image' ? ep?.imageConfigId : ep?.videoConfigId
        if (locked != null && configId == null) configId = locked
        if (type === 'video' && ep?.resolution) episodeResolution = ep.resolution
        nativeAudio = type === 'video' && ep?.audioMode === 'native'
        storyboardDramaId = ep?.dramaId ?? undefined
      }
    }

    if (type === 'video' && videoBody) {
      if (nativeAudio) {
        const cast = db.select({ name: schema.characters.name }).from(schema.characters)
          .where(eq(schema.characters.dramaId, storyboardDramaId!)).all()
        videoBody.prompt = nativeVisualPrompt(String(videoBody.prompt || ''), cast)
        videoBody.reference_audio_urls = []
        videoBody.generate_audio = true
      }
      const effectiveConfig = configId
        ? (await getConfigById(configId)) ?? await getActiveConfig('video')
        : await getActiveConfig('video')
      if (videoShot && !videoBody.first_frame_url && !videoBody.image_url &&
          videoBody.workflow_preset !== 'lipsync_postpass' && videoBody.audio_driven_mode !== 'lipsync_postpass') {
        const provider = effectiveConfig?.provider.toLowerCase()
        const runpodServerless = provider === 'runpod' && effectiveConfig?.baseUrl?.includes('api.runpod.ai/v2')
        const wanHasReferences = provider === 'aliyun' && (
          videoBody.reference_image_urls.length || videoBody.reference_video_urls.length ||
          videoBody.reference_audio_urls.length || videoBody.file_url || videoBody.link_url)
        const source = !videoShot.firstFrameImage && !videoShot.visualContinuity?.customOpening && !runpodServerless
          ? await incomingSceneAnchorSource(videoShot) : undefined
        const anchor = videoShot.firstFrameImage || source?.frame
        const reference = anchor ? { frame: anchor, source: source && { shotId: source.shotId, video: source.video } } : undefined
        if (anchor && !runpodServerless) {
          if (provider === 'volcengine' || wanHasReferences) {
            const limit = provider === 'aliyun' ? 10 : 9
            if (Array.isArray(videoBody.reference_image_urls) &&
                !videoBody.reference_image_urls.includes(anchor) && videoBody.reference_image_urls.length < limit) {
              videoBody.reference_image_urls = [...videoBody.reference_image_urls, anchor]
            }
            const index = videoBody.reference_image_urls.indexOf(anchor)
            if (index < 0) return badRequest(c, 'Sisakan satu slot gambar untuk frame acuan kontinuitas.')
            openingReference = reference
            videoBody.prompt = [videoBody.prompt,
              `Use @图片${index + 1} as the visual continuity reference for the opening of this shot.`,
            ].filter(Boolean).join('\n\n')
          } else {
            videoBody.first_frame_url = anchor
            openingReference = reference
          }
        }
      }
      if (!openingReference && videoShot?.firstFrameImage && videoBody.first_frame_url === videoShot.firstFrameImage) {
        openingReference = { frame: videoShot.firstFrameImage }
      }
      const validationError = validateVideoRequest(videoBody, effectiveConfig?.provider)
      if (validationError) return badRequest(c, validationError)
      if (!nativeAudio) {
        const voices = await resolveStoryboardVoiceReferences(String(videoBody.prompt || ''), Number(body.storyboard_id) || undefined, videoBody.reference_audio_urls)
        videoBody.prompt = voices.prompt
        videoBody.reference_audio_urls = voices.audioUrls
        if (voices.hasVoiceReferences && videoBody.generate_audio === false) return badRequest(c, '引用角色音色时需要开启视频声音')
      }
      const referenceError = validateVideoRequest(videoBody, effectiveConfig?.provider)
      if (referenceError) return badRequest(c, referenceError)
    }

    logTaskStart('TaskAPI', 'generate', {
      type,
      storyboardId: body.storyboard_id,
      sceneId: body.scene_id,
      characterId: body.character_id,
      dramaId: body.drama_id,
    })
    logTaskPayload('TaskAPI', 'request body', body)

    const id = type === 'image'
      ? await generateImage({
        storyboardId: body.storyboard_id,
        dramaId: body.drama_id,
        sceneId: body.scene_id,
        characterId: body.character_id,
        prompt: body.prompt,
        model: body.model,
        size: body.size,
        referenceImages: body.reference_images,
        frameType: body.frame_type,
        configId,
      })
      : await generateVideo({
        forceNew: body.force_new === true,
        requestId: body.storyboard_id ? body.request_id : undefined,
        storyboardId: body.storyboard_id,
        dramaId: body.drama_id,
        prompt: videoBody!.prompt,
        model: videoBody!.model,
        referenceMode: 'reference',
        imageUrl: videoBody!.image_url,
        firstFrameUrl: videoBody!.first_frame_url,
        openingReference,
        expectedManualFrame: body.expected_manual_frame_url,
        expectedDialogueAudio: body.expected_dialogue_audio_url,
        lastFrameUrl: videoBody!.last_frame_url,
        referenceImageUrls: videoBody!.reference_image_urls,
        referenceVideoUrls: videoBody!.reference_video_urls,
        referenceAudioUrls: videoBody!.reference_audio_urls,
        referenceFileUrl: videoBody!.file_url,
        referenceLinkUrl: videoBody!.link_url,
        generateAudio: videoBody!.generate_audio,
        duration: videoBody!.duration,
        aspectRatio: videoBody!.aspect_ratio || resolveDramaAspectRatio(body.drama_id ?? storyboardDramaId, body.storyboard_id),
        resolution: episodeResolution || videoBody!.resolution,
        seed: videoBody!.seed,
        promptExtend: videoBody!.prompt_extend,
        watermark: videoBody!.watermark,
        drivenAudioUrl: videoBody!.driven_audio_url,
        audioDrivenMode: videoBody!.audio_driven_mode,
        workflowPreset: videoBody!.workflow_preset,
        blenderSequenceDir: videoBody!.blender_sequence_dir,
        vastInstanceId: body.vast_instance_id,
        vastOfferId: body.vast_offer_id,
        configId,
      })

    const [record] = await db.select().from(schema.sysTask)
      .where(eq(schema.sysTask.id, id))
    logTaskSuccess('TaskAPI', 'generate', { taskId: id, type, provider: record?.provider })
    return created(c, record)
  } catch (err: any) {
    logTaskError('TaskAPI', 'generate', { type, error: err.message })
    return badRequest(c, err.message)
  }
})

// GET /tasks/:id — 轮询任务状态
app.get('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const [row] = await db.select().from(schema.sysTask)
    .where(eq(schema.sysTask.id, id))
  return success(c, row ? {
    ...row,
  } : null)
})

// GET /tasks — 按 type / storyboard_id / drama_id 过滤
app.get('/', async (c) => {
  const type = c.req.query('type')
  const storyboardId = c.req.query('storyboard_id')
  const dramaId = c.req.query('drama_id')

  let rows = await db.select().from(schema.sysTask)

  if (type) rows = rows.filter(r => r.type === type)
  if (storyboardId) rows = rows.filter(r => r.storyboardId === Number(storyboardId))
  if (dramaId) rows = rows.filter(r => r.dramaId === Number(dramaId))

  return success(c, rows)
})

// DELETE /tasks/:id
function deleteTaskWithRenderInputs(task: typeof schema.sysTask.$inferSelect) {
  db.transaction(tx => {
    const archive = renderInputArchive(task)
    if (archive && tx.select({ id: schema.storyboards.id }).from(schema.storyboards)
      .where(eq(schema.storyboards.id, archive.storyboardId)).get()) {
      tx.insert(schema.archivedRenderInputs).values(archive).onConflictDoNothing().run()
    }
    tx.delete(schema.sysTask).where(eq(schema.sysTask.id, task.id)).run()
  })
}

app.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'))
  if (c.req.query('video_history_only') === 'true') {
    const task = db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id)).get()
    if (!task) return success(c)
    if (task.type !== 'video' || !task.status || !['completed', 'failed', 'cancelled'].includes(task.status)) {
      return c.json({ code: 409, message: 'Catatan ini belum bisa dibersihkan dari riwayat video.' }, 409)
    }
    deleteTaskWithRenderInputs(task)
    return success(c)
  }
  if (c.req.query('failed_only') === 'true') {
    const removed = db.delete(schema.sysTask)
      .where(and(eq(schema.sysTask.id, id), eq(schema.sysTask.type, 'video'), eq(schema.sysTask.status, 'failed')))
      .returning({ id: schema.sysTask.id }).get()
    if (!removed && db.select({ id: schema.sysTask.id }).from(schema.sysTask).where(eq(schema.sysTask.id, id)).get()) {
      return badRequest(c, 'Task is no longer a failed video task')
    }
    return success(c)
  }
  const [task] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id))
  if (task?.status === 'processing') return badRequest(c, '任务运行中，暂不能删除')
  if (task) deleteTaskWithRenderInputs(task)
  return success(c)
})

export default app
