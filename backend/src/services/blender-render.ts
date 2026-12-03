/**
 * Blender Headless Render Service — renders 3D blocking stills & checkpointed frame sequences.
 */
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { v4 as uuid } from 'uuid'
import { eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { checkBlenderSuite } from '../utils/blender.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BLENDER_SCRIPTS_DIR = path.resolve(__dirname, '../../scripts/blender')

export interface BlenderBlockingParams {
  pose?: 'standing' | 'sitting' | 'facing'
  distanceM?: number
  yawDeg?: number
  lensMm?: number
  cameraAngle?: 'eye-level' | 'low-angle' | 'high-angle'
  aspectRatio?: string
  samples?: number
  includeDepth?: boolean
  setAsFirstFrame?: boolean
}

export interface BlenderSequenceParams extends BlenderBlockingParams {
  fps?: number
  durationSec?: number
  camDollyY?: number
}

// Concurrency = 1 queue so parallel Blender renders never exhaust CPU/GPU
let renderQueue: Promise<any> = Promise.resolve()
function enqueueBlender<T>(job: () => Promise<T>): Promise<T> {
  const next = renderQueue.then(job, job)
  renderQueue = next.catch(() => {})
  return next
}

export function mapShotTypeToLens(shotType?: string | null): number {
  const s = (shotType || '').toLowerCase()
  if (s.includes('extreme close') || s.includes('ecu')) return 85
  if (s.includes('close') || s.includes('mcu')) return 50
  if (s.includes('wide') || s.includes('ws') || s.includes('long')) return 24
  return 35
}

export function resolveDimensions(aspectRatio?: string | null): { width: number; height: number } {
  if (aspectRatio === '16:9') return { width: 1024, height: 576 }
  if (aspectRatio === '1:1') return { width: 768, height: 768 }
  return { width: 576, height: 1024 }
}

export function buildBlenderStillConfig(
  sb: { shotType?: string | null; angle?: string | null },
  params: BlenderBlockingParams,
  outputRgb: string,
  outputDepth?: string,
) {
  const { width, height } = resolveDimensions(params.aspectRatio)
  const angleRaw = (sb.angle || '').toLowerCase()
  const inferredAngle = angleRaw.includes('low') ? 'low-angle' : angleRaw.includes('high') ? 'high-angle' : 'eye-level'
  return {
    output_rgb: outputRgb,
    output_depth: outputDepth || null,
    width,
    height,
    lens_mm: params.lensMm ?? mapShotTypeToLens(sb.shotType),
    pose: params.pose ?? 'standing',
    distance_m: params.distanceM ?? 0.85,
    yaw_deg: params.yawDeg ?? 15,
    camera_angle: params.cameraAngle ?? inferredAngle,
    samples: params.samples ?? 16,
  }
}

function runBlenderScript(binPath: string, scriptName: string, configPath: string, timeoutMs = 180_000): Promise<void> {
  const scriptPath = path.join(BLENDER_SCRIPTS_DIR, scriptName)
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Blender script tidak ditemukan: ${scriptName}`)
  }
  return new Promise((resolve, reject) => {
    const child = spawn(binPath, ['-b', '--python-exit-code', '1', '-P', scriptPath, '--', configPath], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill('SIGKILL')
      reject(new Error('Blender render timeout'))
    }, timeoutMs)

    child.stderr?.on('data', (d) => { stderr += d.toString() })
    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(`Blender exit code ${code}: ${stderr.slice(-400)}`))
    })
  })
}

export async function renderStoryboardBlocking(storyboardId: number, params: BlenderBlockingParams = {}) {
  const suite = await checkBlenderSuite()
  if (!suite.available || !suite.binPath) {
    throw new Error('Blender tidak terdeteksi di sistem. Instal Blender 4.x/5.x atau atur BLENDER_BIN di Pengaturan.')
  }

  const [sb] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, storyboardId))
  if (!sb) throw new Error('Storyboard tidak ditemukan')

  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, sb.episodeId))
  const [drama] = ep ? await db.select().from(schema.dramas).where(eq(schema.dramas.id, ep.dramaId)) : [null]

  const mergedParams: BlenderBlockingParams = {
    ...params,
    aspectRatio: params.aspectRatio || drama?.aspectRatio || '9:16',
  }

  const outDir = path.join(STORAGE_ROOT, 'blender')
  fs.mkdirSync(outDir, { recursive: true })
  const baseName = `shot-${sb.storyboardNumber}-${uuid().slice(0, 8)}`
  const outRgbAbs = path.join(outDir, `${baseName}.png`)
  const outDepthAbs = mergedParams.includeDepth ? path.join(outDir, `${baseName}_depth.png`) : undefined

  const cfgPath = path.join(outDir, `${baseName}_cfg.json`)
  const cfg = buildBlenderStillConfig(sb, mergedParams, outRgbAbs, outDepthAbs)
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf-8')

  logTaskStart('Blender', 'blocking-still', { storyboardId, pose: cfg.pose, lensMm: cfg.lens_mm })
  try {
    await enqueueBlender(() => runBlenderScript(suite.binPath!, 'blocking_still.py', cfgPath))
    const relPath = `static/blender/${baseName}.png`
    const updates: Record<string, any> = {
      blenderBlockingUrl: relPath,
      blenderParams: JSON.stringify(mergedParams),
      updatedAt: now(),
    }
    if (mergedParams.setAsFirstFrame) {
      updates.firstFrameImage = relPath
    }
    await db.update(schema.storyboards).set(updates).where(eq(schema.storyboards.id, storyboardId))
    logTaskSuccess('Blender', 'blocking-still', { storyboardId, output: relPath })
    return {
      blender_blocking_url: relPath,
      blender_params: mergedParams,
      first_frame_image: mergedParams.setAsFirstFrame ? relPath : sb.firstFrameImage,
    }
  } catch (err: any) {
    logTaskError('Blender', 'blocking-still', { storyboardId, error: err?.message })
    throw err
  } finally {
    fs.rmSync(cfgPath, { force: true })
  }
}

export async function renderStoryboardSequence(storyboardId: number, params: BlenderSequenceParams = {}) {
  const suite = await checkBlenderSuite()
  if (!suite.available || !suite.binPath) {
    throw new Error('Blender tidak terdeteksi di sistem. Instal Blender 4.x/5.x atau atur BLENDER_BIN di Pengaturan.')
  }

  const [sb] = await db.select().from(schema.storyboards).where(eq(schema.storyboards.id, storyboardId))
  if (!sb) throw new Error('Storyboard tidak ditemukan')

  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, sb.episodeId))
  const [drama] = ep ? await db.select().from(schema.dramas).where(eq(schema.dramas.id, ep.dramaId)) : [null]

  const { width, height } = resolveDimensions(params.aspectRatio || drama?.aspectRatio || '9:16')
  const seqDir = path.join(STORAGE_ROOT, 'blender', `seq-sb-${storyboardId}`)
  fs.mkdirSync(seqDir, { recursive: true })

  const existingBefore = fs.readdirSync(seqDir).filter(f => /^frame_\d+\.png$/i.test(f)).length
  const cfgPath = path.join(seqDir, 'seq_cfg.json')
  const cfg = {
    output_dir: seqDir,
    width,
    height,
    fps: params.fps ?? 24,
    duration_sec: params.durationSec ?? Number(sb.duration || 4),
    lens_mm: params.lensMm ?? mapShotTypeToLens(sb.shotType),
    pose: params.pose ?? 'standing',
    distance_m: params.distanceM ?? 0.85,
    cam_dolly_y: params.camDollyY ?? -0.4,
    samples: params.samples ?? 8,
  }
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf-8')

  logTaskStart('Blender', 'blocking-sequence', { storyboardId, existingBefore, durationSec: cfg.duration_sec })
  try {
    await enqueueBlender(() => runBlenderScript(suite.binPath!, 'blocking_sequence.py', cfgPath, 600_000))
    const frames = fs.readdirSync(seqDir).filter(f => /^frame_\d+\.png$/i.test(f)).sort()
    logTaskSuccess('Blender', 'blocking-sequence', { storyboardId, totalFrames: frames.length, resumedFrom: existingBefore })
    return {
      sequence_dir: `static/blender/seq-sb-${storyboardId}`,
      frame_count: frames.length,
      resumed_from_frame: existingBefore,
      first_frame: frames[0] ? `static/blender/seq-sb-${storyboardId}/${frames[0]}` : null,
      last_frame: frames.length ? `static/blender/seq-sb-${storyboardId}/${frames[frames.length - 1]}` : null,
    }
  } catch (err: any) {
    logTaskError('Blender', 'blocking-sequence', { storyboardId, error: err?.message })
    throw err
  } finally {
    fs.rmSync(cfgPath, { force: true })
  }
}
