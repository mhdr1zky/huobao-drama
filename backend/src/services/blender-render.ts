/**
 * Blender Headless Render Service — renders 3D blocking stills & checkpointed frame sequences.
 */
import { spawn } from 'child_process'
import { createHash } from 'node:crypto'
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
import { readBlockingShot, readSavedBlocking, savedBlockingActors, verifyBlockingCast, type BlockingActor } from './blender-layout.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BLENDER_SCRIPTS_DIR = process.env.HUOBAO_BLENDER_SCRIPTS_DIR || path.resolve(__dirname, '../../scripts/blender')

export interface BlenderBlockingParams {
  actors?: BlockingActor[]
  pose?: 'standing' | 'sitting' | 'facing'
  distanceM?: number
  yawDeg?: number
  lensMm?: number
  cameraAngle?: 'eye-level' | 'low-angle' | 'high-angle'
  cameraAzimuthDeg?: number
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

const actorColors = [
  ['merah', [0.72, 0.06, 0.06]], ['biru', [0.04, 0.23, 0.82]], ['kuning', [0.91, 0.70, 0.06]],
  ['hijau', [0.06, 0.55, 0.14]], ['ungu', [0.55, 0.08, 0.69]], ['jingga', [0.91, 0.31, 0.04]],
  ['toska', [0.03, 0.64, 0.64]], ['merah muda', [0.84, 0.26, 0.50]],
] as const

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
    actors: params.actors?.map((actor, index) => ({ ...actor, color: actorColors[index][1] })),
    camera_angle: params.cameraAngle ?? inferredAngle,
    camera_azimuth_deg: params.cameraAzimuthDeg ?? 0,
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
      stdio: ['ignore', 'ignore', 'pipe'],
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

  const row = readBlockingShot(storyboardId)
  if (!row) throw new Error('Storyboard tidak ditemukan')
  const { shot: sb, episode } = row
  if (params.actors) verifyBlockingCast(params.actors, storyboardId, episode.dramaId)
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, episode.dramaId))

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
  const savedParams = {
    ...mergedParams,
    resolvedLensMm: cfg.lens_mm,
    resolvedCameraAngle: cfg.camera_angle,
    actorMarkers: cfg.actors?.map((actor, index) => ({ character_id: actor.character_id, color: actorColors[index][0] })),
  }
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf-8')

  logTaskStart('Blender', 'blocking-still', { storyboardId, pose: cfg.pose, lensMm: cfg.lens_mm })
  try {
    await enqueueBlender(() => runBlenderScript(suite.binPath!, 'blocking_still.py', cfgPath))
    const relPath = `static/blender/${baseName}.png`
    const updates: Record<string, any> = {
      blenderBlockingUrl: relPath,
      blenderParams: JSON.stringify(savedParams),
      updatedAt: now(),
    }
    if (mergedParams.setAsFirstFrame) {
      updates.firstFrameImage = relPath
    }
    await db.update(schema.storyboards).set(updates).where(eq(schema.storyboards.id, storyboardId))
    logTaskSuccess('Blender', 'blocking-still', { storyboardId, output: relPath })
    return {
      blender_blocking_url: relPath,
      blender_params: savedParams,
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

  const row = readBlockingShot(storyboardId)
  if (!row) throw new Error('Storyboard tidak ditemukan')
  const { shot: sb, episode } = row
  const [drama] = await db.select().from(schema.dramas).where(eq(schema.dramas.id, episode.dramaId))
  const saved = readSavedBlocking(sb)
  const actors = params.actors ?? (params.pose === undefined && params.distanceM === undefined ? savedBlockingActors(sb) : undefined)
  if (actors) verifyBlockingCast(actors, storyboardId, episode.dramaId)
  const cameraAngle = saved.resolvedCameraAngle ?? saved.cameraAngle
  const {
    output_rgb: _outputRgb, output_depth: _outputDepth, ...layout
  } = buildBlenderStillConfig(sb, {
    ...params,
    actors,
    pose: params.pose ?? (saved.pose === 'standing' || saved.pose === 'facing' || saved.pose === 'sitting' ? saved.pose : undefined),
    distanceM: params.distanceM ?? (typeof saved.distanceM === 'number' ? saved.distanceM : undefined),
    yawDeg: params.yawDeg ?? (typeof saved.yawDeg === 'number' ? saved.yawDeg : undefined),
    lensMm: params.lensMm ?? (typeof saved.resolvedLensMm === 'number' ? saved.resolvedLensMm : typeof saved.lensMm === 'number' ? saved.lensMm : undefined),
    cameraAngle: params.cameraAngle ?? (cameraAngle === 'low-angle' || cameraAngle === 'high-angle' || cameraAngle === 'eye-level' ? cameraAngle : undefined),
    cameraAzimuthDeg: params.cameraAzimuthDeg ?? (typeof saved.cameraAzimuthDeg === 'number' ? saved.cameraAzimuthDeg : undefined),
    aspectRatio: params.aspectRatio ?? (typeof saved.aspectRatio === 'string' ? saved.aspectRatio : drama?.aspectRatio || '9:16'),
    samples: params.samples ?? 8,
  }, '')
  const sequenceParams = {
    ...layout,
    fps: params.fps ?? 24,
    duration_sec: params.durationSec ?? Number(sb.duration || 4),
    cam_dolly_y: params.camDollyY ?? -0.4,
  }
  const signature = createHash('sha256').update(JSON.stringify(sequenceParams))
  for (const script of ['blocking_sequence.py', 'blocking_layout.py']) {
    signature.update(fs.readFileSync(path.join(BLENDER_SCRIPTS_DIR, script)))
  }
  const hash = signature.digest('hex').slice(0, 16)
  const name = `seq-sb-${storyboardId}-${hash}`
  const seqDir = path.join(STORAGE_ROOT, 'blender', name)
  const sequenceUrl = `static/blender/${name}`
  return enqueueBlender(async () => {
    fs.mkdirSync(seqDir, { recursive: true })
    const readFrames = () => fs.readdirSync(seqDir).filter(f => /^frame_\d+\.png$/i.test(f)).sort()
    const existingBefore = readFrames().length
    const cfgPath = path.join(seqDir, 'seq_cfg.json')
    try {
      fs.writeFileSync(cfgPath, JSON.stringify({ ...sequenceParams, output_dir: seqDir }), 'utf-8')
      logTaskStart('Blender', 'blocking-sequence', { storyboardId, existingBefore, durationSec: sequenceParams.duration_sec })
      await runBlenderScript(suite.binPath!, 'blocking_sequence.py', cfgPath, 600_000)
      const frames = readFrames()
      logTaskSuccess('Blender', 'blocking-sequence', { storyboardId, totalFrames: frames.length, resumedFrom: existingBefore })
      return {
        sequence_dir: sequenceUrl,
        frame_count: frames.length,
        resumed_from_frame: existingBefore,
        first_frame: frames[0] ? `${sequenceUrl}/${frames[0]}` : null,
        last_frame: frames.length ? `${sequenceUrl}/${frames[frames.length - 1]}` : null,
      }
    } catch (err: any) {
      logTaskError('Blender', 'blocking-sequence', { storyboardId, error: err?.message })
      throw err
    } finally {
      fs.rmSync(cfgPath, { force: true })
    }
  })
}
