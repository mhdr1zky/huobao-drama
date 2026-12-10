import { eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'

const KEY_SETTING = 'gemini_tts_api_key'
const MODEL = 'gemini-3.8-flash-tts'
export const GEMINI_VOICES = [
  'Kore', 'Puck', 'Aoede', 'Charon', 'Leda', 'Fenrir', 'Zephyr', 'Orus', 'Autonoe', 'Achird',
  'Callirrhoe', 'Iapetus', 'Despina', 'Enceladus', 'Erinome', 'Gacrux', 'Vindemiatrix', 'Algenib',
  'Laomedeia', 'Rasalgethi', 'Sulafat', 'Algieba', 'Sadaltager', 'Sadachbia', 'Schedar', 'Pulcherrima',
  'Achernar', 'Alnilam', 'Zubenelgenubi', 'Umbriel',
]

export function getGeminiTtsKey() {
  return db.select({ value: schema.appSettings.value }).from(schema.appSettings)
    .where(eq(schema.appSettings.key, KEY_SETTING)).get()?.value?.trim() || ''
}

export function setGeminiTtsKey(value: string) {
  if (!value) {
    db.delete(schema.appSettings).where(eq(schema.appSettings.key, KEY_SETTING)).run()
    return
  }
  const updatedAt = now()
  db.insert(schema.appSettings).values({ key: KEY_SETTING, value, updatedAt })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedAt } }).run()
}

type Interaction = {
  steps?: Array<{ type: string; content?: Array<{ type: string; data?: string }> }>
}

export async function synthesizeGeminiTurn(apiKey: string, voice: string, text: string, style: string) {
  let response: Response
  try {
    response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        model: MODEL,
        input: [{
          type: 'user_input',
          content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }],
        }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice }] },
        store: false,
      }),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') throw new Error('Waktu tunggu Google AI Studio habis.')
    throw new Error('Tidak dapat menghubungi Google AI Studio. Periksa koneksi lalu coba lagi.')
  }
  if (response.status === 429) throw new Error('Kuota atau batas permintaan Google AI Studio tercapai.')
  if ([401, 403].includes(response.status)) throw new Error('Google AI Studio menolak akses. Periksa API key dan akses model TTS.')
  if (!response.ok) throw new Error(`Google AI Studio gagal membuat audio (HTTP ${response.status}).`)

  const result: Interaction | null = await response.json().catch(() => null)
  const encoded = result?.steps?.filter(step => step.type === 'model_output')
    .flatMap(step => step.content ?? []).filter(part => part.type === 'audio').pop()?.data
  const wav = typeof encoded === 'string' ? Buffer.from(encoded, 'base64') : Buffer.alloc(0)
  if (wav.length <= 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Google AI Studio tidak mengembalikan WAV yang valid.')
  }
  return wav
}
