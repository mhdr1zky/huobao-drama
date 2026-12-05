import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { schema } from '../db/index.js'
import { checkFfmpegSuite, ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { parseDialogueLine } from './elevenlabs-dialogue.js'
import { probeMedia } from './ffmpeg-audio-mix.js'

const run = promisify(execFile)
type Shot = typeof schema.storyboards.$inferSelect

export async function measureShotLipSync(shot: Shot, audio: File, offsetSec: number) {
  const speakers = new Set((shot.dialogue ?? '').split(/\r?\n/).flatMap(line => {
    const turn = parseDialogueLine(line)
    return turn && !turn.offscreen ? [turn.speaker.normalize('NFKC').trim().toLowerCase()] : []
  }))
  if (speakers.size !== 1) throw new Error('Ukur lip-sync pada shot dengan satu penutur yang terlihat.')
  const video = (shot.composedVideoUrl || shot.lipSyncVideoUrl || shot.videoUrl || '').replace(/^\//, '')
  if (!/^static\/(?:[\w.-]+\/)*[\w.-]+$/u.test(video) || video.split('/').some(part => part === '.' || part === '..')) {
    throw new Error('Video shot lokal diperlukan untuk mengukur lip-sync.')
  }
  if (!audio.size || audio.size > 30 * 1024 * 1024) throw new Error('Unggah WAV dialog bersih dengan ukuran maksimal 30 MB.')
  const model = process.env.HUOBAO_LIPSYNC_MODEL || path.join(os.homedir(), '.local', 'share', 'lipsync', 'model', 'face_landmarker.task')
  await fs.access(model).catch(() => { throw new Error('Model MediaPipe belum tersedia. Atur HUOBAO_LIPSYNC_MODEL ke face_landmarker.task.') })
  const folder = process.env.HUOBAO_COMFY_WORKFLOWS_DIR
    || fileURLToPath(new URL('../../workspace/workflows/', import.meta.url))
  const script = path.join(folder, 'measure_lipsync.py')
  const python = process.env.HUOBAO_LIPSYNC_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) throw new Error('Pengukuran lip-sync memerlukan FFmpeg dan FFprobe.')
  const source = path.join(STORAGE_ROOT, video.slice('static/'.length))
  const info = await probeMedia(source)
  const duration = info.videoDuration ?? info.duration
  if (!info.hasVideo || !duration) throw new Error('Durasi video shot tidak dapat dibaca.')
  const staging = path.join(STORAGE_ROOT, 'temp')
  await fs.mkdir(staging, { recursive: true })
  const folderPath = await fs.mkdtemp(path.join(staging, 'lip-review-'))
  try {
    const upload = path.join(folderPath, 'clean.wav')
    const normalized = path.join(folderPath, 'clean-16k.wav')
    const bytes = Buffer.from(await audio.arrayBuffer())
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('Trek dialog bersih harus berupa WAV.')
    }
    await fs.writeFile(upload, bytes)
    await new Promise<void>((resolve, reject) => {
      ffmpeg(upload, { timeout: 30 }).seekInput(offsetSec).setDuration(duration)
        .noVideo().audioChannels(1).audioFrequency(16000).audioCodec('pcm_s16le')
        .output(normalized).on('end', () => resolve()).on('error', () => reject(new Error('Trek WAV tidak dapat dibaca.'))).run()
    })
    try {
      const { stdout } = await run(python, [script, source, normalized, model], {
        timeout: 120_000, windowsHide: true, encoding: 'utf8',
        env: { ...process.env, PYTHONUTF8: '1' },
      })
      return JSON.parse(stdout)
    } catch (cause) {
      const error = cause as { code?: string; stderr?: string }
      if (error.code === 'ENOENT' || error.stderr?.includes('ModuleNotFoundError')) {
        throw new Error('Python untuk review memerlukan MediaPipe, OpenCV, dan NumPy. Atur HUOBAO_LIPSYNC_PYTHON ke Python yang berisi dependensi tersebut.')
      }
      const detail = error.stderr?.match(/ValueError: ([^\r\n]+)/)?.[1]
      throw new Error(detail || 'Pengukuran lip-sync gagal. Periksa model dan trek dialog bersih.')
    }
  } finally {
    await fs.rm(folderPath, { recursive: true, force: true }).catch(() => {})
  }
}
