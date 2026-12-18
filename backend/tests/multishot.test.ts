import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import sharp from 'sharp'

test('renders ordered shots in one T8 request and publishes the resulting per-shot slices', { timeout: 60_000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-multishot-'))
  const media = path.join(root, 'static')
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = media
  process.env.MYSQL_AUTO_IMPORT = 'false'
  const previousWorkflows = process.env.HUOBAO_COMFY_WORKFLOWS_DIR
  delete process.env.HUOBAO_COMFY_WORKFLOWS_DIR
  let close: (() => void) | undefined
  t.after(async () => {
    if (previousWorkflows === undefined) delete process.env.HUOBAO_COMFY_WORKFLOWS_DIR
    else process.env.HUOBAO_COMFY_WORKFLOWS_DIR = previousWorkflows
    close?.()
    await fs.rm(root, { recursive: true, force: true })
  })
  const { checkFfmpegSuite, ffmpeg } = await import('../src/utils/ffmpeg.js')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) return t.skip('FFmpeg and FFprobe are required')
  const { db, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()
  const { default: route } = await import('../src/routes/multishot.js')
  const { generateVideo } = await import('../src/services/generation.js')
  const { episodeAudioState, lockEpisodeAudio } = await import('../src/services/episode-audio.js')
  const { planMultishot } = await import('../src/services/multishot.js')
  const { probeMedia, resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')
  const { reviewRenderInputs } = await import('../src/services/render-input-review.js')
  const app = new Hono().route('/episodes/:id/multishot', route)

  await fs.mkdir(path.join(media, 'uploads'), { recursive: true })
  const img = async (name: string, background: string) => {
    const url = `static/uploads/${name}.png`
    await sharp({ create: { width: 64, height: 64, channels: 3, background } }).png().toFile(resolveMediaAbsPath(url))
    return url
  }
  const [still, sun, jiang, neutral] = await Promise.all([
    img('opening', '#888888'), img('sun', '#ff0000'), img('jiang', '#0000ff'), img('neutral', '#dddddd'),
  ])
  const audioUrl = `static/uploads/${randomUUID()}.wav`
  const ff = (command: ReturnType<typeof ffmpeg>) => new Promise<void>((resolve, reject) => {
    command.on('end', () => resolve()).on('error', reject).run()
  })
  await ff(ffmpeg('sine=frequency=450:duration=7:sample_rate=48000').inputFormat('lavfi').output(resolveMediaAbsPath(audioUrl)))
  const providerClip = path.join(root, 'provider.mp4')
  await ff(ffmpeg('color=c=red:s=64x64:r=24:d=3.375').inputFormat('lavfi')
    .input('color=c=blue:s=64x64:r=24:d=3.625').inputFormat('lavfi')
    .complexFilter('[0:v][1:v]concat=n=2:v=1:a=0[v]', 'v').videoCodec('libx264').output(providerClip))
  const providerBytes = await fs.readFile(providerClip)

  const timestamp = new Date().toISOString()
  const dates = { createdAt: timestamp, updatedAt: timestamp }
  const drama = db.insert(schema.dramas).values({ ...dates, title: 'Wanghai fixture', aspectRatio: '9:16' }).returning().get()
  const ep = db.insert(schema.episodes).values({ ...dates, dramaId: drama.id, title: 'Episode', episodeNumber: 1, resolution: '480p' }).returning().get()
  db.insert(schema.characters).values([
    { ...dates, dramaId: drama.id, name: 'Sun Jiao', faceImageUrl: sun },
    { ...dates, dramaId: drama.id, name: 'Jiang Chen', faceImageUrl: jiang },
  ]).run()
  const [left, right] = db.insert(schema.storyboards).values([
    { ...dates, episodeId: ep.id, storyboardNumber: 1, firstFrameImage: still, dialogue: 'Sun Jiao: Pemandu untuk apa?', description: 'Sun faces left beside the metal door.' },
    { ...dates, episodeId: ep.id, storyboardNumber: 2, dialogue: 'Jiang Chen: Teknologi.', description: 'Jiang looks up and right by the sofa.' },
  ]).returning().all()
  await lockEpisodeAudio(ep.id, { version: episodeAudioState(ep.id).version, audioUrl, audioName: 'fixture.wav', shots: [
    { shotId: left.id, startMs: 0, endMs: 3385, turns: [{ startMs: 318, endMs: 3123 }] },
    { shotId: right.id, startMs: 3385, endMs: 7000, turns: [{
      startMs: 3646, endMs: 6660, words: [{ text: 'Teknologi', startMs: 3800, endMs: 4540 }],
    }] },
  ] })
  const byId = (id: number) => db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id)).get()!
  const url = `/episodes/${ep.id}/multishot`
  const post = (suffix: string, data: unknown) => app.request(url + suffix, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
  const shotIds = [left.id, right.id]
  const selection = { shotIds, opening: 'keyframe' as const }
  assert.throws(() => planMultishot(ep.id, [right.id, left.id], 'keyframe'), /berurutan/)
  db.update(schema.storyboards).set({ shotType: 'Wide Shot' }).where(eq(schema.storyboards.id, left.id)).run()
  assert.match((await (await post('/preview', selection)).json()).message, /Shot 1.*Wide Shot/)
  db.update(schema.storyboards).set({ videoPrompt: 'Kamera: Wide Shot dari sudut rendah' }).where(eq(schema.storyboards.id, left.id)).run()
  const custom = planMultishot(ep.id, shotIds, 'keyframe').prompt.split('[Shot 2]')[0]
  assert.match(custom, /Wide Shot dari sudut rendah/)
  assert.doesNotMatch(custom, /35–45%|Medium Close-up/i)
  db.update(schema.storyboards).set({ shotType: left.shotType, videoPrompt: left.videoPrompt }).where(eq(schema.storyboards.id, left.id)).run()
  db.update(schema.storyboards).set({ videoPrompt: '[ACTION 0.300-0.750] Jiang menoleh.' })
    .where(eq(schema.storyboards.id, right.id)).run()
  assert.match((await (await post('/preview', selection)).json()).message, /Shot 2.*giliran dialog 1/)
  db.update(schema.storyboards).set({ videoPrompt: right.videoPrompt }).where(eq(schema.storyboards.id, right.id)).run()
  const clipState = {
    start: 'Jiang has natural skin tone and both wrists tied.',
    change: '',
    end: 'Both wrists are still tied.',
    customOpening: true,
  }
  db.update(schema.storyboards).set({ visualContinuity: clipState }).where(eq(schema.storyboards.id, right.id)).run()
  assert.throws(() => planMultishot(ep.id, shotIds, 'keyframe'), /Shot 2.*gambar pembuka khusus/)
  db.update(schema.storyboards).set({ firstFrameImage: neutral }).where(eq(schema.storyboards.id, right.id)).run()
  const preview = (await (await post('/preview', selection)).json()).data
  assert.equal(preview.frameCount, 175)
  assert.match(preview.prompt, /\[Shot 2\] At 00:03\.385 Cut to/)
  assert.match(preview.prompt, /Focus on Sun Jiao\.[\s\S]*\[Shot 2\][\s\S]*Focus on Jiang Chen\./)
  assert.match(preview.prompt, /00:03\.646–00:06\.660 Jiang Chen/)
  assert.match(preview.prompt, /Word timing: Teknologi \[00:03\.800–00:04\.540\]/)
  const secondShot = preview.prompt.split('[Shot 2]')[1]
  assert.match(secondShot, /Frame composition follows <Picture 4>/)
  assert.match(secondShot, /Opening visual state from the first frame: Jiang has natural skin tone/)
  assert.match(secondShot, /Visual state in the final frame: Both wrists are still tied/)
  assert.deepEqual(preview.refs.map((ref: { url: string }) => ref.url), [still, sun, jiang, neutral])

  for (const shotId of shotIds) {
    const response = await app.request(`${url}/suggest/${shotId}`)
    assert.equal(response.status, 200)
    const { suggestion } = (await response.json()).data
    assert.deepEqual(suggestion.selection, selection)
    assert.equal(suggestion.plan.version, preview.version)
  }
  const updateLocation = (id: number, location: string | null) => db.update(schema.storyboards)
    .set({ location }).where(eq(schema.storyboards.id, id)).run()
  updateLocation(left.id, 'Ruang tamu')
  updateLocation(right.id, 'Dapur')
  assert.equal((await (await app.request(`${url}/suggest/${right.id}`)).json()).data.suggestion, null)
  updateLocation(left.id, left.location)
  updateLocation(right.id, right.location)

  const reactionEpisode = db.insert(schema.episodes).values({ ...dates, dramaId: drama.id, title: 'Reaction', episodeNumber: 2 }).returning().get()
  const reactionShots = db.insert(schema.storyboards).values([
    { ...dates, episodeId: reactionEpisode.id, storyboardNumber: 1, location: 'Ruang tamu', firstFrameImage: still, dialogue: left.dialogue },
    { ...dates, episodeId: reactionEpisode.id, storyboardNumber: 2, location: 'Ruang tamu', description: 'Jiang Chen mengangkat alis.' },
    { ...dates, episodeId: reactionEpisode.id, storyboardNumber: 3, location: 'Ruang tamu', dialogue: right.dialogue },
  ]).returning().all()
  await lockEpisodeAudio(reactionEpisode.id, { version: episodeAudioState(reactionEpisode.id).version, audioUrl, audioName: 'fixture.wav', shots: [
    { shotId: reactionShots[0].id, startMs: 0, endMs: 2500, turns: [{ startMs: 300, endMs: 2200 }] },
    { shotId: reactionShots[1].id, startMs: 2500, endMs: 4500, turns: [] },
    { shotId: reactionShots[2].id, startMs: 4500, endMs: 7000, turns: [{ startMs: 4800, endMs: 6700 }] },
  ] })
  const reactionUrl = `/episodes/${reactionEpisode.id}/multishot/suggest/${reactionShots[1].id}`
  assert.deepEqual((await (await app.request(reactionUrl)).json()).data.suggestion.selection.shotIds, reactionShots.map(shot => shot.id))

  const config = db.insert(schema.aiServiceConfigs).values({ ...dates, name: 'Test ComfyUI', serviceType: 'video',
    provider: 'runpod', model: '["runpod-comfyui"]', baseUrl: 'https://comfy.fixture.test', apiKey: '' }).returning().get()
  const webSocket = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket')
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: undefined })
  t.after(() => { if (webSocket) Object.defineProperty(globalThis, 'WebSocket', webSocket) })
  const prompts: any[] = []
  const uploads: File[] = []
  t.mock.method(globalThis, 'fetch', async (resource: string | URL, options?: RequestInit) => {
    const request = new URL(resource)
    if (request.pathname.startsWith('/object_info/')) return Response.json({ [decodeURIComponent(request.pathname.split('/').at(-1)!)]: {} })
    if (request.pathname === '/upload/image') {
      const file = (options!.body as FormData).get('image') as File
      uploads.push(file)
      return Response.json({ name: file.name })
    }
    if (request.pathname === '/prompt') {
      prompts.push(JSON.parse(options!.body as string).prompt)
      return Response.json({ prompt_id: 'group-render' })
    }
    if (request.pathname === '/history/group-render') {
      return Response.json({ 'group-render': { outputs: { combine: { videos: [{ filename: 'provider.mp4', type: 'output' }] } } } })
    }
    if (request.pathname === '/view') return new Response(providerBytes)
    throw new Error(`Unexpected fixture request ${request.pathname}`)
  })
  const request = { ...selection, configId: config.id, version: preview.version, requestId: randomUUID(), aspectRatio: '9:16' }
  assert.equal((await post('/render', { ...request, version: 'out of date' })).status, 409)
  const queued = await post('/render', request)
  assert.equal(queued.status, 200, JSON.stringify(await queued.clone().json()))
  const { id } = (await queued.json()).data
  await assert.rejects(generateVideo({ storyboardId: right.id, prompt: 'Overlap', configId: config.id }), /sedang dirender/)
  const task = () => db.select().from(schema.sysTask).where(eq(schema.sysTask.id, id)).get()!
  for (let attempt = 0; task().status === 'processing' && attempt < 250; attempt++) await setTimeout(100)
  assert.equal(task().status, 'completed', task().errorMsg ?? undefined)
  assert.equal(byId(left.id).videoUrl, null)
  assert.equal(JSON.parse(task().params!).multishotReview, 'ready')
  const cutResponse = await app.request(`${url}/${id}/cuts`)
  assert.equal(cutResponse.status, 200)
  const cutReview = (await cutResponse.json()).data
  assert.equal(cutReview.cuts[0].expectedMs, 3385)
  assert.ok(Math.abs(cutReview.cuts[0].actualMs - 3375) <= 42)
  db.update(schema.storyboards).set({ description: 'Angle changed' }).where(eq(schema.storyboards.id, right.id)).run()
  assert.equal((await post(`/${id}/approve`, {})).status, 409)
  db.update(schema.storyboards).set({ description: right.description }).where(eq(schema.storyboards.id, right.id)).run()
  assert.equal((await post(`/${id}/approve`, {})).status, 200)
  assert.equal(JSON.parse(task().params!).multishotApplied, true)
  assert.equal((await (await post('/render', request)).json()).data.id, id)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].aud_ctrl.inputs.mode, 'lock')
  assert.equal(prompts[0].sigmas.class_type, 'pi-Flow Scheduler')
  assert.equal(prompts[0].sigmas.inputs.steps, 2)
  assert.ok(prompts[0].img_3)
  assert.match(prompts[0].ref_0.inputs.prompt, /\[Shot 2\][\s\S]*Frame composition follows <Picture 4>[\s\S]*Both wrists are still tied/)
  assert.equal(uploads.filter(upload => upload.type === 'audio/wav').length, 1)

  for (const [shot, duration, channel] of [[left, 3.375, 0], [right, 3.625, 2]] as const) {
    const published = byId(shot.id)
    assert.deepEqual(reviewRenderInputs(published).reasons, [])
    const file = resolveMediaAbsPath(published.videoUrl!)
    const info = await probeMedia(file)
    assert.equal(info.videoDuration, duration)
    assert.equal(info.hasAudio, true)
    const frame = path.join(root, `published-${shot.id}.png`)
    await ff(ffmpeg(file).noAudio().frames(1).output(frame))
    const [red, , blue] = await sharp(frame).extract({ left: 20, top: 20, width: 1, height: 1 }).raw().toBuffer()
    assert.ok(channel === 0 ? red > 200 && blue < 30 : blue > 200 && red < 30)
  }

  const standalone = db.insert(schema.episodes).values({
    ...dates, dramaId: drama.id, title: 'Single shot', episodeNumber: 3,
  }).returning().get()
  const release = db.insert(schema.storyboards).values({
    ...dates, episodeId: standalone.id, storyboardNumber: 1, visualContinuity: {
      ...clipState, change: 'After the pause, the officer unties the rope.', end: 'Both hands are free.',
    },
  }).returning().get()
  const shotRequest = { storyboardId: release.id, prompt: 'A close-up of both hands.', configId: config.id, duration: 7 }
  await assert.rejects(generateVideo(shotRequest), /gambar pembuka khusus/)
  db.update(schema.storyboards).set({ firstFrameImage: neutral }).where(eq(schema.storyboards.id, release.id)).run()
  const singleId = await generateVideo({ ...shotRequest, firstFrameUrl: neutral })
  const single = () => db.select().from(schema.sysTask).where(eq(schema.sysTask.id, singleId)).get()!
  for (let attempt = 0; single().status === 'processing' && attempt < 250; attempt++) await setTimeout(100)
  assert.equal(single().status, 'completed', single().errorMsg ?? undefined)
  assert.ok(prompts[1].img_0)
  assert.match(prompts[1].ref_0.inputs.prompt, /both wrists tied[\s\S]*unties the rope[\s\S]*Both hands are free/)
})
