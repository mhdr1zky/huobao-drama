import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('keeps short audio from ending a shot early and uses the locked timeline for export', { timeout: 45_000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-export-sync-'))
  const storage = path.join(root, 'static')
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = storage
  process.env.MYSQL_AUTO_IMPORT = 'false'
  let close: (() => void) | undefined
  t.after(async () => { close?.(); await fs.rm(root, { recursive: true, force: true }) })
  const { checkFfmpegSuite, ffmpeg } = await import('../src/utils/ffmpeg.js')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) return t.skip('FFmpeg and FFprobe are required')
  const { db, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()
  const { mergeEpisodeVideos } = await import('../src/services/ffmpeg-merge.js')
  const { episodeAudioState, lockEpisodeAudio } = await import('../src/services/episode-audio.js')
  const { probeMedia, resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')

  const finish = (command: ReturnType<typeof ffmpeg>) => new Promise<void>((resolve, reject) => {
    command.on('end', () => resolve()).on('error', reject).run()
  })
  const waitForMerge = async (id: number) => {
    const read = () => db.select().from(schema.videoMerges).where(eq(schema.videoMerges.id, id)).get()!
    for (let attempt = 0; read().status === 'processing' && attempt < 500; attempt++) await setTimeout(20)
    return read()
  }
  const awaitMerge = async (id: number) => {
    const result = await waitForMerge(id)
    assert.equal(result.status, 'completed', result.errorMsg ?? undefined)
    return resolveMediaAbsPath(result.mergedUrl!)
  }
  const time = new Date().toISOString()
  const dates = { createdAt: time, updatedAt: time }
  const drama = db.insert(schema.dramas).values({ ...dates, title: 'Episode export', aspectRatio: 'adaptive' }).returning().get()
  const episode = db.insert(schema.episodes).values({ ...dates, dramaId: drama.id, title: 'Episode 1', episodeNumber: 1 }).returning().get()
  const firstVideo = 'static/first.mp4'
  const secondVideo = 'static/second.mp4'
  await fs.mkdir(path.join(storage, 'uploads'), { recursive: true })
  await finish(ffmpeg('color=c=red:s=64x64:r=24:d=2').inputFormat('lavfi')
    .input('sine=frequency=440:duration=0.40').inputFormat('lavfi').inputOptions('-itsoffset 0.25')
    .videoCodec('libx264').audioCodec('aac').output(resolveMediaAbsPath(firstVideo)))
  await finish(ffmpeg('color=c=blue:s=128x128:r=60:d=2').inputFormat('lavfi')
    .videoCodec('libx264').output(resolveMediaAbsPath(secondVideo)))
  const [a, b] = db.insert(schema.storyboards).values([
    { ...dates, episodeId: episode.id, storyboardNumber: 1, videoUrl: firstVideo, dialogue: 'A: Halo.' },
    { ...dates, episodeId: episode.id, storyboardNumber: 2, videoUrl: secondVideo, dialogue: 'B: Baik.' },
  ]).returning().all()

  const legacyFile = await awaitMerge(await mergeEpisodeVideos(episode.id, drama.id))
  const legacy = await probeMedia(legacyFile)
  assert.ok(Math.abs(legacy.videoDuration! - 4) < 0.01, `Unexpected legacy video length ${legacy.videoDuration}`)
  const rms = async (video: string, startSec: number, name: string) => {
    const pcm = path.join(root, `${name}.pcm`)
    await finish(ffmpeg(video).noVideo().setStartTime(startSec).setDuration(0.15).audioChannels(1).audioCodec('pcm_s16le').format('s16le').output(pcm))
    const audio = await fs.readFile(pcm)
    let energy = 0
    for (let offset = 0; offset + 1 < audio.length; offset += 2) energy += audio.readInt16LE(offset) ** 2
    return Math.sqrt(energy / (audio.length / 2))
  }
  assert.ok(await rms(legacyFile, 0, 'leading-silence') < 20, 'Silence before the audio stream should be retained.')
  assert.ok(await rms(legacyFile, 0.36, 'delayed-tone') > 100, 'The embedded track should play after its original delay.')

  const wav = `static/uploads/${randomUUID()}.wav`
  await finish(ffmpeg('sine=frequency=800:duration=3:sample_rate=48000').inputFormat('lavfi').output(resolveMediaAbsPath(wav)))

  db.update(schema.episodes).set({ audioMode: 'native', bgmAudioUrl: wav }).where(eq(schema.episodes.id, episode.id)).run()
  db.update(schema.storyboards).set({ composedVideoUrl: secondVideo }).where(eq(schema.storyboards.id, a.id)).run()
  const native = await awaitMerge(await mergeEpisodeVideos(episode.id, drama.id, [a.id], {
    useMixedAudio: true, includeBgm: true, keepVideoAudio: false,
  }))
  assert.ok(await rms(native, 0, 'native-leading-silence') < 20, 'Native export should skip the episode music track.')
  assert.ok(await rms(native, 0.36, 'native-tone') > 100, 'Native export should use the embedded track from the original clip.')
  const silentDialogue = await waitForMerge(await mergeEpisodeVideos(episode.id, drama.id, [b.id]))
  assert.equal(silentDialogue.status, 'failed')
  assert.match(silentDialogue.errorMsg ?? '', /Shot 2 memiliki dialog, tetapi klip tidak memiliki jalur audio/)
  db.update(schema.storyboards).set({ composedVideoUrl: null }).where(eq(schema.storyboards.id, a.id)).run()
  db.update(schema.episodes).set({ audioMode: 'separate', bgmAudioUrl: null }).where(eq(schema.episodes.id, episode.id)).run()

  const locked = await lockEpisodeAudio(episode.id, { version: episodeAudioState(episode.id).version, audioUrl: wav, audioName: 'take.wav', shots: [
    { shotId: a.id, startMs: 0, endMs: 1320, turns: [{ startMs: 200, endMs: 1000 }] },
    { shotId: b.id, startMs: 1320, endMs: 3000, turns: [{ startMs: 1500, endMs: 2800 }] },
  ] })
  await assert.rejects(mergeEpisodeVideos(episode.id, drama.id), /WAV terkunci/)
  for (const slice of locked.revision!.timeline) {
    db.insert(schema.sysTask).values({ ...dates, type: 'video', status: 'completed', storyboardId: slice.shotId,
      localPath: slice.shotId === a.id ? firstVideo : secondVideo, params: JSON.stringify({ dialogueAudioVersion: slice.audioUrl }),
    }).run()
  }
  const output = await awaitMerge(await mergeEpisodeVideos(episode.id, drama.id))
  const exact = await probeMedia(output)
  assert.ok(Math.abs(exact.videoDuration! - 3) < 0.01, `Unexpected locked video length ${exact.videoDuration}`)
  assert.ok(await rms(output, 2.5, 'end-of-merge') > 100, 'The locked dialogue should replace the silent original track.')
  const captioned = await awaitMerge(await mergeEpisodeVideos(episode.id, drama.id, undefined, { includeSubtitles: true }))
  const frame = async (video: string, file: string) => {
    const image = path.join(root, file)
    await finish(ffmpeg(video).setStartTime(0.5).frames(1).output(image))
    return fs.readFile(image)
  }
  assert.notDeepEqual(await frame(captioned, 'caption.png'), await frame(output, 'plain.png'))
  assert.ok(Math.abs((await probeMedia(captioned)).videoDuration! - 3) < 0.01)
  const processed = await awaitMerge(await mergeEpisodeVideos(episode.id, drama.id, undefined, { includeSubtitles: true, frameRate: 60 }))
  assert.equal((await probeMedia(processed)).width, 128)
  const frameRate = await new Promise<string | undefined>((resolve, reject) => {
    ffmpeg.ffprobe(processed, (error, info) => {
      if (error) reject(error)
      else resolve(info.streams.find(stream => stream.codec_type === 'video')?.r_frame_rate)
    })
  })
  assert.equal(frameRate, '60/1')
})
