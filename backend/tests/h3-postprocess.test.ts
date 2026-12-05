import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { eq } from 'drizzle-orm'
import { dlssChunks, faceRefineGraph, rifeChunks } from '../src/services/h3-post-workflows.js'

test('post-processing uses overlap for RIFE and preserves the exact 60 fps timeline', async () => {
  const timeline = rifeChunks(102)
  assert.deepEqual(timeline.map(part => [part.start, part.count, part.outputFrames]), [
    [0, 51, 125], [50, 51, 125], [100, 2, 5],
  ])
  assert.deepEqual(dlssChunks(255).map(part => part.count), [100, 100, 55])
  const face = await faceRefineGraph('input.mp4', 'face.png', 'candidate', 42, 60)
  assert.equal(face['1'].class_type, 'VHS_LoadVideo')
  assert.equal(face['16'].inputs.denoise, 0.4)
  assert.deepEqual(face['2'].inputs.identity_reference, ['6', 0])
  assert.equal(face['23'].inputs.frame_rate, 60)
})

test('runs FaceRefine, RIFE, DLSS and preserves the source until the candidate is applied', { timeout: 55_000 }, async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-postprocess-'))
  process.env.HUOBAO_DATA_DIR = base
  process.env.STORAGE_PATH = path.join(base, 'static')
  process.env.SQLITE_PATH = path.join(base, 'test.sqlite3')
  process.env.MYSQL_AUTO_IMPORT = 'false'
  let close: (() => void) | undefined
  t.after(async () => { close?.(); await fs.rm(base, { recursive: true, force: true }) })
  const { checkFfmpegSuite, ffmpeg } = await import('../src/utils/ffmpeg.js')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) return t.skip('FFmpeg dan FFprobe diperlukan')
  const { db, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()
  const { startShotPostprocess, shotPostHistory, applyShotPostprocess } = await import('../src/services/h3-postprocess.js')
  const dates = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  const config = db.insert(schema.aiServiceConfigs).values({
    ...dates, name: 'Fixture ComfyUI', serviceType: 'video', provider: 'runpod',
    baseUrl: 'https://comfy.fixture.test', model: '["runpod-comfyui"]', apiKey: '',
  }).returning().get()
  const drama = db.insert(schema.dramas).values({ ...dates, title: 'Drama fixture' }).returning().get()
  const episode = db.insert(schema.episodes).values({ ...dates, title: 'Episode', dramaId: drama.id,
    episodeNumber: 1, videoConfigId: config.id }).returning().get()
  const directory = path.join(base, 'static', 'videos')
  await fs.mkdir(directory, { recursive: true })
  const make = (name: string, fps: number, size: number, sound = false) => new Promise<void>((resolve, reject) => {
    const command = ffmpeg(`color=c=red:s=${size}x${size}:r=${fps}:d=1`).inputFormat('lavfi')
    if (sound) command.input('sine=frequency=500:duration=1').inputFormat('lavfi').audioCodec('aac')
    command.videoCodec('libx264').output(path.join(directory, name)).on('end', () => resolve()).on('error', reject).run()
  })
  await make('raw.mp4', 24, 64, true)
  await make('rife.mp4', 60, 64)
  await make('dlss.mp4', 60, 128)
  await fs.writeFile(path.join(directory, 'face.png'), 'mock face')
  const original = 'static/videos/raw.mp4'
  const shot = db.insert(schema.storyboards).values({ ...dates, episodeId: episode.id,
    storyboardNumber: 1, videoUrl: original, audioUrl: 'static/audio/original.wav' }).returning().get()
  const actor = db.insert(schema.characters).values({ ...dates, dramaId: drama.id, name: 'A',
    faceImageUrl: 'static/videos/face.png' }).returning().get()
  db.insert(schema.storyboardCharacters).values({ storyboardId: shot.id, characterId: actor.id }).run()
  db.insert(schema.sysTask).values({ ...dates, type: 'video', status: 'completed', storyboardId: shot.id, localPath: original,
    params: JSON.stringify({ dialogueAudioVersion: shot.audioUrl }) }).run()
  const graphStages: string[] = []
  let uploadCount = 0
  t.mock.method(globalThis, 'fetch', async (input: string, options?: RequestInit) => {
    const url = new URL(input)
    if (url.pathname.startsWith('/object_info/')) return Response.json({ [decodeURIComponent(url.pathname.slice(13))]: {} })
    if (url.pathname === '/upload/image') return Response.json({ name: `input-${++uploadCount}` })
    if (url.pathname === '/prompt') {
      const graph = JSON.parse(String(options?.body)).prompt
      const stage = graph['5']?.class_type === 'RH_DLSS5Enhance' ? 'dlss'
        : graph['2']?.class_type === 'RIFE VFI' ? 'rife' : 'raw'
      graphStages.push(stage)
      return Response.json({ prompt_id: stage })
    }
    if (url.pathname.startsWith('/history/')) {
      const stage = url.pathname.split('/').at(-1)!
      return Response.json({ [stage]: { status: { status_str: 'success' }, outputs: {
        '6': { gifs: [{ filename: `${stage}.mp4`, type: 'output' }] },
      } } })
    }
    if (url.pathname === '/view') {
      return new Response(new Uint8Array(await fs.readFile(path.join(directory, url.searchParams.get('filename')!))))
    }
    throw new Error(`Unexpected mock URL ${url.pathname}`)
  })
  const id = await startShotPostprocess(shot, { faceIds: [actor.id], upscale: true })
  const readJob = () => shotPostHistory(shot.id).find(job => job.id === id)!
  for (let i = 0; i < 150 && readJob().status === 'processing'; i++) await setTimeout(250)
  const result = readJob()
  assert.equal(result.status, 'completed', result.error ?? undefined)
  assert.deepEqual(graphStages, ['raw', 'rife', 'dlss'])
  const current = () => db.select().from(schema.storyboards).where(eq(schema.storyboards.id, shot.id)).get()!
  assert.equal(current().composedVideoUrl, null)
  db.update(schema.storyboards).set({ audioUrl: 'static/audio/changed.wav' }).where(eq(schema.storyboards.id, shot.id)).run()
  assert.throws(() => applyShotPostprocess(shot.id, id), /Audio Induk berubah/)
  db.update(schema.storyboards).set({ audioUrl: shot.audioUrl }).where(eq(schema.storyboards.id, shot.id)).run()
  applyShotPostprocess(shot.id, id)
  assert.equal(current().composedVideoUrl, result.video)
  assert.equal(current().videoUrl, original)
  const rendered = await new Promise<any>((resolve, reject) => {
    ffmpeg.ffprobe(path.join(base, result.video!), (error, info) => error ? reject(error) : resolve(info))
  })
  assert.equal(rendered.streams.find((stream: { codec_type: string }) => stream.codec_type === 'video').width, 128)
  assert.ok(rendered.streams.some((stream: { codec_type: string }) => stream.codec_type === 'audio'))
  const { default: router } = await import('../src/routes/storyboards.js')
  const reviewPath = `/${shot.id}/lipsync-review`
  const badUpload = await router.request(reviewPath, { method: 'POST', body: new FormData() })
  assert.equal(badUpload.status, 400)
  const form = new FormData()
  form.set('audio', new Blob(['test'], { type: 'audio/wav' }), 'voice.wav')
  const noSpeaker = await router.request(reviewPath, { method: 'POST', body: form })
  assert.match((await noSpeaker.json()).message, /satu penutur/)
  db.update(schema.storyboards).set({ dialogue: 'A: Halo.' }).where(eq(schema.storyboards.id, shot.id)).run()
  process.env.HUOBAO_LIPSYNC_MODEL = path.join(base, 'missing-model.task')
  const noModel = await router.request(reviewPath, { method: 'POST', body: form })
  assert.match((await noModel.json()).message, /Model MediaPipe belum tersedia/)
})
