/**
 * Isolated storyboard draft for one Generate Storyboard request.
 *
 * The agent validates and stages every batch in memory. Nothing in the episode
 * is replaced until the agent explicitly finalizes the drafted episode. The
 * final write is one SQLite transaction and refuses to overwrite a storyboard
 * or script that changed after the request started.
 */
import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db, getInsertId, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { parseDialogueLine } from './elevenlabs-dialogue.js'
import { dialogueLines } from './shot-lip-sync.js'

export interface StoryboardDraftRow {
  shot_number: number
  title?: string
  shot_type?: string
  angle?: string
  movement?: string
  location?: string
  time?: string
  dialogue?: string
  description?: string
  result?: string
  atmosphere?: string
  image_prompt?: string
  video_prompt?: string
  bgm_prompt?: string
  sound_effect?: string
  duration?: number
  scene_id?: number | null
  character_ids?: number[]
  prop_ids?: number[]
}

export interface StoryboardDraft {
  requestId: string
  episodeId: number
  dramaId: number
  /** Snapshot of the episode script and storyboard rows taken before the agent ran. */
  baseline: string
  rows: Map<number, StoryboardDraftRow>
  finalized: boolean
}

export class StoryboardDraftError extends Error {
  issues: string[]
  shotNumber?: number
  constructor(message: string, issues: string[] = [message], shotNumber?: number) {
    super(message)
    this.name = 'StoryboardDraftError'
    this.issues = issues
    this.shotNumber = shotNumber
  }
}

type Framing = 'ECU' | 'CU' | 'MCU' | 'MS' | 'WS' | 'TWO' | 'OTS'

/**
 * The app historically accepted many spellings for the same framing. Validate
 * against a canonical list so "Close up", "CLOSE-UP", "CU", and "Close-up"
 * cannot slip through as different values.
 */
const FRAMING_PATTERNS: Array<{ framing: Framing; pattern: RegExp }> = [
  { framing: 'ECU', pattern: /(extreme\s*close[\s-]?up|extreme\s*closeup|\bxcu\b|\becu\b|大特写|超大特写|익스트림\s*클로즈업|エクストリーム\s*クローズアップ)/gi },
  { framing: 'MCU', pattern: /(medium\s*close[\s-]?up|medium\s*closeup|\bmcu\b|中近景|미디엄\s*클로즈업|ミディアム\s*クローズアップ)/gi },
  { framing: 'TWO', pattern: /(two[\s-]?shot|2[\s-]?shot|双人镜头|투\s*샷|ツー\s*ショット)/gi },
  { framing: 'OTS', pattern: /(over[\s-]*the[\s-]*shoulder|\bots\b|过肩镜头|어깨\s*너머|オーバー[\s-]*ザ[\s-]*ショルダー)/gi },
  { framing: 'CU', pattern: /(close[\s-]?up|closeup|\bcu\b|特写|클로즈업|クローズアップ)/gi },
  { framing: 'MS', pattern: /(medium\s*shot|\bms\b|mid[\s-]*shot|中景|미디엄\s*샷|ミディアム\s*ショット)/gi },
  { framing: 'WS', pattern: /(wide\s*shot|long\s*shot|full\s*shot|establishing\s*shot|\bws\b|\bls\b|全景|远景|와이드\s*샷|롱\s*샷|ワイド\s*ショット|ロング\s*ショット)/gi },
]

export function normalizeShotFraming(shotType?: string | null) {
  const raw = (shotType || '').trim()
  const found: Framing[] = []
  let remaining = raw
  for (const { framing, pattern } of FRAMING_PATTERNS) {
    pattern.lastIndex = 0
    if (!pattern.test(remaining)) continue
    found.push(framing)
    remaining = remaining.replace(pattern, ' ')
  }
  const unique = [...new Set(found)]
  return {
    raw,
    explicit: Boolean(raw),
    canonical: unique.length === 1 ? unique[0] : null,
    found: unique,
    ambiguous: unique.length > 1,
  }
}

