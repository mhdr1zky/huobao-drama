/**
 * ComfyUI HTTP Client & Workflow Builder for RunPod / Vast.ai pods.
 */
import fs from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { joinProviderUrl } from './adapters/url.js'
import type { AIConfig, VideoProviderAdapter } from './adapters/types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORKFLOWS_DIR = process.env.HUOBAO_COMFY_WORKFLOWS_DIR
  || path.resolve(__dirname, '../../workspace/workflows')

export const PI_H3_PRESET = 'pi_h3_2step'

export type ComfyWorkflowPreset = 'h3_audio_driven' | typeof PI_H3_PRESET | 'wan_s2v' | 'lipsync_postpass' | 'controlnet_sequence'

export function isH3Workflow(preset?: string) {
  return preset === 'h3_audio_driven' || preset === PI_H3_PRESET
}

export interface ComfyUploadResult {
  name: string
  subfolder?: string
  type?: string
}

const H3_NODES = ['LoadImage', 'LoadAudio', 'MolmoH3EncoderLoader', 'MolmoH3ReferenceToVideo',
  'MiniMaxH3AudioLatentControlT8', 'MiniMaxH3SigmaShift', 'VHS_VideoCombine']
const PI_H3_MODELS: Record<string, { input: string; filename: string }> = {
  UNETLoader: { input: 'unet_name', filename: 'minimax_h3_ref2va_pruned_int8_convrot.safetensors' },
  'Load LakonLab Adapter': { input: 'adapter_name', filename: 'pi_h3_2step_adapter.safetensors' },
}
const REQUIRED_NODES: Record<ComfyWorkflowPreset, string[]> = {
  h3_audio_driven: H3_NODES,
  pi_h3_2step: [...H3_NODES, ...Object.keys(PI_H3_MODELS), 'pi-Flow Scheduler', 'ModelAttentionBackend'],
  wan_s2v: ['LoadImage', 'VHS_LoadAudio', 'WanSoundImageToVideo', 'VHS_VideoCombine'],
  lipsync_postpass: ['VHS_LoadVideo', 'VHS_LoadAudio', 'LatentSyncNode', 'VHS_VideoCombine'],
  controlnet_sequence: ['VHS_LoadImagesPath', 'ControlNetLoader', 'ControlNetApplyAdvanced', 'VHS_VideoCombine'],
}

export class ComfyRenderError extends Error {}
export class ComfyTrackingError extends Error {}

export async function cancelComfyVideo(config: AIConfig, promptId: string): Promise<boolean> {
  const headers = config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : undefined
  const signal = AbortSignal.timeout(15_000)
  const response = await fetch(joinProviderUrl(config.baseUrl, '', `/api/jobs/${encodeURIComponent(promptId)}/cancel`), {
    method: 'POST',
    headers,
    signal,
  })
  if (response.status === 404 || response.status === 405) {
    const queueUrl = joinProviderUrl(config.baseUrl, '', '/queue')
    const readQueue = async () => {
      const queue = await fetch(queueUrl, { headers, signal })
      if (!queue.ok) throw new Error(`Antrean ComfyUI tidak dapat diperiksa (HTTP ${queue.status}).`)
      return await queue.json()
    }
    const containsPrompt = (items: unknown) =>
      Array.isArray(items) && items.some(item => Array.isArray(item) && item[1] === promptId)
    const before = await readQueue()
    if (containsPrompt(before.queue_running)) {
      throw new Error('Versi ComfyUI pada pod ini belum mendukung pembatalan per shot yang sedang dirender.')
    }
    if (!containsPrompt(before.queue_pending)) return false

    const removed = await fetch(queueUrl, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ delete: [promptId] }),
      signal,
    })
    if (!removed.ok) throw new Error(`ComfyUI gagal menghapus shot dari antrean (HTTP ${removed.status}).`)
    const after = await readQueue()
    if (containsPrompt(after.queue_running)) {
      throw new Error('Shot mulai dirender sebelum pembatalan dikonfirmasi. Versi ComfyUI ini hanya mendukung pembatalan shot yang masih antre.')
    }
    if (containsPrompt(after.queue_pending)) return false

    const history = await fetch(joinProviderUrl(config.baseUrl, '', `/history/${encodeURIComponent(promptId)}`), { headers, signal })
    if (!history.ok) throw new Error(`Pembatalan shot belum dapat dikonfirmasi (HTTP ${history.status}).`)
    return !Object.hasOwn(await history.json(), promptId)
  }
  if (!response.ok) throw new Error(`ComfyUI gagal membatalkan render (HTTP ${response.status}).`)
  const result = await response.json()
  return result.cancelled === true
}

