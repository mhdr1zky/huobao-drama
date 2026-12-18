import { nativeScene, sceneKey, checkTake, prismMediaError } from '../../../shared/native-scene.mjs'
import { requireDirectGeneration } from '../mcp/connection.js'
/**
 * 统一生成任务服务 — 图片/视频生成共用 sys_task 表与同一条生命周期：
 * 创建(processing) → 适配器构建请求 → 同步完成或异步轮询 → 下载落盘 → 回写业务表
 */
import { db, getInsertId, schema } from '../db/index.js'
import { and, desc, eq, gt, ne, sql, type SQL } from 'drizzle-orm'
import fs from 'node:fs'
import { getAbsolutePath } from '../utils/storage.js'
import { downloadVideo, downloadVideoToPath, safeTaskError, VideoDownloadError } from './video-download.js'
import { prepareReferenceAudio, resolveReferenceAudioUrls } from './reference-audio.js'
import { nativeAudioPrompt, nativeVisualPrompt, supportsNativeAudio } from '../../../shared/video-audio.mjs'
import { getDramaDirection } from './style-preset.js'
import { getContentLanguage } from './app-settings.js'
import { getActiveConfig, getConfigById } from './ai.js'
import { now } from '../utils/response.js'
import { compressImageFileAsDataUrl, downloadFile, fetchImageAsCompressedDataUrl, generateImageThumb, readImageAsCompressedDataUrl, readImageAsDataUrl, saveBase64Image } from '../utils/storage.js'
import { extractVideoPoster } from '../utils/video-poster.js'
import { previousSceneShot, queueSceneAnchor, type OpeningReference } from './scene-anchor.js'
import { customOpeningMessage, shotVisualContinuityPrompt, type ShotVisualContinuity } from './shot-visual-continuity.js'
import { muxShotAudio, probeMedia, resolveMediaAbsPath } from './ffmpeg-audio-mix.js'
import { shotDialogueTiming, shotLipSyncPrompt, type DialogueTiming } from './shot-lip-sync.js'
import { cameraDirection } from '../../../shared/camera-framing.mjs'
import { getEpisodeAudioRevision, localShotTimings, lockedShotAudio, matchesLockedShot } from './episode-audio.js'
import { finishMultishot, MULTISHOT_FPS, MULTISHOT_MAX_FRAMES, pendingVideoForShots, planMultishot, prepareMultishotAudio,
  splitMultishotVideo, verifyMultishotMedia, type MultishotPlan } from './multishot.js'
import { alignFrameCount17kPlus5, extractLastFrame, splitAudioIntoChunks } from './audio-chunking.js'
import { buildComfyWorkflowGraph, cancelComfyVideo, ComfyRenderError, ComfyTrackingError, getComfyVideoSize, inspectComfyNodes, isH3Workflow, PI_H3_PRESET, pollComfyVideo, uploadMediaToComfyUI, type ComfyWorkflowPreset } from './comfyui-client.js'
import { setTaskProgress, withComfyRenderProgress } from './comfyui-progress.js'
import { ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import path from 'node:path'
import { getManagedVastPodStatus, getOrProvisionComfyUIPod, getVastRenderEndpoint, isVastAutoRent, retainVastPod } from './vastai.js'
import { getOrFindActiveRunPod } from './runpod.js'
import { getImageAdapter, getVideoAdapter } from './adapters/registry'
import type { AIConfig } from './adapters/types'
import { logTaskError, logTaskPayload, logTaskProgress, logTaskStart, logTaskSuccess, logTaskWarn, redactUrl } from '../utils/task-logger.js'

type TaskType = 'image' | 'video'

const activeTasks = new Set<number>()
const videoSubmissions = new Set<number>()
const activeComfyRenders = new Map<number, {
  config: AIConfig
  promptId: string
  controller: AbortController
  cancellation?: Promise<void>
}>()

export function canCancelVideoTask(id: number): boolean {
  return activeComfyRenders.has(id)
}

export async function cancelVideoTask(id: number): Promise<void> {
  const render = activeComfyRenders.get(id)
  if (!render) throw new Error('Shot ini sudah keluar dari antrean render atau belum dikirim ke ComfyUI.')
  if (!render.cancellation) {
    render.cancellation = (async () => {
      if (!await cancelComfyVideo(render.config, render.promptId)) {
        throw new Error('Shot sudah keluar dari antrean ComfyUI. Aplikasi sedang memeriksa hasil render.')
      }
      db.update(schema.sysTask).set({ status: 'cancelled', stage: null, errorCode: null, errorMsg: null, updatedAt: now() })
        .where(and(eq(schema.sysTask.id, id), eq(schema.sysTask.status, 'processing'))).run()
      render.controller.abort()
    })()
  }
  const cancellation = render.cancellation
  try {
    await cancellation
  } finally {
    if (render.cancellation === cancellation) render.cancellation = undefined
  }
}

function runBackground(id: number, job: () => Promise<void>) {
  if (activeTasks.has(id)) return
  activeTasks.add(id)
  void job().catch(error => failTask(id, safeTaskError(error))).finally(() => activeTasks.delete(id))
}

const taskLabel = (type: TaskType) => (type === 'image' ? 'ImageTask' : 'VideoTask')

// 轮询节奏：图片 5s×120（上限 10 分钟）；视频 10s×300
const POLL_PROFILES: Record<TaskType, { attempts: number; intervalMs: number; maxDurationMs: number | null }> = {
  image: { attempts: 120, intervalMs: 5000, maxDurationMs: 600_000 },
  video: { attempts: 300, intervalMs: 10_000, maxDurationMs: null },
}

interface GenerateImageParams {
  storyboardId?: number
  dramaId?: number
  sceneId?: number
  characterId?: number
  propId?: number
  prompt: string
  model?: string
  size?: string
  referenceImages?: string[]
  frameType?: string
  configId?: number
}

interface GenerateVideoParams {
  storyboardId?: number
  dramaId?: number
  prompt: string
  model?: string
  referenceMode?: string
  imageUrl?: string
  firstFrameUrl?: string
  openingReference?: OpeningReference
  expectedManualFrame?: string | null
  expectedDialogueAudio?: string | null
  lastFrameUrl?: string
  referenceImageUrls?: string[]
  referenceVideoUrls?: string[]
  referenceAudioUrls?: string[]
  referenceFileUrl?: string
  referenceLinkUrl?: string
  generateAudio?: boolean
  duration?: number
  aspectRatio?: string
  resolution?: string
  seed?: number
  promptExtend?: boolean
  watermark?: boolean
  drivenAudioUrl?: string
  audioDrivenMode?: string
  workflowPreset?: string
  blenderSequenceDir?: string
  vastInstanceId?: number
  vastOfferId?: number
  configId?: number
  forceNew?: boolean
  requestId?: string
  multishot?: MultishotPlan
}

export function aspectRatioToImageSize(aspectRatio?: string | null): string {
  switch ((aspectRatio || '').trim()) {
    case '9:16':
      return '1080x1920'
    case '16:9':
      return '1920x1080'
    case '1:1':
      return '1024x1024'
    case '3:4':
      return '1080x1440'
    case '4:3':
      return '1440x1080'
    default:
      return '1080x1920'
  }
}

export function resolveDramaAspectRatio(dramaId?: number | null, storyboardId?: number | null): string {
  let targetDramaId = dramaId ?? null
  if (!targetDramaId && storyboardId) {
    const shot = db.select({ episodeId: schema.storyboards.episodeId }).from(schema.storyboards)
      .where(eq(schema.storyboards.id, storyboardId)).get()
    if (shot) {
      const ep = db.select({ dramaId: schema.episodes.dramaId }).from(schema.episodes)
        .where(eq(schema.episodes.id, shot.episodeId)).get()
      targetDramaId = ep?.dramaId ?? null
    }
  }
  if (targetDramaId) {
    const drama = db.select({ aspectRatio: schema.dramas.aspectRatio }).from(schema.dramas)
      .where(eq(schema.dramas.id, targetDramaId)).get()
    if (drama?.aspectRatio) return drama.aspectRatio
  }
  return '9:16'
}

export function findVideoRequest(storyboardId: number, requestId: string) {
  return db.select().from(schema.sysTask).where(and(
    eq(schema.sysTask.type, 'video'),
    eq(schema.sysTask.storyboardId, storyboardId),
    sql`json_extract(CASE WHEN json_valid(${schema.sysTask.params}) THEN ${schema.sysTask.params} END, '$.requestId') = ${requestId}`,
  )).limit(1).get()
}

export async function generateImage(params: GenerateImageParams): Promise<number> {
  // 指定配置（集锁定）可能已停用/删除/厂商收敛，失效时回退到当前启用配置，避免生成被旧引用卡死
  const config = params.configId
    ? (await getConfigById(params.configId)) ?? await getActiveConfig('image')
    : await getActiveConfig('image')
  if (!config || config.provider.toLowerCase() !== 'comfyui') {
    requireDirectGeneration()
  }
  if (!config) throw new Error('未配置图片模型，请先到「设置」页添加并启用 AI 服务')

  if (params.storyboardId) {
    const shot = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, params.storyboardId)).get()
    const camera = shot && cameraDirection(shot, 'image', params.prompt)
    if (camera && !params.prompt.includes(camera)) params.prompt = `${camera}\n\n${params.prompt}`
  }
  const resolvedSize = params.size || aspectRatioToImageSize(resolveDramaAspectRatio(params.dramaId, params.storyboardId))
  const id = await createTask('image', config, {
    storyboardId: params.storyboardId,
    dramaId: params.dramaId,
    sceneId: params.sceneId,
    characterId: params.characterId,
    propId: params.propId,
    prompt: params.prompt,
    model: params.model || config.model,
  }, {
    size: resolvedSize,
    frameType: params.frameType,
    referenceImages: params.referenceImages,
  })

  logTaskStart('ImageTask', 'enqueue', {
    id,
    provider: config.provider,
    storyboardId: params.storyboardId,
    sceneId: params.sceneId,
    characterId: params.characterId,
    frameType: params.frameType,
    model: params.model || config.model,
  })
  logTaskPayload('ImageTask', 'enqueue params', {
    id,
    config: { provider: config.provider, model: config.model, baseUrl: config.baseUrl },
    params,
  })
  return id
}

