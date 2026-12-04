import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { episodeAudioInput, episodeAudioState, lockEpisodeAudio, releaseEpisodeAudio } from '../services/episode-audio.js'
import { generateEpisodeAudioMaster, verifyEpisodeAudioMaster } from '../services/episode-audio-generate.js'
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

app.post('/generate', async c => {
  const body = await c.req.json().catch(() => null)
  const includeSfx = body && typeof body === 'object' && body.include_sfx !== undefined ? Boolean(body.include_sfx) : true
  try { return success(c, await generateEpisodeAudioMaster(Number(c.req.param('id')), { includeSfx })) }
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