function subShotNumbers(text?: string | null): number[] {
  if (!text) return []
  const numbers = new Set<number>()
  for (const match of text.matchAll(/【\s*Shot\s+(\d+)\s*】/gi)) numbers.add(Number(match[1]))
  for (const match of text.matchAll(/\bShot\s+(\d+)\s*[:：]/gi)) numbers.add(Number(match[1]))
  return [...numbers]
}

function normalizeSpeaker(name: string) {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

function issue(message: string, shotNumber?: number): StoryboardDraftError {
  return new StoryboardDraftError(message, [message], shotNumber)
}

function validateShotNumber(shot: StoryboardDraftRow) {
  if (!Number.isInteger(shot.shot_number) || shot.shot_number <= 0) {
    throw issue(`Shot number ${shot.shot_number} must be a positive integer.`)
  }
}

export function validateDialogueFraming(shot: Pick<StoryboardDraftRow, 'shot_number' | 'shot_type' | 'dialogue'>) {
  const lines = dialogueLines(shot.dialogue || '')
  if (!lines.length) return

  const turns = lines.map(line => {
    const turn = parseDialogueLine(line)
    if (!turn || !turn.text) {
      throw issue(
        `Shot ${shot.shot_number} has an unreadable dialogue line. Use "CharacterName: \"line\"" on one line per turn. Line: ${line.slice(0, 100)}`,
        shot.shot_number,
      )
    }
    return turn
  })

  const speakers = [...new Set(turns.map(turn => normalizeSpeaker(turn.speaker)))]
  if (speakers.length > 1) {
    const names = turns.map(turn => turn.speaker).filter((name, index, all) => all.indexOf(name) === index).join(', ')
    throw issue(
      `Shot ${shot.shot_number} has more than one speaker (${names}). Keep one speaker per shot and split the dialogue into separate camera entries.`,
      shot.shot_number,
    )
  }

  const framing = normalizeShotFraming(shot.shot_type)
  if (!framing.explicit) {
    throw issue(
      `Shot ${shot.shot_number} has dialogue but no explicit shot size. Use Medium Close-up, Close-up, or Extreme Close-up.`,
      shot.shot_number,
    )
  }
  if (framing.ambiguous) {
    throw issue(
      `Shot ${shot.shot_number} combines multiple shot sizes (${framing.found.join(', ')}). Use one camera framing per storyboard entry.`,
      shot.shot_number,
    )
  }
  if (!framing.canonical) {
    throw issue(
      `Shot ${shot.shot_number} has dialogue in an unknown shot size "${framing.raw}". Use Medium Close-up, Close-up, or Extreme Close-up.`,
      shot.shot_number,
    )
  }

  const narration = /^(?:narator|narasi|narrator|narration|voice[ -]?over|旁白|画外音|ナレーション|내레이션)$/iu
  if (turns.every(turn => turn.offscreen && narration.test(turn.speaker))) {
    if (framing.canonical === 'TWO') {
      throw issue(
        `Shot ${shot.shot_number} has narration in a Two Shot. Use a single subject or an establishing shot instead.`,
        shot.shot_number,
      )
    }
    return
  }

  if (!['MCU', 'CU', 'ECU'].includes(framing.canonical)) {
    throw issue(
      `Shot ${shot.shot_number} contains dialogue in ${framing.raw || framing.canonical}. Split the dialogue into a single-speaker Medium Close-up, Close-up, or Extreme Close-up shot.`,
      shot.shot_number,
    )
  }
}

function validateRow(shot: StoryboardDraftRow, options: { requireComplete: boolean }) {
  validateShotNumber(shot)

  if (!Number.isFinite(shot.duration) || (shot.duration ?? 0) <= 0) {
    throw issue(`Shot ${shot.shot_number} needs a positive duration in seconds.`, shot.shot_number)
  }

  for (const field of ['description', 'video_prompt'] as const) {
    const markers = subShotNumbers(shot[field])
    if (markers.length > 1 || markers.some(number => number > 1)) {
      throw issue(
        `Shot ${shot.shot_number} contains multiple camera cuts in ${field} (${markers.map(number => `【Shot ${number}】`).join(', ')}). Put each camera cut in its own storyboard entry.`,
        shot.shot_number,
      )
    }
  }

  if (shot.scene_id != null && (!Number.isInteger(shot.scene_id) || shot.scene_id <= 0)) {
    throw issue(`Shot ${shot.shot_number} has an invalid scene_id.`, shot.shot_number)
  }
  for (const [field, values] of [['character_ids', shot.character_ids], ['prop_ids', shot.prop_ids]] as const) {
    if (values == null) continue
    if (!Array.isArray(values) || values.some(value => !Number.isInteger(value) || value <= 0)) {
      throw issue(`Shot ${shot.shot_number} has an invalid ${field}. Use positive integer IDs from the episode assets.`, shot.shot_number)
    }
  }

  validateDialogueFraming(shot)

  if (options.requireComplete && !(shot.video_prompt || '').trim()) {
    throw issue(`Shot ${shot.shot_number} is missing video_prompt. Fill it before finalizing the storyboard.`, shot.shot_number)
  }
}

export function validateStoryboardRows(rows: StoryboardDraftRow[], options: { requireComplete: boolean }) {
  if (!rows.length) throw new StoryboardDraftError('No storyboard shots were drafted.')

  const seen = new Set<number>()
  for (const shot of rows) {
    validateRow(shot, options)
    if (seen.has(shot.shot_number)) {
      throw issue(`Shot ${shot.shot_number} appears twice in one batch. Keep one row per camera cut.`, shot.shot_number)
    }
    seen.add(shot.shot_number)
  }

  for (let index = 1; index < rows.length; index++) {
    if (!options.requireComplete && rows[index].shot_number < rows[index - 1].shot_number) {
      throw issue('shot_number must increase within a batch.', rows[index].shot_number)
    }
  }

  if (options.requireComplete) {
    const ordered = [...rows].sort((a, b) => a.shot_number - b.shot_number)
    ordered.forEach((shot, index) => {
      if (shot.shot_number !== index + 1) {
        throw issue(
          `Storyboard shots must be numbered 1-${ordered.length} without gaps. Shot ${index + 1} is missing.`,
          shot.shot_number,
        )
      }
    })
  }
}

function storyboardSignature(script: string, rows: (typeof schema.storyboards.$inferSelect)[]) {
  return JSON.stringify({
    script,
    rows: [...rows].sort((a, b) => a.id - b.id),
  })
}

async function readStoryboardSignature(episodeId: number) {
  const [episode] = await db.select({ scriptContent: schema.episodes.scriptContent, content: schema.episodes.content })
    .from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  const rows = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId)).all()
  return storyboardSignature(episode?.scriptContent || episode?.content || '', rows)
}