const videoRequests = new Map<string, Promise<number>>()

export function generateVideo(params: GenerateVideoParams): Promise<number> {
  if (!params.storyboardId || !params.requestId) return submitVideo(params)

  const key = `${params.storyboardId}:${params.requestId}`
  const active = videoRequests.get(key)
  if (active) return active
  const submission = submitVideo(params).finally(() => videoRequests.delete(key))
  videoRequests.set(key, submission)
  return submission
}

async function submitVideo(params: GenerateVideoParams): Promise<number> {
  const storyboardId = params.storyboardId
  const shotIds = params.multishot?.shots.map(shot => shot.shotId) ?? (storyboardId ? [storyboardId] : [])
  if (shotIds.some(id => videoSubmissions.has(id))) throw new Error('该分镜正在提交任务，请勿重复点击')
  for (const id of shotIds) videoSubmissions.add(id)
  try {
    if (storyboardId) {
      if (params.requestId) {
        const existing = findVideoRequest(storyboardId, params.requestId)
        if (existing) return existing.id
      }
      if (pendingVideoForShots(shotIds)) throw new Error('Salah satu shot sedang dirender. Tunggu tugas yang berjalan.')
      const [latest] = await db.select().from(schema.sysTask).where(and(eq(schema.sysTask.type, 'video'), eq(schema.sysTask.storyboardId, storyboardId)))
        .orderBy(desc(schema.sysTask.id)).limit(1)
      if (latest?.status === 'processing') throw new Error('该分镜已有运行中的任务，请等待结果')
      if (latest?.status === 'failed' && params.forceNew !== true) throw new Error('请先恢复原任务；重新生成需确认可能再次计费')
    }
    // 指定配置（集锁定）可能已停用/删除/厂商收敛，失效时回退到当前启用配置
    const config = params.configId
      ? (await getConfigById(params.configId)) ?? await getActiveConfig('video')
      : await getActiveConfig('video')
    if (!config) throw new Error('未配置视频模型，请先到「设置」页添加并启用 AI 服务')
    if (params.multishot && params.configId && config.id !== params.configId) throw new Error('Konfigurasi video yang dipilih sudah tidak tersedia.')

    if (params.workflowPreset === PI_H3_PRESET &&
        !(['vastai', 'comfyui'].includes(config.provider) ||
          (config.provider === 'runpod' && !config.baseUrl?.includes('api.runpod.ai/v2')))) {
      throw new Error('pi-H3 2 langkah memerlukan ComfyUI di Vast.ai atau RunPod Pod.')
    }

    let dramaId = params.dramaId
    let facialContinuity: string | null | undefined
    let camera = ''
    let visualContinuity: ShotVisualContinuity | null | undefined
    const isLipSync = params.workflowPreset === 'lipsync_postpass' || params.audioDrivenMode === 'lipsync_postpass'
    let lipSync: { dialogue: string; timings?: DialogueTiming[]; silentShot: boolean } | undefined
    let dialogueAudioVersion: string | null | undefined
    let episodeAudioRevision: string | undefined
    let prismNativeAudio = false
    let prismScene: string | undefined
    let sceneMode: string | undefined
    if (params.multishot) {
      const plan = params.multishot
      await verifyMultishotMedia(plan)
      dramaId = plan.dramaId
      episodeAudioRevision = plan.revisionId
      params.prompt = plan.prompt
      params.firstFrameUrl = plan.refs[0].url
      params.referenceImageUrls = plan.refs.map(ref => ref.url)
      params.duration = (plan.endMs - plan.startMs) / 1000
    } else if (params.storyboardId) {
      const shot = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, params.storyboardId)).get()
      const episode = shot && db.select().from(schema.episodes).where(eq(schema.episodes.id, shot.episodeId)).get()
      dramaId = episode?.dramaId ?? dramaId
      sceneMode = episode?.audioMode || 'separate'
      facialContinuity = shot?.facialContinuity
      if (shot && !params.blenderSequenceDir && params.workflowPreset !== 'controlnet_sequence') {
        camera = cameraDirection(shot, 'video', params.prompt)
      }
      visualContinuity = shot?.visualContinuity
      if (shot && episode?.audioMode === 'native') {
        if (!supportsNativeAudio(config.provider, params.model || config.model)) {
          throw new Error('Mode hemat memerlukan MiniMax H3 PRISM, MiniMax H3 API, Seedance 2.0, atau Wan 3.0.')
        }
        prismNativeAudio = ['vastai', 'comfyui'].includes(config.provider)
        if (prismNativeAudio) {
          if (isLipSync || params.blenderSequenceDir || (params.workflowPreset && params.workflowPreset !== 'h3_audio_driven')) {
            throw new Error('Audio bawaan H3 memerlukan PRISM 8 langkah.')
          }
          const plan = nativeScene(shot)
          if (params.duration != null && Number(params.duration) !== plan.seconds) {
            throw new Error('Durasi adegan berubah. Muat ulang sebelum render PRISM.')
          }
          params.duration = plan.seconds
          prismScene = sceneKey(shot)
          params.workflowPreset = 'h3_audio_driven'
          params.drivenAudioUrl = undefined
        }
        const characters = db.select({ name: schema.characters.name, voiceDirection: schema.characters.voiceDirection })
          .from(schema.characters).innerJoin(schema.episodeCharacters, eq(schema.episodeCharacters.characterId, schema.characters.id))
          .where(eq(schema.episodeCharacters.episodeId, episode.id)).all()
        params.prompt = `${nativeVisualPrompt(params.prompt, characters)}\n\n${nativeAudioPrompt(shot, characters, await getContentLanguage(shot.episodeId))}`
        params.generateAudio = true
        params.referenceAudioUrls = undefined
      } else if (shot && params.workflowPreset !== 'lipsync_postpass' && params.audioDrivenMode !== 'lipsync_postpass') {
        const dialogue = shot.dialogue?.trim() ?? ''
        const provider = getVideoAdapter(config.provider).provider
        const comfyPod = provider === 'vastai' || (provider === 'runpod' && !config.baseUrl?.includes('api.runpod.ai/v2'))
        const speechWorkflow = !params.blenderSequenceDir && (!params.workflowPreset ||
          isH3Workflow(params.workflowPreset) || params.workflowPreset === 'wan_s2v')
        const locked = lockedShotAudio(shot)
        if (locked) {
          if (!comfyPod || !speechWorkflow || (params.workflowPreset && !isH3Workflow(params.workflowPreset))) {
            throw new Error('Audio Induk memerlukan workflow H3 di ComfyUI agar WAV dikunci saat render.')
          }
          if (params.drivenAudioUrl && params.drivenAudioUrl.replace(/^\//, '') !== locked.audioUrl) {
            throw new Error('Audio Induk berubah. Muat ulang shot untuk memakai versi yang dikunci.')
          }
          params.drivenAudioUrl = locked.audioUrl
          params.workflowPreset ||= PI_H3_PRESET
          params.expectedDialogueAudio ??= locked.audioUrl
          episodeAudioRevision = locked.revisionId
        }
        if (comfyPod && speechWorkflow) {
          params.drivenAudioUrl ||= shot.audioUrl || undefined
          dialogueAudioVersion = params.drivenAudioUrl || null
          if (dialogue && !params.drivenAudioUrl) {
            throw new Error('Shot ini memiliki dialog. Buat atau unggah audio dialog sebelum merender lip-sync.')
          }
          if (params.drivenAudioUrl && !fs.existsSync(resolveMediaAbsPath(params.drivenAudioUrl.replace(/^\/static\//, 'static/')))) {
            throw new Error('File audio dialog tidak ditemukan. Unggah ulang audio sebelum merender lip-sync.')
          }
          const timings = locked ? localShotTimings(locked) :
            shot.audioUrl && params.drivenAudioUrl?.replace(/^\//, '') === shot.audioUrl.replace(/^\//, '')
              ? (await shotDialogueTiming(shot.audioUrl, shot.dialogue ?? '', shot.dialogueTiming))?.timings : undefined
          lipSync = { dialogue, timings, silentShot: !dialogue && (Boolean(locked) || !params.drivenAudioUrl) }
        } else if (!comfyPod && shot.audioUrl && params.referenceAudioUrls?.some(url => url.replace(/^\//, '') === shot.audioUrl?.replace(/^\//, ''))) {
          dialogueAudioVersion = shot.audioUrl
          params.prompt = [params.prompt, shotLipSyncPrompt(dialogue)].filter(Boolean).join('\n\n')
        }
      } else if (shot && params.drivenAudioUrl) {
        const locked = lockedShotAudio(shot)
        if (locked && params.drivenAudioUrl.replace(/^\//, '') !== locked.audioUrl) {
          throw new Error('Lip-sync harus memakai potongan Audio Induk yang sudah dikunci.')
        }
        if (locked) params.expectedDialogueAudio ??= locked.audioUrl
        episodeAudioRevision = locked?.revisionId
        dialogueAudioVersion = params.drivenAudioUrl
      }
    }
    if (!params.multishot && !isLipSync) {
      const direction = await getDramaDirection(dramaId)
      if (direction) {
        params.prompt = [`Production direction:\n${direction}`, params.prompt].filter(Boolean).join('\n\n')
      }
      if (camera && !params.prompt.includes(camera)) params.prompt = `${camera}\n\n${params.prompt}`
      if (facialContinuity) {
        params.prompt = [params.prompt,
          `Facial appearance for this shot: ${facialContinuity}\nPreserve each character's facial identity. Follow this shot's facial appearance when applying production lighting and when continuing from the opening frame.`,
        ].filter(Boolean).join('\n\n')
      }
      params.prompt = [params.prompt, shotVisualContinuityPrompt(visualContinuity)].filter(Boolean).join('\n\n')
    }
    params.referenceAudioUrls = await prepareReferenceAudio(params.referenceAudioUrls, config.provider)
    if (params.multishot) {
      const current = planMultishot(params.multishot.episodeId, shotIds, params.multishot.opening)
      if (current.version !== params.multishot.version) throw new Error('Acuan atau Audio Induk berubah. Buat ulang pratinjau multishot.')
    }
    if (storyboardId && !params.multishot && (!isLipSync || params.openingReference || params.expectedManualFrame !== undefined || params.expectedDialogueAudio !== undefined)) {
      const currentShot = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, storyboardId)).get()
      if (!currentShot || currentShot.deletedAt) throw new Error('Shot tidak ditemukan.')
      if (!isLipSync && JSON.stringify(currentShot.visualContinuity) !== JSON.stringify(visualContinuity)) {
        throw new Error('Kondisi visual shot berubah. Muat ulang shot sebelum merender.')
      }
      const source = params.openingReference?.source
      if (!isLipSync && currentShot.visualContinuity?.customOpening
          && (!currentShot.firstFrameImage || source ||
            (params.firstFrameUrl ?? params.openingReference?.frame) !== currentShot.firstFrameImage)) {
        throw new Error(customOpeningMessage(currentShot.storyboardNumber))
      }
      if (source) {
        const currentSource = previousSceneShot(currentShot)
        if (currentShot.firstFrameImage || currentSource?.id !== source.shotId ||
          (currentSource.videoUrl || currentSource.composedVideoUrl) !== source.video ||
          currentSource.lastFrameImage !== params.openingReference?.frame) {
          throw new Error('Frame acuan berubah. Muat ulang shot sebelum merender.')
        }
      }
      const expectedManualFrame = source ? params.expectedManualFrame
        : params.openingReference?.frame ?? params.expectedManualFrame
      if (expectedManualFrame !== undefined && expectedManualFrame !== (currentShot.firstFrameImage || null)) {
        throw new Error('Frame pembuka berubah. Muat ulang shot sebelum merender.')
      }
      if (params.expectedDialogueAudio !== undefined && params.expectedDialogueAudio !== (currentShot.audioUrl || null)) {
        throw new Error('Audio dialog berubah. Muat ulang shot sebelum merender.')
      }
      if (episodeAudioRevision && lockedShotAudio(currentShot)?.revisionId !== episodeAudioRevision) {
        throw new Error('Audio Induk berubah. Muat ulang shot sebelum merender.')
      }
    }

    const id = await createTask('video', config, {
      storyboardId: params.storyboardId,
      dramaId,
      prompt: params.prompt,
      model: params.model || config.model,
    }, {
      referenceMode: params.referenceMode || 'reference',
      imageUrl: params.imageUrl,
      firstFrameUrl: params.firstFrameUrl,
      openingReference: params.openingReference,
      dialogueAudioVersion,
      prismNativeAudio,
      prismScene, sceneMode,
      episodeAudioRevision,
      multishot: params.multishot,
      lastFrameUrl: params.lastFrameUrl,
      referenceImageUrls: params.referenceImageUrls,
      referenceVideoUrls: params.referenceVideoUrls,
      referenceAudioUrls: params.referenceAudioUrls,
      referenceFileUrl: params.referenceFileUrl,
      referenceLinkUrl: params.referenceLinkUrl,
      generateAudio: params.generateAudio === false ? 0 : 1,
      duration: params.duration,
      aspectRatio: params.aspectRatio || resolveDramaAspectRatio(dramaId, storyboardId),
      // 统一存为项目内部格式，各适配器再转换为官方大小写与枚举。
      resolution: normalizeStoredVideoResolution(params.resolution),
      seed: params.seed,
      promptExtend: params.promptExtend,
      watermark: params.watermark,
      drivenAudioUrl: params.drivenAudioUrl,
      audioDrivenMode: params.audioDrivenMode,
      workflowPreset: params.workflowPreset,
      lipSync,
      blenderSequenceDir: params.blenderSequenceDir,
      vastInstanceId: params.vastInstanceId,
      vastOfferId: params.vastOfferId,
      requestId: params.requestId,
    })

    logTaskStart('VideoTask', 'enqueue', {
      id,
      provider: config.provider,
      storyboardId: params.storyboardId,
      dramaId: params.dramaId,
      referenceMode: params.referenceMode || 'reference',
      duration: params.duration || 5,
    })
    logTaskPayload('VideoTask', 'enqueue params', {
      id,
      config: { provider: config.provider, model: config.model, baseUrl: config.baseUrl },
      params,
    })
    return id
  } finally {
    for (const id of shotIds) videoSubmissions.delete(id)
  }
}

async function createTask(
  type: TaskType,
  config: AIConfig,
  fields: {
    storyboardId?: number
    dramaId?: number
    sceneId?: number
    characterId?: number
    propId?: number
    prompt: string
    model?: string | null
  },
  params: Record<string, unknown>,
): Promise<number> {
  const ts = now()
  const res = await db.insert(schema.sysTask).values({
    type,
    ...fields,
    provider: config.provider,
    configId: config.id,
    configBaseUrl: config.baseUrl,
    stage: 'submitting',
    params: JSON.stringify(params),
    status: 'processing',
    createdAt: ts,
    updatedAt: ts,
  })

  const id = getInsertId(res)
  runBackground(id, () => processTask(id, config))
  return id
}

function parseTaskParams(raw: string | null | undefined): Record<string, any> {
  if (!raw) return {}
  try {
    return JSON.parse(raw) || {}
  } catch {
    return {}
  }
}

async function processTask(id: number, config: AIConfig) {
  let releaseVastPod: ReturnType<typeof retainVastPod> | undefined
  try {
    const [record] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id))
    if (!record) return
    const type = record.type as TaskType
    const label = taskLabel(type)
    const params = parseTaskParams(record.params)
    logTaskProgress(label, 'build-request', {
      id,
      provider: config.provider,
      storyboardId: record.storyboardId,
      sceneId: record.sceneId,
      characterId: record.characterId,
    })

    let url: string, method: string, headers: Record<string, string>, body: unknown
    let effectiveConfig = config

    if (type === 'image') {
      const adapter = getImageAdapter(config.provider)
      const resolvedReferenceImages = await normalizeReferenceImages(params.referenceImages)
      const effectiveRefs = adapter.provider === 'comfyui' && resolvedReferenceImages.length
        ? await Promise.all(
            resolvedReferenceImages.map(ref => uploadMediaToComfyUI(config.baseUrl, config.apiKey, ref, 'image')),
          )
        : resolvedReferenceImages
      ;({ url, method, headers, body } = adapter.buildGenerateRequest(config, {
        id: record.id,
        model: record.model,
        prompt: record.prompt,
        size: params.size,
        frameType: params.frameType,
        referenceImages: effectiveRefs.length ? JSON.stringify(effectiveRefs) : null,
      }))
    } else {
      if (config.provider === 'vastai' && isVastAutoRent(config.baseUrl)) {
        logTaskProgress(label, 'vastai-auto-rent-check', { id })
        releaseVastPod = retainVastPod(config.apiKey)
        const podUrl = await getOrProvisionComfyUIPod(config.apiKey, {
          expectedInstanceId: params.vastInstanceId,
          offerId: params.vastOfferId,
          preset: params.workflowPreset === PI_H3_PRESET ? PI_H3_PRESET : undefined,
        })
        effectiveConfig = { ...config, baseUrl: podUrl, apiKey: '' }
        logTaskProgress(label, 'vastai-auto-rent-ready', { id, podUrl })
      } else if (config.provider === 'runpod' && (config.baseUrl?.includes('api.runpod.io') || !config.baseUrl)) {
        logTaskProgress(label, 'runpod-active-pod-check', { id })
        const podUrl = await getOrFindActiveRunPod(config.apiKey)
        if (podUrl) {
          effectiveConfig = { ...config, baseUrl: podUrl }
          logTaskProgress(label, 'runpod-active-pod-ready', { id, podUrl })
        }
      }

      const adapter = getVideoAdapter(effectiveConfig.provider)
      const isComfyPod = adapter.provider === 'vastai'
        || (adapter.provider === 'runpod' && !effectiveConfig.baseUrl?.includes('api.runpod.ai/v2'))
      if (isComfyPod) {
        params.comfyPodUrl = effectiveConfig.baseUrl
        await runComfyWorkflowTask(record, effectiveConfig, params)
        return
      }
      const resolvedImageUrl = await normalizeVideoReferenceUrl(params.imageUrl)
      const resolvedFirstFrameUrl = await normalizeVideoReferenceUrl(params.firstFrameUrl)
      const resolvedLastFrameUrl = await normalizeVideoReferenceUrl(params.lastFrameUrl)
      const resolvedReferenceImageUrls = await normalizeVideoReferenceUrls(params.referenceImageUrls)
      // 视频使用公网地址；短音色按厂商能力使用 data URL 或公网地址。
      const resolvedReferenceVideoUrls = resolvePublicMediaUrls(params.referenceVideoUrls, 'video')
      const resolvedReferenceAudioUrls = await resolveReferenceAudioUrls(params.referenceAudioUrls, effectiveConfig.provider)
      const resolvedReferenceFileUrl = resolvePublicMediaUrl(params.referenceFileUrl, 'file')
      ;({ url, method, headers, body } = adapter.buildGenerateRequest(effectiveConfig, {
        id: record.id,
        model: record.model,
        prompt: record.prompt,
        referenceMode: params.referenceMode,
        imageUrl: resolvedImageUrl,
        firstFrameUrl: resolvedFirstFrameUrl,
        lastFrameUrl: resolvedLastFrameUrl,
        referenceImageUrls: resolvedReferenceImageUrls.length ? JSON.stringify(resolvedReferenceImageUrls) : null,
        referenceVideoUrls: resolvedReferenceVideoUrls.length ? JSON.stringify(resolvedReferenceVideoUrls) : null,
        referenceAudioUrls: resolvedReferenceAudioUrls.length ? JSON.stringify(resolvedReferenceAudioUrls) : null,
        referenceFileUrl: resolvedReferenceFileUrl,
        referenceLinkUrl: params.referenceLinkUrl,
        generateAudio: params.generateAudio,
        duration: params.duration,
        aspectRatio: params.aspectRatio,
        resolution: params.resolution,
        seed: params.seed,
        promptExtend: params.promptExtend,
        watermark: params.watermark,
      }))
    }

    logTaskProgress(label, 'request', {
      id,
      provider: config.provider,
      method,
      url: redactUrl(url),
      model: record.model,
    })

    const isMultipart = body instanceof FormData
    logTaskPayload(label, 'request payload', {
      id, method, url, headers,
      // multipart 表单（如 OpenAI /v1/images/edits）无法 JSON 化，记录字段摘要
      body: isMultipart ? `[multipart/form-data: ${[...(body as FormData).keys()].join(', ')}]` : body,
    })

    const resp = await fetch(url, {
      method,
      headers,
      body: isMultipart ? (body as FormData) : JSON.stringify(body),
      signal: AbortSignal.timeout(600_000),
    })

    // Firemux 在响应头提供内部任务编号；即使 JSON 响应体中断也能查询原任务。
    const gatewayTaskId = resp.headers.get('X-Firemux-Task-Id') || resp.headers.get('X-Huobao-Task-Id')
    if (type === 'video' && gatewayTaskId) {
      await markPolling(id, gatewayTaskId)
      record.taskId = gatewayTaskId
    }

    if (!resp.ok) throw new Error(`API error ${resp.status}: ${await resp.text()}`)
    const result = await resp.json() as any
    logTaskPayload(label, 'response payload', { id, provider: config.provider, result })

    if (type === 'image') {
      const adapter = getImageAdapter(config.provider)
      const { isAsync, taskId, imageUrl } = adapter.parseGenerateResponse(result)

      if (!isAsync && imageUrl) {
        logTaskProgress(label, 'sync-complete', { id, imageUrl })
        await handleImageComplete(record, imageUrl)
        return
      }

      if (!isAsync && !imageUrl) {
        // 同步模式但无 URL（Gemini 等返回 base64）
        const b64 = adapter.extractImageBase64(result)
        if (b64) {
          logTaskProgress(label, 'sync-base64-complete', { id, mimeType: b64.mimeType })
          await handleImageCompleteBase64(record, b64.data, b64.mimeType)
          return
        }
        throw new Error('No image URL or base64 data in response')
      }

      await markPolling(id, taskId)
      await pollTask(record, effectiveConfig ?? config, taskId!)
      return
    }

    const adapter = getVideoAdapter((effectiveConfig ?? config).provider)
    const { isAsync, taskId, videoUrl, duration } = adapter.parseGenerateResponse(result)
    if (taskId) {
      await markPolling(id, taskId)
      record.taskId = taskId
    }

    if (!isAsync && videoUrl) {
      logTaskProgress(label, 'sync-complete', { id, videoUrl })
      await handleVideoComplete(record, videoUrl, duration ?? params.duration)
      return
    }

    await markPolling(id, taskId)
    await pollTask(record, effectiveConfig ?? config, taskId!)
  } catch (err: any) {
    const [current] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id))
    const uncertain = current?.type === 'video' && !current.taskId && !current.resultUrl
      && (err instanceof TypeError || /timeout|abort|No task_id|API error 5/i.test(err.message))
    await failTask(id, safeTaskError(err), uncertain ? 'submission_unknown' : comfyErrorCode(err))
  } finally {
    if (releaseVastPod) releaseVastPod(db.select({ status: schema.sysTask.status }).from(schema.sysTask)
      .where(eq(schema.sysTask.id, id)).get()?.status === 'completed')
  }
}

