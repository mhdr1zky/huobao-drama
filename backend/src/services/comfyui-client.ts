/**
 * ComfyUI HTTP Client & Workflow Builder for RunPod / Vast.ai pods.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { joinProviderUrl } from './adapters/url.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORKFLOWS_DIR = path.resolve(__dirname, '../../workspace/workflows')

export type ComfyWorkflowPreset = 'h3_audio_driven' | 'wan_s2v' | 'lipsync_postpass' | 'controlnet_sequence'

export interface ComfyUploadResult {
  name: string
  subfolder?: string
  type?: string
}

const REQUIRED_NODES: Record<ComfyWorkflowPreset, string[]> = {
  h3_audio_driven: ['LoadImage', 'VHS_LoadAudio', 'MolmoH3ReferenceToVideo', 'MiniMaxH3AudioLatentControlT8', 'VHS_VideoCombine'],
  wan_s2v: ['LoadImage', 'VHS_LoadAudio', 'WanSoundImageToVideo', 'VHS_VideoCombine'],
  lipsync_postpass: ['VHS_LoadVideo', 'VHS_LoadAudio', 'LatentSyncNode', 'VHS_VideoCombine'],
  controlnet_sequence: ['VHS_LoadImagesPath', 'ControlNetLoader', 'ControlNetApplyAdvanced', 'VHS_VideoCombine'],
}

export async function uploadMediaToComfyUI(
  baseUrl: string,
  apiKey: string | undefined,
  localAbsPath: string,
  kind: 'image' | 'audio' | 'video' = 'image',
): Promise<ComfyUploadResult> {
  const bytes = await fs.readFile(localAbsPath)
  const fileName = `${Date.now()}-${path.basename(localAbsPath)}`
  const form = new FormData()
  const mime = kind === 'audio' ? 'audio/wav' : kind === 'video' ? 'video/mp4' : 'image/png'
  form.append('image', new Blob([bytes], { type: mime }), fileName)
  form.append('overwrite', 'true')

  const url = joinProviderUrl(baseUrl, '', '/upload/image')
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) {
    throw new Error(`ComfyUI upload ${kind} gagal (${res.status}): ${(await res.text().catch(() => '')).slice(0, 200)}`)
  }
  return res.json() as Promise<ComfyUploadResult>
}

export async function inspectComfyNodes(
  baseUrl: string,
  apiKey: string | undefined,
  preset: ComfyWorkflowPreset,
): Promise<{ ok: boolean; missing: string[] }> {
  const url = joinProviderUrl(baseUrl, '', '/object_info')
  const headers: Record<string, string> = {}
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
  if (!res.ok) {
    throw new Error(`ComfyUI /object_info gagal (${res.status})`)
  }
  const info = await res.json() as Record<string, unknown>
  const required = REQUIRED_NODES[preset] || []
  const missing = required.filter(node => !(node in info))
  return { ok: missing.length === 0, missing }
}

export async function buildComfyWorkflowGraph(
  preset: ComfyWorkflowPreset,
  inputs: {
    prompt?: string
    uploadedImages?: string[]
    uploadedAudio?: string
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

  const seed = inputs.seed ?? Math.floor(Math.random() * 1_000_000)
  const prefix = inputs.filenamePrefix || `huobao/${preset}-${Date.now()}`

  for (const [nodeId, node] of Object.entries(graph)) {
    if (!node || typeof node !== 'object' || !node.inputs) continue
    if (node.class_type === 'LoadImage' && inputs.uploadedImages?.length) {
      const idx = nodeId === 'img_0' ? 0 : nodeId === 'img_1' ? 1 : 0
      if (inputs.uploadedImages[idx]) node.inputs.image = inputs.uploadedImages[idx]
    }
    if ((node.class_type === 'VHS_LoadAudio' || node.class_type === 'LoadAudio') && inputs.uploadedAudio) {
      node.inputs.audio_file = inputs.uploadedAudio
      node.inputs.audio = inputs.uploadedAudio
    }
    if (node.class_type === 'VHS_LoadVideo' && inputs.uploadedVideo) {
      node.inputs.video = inputs.uploadedVideo
    }
    if (node.class_type === 'VHS_LoadImagesPath' && inputs.sequenceDir) {
      node.inputs.directory = inputs.sequenceDir
    }
    if ('prompt' in node.inputs && typeof inputs.prompt === 'string') {
      node.inputs.prompt = inputs.prompt
    }
    if ('text' in node.inputs && typeof inputs.prompt === 'string') {
      node.inputs.text = inputs.prompt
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
