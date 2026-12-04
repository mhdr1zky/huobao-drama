import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('keeps manual timing tied to the exact dialogue and imported audio', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-dialogue-timing-'))
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = path.join(root, 'static')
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
  const { default: storyboards } = await import('../src/routes/storyboards.js')
  const { shotDialogueTiming } = await import('../src/services/shot-lip-sync.js')
  const directory = path.join(root, 'static', 'audio')
  await fs.mkdir(directory, { recursive: true })
  await new Promise<void>((resolve, reject) => {
    ffmpeg('sine=frequency=450:duration=2').inputFormat('lavfi').audioCodec('pcm_s16le')
      .output(path.join(directory, 'uploaded.wav')).on('end', resolve).on('error', reject).run()
  })
  const date = new Date().toISOString()
  const timestamps = { createdAt: date, updatedAt: date }
  const episode = db.insert(schema.episodes).values({ ...timestamps, dramaId: 1, episodeNumber: 1, title: 'Episode' }).returning().get()
  const shot = db.insert(schema.storyboards).values({
    ...timestamps, episodeId: episode.id, storyboardNumber: 1,
    audioUrl: 'static/audio/uploaded.wav', dialogue: 'A: Halo.\nB: Selamat datang.',
  }).returning().get()
  const url = `/${shot.id}/dialogue-timing`
  const read = async () => (await (await storyboards.request(url)).json()).data
  const write = (version: string, timings: { startSec: number; endSec: number }[]) => storyboards.request(url, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version, timings }),
  })
  const times = [{ startSec: 0.15, endSec: 0.8 }, { startSec: 1.1, endSec: 1.85 }]
  assert.equal((await read()).timing, null)
  assert.equal((await write(date, [{ ...times[0], endSec: 2.4 }, times[1]])).status, 400)
  assert.equal((await write(date, times)).status, 200)
  assert.deepEqual((await read()).timing, { source: 'manual', timings: times })
  const persisted = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, shot.id)).get()!
  assert.deepEqual(await shotDialogueTiming(persisted.audioUrl!, persisted.dialogue!, persisted.dialogueTiming),
    { source: 'manual', timings: times })
  assert.equal((await write(date, times)).status, 409)
  db.update(schema.storyboards).set({ dialogue: 'A: Dialog diganti.\nB: Selamat datang.' })
    .where(eq(schema.storyboards.id, shot.id)).run()
  assert.equal((await read()).timing, null)
})