async function markPolling(id: number, taskId: string | undefined, params?: Record<string, any>) {
  await db.update(schema.sysTask)
    .set({ taskId, stage: 'polling', status: 'processing', updatedAt: now(), params: params && JSON.stringify(params) })
    .where(eq(schema.sysTask.id, id))
  logTaskProgress('SysTask', 'poll-start', { id, taskId })
}

async function failTask(id: number, message: string, code?: string) {
  setTaskProgress(id, null)
  message = safeTaskError(message)
  const failed = db.update(schema.sysTask)
    .set({ status: 'failed', errorMsg: safeTaskError(message), ...(code ? { errorCode: code } : {}), updatedAt: now() })
    .where(and(eq(schema.sysTask.id, id), ne(schema.sysTask.status, 'cancelled'))).run()
  if (failed.changes) logTaskError('SysTask', 'failed', { id, error: message })
}

type SysTaskRecord = typeof schema.sysTask.$inferSelect

async function pollTask(record: SysTaskRecord, config: AIConfig, taskId: string) {
  const poll = () => pollTaskUntilDone(record, config, taskId)
  return record.type === 'video' ? withComfyRenderProgress(record.id, config, taskId, poll) : poll()
}

async function pollTaskUntilDone(record: SysTaskRecord, config: AIConfig, taskId: string) {
  const type = record.type as TaskType
  const label = taskLabel(type)
  const profile = POLL_PROFILES[type]
  const adapter = type === 'image' ? getImageAdapter(config.provider) : getVideoAdapter(config.provider)
  const startedAt = Date.now()

  for (let i = 0; i < profile.attempts; i++) {
    if (profile.maxDurationMs && Date.now() - startedAt >= profile.maxDurationMs) {
      await failTask(record.id, 'Timeout: Polling exceeded 10 minutes')
      return
    }
    await new Promise(r => setTimeout(r, profile.intervalMs))
    try {
      const { url, method, headers } = adapter.buildPollRequest(config, taskId)
      logTaskProgress(label, 'poll-request', {
        id: record.id,
        taskId,
        provider: config.provider,
        method,
        url: redactUrl(url),
        attempt: i + 1,
      })
      const remainingMs = profile.maxDurationMs
        ? Math.max(1_000, profile.maxDurationMs - (Date.now() - startedAt))
        : 600_000
      const resp = await fetch(url, {
        method,
        headers,
        signal: AbortSignal.timeout(remainingMs),
      })
      if (!resp.ok) continue
      const result = await resp.json() as any

      // 图片/视频 PollResponse 结构不同，这里统一按 any 取值后按 type 分支
      const pollResp: any = adapter.parsePollResponse(result)
      if (type === 'video' && pollResp.stage === 'transferring') {
        await db.update(schema.sysTask).set({ stage: 'transferring', updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
      }

      if (pollResp.status === 'completed') {
        if (type === 'image') {
          if (pollResp.imageUrl) {
            logTaskSuccess(label, 'poll-complete', { id: record.id, taskId, imageUrl: pollResp.imageUrl })
            await handleImageComplete(record, pollResp.imageUrl)
            return
          }
          if (adapter.provider === 'gemini') {
            // Gemini 可能返回 base64
            const b64 = (adapter as ReturnType<typeof getImageAdapter>).extractImageBase64(result)
            if (b64) {
              logTaskSuccess(label, 'poll-base64-complete', { id: record.id, taskId, mimeType: b64.mimeType })
              await handleImageCompleteBase64(record, b64.data, b64.mimeType)
              return
            }
          }
        } else if (pollResp.videoUrl) {
          logTaskSuccess(label, 'poll-complete', { id: record.id, taskId, videoUrl: pollResp.videoUrl })
          await handleVideoComplete(record, pollResp.videoUrl, pollResp.duration)
          return
        }
      }
      if (pollResp.status === 'failed') {
        // 上游明确失败（如内容审核拦截）属终态：立即落库，不重试不等待超时
        const deliveryFailed = /video_transfer_failed/.test(pollResp.error || '')
        if (deliveryFailed) await db.update(schema.sysTask).set({ stage: 'transferring' }).where(eq(schema.sysTask.id, record.id))
        await failTask(record.id, pollResp.error || 'Generation failed', deliveryFailed ? 'delivery_failed' : 'generation_failed')
        return
      }
    } catch (err: any) {
      const exhausted = i === profile.attempts - 1
        || (profile.maxDurationMs != null && Date.now() - startedAt >= profile.maxDurationMs)
      if (exhausted) {
        await failTask(record.id, `Timeout: ${err.message}`)
        return
      }
      logTaskWarn(label, 'poll-retry', { id: record.id, taskId, attempt: i + 1, error: err.message })
    }
  }
  await failTask(record.id, 'Timeout: polling attempts exhausted')
}

async function handleImageComplete(record: SysTaskRecord, imageUrl: string) {
  const localPath = await downloadFile(imageUrl, 'images')
  // 列表页缩略图（前端按命名约定推导地址，失败不影响主流程）
  await generateImageThumb(localPath)

  await db.update(schema.sysTask)
    .set({ resultUrl: imageUrl, localPath, status: 'completed', completedAt: now(), updatedAt: now() })
    .where(eq(schema.sysTask.id, record.id))

  logTaskSuccess('ImageTask', 'downloaded', { id: record.id, provider: record.provider, localPath })

  await writeBackImageAssets(record, localPath)
}

async function handleImageCompleteBase64(record: SysTaskRecord, base64Data: string, mimeType: string) {
  const localPath = await saveBase64Image(base64Data, mimeType, 'images')
  await generateImageThumb(localPath)

  await db.update(schema.sysTask)
    .set({ localPath, status: 'completed', completedAt: now(), updatedAt: now() })
    .where(eq(schema.sysTask.id, record.id))

  logTaskSuccess('ImageTask', 'saved-base64', { id: record.id, provider: record.provider, mimeType, localPath })

  await writeBackImageAssets(record, localPath)
}

// 图片完成后回写业务表：分镜(按 frameType)、角色、场景、道具
async function writeBackImageAssets(record: SysTaskRecord, localPath: string) {
  const params = parseTaskParams(record.params)
  const frameType = imageFrameSlot(params.frameType)
  if (frameType === 'keyframe_preview') return
  if (record.storyboardId) {
    // 同一帧位上已有更新的生图任务时，旧任务不得覆盖新结果
    if (!await hasNewerImageTask(record, eq(schema.sysTask.storyboardId, record.storyboardId), frameType)) {
      const sbUpdate: Record<string, any> = { updatedAt: now() }
      if (frameType === 'first_frame') sbUpdate.firstFrameImage = localPath
      else if (frameType === 'last_frame') sbUpdate.lastFrameImage = localPath
      else sbUpdate.composedImage = localPath
      await db.update(schema.storyboards).set(sbUpdate).where(eq(schema.storyboards.id, record.storyboardId))
    }
  }
  if (record.characterId && !await hasNewerImageTask(record, eq(schema.sysTask.characterId, record.characterId))) {
    await db.update(schema.characters).set({ imageUrl: localPath, updatedAt: now() }).where(eq(schema.characters.id, record.characterId))
  }
  if (record.sceneId && !await hasNewerImageTask(record, eq(schema.sysTask.sceneId, record.sceneId))) {
    await db.update(schema.scenes).set({ imageUrl: localPath, status: 'completed', updatedAt: now() }).where(eq(schema.scenes.id, record.sceneId))
  }
  if (record.propId && !await hasNewerImageTask(record, eq(schema.sysTask.propId, record.propId))) {
    await db.update(schema.props).set({ imageUrl: localPath, updatedAt: now() }).where(eq(schema.props.id, record.propId))
  }
}

/** 分镜图片回写的帧位：首帧/尾帧/合成图写不同列，只有同帧位才互相覆盖 */
function imageFrameSlot(frameType: unknown): 'first_frame' | 'last_frame' | 'composed' | 'keyframe_preview' {
  if (frameType === 'keyframe_preview') return 'keyframe_preview'
  if (frameType === 'first_frame') return 'first_frame'
  if (frameType === 'last_frame') return 'last_frame'
  return 'composed'
}

/**
 * 同一资产上是否已有更新的生图任务。
 *
 * 视频回写（handleVideoComplete）已有等价保护：先发后至的旧任务不能覆盖用户后来生成的视频。
 * 图片回写原先没有：同一资产同时提交两次生图时，先完成的旧任务会把新结果覆盖回旧图。
 * 同一分镜的不同帧位写不同列，互不覆盖，仍各自回写。
 */
async function hasNewerImageTask(record: SysTaskRecord, condition: SQL<unknown>, frameType?: 'first_frame' | 'last_frame' | 'composed'): Promise<boolean> {
  const rows = await db.select({ id: schema.sysTask.id, params: schema.sysTask.params })
    .from(schema.sysTask)
    .where(and(eq(schema.sysTask.type, 'image'), gt(schema.sysTask.id, record.id), condition))
  if (!rows.length) return false
  if (!frameType) return true
  const conflicts = rows.some(row => imageFrameSlot(parseTaskParams(row.params).frameType) === frameType)
  if (conflicts) {
    logTaskProgress('ImageTask', 'writeback-skipped', {
      id: record.id,
      reason: 'newer-task-exists',
      frameType,
    })
  }
  return conflicts
}

async function handleVideoComplete(record: SysTaskRecord, videoUrl: string, duration: number | null | undefined) {
  // 先落库地址与实际时长；后续下载失败仍可恢复，且不重新提交生成。
  const params: Record<string, any> = { ...parseTaskParams(record.params), resultDuration: duration }
  await db.update(schema.sysTask).set({ resultUrl: videoUrl, params: JSON.stringify(params),
    stage: 'downloading', status: 'processing', errorCode: null, errorMsg: null, updatedAt: now() })
    .where(eq(schema.sysTask.id, record.id))
  try {
    const localPath = record.localPath && fs.existsSync(getAbsolutePath(record.localPath))
      ? record.localPath
      : await downloadVideo(videoUrl, record.id, { onProgress: pct => setTaskProgress(record.id, pct) })
    setTaskProgress(record.id, null)
    await db.update(schema.sysTask).set({ localPath, stage: 'saving', updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
    await extractVideoPoster(localPath)
    // 完成状态与业务回写原子提交；恢复旧任务不能覆盖用户后来生成的视频。
    db.transaction(tx => {
      const newer = record.storyboardId ? tx.select({ id: schema.sysTask.id }).from(schema.sysTask)
        .where(and(eq(schema.sysTask.storyboardId, record.storyboardId), eq(schema.sysTask.type, 'video'), gt(schema.sysTask.id, record.id))).get() : null
      if (record.storyboardId && !newer && params.sceneMode) {
        const current = tx.select().from(schema.storyboards).where(eq(schema.storyboards.id, record.storyboardId)).get()
        const ep = current && tx.select().from(schema.episodes).where(eq(schema.episodes.id, current.episodeId)).get()
        if (!current || !ep || checkTake(params, ep.audioMode, current)) throw new Error('Mode audio berubah. Render ulang adegan.')
      }
      if (record.storyboardId && !newer) tx.update(schema.storyboards)
        .set({ videoUrl: localPath, updatedAt: now(),
          composedVideoUrl: sql`CASE WHEN ${schema.storyboards.videoUrl} IS ${localPath} THEN ${schema.storyboards.composedVideoUrl} ELSE NULL END`,
          lipSyncVideoUrl: sql`CASE WHEN ${schema.storyboards.videoUrl} IS ${localPath} THEN ${schema.storyboards.lipSyncVideoUrl} ELSE NULL END`,
          lastFrameImage: sql`CASE WHEN ${schema.storyboards.videoUrl} IS ${localPath} THEN ${schema.storyboards.lastFrameImage} ELSE NULL END` })
        .where(eq(schema.storyboards.id, record.storyboardId)).run()
      tx.update(schema.sysTask).set({ localPath, status: 'completed', stage: 'completed', errorCode: null,
        errorMsg: null, completedAt: now(), updatedAt: now() }).where(eq(schema.sysTask.id, record.id)).run()
    })
    if (record.storyboardId) {
      const [shot] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, record.storyboardId))
      if (shot) queueSceneAnchor(shot.episodeId, shot.id)
    }
  } catch (error) {
    await failTask(record.id, safeTaskError(error), 'delivery_failed')
  }
}

async function recoveryConfig(record: SysTaskRecord): Promise<AIConfig> {
  if (record.configId) {
    const config = await getConfigById(record.configId)
    if (config && config.provider === record.provider && config.baseUrl === record.configBaseUrl) return config
    throw new Error('原视频服务配置已删除、停用或地址变更，请恢复原配置')
  }
  // 旧任务只在同厂商唯一配置时恢复，绝不任意换服务商查询。
  const rows = (await db.select().from(schema.aiServiceConfigs)).filter(c => c.isActive && c.serviceType === 'video' && c.provider === record.provider)
  if (rows.length === 1) {
    const config = await getConfigById(rows[0].id)
    if (config) return config
  }
  throw new Error('历史任务无法确定原服务配置，请先核对配置')
}

export async function recoverVideoTask(id: number): Promise<void> {
  const [record] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id))
  if (!record || record.type !== 'video') throw new Error('视频任务不存在')
  if (record.status === 'cancelled') throw new Error('Render sudah dibatalkan. Buat render baru untuk shot ini.')
  if (activeTasks.has(id) || record.status === 'completed') return
  if (!record.resultUrl && !record.taskId) throw new Error('未保存上游任务编号，请先核对上游记录，勿重复生成')
  if (record.errorCode === 'generation_failed') throw new Error('上游已确认生成失败，无法恢复原任务')
  const savedGroup = parseTaskParams(record.params).multishot as MultishotPlan | undefined
  const shotIds = savedGroup?.shots.map(shot => shot.shotId) ?? (record.storyboardId ? [record.storyboardId] : [])
  if (shotIds.length && (pendingVideoForShots(shotIds, id) || shotIds.some(shotId => videoSubmissions.has(shotId)))) {
    throw new Error('Salah satu shot sedang dirender. Tunggu tugas yang berjalan.')
  }
  // 在任何异步配置读取前获取锁，重复点击不会启动多个下载。
  activeTasks.add(id)
  try {
    const config = record.taskId && !record.resultUrl ? await recoveryConfig(record) : null
    if (shotIds.length && (pendingVideoForShots(shotIds, id) || shotIds.some(shotId => videoSubmissions.has(shotId)))) {
      throw new Error('Salah satu shot sedang dirender. Tunggu tugas yang berjalan.')
    }
    const recovering = db.update(schema.sysTask).set({ status: 'processing', errorMsg: null, errorCode: null,
      stage: record.resultUrl ? 'downloading' : record.stage === 'transferring' || record.errorCode === 'delivery_failed' ? 'transferring' : 'polling', updatedAt: now() })
      .where(eq(schema.sysTask.id, id)).returning({ id: schema.sysTask.id }).get()
    if (!recovering) throw new Error('视频任务已删除')
    void (async () => {
      if (record.resultUrl) {
        await handleVideoComplete(record, record.resultUrl, parseTaskParams(record.params).resultDuration)
        const [fresh] = await db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id))
        if (fresh?.status !== 'failed' || !record.taskId) return
        // 签名链接可能过期：重新查询原任务拿新地址。
      }
      const originalConfig = config ?? await recoveryConfig(record)
      const taskParams = parseTaskParams(record.params)
      const adapter = getVideoAdapter(originalConfig.provider)
      if (Array.isArray(taskParams.chunks) && (adapter.provider === 'runpod' || adapter.provider === 'vastai')) {
        if (originalConfig.provider === 'vastai' && isVastAutoRent(originalConfig.baseUrl)) {
          const releasePod = retainVastPod(originalConfig.apiKey)
          try {
            const endpointUrl = taskParams.vastInstanceId
              ? await getVastRenderEndpoint(originalConfig.apiKey, Number(taskParams.vastInstanceId))
              : (await getManagedVastPodStatus(originalConfig.apiKey)).endpointUrl
            if (!endpointUrl || (!taskParams.vastInstanceId && endpointUrl !== taskParams.comfyPodUrl)) {
              throw new Error('Pod Vast.ai asal tidak tersedia untuk memulihkan render')
            }
            await runComfyWorkflowTask(record, { ...originalConfig, baseUrl: endpointUrl, apiKey: '' }, taskParams)
          } finally {
            releasePod(db.select({ status: schema.sysTask.status }).from(schema.sysTask)
              .where(eq(schema.sysTask.id, id)).get()?.status === 'completed')
          }
        } else {
          await runComfyWorkflowTask(record, { ...originalConfig, baseUrl: taskParams.comfyPodUrl || originalConfig.baseUrl }, taskParams)
        }
        return
      }
      // Firemux 的交付恢复是独立接口；只在其明确返回交付失败时调用。
      if (record.provider === 'minimax' && (record.errorCode === 'delivery_failed' || record.stage === 'transferring') && !record.resultUrl) {
        const req = getVideoAdapter('minimax').buildPollRequest(originalConfig, record.taskId!)
        const resp = await fetch(`${req.url}/recover`, { method: 'POST', headers: req.headers, signal: AbortSignal.timeout(30_000) })
        if (!resp.ok) throw new Error(`Video delivery recovery HTTP ${resp.status}`)
      }
      await markPolling(id, record.taskId!)
      await pollTask(record, originalConfig, record.taskId!)
    })().catch(error => failTask(id, safeTaskError(error), comfyErrorCode(error) || 'recovery_failed')).finally(() => activeTasks.delete(id))
  } catch (error) {
    activeTasks.delete(id)
    throw error
  }
}