export async function createStoryboardDraft(input: { episodeId: number; dramaId: number }): Promise<StoryboardDraft> {
  return {
    requestId: randomUUID(),
    episodeId: input.episodeId,
    dramaId: input.dramaId,
    baseline: await readStoryboardSignature(input.episodeId),
    rows: new Map(),
    finalized: false,
  }
}

function referenceIds(rows: StoryboardDraftRow[], field: 'character_ids' | 'prop_ids') {
  return [...new Set(rows.flatMap(row => row[field] || []).filter(Boolean))]
}

async function validateAssetReferences(draft: StoryboardDraft, rows: StoryboardDraftRow[]) {
  const sceneIds = [...new Set(rows.map(row => row.scene_id).filter((id): id is number => id != null))]
  if (sceneIds.length) {
    const found = await db.select({ id: schema.scenes.id }).from(schema.scenes)
      .where(and(eq(schema.scenes.dramaId, draft.dramaId), inArray(schema.scenes.id, sceneIds), isNull(schema.scenes.deletedAt)))
    const foundIds = new Set(found.map(scene => scene.id))
    const missing = sceneIds.filter(id => !foundIds.has(id))
    if (missing.length) {
      const shot = rows.find(row => row.scene_id != null && missing.includes(row.scene_id))
      throw issue(`Shot ${shot?.shot_number ?? '?'} references scene_id ${missing.join(', ')} from outside this drama. Use an existing scene.`, shot?.shot_number)
    }
  }

  for (const [field, table] of [['character_ids', schema.characters], ['prop_ids', schema.props]] as const) {
    const ids = referenceIds(rows, field)
    if (!ids.length) continue
    const found = await db.select({ id: table.id }).from(table)
      .where(and(eq(table.dramaId, draft.dramaId), inArray(table.id, ids), isNull(table.deletedAt)))
    const foundIds = new Set(found.map(row => row.id))
    const missing = ids.filter(id => !foundIds.has(id))
    if (missing.length) {
      const shot = rows.find(row => (row[field] || []).some(id => missing.includes(id)))
      throw issue(`Shot ${shot?.shot_number ?? '?'} references ${field} ${missing.join(', ')} from outside this drama. Use existing assets.`, shot?.shot_number)
    }
  }
}

