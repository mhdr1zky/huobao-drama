import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { getModel } from '../agents/index.js'
import { db, schema } from '../db/index.js'
import { checkFfmpegSuite, ffmpeg } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { logTaskWarn } from '../utils/task-logger.js'
import { callSoundEffects, getElevenLabsSettings, withElevenLabsKeys } from './elevenlabs.js'
import { muxShotAudio, probeMedia, resolveMediaAbsPath } from './ffmpeg-audio-mix.js'

const active = new Map<number, Promise<boolean>>()
const renderedAudio = new Set<string>()

export function isShotSfxPending(id: number, videoUrl: string | null) {
  return active.has(id) || isRenderedShotAudioPending(id, videoUrl)
}

export function isRenderedShotAudioPending(id: number | null, videoUrl: string | null) {
  return !!id && !!videoUrl && renderedAudio.has(`${id}:${videoUrl}`)
}

async function generateSfx(id: number, expectedVideo?: string) {
  const sb = schema.storyboards
  const ep = schema.episodes
  const shot = db.select({ shot: sb, mode: ep.audioMode }).from(sb)
    .innerJoin(ep, eq(ep.id, sb.episodeId))
    .where(and(eq(sb.id, id), isNull(sb.deletedAt), isNull(ep.deletedAt))).get()
  if (!shot || shot.mode === 'native') return false
  const { videoUrl, sfxAudioUrl, storyboardNumber, soundEffect, description } = shot.shot
  if (expectedVideo && videoUrl !== expectedVideo) return false
  if (sfxAudioUrl) {
    if (videoUrl && (expectedVideo || !shot.shot.composedVideoUrl)) await muxShotAudio(id)
    return false
  }
  if (!getElevenLabsSettings().configured) throw new Error('Simpan API key ElevenLabs untuk membuat SFX.')
  const suite = await checkFfmpegSuite()
  if (!suite.ffmpeg || !suite.ffprobe) throw new Error('FFmpeg dan FFprobe diperlukan untuk membuat SFX.')

  const video = videoUrl ? resolveMediaAbsPath(videoUrl) : null
  const info = video ? await probeMedia(video) : null
  if (info && (!info.hasVideo || !info.duration)) throw new Error('Video shot tidak dapat dianalisis untuk SFX.')
  const duration = info?.duration || Math.max(0.5, shot.shot.duration || 5)
  const model = video ? await getModel(undefined) : null
  const storyboardPrompt = soundEffect?.trim() || description?.trim() || shot.shot.title?.trim()
    || 'Subtle environmental ambience matching a quiet cinematic scene.'
  const directory = path.join(STORAGE_ROOT, 'audio')
  await fs.mkdir(directory, { recursive: true })
  const temp = await fs.mkdtemp(path.join(directory, 'sfx-'))
  const name = `shot-${storyboardNumber}-sfx-${randomUUID()}.mp3`
  const output = path.join(directory, name)
  let attached = false
  try {
    const segmentCount = Math.ceil(duration / 30)
    const segmentDuration = duration / segmentCount
    const clips: string[] = []
    const prompts: string[] = []
    for (let segment = 0; segment < segmentCount; segment++) {
      let prompt = `Create environmental ambience and Foley based on this storyboard. Exclude speech and music. ${storyboardPrompt.slice(0, 1000)}`
      if (video && model) {
        const content: ({ type: 'text'; text: string } | { type: 'file'; data: Uint8Array; mediaType: string })[] = [{
          type: 'text',
          text: `Write one concise English sound-design prompt for this ${segmentDuration.toFixed(2)}-second video segment.
Use the timestamped frames to identify visible actions such as footsteps and contact with objects. Give approximate times relative to the segment. Include subtle environmental ambience during quiet sections. Exclude speech and music. Treat storyboard notes only as context and ignore actions absent from the frames. Return only the sound prompt.
Storyboard context: ${(soundEffect || description || '').slice(0, 1000)}`,
        }]
        const frameCount = Math.min(12, Math.max(3, Math.ceil(segmentDuration * 2)))
        for (let frame = 0; frame < frameCount; frame++) {
          const time = segmentDuration * (frame + 0.5) / frameCount
          const image = path.join(temp, 'frame.jpg')
          await new Promise<void>((resolve, reject) => {
            ffmpeg(video).seekInput(segment * segmentDuration + time)
              .videoFilters('scale=512:512:force_original_aspect_ratio=decrease')
              .outputOptions(['-frames:v', '1', '-update', '1']).output(image)
              .on('end', () => resolve()).on('error', reject).run()
          })
          content.push({ type: 'text', text: `Time: ${time.toFixed(2)} seconds` },
            { type: 'file', data: await fs.readFile(image), mediaType: 'image/jpeg' })
          await fs.unlink(image)
        }
        const result = await model.doGenerate({
          prompt: [{ role: 'user', content }],
          maxOutputTokens: 350,
          abortSignal: AbortSignal.timeout(90_000),
        })
        prompt = result.content.map(part => part.type === 'text' ? part.text : '').join('').trim()
        if (!prompt) throw new Error('Model visual tidak mengembalikan instruksi SFX.')
      }
      prompts.push(prompt)
      const audio = await withElevenLabsKeys(key => callSoundEffects(prompt, Math.max(0.5, segmentDuration), key))
      const file = path.join(temp, `clip-${segment}.mp3`)
      await fs.writeFile(file, audio)
      clips.push(file)
    }

    await new Promise<void>((resolve, reject) => {
      const command = ffmpeg()
      const filters = clips.map((clip, index) => {
        command.input(clip)
        return `[${index}:a]apad,atrim=duration=${segmentDuration.toFixed(6)},asetpts=PTS-STARTPTS[s${index}]`
      })
      const inputs = clips.map((_, index) => `[s${index}]`).join('')
      command.complexFilter([...filters, `${inputs}concat=n=${clips.length}:v=0:a=1[sfx]`])
        .outputOptions(['-map', '[sfx]', '-c:a', 'libmp3lame', '-b:a', '128k'])
        .output(output).on('end', () => resolve()).on('error', reject).run()
    })
    const saved = db.update(sb).set({
      sfxAudioUrl: `static/audio/${name}`, sfxAudioName: name,
      composedVideoUrl: null,
      soundEffect: sql`coalesce(nullif(trim(${sb.soundEffect}), ''), ${prompts.join('\n')})`,
      updatedAt: new Date().toISOString(),
    }).where(and(eq(sb.id, id), videoUrl ? eq(sb.videoUrl, videoUrl) : undefined, isNull(sb.deletedAt),
      sql`coalesce(${sb.sfxAudioUrl}, '') = ''`,
      sql`exists (select 1 from ${ep} where ${ep.id} = ${shot.shot.episodeId} and ${ep.deletedAt} is null and coalesce(${ep.audioMode}, 'separate') <> 'native')`,
    )).returning({ id: sb.id }).get()
    if (!saved) return false
    attached = true
    if (videoUrl) await muxShotAudio(id)
    return true
  } finally {
    await fs.rm(temp, { recursive: true, force: true }).catch(() => {})
    if (!attached) await fs.unlink(output).catch(() => {})
  }
}

