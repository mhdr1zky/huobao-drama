import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'

const LEGACY_KEY = 'elevenlabs_api_key'
const KEYS_SETTING = 'elevenlabs_api_keys'
export const MAX_ELEVENLABS_KEYS = 20

interface SavedKey {
  id: string
  value: string
}

function readKeys(store: Pick<typeof db, 'select'>): SavedKey[] {
  const read = (key: string) => store.select({ value: schema.appSettings.value }).from(schema.appSettings)
    .where(eq(schema.appSettings.key, key)).get()?.value
  const saved = read(KEYS_SETTING)
  if (saved !== undefined) {
    try { return JSON.parse(saved) as SavedKey[] }
    catch { throw new Error('Daftar API key ElevenLabs tidak dapat dibaca.') }
  }
  const legacy = read(LEGACY_KEY)?.trim()
  return legacy ? [{ id: 'legacy', value: legacy }] : []
}

function updateKeys(update: (keys: SavedKey[]) => SavedKey[]) {
  db.transaction(tx => {
    const keys = update(readKeys(tx))
    const value = JSON.stringify(keys)
    const updatedAt = new Date().toISOString()
    tx.insert(schema.appSettings).values({ key: KEYS_SETTING, value, updatedAt })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedAt } }).run()
    tx.delete(schema.appSettings).where(eq(schema.appSettings.key, LEGACY_KEY)).run()
  }, { behavior: 'immediate' })
}

export function getElevenLabsSettings() {
  const keys = readKeys(db).map(({ id, value }) => ({ id, last_four: value.length > 4 ? value.slice(-4) : '' }))
  return { configured: keys.length > 0, model: 'eleven_v3', keys }
}

export function addElevenLabsApiKeys(values: string[]): boolean {
  let fits = true
  updateKeys(keys => {
    const existing = new Set(keys.map(key => key.value))
    const added = [...new Set(values)].filter(value => !existing.has(value))
    fits = keys.length + added.length <= MAX_ELEVENLABS_KEYS
    return fits ? [...keys, ...added.map(value => ({ id: randomUUID(), value }))] : keys
  })
  return fits
}

export function setElevenLabsPrimaryKey(value: string) {
  updateKeys(([primary, ...backups]) => {
    if (!value) return backups
    const key = [primary, ...backups].find(key => key?.value === value) || { id: randomUUID(), value }
    return [key, ...backups.filter(backup => backup.id !== key.id)]
  })
}

export function removeElevenLabsApiKey(id: string) {
  updateKeys(keys => keys.filter(key => key.id !== id))
}

class ElevenLabsCreditError extends Error {}
class ElevenLabsVoiceError extends Error {}

