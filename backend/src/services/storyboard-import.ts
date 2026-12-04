/**
 * Layanan Impor Storyboard / Shot dari JSON Hasil AI Chat Eksternal
 * Menangani deduplikasi, normalisasi nama karakter & lokasi, relasi episode, dan penulisan ke database.
 */
import { db, getInsertId, schema } from '../db/index.js'
import { and, eq, isNull } from 'drizzle-orm'
import { now } from '../utils/response.js'
import { logTaskError, logTaskProgress, logTaskSuccess } from '../utils/task-logger.js'
import { sanitizeShotTags } from '../agents/tools/storyboard-tools.js'

export interface RawStoryboardInput {
  shot_number?: number
  storyboard_number?: number
  index?: number
  title?: string
  shot_type?: string
  shotType?: string
  angle?: string
  movement?: string
  location?: string
  time?: string
  description?: string
  dialogue?: string
  result?: string
  atmosphere?: string
  image_prompt?: string
  imagePrompt?: string
  video_prompt?: string
  videoPrompt?: string
  bgm_prompt?: string
  sound_effect?: string
  duration?: number
  scene_id?: number | null
  character_ids?: number[]
  characters?: (string | number)[]
  prop_ids?: number[]
  props?: (string | number)[]
}

export interface StoryboardImportPayload {
  storyboards?: RawStoryboardInput[]
  shots?: RawStoryboardInput[]
  segments?: RawStoryboardInput[]
  replace_existing?: boolean
}

export interface StoryboardImportResult {
  created: number
  totalDuration: number
  characterLinksCreated: number
}

function normalizeKey(str?: string | null): string {
  if (!str) return ''
  return str.toLowerCase().replace(/[\s\-_(),，（）.]+/g, '').trim()
}

/**
 * Eksekusi impor storyboard ke episode tertentu
 */
