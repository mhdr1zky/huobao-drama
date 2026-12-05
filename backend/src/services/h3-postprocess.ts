import fs from 'node:fs/promises'
import path from 'node:path'
import { createWriteStream } from 'node:fs'
import { randomInt, randomUUID } from 'node:crypto'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'
import { and, desc, eq, isNull } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { checkFfmpegSuite, ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { now } from '../utils/response.js'
import { getConfigById } from './ai.js'
import { type AIConfig } from './adapters/types.js'
import { joinProviderUrl } from './adapters/url.js'
import { VastAIVideoAdapter } from './adapters/vastai-video.js'
import { pollComfyVideo, uploadMediaToComfyUI } from './comfyui-client.js'
import { getEpisodeAudioRevision } from './episode-audio.js'
import { safeTaskError } from './video-download.js'
import { getVastRenderEndpoint, isVastAutoRent } from './vastai.js'
import { dlssChunks, dlssGraph, faceRefineGraph, rifeChunks, rifeGraph, type PostGraph } from './h3-post-workflows.js'
import { renderInputArchive } from './render-input-review.js'

const { storyboards, episodes, sysTask, storyboardCharacters, characters, archivedRenderInputs } = schema
const taskType = 'h3_postprocess'
type Shot = typeof storyboards.$inferSelect
type Task = typeof sysTask.$inferSelect
type Options = { upscale: boolean; faceIds: number[]; configId?: number; vastInstanceId?: number }
type PostInputs = {
  video: string
  audio: string | null
  dialogue: string | null
  firstFrame: string | null
  revision?: string
  renderInputs?: string
  faces: string[]
  upscale: boolean
  applied?: boolean
}

function activeVideo(shot: Shot) {
  return shot.composedVideoUrl || shot.lipSyncVideoUrl || shot.videoUrl
}

function localMedia(url: string) {
  const relative = url.replace(/^\//, '')
  if (!/^static\/(?:[\w.-]+\/)*[\w.-]+$/u.test(relative)
    || relative.split('/').some(part => part === '.' || part === '..')) {
    throw new Error('Pascaproduksi memerlukan berkas video dan referensi lokal.')
  }
  return path.join(STORAGE_ROOT, relative.slice('static/'.length))
}

function inspectVideo(file: string) {
  return new Promise<{ frames: number; fps: number; width: number; height: number; hasAudio: boolean }>((resolve, reject) => {
    ffmpeg.ffprobe(file, (error, data) => {
      if (error) return reject(error)
      const video = data.streams.find(stream => stream.codec_type === 'video')
      const [num, den] = (video?.avg_frame_rate || video?.r_frame_rate || '').split('/').map(Number)
      const fps = num / den
      const frames = Number(video?.nb_frames) || Math.round(Number(video?.duration || data.format.duration) * fps)
      if (!video?.width || !video.height || !Number.isFinite(fps) || !frames) {
        return reject(new Error('Frame video sumber tidak dapat dibaca.'))
      }
      resolve({ fps, frames, width: video.width, height: video.height,
        hasAudio: data.streams.some(stream => stream.codec_type === 'audio') })
    })
  })
}

function encode(command: ReturnType<typeof ffmpeg>, output: string) {
  return new Promise<void>((resolve, reject) => command.output(output)
    .on('end', () => resolve()).on('error', reject).run())
}

async function checkNodes(config: AIConfig, graphs: PostGraph[]) {
  const nodes = [...new Set(graphs.flatMap(graph => Object.values(graph).map(node => node.class_type)))]
  const missing = await Promise.all(nodes.map(async name => {
    const response = await fetch(joinProviderUrl(config.baseUrl, '', `/object_info/${encodeURIComponent(name)}`), {
      headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : undefined, signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 404) return name
    if (!response.ok) throw new Error(`ComfyUI tidak dapat diperiksa (HTTP ${response.status}).`)
    return Object.hasOwn(await response.json(), name) ? null : name
  }))
  const absent = missing.filter(Boolean)
  if (absent.length) throw new Error(`Workflow pascaproduksi belum tersedia di ComfyUI: ${absent.join(', ')}.`)
}

async function runGraph(taskId: number, config: AIConfig, graph: PostGraph, destination: string) {
  const adapter = new VastAIVideoAdapter()
  const request = adapter.buildGenerateRequest(config, { id: taskId, model: config.model, prompt: '', comfyGraph: graph })
  const response = await fetch(request.url, { method: request.method, headers: request.headers,
    body: JSON.stringify(request.body), signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`ComfyUI menolak workflow pascaproduksi (HTTP ${response.status}).`)
  const promptId = adapter.parseGenerateResponse(await response.json()).taskId
  if (!promptId) throw new Error('ComfyUI tidak mengembalikan nomor tugas.')
  const video = await pollComfyVideo(adapter, config, promptId, { attempts: 360, intervalMs: 5000 }, AbortSignal.timeout(30 * 60_000))
  if (new URL(video).origin !== new URL(config.baseUrl).origin) throw new Error('Alamat unduhan ComfyUI berubah.')
  const output = await fetch(video, { headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : undefined,
    signal: AbortSignal.timeout(120_000) })
  if (!output.ok || !output.body) throw new Error('Video pascaproduksi gagal diunduh.')
  await pipeline(output.body as unknown as NodeReadableStream<Uint8Array>, createWriteStream(destination))
}

async function joinParts(directory: string, stage: string, names: string[], output: string) {
  const list = path.join(directory, `${stage}.txt`)
  const files = names.map(name => {
    const filename = path.join(directory, name).replace(/\\/g, '/').replaceAll("'", "'\\''")
    return `file '${filename}'`
  })
  await fs.writeFile(list, files.join('\n'), 'utf8')
  await encode(ffmpeg(list).inputOptions(['-f', 'concat', '-safe', '0']).outputOptions(['-an', '-c:v', 'copy']), output)
}

async function executePost(task: Task, inputs: PostInputs, config: AIConfig) {
  let directory: string | undefined
  let output: string | undefined
  let completed = false
  const stage = (value: string) => db.update(sysTask).set({ stage: value, updatedAt: now() }).where(eq(sysTask.id, task.id)).run()
  try {
    const source = localMedia(inputs.video)
    const info = await inspectVideo(source)
    if (Math.abs(info.fps - 24) > 0.03 && Math.abs(info.fps - 60) > 0.03) {
      throw new Error('Pascaproduksi H3 memerlukan video sumber 24 fps atau 60 fps.')
    }
    if (info.frames < 2) throw new Error('Pascaproduksi memerlukan setidaknya dua frame.')
    if (info.fps > 30 && !inputs.upscale && !inputs.faces.length) throw new Error('Video sumber sudah 60 fps.')
    const rife = info.fps < 30
    const graphChecks = []
    if (inputs.faces.length) graphChecks.push(await faceRefineGraph('', '', '', 0))
    if (rife) graphChecks.push(rifeGraph('', 0, 2, ''))
    if (inputs.upscale) graphChecks.push(dlssGraph('', 0, 2, ''))
    await checkNodes(config, graphChecks)

    const staging = path.join(STORAGE_ROOT, 'temp')
    await fs.mkdir(staging, { recursive: true })
    directory = await fs.mkdtemp(path.join(staging, `h3-post-${task.id}-`))
    const work = directory
    const uploadVideo = (file: string) => uploadMediaToComfyUI(config.baseUrl, config.apiKey, file, 'video')
    const prefix = (label: string) => `huobao/post-${task.id}-${label}`
    let current = source
    if (inputs.faces.length) {
      stage('facerefine')
      if (!info.hasAudio) {
        current = path.join(work, 'face-source.mp4')
        await encode(ffmpeg(source).input('anullsrc=r=48000:cl=stereo').inputFormat('lavfi')
          .outputOptions(['-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-shortest']), current)
      }
      for (const [index, face] of inputs.faces.entries()) {
        const video = await uploadVideo(current)
        const image = await uploadMediaToComfyUI(config.baseUrl, config.apiKey, localMedia(face))
        current = path.join(work, `face-${index}.mp4`)
        await runGraph(task.id, config,
          await faceRefineGraph(video, image, prefix(`face-${index}`), randomInt(2 ** 32), rife ? 24 : 60), current)
        const refined = await inspectVideo(current)
        if (refined.frames !== info.frames || Math.abs(refined.fps - info.fps) > 0.03) {
          throw new Error('FaceRefine mengubah jumlah frame atau laju video.')
        }
      }
    }

    if (rife) {
      stage('rife')
      const video = await uploadVideo(current)
      const files: string[] = []
      for (const [index, chunk] of rifeChunks(info.frames).entries()) {
        const raw = path.join(work, `rife-raw-${index}.mp4`)
        await runGraph(task.id, config, rifeGraph(video, chunk.start, chunk.count, prefix(`rife-${index}`)), raw)
        const result = await inspectVideo(raw)
        if (Math.abs(result.frames - chunk.outputFrames) > 3 || Math.abs(result.fps - 60) > 0.03) {
          throw new Error('Jumlah frame hasil RIFE meleset dari timeline.')
        }
        const name = `rife-${index}.mp4`
        await encode(ffmpeg(raw).noAudio().videoFilters('tpad=stop_mode=clone:stop=3')
          .outputOptions(['-frames:v', String(chunk.outputFrames), '-c:v', 'libx264', '-pix_fmt', 'yuv420p']), path.join(work, name))
        files.push(name)
      }
      current = path.join(work, 'rife.mp4')
      await joinParts(work, 'rife', files, current)
    }

    const frameCount = rife ? Math.round(info.frames * 2.5) : info.frames
    if (inputs.upscale) {
      stage('dlss')
      const video = await uploadVideo(current)
      const files: string[] = []
      for (const [index, chunk] of dlssChunks(frameCount).entries()) {
        const name = `dlss-${index}.mp4`
        const part = path.join(work, name)
        await runGraph(task.id, config, dlssGraph(video, chunk.start, chunk.count, prefix(`dlss-${index}`)), part)
        const result = await inspectVideo(part)
        if (result.frames !== chunk.count || Math.abs(result.fps - 60) > 0.03
          || result.width !== info.width * 2 || result.height !== info.height * 2) {
          throw new Error('Hasil DLSS tidak sesuai jumlah frame, resolusi 2×, atau laju 60 fps.')
        }
        files.push(name)
      }
      current = path.join(work, 'dlss.mp4')
      await joinParts(work, 'dlss', files, current)
    }

    stage('muxing')
    await fs.mkdir(path.join(STORAGE_ROOT, 'videos'), { recursive: true })
    const relative = `static/videos/h3-post-${task.id}-${randomUUID()}.mp4`
    output = localMedia(relative)
    const command = ffmpeg(current).input(source)
    await encode(command.outputOptions(['-map', '0:v:0', '-map', '1:a:0?', '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart']), output)
    const final = await inspectVideo(output)
    if (final.frames !== frameCount || Math.abs(final.fps - 60) > 0.03) {
      throw new Error('Pascaproduksi tidak mempertahankan timeline 60 fps.')
    }
    db.update(sysTask).set({ status: 'completed', stage: 'completed', localPath: relative, completedAt: now(), updatedAt: now() })
      .where(eq(sysTask.id, task.id)).run()
    completed = true
  } catch (error) {
    db.update(sysTask).set({ status: 'failed', stage: 'failed', errorMsg: safeTaskError(error), completedAt: now(), updatedAt: now() })
      .where(eq(sysTask.id, task.id)).run()
  } finally {
    if (directory) await fs.rm(directory, { recursive: true, force: true }).catch(() => {})
    if (!completed && output) await fs.unlink(output).catch(() => {})
  }
}

export function shotPostHistory(shotId: number) {
  return db.select().from(sysTask).where(and(eq(sysTask.type, taskType), eq(sysTask.storyboardId, shotId)))
    .orderBy(desc(sysTask.id)).limit(5).all().map(task => ({
      id: task.id, status: task.status, stage: task.stage, video: task.localPath, error: task.errorMsg,
      applied: (JSON.parse(task.params || '{}') as PostInputs).applied === true,
    }))
}

export async function startShotPostprocess(shot: Shot, options: Options) {
  const video = activeVideo(shot)
  if (!video) throw new Error('Shot belum mempunyai video yang disetujui.')
  const episode = db.select().from(episodes).where(eq(episodes.id, shot.episodeId)).get()
  const configId = options.configId ?? episode?.videoConfigId
  const config = configId ? await getConfigById(configId) : null
  if (!config || !['comfyui', 'vastai', 'runpod'].includes(config.provider)
    || /api\.runpod\.ai\/v2/i.test(config.baseUrl)) {
    throw new Error('Pilih konfigurasi video yang memakai endpoint ComfyUI aktif.')
  }
  const original = db.select().from(sysTask).where(and(eq(sysTask.storyboardId, shot.id),
    eq(sysTask.localPath, video), eq(sysTask.type, 'video'), eq(sysTask.status, 'completed'))).orderBy(desc(sysTask.id)).get()
  if (config.provider === 'vastai' && isVastAutoRent(config.baseUrl)) {
    const instanceId = options.vastInstanceId ?? JSON.parse(original?.params ?? '{}').vastInstanceId
    if (!instanceId) throw new Error('Pilih pod Vast.ai yang sudah aktif. Pascaproduksi tidak menyewa pod otomatis.')
    config.baseUrl = await getVastRenderEndpoint(config.apiKey, instanceId)
    config.apiKey = ''
  }
  await fs.access(localMedia(video))
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) throw new Error('Pascaproduksi memerlukan FFmpeg dan FFprobe.')
  const faces = []
  for (const id of options.faceIds) {
    const face = db.select({ url: characters.faceImageUrl }).from(storyboardCharacters)
      .innerJoin(characters, eq(storyboardCharacters.characterId, characters.id))
      .where(and(eq(storyboardCharacters.storyboardId, shot.id), eq(characters.id, id), isNull(characters.deletedAt))).get()
    if (!face?.url) throw new Error(`Tambahkan acuan wajah lokal untuk karakter ${id} pada shot ini.`)
    await fs.access(localMedia(face.url))
    faces.push(face.url)
  }
  const archive = db.select({ inputs: archivedRenderInputs.inputs }).from(archivedRenderInputs)
    .where(and(eq(archivedRenderInputs.storyboardId, shot.id), eq(archivedRenderInputs.videoUrl, video))).get()
  const inputs: PostInputs = { video, audio: shot.audioUrl, revision: getEpisodeAudioRevision(shot.episodeId)?.id,
    dialogue: shot.dialogue, firstFrame: shot.firstFrameImage,
    faces, upscale: options.upscale, renderInputs: (original && renderInputArchive(original)?.inputs) ?? archive?.inputs }
  const task = db.transaction(tx => {
    const pending = tx.select({ id: sysTask.id }).from(sysTask)
      .where(and(eq(sysTask.type, taskType), eq(sysTask.storyboardId, shot.id), eq(sysTask.status, 'processing'))).get()
    if (pending) throw new Error('Pascaproduksi shot ini masih berjalan.')
    return tx.insert(sysTask).values({ type: taskType, storyboardId: shot.id, dramaId: episode?.dramaId, configId,
      provider: config.provider, model: config.model, status: 'processing', stage: 'checking', params: JSON.stringify(inputs),
      createdAt: now(), updatedAt: now() }).returning().get()
  })
  void executePost(task, inputs, config)
  return task.id
}

export function applyShotPostprocess(shotId: number, taskId: number) {
  return db.transaction(tx => {
    const task = tx.select().from(sysTask).where(and(eq(sysTask.id, taskId), eq(sysTask.storyboardId, shotId),
      eq(sysTask.type, taskType), eq(sysTask.status, 'completed'))).get()
    const shot = tx.select().from(storyboards).where(and(eq(storyboards.id, shotId), isNull(storyboards.deletedAt))).get()
    if (!task?.localPath || !shot) throw new Error('Hasil pascaproduksi belum tersedia.')
    const inputs = JSON.parse(task.params || '{}') as PostInputs
    if (inputs.applied) return
    if (activeVideo(shot) !== inputs.video || shot.audioUrl !== inputs.audio
      || shot.dialogue !== inputs.dialogue || shot.firstFrameImage !== inputs.firstFrame
      || getEpisodeAudioRevision(shot.episodeId)?.id !== inputs.revision) {
      throw new Error('Video, dialog, acuan pembuka, atau Audio Induk berubah. Jalankan pascaproduksi dari versi terbaru.')
    }
    if (inputs.renderInputs) tx.insert(archivedRenderInputs).values({
      storyboardId: shot.id, videoUrl: task.localPath, inputs: inputs.renderInputs,
    }).onConflictDoNothing().run()
    tx.update(storyboards).set({ composedVideoUrl: task.localPath, updatedAt: now() }).where(eq(storyboards.id, shot.id)).run()
    tx.update(sysTask).set({ params: JSON.stringify({ ...inputs, applied: true }), updatedAt: now() }).where(eq(sysTask.id, task.id)).run()
  })
}
