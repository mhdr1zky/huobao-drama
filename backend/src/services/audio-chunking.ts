/**
 * Silence-aware audio chunking for audio-driven video models (> 15s support).
 */
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { ffmpeg, checkFfmpegSuite } from '../utils/ffmpeg.js'
import { probeMedia } from './ffmpeg-audio-mix.js'

export interface AudioSilenceInterval {
  start: number
  end: number
}

export interface AudioChunkSpec {
  index: number
  startSec: number
  endSec: number
  durationSec: number
  frameCount: number
  audioPath: string
}

/**
 * MiniMax H3 audio-driven requires frame count N = 17*k + 5 (at 24 fps).
 */
export function alignFrameCount17kPlus5(seconds: number, fps = 24): number {
  const raw = Math.max(5, Math.ceil(seconds * fps))
  const k = Math.max(0, Math.ceil((raw - 5) / 17))
  return 17 * k + 5
}

/**
 * Pure planner that splits totalDuration into segments <= maxChunkSec,
 * preferring silence midpoints when available.
 */
export function computeChunkSplitPoints(
  totalDuration: number,
  silences: AudioSilenceInterval[],
  maxChunkSec = 14.0,
  minChunkSec = 3.0,
): { startSec: number; endSec: number }[] {
  if (totalDuration <= 0) return []
  if (totalDuration <= maxChunkSec) {
    return [{ startSec: 0, endSec: Number(totalDuration.toFixed(3)) }]
  }

  const midpoints = silences
    .map(s => (s.start + s.end) / 2)
    .filter(m => Number.isFinite(m) && m > 0 && m < totalDuration)
    .sort((a, b) => a - b)

  const segments: { startSec: number; endSec: number }[] = []
  let cursor = 0

  while (cursor < totalDuration - 0.05) {
    const remaining = totalDuration - cursor
    if (remaining <= maxChunkSec) {
      segments.push({ startSec: Number(cursor.toFixed(3)), endSec: Number(totalDuration.toFixed(3)) })
      break
    }

    const minCut = cursor + minChunkSec
    const maxCut = cursor + maxChunkSec
    const candidates = midpoints.filter(m => m >= minCut && m <= maxCut)
    const cut = candidates.length > 0 ? candidates[candidates.length - 1] : maxCut

    segments.push({ startSec: Number(cursor.toFixed(3)), endSec: Number(cut.toFixed(3)) })
    cursor = cut
  }

  return segments
}

export function detectSilences(audioAbs: string, minimumSeconds = 0.25): Promise<AudioSilenceInterval[]> {
  return new Promise((resolve) => {
    let stderr = ''
    // Use fluent-ffmpeg's resolved binary via ffmpeg()._getArguments or spawn directly
    const cmd = ffmpeg(audioAbs)
      .audioFilters(`silencedetect=noise=-35dB:d=${minimumSeconds}`)
      .format('null')
      .output('-')
      .on('stderr', (line: string) => { stderr += line + '\n' })
      .on('end', () => resolve(parseSilenceDetectOutput(stderr)))
      .on('error', () => resolve([]))
    cmd.run()
  })
}

export function parseSilenceDetectOutput(stderr: string): AudioSilenceInterval[] {
  const intervals: AudioSilenceInterval[] = []
  let currentStart: number | null = null
  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/)
    if (startMatch) {
      currentStart = Number(startMatch[1])
      continue
    }
    const endMatch = line.match(/silence_end:\s*([0-9.]+)/)
    if (endMatch && currentStart !== null) {
      intervals.push({ start: currentStart, end: Number(endMatch[1]) })
      currentStart = null
    }
  }
  return intervals
}

export async function splitAudioIntoChunks(
  audioAbs: string,
  outDir: string,
  opts: { maxChunkSec?: number; splitInHalf?: boolean; alignH3Frames?: boolean; fps?: number } = {},
): Promise<AudioChunkSpec[]> {
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) {
    throw new Error('FFmpeg/FFprobe diperlukan untuk memecah audio > 15 detik')
  }

  const maxChunkSec = opts.maxChunkSec ?? 14.0
  const fps = opts.fps ?? 24
  const alignH3 = opts.alignH3Frames ?? true

  const info = await probeMedia(audioAbs)
  if (!info.hasAudio || info.duration <= 0) {
    throw new Error('File audio tidak valid atau kosong')
  }

  const silences = !opts.splitInHalf && info.duration > maxChunkSec ? await detectSilences(audioAbs) : []
  const midpoint = info.duration / 2
  let ranges = opts.splitInHalf
    ? [{ startSec: 0, endSec: midpoint }, { startSec: midpoint, endSec: info.duration }]
    : computeChunkSplitPoints(info.duration, silences, maxChunkSec)

  if (ranges.length > 1) {
    // Share the same frame boundary between the audio cut and the trimmed video.
    const boundaries = [0, ...ranges.slice(0, -1).map(range => Math.round(range.endSec * fps) / fps), info.duration]
    ranges = ranges.map((_, i) => ({ startSec: boundaries[i], endSec: boundaries[i + 1] }))
  }

  fs.mkdirSync(outDir, { recursive: true })
  const chunks: AudioChunkSpec[] = []

  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i]
    const rawDur = r.endSec - r.startSec
    const frameCount = alignH3 ? alignFrameCount17kPlus5(rawDur, fps) : Math.max(5, Math.ceil(rawDur * fps))
    const alignedDur = Number((frameCount / fps).toFixed(4))
    const chunkPath = path.join(outDir, `chunk_${i}.wav`)

    await new Promise<void>((resolve, reject) => {
      ffmpeg(audioAbs)
        .setStartTime(r.startSec)
        .setDuration(alignedDur)
        .audioFilters([
          'aresample=48000',
          'aformat=sample_fmts=s16:channel_layouts=mono',
          `atrim=duration=${rawDur}`,
          `apad=whole_dur=${alignedDur}`,
          `atrim=0:${alignedDur}`,
        ])
        .audioCodec('pcm_s16le')
        .format('wav')
        .output(chunkPath)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run()
    })

    chunks.push({
      index: i,
      startSec: r.startSec,
      endSec: r.endSec,
      durationSec: alignedDur,
      frameCount,
      audioPath: chunkPath,
    })
  }

  return chunks
}

/** Extract last frame of a video clip as PNG checkpoint for chained generation. */
export async function extractLastFrame(videoAbs: string, outPngAbs: string, retainedDuration?: number): Promise<string> {
  const info = await probeMedia(videoAbs)
  const duration = info.videoDuration ?? info.duration
  const seekSec = retainedDuration === undefined
    ? Math.max(0, duration - 0.08)
    : Math.max(0, (Math.ceil(Math.min(duration, retainedDuration) * 24 - 1e-6) - 1) / 24)
  fs.mkdirSync(path.dirname(outPngAbs), { recursive: true })
  await new Promise<void>((resolve, reject) => {
    ffmpeg(videoAbs)
      .inputOptions(['-ss', (retainedDuration === undefined ? seekSec : Math.floor(seekSec * 1_000_000) / 1_000_000).toFixed(6)])
      .outputOptions(['-vframes', '1', '-q:v', '2'])
      .output(outPngAbs)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run()
  })
  return outPngAbs
}

// Keep unused import guard clean
void spawn
