import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('portrait 9:16 dracin canvas resolution, full-bleed cover merge, subtitles, and image sizes', { timeout: 45_000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-portrait-dracin-'))
  const storage = path.join(root, 'static')
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = storage
  process.env.MYSQL_AUTO_IMPORT = 'false'

  let close: (() => void) | undefined
  t.after(async () => {
    close?.()
    await fs.rm(root, { recursive: true, force: true })
  })

  const { db, schema } = await import('../src/db/index.js')
  close = () => db.$client.close()

  const {
    resolveMergeCanvas,
    buildNormalizeVideoFilter,
    mergeEpisodeVideos,
  } = await import('../src/services/ffmpeg-merge.js')
  const { episodeSubtitlesAss } = await import('../src/services/episode-subtitles.js')
  const { aspectRatioToImageSize } = await import('../src/services/generation.js')
  const { probeMedia, resolveMediaAbsPath } = await import('../src/services/ffmpeg-audio-mix.js')
  const { checkFfmpegSuite, ffmpeg } = await import('../src/utils/ffmpeg.js')

  // 1. aspectRatioToImageSize mapping
  assert.equal(aspectRatioToImageSize('9:16'), '1080x1920')
  assert.equal(aspectRatioToImageSize('16:9'), '1920x1080')
  assert.equal(aspectRatioToImageSize('1:1'), '1024x1024')
  assert.equal(aspectRatioToImageSize('3:4'), '1080x1440')
  assert.equal(aspectRatioToImageSize('4:3'), '1440x1080')
  assert.equal(aspectRatioToImageSize(undefined), '1080x1920')

  // 2. resolveMergeCanvas for 9:16 tiers, high-res preservation, and adaptive mode
  assert.deepEqual(resolveMergeCanvas([{ width: 1280, height: 720 }], { aspectRatio: '9:16', resolution: '480p' }), {
    width: 480,
    height: 854,
    enforceRatio: true,
  })
  assert.deepEqual(resolveMergeCanvas([{ width: 1280, height: 720 }], { aspectRatio: '9:16', resolution: '720p' }), {
    width: 720,
    height: 1280,
    enforceRatio: true,
  })
  assert.deepEqual(resolveMergeCanvas([{ width: 1280, height: 720 }], { aspectRatio: '9:16', resolution: '1080p' }), {
    width: 1080,
    height: 1920,
    enforceRatio: true,
  })
  assert.deepEqual(
    resolveMergeCanvas([{ width: 1080, height: 1920 }], { aspectRatio: '9:16', resolution: '720p', frameRate: 60 }),
    { width: 1080, height: 1920, enforceRatio: true },
  )
  assert.deepEqual(
    resolveMergeCanvas([{ width: 64, height: 64 }, { width: 128, height: 128 }], { aspectRatio: 'adaptive', frameRate: 60 }),
    { width: 128, height: 128, enforceRatio: false },
  )

  // 3. buildNormalizeVideoFilter cover vs contain
  const coverFilter = buildNormalizeVideoFilter(720, 1280, 24, 48, 'cover')
  assert.match(coverFilter, /force_original_aspect_ratio=increase/)
  assert.match(coverFilter, /crop=720:1280/)
  assert.doesNotMatch(coverFilter, /\bpad=/)

  const containFilter = buildNormalizeVideoFilter(720, 1280, 24, 48, 'contain')
  assert.match(containFilter, /force_original_aspect_ratio=decrease/)
  assert.match(containFilter, /\bpad=720:1280/)
  assert.doesNotMatch(containFilter, /\bcrop=/)

  // 4. episodeSubtitlesAss mobile-safe margins & outline scaling
  const ass720 = episodeSubtitlesAss([{ startMs: 0, endMs: 1200, text: 'Halo dunia dracin' }], 720, 1280)
  assert.match(ass720, /PlayResX: 720/)
  assert.match(ass720, /PlayResY: 1280/)
  // fontSize = round(720 * 0.05) = 36 -> outline = round(36/16) = 2, shadow = 1, marginH = round(720*0.08) = 58, marginV = round(1280*0.22) = 282
  assert.match(ass720, /Style: Default,Arial,36,&H00FFFFFF,&H00FFFFFF,&H00181818,&H64000000,-1,0,0,0,100,100,0,0,1,2,1,2,58,58,282,1/)

  const ass1080 = episodeSubtitlesAss([{ startMs: 0, endMs: 1200, text: 'Sub 1080p' }], 1080, 1920)
  assert.match(ass1080, /PlayResX: 1080/)
  assert.match(ass1080, /PlayResY: 1920/)
  // fontSize = 54 -> outline = 3, shadow = 2, marginH = 86, marginV = 422
  assert.match(ass1080, /Style: Default,Arial,54,&H00FFFFFF,&H00FFFFFF,&H00181818,&H64000000,-1,0,0,0,100,100,0,0,1,3,2,2,86,86,422,1/)

  // 5. End-to-end FFmpeg merge: landscape 16:9 red clip + portrait 9:16 blue clip -> full-bleed 720x1280 portrait
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) return t.skip('FFmpeg and FFprobe are required')

  const finish = (command: ReturnType<typeof ffmpeg>) => new Promise<void>((resolve, reject) => {
    command.on('end', () => resolve()).on('error', reject).run()
  })
  const waitForMerge = async (id: number) => {
    const read = () => db.select().from(schema.videoMerges).where(eq(schema.videoMerges.id, id)).get()!
    for (let attempt = 0; read().status === 'processing' && attempt < 500; attempt++) await setTimeout(20)
    return read()
  }

  const time = new Date().toISOString()
  const dates = { createdAt: time, updatedAt: time }
  const drama = db.insert(schema.dramas).values({ ...dates, title: 'Dracin Vertical' }).returning().get()
  assert.equal(drama.aspectRatio, '9:16')

  const episode = db.insert(schema.episodes).values({
    ...dates,
    dramaId: drama.id,
    title: 'Ep 1',
    episodeNumber: 1,
    resolution: '720p',
  }).returning().get()

  await fs.mkdir(path.join(storage, 'uploads'), { recursive: true })
  const landscapeRed = 'static/red-landscape.mp4'
  const portraitBlue = 'static/blue-portrait.mp4'
  await finish(ffmpeg('color=c=red:s=320x180:r=24:d=1').inputFormat('lavfi').videoCodec('libx264').output(resolveMediaAbsPath(landscapeRed)))
  await finish(ffmpeg('color=c=blue:s=180x320:r=24:d=1').inputFormat('lavfi').videoCodec('libx264').output(resolveMediaAbsPath(portraitBlue)))

  db.insert(schema.storyboards).values([
    { ...dates, episodeId: episode.id, storyboardNumber: 1, videoUrl: landscapeRed },
    { ...dates, episodeId: episode.id, storyboardNumber: 2, videoUrl: portraitBlue },
  ]).run()

  const mergeId = await mergeEpisodeVideos(episode.id, drama.id)
  const mergeRecord = await waitForMerge(mergeId)
  assert.equal(mergeRecord.status, 'completed', mergeRecord.errorMsg ?? undefined)

  const outAbs = resolveMediaAbsPath(mergeRecord.mergedUrl!)
  const probed = await probeMedia(outAbs)
  assert.equal(probed.width, 720)
  assert.equal(probed.height, 1280)

  // Extract frame from clip 1 (t=0.25s) and verify top-center pixel is red (no black letterbox bars)
  const framePng = path.join(root, 'top-frame.png')
  await finish(ffmpeg(outAbs).setStartTime(0.25).frames(1).output(framePng))
  const { default: sharp } = await import('sharp')
  const { data: rgb, info } = await sharp(framePng).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.equal(info.width, 720)
  assert.equal(info.height, 1280)
  const idx = (10 * info.width + 360) * 3
  const [r, g, b] = [rgb[idx], rgb[idx + 1], rgb[idx + 2]]
  assert.ok(r > 180 && g < 60 && b < 60, `Expected red full-bleed top pixel without black bars, got rgb(${r},${g},${b})`)
})
