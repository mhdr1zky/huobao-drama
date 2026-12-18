import { checkTake } from '../../../shared/native-scene.mjs'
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
import { verifyRenderInputs } from './render-input-review.js'
import { AUDIO_MASTER_BGM_NAME, getEpisodeAudioRevision, matchesLockedShot } from './episode-audio.js'
import { isNoMusicCue } from '../../../shared/video-audio.mjs'
import { episodeSubtitlesAss, shotSubtitleCues } from './episode-subtitles.js'
import { getComfyVideoSize } from './comfyui-client.js'

export interface MergeAudioOptions {
  useMixedAudio?: boolean
  includeBgm?: boolean
  bgmVolume?: number
  autoDucking?: boolean
  keepVideoAudio?: boolean
  reviewedRenderToken?: string
  includeSubtitles?: boolean
  frameRate?: 24 | 60
  aspectRatio?: string
  fitMode?: 'cover' | 'contain'
}

export interface BgmSegmentSpec {
  filePath: string
  startSec: number
  durationSec: number
}

const EXPORT_SAMPLE_RATE = 48000

interface MergeClip {
  url: string
  bgmPrompt: string | null
  frames?: number
  dialogueUrl?: string
  preferEmbeddedAudio?: boolean
  requireEmbeddedAudio?: boolean
  shotNumber: number | null
  subtitles?: ReturnType<typeof shotSubtitleCues>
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
  silentBgmRanges?: { startSec: number; endSec: number }[]
  autoDucking?: boolean
  keepVideoAudio?: boolean
}): { filter: string; inputFiles: string[]; loopFlags: boolean[] } | null {
  const {
    totalDuration,
    bgmSegments,
    bgmVolume = 0.25,
    silentBgmRanges = [],
    autoDucking = true,
    keepVideoAudio = true,
  } = params

  const hasBgm = bgmSegments.length > 0
  if (!hasBgm && keepVideoAudio) return null

  const inputFiles: string[] = []
  const loopFlags: boolean[] = []
  const filters: string[] = []

  // Input 0 is the concatenated video
  if (keepVideoAudio) {
    filters.push(`[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[base_a]`)
  } else {
    filters.push(`anullsrc=r=48000:cl=stereo:d=${totalDuration.toFixed(3)}[base_a]`)
  }

  if (!hasBgm) {
    filters.push('[base_a]loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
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

  if (silentBgmRanges.length) {
    const expression = silentBgmRanges.map(({ startSec, endSec }) => `gte(t,${startSec.toFixed(3)})*lt(t,${endSec.toFixed(3)})`).join('+')
    filters.push(`${bgmCombinedLabel}volume=0:enable='${expression}'[bgm_with_pauses]`)
    bgmCombinedLabel = '[bgm_with_pauses]'
  }

  if (autoDucking && keepVideoAudio) {
    filters.push('[base_a]asplit=2[dlg_main][dlg_sc]')
    filters.push(`${bgmCombinedLabel}[dlg_sc]sidechaincompress=threshold=0.03:ratio=4:attack=150:release=500[bgm_ducked]`)
    filters.push('[dlg_main][bgm_ducked]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]')
  } else {
    filters.push(`[base_a]${bgmCombinedLabel}amix=inputs=2:duration=first:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`)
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
  const episode = db.select({ audioMode: schema.episodes.audioMode }).from(schema.episodes)
    .where(eq(schema.episodes.id, episodeId)).get()
  const nativeAudio = episode?.audioMode === 'native'
  const useMixedAudio = !nativeAudio && (audioOptions.useMixedAudio ?? true)
  const frameRate = audioOptions.frameRate ?? 24
  const lockedAudio = getEpisodeAudioRevision(episodeId)
  if (audioOptions.includeSubtitles && !lockedAudio) throw new Error('Kunci Audio Induk untuk membuat subtitle.')
  let storyboards = await db.select().from(schema.storyboards)
    .where(and(eq(schema.storyboards.episodeId, episodeId), isNull(schema.storyboards.deletedAt)))
    .orderBy(schema.storyboards.storyboardNumber, schema.storyboards.id)

  if (storyboardIds?.length) {
    const allow = new Set(storyboardIds.map(Number))
    storyboards = storyboards.filter(sb => allow.has(sb.id))
  }

  // 允许部分拼接:按镜号顺序拼接已生成的镜头,未生成的跳过
  const clips = storyboards
    .map(sb => ({
      sb,
      url: nativeAudio ? sb.videoUrl : useMixedAudio
        ? (sb.composedVideoUrl || sb.lipSyncVideoUrl || sb.videoUrl)
        : (sb.videoUrl || sb.composedVideoUrl),
    }))
    .filter(c => Boolean(c.url)) as { sb: typeof storyboards[number]; url: string }[]

  if (clips.length === 0) throw new Error('所选镜头还没有可拼接的视频')
  if (nativeAudio && clips.length !== storyboards.length) {
    throw new Error('Video native belum lengkap. Render shot yang kosong atau pilih hanya shot yang siap.')
  }
  for (const { sb, url } of clips) {
    const source = db.select({ params: schema.sysTask.params }).from(schema.sysTask)
      .where(and(eq(schema.sysTask.storyboardId, sb.id), eq(schema.sysTask.type, 'video'),
        eq(schema.sysTask.localPath, url))).get()
    if (!source?.params) continue // Imports and legacy videos may lack render metadata.
    const issue = checkTake(JSON.parse(source.params), episode?.audioMode, sb)
    if (issue) throw new Error(`Shot #${sb.storyboardNumber}: ${issue} Render ulang sebelum menggabungkan.`)
  }
  if (lockedAudio && clips.length !== storyboards.length) {
    const ready = new Set(clips.map(({ sb }) => sb.id))
    const missing = storyboards.filter(sb => !ready.has(sb.id)).map(sb => sb.storyboardNumber).join(', ')
    throw new Error(`Shot ${missing} belum punya video. Selesaikan render untuk mengekspor berdasarkan Audio Induk.`)
  }
  const timeline = new Map(lockedAudio?.timeline.map(item => [item.shotId, item]))
  let elapsedMs = 0
  let previousFrames = 0
  const mergeClips: MergeClip[] = clips.map(({ sb, url }) => {
    const clip = { url, bgmPrompt: sb.bgmPrompt, shotNumber: sb.storyboardNumber,
      requireEmbeddedAudio: nativeAudio && Boolean(sb.dialogue?.trim()) }
    if (!lockedAudio) return clip
    const locked = timeline.get(sb.id)
    if (!locked || !matchesLockedShot(sb, locked)) throw new Error(`Audio Induk shot ${sb.storyboardNumber} berubah. Kunci ulang dan periksa hasil render.`)
    elapsedMs += locked.endMs - locked.startMs
    const endOfDialogue = (locked.turns.at(-1)?.endMs ?? locked.startMs) - locked.startMs
    const neededFrames = Math.max(1, Math.ceil(endOfDialogue * frameRate / 1000))
    const endFrame = Math.max(previousFrames + neededFrames, Math.round(elapsedMs * frameRate / 1000))
    const frames = endFrame - previousFrames
    previousFrames = endFrame
    // Keep a baked mix if it was explicitly selected. Otherwise use the original locked WAV.
    const hasMix = useMixedAudio && url === sb.composedVideoUrl && url !== sb.lipSyncVideoUrl
    return { ...clip, frames, dialogueUrl: locked.audioUrl, preferEmbeddedAudio: hasMix,
      subtitles: audioOptions.includeSubtitles ? shotSubtitleCues(locked) : undefined }
  })
  verifyRenderInputs(clips.map(({ sb }) => sb), useMixedAudio, audioOptions.reviewedRenderToken, Boolean(lockedAudio))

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
  const missingDialogue = mergeClips.filter(clip => clip.dialogueUrl && !fs.existsSync(toAbsPath(clip.dialogueUrl)))
  if (missingDialogue.length) throw new Error(`WAV terkunci tidak ditemukan pada shot ${missingDialogue.map(clip => clip.shotNumber).join(', ')}.`)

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

  // The AI master may already contain BGM; mixing it again at export would double it.
  const effectiveAudioOptions = nativeAudio ? { ...audioOptions, includeBgm: false, keepVideoAudio: true }
    : lockedAudio?.audioName === AUDIO_MASTER_BGM_NAME
    ? { ...audioOptions, includeBgm: false }
    : audioOptions
  // 异步执行
  doMerge(mergeId, episodeId, mergeClips, effectiveAudioOptions).catch(async err => {
    logTaskError('MergeTask', 'episode-merge', { mergeId, episodeId, error: err.message })
    console.error(`[Merge] Failed:`, err)
    await db.update(schema.videoMerges)
      .set({ status: 'failed', errorMsg: err.message })
      .where(eq(schema.videoMerges.id, mergeId))
  })

  return mergeId
}

const CONCRETE_ASPECT_RATIOS = new Set(['9:16', '16:9', '1:1', '3:4', '4:3'])

function roundEven(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2)
}

export function resolveMergeCanvas(
  clipsInfo: { width?: number; height?: number }[],
  options: { aspectRatio?: string | null; resolution?: string | null; frameRate?: number },
): { width: number; height: number; enforceRatio: boolean } {
  const rawRatio = (options.aspectRatio || '').trim()
  if (!rawRatio || rawRatio === 'adaptive' || !CONCRETE_ASPECT_RATIOS.has(rawRatio)) {
    const first = clipsInfo[0]
    let targetW = first?.width && first.width > 0 ? roundEven(first.width) : 720
    let targetH = first?.height && first.height > 0 ? roundEven(first.height) : 1280
    if (options.frameRate === 60 && clipsInfo.length > 1) {
      const scale = Math.max(1, ...clipsInfo.slice(1).map(info => Math.min((info.width ?? 0) / targetW, (info.height ?? 0) / targetH)))
      targetW = roundEven(targetW * scale)
      targetH = roundEven(targetH * scale)
    }
    return { width: targetW, height: targetH, enforceRatio: false }
  }

  let base: { width: number; height: number }
  if (rawRatio === '3:4' || rawRatio === '4:3') {
    const shortSide = options.resolution === '480p' ? 480 : options.resolution === '1080p' ? 1080 : 720
    const longSide = roundEven(shortSide * 4 / 3)
    base = rawRatio === '3:4' ? { width: shortSide, height: longSide } : { width: longSide, height: shortSide }
  } else {
    base = getComfyVideoSize(options.resolution ?? '720p', rawRatio)
  }

  const [rw, rh] = rawRatio.split(':').map(Number)
  const targetAspect = rw / rh
  let targetW = base.width
  let targetH = base.height
  for (const clip of clipsInfo) {
    if (!clip.width || !clip.height) continue
    const clipAspect = clip.width / clip.height
    if (Math.abs(clipAspect / targetAspect - 1) <= 0.03 && (clip.width > targetW || clip.height > targetH)) {
      targetW = roundEven(clip.width)
      targetH = roundEven(clip.height)
    }
  }
  return { width: targetW, height: targetH, enforceRatio: true }
}

export function buildNormalizeVideoFilter(
  targetW: number,
  targetH: number,
  frameRate: number,
  frames: number,
  fitMode: 'cover' | 'contain',
): string {
  if (fitMode === 'cover') {
    return `[0:v:0]setpts=PTS-STARTPTS,fps=${frameRate},scale=${targetW}:${targetH}:force_original_aspect_ratio=increase:force_divisible_by=2,` +
      `crop=${targetW}:${targetH},setsar=1,tpad=stop_mode=clone:stop=1,trim=end_frame=${frames},format=yuv420p[v]`
  }
  return `[0:v:0]setpts=PTS-STARTPTS,fps=${frameRate},scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,` +
    `pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop=1,trim=end_frame=${frames},format=yuv420p[v]`
}

async function normalizeClipForConcat(
  clip: MergeClip,
  outputAbs: string,
  targetW: number,
  targetH: number,
  frameRate: number,
  fitMode: 'cover' | 'contain',
): Promise<number> {
  const inputAbs = toAbsPath(clip.url)
  const info = await probeMedia(inputAbs)
  if (!info.hasVideo || !info.duration) throw new Error(`Video shot ${clip.shotNumber} tidak dapat dibaca.`)
  if (clip.requireEmbeddedAudio && !info.hasAudio) {
    throw new Error(`Shot ${clip.shotNumber} memiliki dialog, tetapi klip tidak memiliki jalur audio. Render ulang dengan model video bersuara.`)
  }
  const sourceFrames = Math.max(1, Math.round((info.videoDuration ?? info.duration) * frameRate))
  const frames = clip.frames ?? sourceFrames
  if (clip.frames && sourceFrames + 1 < frames) {
    throw new Error(`Video shot ${clip.shotNumber} lebih pendek dari timeline Audio Induk.`)
  }
  const samples = frames * (EXPORT_SAMPLE_RATE / frameRate)
  const dialoguePath = clip.dialogueUrl && !(clip.preferEmbeddedAudio && info.hasAudio) ? toAbsPath(clip.dialogueUrl) : undefined
  await new Promise<void>((resolve, reject) => {
    const cmd = ffmpeg().input(inputAbs)
    if (dialoguePath) cmd.input(dialoguePath)
    const vf = buildNormalizeVideoFilter(targetW, targetH, frameRate, frames, fitMode)
    const audioOffset = (info.audioStartSec ?? 0) - (info.videoStartSec ?? 0)
    const audioSource = dialoguePath ? '[1:a:0]asetpts=PTS-STARTPTS,' : info.hasAudio
      ? `[0:a:0]asetpts=PTS-STARTPTS+(${audioOffset})/TB,` : 'anullsrc=r=48000:cl=stereo,'
    const af = `${audioSource}aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,apad=whole_len=${samples},atrim=end_sample=${samples},asetpts=N/SR/TB[a]`
    cmd.complexFilter([vf, af]).outputOptions([
      '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-c:a', 'pcm_s16le',
    ])
      .output(outputAbs)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
  return frames / frameRate
}

export function buildBgmSegmentsFromEpisode(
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

async function doMerge(
  mergeId: number,
  episodeId: number,
  clips: MergeClip[],
  audioOptions: MergeAudioOptions = {},
) {
  const tempDir = path.join(STORAGE_ROOT, 'temp', `merge-${mergeId}-${uuid().slice(0, 8)}`)
  fs.mkdirSync(tempDir, { recursive: true })
  const listPath = path.join(tempDir, 'concat.txt')

  const outputDir = path.join(STORAGE_ROOT, 'merged')
  fs.mkdirSync(outputDir, { recursive: true })
  const outputFilename = `${uuid()}.mp4`
  const outputPath = path.join(outputDir, outputFilename)

  try {
    // 1. Determine target canvas from drama aspect ratio + episode resolution + clip dimensions
    const [episode] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
    const drama = episode
      ? db.select().from(schema.dramas).where(eq(schema.dramas.id, episode.dramaId)).get()
      : undefined
    const clipInfos = await Promise.all(clips.map(clip => probeMedia(toAbsPath(clip.url))))
    const canvas = resolveMergeCanvas(clipInfos, {
      aspectRatio: audioOptions.aspectRatio ?? drama?.aspectRatio ?? '9:16',
      resolution: episode?.resolution,
      frameRate: audioOptions.frameRate,
    })
    const targetW = canvas.width
    const targetH = canvas.height
    const effectiveFitMode: 'cover' | 'contain' = audioOptions.fitMode ?? (canvas.enforceRatio ? 'cover' : 'contain')

    // 2. Normalize all clips so every clip has uniform video & 48kHz stereo audio
    const normFiles: string[] = []
    const clipTimings: { startSec: number; endSec: number }[] = []
    let cursor = 0
    for (let i = 0; i < clips.length; i++) {
      const normPath = path.join(tempDir, `norm_${i}.mkv`)
      const dur = await normalizeClipForConcat(clips[i], normPath, targetW, targetH, audioOptions.frameRate ?? 24, effectiveFitMode)
      normFiles.push(normPath)
      clipTimings.push({ startSec: cursor, endSec: cursor + dur })
      cursor += dur
    }

    const listContent = normFiles
      .map((v, index) => `file '${v.replace(/'/g, "'\\''")}'\nduration ${(clipTimings[index].endSec - clipTimings[index].startSec).toFixed(9)}`)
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

    const includeBgm = audioOptions.includeBgm ?? true
    const bgmSegments = includeBgm ? buildBgmSegmentsFromEpisode(episode, clipTimings, totalDuration) : []

    const mixPlan = buildEpisodeAudioMixFilter({
      totalDuration,
      bgmSegments,
      silentBgmRanges: clipTimings.filter((_, index) => isNoMusicCue(clips[index].bgmPrompt)),
      bgmVolume: audioOptions.bgmVolume ?? 0.25,
      autoDucking: audioOptions.autoDucking ?? true,
      keepVideoAudio: audioOptions.keepVideoAudio ?? true,
    })
    const cues = clips.flatMap((clip, index) => {
      const { startSec, endSec } = clipTimings[index]
      const offset = Math.round(startSec * 1000)
      const end = Math.round(endSec * 1000)
      return (clip.subtitles ?? []).map(cue => ({
        ...cue, startMs: cue.startMs + offset, endMs: Math.min(cue.endMs + offset, end),
      })).filter(cue => cue.endMs > cue.startMs)
    })
    const mixedPath = cues.length ? path.join(tempDir, 'mixed.mp4') : outputPath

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
          .output(mixedPath)
          .on('end', () => resolve())
          .on('error', (err) => reject(err))
          .run()
      })
    } else if (!cues.length) {
      fs.renameSync(concatPath, outputPath)
    }

    if (cues.length) {
      const subtitlePath = path.join(tempDir, 'captions.ass')
      fs.writeFileSync(subtitlePath, episodeSubtitlesAss(cues, targetW, targetH), 'utf8')
      const filterPath = subtitlePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "'\\\\\\''")
      await new Promise<void>((resolve, reject) => {
        ffmpeg(mixPlan ? mixedPath : concatPath).videoFilters(`ass=filename='${filterPath}'`)
          .outputOptions(['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart'])
          .output(outputPath).on('end', () => resolve()).on('error', reject).run()
      })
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
      clips: clips.length,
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
