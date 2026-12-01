/**
 * RunPod Video Generation Adapter
 * Mendukung video generation berbasis Cloud GPU RunPod:
 * 1. RunPod ComfyUI Pod (proxy: https://[POD_ID]-8188.proxy.runpod.net)
 * 2. RunPod Serverless API (https://api.runpod.ai/v2/{endpoint_id})
 */
import type {
  VideoProviderAdapter,
  ProviderRequest,
  AIConfig,
  VideoGenerationRecord,
  VideoGenResponse,
  VideoPollResponse,
} from './types'
import { joinProviderUrl } from './url'

export class RunPodVideoAdapter implements VideoProviderAdapter {
  provider = 'runpod'
  private lastBaseUrl = 'https://api.runpod.io/graphql'

  buildGenerateRequest(config: AIConfig, record: VideoGenerationRecord): ProviderRequest {
    this.lastBaseUrl = config.baseUrl || 'https://api.runpod.io/graphql'
    const prompt = (record.prompt || '').trim()
    const targetUrl = this.lastBaseUrl

    // Multi-shot picture prompt reference
    let formattedPrompt = prompt
    if (record.referenceImageUrls) {
      try {
        const refImages: string[] = JSON.parse(record.referenceImageUrls)
        if (refImages.length > 0 && !formattedPrompt.includes('<Picture')) {
          const refsTag = refImages.map((_, i) => `<Picture ${i + 1}>`).join(' ')
          formattedPrompt = `${refsTag}\n${formattedPrompt}`
        }
      } catch {}
    }

    // Jika targetUrl adalah RunPod Serverless endpoint (api.runpod.ai/v2/...)
    if (targetUrl.includes('api.runpod.ai/v2')) {
      return {
        url: targetUrl.endsWith('/run') ? targetUrl : `${targetUrl}/run`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apiKey}`,
        },
        body: {
          input: {
            prompt: formattedPrompt,
            seed: record.seed || Math.floor(Math.random() * 1000000),
            steps: 8,
            width: record.aspectRatio === '16:9' ? 1280 : 720,
            height: record.aspectRatio === '16:9' ? 720 : 1280,
          },
        },
      }
    }

    // Default: ComfyUI Graph payload di RunPod Pod (gunakan graph preset jika sudah dibangun)
    const payload = record.comfyGraph
      ? { prompt: record.comfyGraph, client_id: `huobao-runpod-${record.id}` }
      : {
      prompt: {
        "3": {
          "class_type": "KSampler",
          "inputs": {
            "seed": record.seed || Math.floor(Math.random() * 1000000),
            "steps": 8,
            "cfg": 1.0,
            "sampler_name": "euler",
            "scheduler": "beta",
            "denoise": 1.0
          }
        },
        "6": {
          "class_type": "CLIPTextEncode",
          "inputs": {
            "text": formattedPrompt
          }
        }
      },
      client_id: `huobao-runpod-${record.id}`
    }

    return {
      url: joinProviderUrl(targetUrl, '', '/prompt'),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { 'Authorization': `Bearer ${config.apiKey}` } : {}),
      },
      body: payload,
    }
  }

  parseGenerateResponse(result: any): VideoGenResponse {
    const taskId = result.id || result.prompt_id || result.taskId
    if (!taskId) throw new Error(result.error || result.message || 'RunPod video generator tidak mengembalikan Task ID')
    return {
      isAsync: true,
      taskId: String(taskId),
    }
  }

  buildPollRequest(config: AIConfig, taskId: string): ProviderRequest {
    this.lastBaseUrl = config.baseUrl || 'https://api.runpod.io/graphql'
    const targetUrl = this.lastBaseUrl

    if (targetUrl.includes('api.runpod.ai/v2')) {
      const base = targetUrl.replace(/\/run$/, '')
      return {
        url: `${base}/status/${taskId}`,
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${config.apiKey}`,
        },
        body: undefined,
      }
    }

    // ComfyUI history polling
    return {
      url: joinProviderUrl(targetUrl, '', `/history/${taskId}`),
      method: 'GET',
      headers: {
        ...(config.apiKey ? { 'Authorization': `Bearer ${config.apiKey}` } : {}),
      },
      body: undefined,
    }
  }

  parsePollResponse(result: any): VideoPollResponse {
    // 1. Polling response dari RunPod Serverless (status: COMPLETED, IN_PROGRESS, FAILED)
    if (result.status) {
      if (result.status === 'COMPLETED') {
        const videoUrl = result.output?.video_url || result.output?.url || (Array.isArray(result.output) ? result.output[0] : null)
        if (!videoUrl) throw new Error('RunPod serverless selesai namun tidak mengembalikan URL video')
        return { status: 'completed', videoUrl }
      }
      if (result.status === 'FAILED' || result.status === 'CANCELLED') {
        return { status: 'failed', error: result.error || 'Tugas RunPod gagal' }
      }
      return { status: 'processing' }
    }

    // 2. Polling response dari ComfyUI (/history/{prompt_id})
    const taskId = Object.keys(result)[0]
    const taskData = result[taskId]
    if (!taskData) {
      return { status: 'processing' }
    }

    const outputs = taskData.outputs || {}
    for (const nodeId of Object.keys(outputs)) {
      const nodeOut = outputs[nodeId]
      const videos = nodeOut.gifs || nodeOut.videos || nodeOut.images
      if (videos && videos.length > 0) {
        const file = videos[0]
        const filename = file.filename
        const subfolder = file.subfolder ? `&subfolder=${file.subfolder}` : ''
        const type = file.type ? `&type=${file.type}` : ''
        const videoUrl = joinProviderUrl(this.lastBaseUrl, '', `/view?filename=${filename}${subfolder}${type}`)
        return { status: 'completed', videoUrl }
      }
    }

    const status = taskData.status || {}
    if (status.status_str === 'error') {
      const errMsg = status.messages ? JSON.stringify(status.messages) : 'RunPod ComfyUI render failed'
      return { status: 'failed', error: errMsg }
    }

    return { status: 'processing' }
  }

  extractVideoUrl(result: any): string | null {
    if (typeof result === 'string') return result
    if (result?.videoUrl) return result.videoUrl
    if (result?.video_url) return result.video_url
    if (result?.url) return result.url
    if (result?.output?.video_url) return result.output.video_url
    if (result?.output?.url) return result.output.url
    return null
  }
}
