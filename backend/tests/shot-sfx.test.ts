import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('generates and mixes SFX from rendered frames, reusing the saved result', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-shot-sfx-'))
  let closeDb: (() => void) | undefined
  t.after(async () => {
    closeDb?.()
    await fs.rm(root, { recursive: true, force: true })
  })
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = path.join(root, 'static')
  process.env.MYSQL_AUTO_IMPORT = 'false'

  const { ffmpeg, checkFfmpegSuite } = await import('../src/utils/ffmpeg.js')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) {
    t.skip('FFmpeg and FFprobe are required')
    return
  }
  const { db, schema } = await import('../src/db/index.js')
  closeDb = () => db.$client.close()
  const { setElevenLabsPrimaryKey } = await import('../src/services/elevenlabs.js')
  const { prepareShotSfx, prepareRenderedShotAudio } = await import('../src/services/shot-sfx.js')
  const { probeMedia, resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')
  const staticDir = process.env.STORAGE_PATH
  await fs.mkdir(staticDir, { recursive: true })
  const inputVideo = path.join(staticDir, 'input.mp4')
  const fixtureAudio = path.join(root, 'sfx.mp3')
  await new Promise<void>((resolve, reject) => {
    ffmpeg('color=c=blue:s=160x90:r=24').inputFormat('lavfi').duration(1).videoCodec('libx264')
      .output(inputVideo).on('end', () => resolve()).on('error', reject).run()
  })
  await new Promise<void>((resolve, reject) => {
    ffmpeg('sine=frequency=440:duration=1').inputFormat('lavfi')
      .output(fixtureAudio).on('end', () => resolve()).on('error', reject).run()
  })
  const audio = await fs.readFile(fixtureAudio)
  const timestamps = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  const episode = db.insert(schema.episodes).values({
    ...timestamps, dramaId: 1, episodeNumber: 1, title: 'Episode', audioMode: 'separate',
  }).returning().get()
  const shot = db.insert(schema.storyboards).values({
    ...timestamps, episodeId: episode.id, storyboardNumber: 1, videoUrl: 'static/input.mp4',
  }).returning().get()
  db.insert(schema.aiServiceConfigs).values({
    ...timestamps, name: 'Test vision', serviceType: 'text', provider: 'openai',
    baseUrl: 'https://api.openai.com', apiKey: 'test', model: '["test-vision"]', isActive: 1,
  }).run()
  setElevenLabsPrimaryKey('test-key')

  let renderCalls = 0
  let visualCalls = 0
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = JSON.parse(String(init?.body || '{}'))
    if (url.includes('/chat/completions')) {
      visualCalls++
      assert.equal(body.messages[0].content.filter((part: { type: string }) => part.type === 'image_url').length, 3)
      return Response.json({
        id: 'test', created: 0, model: 'test-vision',
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'Quiet indoor ambience.' } }],
      })
    }
    assert.match(url, /elevenlabs\.io\/v1\/sound-generation/)
    if (renderCalls === 0) assert.equal(body.text, 'Quiet indoor ambience.')
    else assert.match(body.text, /Footsteps on gravel/)
    assert.equal(body.model_id, 'eleven_text_to_sound_v3')
    renderCalls++
    return new Response(new Uint8Array(audio), { headers: { 'Content-Type': 'audio/mpeg' } })
  })

  assert.deepEqual(await Promise.all([prepareShotSfx(shot.id), prepareShotSfx(shot.id)]), [true, true])
  const saved = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, shot.id)).get()!
  assert.equal(saved.soundEffect, 'Quiet indoor ambience.')
  assert.ok(saved.sfxAudioUrl && saved.composedVideoUrl)
  assert.equal((await probeMedia(resolveMediaAbsPath(saved.composedVideoUrl))).hasAudio, true)
  assert.equal(await prepareShotSfx(shot.id), false)
  const unrendered = db.insert(schema.storyboards).values({
    ...timestamps, episodeId: episode.id, storyboardNumber: 2, duration: 1,
    soundEffect: 'Footsteps on gravel',
  }).returning().get()
  assert.equal(await prepareShotSfx(unrendered.id), true)
  const prepared = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, unrendered.id)).get()!
  assert.ok(prepared.sfxAudioUrl)
  assert.equal(prepared.composedVideoUrl, null)
  db.update(schema.storyboards).set({ videoUrl: 'static/input.mp4' }).where(eq(schema.storyboards.id, unrendered.id)).run()
  await prepareRenderedShotAudio(unrendered.id, 'static/input.mp4')
  const mixed = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, unrendered.id)).get()!
  assert.ok(mixed.composedVideoUrl)
  assert.equal((await probeMedia(resolveMediaAbsPath(mixed.composedVideoUrl))).hasAudio, true)
  db.update(schema.episodes).set({ audioMode: 'native' }).where(eq(schema.episodes.id, episode.id)).run()
  db.update(schema.storyboards).set({ sfxAudioUrl: null }).where(eq(schema.storyboards.id, shot.id)).run()
  assert.equal(await prepareShotSfx(shot.id), false)
  assert.equal(renderCalls, 2)
  assert.equal(visualCalls, 1)
})