function comfyErrorCode(error: unknown) {
  if (error instanceof ComfyRenderError) return 'generation_failed'
  if (error instanceof ComfyTrackingError) return 'comfy_tracking_unknown'
  if (error instanceof VideoDownloadError) return 'delivery_failed'
}

async function concatAndRemuxComfyChunks(
  chunkVideos: string[],
  fullAudioAbs: string | null,
  outVideoAbs: string,
  outputSize?: ReturnType<typeof getComfyVideoSize>,
  audioSegmentDurations?: number[],
): Promise<void> {
  const tempDir = path.dirname(chunkVideos[0])
  const concatRaw = path.join(tempDir, 'chunks_concat.mp4')
  const audioPath = fullAudioAbs && fs.existsSync(fullAudioAbs) ? fullAudioAbs : null
  const singleClip = chunkVideos.length === 1 && !audioSegmentDurations
  const audioOptions = ['-c:a', 'aac', '-ar', '48000', '-b:a', '192k', '-movflags', '+faststart']
  await new Promise<void>((resolve, reject) => {
    const command = ffmpeg()
    const filters: string[] = []
    if (outputSize) {
      const { width, height } = outputSize
      filters.push(
        `scale=${width}:${height}:force_original_aspect_ratio=increase:force_divisible_by=2`,
        `crop=${width}:${height}`,
        'setsar=1',
      )
    }
    if (singleClip) {
      command.input(chunkVideos[0])
      if (filters.length) command.videoFilters(filters)
      if (audioPath) {
        command.input(audioPath).outputOptions(['-map', '0:v:0', '-map', '1:a:0', ...audioOptions, '-shortest'])
      }
    } else if (audioSegmentDurations) {
      chunkVideos.forEach(video => command.input(video))
      const trims = audioSegmentDurations.map((duration, i) =>
        `[${i}:v]fps=24,tpad=stop_mode=clone:stop=1,trim=duration=${duration},setpts=PTS-STARTPTS[v${i}]`)
      const inputs = audioSegmentDurations.map((_, i) => `[v${i}]`).join('')
      const concat = `${inputs}concat=n=${chunkVideos.length}:v=1:a=0`
      command.complexFilter([...trims, `${[concat, ...filters].join(',')}[video]`], 'video')
    } else {
      const listPath = path.join(tempDir, 'chunks_concat.txt')
      fs.writeFileSync(listPath, chunkVideos.map(v => `file '${v.replace(/'/g, "'\\''")}'`).join('\n'), 'utf-8')
      command.input(listPath).inputOptions(['-f', 'concat', '-safe', '0'])
      if (filters.length) command.videoFilters(filters)
    }
    command
      .outputOptions(['-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p',
        ...(fullAudioAbs && !(singleClip && audioPath) ? ['-an'] : [])])
      .output(singleClip ? outVideoAbs : concatRaw)
      .on('end', () => resolve())
      .on('error', reject)
      .run()
  })

  if (singleClip) return

  if (audioPath) {
    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(concatRaw)
        .input(audioPath)
        // The video is already trimmed at each dialogue boundary. Using -shortest with
        // stream copy here can drop reordered H.264 frames at the end of the last line.
        .outputOptions(['-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...audioOptions,
          ...(audioSegmentDurations ? [] : ['-shortest'])])
        .output(outVideoAbs)
        .on('end', () => resolve())
        .on('error', reject)
        .run()
    })
  } else {
    fs.renameSync(concatRaw, outVideoAbs)
  }
}