async function providerError(response: Response): Promise<Error> {
  const body = await response.json().catch(() => null) as {
    detail?: { code?: unknown; status?: unknown; message?: unknown }
  } | null
  const detail = body?.detail
  const codes = [detail?.code, detail?.status]
  const error = (reason: string) => new Error(`ElevenLabs (${response.status}). ${reason}`)
  if (response.status >= 400 && response.status < 500) {
    if (codes.includes('voice_access_denied')) {
      return new ElevenLabsVoiceError(`ElevenLabs (${response.status}). API key ini tidak punya izin mengakses Voice ID tersimpan.`)
    }
    if (codes.includes('invalid_voice_id')) {
      return new ElevenLabsVoiceError(`ElevenLabs (${response.status}). Format Voice ID tersimpan tidak valid.`)
    }
    if (codes.includes('voice_not_found')) {
      return new ElevenLabsVoiceError(`ElevenLabs (${response.status}). Suara karakter tidak tersedia untuk API key ini. ElevenLabs tidak menemukan Voice ID tersimpan.`)
    }
  }
  // Older responses can report only the generic status and the Voice Library restriction in the message.
  if (codes.includes('free_users_not_allowed') ||
      (response.status === 402 && typeof detail?.message === 'string' && /^Free users cannot use library voices via the API\b/i.test(detail.message))) {
    return error('Paket ElevenLabs membatasi akses API untuk suara ini. Masukkan Voice ID yang dapat dipakai lewat API pada pengaturan suara karakter, atau unggah audio yang dibuat di situs ElevenLabs.')
  }
  if (codes.includes('paid_plan_required')) return error('Operasi ini memerlukan paket ElevenLabs berbayar.')
  if (codes.includes('model_access_denied')) return error('Akses ke model yang diminta ditolak.')
  if (codes.includes('subscription_required') || codes.includes('feature_not_available')) {
    return error('Paket ElevenLabs untuk API key ini membatasi akses ke fitur atau model yang diminta. Periksa paket di workspace ElevenLabs.')
  }
  if (response.status >= 400 && response.status < 500 &&
      (codes.includes('quota_exceeded') || codes.includes('insufficient_credits'))) {
    return new ElevenLabsCreditError(`ElevenLabs (${response.status}). Kredit untuk permintaan ini tidak mencukupi. Periksa sisa kredit workspace dan batas kredit API key di Developers → API Keys.`)
  }
  if (response.status === 402) {
    return error('Pembayaran diperlukan. ElevenLabs tidak merinci apakah penyebabnya pembatasan paket atau kredit.')
  }
  if (response.status === 429) {
    if (codes.includes('system_busy')) return error('Layanan ElevenLabs sedang sibuk.')
    if (codes.includes('concurrent_limit_exceeded') || codes.includes('too_many_concurrent_requests')) {
      return error('Terlalu banyak permintaan sedang berjalan bersamaan.')
    }
    if (codes.includes('rate_limit_exceeded')) return error('Batas permintaan tercapai. Tunggu sebentar sebelum mencoba lagi.')
    return error('ElevenLabs membatasi permintaan sementara dan tidak merinci penyebabnya.')
  }
  if (codes.includes('invalid_api_key')) return error('API key dinyatakan tidak valid oleh ElevenLabs.')
  if (codes.includes('missing_permissions') || codes.includes('insufficient_permissions')) {
    return error('API key tidak memiliki izin yang diperlukan untuk operasi ini.')
  }
  if (codes.includes('workspace_access_denied')) return error('Akses ke workspace ElevenLabs ditolak.')
  if (response.status === 401) return error('Autentikasi gagal. Periksa API key ElevenLabs.')
  if (response.status === 403) return error('Akses ke operasi ini ditolak. ElevenLabs tidak merinci izin yang kurang.')
  if (response.status >= 500) return error('Layanan ElevenLabs gagal memproses permintaan.')
  return error('Permintaan ditolak. Penyebab spesifik belum dapat dikenali dari respons ElevenLabs.')
}

async function request(endpoint: string, apiKey: string, payload?: object, timeoutMs = 120_000) {
  const multipart = payload instanceof FormData
  let response: Response
  try {
    response = await fetch(`https://api.elevenlabs.io${endpoint}`, {
      method: payload ? 'POST' : 'GET',
      headers: { 'xi-api-key': apiKey, ...(payload && !multipart ? { 'Content-Type': 'application/json' } : {}) },
      body: multipart ? payload : payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error('Waktu tunggu respons ElevenLabs habis.')
    }
    throw new Error('Tidak dapat menghubungi ElevenLabs. Periksa koneksi sebelum mencoba lagi.')
  }
  if (!response.ok) {
    // Do not return provider bodies: they may contain request data or credentials.
    throw await providerError(response)
  }
  return response
}

export async function withElevenLabsKeys<T>(operation: (apiKey: string) => Promise<T>, stage?: string): Promise<T> {
  const keys = readKeys(db)
  if (!keys.length) throw new Error('Simpan API key ElevenLabs pada pengaturan suara terlebih dahulu.')
  const prefix = stage ? `${stage} gagal. ` : ''
  const failures: string[] = []
  let creditRejected = 0
  for (const [index, key] of keys.entries()) {
    try { return await operation(key.value) }
    catch (error) {
      if (!(error instanceof Error)) throw error
      const label = index === 0 ? 'Key utama' : `Key cadangan ${index}`
      if (error instanceof ElevenLabsCreditError && keys.length > 1) {
        creditRejected++
        failures.push(`${label} — kredit tidak mencukupi.`)
        continue
      }
      failures.push(`${label} — ${error.message}`)
      if (creditRejected > 0 && error instanceof ElevenLabsVoiceError) continue

      const remaining = keys.length - failures.length
      const untried = remaining > 0 ? ` ${remaining} key cadangan belum dicoba.` : ''
      throw new Error(`${prefix}${failures.join(' ')}${untried}`)
    }
  }
  if (creditRejected === keys.length) {
    throw new Error(`${prefix}Kredit untuk permintaan ini tidak mencukupi pada semua API key ElevenLabs (${creditRejected}/${keys.length}). Periksa saldo workspace dan batas kredit tiap API key.`)
  }
  throw new Error(`${prefix}Semua ${keys.length} API key ElevenLabs sudah dicoba. ${failures.join(' ')}`)
}

export interface ElevenLabsVoice {
  voice_id: string
  name: string
  preview_url: string | null
  labels: { gender?: string; age?: string; language?: string }
}

export async function listElevenLabsVoices(apiKey: string) {
  const voices: ElevenLabsVoice[] = []
  let next: string | undefined
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ page_size: '100', ...(next ? { next_page_token: next } : {}) })
    const response = await request(`/v2/voices?${query}`, apiKey)
    const data = await response.json() as any
    for (const voice of data.voices || []) {
      if (typeof voice.voice_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(voice.voice_id) || typeof voice.name !== 'string') continue
      const labels: ElevenLabsVoice['labels'] = {}
      for (const key of ['gender', 'age', 'language'] as const) {
        if (typeof voice.labels?.[key] === 'string') labels[key] = voice.labels[key].toLowerCase()
      }
      if (!voices.some(item => item.voice_id === voice.voice_id)) {
        voices.push({ voice_id: voice.voice_id, name: voice.name, preview_url: /^https:\/\//.test(voice.preview_url || '') ? voice.preview_url : null, labels })
      }
    }
    if (!data.has_more || !data.next_page_token) return voices
    next = data.next_page_token
  }
  throw new Error('Daftar suara terlalu besar. Kurangi jumlah suara dalam akun ElevenLabs lalu coba lagi.')
}

