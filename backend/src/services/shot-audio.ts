import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { db, schema } from '../db/index.js'
import { getContentLanguage } from './app-settings.js'
import { buildShotDialogPayload } from './elevenlabs-dialogue.js'
import { callTextToDialogue, getElevenLabsSettings, listElevenLabsVoices, withElevenLabsKeys } from './elevenlabs.js'
import { assignAutomaticVoices } from './automatic-voices.js'
import { dialogueTimings } from './shot-lip-sync.js'
import { ffmpeg, checkFfmpegSuite } from '../utils/ffmpeg.js'
import { STORAGE_ROOT } from '../utils/paths.js'
import { getEpisodeAudioRevision } from './episode-audio.js'

const active = new Set<number>()
function context(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('ID shot tidak valid.')
  const shot = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, id)).get()
  if (!shot) throw new HTTPException(404, { message: 'Shot tidak ditemukan.' })
  const episode = db.select().from(schema.episodes)
    .where(and(eq(schema.episodes.id, shot.episodeId), isNull(schema.episodes.deletedAt))).get()
  if (!episode) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  if (episode.audioMode === 'native') throw new Error('Mode hemat aktif: suara akan dibuat bersama video. Pilih mode audio terpisah untuk memakai ElevenLabs.')
  const characters = db.select({ id: schema.characters.id, name: schema.characters.name, voiceId: schema.characters.voiceId,
    description: schema.characters.description, appearance: schema.characters.appearance, voiceDirection: schema.characters.voiceDirection })
    .from(schema.characters).innerJoin(schema.episodeCharacters, eq(schema.episodeCharacters.characterId, schema.characters.id))
    .where(and(eq(schema.episodeCharacters.episodeId, episode.id), eq(schema.characters.dramaId, episode.dramaId), isNull(schema.characters.deletedAt))).all()
  return { shot, characters }
}

export async function planShotAudio(id: number, options: { allowMultipleTakes?: boolean } = {}) {
  let { shot, characters } = context(id)
  const language = await getContentLanguage(shot.episodeId)
  // Validate every dialogue line before fetching voices or saving assignments.
  const validation = buildShotDialogPayload(shot.dialogue || '', characters.map(character => ({
    ...character, voiceId: character.voiceId || `auto-${character.id}`,
  })), language, options)
  const missing = new Set(characters.filter(character => !character.voiceId).map(character => `auto-${character.id}`))
  if (validation.inputs.some(input => missing.has(input.voice_id))) {
    const voices = await withElevenLabsKeys(listElevenLabsVoices)
    // Re-read after the network request so concurrent shots reuse the same saved cast.
    db.transaction(() => {
      const current = context(id)
      buildShotDialogPayload(current.shot.dialogue || '', current.characters.map(character => ({
        ...character, voiceId: character.voiceId || `auto-${character.id}`,
      })), language, options)
      const assigned = assignAutomaticVoices(current.characters, voices, language)
      for (const character of assigned) {
        if (current.characters.find(item => item.id === character.id)?.voiceId === character.voiceId) continue
        db.update(schema.characters).set({ voiceId: character.voiceId, updatedAt: new Date().toISOString() })
          .where(and(eq(schema.characters.id, character.id), isNull(schema.characters.deletedAt))).run()
      }
    })
    ;({ shot, characters } = context(id))
  }
  const payload = buildShotDialogPayload(shot.dialogue || '', characters, language, options)
  return { shot, payload }
}

function audioDuration(file: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(file, ['-rw_timeout', '10000000'], (error, metadata) => {
      const duration = Number(metadata?.format.duration)
      if (error || !metadata?.streams.some(stream => stream.codec_type === 'audio') || !Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Hasil audio tidak dapat dibaca. Audio lama tetap tersimpan.')); return
      }
      resolve(duration)
    })
  })
}

export async function generateShotAudio(id: number, replace = false) {
  if (active.has(id)) throw new HTTPException(409, { message: 'Audio shot ini sedang dibuat. Tunggu sampai selesai.' })
  active.add(id)
  let file: string | undefined
  try {
    if (getEpisodeAudioRevision(context(id).shot.episodeId)) {
      throw new HTTPException(409, { message: 'Lepas kunci Audio Induk untuk membuat audio per shot.' })
    }
    if (!getElevenLabsSettings().configured) throw new Error('Simpan API key ElevenLabs pada pengaturan suara terlebih dahulu.')
    const { shot, payload } = await planShotAudio(id)
    if (shot.audioUrl && !replace) throw new HTTPException(409, { message: 'Shot sudah memiliki audio. Pilih Buat Ulang untuk menggantinya.' })
    if (!(await checkFfmpegSuite()).ffprobe) throw new Error('FFprobe diperlukan untuk membaca durasi audio. Perbaiki instalasi FFprobe sebelum generate.')
    const { audio, voiceSegments } = await withElevenLabsKeys(key => callTextToDialogue(payload, key))
    const name = `shot-${shot.storyboardNumber}-${randomUUID()}.mp3`
    const directory = path.join(STORAGE_ROOT, 'audio')
    await fs.mkdir(directory, { recursive: true })
    file = path.join(directory, name)
    await fs.writeFile(file, audio, { flag: 'wx' })
    const duration = await audioDuration(file)
    const timings = dialogueTimings(voiceSegments, payload.inputs, duration)
    if (timings) await fs.writeFile(`${file}.timing.json`, JSON.stringify({ dialogue: shot.dialogue, timings }), { flag: 'wx' })
    // Never overwrite a reset, imported dialogue, uploaded replacement, or changed voice mapping.
    const current = await planShotAudio(id)
    if (getEpisodeAudioRevision(current.shot.episodeId) || current.shot.updatedAt !== shot.updatedAt ||
      JSON.stringify(current.payload) !== JSON.stringify(payload)) {
      throw new HTTPException(409, { message: 'Data shot berubah saat audio dibuat. Hasil tidak dipasang; periksa dialog sebelum mencoba lagi.' })
    }
    const saved = db.update(schema.storyboards).set({ audioUrl: `static/audio/${name}`, audioName: `shot-${shot.storyboardNumber}-elevenlabs.mp3`,
      composedVideoUrl: shot.videoUrl ? null : undefined,
      lipSyncVideoUrl: null,
      duration: Math.max(Number(shot.duration || 0), Math.ceil(duration)), updatedAt: new Date().toISOString() })
      .where(and(eq(schema.storyboards.id, id), eq(schema.storyboards.updatedAt, shot.updatedAt)))
      .returning({ audio_url: schema.storyboards.audioUrl, audio_name: schema.storyboards.audioName, duration: schema.storyboards.duration }).get()
    if (!saved) throw new HTTPException(409, { message: 'Data shot berubah saat audio dibuat. Hasil tidak dipasang.' })
    file = undefined
    return { ...saved, audio_duration: duration, has_existing_video: !!(shot.videoUrl || shot.composedVideoUrl) }
  } finally {
    if (file) await Promise.all([file, `${file}.timing.json`].map(asset => fs.unlink(asset).catch(() => {})))
    active.delete(id)
  }
}