export async function storeStoryboardDraftBatch(
  draft: StoryboardDraft,
  rows: StoryboardDraftRow[],
  options: { replaceExisting?: boolean } = {},
) {
  if (draft.finalized) {
    throw new StoryboardDraftError('The storyboard draft is already finalized. Do not save more shots after finalize_storyboards.')
  }
  validateStoryboardRows(rows, { requireComplete: false })
  await validateAssetReferences(draft, rows)
  // A fresh full-plan submission discards earlier staged rows only after the
  // new batch passes validation, so a rejected retry keeps the prior draft.
  if (options.replaceExisting) draft.rows.clear()
  for (const row of rows) {
    draft.rows.set(row.shot_number, {
      ...row,
      character_ids: row.character_ids ? [...row.character_ids] : row.character_ids,
      prop_ids: row.prop_ids ? [...row.prop_ids] : row.prop_ids,
    })
  }
  return {
    count: rows.length,
    draftCount: draft.rows.size,
    shotNumbers: [...draft.rows.keys()].sort((a, b) => a - b),
  }
}

function validateReferencesInTransaction(tx: any, draft: StoryboardDraft, rows: StoryboardDraftRow[]) {
  const check = (table: any, ids: number[], field: string, valuesOf: (row: StoryboardDraftRow) => number[]) => {
    if (!ids.length) return
    const found = tx.select({ id: table.id }).from(table)
      .where(and(eq(table.dramaId, draft.dramaId), inArray(table.id, ids), isNull(table.deletedAt))).all()
    const foundIds = new Set(found.map((row: { id: number }) => row.id))
    const missing = ids.filter(id => !foundIds.has(id))
    if (missing.length) {
      const shot = rows.find(row => valuesOf(row).some(id => missing.includes(id)))
      throw issue(`Shot ${shot?.shot_number ?? '?'} references missing ${field} ${missing.join(', ')}. Use existing episode assets.`, shot?.shot_number)
    }
  }
  check(schema.scenes, [...new Set(rows.map(row => row.scene_id).filter((id): id is number => id != null))], 'scene_id', row => row.scene_id == null ? [] : [row.scene_id])
  check(schema.characters, referenceIds(rows, 'character_ids'), 'character_ids', row => row.character_ids || [])
  check(schema.props, referenceIds(rows, 'prop_ids'), 'prop_ids', row => row.prop_ids || [])
}