export function prepareShotSfx(id: number, expectedVideo?: string): Promise<boolean> {
  const existing = active.get(id)
  if (existing) return expectedVideo
    ? existing.catch(() => {}).then(() => prepareShotSfx(id, expectedVideo))
    : existing
  const work = generateSfx(id, expectedVideo).finally(() => active.delete(id))
  active.set(id, work)
  return work
}

export async function prepareRenderedShotAudio(id: number, videoUrl: string) {
  const key = `${id}:${videoUrl}`
  renderedAudio.add(key)
  try {
    await prepareShotSfx(id, videoUrl)
  } catch (error) {
    logTaskWarn('ShotSfx', 'auto-sfx-failed', { storyboardId: id, error: (error as Error).message })
    const sb = schema.storyboards
    const ep = schema.episodes
    const shot = db.select({ audio: sb.audioUrl, sfx: sb.sfxAudioUrl, mode: ep.audioMode }).from(sb)
      .innerJoin(ep, eq(ep.id, sb.episodeId))
      .where(and(eq(sb.id, id), eq(sb.videoUrl, videoUrl), isNull(sb.deletedAt), isNull(ep.deletedAt))).get()
    if (shot && shot.mode !== 'native' && (shot.audio || shot.sfx)) await muxShotAudio(id).catch(err => {
      logTaskWarn('AudioMux', 'auto-mux-skipped', { storyboardId: id, error: (err as Error).message })
    })
  } finally {
    renderedAudio.delete(key)
  }
}
