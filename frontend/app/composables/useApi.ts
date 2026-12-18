const BASE = '/api/v1'

export class ApiError extends Error {
  status?: number
  code?: number | string
  details?: unknown

  constructor(message: string, status?: number, code?: number | string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

async function req<T = any>(method: string, path: string, body?: any): Promise<T> {
  const opts: RequestInit = { method, headers: { 'Content-Type': 'application/json' } }
  if (body instanceof FormData) {
    opts.headers = undefined
    opts.body = body
  } else if (body) opts.body = JSON.stringify(body)

  if ((path === '/agent-mcp/settings' && method === 'PUT') || (path === '/agent-mcp/restart' && method === 'POST')) {
    opts.headers = { ...opts.headers, 'X-Huobao-MCP-Settings': '1' }
  }

  const start = performance.now()
  console.log(`%c[API] %c${method} %c${path}`, 'color:#888', 'color:#4fc3f7;font-weight:bold', 'color:#ccc', /^\/settings\/(elevenlabs|gemini-tts)$/.test(path) ? '[redacted]' : body || '')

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
      throw new ApiError(json.message || `${resp.status}`, resp.status, json.code, json.data)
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

export interface AgentModeSettings {
  enabled: boolean
  lastSeenAt: string | null
  launcher: { command: string; args: string[]; env?: Record<string, string> }
}

export const agentModeAPI = {
  status: () => api.get<{ enabled: boolean }>('/agent-mcp/status'),
  settings: () => api.get<AgentModeSettings>('/agent-mcp/settings'),
  setEnabled: (enabled: boolean) => api.put<AgentModeSettings>('/agent-mcp/settings', { enabled }),
  restart: () => api.post<{ restarting: boolean }>('/agent-mcp/restart'),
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
  prepareAudio: (id: number) => api.post<{ created: number }>(`/episodes/${id}/prepare-audio`, {}),
  audioMaster: (id: number) => api.get<EpisodeAudioState>(`/episodes/${id}/audio-master`),
  lockAudioMaster: (id: number, data: { version: string; audioUrl: string; audioName: string; shots: EpisodeAudioShot[] }) =>
    api.put<EpisodeAudioState>(`/episodes/${id}/audio-master`, data),
  deleteAudioMaster: (id: number, version: string) =>
    api.del<EpisodeAudioState & { cleanupFailed: boolean }>(`/episodes/${id}/audio-master?version=${encodeURIComponent(version)}`),
  releaseAudioMaster: (id: number, version: string) => api.post<EpisodeAudioState>(`/episodes/${id}/audio-master/release`, { version }),
  prepareDialogueTurn: (id: number, version: string, turn: number, replace: boolean) =>
    api.post<DialogueClip>(`/episodes/${id}/audio-master/dialogue-turn`, { version, turn, replace }),
  generateAudioMaster: (id: number, opts?: { provider?: 'elevenlabs' | 'gemini'; include_sfx?: boolean; include_bgm?: boolean; auto_extract?: boolean
    timeline?: { version: string; clips: DialogueClip[] } }) =>
    api.post<EpisodeAudioState>(`/episodes/${id}/audio-master/generate`, opts || {}),
  verifyAudioMaster: (id: number, version: string) =>
    api.post<EpisodeAudioState>(`/episodes/${id}/audio-master/verify`, { version }),
  previewMultishot: (id: number, selection: MultishotSelection) => api.post<MultishotPreview>(`/episodes/${id}/multishot/preview`, selection),
  suggestDialogueMultishot: (id: number, shotId: number) => api.get<{ suggestion: MultishotSuggestion | null }>(`/episodes/${id}/multishot/suggest/${shotId}`),
  multishotHistory: (id: number) => api.get<MultishotHistory[]>(`/episodes/${id}/multishot`),
  reviewMultishotCuts: (id: number, taskId: number) => api.get<MultishotCutReview>(`/episodes/${id}/multishot/${taskId}/cuts`),
  renderMultishot: (id: number, options: MultishotRequest) => api.post<{ id: number }>(`/episodes/${id}/multishot/render`, options),
  approveMultishot: (id: number, taskId: number) => api.post<{ id: number }>(`/episodes/${id}/multishot/${taskId}/approve`),
  pipelineStatus: (id: number) => api.get(`/episodes/${id}/pipeline-status`),
  reviews: (id: number) => api.get<{
    entries: EpisodeReviewEntry[]; total_note_count: number; through_note_id: number | null; analysis_note_limit: number
  }>(`/episodes/${id}/reviews`),
  analyzeReviews: (id: number, opts: ReviewModelSelection) =>
    api.post<EpisodeReviewEntry>(`/episodes/${id}/reviews/analysis`, opts),
  shotReviewBatch: (id: number) => api.get<{ batch: ShotReviewBatch | null }>(`/episodes/${id}/reviews/shot-analysis`),
  analyzeAllShots: (id: number, opts: ReviewModelSelection) =>
    api.post<{ batch: ShotReviewBatch }>(`/episodes/${id}/reviews/shot-analysis`, opts),
  extract: (id: number, target: string, model?: string, configId?: number, language?: string) => api.post(`/episodes/${id}/extract`, { target, model: model || undefined, config_id: configId || undefined, language: language || i18n.global.locale.value || undefined }),
  extractStatus: (id: number) => api.get(`/episodes/${id}/extract-status`),
  importAssets: (id: number, data: { characters?: any[]; scenes?: any[]; props?: any[] }) =>
    api.post<{ characters: { created: number; merged: number }; scenes: { created: number; reused: number }; props: { created: number; merged: number } }>(`/episodes/${id}/import-assets`, data),
  importStoryboards: (id: number, data: { storyboards?: any[]; replace_existing?: boolean }) =>
    api.post<{ created: number; totalDuration: number; characterLinksCreated: number }>(`/episodes/${id}/import-storyboards`, data),
  generateVideoPrompts: (id: number, model?: string, configId?: number, storyboardIds?: number[]) => api.post(`/episodes/${id}/generate-video-prompts`, { model: model || undefined, config_id: configId || undefined, storyboard_ids: storyboardIds?.length ? storyboardIds : undefined }),
  videoPromptsStatus: (id: number) => api.get(`/episodes/${id}/video-prompts-status`),
}

type EpisodeAudioRange = { startMs: number; endMs: number }
export type DialogueClip = EpisodeAudioRange & { durationMs: number; audioUrl: string; stamp: number }
export type EpisodeAudioTurn = EpisodeAudioRange & { words?: Array<EpisodeAudioRange & { text: string }> }
export type EpisodeAudioShot = EpisodeAudioRange & { shotId: number; turns: EpisodeAudioTurn[] }
export interface EpisodeAudioState {
  version: string
  stale: boolean
  revision: null | { id: string; audioUrl: string; audioName: string; durationMs: number; timeline: Array<EpisodeAudioShot & { dialogue: string }> }
  shots: Array<{ id: number; number: number; title: string | null; durationMs: number; lines: string[] }>
}

export type MultishotSelection = { shotIds: number[]; opening: 'keyframe' | 'continue' }
export interface MultishotPreview {
  version: string
  startMs: number
  endMs: number
  frameCount: number
  refs: { url: string; label: string }[]
  shots: { shotId: number; number: number; startMs: number; endMs: number; turns: { speaker: string; startMs: number; endMs: number }[] }[]
  prompt: string
}
export type MultishotSuggestion = { selection: MultishotSelection; plan: MultishotPreview }
export type MultishotRequest = MultishotSelection & {
  version: string; requestId: string; configId?: number; vastInstanceId?: number; vastOfferId?: number; aspectRatio?: string; forceNew?: boolean
}
export interface MultishotCutReview {
  cuts: { shotNumber: number; expectedMs: number; actualMs: number | null }[]
  extraCutsMs: number[]
}

export interface MultishotHistory {
  id: number
  status: string
  stage: string | null
  video: string | null
  review?: 'ready' | 'stale' | 'applied'
  numbers: number[]
  error: string | null
}

export type ShotReviewCategory = 'visual' | 'audio' | 'continuity' | 'workflow' | 'other'
type ReviewModelSelection = { language: string; model?: string; config_id?: number }

export interface ShotReviewBatch {
  status: 'running' | 'done'
  total: number
  saved: number
  failed_shot_numbers: number[]
}

export interface EpisodeReviewEntry {
  id: number
  content: string
  through_note_id: number
  total_note_count: number
  source_note_count: number
  source_shot_count: number
  created_at: string
}

export interface ShotReviewEntry {
  id: number
  kind: 'note' | 'analysis'
  category: ShotReviewCategory | null
  content: string
  created_at: string
  source_note_count: number | null
  through_note_id: number | null
}

export interface ShotPostprocessJob {
  id: number
  status: string
  stage: string | null
  video: string | null
  error: string | null
  applied: boolean
}

export interface LipSyncMeasurement {
  fps: number
  frames: number
  faceCoverage: number
  speakingOpening: number | null
  silentOpening: number | null
  correlation: number | null
  bestLagFrames: number | null
}

export const storyboardAPI = {
  saveKeyframeReview: (id: number, revision: string, approved: boolean) =>
    api.put<KeyframeReview>(`/storyboards/${id}/keyframe-review`, { revision, approved }),
  measureLipSync: (id: number, audio: File, offset: number) => {
    const form = new FormData()
    form.set('audio', audio)
    form.set('offset', String(offset))
    return api.post<LipSyncMeasurement>(`/storyboards/${id}/lipsync-review`, form)
  },
  postprocessHistory: (id: number) => api.get<ShotPostprocessJob[]>(`/storyboards/${id}/postprocess`),
  startPostprocess: (id: number, options: { faceIds: number[]; upscale: boolean; configId?: number; vastInstanceId?: number }) =>
    api.post<{ taskId: number }>(`/storyboards/${id}/postprocess`, options),
  applyPostprocess: (id: number, taskId: number) => api.post(`/storyboards/${id}/postprocess/${taskId}/apply`, {}),
  dialogueTiming: (id: number) => api.get<ShotDialogueTiming>(`/storyboards/${id}/dialogue-timing`),
  saveDialogueTiming: (id: number, version: string, timings: DialogueTimingRange[]) =>
    api.put<ShotDialogueTiming>(`/storyboards/${id}/dialogue-timing`, { version, timings }),
  reviews: (id: number) => api.get<{ entries: ShotReviewEntry[] }>(`/storyboards/${id}/reviews`),
  addReviewNote: (id: number, category: ShotReviewCategory, content: string) =>
    api.post<ShotReviewEntry>(`/storyboards/${id}/reviews`, { category, content }),
  analyzeReviews: (id: number, opts: ReviewModelSelection) =>
    api.post<ShotReviewEntry>(`/storyboards/${id}/reviews/analysis`, opts),
  audioPlan: (id: number) => api.get(`/storyboards/${id}/audio-plan`),
  generateAudio: (id: number, replace = false) => api.post(`/storyboards/${id}/generate-audio`, { replace }),
  muxAudio: (id: number, opts?: { keep_video_audio?: boolean; dialogue_volume?: number }) =>
    api.post<{ composed_video_url: string; duration: number; has_dialogue: boolean }>(`/storyboards/${id}/mux-audio`, opts || {}),
  lipsync: (id: number, opts?: { config_id?: number }) =>
    api.post<{ task_id: number; status: string }>(`/storyboards/${id}/lipsync`, opts || {}),
  create: (data: any) => api.post('/storyboards', data),
  update: (id: number, data: any) => api.put(`/storyboards/${id}`, data),
  del: (id: number) => api.del(`/storyboards/${id}`),
}

export interface DialogueTimingRange { startSec: number; endSec: number }
export interface KeyframeReview {
  status: 'missing' | 'review' | 'approved' | 'stale'
  revision: string
  openingFrame: string | null
  timeline: Pick<EpisodeAudioShot, 'startMs' | 'endMs' | 'turns'> | null
  timelineStale: boolean
}
export interface ShotDialogueTiming {
  lines: string[]
  timing: { source: 'manual' | 'generated'; timings: DialogueTimingRange[] } | null
  version: string
}

interface BlenderActor {
  character_id: number
  x_m: number
  y_m: number
  yaw_deg: number
  pose: 'standing' | 'sitting'
}

interface BlenderLayout {
  actors: BlenderActor[]
  cast: { id: number; name: string }[]
  previous: { shot_number: number; from_previous_episode: boolean; actors: BlenderActor[] } | null
  camera_angle?: string
  camera_azimuth_deg?: number
  lens_mm?: number
  pose?: string
  distance_m?: number
}

export const blenderAPI = {
  layout: (storyboardId: number) => api.get<BlenderLayout>(`/blender/storyboards/${storyboardId}/blocking`),
  blocking: (storyboardId: number, opts?: { actors?: BlenderActor[]; pose?: string; distance_m?: number; yaw_deg?: number; lens_mm?: number; camera_angle?: string; camera_azimuth_deg?: number; include_depth?: boolean; set_as_first_frame?: boolean }) =>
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
  merge: (epId: number, storyboardIds?: number[], audioOptions?: { use_mixed_audio?: boolean; include_bgm?: boolean; bgm_volume?: number; auto_ducking?: boolean; keep_video_audio?: boolean; include_subtitles?: boolean; frame_rate?: number; aspect_ratio?: string; fit_mode?: 'cover' | 'contain'; reviewed_render_token?: string }) =>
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
  geminiTts: () => api.get<{ configured: boolean }>('/settings/gemini-tts'),
  setGeminiTtsKey: (api_key: string) => api.put<{ configured: boolean }>('/settings/gemini-tts', { api_key }),
  elevenLabs: () => api.get<ElevenLabsSettings>('/settings/elevenlabs'),
  addElevenLabsKeys: (api_keys: string[]) => api.post<ElevenLabsSettings>('/settings/elevenlabs', { api_keys }),
  removeElevenLabsKey: (id: string) => api.del<ElevenLabsSettings>(`/settings/elevenlabs/keys/${encodeURIComponent(id)}`),
  elevenLabsVoices: () => api.get<{ voices: { voice_id: string; name: string; preview_url: string | null }[] }>('/settings/elevenlabs/voices'),
  contentLanguage: () => api.get<{ language: string }>('/settings/content-language'),
  setContentLanguage: (language: string) => api.put('/settings/content-language', { language }),
  bannedWords: () => api.get<{ words: { word: string; replace: string }[] }>('/settings/banned-words'),
  setBannedWords: (words: { word: string; replace?: string }[]) => api.put('/settings/banned-words', { words }),
  networkCheck: () => api.get<{ ok: boolean; latencyMs: number; quality: string; warnings: string[] }>('/settings/network-check'),
  lanAccess: () => api.get<{
    hostname: string
    lanPort: number
    lanGatewayActive: boolean
    primaryUrl: string
    mdnsUrl: string
    addresses: Array<{ interfaceName: string; ip: string; cidr: string | null; isVirtual: boolean; url: string }>
    firewallCommand: string
  }>('/settings/lan-access'),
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
  beginVastBatch: (configId: number) =>
    api.post<{ batchActive: boolean }>(`/settings/vastai/managed/${configId}/batch/start`, {}),
  endVastBatch: (configId: number, completed = true) =>
    api.post<{ batchActive: boolean }>(`/settings/vastai/managed/${configId}/batch/end`, { completed }),
  prepareVastPod: (configId: number, offerId: number, workflowPreset?: string) =>
    api.post<VastPodStatus>(`/settings/vastai/managed/${configId}`, {
      offer_id: offerId,
      ...(workflowPreset ? { workflow_preset: workflowPreset } : {}),
    }),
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