async function runComfyWorkflowTask(
  record: SysTaskRecord,
  config: AIConfig,
  params: Record<string, any>,
): Promise<void> {
  const preset = (params.workflowPreset || (params.blenderSequenceDir ? 'controlnet_sequence' : 'h3_audio_driven')) as ComfyWorkflowPreset
  const isH3 = isH3Workflow(preset)
  const chunkWorkDir = path.join(STORAGE_ROOT, 'temp', `comfy-task-${record.id}`)
  fs.mkdirSync(chunkWorkDir, { recursive: true })

  const multishot = params.multishot as MultishotPlan | undefined
  const fullAudioAbs = multishot ? await prepareMultishotAudio(multishot, chunkWorkDir) :
    params.drivenAudioUrl ? resolveMediaAbsPath(params.drivenAudioUrl.replace(/^\/static\//, 'static/')) : null
  if (fullAudioAbs && !fs.existsSync(fullAudioAbs)) {
    throw new Error('File audio penggerak shot tidak ditemukan')
  }
  if (preset === PI_H3_PRESET && !fullAudioAbs && Number(params.duration || 5) > 14) {
    throw new Error('Shot pi-H3 tanpa audio penggerak maksimal 14 detik. Bagi shot yang lebih panjang.')
  }
  if (!fullAudioAbs && (preset === 'wan_s2v' || preset === 'lipsync_postpass')) {
    throw new Error(`Workflow ${preset} memerlukan audio penggerak shot`)
  }
  let chunks: Array<{
    index: number
    startSec: number
    endSec: number
    durationSec: number
    frameCount: number
    audioPath: string
    status?: 'pending' | 'completed'
    promptId?: string
    videoPath?: string
    lastFramePath?: string
  }> = Array.isArray(params.chunks) ? params.chunks : []

  if (!chunks.length) {
    if (isH3 || preset === 'wan_s2v') {
      const verticalDialogue = preset === PI_H3_PRESET && params.aspectRatio === '9:16'
        && multishot?.shots.some(shot => shot.turns.some(turn => !turn.offscreen))
      params.comfyVideoSize = verticalDialogue
        ? { width: 576, height: 1024 }
        : getComfyVideoSize(params.resolution, params.aspectRatio)
    }
    if (fullAudioAbs && preset !== 'lipsync_postpass') {
      chunks = (await splitAudioIntoChunks(fullAudioAbs, chunkWorkDir, {
        // Preserve audio timing while keeping long dialogue within the H3 render budget.
        maxChunkSec: multishot ? MULTISHOT_MAX_FRAMES / MULTISHOT_FPS : 14,
        alignH3Frames: isH3,
        fps: 24,
      })).map(c => ({ ...c, status: 'pending' as const }))
    } else {
      const duration = Number(params.duration || 5)
      chunks = [{
        index: 0,
        startSec: 0,
        endSec: duration,
        durationSec: duration,
        frameCount: isH3
          ? alignFrameCount17kPlus5(duration, 24)
          : Math.max(24, Math.round(duration * 24)),
        audioPath: fullAudioAbs || '',
        status: 'pending',
      }]
    }
    params.chunks = chunks
    await db.update(schema.sysTask).set({ params: JSON.stringify(params), updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
  }

  // Preserve the requested export size even if the render needs less VRAM.
  const outputSize: ReturnType<typeof getComfyVideoSize> | undefined = params.comfyVideoSize
  const lipSync = params.lipSync as { dialogue: string; timings?: DialogueTiming[]; silentShot: boolean } | undefined
  const adapter = getVideoAdapter(config.provider)
  const references: string[] = Array.isArray(params.referenceImageUrls) ? params.referenceImageUrls : []
  const firstFrame = params.firstFrameUrl || params.imageUrl
  if (isH3 && references.length > 9) {
    throw new Error('Workflow ComfyUI H3 mendukung maksimal 9 gambar referensi per shot')
  }
  const uploadImage = async (image: string, label: string) => {
    try {
      let source: string
      if (/^https?:\/\//i.test(image)) {
        source = await fetchImageAsCompressedDataUrl(image, { maxWidth: 1280, maxHeight: 1280, quality: 85 })
      } else if (image.startsWith('data:image/')) {
        source = image
      } else {
        const absPath = resolveMediaAbsPath(image.replace(/^\/static\//, 'static/'))
        source = fs.statSync(absPath).size > 350_000
          ? await compressImageFileAsDataUrl(absPath, { maxWidth: 1280, maxHeight: 1280, quality: 85 })
          : absPath
      }
      return await uploadMediaToComfyUI(config.baseUrl, config.apiKey, source)
    } catch (error) {
      throw new Error(`Gagal menyiapkan ${label} untuk ComfyUI: ${(error as Error).message}`)
    }
  }
  const uploadedReferences: string[] = []
  let checkedNodes = false

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    if (chunk.status === 'completed' && chunk.videoPath && fs.existsSync(chunk.videoPath)) {
      continue
    }

    let promptId = chunk.promptId
      || (chunks.length === 1 && !params.comfyRetryVideoSize && chunk.status !== 'completed' && record.stage === 'polling'
        ? record.taskId : undefined)
    if (!promptId) {
      if (!checkedNodes) {
        const nodes = await inspectComfyNodes(config.baseUrl, config.apiKey, preset, Boolean(fullAudioAbs), undefined, params.prismNativeAudio)
        if (!nodes.ok) throw new Error(`Pod ComfyUI belum memiliki node wajib untuk ${preset}: ${nodes.missing.join(', ')}`)
        checkedNodes = true
      }
      const totalUploads = (isH3 && !uploadedReferences.length ? references.length : 0)
        + (isH3 || preset === 'wan_s2v' ? 1 : 0)
        + (chunk.audioPath ? 1 : 0)
        + (preset === 'lipsync_postpass' ? 1 : 0)
      let completedUploads = 0
      const markUploadProgress = () => {
        if (totalUploads > 0) setTaskProgress(record.id, Math.round((++completedUploads * 100) / totalUploads))
      }
      if (totalUploads > 0) {
        await db.update(schema.sysTask).set({ stage: 'uploading', updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
        setTaskProgress(record.id, 0)
      }
      if (isH3 && !uploadedReferences.length) {
        for (const [index, image] of references.entries()) {
          uploadedReferences.push(await uploadImage(image, `gambar referensi ${index + 1}`))
          markUploadProgress()
        }
      }
      const uploadedImages = [...uploadedReferences]
      const previousChunk = chunks[i - 1]
      let frame = previousChunk?.lastFramePath || firstFrame
      let openingImageIndex: number | undefined
      if (isH3 && previousChunk) {
        if (uploadedImages.length >= 9) {
          throw new Error('Segmen lanjutan H3 memerlukan satu slot gambar untuk frame batas')
        }
        frame = previousChunk.lastFramePath
        if (!frame || !fs.existsSync(frame)) {
          const previousVideo = previousChunk.videoPath
          if (!previousVideo || !fs.existsSync(previousVideo)) {
            throw new Error('Video segmen sebelumnya tidak tersedia untuk mengambil frame batas H3')
          }
          frame = path.join(chunkWorkDir, `chunk_${i - 1}_last.png`)
          await extractLastFrame(previousVideo, frame, fullAudioAbs ? previousChunk.endSec - previousChunk.startSec : undefined)
          previousChunk.lastFramePath = frame
        }
      }
      if (isH3 && frame) {
        const referenceIndex = references.indexOf(frame)
        if (referenceIndex >= 0) {
          openingImageIndex = referenceIndex
        } else {
          if (uploadedImages.length >= 9) {
            throw new Error('Frame awal H3 memerlukan satu slot gambar. Kurangi gambar referensi menjadi maksimal 8.')
          }
          openingImageIndex = uploadedImages.length
          uploadedImages.push(await uploadImage(frame, 'frame awal'))
          markUploadProgress()
        }
      } else if (preset === 'wan_s2v') {
        const image = frame || references[0]
        if (!image) throw new Error('Workflow wan_s2v memerlukan gambar referensi')
        uploadedImages.push(await uploadImage(image, 'frame awal'))
        markUploadProgress()
      }

      let uploadedAudio: string | undefined
      if (chunk.audioPath) {
        uploadedAudio = await uploadMediaToComfyUI(config.baseUrl, config.apiKey, chunk.audioPath, 'audio')
        markUploadProgress()
      }

      let uploadedVideo: string | undefined
      if (preset === 'lipsync_postpass') {
        const refVid = Array.isArray(params.referenceVideoUrls) ? params.referenceVideoUrls[0] : null
        const vidAbs = refVid ? resolveMediaAbsPath(refVid.replace(/^\/static\//, 'static/')) : null
        if (!vidAbs) throw new Error('Workflow lipsync_postpass memerlukan video referensi')
        uploadedVideo = await uploadMediaToComfyUI(config.baseUrl, config.apiKey, vidAbs, 'video')
        markUploadProgress()
      }
      await db.update(schema.sysTask).set({ stage: 'submitting', updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
      setTaskProgress(record.id, null)

      const requestedRenderSize: typeof outputSize = params.comfyRetryVideoSize || outputSize
      // H3 and Wan need dimensions aligned to a 32-pixel grid.
      const renderSize = requestedRenderSize && {
        width: Math.ceil(requestedRenderSize.width / 32) * 32,
        height: Math.ceil(requestedRenderSize.height / 32) * 32,
      }
      if (preset === PI_H3_PRESET && renderSize) {
        const hasDialogue = multishot
          ? multishot.shots.some(shot => shot.turns.length > 0)
          : lipSync ? !lipSync.silentShot && Boolean(lipSync.dialogue.trim()) : Boolean(fullAudioAbs)
        const maxPixels = hasDialogue ? 600_000 : 1_500_000
        const scale = Math.min(1, Math.sqrt(maxPixels / (renderSize.width * renderSize.height)))
        renderSize.width = Math.floor(renderSize.width * scale / 32) * 32
        renderSize.height = Math.floor(renderSize.height * scale / 32) * 32
      }
      const prompt = [record.prompt, lipSync && shotLipSyncPrompt(lipSync.dialogue, { ...lipSync, segment: chunk })]
        .filter(Boolean).join('\n\n')
      const graph = await buildComfyWorkflowGraph(preset, {
        prompt: isH3 ? prompt.replace(/@图片(\d+)/g, '<Picture $1>') : prompt,
        uploadedImages,
        openingImageIndex,
        nativeAudio: params.prismNativeAudio,
        uploadedAudio,
        uploadedVideo,
        sequenceDir: params.blenderSequenceDir ? resolveMediaAbsPath(params.blenderSequenceDir) : undefined,
        frameCount: chunk.frameCount,
        ...renderSize,
        seed: params.seed != null ? Number(params.seed) + i : undefined,
        filenamePrefix: `huobao/task-${record.id}-c${i}`,
      })

      const req = adapter.buildGenerateRequest(config, {
        id: record.id,
        model: record.model,
        prompt: record.prompt,
        comfyGraph: graph,
      })

      let resp: Response | undefined
      for (let attempt = 0; attempt < 3; attempt++) {
        resp = await fetch(req.url, {
          method: req.method,
          headers: req.headers,
          body: JSON.stringify(req.body),
          signal: AbortSignal.timeout(120_000),
        })
        if (resp.ok || (![408, 429].includes(resp.status) && resp.status < 500) || attempt === 2) break
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt))
      }
      if (!resp!.ok) throw new Error(`ComfyUI submit gagal (${resp!.status}): ${await resp!.text()}`)
      const submitRes = await resp!.json() as any
      promptId = adapter.parseGenerateResponse(submitRes).taskId
      if (!promptId) throw new Error('ComfyUI tidak mengembalikan prompt_id')
    }

    chunk.promptId = promptId
    await markPolling(record.id, promptId, params)
    const controller = new AbortController()
    activeComfyRenders.set(record.id, { config, promptId, controller })
    let chunkRemoteUrl: string
    try {
      chunkRemoteUrl = await withComfyRenderProgress(record.id, config, promptId,
        () => pollComfyVideo(adapter, config, promptId, POLL_PROFILES.video, controller.signal))
    } catch (error) {
      controller.signal.throwIfAborted()
      if (config.provider !== 'vastai' || !isH3 ||
        !(error instanceof ComfyRenderError) || !/out of memory/i.test(error.message)) throw error

      if (chunks.length > 1) {
        throw new ComfyRenderError(`VRAM GPU tidak cukup untuk segmen H3 ${i + 1}/${chunks.length} (${chunk.frameCount} frame). Gunakan resolusi lebih rendah atau GPU dengan VRAM lebih besar.`)
      }
      if (!outputSize || params.comfyRetryVideoSize || Math.min(outputSize.width, outputSize.height) <= 480) {
        throw new ComfyRenderError('VRAM GPU tidak cukup untuk merender shot H3 secara utuh. Gunakan GPU dengan VRAM lebih besar atau pendekkan durasi shot.')
      }

      // A second generation initialized with a still frame can restart the motion.
      // Retry the entire sequence with its original audio and frame count.
      params.comfyRetryVideoSize = getComfyVideoSize('480p', params.aspectRatio)
      delete chunk.promptId
      await db.update(schema.sysTask).set({ params: JSON.stringify(params), updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
      i--
      continue
    } finally {
      await activeComfyRenders.get(record.id)?.cancellation?.catch(() => {})
      activeComfyRenders.delete(record.id)
    }
    controller.signal.throwIfAborted()

    await db.update(schema.sysTask)
      .set({ stage: 'downloading', updatedAt: now() })
      .where(eq(schema.sysTask.id, record.id))
    setTaskProgress(record.id, 0)
    const chunkLocalAbs = path.join(chunkWorkDir, `chunk_${i}.mp4`)
    const dlHeaders = config.apiKey && new URL(chunkRemoteUrl).origin === new URL(config.baseUrl).origin
      ? { Authorization: `Bearer ${config.apiKey}` }
      : undefined
    try {
      await downloadVideoToPath(chunkRemoteUrl, chunkLocalAbs, {
        headers: dlHeaders,
        attempts: 3,
        timeoutMs: 300_000,
        onProgress: pct => setTaskProgress(record.id, pct),
      })
    } finally {
      setTaskProgress(record.id, null)
    }

    if (i + 1 < chunks.length) {
      const lastFrameAbs = path.join(chunkWorkDir, `chunk_${i}_last.png`)
      const retainedDuration = fullAudioAbs && (isH3 || preset === 'wan_s2v')
        ? chunk.endSec - chunk.startSec : undefined
      await extractLastFrame(chunkLocalAbs, lastFrameAbs, retainedDuration).catch(() => {})
      chunk.lastFramePath = fs.existsSync(lastFrameAbs) ? lastFrameAbs : undefined
    }

    chunk.status = 'completed'
    chunk.videoPath = chunkLocalAbs
    params.chunks = chunks
    await db.update(schema.sysTask).set({ params: JSON.stringify(params), updatedAt: now() }).where(eq(schema.sysTask.id, record.id))
  }

  await db.update(schema.sysTask)
    .set({ stage: 'saving', updatedAt: now() })
    .where(eq(schema.sysTask.id, record.id))
  setTaskProgress(record.id, null)

  const videoDir = path.join(STORAGE_ROOT, 'videos')
  fs.mkdirSync(videoDir, { recursive: true })
  const finalName = `comfy-${record.id}-${Date.now()}.mp4`
  const finalAbs = path.join(videoDir, finalName)
  const chunkVideos = chunks.map(c => c.videoPath!).filter(Boolean)

  const audioSegmentDurations = fullAudioAbs && (params.comfySplitAfterOom || isH3 || preset === 'wan_s2v')
    ? chunks.map(chunk => chunk.endSec - chunk.startSec)
    : undefined
  if (audioSegmentDurations) {
    for (const [index, video] of chunkVideos.entries()) {
      const info = await probeMedia(video)
      if (!info.hasVideo || (info.videoDuration ?? info.duration) + 1 / 24 + 0.001 < audioSegmentDurations[index]) {
        throw new ComfyRenderError(`Segmen ${index + 1} lebih pendek dari dialognya. Hasil lama dipertahankan agar lip-sync tidak bergeser.`)
      }
    }
  }
  await concatAndRemuxComfyChunks(chunkVideos, fullAudioAbs, finalAbs, outputSize, audioSegmentDurations)
  if (params.prismNativeAudio) {
    const issue = prismMediaError(await probeMedia(finalAbs), chunks[0].frameCount)
    if (issue) throw new ComfyRenderError(issue)
  }
  const localRel = `static/videos/${finalName}`
  await extractVideoPoster(localRel)
  if (multishot) {
    const outputs = await splitMultishotVideo(finalAbs, multishot, path.basename(finalName, '.mp4'))
    finishMultishot(record, multishot, localRel, params, outputs)
    return
  }

  const totalDur = Math.ceil((audioSegmentDurations || chunks.map(chunk => chunk.durationSec))
    .reduce((sum, duration) => sum + duration, 0))
  db.transaction(tx => {
    const newer = record.storyboardId ? tx.select({ id: schema.sysTask.id }).from(schema.sysTask)
      .where(and(eq(schema.sysTask.storyboardId, record.storyboardId), eq(schema.sysTask.type, 'video'), gt(schema.sysTask.id, record.id))).get() : null
    const shot = record.storyboardId ? tx.select().from(schema.storyboards).where(eq(schema.storyboards.id, record.storyboardId)).get() : undefined
    if (shot && !newer && params.sceneMode) {
      const ep = tx.select().from(schema.episodes).where(eq(schema.episodes.id, shot.episodeId)).get()
      const issue = checkTake(params, ep?.audioMode, shot)
      if (issue) throw new ComfyRenderError(issue + ' Render ulang adegan. Video sebelumnya dipertahankan.')
    }
    const activeRevision = shot && getEpisodeAudioRevision(shot.episodeId)
    const lockedInput = activeRevision?.timeline.find(item => item.shotId === shot?.id)
    const matchesLock = activeRevision
      ? Boolean(shot && params.episodeAudioRevision && lockedInput?.audioUrl === params.drivenAudioUrl && matchesLockedShot(shot, lockedInput))
      : !params.episodeAudioRevision
    if (record.storyboardId && !newer && matchesLock) {
      if (preset === 'lipsync_postpass') {
        tx.update(schema.storyboards).set({ composedVideoUrl: localRel, lipSyncVideoUrl: localRel, updatedAt: now(),
          lastFrameImage: sql`CASE WHEN ${schema.storyboards.videoUrl} IS NOT NULL OR ${schema.storyboards.composedVideoUrl} IS ${localRel} THEN ${schema.storyboards.lastFrameImage} ELSE NULL END` })
          .where(and(eq(schema.storyboards.id, record.storyboardId),
            eq(schema.storyboards.videoUrl, params.referenceVideoUrls[0]),
            eq(schema.storyboards.audioUrl, params.drivenAudioUrl))).run()
      } else {
        tx.update(schema.storyboards).set({ videoUrl: localRel, updatedAt: now(),
          composedVideoUrl: sql`CASE WHEN ${schema.storyboards.videoUrl} IS ${localRel} THEN ${schema.storyboards.composedVideoUrl} ELSE NULL END`,
          lipSyncVideoUrl: sql`CASE WHEN ${schema.storyboards.videoUrl} IS ${localRel} THEN ${schema.storyboards.lipSyncVideoUrl} ELSE NULL END`,
          lastFrameImage: sql`CASE WHEN ${schema.storyboards.videoUrl} IS ${localRel} THEN ${schema.storyboards.lastFrameImage} ELSE NULL END` })
          .where(eq(schema.storyboards.id, record.storyboardId)).run()
      }
    }
    tx.update(schema.sysTask).set({
      localPath: localRel,
      params: JSON.stringify({ ...params, resultDuration: totalDur }),
      status: 'completed',
      stage: 'completed',
      errorCode: null,
      errorMsg: null,
      completedAt: now(),
      updatedAt: now(),
    }).where(eq(schema.sysTask.id, record.id)).run()
  })

  if (record.storyboardId) {
    const [shot] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, record.storyboardId))
    if (shot) queueSceneAnchor(shot.episodeId, shot.id)
    if (preset === 'lipsync_postpass' && shot?.lipSyncVideoUrl === localRel && shot.audioUrl) {
      await muxShotAudio(record.storyboardId).catch(error => {
        logTaskWarn('VideoTask', 'lip-sync-mux-failed', { id: record.id, error: safeTaskError(error) })
      })
    }
  }
}

export async function resumeInterruptedTasks() {
  const tasks = await db.select().from(schema.sysTask).where(eq(schema.sysTask.status, 'processing')).orderBy(desc(schema.sysTask.id))
  for (const task of tasks) {
    if (task.type === 'video' && (task.taskId || task.resultUrl)) {
      try { await recoverVideoTask(task.id) } catch (error) { await failTask(task.id, safeTaskError(error), 'recovery_failed') }
    } else {
      await failTask(task.id, task.type === 'video' ? '服务中断，提交结果待确认，请先核对上游记录' : '服务重启，生成任务中断，请重试',
        task.type === 'video' ? 'submission_unknown' : 'interrupted')
    }
  }
}

// ─── 参考素材归一化 ───────────────────────────────────────────────

async function normalizeReferenceImages(refs: string[] | null | undefined): Promise<string[]> {
  if (!Array.isArray(refs) || !refs.length) return []

  const deduped = Array.from(
    new Set(
      refs
        .map((item) => String(item || '').trim())
        .filter(Boolean),
    ),
  )

  const normalized = await Promise.all(deduped.map(async (value) => {
    if (value.startsWith('data:image/')) return value
    if (value.startsWith('static/') || value.startsWith('/static/')) {
      const localPath = value.startsWith('/static/') ? value.slice(1) : value
      try {
        return await readImageAsCompressedDataUrl(localPath, {
          maxWidth: 1024,
          maxHeight: 1024,
          quality: 88,
        })
      } catch (err) {
        logTaskWarn('ImageTask', 'reference-read-failed', { path: localPath, error: (err as Error).message })
        return null
      }
    }
    // 远程 URL：下载压缩为 data URL，保证 multipart 上传（OpenAI edits）/ inline_data（Gemini）都可用
    if (/^https?:\/\//.test(value)) {
      try {
        return await fetchImageAsCompressedDataUrl(value, {
          maxWidth: 768,
          maxHeight: 768,
          quality: 68,
        })
      } catch (err) {
        logTaskWarn('ImageTask', 'reference-fetch-failed', { url: value, error: (err as Error).message })
        return null
      }
    }
    return value
  }))

  return normalized.filter((item): item is string => !!item).slice(0, 6)
}

async function normalizeVideoReferenceUrl(value: string | null | undefined): Promise<string | null> {
  const raw = String(value || '').trim()
  if (!raw) return null
  if (raw.startsWith('data:image/')) return raw
  if (raw.startsWith('static/') || raw.startsWith('/static/')) {
    const localPath = raw.startsWith('/static/') ? raw.slice(1) : raw
    try {
      // 视频参考图直接编码原文件，保留原始尺寸、格式、透明通道和画质。
      return readImageAsDataUrl(localPath)
    } catch (err) {
      logTaskWarn('VideoTask', 'reference-read-failed', { path: localPath, error: (err as Error).message })
      return null
    }
  }
  return raw
}

async function normalizeVideoReferenceUrls(refs: string[] | null | undefined): Promise<string[]> {
  if (!Array.isArray(refs) || !refs.length) return []
  const normalized = await Promise.all(
    Array.from(new Set(refs.map((item) => String(item || '').trim()).filter(Boolean))).map((item) => normalizeVideoReferenceUrl(item)),
  )
  return normalized.filter((item): item is string => !!item)
}

/**
 * 将参考视频/音频解析为 Seedance API 可访问的 URL。
 * http(s)/dataURL 直通；本地 static 路径需要 PUBLIC_BASE_URL 拼成公网地址，
 * 未配置时抛出可操作的中文错误（落入 catch 写入 error_msg 供前端展示）。
 */
function resolvePublicMediaUrl(value: string | null | undefined, kind: 'video' | 'audio' | 'file'): string | null {
  const raw = String(value || '').trim()
  if (!raw) return null
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) return raw
  if (raw.startsWith('static/') || raw.startsWith('/static/')) {
    const base = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '')
    if (!base) {
      const label = kind === 'video' ? '视频' : kind === 'audio' ? '音频' : '文件'
      throw new Error(
        `参考${label}为本地路径 ${raw}，但后端未配置 PUBLIC_BASE_URL，上游视频生成 API 无法访问内网地址。` +
        `请在 backend/.env 配置 PUBLIC_BASE_URL（如 https://your-domain.com）后重试，或改用公网 URL。`,
      )
    }
    const p = raw.startsWith('/') ? raw : `/${raw}`
    return `${base}${p}`
  }
  return raw
}

function resolvePublicMediaUrls(refs: string[] | null | undefined, kind: 'video' | 'audio'): string[] {
  if (!Array.isArray(refs) || !refs.length) return []
  const items = Array.from(new Set(refs.map((item) => String(item || '').trim()).filter(Boolean)))
  return items.map((item) => resolvePublicMediaUrl(item, kind)).filter((item): item is string => !!item)
}

function normalizeStoredVideoResolution(resolution: string | null | undefined): string | undefined {
  const value = String(resolution || '').trim().toLowerCase()
  if (value === '480p' || value === '720p' || value === '1080p') return value
  if (value === '2k') return '2K'
  return undefined
}
