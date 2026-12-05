import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'

test('locks one master WAV, slices every shot, and detects stale renders and edits', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-episode-audio-'))
  const storage = path.join(root, 'static')
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.STORAGE_PATH = storage
  process.env.HUOBAO_DATA_DIR = root
  process.env.MYSQL_AUTO_IMPORT = 'false'
  let close: (() => void) | undefined
  t.after(async () => {
    close?.()
    await fs.rm(root, { recursive: true, force: true })
  })
  const { checkFfmpegSuite, ffmpeg } = await import('../src/utils/ffmpeg.js')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) return t.skip('FFmpeg and FFprobe are required')
  const { db, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()
  const { default: route } = await import('../src/routes/episode-audio.js')
  const { lockedShotAudio } = await import('../src/services/episode-audio.js')
  const { probeMedia, resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')
  const { shotDialogueTiming } = await import('../src/services/shot-lip-sync.js')
  const { reviewRenderInputs } = await import('../src/services/render-input-review.js')
  const app = new Hono().route('/episodes/:id/audio-master', route)
  const createdAt = new Date().toISOString()
  const timestamps = { createdAt, updatedAt: createdAt }
  const episode = db.insert(schema.episodes).values({
    ...timestamps, dramaId: 1, episodeNumber: 1, title: 'Audio Induk',
  }).returning().get()
  const [first, second] = db.insert(schema.storyboards).values([
    { ...timestamps, episodeId: episode.id, storyboardNumber: 1, dialogue: 'A: Halo.\nB: Selamat datang.', videoUrl: 'static/videos/old.mp4' },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 2 },
  ]).returning().all()
  const audioUrl = 'static/uploads/ce8d3760-03b7-4d84-9712-ea6c6d6f14ee.wav'
  await fs.mkdir(path.join(storage, 'uploads'), { recursive: true })
  await new Promise<void>((resolve, reject) => {
    ffmpeg('sine=frequency=450:duration=2:sample_rate=48000').inputFormat('lavfi').audioCodec('pcm_s16le')
      .output(resolveMediaAbsPath(audioUrl)).on('end', () => resolve()).on('error', reject).run()
  })
  const url = `/episodes/${episode.id}/audio-master`
  const get = async () => (await (await app.request(url)).json()).data
  const send = (method: string, data: unknown, suffix = '') => app.request(url + suffix, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
  })
  const initial = await get()
  assert.equal(initial.revision, null)
  const shots = [
    { shotId: first.id, startMs: 0, endMs: 1250, turns: [
      { startMs: 100, endMs: 420, words: [{ text: 'Halo', startMs: 150, endMs: 390 }] },
      { startMs: 620, endMs: 1100 },
    ] },
    { shotId: second.id, startMs: 1250, endMs: 2000, turns: [] },
  ]
  const body = { version: initial.version, audioUrl, audioName: 'take.wav', shots }
  const splitDuringSpeech = [{ ...shots[0], endMs: 900 }, { ...shots[1], startMs: 900 }]
  assert.equal((await send('PUT', { ...body, shots: splitDuringSpeech })).status, 400)
  assert.equal((await get()).revision, null)
  const simultaneous = await Promise.all([send('PUT', body), send('PUT', body)])
  assert.deepEqual(simultaneous.map(response => response.status).sort(), [200, 409])
  const current = await get()
  const byId = (id: number) => db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id)).get()!
  const locked = byId(first.id)
  const silent = byId(second.id)
  assert.equal(current.stale, false)
  assert.equal(current.revision.timeline[0].turns[0].words[0].text, 'Halo')
  assert.equal(lockedShotAudio(locked)?.revisionId, current.revision.id)
  assert.equal((await probeMedia(resolveMediaAbsPath(locked.audioUrl!))).duration, 1.25)
  assert.equal((await probeMedia(resolveMediaAbsPath(silent.audioUrl!))).duration, 0.75)
  const timings = [
    { startSec: 0.1, endSec: 0.42, words: [{ text: 'Halo', startSec: 0.15, endSec: 0.39 }] },
    { startSec: 0.62, endSec: 1.1 },
  ]
  assert.deepEqual(await shotDialogueTiming(locked.audioUrl!, locked.dialogue!, locked.dialogueTiming), {
    source: 'manual', timings,
  })
  assert.deepEqual(reviewRenderInputs(locked).reasons, ['dialogue_audio_changed'])
  assert.equal((await fs.readdir(path.join(storage, 'audio'))).length, 1)

  const { generateVideo } = await import('../src/services/generation.js')
  const config = db.insert(schema.aiServiceConfigs).values({
    ...timestamps, name: 'ComfyUI fixture', serviceType: 'video', provider: 'runpod',
    model: '["runpod-comfyui"]', baseUrl: 'https://comfy.example.test', apiKey: '',
  }).returning().get()
  t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const id = await generateVideo({ storyboardId: locked.id, configId: config.id, prompt: 'Two people take turns speaking.' })
  const task = () => db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id)).get()!
  const params = JSON.parse(task().params!)
  assert.equal(params.workflowPreset, 'pi_h3_2step')
  assert.equal(params.drivenAudioUrl, locked.audioUrl)
  assert.equal(params.episodeAudioRevision, current.revision.id)
  assert.deepEqual(params.lipSync.timings, timings)
  for (let attempt = 0; task().status === 'processing' && attempt < 100; attempt++) await setTimeout(20)
  assert.equal(task().status, 'failed') // The fixture rejects submission by reporting no installed ComfyUI nodes.

  const changed = [{ ...shots[0], turns: [shots[0].turns[0], { startMs: 680, endMs: 1100 }] }, shots[1]]
  const revisedResponse = await send('PUT', { ...body, version: current.version, audioUrl: current.revision.audioUrl, shots: changed })
  assert.equal(revisedResponse.status, 200)
  const revised = (await revisedResponse.json()).data
  assert.equal(revised.revision.audioUrl, current.revision.audioUrl)
  assert.notEqual(byId(first.id).audioUrl, locked.audioUrl)
  assert.equal(byId(second.id).audioUrl, silent.audioUrl)
  db.update(schema.storyboards).set({
    dialogue: 'A: Teks baru.', sfxAudioUrl: 'static/uploads/foley.wav',
    composedVideoUrl: 'static/videos/mixed.mp4', lipSyncVideoUrl: 'static/videos/lipsync.mp4',
  }).where(eq(schema.storyboards.id, first.id)).run()
  const replacementUrl = 'static/uploads/replacement.wav'
  await fs.copyFile(resolveMediaAbsPath(audioUrl), resolveMediaAbsPath(replacementUrl))
  db.update(schema.storyboards).set({ audioUrl: replacementUrl, audioName: 'replacement.wav' })
    .where(eq(schema.storyboards.id, second.id)).run()
  assert.throws(() => lockedShotAudio(byId(first.id)), /kunci ulang Audio Induk/)
  const edited = await get()
  assert.equal(edited.stale, true)
  assert.equal((await send('POST', { version: current.version }, '/release')).status, 409)
  const remove = (version: string) => app.request(`${url}?version=${encodeURIComponent(version)}`, { method: 'DELETE' })
  assert.equal((await app.request(url, { method: 'DELETE' })).status, 400)
  assert.equal((await remove(current.version)).status, 409)
  assert.equal((await get()).revision.id, edited.revision.id)
  const deletedResponse = await remove(edited.version)
  assert.equal(deletedResponse.status, 200)
  const deleted = (await deletedResponse.json()).data
  assert.equal(deleted.revision, null)
  assert.equal(deleted.cleanupFailed, false)
  assert.equal(byId(first.id).audioUrl, null)
  assert.equal(byId(first.id).audioName, null)
  assert.equal(byId(first.id).dialogueTiming, null)
  assert.equal(byId(first.id).dialogue, 'A: Teks baru.')
  assert.equal(byId(first.id).sfxAudioUrl, 'static/uploads/foley.wav')
  assert.equal(byId(first.id).videoUrl, 'static/videos/old.mp4')
  assert.equal(byId(first.id).composedVideoUrl, null)
  assert.equal(byId(first.id).lipSyncVideoUrl, null)
  assert.equal(byId(second.id).audioUrl, replacementUrl)
  await fs.access(resolveMediaAbsPath(audioUrl))
  await fs.access(resolveMediaAbsPath(replacementUrl))
  for (const wav of [current.revision.audioUrl, locked.audioUrl!, silent.audioUrl!, revised.revision.timeline[0].audioUrl]) {
    await assert.rejects(fs.access(resolveMediaAbsPath(wav)), { code: 'ENOENT' })
  }
  assert.equal((await remove(deleted.version)).status, 200)

  const newTake = await send('PUT', { ...body, version: deleted.version, shots: [{ ...shots[0], turns: [shots[0].turns[0]] }, shots[1]] })
  assert.equal(newTake.status, 200)
  const relocked = (await newTake.json()).data
  assert.equal((await remove(edited.version)).status, 409)
  assert.equal((await send('POST', { version: relocked.version }, '/release')).status, 200)
  assert.equal((await get()).revision, null)
  assert.equal(byId(first.id).audioUrl, relocked.revision.timeline[0].audioUrl)
  await fs.access(resolveMediaAbsPath(relocked.revision.audioUrl))
})
