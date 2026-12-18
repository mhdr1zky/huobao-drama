import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { deleteEpisodeAudio, episodeAudioInput, episodeAudioState, lockEpisodeAudio, releaseEpisodeAudio } from '../services/episode-audio.js'
import { generateEpisodeAudioMaster, prepareDialogueTurn, verifyEpisodeAudioMaster } from '../services/episode-audio-generate.js'
import { badRequest, success } from '../utils/response.js'

const app = new Hono()

function failure(c: Context, error: unknown) {
  if (error instanceof HTTPException) return c.json({ code: error.status, message: error.message }, error.status)
  throw error
}

app.get('/', c => {
  try { return success(c, episodeAudioState(Number(c.req.param('id')))) }
  catch (error) { return failure(c, error) }
})

app.put('/', async c => {
  const input = episodeAudioInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Lengkapi WAV dan waktu untuk semua shot dan giliran.')
  try { return success(c, await lockEpisodeAudio(Number(c.req.param('id')), input.data)) }
  catch (error) { return failure(c, error) }
})

app.delete('/', async c => {
  const version = c.req.query('version')
  if (!version) return badRequest(c, 'Muat ulang Audio Induk sebelum menghapus.')
  try { return success(c, await deleteEpisodeAudio(Number(c.req.param('id')), version)) }
  catch (error) { return failure(c, error) }
})

app.post('/dialogue-turn', async c => {
  const input = z.object({ version: z.string(), turn: z.number().int().nonnegative(), replace: z.boolean() })
    .safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Pilih giliran dialog yang valid.')
  const { version, turn, replace } = input.data
  try { return success(c, await prepareDialogueTurn(Number(c.req.param('id')), version, turn, replace)) }
  catch (error) {
    if (error instanceof HTTPException) return failure(c, error)
    return badRequest(c, (error as Error).message)
  }
})

app.post('/generate', async c => {
  const body = await c.req.json().catch(() => null)
  const timeline = z.object({
    version: z.string(), clips: z.array(z.object({ audioUrl: z.string(), stamp: z.number() })).min(1),
  }).optional().safeParse(body?.timeline)
  if (!timeline.success) return badRequest(c, 'Lengkapi timeline dialog sebelum membuat Audio Induk.')
  const provider = body?.provider
  if (provider !== undefined && provider !== 'elevenlabs' && provider !== 'gemini') {
    return badRequest(c, 'Pilih penyedia dialog ElevenLabs atau Google AI Studio.')
  }
  const flag = (key: string, fallback: boolean) =>
    body && typeof body === 'object' && body[key] !== undefined ? Boolean(body[key]) : fallback
  try {
    return success(c, await generateEpisodeAudioMaster(Number(c.req.param('id')), {
      provider,
      timeline: timeline.data,
      includeSfx: flag('include_sfx', true),
      includeBgm: flag('include_bgm', true),
      autoExtract: flag('auto_extract', true),
    }))
  }
  catch (error) {
    if (error instanceof HTTPException) return c.json({ code: error.status, message: error.message }, error.status)
    return badRequest(c, (error as Error).message)
  }
})

app.post('/verify', async c => {
  const input = await c.req.json().catch(() => null)
  if (typeof input?.version !== 'string') return badRequest(c, 'Muat ulang Audio Induk sebelum memverifikasi timing.')
  try { return success(c, await verifyEpisodeAudioMaster(Number(c.req.param('id')), input.version)) }
  catch (error) {
    if (error instanceof HTTPException) return failure(c, error)
    return badRequest(c, (error as Error).message)
  }
})

app.post('/release', async c => {
  const input = await c.req.json().catch(() => null)
  if (typeof input?.version !== 'string') return badRequest(c, 'Muat ulang Audio Induk sebelum melepas kunci.')
  try { return success(c, releaseEpisodeAudio(Number(c.req.param('id')), input.version)) }
  catch (error) { return failure(c, error) }
})

export default app
