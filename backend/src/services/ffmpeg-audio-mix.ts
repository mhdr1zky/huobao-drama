/**
 * FFmpeg Audio Muxing & Mixing — menggabungkan audio dialog, SFX, dan BGM ke video per-shot & episode.
 */
import fs from 'fs'
import path from 'path'
import { v4 as uuid } from 'uuid'
import { and, eq, sql } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { extractVideoPoster } from '../utils/video-poster.js'
import { ffmpeg, checkFfmpegSuite } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'

export interface MediaProbeInfo {
  duration: number
  videoDuration?: number
  hasVideo: boolean
  hasAudio: boolean
  width?: number
  height?: number
}

export interface ShotMuxOptions {
  keepVideoAudio?: boolean
  videoAudioVolume?: number
  dialogueVolume?: number
  sfxVolume?: number
  autoDucking?: boolean
}

export interface ShotMuxPlan {
  targetDuration: number
  padVideoSeconds: number
  inputFiles: string[]
  videoFilter: string | null
  audioFilter: string | null
  hasAudioOutput: boolean
}

export function resolveMediaAbsPath(relativeOrAbs: string): string {
  const clean = relativeOrAbs.replace(/^\/+/, '')
  if (clean.startsWith('static/')) return path.join(STORAGE_ROOT, clean.slice('static/'.length))
  if (path.isAbsolute(relativeOrAbs)) return relativeOrAbs
  return path.join(STORAGE_ROOT, clean)
}

export function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`FFprobe gagal membaca ${path.basename(filePath)}: ${err.message}`))
        return
      }
      const streams = metadata?.streams || []
      const videoStream = streams.find(s => s.codec_type === 'video')
      const audioStream = streams.find(s => s.codec_type === 'audio')
      const duration = Number(metadata?.format?.duration || videoStream?.duration || audioStream?.duration || 0)
      const videoDuration = Number(videoStream?.duration)
      resolve({
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        videoDuration: videoDuration > 0 && Number.isFinite(videoDuration) ? videoDuration : undefined,
        hasVideo: Boolean(videoStream),
        hasAudio: Boolean(audioStream),
        width: videoStream?.width,
        height: videoStream?.height,
      })
    })
  })
}

/**
 * Pure helper to build FFmpeg filter graphs for per-shot audio muxing.
 * Ensures dialogue is never truncated by extending the last video frame via tpad.
 */