function linkEpisodeAssets(tx: any, episodeId: number, rows: StoryboardDraftRow[], timestamp: string) {
  const sceneIds = [...new Set(rows.map(row => row.scene_id).filter((id): id is number => id != null))]
  const characterIds = referenceIds(rows, 'character_ids')
  const propIds = referenceIds(rows, 'prop_ids')

  const linkedScenes = new Set(tx.select({ id: schema.episodeScenes.sceneId }).from(schema.episodeScenes)
    .where(eq(schema.episodeScenes.episodeId, episodeId)).all().map((row: { id: number }) => row.id))
  for (const sceneId of sceneIds) {
    if (linkedScenes.has(sceneId)) continue
    tx.insert(schema.episodeScenes).values({ episodeId, sceneId, createdAt: timestamp }).run()
  }

  const linkedCharacters = new Set(tx.select({ id: schema.episodeCharacters.characterId }).from(schema.episodeCharacters)
    .where(eq(schema.episodeCharacters.episodeId, episodeId)).all().map((row: { id: number }) => row.id))
  for (const characterId of characterIds) {
    if (linkedCharacters.has(characterId)) continue
    tx.insert(schema.episodeCharacters).values({ episodeId, characterId, createdAt: timestamp }).run()
  }

  const linkedProps = new Set(tx.select({ id: schema.episodeProps.propId }).from(schema.episodeProps)
    .where(eq(schema.episodeProps.episodeId, episodeId)).all().map((row: { id: number }) => row.id))
  for (const propId of propIds) {
    if (linkedProps.has(propId)) continue
    tx.insert(schema.episodeProps).values({ episodeId, propId, createdAt: timestamp }).run()
  }
}

/**
 * Replace the episode storyboard only after the whole drafted sequence passes
 * validation. Runs in one SQLite transaction and re-checks the baseline inside
 * that transaction so a newer edit cannot be overwritten.
 */
export function finalizeStoryboardDraft(draft: StoryboardDraft) {
  const rows = [...draft.rows.values()].sort((a, b) => a.shot_number - b.shot_number)
  validateStoryboardRows(rows, { requireComplete: true })
  if (!draft.finalized) throw new StoryboardDraftError('Mark the storyboard draft complete before saving it.')
  const timestamp = now()

  return db.transaction(tx => {
    const episode = tx.select({
      scriptContent: schema.episodes.scriptContent,
      content: schema.episodes.content,
    }).from(schema.episodes).where(eq(schema.episodes.id, draft.episodeId)).get()
    if (!episode) throw new Error('Episode not found while finalizing storyboards.')

    const currentRows = tx.select().from(schema.storyboards)
      .where(eq(schema.storyboards.episodeId, draft.episodeId)).all()

    const currentSignature = storyboardSignature(episode.scriptContent || episode.content || '', currentRows)
    if (currentSignature !== draft.baseline) {
      throw new Error('Storyboard atau naskah berubah selama Generate Storyboard. Hasil baru tidak disimpan agar edit terbaru tidak tertimpa. Jalankan ulang Generate Storyboard.')
    }

    validateReferencesInTransaction(tx, draft, rows)

    for (const old of currentRows) {
      tx.delete(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, old.id)).run()
      tx.delete(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, old.id)).run()
    }
    tx.delete(schema.storyboards).where(eq(schema.storyboards.episodeId, draft.episodeId)).run()

    let totalDuration = 0
    for (const row of rows) {
      const result = tx.insert(schema.storyboards).values({
        episodeId: draft.episodeId,
        storyboardNumber: row.shot_number,
        title: row.title,
        shotType: row.shot_type,
        angle: row.angle,
        movement: row.movement,
        location: row.location,
        time: row.time,
        dialogue: row.dialogue,
        description: row.description,
        result: row.result,
        atmosphere: row.atmosphere,
        imagePrompt: row.image_prompt,
        videoPrompt: row.video_prompt,
        bgmPrompt: row.bgm_prompt,
        soundEffect: row.sound_effect,
        sceneId: row.scene_id,
        duration: row.duration || 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      }).run()
      const storyboardId = getInsertId(result)
      for (const characterId of [...new Set(row.character_ids || [])]) {
        tx.insert(schema.storyboardCharacters).values({ storyboardId, characterId }).run()
      }
      for (const propId of [...new Set(row.prop_ids || [])]) {
        tx.insert(schema.storyboardProps).values({ storyboardId, propId }).run()
      }
      totalDuration += row.duration || 0
    }

    linkEpisodeAssets(tx, draft.episodeId, rows, timestamp)
    tx.update(schema.episodes)
      .set({ duration: Math.ceil(totalDuration / 60), updatedAt: timestamp })
      .where(eq(schema.episodes.id, draft.episodeId)).run()

    return { count: rows.length, totalDuration }
  })
}
