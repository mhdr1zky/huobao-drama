import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { eq } from 'drizzle-orm'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-anchor-'))
process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
process.env.HUOBAO_DATA_DIR = root
process.env.STORAGE_PATH = path.join(root, 'static')
process.env.MYSQL_AUTO_IMPORT = 'false'
const require = createRequire(import.meta.url)
const ffmpegBin = process.env.FFMPEG_BIN || require('ffmpeg-static') || 'ffmpeg'
process.env.FFMPEG_BIN = ffmpegBin
const { db, schema } = await import('../src/db/index.ts')
const { incomingSceneAnchor, resolveSceneAnchor, sceneAnchorTarget } = await import('../src/services/scene-anchor.ts')
const episodesRoute = (await import('../src/routes/episodes.ts')).default
const storyboardsRoute = (await import('../src/routes/storyboards.ts')).default
const tasksRoute = (await import('../src/routes/tasks.ts')).default

test('persists the closing frame and sends it to the video generator for the consecutive episode opener', { timeout: 15_000 }, async t => {
  const time = new Date().toISOString()
  const timestamps = { createdAt: time, updatedAt: time }
  const drama = db.insert(schema.dramas).values({ title: 'Anchor test', ...timestamps }).returning().get()
  const episode = (episodeNumber: number) => db.insert(schema.episodes)
    .values({ dramaId: drama.id, episodeNumber, title: `Episode ${episodeNumber}`, ...timestamps }).returning().get()
  const shot = (episodeId: number, storyboardNumber: number, videoUrl?: string) => db.insert(schema.storyboards)
    .values({ episodeId, storyboardNumber, videoUrl, ...timestamps }).returning().get()
  const source = episode(1)
  const storage = path.join(root, 'static')
  await fs.mkdir(storage, { recursive: true })
  const makeVideo = (name: string, color: string) => execFileSync(ffmpegBin, [
    '-v', 'error', '-f', 'lavfi', '-i', `color=${color}:s=32x32:d=0.2`, '-pix_fmt', 'yuv420p', path.join(storage, name),
  ])
  makeVideo('red.mp4', 'red')
  makeVideo('blue.mp4', 'blue')
  const ending = shot(source.id, 8, 'static/red.mp4')
  shot(source.id, 3)
  assert.equal(sceneAnchorTarget(source), undefined)
  const [anchor, duplicate] = await Promise.all([resolveSceneAnchor(source.id), resolveSceneAnchor(source.id)])
  assert.equal(anchor?.id, ending.id)
  assert.ok(anchor.lastFrameImage)
  assert.equal(duplicate?.lastFrameImage, anchor.lastFrameImage)
  await fs.access(path.join(root, anchor.lastFrameImage))

  const target = episode(2)
  const later = shot(target.id, 7)
  const opener = shot(target.id, 2)
  assert.equal(await incomingSceneAnchor(target.id, opener.id), anchor.lastFrameImage)
  assert.equal(await incomingSceneAnchor(target.id, later.id), undefined)
  assert.equal(sceneAnchorTarget(source)?.id, opener.id)

  const update = await storyboardsRoute.request(`/${ending.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ video_url: 'static/blue.mp4' }),
  })
  assert.equal(update.status, 200)
  const replacement = await incomingSceneAnchor(target.id, opener.id)
  assert.ok(replacement)
  assert.notEqual(replacement, anchor.lastFrameImage)
  const openingVideo = await storyboardsRoute.request(`/${opener.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ video_url: 'static/red.mp4' }),
  })
  assert.equal(openingVideo.status, 200)
  const sameEpisodeAnchor = await incomingSceneAnchor(target.id, later.id)
  assert.ok(sameEpisodeAnchor)
  assert.notEqual(sameEpisodeAnchor, replacement)
  const openingRows = async () => {
    const response = await episodesRoute.request(`/${target.id}/storyboards`)
    assert.equal(response.status, 200)
    return (await response.json()).data
  }
  assert.equal((await openingRows())[0].continuity_first_frame_image, replacement)
  assert.equal((await openingRows())[1].continuity_first_frame_image, sameEpisodeAnchor)
  const config = db.insert(schema.aiServiceConfigs).values({
    serviceType: 'video', provider: 'minimax', name: 'Mock video provider', model: '["MiniMax-H3"]',
    baseUrl: 'https://video-test.invalid', apiKey: 'test-only', ...timestamps,
  }).returning().get()
  for (const [storyboardId, expectedFrame] of [[opener.id, replacement], [later.id, sameEpisodeAnchor]] as const) {
    const providerPayload = new Promise<{ content: Array<{ role?: string, image_url?: { url: string } }> }>(resolve => {
      t.mock.method(globalThis, 'fetch', async (_url: RequestInfo | URL, init?: RequestInit) => {
        resolve(JSON.parse(String(init?.body)))
        return new Response('{}', { status: 400, headers: { 'Content-Type': 'application/json' } })
      })
    })
    const generation = await tasksRoute.request('/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'video', storyboard_id: storyboardId, config_id: config.id, prompt: 'Continue the scene.' }),
    })
    assert.equal(generation.status, 201)
    const { data: task } = await generation.json()
    const used = JSON.parse(task.params).openingReference
    assert.equal(used.frame, expectedFrame)
    assert.equal(used.source.shotId, storyboardId === opener.id ? ending.id : opener.id)
    assert.equal(used.source.video, storyboardId === opener.id ? 'static/blue.mp4' : 'static/red.mp4')
    const payload = await providerPayload
    const frame = payload.content.find(item => item.role === 'first_frame')
    assert.equal(frame?.image_url?.url, 'data:image/jpeg;base64,' + await fs.readFile(path.join(root, expectedFrame), 'base64'))
  }

  db.update(schema.storyboards).set({ firstFrameImage: 'static/manual.jpg' })
    .where(eq(schema.storyboards.id, opener.id)).run()
  const [opening] = await openingRows()
  assert.equal(opening.first_frame_image, 'static/manual.jpg')
  assert.equal(opening.continuity_first_frame_image, undefined)
  assert.equal(opening.previous_shot_anchor_image, replacement)
  const staleRequest = await tasksRoute.request('/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'video', storyboard_id: opener.id, config_id: config.id, prompt: 'Continue the scene.',
      force_new: true, first_frame_url: 'static/outdated.jpg', expected_manual_frame_url: 'static/outdated.jpg',
    }),
  })
  assert.equal(staleRequest.status, 400)
  assert.match((await staleRequest.json()).message, /Frame pembuka berubah/)
  db.update(schema.storyboards).set({ audioUrl: 'static/new-dialogue.mp3' })
    .where(eq(schema.storyboards.id, opener.id)).run()
  const staleAudio = await tasksRoute.request('/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'video', storyboard_id: opener.id, config_id: config.id, prompt: 'Continue the scene.',
      force_new: true, first_frame_url: opening.first_frame_image, expected_dialogue_audio_url: 'static/old-dialogue.mp3',
    }),
  })
  assert.equal(staleAudio.status, 400)
  assert.match((await staleAudio.json()).message, /Audio dialog berubah/)
})
