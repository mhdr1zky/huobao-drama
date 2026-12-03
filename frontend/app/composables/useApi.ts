const BASE = '/api/v1'

export class ApiError extends Error {
  status?: number
  code?: number | string

  constructor(message: string, status?: number, code?: number | string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

async function req<T = any>(method: string, path: string, body?: any): Promise<T> {
  const opts: RequestInit = { method, headers: { 'Content-Type': 'application/json' } }
  if (body) opts.body = JSON.stringify(body)

  const start = performance.now()
  console.log(`%c[API] %c${method} %c${path}`, 'color:#888', 'color:#4fc3f7;font-weight:bold', 'color:#ccc', path === '/settings/elevenlabs' ? '[redacted]' : body || '')

  try {
    const resp = await fetch(`${BASE}${path}`, opts)
    let json
    try {
      json = await resp.json()
    } catch (error) {
      if (!resp.ok) throw new ApiError(`${resp.status}`, resp.status)
      throw error
    }
    const ms = Math.round(performance.now() - start)

    if (!resp.ok || (json.code && json.code >= 400)) {
      console.log(`%c[API] %c${method} ${path} %c${resp.status} %c${ms}ms`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold', 'color:#888', json.message || '')
      throw new ApiError(json.message || `${resp.status}`, resp.status, json.code)
    }

    console.log(`%c[API] %c${method} ${path} %c${resp.status} %c${ms}ms`, 'color:#888', 'color:#66bb6a', 'color:#66bb6a;font-weight:bold', 'color:#888')
    return json.data ?? json
  } catch (err: any) {
    if (!err.message?.match(/^\d{3}$/)) {
      const ms = Math.round(performance.now() - start)
      console.log(`%c[API] %c${method} ${path} %cERROR %c${ms}ms`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold', 'color:#888', err.message)
    }
    throw err
  }
}

export const api = {
  get: <T = any>(p: string) => req<T>('GET', p),
  post: <T = any>(p: string, b?: any) => req<T>('POST', p, b),
  put: <T = any>(p: string, b?: any) => req<T>('PUT', p, b),
  del: <T = any>(p: string) => req<T>('DELETE', p),
}

export const dramaAPI = {
  list: () => api.get<{ items: any[] }>('/dramas'),
  get: (id: number) => api.get(`/dramas/${id}`),
  create: (data: any) => api.post('/dramas', data),
  update: (id: number, data: any) => api.put(`/dramas/${id}`, data),
  del: (id: number) => api.del(`/dramas/${id}`),
}

export const episodeAPI = {
  create: (data: any) => api.post('/episodes', data),
  update: (id: number, data: any) => api.put(`/episodes/${id}`, data),
  del: (id: number) => api.del(`/episodes/${id}`),
  characters: (id: number) => api.get(`/episodes/${id}/characters`),
  scenes: (id: number) => api.get(`/episodes/${id}/scenes`),
  props: (id: number) => api.get(`/episodes/${id}/props`),
  storyboards: (id: number) => api.get(`/episodes/${id}/storyboards`),
  pipelineStatus: (id: number) => api.get(`/episodes/${id}/pipeline-status`),
  extract: (id: number, target: string, model?: string, configId?: number, language?: string) => api.post(`/episodes/${id}/extract`, { target, model: model || undefined, config_id: configId || undefined, language: language || i18n.global.locale.value || undefined }),
  extractStatus: (id: number) => api.get(`/episodes/${id}/extract-status`),
  importAssets: (id: number, data: { characters?: any[]; scenes?: any[]; props?: any[] }) =>
    api.post<{ characters: { created: number; merged: number }; scenes: { created: number; reused: number }; props: { created: number; merged: number } }>(`/episodes/${id}/import-assets`, data),
  importStoryboards: (id: number, data: { storyboards?: any[]; replace_existing?: boolean }) =>
    api.post<{ created: number; totalDuration: number; characterLinksCreated: number }>(`/episodes/${id}/import-storyboards`, data),
  generateVideoPrompts: (id: number, model?: string, configId?: number, storyboardIds?: number[]) => api.post(`/episodes/${id}/generate-video-prompts`, { model: model || undefined, config_id: configId || undefined, storyboard_ids: storyboardIds?.length ? storyboardIds : undefined }),
  videoPromptsStatus: (id: number) => api.get(`/episodes/${id}/video-prompts-status`),
}

export const storyboardAPI = {
  audioPlan: (id: number) => api.get(`/storyboards/${id}/audio-plan`),
  generateAudio: (id: number, replace = false) => api.post(`/storyboards/${id}/generate-audio`, { replace }),
  generateSfx: (id: number) => api.post<{ generated: boolean }>(`/storyboards/${id}/generate-sfx`, {}),
  muxAudio: (id: number, opts?: { keep_video_audio?: boolean; dialogue_volume?: number; sfx_volume?: number; auto_ducking?: boolean }) =>
    api.post<{ composed_video_url: string; duration: number; has_dialogue: boolean; has_sfx: boolean }>(`/storyboards/${id}/mux-audio`, opts || {}),
  lipsync: (id: number, opts?: { config_id?: number }) =>
    api.post<{ task_id: number; status: string }>(`/storyboards/${id}/lipsync`, opts || {}),
  create: (data: any) => api.post('/storyboards', data),
  update: (id: number, data: any) => api.put(`/storyboards/${id}`, data),
  del: (id: number) => api.del(`/storyboards/${id}`),
}

export const blenderAPI = {
  blocking: (storyboardId: number, opts?: { pose?: string; distance_m?: number; yaw_deg?: number; lens_mm?: number; camera_angle?: string; include_depth?: boolean; set_as_first_frame?: boolean }) =>
    api.post<{ blender_blocking_url: string; blender_params: any; first_frame_image?: string }>(`/blender/storyboards/${storyboardId}/blocking`, opts || {}),
  sequence: (storyboardId: number, opts?: { pose?: string; distance_m?: number; lens_mm?: number; duration_sec?: number; cam_dolly_y?: number }) =>
    api.post<{ sequence_dir: string; frame_count: number; resumed_from_frame: number; first_frame: string | null; last_frame: string | null }>(`/blender/storyboards/${storyboardId}/sequence`, opts || {}),
}

export const characterAPI = {
  setElevenLabsVoice: (id: number, voice_id: string, voice_direction?: string) => api.put(`/characters/${id}/elevenlabs-voice`, { voice_id, voice_direction }),
  uploadVoice: (id: number, file: File) => uploadReq<CharacterVoice>(`/characters/${id}/voice`, file),
  removeVoice: (id: number) => api.del<CharacterVoice>(`/characters/${id}/voice`),
  create: (data: any) => api.post('/characters', data),
  update: (id: number, data: any) => api.put(`/characters/${id}`, data),
  del: (id: number) => api.del(`/characters/${id}`),
  generatePrompt: (id: number, episodeId: number, force = false, textModel?: string, textConfigId?: number) => api.post(`/characters/${id}/generate-prompt`, { episode_id: episodeId, force, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  generateImage: (id: number, episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post(`/characters/${id}/generate-image`, { episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  batchImages: (ids: number[], episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post('/characters/batch-generate-images', { character_ids: ids, episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
}

export interface CharacterVoice {
  voice_audio_url: string | null
  voice_audio_name: string | null
}

export const sceneAPI = {
  create: (data: any) => api.post('/scenes', data),
  update: (id: number, data: any) => api.put(`/scenes/${id}`, data),
  del: (id: number) => api.del(`/scenes/${id}`),
  generatePrompt: (id: number, episodeId: number, force = false, textModel?: string, textConfigId?: number) => api.post(`/scenes/${id}/generate-prompt`, { episode_id: episodeId, force, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  generateImage: (id: number, episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post(`/scenes/${id}/generate-image`, { episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
}

export const propAPI = {
  create: (data: any) => api.post('/props', data),
  update: (id: number, data: any) => api.put(`/props/${id}`, data),
  del: (id: number) => api.del(`/props/${id}`),
  generatePrompt: (id: number, episodeId: number, force = false, textModel?: string, textConfigId?: number) => api.post(`/props/${id}/generate-prompt`, { episode_id: episodeId, force, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
  generateImage: (id: number, episodeId: number, model?: string, configId?: number, textModel?: string, textConfigId?: number) => api.post(`/props/${id}/generate-image`, { episode_id: episodeId, model: model || undefined, config_id: configId || undefined, text_model: textModel || undefined, text_config_id: textConfigId || undefined }),
}

// 统一生成任务（图片/视频）：POST 带 type 字段，列表按 type 过滤
export const taskAPI = {
  generate: (d: any) => api.post('/tasks', d),
  recover: (id: number) => api.post(`/tasks/${id}/recover`),
  cancel: (id: number) => api.post(`/tasks/${id}/cancel`),
  diagnostics: (id: number) => api.get(`/tasks/${id}/diagnostics`),
  get: (id: number) => api.get(`/tasks/${id}`),
  del: (id: number, options?: { failedOnly?: boolean }) =>
    api.del(`/tasks/${id}${options?.failedOnly ? '?failed_only=true' : ''}`),
  clearVideoHistory: (id: number) => api.del(`/tasks/${id}?video_history_only=true`),
  list: (params?: { type?: 'image' | 'video'; drama_id?: number; storyboard_id?: number }) => {
    const query = new URLSearchParams()
    if (params?.type) query.set('type', params.type)
    if (params?.drama_id) query.set('drama_id', String(params.drama_id))
    if (params?.storyboard_id) query.set('storyboard_id', String(params.storyboard_id))
    return api.get(`/tasks${query.size ? `?${query.toString()}` : ''}`)
  },
  // 按集聚合生成任务（sys_task + video_merges）
  listByEpisode: (episodeId: number) => api.get<{ tasks: any[]; merges: any[] }>(`/episodes/${episodeId}/generation-tasks`),
}

async function uploadReq<T = any>(path: string, file: File, assetName?: string): Promise<T> {
  const fd = new FormData()
  fd.append('file', file)
  if (assetName) fd.append('asset_name', assetName)
  console.log(`%c[API] %cPOST %c${path} %c${file.name}`, 'color:#888', 'color:#4fc3f7;font-weight:bold', 'color:#ccc', 'color:#888')
  const resp = await fetch(`${BASE}${path}`, { method: 'POST', body: fd })
  const json = await resp.json()
  if (!resp.ok || (json.code && json.code >= 400)) {
    console.log(`%c[API] %cPOST ${path} %c${resp.status}`, 'color:#888', 'color:#ef5350', 'color:#ef5350;font-weight:bold')
    throw new ApiError(json.message || `${resp.status}`, resp.status, json.code)
  }
  return json.data ?? json
}

export const uploadAPI = {
  image: (f: File, assetName?: string) => uploadReq<{ url: string; path: string }>('/upload/image', f, assetName),
  video: (f: File) => uploadReq<{ url: string; path: string }>('/upload/video', f),
  audio: (f: File) => uploadReq<{ url: string; path: string }>('/upload/audio', f),
}
export const mergeAPI = {
  merge: (epId: number, storyboardIds?: number[], audioOptions?: { use_mixed_audio?: boolean; include_bgm?: boolean; bgm_volume?: number; auto_ducking?: boolean; keep_video_audio?: boolean; prefer_episode_voice?: boolean }) =>
    api.post(`/merge/episodes/${epId}/merge`, {
      ...(storyboardIds?.length ? { storyboard_ids: storyboardIds } : {}),
      ...(audioOptions || {}),
    }),
  status: (epId: number) => api.get(`/merge/episodes/${epId}/merge`),
  list: (epId: number) => api.get<any[]>(`/merge/episodes/${epId}/merges`),
}
export const aiConfigAPI = {
  list: (t?: string) => api.get(`/ai-configs${t ? `?service_type=${t}` : ''}`),
  create: (d: any) => api.post('/ai-configs', d),
  update: (id: number, d: any) => api.put(`/ai-configs/${id}`, d),
  del: (id: number) => api.del(`/ai-configs/${id}`),
  test: (d: any) => api.post('/ai-configs/test', d),
}

// lang 缺省/为 zh 时读写基础版（不带 query，保持原请求形态）
const langQ = (lang?: string) => (lang && lang !== 'zh' ? `?lang=${lang}` : '')

export const promptAPI = {
  list: () => api.get('/prompts'),
  get: (type: string, lang?: string) => api.get(`/prompts/${type}${langQ(lang)}`),
  update: (type: string, d: any, lang?: string) => api.put(`/prompts/${type}${langQ(lang)}`, d),
  reset: (type: string, lang?: string) => api.post(`/prompts/${type}/reset${langQ(lang)}`),
}

export const skillsAPI = {
  list: (lang?: string) => api.get(`/skills${langQ(lang)}`),
  get: (id: string, lang?: string) => api.get(`/skills/${id}${langQ(lang)}`),
  create: (data: { id: string; name: string; description?: string }) => api.post('/skills', data),
  update: (id: string, content: string, lang?: string) => api.put(`/skills/${id}${langQ(lang)}`, { content }),
  del: (id: string) => api.del(`/skills/${id}`),
}

export const stylePresetAPI = {
  list: (all = false) => api.get(`/style-presets${all ? '?all=1' : ''}`),
  create: (d: any) => api.post('/style-presets', d),
  update: (id: number, d: any) => api.put(`/style-presets/${id}`, d),
  del: (id: number) => api.del(`/style-presets/${id}`),
}

export const storageAPI = {
  info: () => api.get('/storage'),
}

interface ElevenLabsSettings {
  configured: boolean
  model: string
  keys: { id: string; last_four: string }[]
}

export type VastCompletionAction = 'default' | 'stop' | 'destroy'

export interface VastPodStatus {
  phase: 'idle' | 'renting' | 'starting' | 'warming' | 'ready' | 'failed' | 'stopping' | 'stopped' | 'destroying'
  instanceId?: number
  gpuName?: string
  hourlyRate?: number
  runningHourlyRate?: number
  stoppedHourlyRate?: number
  providerStatus?: string
  endpointUrl?: string
  keepAlive: boolean
  busy: boolean
  preparing?: boolean
  completionAction?: VastCompletionAction
  error?: string
}

export interface VastGpuOffer {
  id: number
  gpu_name: string
  dph_total: number
  inet_down_cost: number | null
  inet_up_cost: number | null
  estimated_cost: number | null
}

export interface VastGpuChoice {
  gpu: string
  offers: VastGpuOffer[]
}

export const settingsAPI = {
  elevenLabs: () => api.get<ElevenLabsSettings>('/settings/elevenlabs'),
  addElevenLabsKeys: (api_keys: string[]) => api.post<ElevenLabsSettings>('/settings/elevenlabs', { api_keys }),
  removeElevenLabsKey: (id: string) => api.del<ElevenLabsSettings>(`/settings/elevenlabs/keys/${encodeURIComponent(id)}`),
  elevenLabsVoices: () => api.get<{ voices: { voice_id: string; name: string; preview_url: string | null }[] }>('/settings/elevenlabs/voices'),
  contentLanguage: () => api.get<{ language: string }>('/settings/content-language'),
  setContentLanguage: (language: string) => api.put('/settings/content-language', { language }),
  bannedWords: () => api.get<{ words: { word: string; replace: string }[] }>('/settings/banned-words'),
  setBannedWords: (words: { word: string; replace?: string }[]) => api.put('/settings/banned-words', { words }),
  networkCheck: () => api.get<{ ok: boolean; latencyMs: number; quality: string; warnings: string[] }>('/settings/network-check'),
  blender: () => api.get<{ available: boolean; version: string | null; bin_path: string | null }>('/settings/blender'),
  setBlenderBin: (bin_path: string) => api.put<{ available: boolean; version: string | null; bin_path: string | null }>('/settings/blender', { bin_path }),
  // ── Vast.ai Dashboard API ──────────────────────────────────────────────────
  // POST /vastai/check — Verifikasi API key & saldo akun
  checkVastAi: (apiKey: string) => api.post<{ ok: boolean; email?: string; credit?: number; error?: string }>('/settings/vastai/check', { api_key: apiKey }),
  // POST /vastai/offers — Cari penawaran GPU terbaik sesuai budget
  searchVastOffers: (apiKey: string, maxBudget?: number) => api.post<{ offers: VastGpuOffer[] }>('/settings/vastai/offers', { api_key: apiKey, max_budget: maxBudget }),
  vastPreflight: (configId: number) =>
    api.get<{ pod: VastPodStatus; offer?: VastGpuOffer | null; gpuChoices?: VastGpuChoice[]; credit?: number }>(`/settings/vastai/managed/${configId}/preflight`),
  vastPodStatus: (configId: number) =>
    api.get<VastPodStatus>(`/settings/vastai/managed/${configId}`),
  vastBalance: (configId: number) =>
    api.get<{ credit: number }>(`/settings/vastai/managed/${configId}/balance`),
  setVastCompletionAction: (configId: number, action: VastCompletionAction) =>
    api.put<{ completionAction: VastCompletionAction }>(`/settings/vastai/managed/${configId}/completion-action`, { action }),
  prepareVastPod: (configId: number, offerId: number) =>
    api.post<VastPodStatus>(`/settings/vastai/managed/${configId}`, { offer_id: offerId }),
  startManagedVastPod: (configId: number, instanceId: number) =>
    api.post<VastPodStatus>(`/settings/vastai/managed/${configId}/${instanceId}/start`, {}),
  stopManagedVastPod: (configId: number, instanceId: number) =>
    api.post<VastPodStatus>(`/settings/vastai/managed/${configId}/${instanceId}/stop`, {}),
  destroyManagedVastPod: (configId: number, instanceId: number) =>
    api.del<{ destroyed: boolean }>(`/settings/vastai/managed/${configId}/${instanceId}`),
  // GET /vastai/instances — List instance yang sudah dirent
  listVastInstances: (apiKey: string) => api.get<{ instances: any[] }>(`/settings/vastai/instances?api_key=${encodeURIComponent(apiKey)}`),
  // POST /vastai/rent — Rent GPU dari offer_id tertentu
  rentVastInstance: (apiKey: string, offerId: number, opts?: { image?: string; disk_gb?: number }) =>
    api.post<{ instanceId: number; instanceApiKey?: string }>('/settings/vastai/rent', { api_key: apiKey, offer_id: offerId, ...opts }),
  // DELETE /vastai/instances/:id — Hancurkan instance
  destroyVastInstance: (apiKey: string, instanceId: number) =>
    api.del<{ destroyed: boolean; instanceId: number }>(`/settings/vastai/instances/${instanceId}?api_key=${encodeURIComponent(apiKey)}`),
  // ── RunPod Dashboard API ──────────────────────────────────────────────────
  checkRunPod: (apiKey: string) => api.post<{ ok: boolean; id?: string; email?: string; clientBalance?: number; error?: string }>('/settings/runpod/check', { api_key: apiKey }),
  getRunPodPods: (apiKey: string) => api.get<{ pods: any[] }>(`/settings/runpod/pods?api_key=${encodeURIComponent(apiKey)}`),
  getRunPodGpus: (apiKey: string) => api.get<{ gpus: any[] }>(`/settings/runpod/gpus?api_key=${encodeURIComponent(apiKey)}`),
  stopRunPodPod: (apiKey: string, podId: string) => api.post<{ success: boolean; podId: string }>(`/settings/runpod/pods/${podId}/stop`, { api_key: apiKey }),
  terminateRunPodPod: (apiKey: string, podId: string) => api.del<{ destroyed: boolean; podId: string }>(`/settings/runpod/pods/${podId}?api_key=${encodeURIComponent(apiKey)}`),
}

// 服务器/Docker 部署的版本检查与更新（桌面版走 useDesktopBridge，不用此 API）
export const serverUpdateAPI = {
  state: () => api.get('/server-update/state'),
  check: () => api.post('/server-update/check'),
  apply: () => api.post('/server-update/apply'),
}
