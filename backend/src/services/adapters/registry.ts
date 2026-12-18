/**
 * Provider Adapter 注册表
 * 根据 provider 名称返回对应的 Adapter 实例
 */
import { OpenAIImageAdapter } from './openai-image'
import { GeminiImageAdapter } from './gemini-image'
import { VolcEngineImageAdapter } from './volcengine-image'
import { ComfyUIImageAdapter } from './comfyui-image'
import { VolcEngineVideoAdapter } from './volcengine-video'
import { MiniMaxVideoAdapter } from './minimax-video'
import { AliyunWanVideoAdapter } from './aliyun-wan-video'
import { VastAIVideoAdapter } from './vastai-video'
import { RunPodVideoAdapter } from './runpod-video'
import type { ImageProviderAdapter, VideoProviderAdapter } from './types'

// 图片 Adapter 注册表
export const imageAdapters: Record<string, ImageProviderAdapter> = {
  openai: new OpenAIImageAdapter(),
  gemini: new GeminiImageAdapter(),
  volcengine: new VolcEngineImageAdapter(),
  comfyui: new ComfyUIImageAdapter(),
  custom: new OpenAIImageAdapter(), // Universal OpenAI-compatible image adapter
}

// 视频 Adapter 注册表
export const videoAdapters: Record<string, VideoProviderAdapter> = {
  volcengine: new VolcEngineVideoAdapter(),
  minimax: new MiniMaxVideoAdapter(),
  aliyun: new AliyunWanVideoAdapter(),
  vastai: new VastAIVideoAdapter(),
  runpod: new RunPodVideoAdapter(),
  comfyui: new VastAIVideoAdapter(),
}

/**
 * 获取图片 Adapter
 * @param provider 厂商名称
 * @returns 对应的 Adapter
 */
export function getImageAdapter(provider: string): ImageProviderAdapter {
  const p = provider.toLowerCase()
  const adapter = imageAdapters[p] || (p.startsWith('custom') ? imageAdapters.custom : undefined)
  if (!adapter) throw new Error(`Unsupported image provider: ${provider}`)
  return adapter
}

/**
 * 获取视频 Adapter
 * @param provider 厂商名称
 * @returns 对应的 Adapter
 */
export function getVideoAdapter(provider: string): VideoProviderAdapter {
  const p = provider.toLowerCase()
  const adapter = videoAdapters[p] || (p.startsWith('custom') ? (videoAdapters.comfyui || videoAdapters.vastai || videoAdapters.minimax) : undefined)
  if (!adapter) throw new Error(`Unsupported video provider: ${provider}`)
  return adapter
}
