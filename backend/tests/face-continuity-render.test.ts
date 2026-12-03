import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'
import { execFileSync } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'

test('Shot 8 sends its own face condition, the Sun Jiao portrait, and a separate opening frame to H3', async context => {
  const root = await mkdtemp(path.join(tmpdir(), 'huobao-face-continuity-'))
  process.env.SQLITE_PATH = path.join(root, 'fixture.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = path.join(root, 'static')
  process.env.MYSQL_AUTO_IMPORT = 'false'
  const { db, schema } = await import('../src/db/index.ts')
  const characterRoutes = (await import('../src/routes/characters.ts')).default
  const shotRoutes = (await import('../src/routes/storyboards.ts')).default
  const taskRoutes = (await import('../src/routes/tasks.ts')).default

  const timestamp = new Date().toISOString()
  const timestamps = { createdAt: timestamp, updatedAt: timestamp }
  const drama = db.insert(schema.dramas).values({ title: 'Face consistency', ...timestamps }).returning().get()
  const episode = db.insert(schema.episodes).values({ dramaId: drama.id, episodeNumber: 1, title: 'Episode 1', ...timestamps }).returning().get()
  const costume = 'static/uploads/costume.png'
  const portrait = 'static/uploads/sun-jiao.png'
  const oldFrame = 'static/uploads/red-cheeks.png'
  const neutralFrame = 'static/uploads/neutral-opening.png'
  await mkdir(path.join(root, 'static/uploads'), { recursive: true })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nSsAAAAASUVORK5CYII=', 'base64')
  for (const file of [costume, portrait, oldFrame, neutralFrame]) await writeFile(path.join(root, file), png)

  const character = db.insert(schema.characters).values({
    dramaId: drama.id, name: 'Sun Jiao', imageUrl: costume, ...timestamps,
  }).returning().get()
  const json = (method: string, value: object) => ({
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  })
  assert.equal((await characterRoutes.request(`/${character.id}`, json('PUT', { face_image_url: portrait }))).status, 200)
  const savedCharacter = db.select().from(schema.characters).where(eq(schema.characters.id, character.id)).get()
  assert.equal(savedCharacter?.faceImageUrl, portrait)
  assert.equal(savedCharacter?.imageUrl, costume)

  db.insert(schema.storyboards).values({
    episodeId: episode.id, storyboardNumber: 7, facialContinuity: 'Sun Jiao blushes briefly.',
    lastFrameImage: oldFrame, ...timestamps,
  }).run()
  const shot = db.insert(schema.storyboards).values({
    episodeId: episode.id, storyboardNumber: 8, ...timestamps,
  }).returning().get()
  const condition = 'Sun Jiao returns to her neutral skin tone.'
  const dialogue = 'Sun Jiao: Halo.'
  assert.equal((await shotRoutes.request(`/${shot.id}`, json('PUT', {
    facial_continuity: condition, first_frame_image: neutralFrame, dialogue,
  }))).status, 200)

  const config = db.insert(schema.aiServiceConfigs).values({
    serviceType: 'video', provider: 'vastai', name: 'Fake H3 pod', baseUrl: 'http://127.0.0.1:8188', apiKey: 'test-only',
    model: JSON.stringify(['MiniMax-H3-Multishot']), ...timestamps,
  }).returning().get()
  const uploaded: string[] = []
  let graph: Record<string, any> | undefined
  context.mock.method(globalThis, 'fetch', async (request: string, init: RequestInit) => {
    const pathname = new URL(request).pathname
    if (pathname.startsWith('/object_info/')) return Response.json({ [pathname.split('/').at(-1)!]: {} })
    if (pathname === '/upload/image') {
      const image = (init.body as FormData).get('image') as File
      uploaded.push(image.name)
      return Response.json({ name: image.name, type: 'input' })
    }
    assert.equal(pathname, '/prompt')
    graph = JSON.parse(String(init.body)).prompt
    return new Response('End of fake H3 submission', { status: 400 })
  })
  const body = {
    type: 'video', storyboard_id: shot.id, drama_id: drama.id, config_id: config.id,
    model: 'MiniMax-H3-Multishot', first_frame_url: neutralFrame,
    reference_image_urls: [neutralFrame, portrait, costume],
    prompt: 'Sun Jiao: use @图片2 for facial identity and @图片3 for clothing.',
  }
  const missingAudio = await taskRoutes.request('/', json('POST', body))
  assert.equal(missingAudio.status, 400)
  assert.match(await missingAudio.text(), /unggah audio dialog/)
  assert.equal(uploaded.length, 0)

  const audio = 'static/audio/shot-8-47916225-9522-4ca9-a19e-3854fb57f092.mp3'
  await mkdir(path.join(root, 'static/audio'), { recursive: true })
  assert.ok(ffmpegStatic)
  execFileSync(ffmpegStatic, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', path.join(root, audio)])
  await writeFile(path.join(root, `${audio}.timing.json`), JSON.stringify({ dialogue, timings: [{ startSec: 0.1, endSec: 0.9 }] }))
  assert.equal((await shotRoutes.request(`/${shot.id}`, json('PUT', { audio_url: audio }))).status, 200)
  const response = await taskRoutes.request('/', json('POST', body))
  assert.equal(response.status, 201, await response.clone().text())
  const { data } = await response.json()
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    if (db.select().from(schema.sysTask).where(eq(schema.sysTask.id, data.id)).get()?.status === 'failed') break
    await delay(20)
  }
  assert.equal(uploaded.length, 4)
  assert.match(uploaded[0], /-neutral-opening\.png$/)
  assert.match(uploaded[1], /-sun-jiao\.png$/)
  assert.match(uploaded[2], /-costume\.png$/)
  assert.match(uploaded[3], /-chunk_0\.wav$/)
  assert.ok(graph)
  assert.deepEqual(graph.ref_0.inputs['ref_images.ref_image_1'], ['img_1', 0])
  assert.equal(graph.img_1.inputs.image, uploaded[1])
  assert.match(graph.ref_0.inputs.prompt, /Begin the video with <Picture 1>/)
  assert.match(graph.ref_0.inputs.prompt, /<Picture 2> for facial identity and <Picture 3> for clothing/)
  assert.ok(graph.ref_0.inputs.prompt.includes(condition))
  assert.match(graph.ref_0.inputs.prompt, /0\.10–0\.90s: Sun Jiao speaks/)
  assert.doesNotMatch(graph.ref_0.inputs.prompt, /blushes briefly/)
  const { probeMedia } = await import('../src/services/ffmpeg-audio-mix.ts')
  const source = await probeMedia(path.join(root, audio))
  const padded = await probeMedia(path.join(root, `static/temp/comfy-task-${data.id}/chunk_0.wav`))
  assert.ok(padded.duration > source.duration)
  assert.ok(Math.abs(padded.duration - graph.ref_0.inputs.length / 24) < 0.001)
})
