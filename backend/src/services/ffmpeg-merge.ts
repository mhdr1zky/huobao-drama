/**
 * FFmpeg 多镜头拼接 — 将所有生成后的镜头视频拼接为一集
 */
import fs from 'fs'
import path from 'path'
import { v4 as uuid } from 'uuid'
import { db, getInsertId, schema } from '../db/index.js'
import { and, eq, isNull } from 'drizzle-orm'
import { now } from '../utils/response.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'
import { extractVideoPoster } from '../utils/video-poster.js'
import { ffmpeg, checkFfmpegSuite } from '../utils/ffmpeg.js'
import { DATA_ROOT, STORAGE_ROOT } from '../utils/paths.js'
import { probeMedia, resolveMediaAbsPath } from './ffmpeg-audio-mix.js'

export interface MergeAudioOptions {
  useMixedAudio?: boolean
  includeBgm?: boolean
  bgmVolume?: number
  autoDucking?: boolean
  keepVideoAudio?: boolean
  preferEpisodeVoice?: boolean
}

export interface BgmSegmentSpec {
  filePath: string
  startSec: number
  durationSec: number
}

export async function failInterruptedMerges() {
  await db.update(schema.videoMerges)
    .set({ status: 'failed', errorMsg: '服务重启中断了视频拼接，请重试' })
    .where(and(eq(schema.videoMerges.status, 'processing'), isNull(schema.videoMerges.deletedAt)))
}

function toAbsPath(relativePath: string): string {
  return resolveMediaAbsPath(relativePath)
}

/**
 * Pure helper to build FFmpeg complex filter for layering BGM segments and/or episode voiceover
 * on top of the concatenated episode video (`[0:a]`), with optional sidechain auto-ducking.
 */