export async function callTextToDialogue(payload: object, apiKey: string) {
  const response = await request('/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_128', apiKey, payload)
  const data = await response.json().catch(() => null) as { audio_base64?: unknown; voice_segments?: unknown } | null
  const encoded = data?.audio_base64
  const limit = 20 * 1024 * 1024
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(limit / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new Error('ElevenLabs tidak mengembalikan berkas audio yang valid (maksimal 20MB).')
  }
  const audio = Buffer.from(encoded, 'base64')
  if (audio.length === 0 || audio.length > limit) throw new Error('Hasil audio kosong atau melebihi batas 20MB.')
  return { audio, voiceSegments: data?.voice_segments }
}

export async function transcribeDialogue(file: Blob, filename: string, apiKey: string, language?: string) {
  const form = new FormData()
  form.set('file', file, filename)
  form.set('model_id', 'scribe_v2')
  form.set('timestamps_granularity', 'word')
  form.set('tag_audio_events', 'true')
  if (language) form.set('language_code', language)
  const response = await request('/v1/speech-to-text', apiKey, form, 600_000)
  const data = await response.json().catch(() => null) as { words?: unknown } | null
  if (!Array.isArray(data?.words)) throw new Error('Scribe tidak mengembalikan waktu per kata.')
  return data.words as unknown[]
}

/** ElevenLabs rejects sound prompts over 450 characters and durations outside 0.5–30 seconds. */
const SOUND_EFFECT_MAX_CHARS = 450
const SOUND_EFFECT_MAX_SECONDS = 30

function clampSoundPrompt(text: string) {
  const trimmed = text.trim()
  if (trimmed.length <= SOUND_EFFECT_MAX_CHARS) return trimmed
  const cut = trimmed.slice(0, SOUND_EFFECT_MAX_CHARS)
  const space = cut.lastIndexOf(' ')
  return (space > SOUND_EFFECT_MAX_CHARS * 0.6 ? cut.slice(0, space) : cut).trim()
}

export async function callSoundEffects(text: string, duration: number, apiKey: string): Promise<Buffer> {
  const prompt = clampSoundPrompt(text) || 'Ambient sound'
  const seconds = Math.min(SOUND_EFFECT_MAX_SECONDS, Math.max(0.5, Number.isFinite(duration) ? duration : 0.5))
  return readAudio(await request('/v1/sound-generation?output_format=mp3_44100_128', apiKey, {
    text: prompt, duration_seconds: seconds, model_id: 'eleven_text_to_sound_v3', prompt_influence: 0.65,
  }))
}

async function readAudio(response: Response): Promise<Buffer> {
  if (!response.headers.get('content-type')?.startsWith('audio/')) {
    await response.body?.cancel()
    throw new Error('ElevenLabs tidak mengembalikan berkas audio yang valid.')
  }
  const reader = response.body!.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > 20 * 1024 * 1024) throw new Error('Hasil audio melebihi batas 20MB.')
      chunks.push(value)
    }
  } finally { await reader.cancel() }
  if (!size) throw new Error('ElevenLabs mengembalikan audio kosong.')
  return Buffer.concat(chunks)
}