export function buildShotMuxPlan(params: {
  videoPath: string
  videoInfo: MediaProbeInfo
  dialoguePath?: string | null
  dialogueInfo?: MediaProbeInfo | null
  sfxPath?: string | null
  sfxInfo?: MediaProbeInfo | null
  options?: ShotMuxOptions
}): ShotMuxPlan {
  const opts = params.options || {}
  const keepVideoAudio = opts.keepVideoAudio ?? false
  const videoAudioVol = opts.videoAudioVolume ?? 0.25
  const dialogueVol = opts.dialogueVolume ?? 1.0
  const sfxVol = opts.sfxVolume ?? 0.45
  const autoDucking = opts.autoDucking ?? true

  const videoDur = params.videoInfo.videoDuration ?? params.videoInfo.duration
  const dlgDur = params.dialogueInfo?.hasAudio ? (params.dialogueInfo.duration || 0) : 0
  const sfxDur = params.sfxInfo?.hasAudio ? (params.sfxInfo.duration || 0) : 0
  const targetDuration = Math.max(videoDur, dlgDur, 0.1)
  const padVideoSeconds = dlgDur > videoDur + 0.05 ? Number((dlgDur - videoDur).toFixed(3)) : 0

  const inputFiles = [params.videoPath]
  const audioLabels: string[] = []
  const filters: string[] = []

  if (padVideoSeconds > 0) {
    filters.push(`[0:v]tpad=stop_mode=clone:stop_duration=${padVideoSeconds}[vout]`)
  }

  let hasDialogue = false
  let hasSfx = false

  if (keepVideoAudio && params.videoInfo.hasAudio) {
    filters.push(
      `[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${targetDuration.toFixed(3)},atrim=0:${targetDuration.toFixed(3)},volume=${videoAudioVol}[va]`,
    )
    audioLabels.push('[va]')
  }

  if (params.dialoguePath && params.dialogueInfo?.hasAudio) {
    const idx = inputFiles.length
    inputFiles.push(params.dialoguePath)
    hasDialogue = true
    filters.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${targetDuration.toFixed(3)},atrim=0:${targetDuration.toFixed(3)},volume=${dialogueVol}[dlg]`,
    )
  }

  if (params.sfxPath && params.sfxInfo?.hasAudio && sfxDur >= 0) {
    const idx = inputFiles.length
    inputFiles.push(params.sfxPath)
    hasSfx = true
    filters.push(
      `[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${targetDuration.toFixed(3)},atrim=0:${targetDuration.toFixed(3)},volume=${sfxVol}[sfx]`,
    )
  }

  if (hasDialogue && hasSfx && autoDucking) {
    filters.push('[dlg]asplit=2[dlg_main][dlg_sc]')
    filters.push('[sfx][dlg_sc]sidechaincompress=threshold=0.03:ratio=4:attack=120:release=400[sfx_ducked]')
    audioLabels.push('[dlg_main]', '[sfx_ducked]')
  } else {
    if (hasDialogue) audioLabels.push('[dlg]')
    if (hasSfx) audioLabels.push('[sfx]')
  }

  let audioFilter: string | null = null
  if (audioLabels.length === 1) {
    const single = audioLabels[0]
    filters.push(`${single}loudnorm=I=-16:TP=-1.5:LRA=11[aout]`)
    audioFilter = filters.join(';')
  } else if (audioLabels.length > 1) {
    filters.push(
      `${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]`,
    )
    audioFilter = filters.join(';')
  }

  return {
    targetDuration,
    padVideoSeconds,
    inputFiles,
    videoFilter: padVideoSeconds > 0 ? '[vout]' : null,
    audioFilter,
    hasAudioOutput: audioLabels.length > 0,
  }
}

/**
 * Menggabungkan audio dialog (sb.audioUrl) & SFX (sb.sfxAudioUrl) ke video shot (sb.videoUrl),
 * lalu menyimpan hasilnya ke sb.composedVideoUrl secara non-destruktif.
 */
export async function muxShotAudio(
  storyboardId: number,
  options: ShotMuxOptions = {},
): Promise<{ composed_video_url: string; duration: number; has_dialogue: boolean; has_sfx: boolean }> {
  const [sb] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, storyboardId))
  if (!sb) throw new Error('Storyboard tidak ditemukan')
  if (!sb.videoUrl) throw new Error('Shot ini belum memiliki video untuk digabungkan dengan audio')

  const videoAbs = resolveMediaAbsPath(sb.videoUrl)
  if (!fs.existsSync(videoAbs)) {
    throw new Error('File video shot tidak ditemukan di disk')
  }

  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) {
    throw new Error('FFmpeg / FFprobe tidak tersedia; tidak dapat menggabungkan audio shot')
  }

  const dialogueAbs = sb.audioUrl ? resolveMediaAbsPath(sb.audioUrl) : null
  const sfxAbs = sb.sfxAudioUrl ? resolveMediaAbsPath(sb.sfxAudioUrl) : null
  const validDialogue = dialogueAbs && fs.existsSync(dialogueAbs) ? dialogueAbs : null
  const validSfx = sfxAbs && fs.existsSync(sfxAbs) ? sfxAbs : null

  if (!validDialogue && !validSfx) {
    throw new Error('Shot ini belum memiliki file audio dialog maupun SFX yang valid')
  }

  logTaskStart('AudioMux', 'shot-mux', { storyboardId, hasDialogue: Boolean(validDialogue), hasSfx: Boolean(validSfx) })

  const [videoInfo, dialogueInfo, sfxInfo] = await Promise.all([
    probeMedia(videoAbs),
    validDialogue ? probeMedia(validDialogue) : Promise.resolve(null),
    validSfx ? probeMedia(validSfx) : Promise.resolve(null),
  ])

  const plan = buildShotMuxPlan({
    videoPath: videoAbs,
    videoInfo,
    dialoguePath: validDialogue,
    dialogueInfo,
    sfxPath: validSfx,
    sfxInfo,
    options,
  })

  const outDir = path.join(STORAGE_ROOT, 'composed')
  fs.mkdirSync(outDir, { recursive: true })
  const outFilename = `shot-${sb.storyboardNumber}-${uuid()}.mp4`
  const outAbs = path.join(outDir, outFilename)

  try {
    await new Promise<void>((resolve, reject) => {
      const cmd = ffmpeg()
      for (const file of plan.inputFiles) {
        cmd.input(file)
      }
      if (plan.audioFilter) {
        cmd.complexFilter(plan.audioFilter)
        cmd.outputOptions([
          '-map', plan.videoFilter ? plan.videoFilter : '0:v:0',
          '-map', '[aout]',
          '-c:v', plan.videoFilter ? 'libx264' : 'copy',
          ...(plan.videoFilter ? ['-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p'] : []),
          '-c:a', 'aac',
          '-ar', '48000',
          '-b:a', '192k',
          '-movflags', '+faststart',
        ])
      } else {
        cmd.outputOptions(['-c:v', 'copy', '-an', '-movflags', '+faststart'])
      }
      cmd.output(outAbs)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run()
    })
  } catch (err: any) {
    logTaskError('AudioMux', 'shot-mux', { storyboardId, error: err?.message })
    throw err
  }

  const composedRelative = `static/composed/${outFilename}`
  await extractVideoPoster(composedRelative)

  const finalDuration = Math.ceil(plan.targetDuration)
  const saved = db.update(schema.storyboards)
    .set({
      composedVideoUrl: composedRelative,
      duration: finalDuration || sb.duration || undefined,
      updatedAt: now(),
    })
    .where(and(eq(schema.storyboards.id, storyboardId),
      eq(schema.storyboards.videoUrl, sb.videoUrl),
      sql`${schema.storyboards.audioUrl} IS ${sb.audioUrl}`,
      sql`${schema.storyboards.sfxAudioUrl} IS ${sb.sfxAudioUrl}`,
      sql`${schema.storyboards.composedVideoUrl} IS ${sb.composedVideoUrl}`,
    )).returning({ id: schema.storyboards.id }).get()
  if (!saved) {
    await fs.promises.unlink(outAbs).catch(() => {})
    throw new Error('Video atau audio shot berubah saat pencampuran. Coba gabungkan kembali.')
  }

  logTaskSuccess('AudioMux', 'shot-mux', {
    storyboardId,
    output: composedRelative,
    duration: finalDuration,
    paddedSec: plan.padVideoSeconds,
  })

  return {
    composed_video_url: composedRelative,
    duration: finalDuration,
    has_dialogue: Boolean(validDialogue),
    has_sfx: Boolean(validSfx),
  }
}