export async function pollComfyVideo(
  adapter: VideoProviderAdapter,
  config: AIConfig,
  promptId: string,
  { attempts, intervalMs }: { attempts: number; intervalMs: number },
  signal?: AbortSignal,
): Promise<string> {
  const { url, headers } = adapter.buildPollRequest(config, promptId)
  const readJson = async (endpoint: string) => {
    try {
      const timeout = AbortSignal.timeout(60_000)
      const response = await fetch(endpoint, { headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
      return response.ok ? await response.json() : null
    } catch {
      signal?.throwIfAborted()
      return null
    }
  }
  const queueUrl = joinProviderUrl(config.baseUrl, '', '/queue')
  let missingChecks = 0
  for (let remaining = attempts; remaining > 0; remaining--) {
    if (remaining !== attempts || intervalMs > 0) await delay(intervalMs, undefined, { signal })
    signal?.throwIfAborted()
    const history = await readJson(url)
    if (history) {
      const result = adapter.parsePollResponse(history)
      if (result.status === 'failed') {
        throw new ComfyRenderError(result.error || 'ComfyUI melaporkan render gagal')
      }
      if (result.status === 'completed' && result.videoUrl) return result.videoUrl
    }
    const queue = history || remaining === 1 ? await readJson(queueUrl) : null
    if (!Array.isArray(queue?.queue_running) || !Array.isArray(queue?.queue_pending)) {
      missingChecks = 0
      continue
    }
    const inQueue = [...queue.queue_running, ...queue.queue_pending]
      .some(item => Array.isArray(item) && item[1] === promptId)
    if (inQueue) {
      missingChecks = 0
      if (remaining === 1) remaining = attempts + 1
    } else if (history) {
      if (++missingChecks === 2) break
    }
  }
  throw new ComfyTrackingError('Status render ComfyUI belum terkonfirmasi. Gunakan Pulihkan untuk memeriksa prompt yang sama.')
}

const uploadedInputCache = new Map<string, string>()

export async function uploadMediaToComfyUI(
  baseUrl: string,
  apiKey: string | undefined,
  localAbsPath: string,
  kind: 'image' | 'audio' | 'video' = 'image',
): Promise<string> {
  const dataImage = kind === 'image' ? /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/i.exec(localAbsPath) : null
  const bytes = dataImage ? Buffer.from(dataImage[2], 'base64') : await fs.readFile(localAbsPath)
  const cacheKey = `${joinProviderUrl(baseUrl, '', '')}|${createHash('sha256').update(bytes).digest('hex')}`
  const cached = uploadedInputCache.get(cacheKey)
  if (cached) return cached
  const originalName = dataImage ? `reference.${dataImage[1].split('/')[1]}` : path.basename(localAbsPath)
  const mime = dataImage?.[1] || (kind === 'audio' ? 'audio/wav' : kind === 'video' ? 'video/mp4' : 'application/octet-stream')
  const uploadedName = await uploadComfyInput(baseUrl, apiKey, new Blob([bytes], { type: mime }), originalName)
  if (uploadedInputCache.size >= 200) uploadedInputCache.clear()
  uploadedInputCache.set(cacheKey, uploadedName)
  return uploadedName
}

async function uploadComfyInput(
  baseUrl: string, apiKey: string | undefined, blob: Blob, originalName: string, signal?: AbortSignal,
): Promise<string> {
  const url = joinProviderUrl(baseUrl, '', '/upload/image')
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const attempts = 3
  for (let attempt = 0; attempt < attempts; attempt++) {
    const form = new FormData()
    form.append('image', blob, `${randomUUID()}-${originalName}`)
    form.append('overwrite', 'true')
    try {
      const timeout = AbortSignal.timeout(180_000)
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: form,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      if (!res.ok) {
        const body = (await res.text().catch(() => '')).slice(0, 200)
        const retryableStatus = [408, 429].includes(res.status) || res.status >= 500
        if (retryableStatus && attempt < attempts - 1) {
          await delay(1000 * 2 ** attempt, undefined, { signal })
          continue
        }
        throw new Error(`ComfyUI upload ${originalName} gagal (${res.status}): ${body}`)
      }
      const uploaded = await res.json() as ComfyUploadResult
      if (!uploaded.name || (uploaded.type && uploaded.type !== 'input')) {
        throw new Error(`ComfyUI tidak mengembalikan nama file input untuk ${originalName}`)
      }
      return uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.name}` : uploaded.name
    } catch (error) {
      signal?.throwIfAborted()
      const retryable = error instanceof TypeError || ['TimeoutError', 'AbortError'].includes((error as Error).name)
      if (!retryable || attempt === attempts - 1) throw error
      await delay(1000 * 2 ** attempt, undefined, { signal })
    }
  }
  throw new Error(`ComfyUI upload ${originalName} gagal setelah ${attempts} percobaan`)
}

export async function submitH3Warmup(baseUrl: string, signal: AbortSignal, preset: 'h3_audio_driven' | typeof PI_H3_PRESET = 'h3_audio_driven'): Promise<string> {
  // One second of silent mono PCM at 24 kHz, sufficient for the 22-frame H3 clip.
  const sampleRate = 24_000
  const wav = Buffer.alloc(44 + sampleRate * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)

  const audio = await uploadComfyInput(baseUrl, undefined, new Blob([wav], { type: 'audio/wav' }), 'h3-warmup.wav', signal)
  const graph = await buildComfyWorkflowGraph(preset, {
    prompt: 'A still gray frame.',
    uploadedImages: ['warmup-placeholder'],
    uploadedAudio: audio,
    width: 256,
    height: 256,
    frameCount: 22,
    seed: 0,
    filenamePrefix: 'huobao/warmup',
  })
  graph.img_0 = { class_type: 'EmptyImage', inputs: { width: 256, height: 256, batch_size: 1, color: 0x808080 } }
  graph.sigmas.inputs.steps = 2
  graph.combine.inputs.save_output = false
  const response = await fetch(joinProviderUrl(baseUrl, '', '/prompt'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: graph, number: Number.MAX_SAFE_INTEGER }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  })
  const result = await response.json()
  if (!response.ok || typeof result.prompt_id !== 'string' || !result.prompt_id) {
    throw new Error(`Warm-up H3 ditolak ComfyUI (${response.status}): ${JSON.stringify(result.node_errors || result.error || result).slice(0, 500)}`)
  }
  return result.prompt_id
}

export async function inspectComfyNodes(
  baseUrl: string,
  apiKey: string | undefined,
  preset: ComfyWorkflowPreset,
  requiresAudio = true,
  signal = AbortSignal.timeout(30_000),
  nativeAudio = false,
): Promise<{ ok: boolean; missing: string[] }> {
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const required = (REQUIRED_NODES[preset] || []).filter(node =>
    !isH3Workflow(preset) || requiresAudio || !['LoadAudio', 'MiniMaxH3AudioLatentControlT8'].includes(node))
  if (nativeAudio) required.push('VAEDecodeAudio')
  const checked = await Promise.all(required.map(async node => {
    const url = joinProviderUrl(baseUrl, '', `/object_info/${encodeURIComponent(node)}`)
    const fetchNode = async () => {
      const res = await fetch(url, { headers, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) })
      if (res.status === 404) return {}
      if (!res.ok) throw new Error(`ComfyUI /object_info/${node} gagal (${res.status})`)
      return await res.json() as Record<string, { output_node?: boolean; input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }>
    }
    const info = await fetchNode().catch(error => {
      if (signal.aborted || !(error instanceof TypeError || error.name === 'TimeoutError')) throw error
      return fetchNode()
    })
    if (!(node in info) || (node === 'VHS_VideoCombine' && info[node]?.output_node === false)) return node
    const model = preset === PI_H3_PRESET ? PI_H3_MODELS[node] : undefined
    if (model) {
      const input = info[node]?.input
      const field = input?.required?.[model.input] ?? input?.optional?.[model.input]
      const choices = Array.isArray(field) ? field[0] === 'COMBO' ? field[1]?.options : field[0] : undefined
      if (Array.isArray(choices) && !choices.includes(model.filename)) return model.filename
    }
  }))
  const missing = checked.filter((node): node is string => node !== undefined)
  return { ok: missing.length === 0, missing }
}

export function getComfyVideoSize(resolution?: string, aspectRatio?: string) {
  const shortSide = resolution === '480p' ? 480 : resolution === '1080p' ? 1080 : 720
  // Round to an even pixel count for yuv420p encoding.
  const longSide = Math.round(shortSide * 16 / 9 / 2) * 2
  if (aspectRatio === '1:1') return { width: shortSide, height: shortSide }
  if (aspectRatio === '9:16') return { width: shortSide, height: longSide }
  return { width: longSide, height: shortSide }
}

export async function buildComfyWorkflowGraph(
  preset: ComfyWorkflowPreset,
  inputs: {
    prompt?: string
    uploadedImages?: string[]
    openingImageIndex?: number
    uploadedAudio?: string
    nativeAudio?: boolean
    uploadedVideo?: string
    sequenceDir?: string
    frameCount?: number
    width?: number
    height?: number
    seed?: number
    filenamePrefix?: string
  },
): Promise<Record<string, any>> {
  const templatePath = path.join(WORKFLOWS_DIR, `${preset}.json`)
  const raw = await fs.readFile(templatePath, 'utf-8')
  const graph = JSON.parse(raw) as Record<string, any>
  let prompt = inputs.prompt
  if (inputs.nativeAudio && (preset !== 'h3_audio_driven' || inputs.uploadedAudio)) {
    throw new Error('Audio bawaan memerlukan PRISM tanpa audio penggerak.')
  }

  if (isH3Workflow(preset)) {
    delete graph.img_0
    delete graph.ref_0.inputs['ref_images.ref_image_0']
    for (const [index, image] of (inputs.uploadedImages || []).entries()) {
      const id = `img_${index}`
      graph[id] = { class_type: 'LoadImage', inputs: { image } }
      graph.ref_0.inputs[`ref_images.ref_image_${index}`] = [id, 0]
    }
    if (inputs.openingImageIndex !== undefined) {
      const picture = inputs.openingImageIndex + 1
      const body = preset === PI_H3_PRESET ? prompt?.replace(/^\s*r34l1sm\b\s*/i, '') : prompt
      prompt = [
        `Begin the video with <Picture ${picture}> as the opening composition. Match its camera framing, character positions, poses, and visible props before continuing with the action below.`,
        body,
      ].filter(Boolean).join('\n\n')
    }
    if (!inputs.uploadedAudio) {
      delete graph.aud_0
      delete graph.aud_ctrl
      graph.sampler.inputs.latent_image = ['ref_0', 1]
      if (inputs.nativeAudio) {
        graph.decode_audio = {
          class_type: 'VAEDecodeAudio',
          inputs: { samples: ['sampler', 0], vae: ['vae_audio', 0] },
        }
        graph.combine.inputs.audio = ['decode_audio', 0]
      } else {
        delete graph.combine.inputs.audio
      }
    }
  }

  if (preset === PI_H3_PRESET) {
    const body = (prompt || '').replace(/^\s*r34l1sm\b\s*/i, '').trim()
    prompt = ['r34l1sm', body].filter(Boolean).join('\n\n')
  }

  if (typeof prompt === 'string' && prompt.trim()) {
    const extras: string[] = []
    if (!/\b(steady\s+gaze|eye\s+contact|wandering\s+eyes)\b/i.test(prompt)) {
      extras.push('steady gaze, natural blinking, consistent eye direction')
    }
    if (!/\bno\s+subtitles?\b/i.test(prompt)) {
      extras.push('No subtitles, no captions, no on-screen text, no watermark.')
    }
    if (extras.length) {
      prompt = `${prompt.trim()}\n\n${extras.join('. ').replace(/\.\./g, '.')}`
    }
  }

  const seed = inputs.seed ?? Math.floor(Math.random() * 1_000_000)
  const prefix = inputs.filenamePrefix || `huobao/${preset}-${Date.now()}`

  for (const node of Object.values(graph)) {
    if (!node || typeof node !== 'object' || !node.inputs) continue
    if (!isH3Workflow(preset) && node.class_type === 'LoadImage' && inputs.uploadedImages?.[0]) {
      node.inputs.image = inputs.uploadedImages[0]
    }
    if (inputs.uploadedAudio) {
      if (node.class_type === 'VHS_LoadAudio') node.inputs.audio_file = inputs.uploadedAudio
      if (node.class_type === 'LoadAudio') node.inputs.audio = inputs.uploadedAudio
    }
    if (node.class_type === 'VHS_LoadVideo' && inputs.uploadedVideo) {
      node.inputs.video = inputs.uploadedVideo
    }
    if (node.class_type === 'VHS_LoadImagesPath' && inputs.sequenceDir) {
      node.inputs.directory = inputs.sequenceDir
    }
    if ('prompt' in node.inputs && typeof prompt === 'string') {
      node.inputs.prompt = prompt
    }
    if ('text' in node.inputs && typeof prompt === 'string') {
      node.inputs.text = prompt
    }
    if ('length' in node.inputs && inputs.frameCount) {
      node.inputs.length = inputs.frameCount
    }
    if ('width' in node.inputs && inputs.width) node.inputs.width = inputs.width
    if ('height' in node.inputs && inputs.height) node.inputs.height = inputs.height
    if ('noise_seed' in node.inputs) node.inputs.noise_seed = seed
    if ('seed' in node.inputs) node.inputs.seed = seed
    if (node.class_type === 'VHS_VideoCombine') {
      node.inputs.filename_prefix = prefix
    }
  }

  return graph
}