export async function importStoryboardsForEpisode(
  episodeId: number,
  payload: StoryboardImportPayload | RawStoryboardInput[] | any,
  options?: { replaceExisting?: boolean }
): Promise<StoryboardImportResult> {
  const ts = now()

  // 1. Validasi episode & drama
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) {
    throw new Error(`Episode #${episodeId} tidak ditemukan`)
  }
  const dramaId = ep.dramaId

  // 2. Normalisasi input array
  let rawList: RawStoryboardInput[] = []
  let replaceExisting = options?.replaceExisting ?? true

  if (Array.isArray(payload)) {
    rawList = payload
  } else if (payload && typeof payload === 'object') {
    if (typeof payload.replace_existing === 'boolean') {
      replaceExisting = payload.replace_existing
    }
    if (Array.isArray(payload.storyboards)) {
      rawList = payload.storyboards
    } else if (Array.isArray(payload.shots)) {
      rawList = payload.shots
    } else if (Array.isArray(payload.segments)) {
      rawList = payload.segments
    }
  }

  if (!rawList.length) {
    throw new Error('Tidak ada data storyboard/shot yang valid untuk diimpor')
  }

  logTaskProgress('StoryboardImport', 'start', {
    episodeId,
    dramaId,
    shotsCount: rawList.length,
    replaceExisting,
  })

  // 3. Ambil data aset yang sudah ada pada drama dan episode
  const existingChars = await db.select().from(schema.characters)
    .where(and(eq(schema.characters.dramaId, dramaId), isNull(schema.characters.deletedAt)))
  const existingScenes = await db.select().from(schema.scenes)
    .where(and(eq(schema.scenes.dramaId, dramaId), isNull(schema.scenes.deletedAt)))
  const existingProps = await db.select().from(schema.props)
    .where(and(eq(schema.props.dramaId, dramaId), isNull(schema.props.deletedAt)))

  const epCharLinks = await db.select().from(schema.episodeCharacters).where(eq(schema.episodeCharacters.episodeId, episodeId))
  const linkedCharIds = new Set(epCharLinks.map(l => l.characterId))

  const epSceneLinks = await db.select().from(schema.episodeScenes).where(eq(schema.episodeScenes.episodeId, episodeId))
  const linkedSceneIds = new Set(epSceneLinks.map(l => l.sceneId))

  // Map nama karakter -> characterId
  const charNameToId = new Map<string, number>()
  for (const c of existingChars) {
    charNameToId.set(normalizeKey(c.name), c.id)
  }

  // Map nama scene/location -> sceneId
  const sceneLocationToId = new Map<string, number>()
  for (const s of existingScenes) {
    sceneLocationToId.set(normalizeKey(s.location), s.id)
  }

  // 4. Jika replaceExisting: hapus storyboard lama episode ini
  if (replaceExisting) {
    const oldStoryboards = await db.select().from(schema.storyboards)
      .where(eq(schema.storyboards.episodeId, episodeId))
    for (const old of oldStoryboards) {
      await db.delete(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, old.id))
      await db.delete(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, old.id))
    }
    await db.delete(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId))
  }

  // 5. Iterasi dan simpan setiap storyboard
  let createdCount = 0
  let totalDuration = 0
  let charLinksCreated = 0

  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i]
    const shotNumber = Number(raw.shot_number || raw.storyboard_number || raw.index || (i + 1))
    const title = sanitizeShotTags((raw.title || `Shot ${shotNumber}`).trim())
    const shotType = (raw.shot_type || raw.shotType || 'Medium Shot').trim()
    const angle = (raw.angle || 'Eye-level').trim()
    const movement = (raw.movement || 'Static').trim()
    const location = (raw.location || '').trim()
    const time = (raw.time || 'Siang').trim()
    const description = sanitizeShotTags((raw.description || '').trim())
    const atmosphere = (raw.atmosphere || '').trim()
    const result = (raw.result || '').trim()
    const imagePrompt = (raw.image_prompt || raw.imagePrompt || '').trim()
    const videoPrompt = sanitizeShotTags((raw.video_prompt || raw.videoPrompt || '').trim())
    const duration = Number(raw.duration) > 0 ? Number(raw.duration) : 4

    totalDuration += duration

    // Tentukan sceneId berdasarkan location atau id
    let sceneId: number | null = raw.scene_id ? Number(raw.scene_id) : null
    if (!sceneId && location) {
      const matchedSceneId = sceneLocationToId.get(normalizeKey(location))
      if (matchedSceneId) {
        sceneId = matchedSceneId
      }
    }

    // Jika ada sceneId dan belum terhubung ke episode, hubungkan
    if (sceneId && !linkedSceneIds.has(sceneId)) {
      await db.insert(schema.episodeScenes).values({
        episodeId,
        sceneId,
        createdAt: ts,
      })
      linkedSceneIds.add(sceneId)
    }

    // Simpan baris storyboard
    const insertRes = await db.insert(schema.storyboards).values({
      episodeId,
      storyboardNumber: shotNumber,
      title,
      sceneId,
      location,
      time,
      shotType,
      angle,
      movement,
      description,
      dialogue: typeof raw.dialogue === 'string' ? raw.dialogue.trim() : undefined,
      soundEffect: typeof raw.sound_effect === 'string' ? raw.sound_effect.trim() : undefined,
      bgmPrompt: typeof raw.bgm_prompt === 'string' ? raw.bgm_prompt.trim() : undefined,
      atmosphere,
      result,
      imagePrompt,
      videoPrompt,
      duration,
      createdAt: ts,
      updatedAt: ts,
    })

    const storyboardId = getInsertId(insertRes)
    createdCount++

    // Tentukan characterIds
    const resolvedCharIds = new Set<number>()

    // Dari array number character_ids
    if (Array.isArray(raw.character_ids)) {
      for (const cid of raw.character_ids) {
        if (typeof cid === 'number' && cid > 0) resolvedCharIds.add(cid)
      }
    }

    // Dari array string / number characters
    if (Array.isArray(raw.characters)) {
      for (const item of raw.characters) {
        if (typeof item === 'number' && item > 0) {
          resolvedCharIds.add(item)
        } else if (typeof item === 'string' && item.trim()) {
          const matchedId = charNameToId.get(normalizeKey(item))
          if (matchedId) resolvedCharIds.add(matchedId)
        }
      }
    }

    // Hubungkan karakter ke storyboard & episode
    for (const charId of resolvedCharIds) {
      await db.insert(schema.storyboardCharacters).values({
        storyboardId,
        characterId: charId,
      })
      charLinksCreated++

      if (!linkedCharIds.has(charId)) {
        await db.insert(schema.episodeCharacters).values({
          episodeId,
          characterId: charId,
          createdAt: ts,
        })
        linkedCharIds.add(charId)
      }
    }
  }

  logTaskSuccess('StoryboardImport', 'complete', {
    episodeId,
    created: createdCount,
    totalDuration,
    charLinksCreated,
  })

  return {
    created: createdCount,
    totalDuration,
    characterLinksCreated: charLinksCreated,
  }
}
