/**
 * ComfyUI Local / Self-Hosted Image Generation Adapter
 * Uses ComfyUI /prompt + /history/{prompt_id} + /view endpoints.
 * Default workflow targets Flux.2 Klein 4B GGUF (UnetLoaderGGUF + CLIPLoader[flux2] + EmptyFlux2LatentImage).
 */
import type {
  ImageProviderAdapter,
  ProviderRequest,
  AIConfig,
  ImageGenerationRecord,
  ImageGenResponse,
  ImagePollResponse,
} from './types'
import { joinProviderUrl } from './url'

function parseDimensions(size?: string | null): { width: number; height: number } {
  const match = (size || '').match(/^(\d+)x(\d+)$/i)
  if (!match) return { width: 1024, height: 1024 }
  const align16 = (n: number) => Math.max(256, Math.min(2048, Math.round(n / 16) * 16))
  return {
    width: align16(Number(match[1])),
    height: align16(Number(match[2])),
  }
}

function parseReferenceFilenames(raw?: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.map(v => String(v || '').trim()).filter(Boolean).slice(0, 6)
      : []
  } catch {
    return []
  }
}

export class ComfyUIImageAdapter implements ImageProviderAdapter {
  provider = 'comfyui'
  private lastBaseUrl = 'http://127.0.0.1:8188'

  buildGenerateRequest(config: AIConfig, record: ImageGenerationRecord): ProviderRequest {
    this.lastBaseUrl = config.baseUrl || 'http://127.0.0.1:8188'
    const modelName = record.model || config.model || 'flux-2-klein-4b-Q6_K.gguf'
    const { width, height } = parseDimensions(record.size)
    const seed = Math.floor(Math.random() * 2147483647)
    const references = parseReferenceFilenames(record.referenceImages)

    const workflow: Record<string, any> = {
      '1': {
        class_type: 'UnetLoaderGGUF',
        inputs: { unet_name: modelName },
      },
      '2': {
        class_type: 'CLIPLoader',
        inputs: { clip_name: 'qwen_3_4b.safetensors', type: 'flux2' },
      },
      '3': {
        class_type: 'VAELoader',
        inputs: { vae_name: 'flux2-vae.safetensors' },
      },
      '4': {
        class_type: 'CLIPTextEncode',
        inputs: { text: record.prompt || '', clip: ['2', 0] },
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: { text: '', clip: ['2', 0] },
      },
      '6': {
        class_type: 'EmptyFlux2LatentImage',
        inputs: { width, height, batch_size: 1 },
      },
      '7': {
        class_type: 'KSampler',
        inputs: {
          model: ['1', 0],
          positive: ['4', 0],
          negative: ['5', 0],
          latent_image: ['6', 0],
          seed,
          steps: 4,
          cfg: 1,
          sampler_name: 'euler',
          scheduler: 'simple',
          denoise: 1,
        },
      },
      '8': {
        class_type: 'VAEDecode',
        inputs: { samples: ['7', 0], vae: ['3', 0] },
      },
      '9': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'huobao_img', images: ['8', 0] },
      },
    }

    let positiveRef: [string, number] = ['4', 0]
    references.forEach((filename, idx) => {
      const loadId = `ref_load_${idx}`
      const encodeId = `ref_enc_${idx}`
      const condId = `ref_cond_${idx}`
      workflow[loadId] = {
        class_type: 'LoadImage',
        inputs: { image: filename },
      }
      workflow[encodeId] = {
        class_type: 'VAEEncode',
        inputs: { pixels: [loadId, 0], vae: ['3', 0] },
      }
      workflow[condId] = {
        class_type: 'ReferenceLatent',
        inputs: { conditioning: positiveRef, latent: [encodeId, 0] },
      }
      positiveRef = [condId, 0]
    })
    workflow['7'].inputs.positive = positiveRef

    return {
      url: joinProviderUrl(this.lastBaseUrl, '', '/prompt'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: { prompt: workflow, client_id: `huobao-img-${record.id}` },
    }
  }

  parseGenerateResponse(result: any): ImageGenResponse {
    const promptId = result?.prompt_id || result?.taskId || result?.id
    if (!promptId) throw new Error(result?.error || result?.message || 'ComfyUI tidak mengembalikan prompt_id')
    return {
      isAsync: true,
      taskId: String(promptId),
    }
  }

  buildPollRequest(config: AIConfig, taskId: string): ProviderRequest {
    this.lastBaseUrl = config.baseUrl || 'http://127.0.0.1:8188'
    return {
      url: joinProviderUrl(this.lastBaseUrl, '', `/history/${taskId}`),
      method: 'GET',
      headers: {
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: undefined,
    }
  }

  parsePollResponse(result: any): ImagePollResponse {
    const taskId = Object.keys(result || {})[0]
    const taskData = taskId ? result[taskId] : undefined
    if (!taskData) return { status: 'processing' }

    const status = taskData.status
    if (status && status.status_str === 'error') {
      const errMsg = status.messages ? JSON.stringify(status.messages) : 'ComfyUI image render failed'
      return { status: 'failed', error: errMsg }
    }

    if (taskData.outputs) {
      const base = this.lastBaseUrl.replace(/\/+$/, '')
      for (const nodeId of Object.keys(taskData.outputs)) {
        const out = taskData.outputs[nodeId]
        if (out?.images && out.images.length > 0) {
          const img = out.images[0]
          return {
            status: 'completed',
            imageUrl: `${base}/view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder || '')}&type=${encodeURIComponent(img.type || 'output')}`,
          }
        }
      }
    }

    return { status: 'processing' }
  }

  extractImageUrl(result: any): string | null {
    return result?.imageUrl || null
  }

  extractImageBase64(): { data: string; mimeType: string } | null {
    return null
  }
}
