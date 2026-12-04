import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'

test('mixing and export keep the corrected lip-sync video stream', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-lipsync-mux-'))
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
  const { db, initDb, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()
  const { muxShotAudio, probeMedia, resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')
  const { mergeEpisodeVideos } = await import('../src/services/ffmpeg-merge.js')
  const { reviewRenderInputs } = await import('../src/services/render-input-review.js')

  const finish = (command: ReturnType<typeof ffmpeg>) => new Promise<void>((resolve, reject) => {
    command.on('end', () => resolve()).on('error', reject).run()
  })
  const time = new Date().toISOString()
  const timestamps = { createdAt: time, updatedAt: time }
  const drama = db.insert(schema.dramas).values({ ...timestamps, title: 'Mux test' }).returning().get()
  const episode = db.insert(schema.episodes).values({ ...timestamps, dramaId: drama.id, episodeNumber: 1, title: 'Mux test' }).returning().get()
  const raw = 'static/red.mp4'
  const corrected = 'static/blue.mp4'
  const audio = 'static/dialogue.wav'
  await fs.mkdir(process.env.STORAGE_PATH, { recursive: true })
  for (const [color, file] of [['red', raw], ['blue', corrected]]) {
    await finish(ffmpeg(`color=c=${color}:s=64x64:d=1`).inputFormat('lavfi').videoCodec('libx264').output(resolveMediaAbsPath(file)))
  }
  await finish(ffmpeg('sine=frequency=450:duration=0.8').inputFormat('lavfi').audioCodec('pcm_s16le').output(resolveMediaAbsPath(audio)))
  const shot = db.insert(schema.storyboards).values({ ...timestamps, episodeId: episode.id,
    storyboardNumber: 1, videoUrl: raw, composedVideoUrl: corrected, audioUrl: audio,
  }).returning().get()
  const byId = () => db.select().from(schema.storyboards).where(eq(schema.storyboards.id, shot.id)).get()!
  db.insert(schema.sysTask).values({ ...timestamps, type: 'video', storyboardId: shot.id, status: 'completed', localPath: raw,
    params: JSON.stringify({ drivenAudioUrl: 'static/old-dialogue.wav' }), provider: 'vastai', model: 'H3' }).run()
  db.insert(schema.sysTask).values({ ...timestamps, type: 'video', storyboardId: shot.id, status: 'completed', localPath: corrected,
    params: JSON.stringify({ workflowPreset: 'lipsync_postpass', referenceVideoUrls: [raw], drivenAudioUrl: audio }), provider: 'vastai', model: 'H3' }).run()
  db.$client.exec('ALTER TABLE storyboards DROP COLUMN lip_sync_video_url')
  initDb()
  assert.equal(byId().lipSyncVideoUrl, corrected)

  const output = await muxShotAudio(shot.id)
  assert.equal(byId().lipSyncVideoUrl, corrected)
  assert.equal(byId().composedVideoUrl, output.composed_video_url)
  assert.equal((await probeMedia(resolveMediaAbsPath(output.composed_video_url))).hasAudio, true)
  assert.deepEqual(reviewRenderInputs(byId()).reasons, [])
  assert.deepEqual(reviewRenderInputs(byId(), false).reasons, ['dialogue_audio_changed'])

  const firstFrameIsBlue = async (video: string) => {
    const still = path.join(root, `frame-${path.basename(video)}.png`)
    await finish(ffmpeg(resolveMediaAbsPath(video)).noAudio().frames(1).output(still))
    const pixel = await sharp(still).removeAlpha().extract({ left: 20, top: 20, width: 1, height: 1 }).raw().toBuffer()
    assert.ok(pixel[2] > 200 && pixel[0] < 30, `Expected blue frame, found ${pixel.join(',')}`)
  }
  await firstFrameIsBlue(output.composed_video_url)
  const mergeId = await mergeEpisodeVideos(episode.id, drama.id, [shot.id])
  const merge = () => db.select().from(schema.videoMerges).where(eq(schema.videoMerges.id, mergeId)).get()!
  for (let attempt = 0; merge().status === 'processing' && attempt < 200; attempt++) await setTimeout(20)
  assert.equal(merge().status, 'completed', merge().errorMsg ?? undefined)
  await firstFrameIsBlue(merge().mergedUrl!)
})