export function buildEpisodeAudioMixFilter(params: {
  totalDuration: number
  bgmSegments: BgmSegmentSpec[]
  bgmVolume?: number
  autoDucking?: boolean
  keepVideoAudio?: boolean
  voiceOverPath?: string | null
  hasVoiceOverInput?: boolean
}): { filter: string; inputFiles: string[]; loopFlags: boolean[] } | null {
  const {
    totalDuration,
    bgmSegments,
    bgmVolume = 0.25,
    autoDucking = true,
    keepVideoAudio = true,
    voiceOverPath,
    hasVoiceOverInput = false,
  } = params

  const hasBgm = bgmSegments.length > 0
  const hasVoice = Boolean(voiceOverPath && hasVoiceOverInput)
  if (!hasBgm && !hasVoice && keepVideoAudio) return null

  const inputFiles: string[] = []
  const loopFlags: boolean[] = []
  const filters: string[] = []

  // Input 0 is the concatenated video
  if (keepVideoAudio) {
    filters.push(`[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[base_a]`)
  } else {
    filters.push(`anullsrc=r=48000:cl=stereo:d=${totalDuration.toFixed(3)}[base_a]`)
  }

  let dialogueLabel = '[base_a]'
  if (hasVoice && voiceOverPath) {
    const voiceIdx = inputFiles.length + 1
    inputFiles.push(voiceOverPath)
    loopFlags.push(false)
    filters.push(
      `[${voiceIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${totalDuration.toFixed(3)},atrim=0:${totalDuration.toFixed(3)}[ep_voice]`,
    )
    filters.push(`[base_a][ep_voice]amix=inputs=2:duration=first:normalize=0[dlg_mix]`)
    dialogueLabel = '[dlg_mix]'
  }

  if (!hasBgm) {
    filters.push(`${dialogueLabel}loudnorm=I=-16:TP=-1.5:LRA=11[aout]`)
    return { filter: filters.join(';'), inputFiles, loopFlags }
  }

  const bgmLabels: string[] = []
  bgmSegments.forEach((seg, i) => {
    const idx = inputFiles.length + 1
    inputFiles.push(seg.filePath)
    loopFlags.push(true)
    const dur = Math.max(0.5, seg.durationSec)
    const fadeOutStart = Math.max(0, dur - 1.5)
    const delayMs = Math.max(0, Math.round(seg.startSec * 1000))
    const label = `[bgm_${i}]`
    filters.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${dur.toFixed(3)},afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.5,adelay=${delayMs}|${delayMs},volume=${bgmVolume}${label}`,
    )
    bgmLabels.push(label)
  })

  let bgmCombinedLabel = bgmLabels[0]
  if (bgmLabels.length > 1) {
    filters.push(`${bgmLabels.join('')}amix=inputs=${bgmLabels.length}:duration=longest:normalize=0,apad=whole_dur=${totalDuration.toFixed(3)},atrim=0:${totalDuration.toFixed(3)}[bgm_all]`)
    bgmCombinedLabel = '[bgm_all]'
  } else {
    filters.push(`${bgmCombinedLabel}apad=whole_dur=${totalDuration.toFixed(3)},atrim=0:${totalDuration.toFixed(3)}[bgm_all]`)
    bgmCombinedLabel = '[bgm_all]'
  }

  if (autoDucking && (keepVideoAudio || hasVoice)) {
    filters.push(`${dialogueLabel}asplit=2[dlg_main][dlg_sc]`)
    filters.push(`${bgmCombinedLabel}[dlg_sc]sidechaincompress=threshold=0.03:ratio=4:attack=150:release=500[bgm_ducked]`)
    filters.push(`[dlg_main][bgm_ducked]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`)
  } else {
    filters.push(`${dialogueLabel}${bgmCombinedLabel}amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`)
  }

  return { filter: filters.join(';'), inputFiles, loopFlags }
}

/**
 * 拼接一集的镜头视频。
 * 优先使用已混音产物 (composedVideoUrl)，或回退到视频生成产物 (videoUrl)。
 * 传入 storyboardIds 时只拼接所选镜头（仍按镜号顺序）。
 */
export async function mergeEpisodeVideos(
  episodeId: number,
  dramaId: number,
  storyboardIds?: number[],
  audioOptions: MergeAudioOptions = {},
): Promise<number> {
  const useMixedAudio = audioOptions.useMixedAudio ?? true
  let storyboards = await db.select().from(schema.storyboards)
    .where(eq(schema.storyboards.episodeId, episodeId))
    .orderBy(schema.storyboards.storyboardNumber)

  if (storyboardIds?.length) {
    const allow = new Set(storyboardIds.map(Number))
    storyboards = storyboards.filter(sb => allow.has(sb.id))
  }

  // 允许部分拼接:按镜号顺序拼接已生成的镜头,未生成的跳过
  const clips = storyboards
    .map(sb => ({
      sb,
      url: useMixedAudio
        ? (sb.composedVideoUrl || sb.videoUrl)
        : (sb.videoUrl || sb.composedVideoUrl),
    }))
    .filter(c => Boolean(c.url)) as { sb: typeof storyboards[number]; url: string }[]

  if (clips.length === 0) throw new Error('所选镜头还没有可拼接的视频')

  // 拼接前探测 ffmpeg：二进制损坏时 fluent-ffmpeg 的同步 EFTYPE 会崩掉整个进程，
  // 这里提前拦截并给出可操作的修复指引（路由层会作为 400 返回前端）
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) {
    throw new Error('本机 ffmpeg 不可用，无法拼接视频（常见于 node_modules 跨平台拷贝或 ffmpeg-static 下载损坏）。请删除 node_modules 后在本机重新 npm install，或设置 FFMPEG_BIN 指向有效的 ffmpeg 可执行文件后重启服务')
  }

  // 校验视频文件真实存在:DB 里的 video_url 可能指向已被清理的文件,
  // 直接拼会得到 ffmpeg 的 "No such file or directory" 晦涩报错
  const missing = clips.filter(c => !fs.existsSync(toAbsPath(c.url)))
  if (missing.length > 0) {
    const nums = missing.map(c => `S${c.sb.storyboardNumber}`).join('、')
    throw new Error(`镜头 ${nums} 的视频文件已丢失（本地文件不存在），请重新生成这些镜头的视频，或在拼接时取消勾选`)
  }

  const videos = clips.map(c => c.url)

  logTaskStart('MergeTask', 'episode-merge', { episodeId, dramaId, clips: videos.length })

  // 创建 merge 记录
  const ts = now()
  const res = await db.insert(schema.videoMerges).values({
    episodeId,
    dramaId,
    title: `Episode ${episodeId} Merge`,
    provider: 'ffmpeg',
    model: 'ffmpeg-concat-h264-aac',
    status: 'processing',
    scenes: JSON.stringify(videos),
    createdAt: ts,
  })
  const mergeId = getInsertId(res)

  // 异步执行
  doMerge(mergeId, episodeId, videos, audioOptions).catch(async err => {
    logTaskError('MergeTask', 'episode-merge', { mergeId, episodeId, error: err.message })
    console.error(`[Merge] Failed:`, err)
    await db.update(schema.videoMerges)
      .set({ status: 'failed', errorMsg: err.message })
      .where(eq(schema.videoMerges.id, mergeId))
  })

  return mergeId
}

async function normalizeClipForConcat(inputAbs: string, outputAbs: string, targetW: number, targetH: number): Promise<number> {
  const info = await probeMedia(inputAbs)
  await new Promise<void>((resolve, reject) => {
    const cmd = ffmpeg().input(inputAbs)
    if (!info.hasAudio) {
      cmd.complexFilter('anullsrc=r=48000:cl=stereo[silence]')
    }
    const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24,format=yuv420p`
    const opts = [
      '-vf', vf,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-c:a', 'aac',
      '-ar', '48000',
      '-ac', '2',
      '-b:a', '192k',
      '-shortest',
    ]
    opts.push('-map', '0:v:0', '-map', info.hasAudio ? '0:a:0' : '[silence]')
    cmd.outputOptions(opts)
      .output(outputAbs)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
  const outInfo = await probeMedia(outputAbs)
  return outInfo.duration || info.duration || 0
}

function buildBgmSegmentsFromEpisode(
  episode: typeof schema.episodes.$inferSelect | undefined,
  clipTimings: { startSec: number; endSec: number }[],
  totalDuration: number,
): BgmSegmentSpec[] {
  if (!episode || totalDuration <= 0) return []
  const segments: BgmSegmentSpec[] = []

  // Multi-phase BGM tracks (e.g. Fase 1, Fase 2, Fase 3)
  if (episode.bgmTracks) {
    try {
      const parsed = JSON.parse(episode.bgmTracks) as Record<string, { url?: string }>
      const entries = Object.entries(parsed)
        .filter(([, v]) => v?.url)
        .sort(([a], [b]) => Number(a) - Number(b))
      if (entries.length > 0) {
        const count = entries.length
        entries.forEach(([, track], i) => {
          const fileAbs = toAbsPath(track.url!)
          if (!fs.existsSync(fileAbs)) return
          const startIdx = Math.floor((i * clipTimings.length) / count)
          const endIdx = Math.min(clipTimings.length - 1, Math.floor(((i + 1) * clipTimings.length) / count) - 1)
          const startSec = clipTimings[startIdx]?.startSec ?? (i * totalDuration) / count
          const endSec = i === count - 1
            ? totalDuration
            : (clipTimings[Math.max(startIdx, endIdx)]?.endSec ?? ((i + 1) * totalDuration) / count)
          const durationSec = Math.max(0.5, endSec - startSec)
          segments.push({ filePath: fileAbs, startSec, durationSec })
        })
        if (segments.length > 0) return segments
      }
    } catch { /* fallback to single bgmAudioUrl */ }
  }

  if (episode.bgmAudioUrl) {
    const fileAbs = toAbsPath(episode.bgmAudioUrl)
    if (fs.existsSync(fileAbs)) {
      segments.push({ filePath: fileAbs, startSec: 0, durationSec: totalDuration })
    }
  }
  return segments
}

async function doMerge(mergeId: number, episodeId: number, videos: string[], audioOptions: MergeAudioOptions = {}) {
  const tempDir = path.join(STORAGE_ROOT, 'temp', `merge-${mergeId}-${uuid().slice(0, 8)}`)
  fs.mkdirSync(tempDir, { recursive: true })
  const listPath = path.join(tempDir, 'concat.txt')

  const outputDir = path.join(STORAGE_ROOT, 'merged')
  fs.mkdirSync(outputDir, { recursive: true })
  const outputFilename = `${uuid()}.mp4`
  const outputPath = path.join(outputDir, outputFilename)

  try {
    // 1. Determine target resolution from the first clip
    const firstInfo = await probeMedia(toAbsPath(videos[0]))
    const targetW = firstInfo.width && firstInfo.width > 0 ? firstInfo.width : 720
    const targetH = firstInfo.height && firstInfo.height > 0 ? firstInfo.height : 1280

    // 2. Normalize all clips so every clip has uniform video & 48kHz stereo audio
    const normFiles: string[] = []
    const clipTimings: { startSec: number; endSec: number }[] = []
    let cursor = 0
    for (let i = 0; i < videos.length; i++) {
      const normPath = path.join(tempDir, `norm_${i}.mp4`)
      const dur = await normalizeClipForConcat(toAbsPath(videos[i]), normPath, targetW, targetH)
      normFiles.push(normPath)
      clipTimings.push({ startSec: cursor, endSec: cursor + dur })
      cursor += dur
    }

    const listContent = normFiles
      .map(v => `file '${v.replace(/'/g, "'\\''")}'`)
      .join('\n')
    fs.writeFileSync(listPath, listContent, 'utf-8')

    const concatPath = path.join(tempDir, 'concat_raw.mp4')
    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(listPath)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .outputOptions([
          '-fflags', '+genpts',
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-ar', '48000',
          '-b:a', '192k',
          '-movflags', '+faststart',
        ])
        .output(concatPath)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run()
    })

    const totalDuration = await getVideoDurationExact(concatPath) || cursor
    const [episode] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))

    const includeBgm = audioOptions.includeBgm ?? true
    const bgmSegments = includeBgm ? buildBgmSegmentsFromEpisode(episode, clipTimings, totalDuration) : []
    const voiceOverAbs = (audioOptions.preferEpisodeVoice && episode?.voiceAudioUrl)
      ? toAbsPath(episode.voiceAudioUrl)
      : null
    const validVoiceOver = voiceOverAbs && fs.existsSync(voiceOverAbs) ? voiceOverAbs : null

    const mixPlan = buildEpisodeAudioMixFilter({
      totalDuration,
      bgmSegments,
      bgmVolume: audioOptions.bgmVolume ?? 0.25,
      autoDucking: audioOptions.autoDucking ?? true,
      keepVideoAudio: audioOptions.keepVideoAudio ?? true,
      voiceOverPath: validVoiceOver,
      hasVoiceOverInput: Boolean(validVoiceOver),
    })

    if (mixPlan) {
      await new Promise<void>((resolve, reject) => {
        const cmd = ffmpeg().input(concatPath)
        mixPlan.inputFiles.forEach((file, idx) => {
          cmd.input(file)
          if (mixPlan.loopFlags[idx]) {
            cmd.inputOptions(['-stream_loop', '-1'])
          }
        })
        cmd.complexFilter(mixPlan.filter)
          .outputOptions([
            '-map', '0:v:0',
            '-map', '[aout]',
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-ar', '48000',
            '-b:a', '192k',
            '-movflags', '+faststart',
          ])
          .output(outputPath)
          .on('end', () => resolve())
          .on('error', (err) => reject(err))
          .run()
      })
    } else {
      fs.renameSync(concatPath, outputPath)
    }

    const duration = Math.round(totalDuration)
    const mergedRelative = `static/merged/${outputFilename}`

    // 成片海报帧（导出页封面用）
    await extractVideoPoster(mergedRelative)

    // 更新 merge 记录
    await db.update(schema.videoMerges)
      .set({ status: 'completed', mergedUrl: mergedRelative, duration, completedAt: now() })
      .where(eq(schema.videoMerges.id, mergeId))

    // 更新 episode
    await db.update(schema.episodes)
      .set({ videoUrl: mergedRelative, updatedAt: now() })
      .where(eq(schema.episodes.id, episodeId))

    logTaskSuccess('MergeTask', 'episode-merge', {
      mergeId,
      episodeId,
      output: mergedRelative,
      duration,
      clips: videos.length,
      bgmSegments: bgmSegments.length,
    })
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

function getVideoDurationExact(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) { resolve(0); return }
      resolve(Number(metadata.format.duration || 0))
    })
  })
}
