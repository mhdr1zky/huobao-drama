/**
 * Isi kolom dialogue storyboard dari naskah episode memakai model teks.
 * Dipakai sebelum Audio Induk dibuat ketika belum ada satu pun shot berdialog.
 */
import { Agent } from '@mastra/core/agent'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { getModel } from '../agents/index.js'
import { db, schema } from '../db/index.js'
import { logTaskError, logTaskProgress, logTaskSuccess } from '../utils/task-logger.js'
import { getContentLanguage } from './app-settings.js'
import { normalizeExtractedDialogue, parseDialogueRows } from './dialogue-text.js'

const { episodes, dramas, storyboards, characters, episodeCharacters } = schema
const languageNames = { id: 'Bahasa Indonesia', en: 'English', zh: 'Chinese', ja: 'Japanese', ko: 'Korean' }

export interface DialogueExtraction {
  filled: number
  reason?: 'no-script' | 'empty-output'
}

function episodeCast(episodeId: number) {
  const rows = db.select({ id: characters.id, name: characters.name, voiceId: characters.voiceId })
    .from(characters)
    .innerJoin(episodeCharacters, eq(episodeCharacters.characterId, characters.id))
    .where(and(eq(episodeCharacters.episodeId, episodeId), isNull(characters.deletedAt)))
    .orderBy(asc(characters.id)).all()
  // Old extractions can create duplicate cast rows; prefer the row that actually has a voice.
  const byName = new Map<string, typeof rows[number]>()
  for (const row of rows) {
    const key = row.name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
    const current = byName.get(key)
    if (!current || (!current.voiceId?.trim() && row.voiceId?.trim())) byName.set(key, row)
  }
  return [...byName.values()]
}

function extractionPrompt(params: {
  episodeTitle: string
  dramaTitle: string
  language: string
  cast: string[]
  script: string
  shots: Array<{ number: number; title: string | null; description: string | null; duration: number | null }>
}) {
  const shotList = params.shots.map(shot =>
    `Shot ${shot.number} | ${shot.duration ? `${shot.duration} dtk` : 'durasi belum diisi'} | ${shot.title || 'tanpa judul'}\n` +
    `Visual: ${(shot.description || '').trim() || '(tidak ada deskripsi)'}`,
  ).join('\n\n')
  return `Ekstrak dialog untuk storyboard episode drama berikut.

JUDUL: ${params.dramaTitle ? `${params.dramaTitle} — ` : ''}${params.episodeTitle}
BAHASA NASKAH: ${params.language}

DAFTAR KARAKTER (gunakan nama persis seperti ini):
${params.cast.length ? params.cast.map(name => `- ${name}`).join('\n') : '- (tidak ada data karakter)'}

DAFTAR SHOT:
${shotList}

NASKAH:
---
${params.script}
---

TUGAS:
Petakan HANYA ucapan karakter yang benar-benar ada di naskah ke shot yang sesuai, berurutan.

ATURAN OUTPUT (WAJIB):
1. Balas HANYA JSON array. Tanpa markdown, tanpa penjelasan.
2. Satu elemen per shot, jumlahnya tepat ${params.shots.length}, dengan "shot" bernilai 1 sampai ${params.shots.length} sesuai urutan.
3. Format: {"shot": <nomor>, "dialogue": "Nama: \\"ucapan\\"\\nNama: \\"ucapan\\""}
4. Gunakan nama pembicara persis dari daftar karakter. Jangan menambah (O.S.), (dalam hati), atau keterangan dalam tanda kurung pada nama.
5. Jika perlu arahan emosi, letakkan di awal kalimat dalam kurung siku, misalnya: Nama: [takut] "ucapan".
6. JANGAN masukkan deskripsi visual, aksi, narasi, [SFX], [BGM], atau arahan kamera ke dialogue.
7. Pikiran batin atau narasi yang jelas milik satu karakter boleh memakai nama karakter tersebut.
8. Shot tanpa ucapan: "dialogue": "".
9. Pertahankan bahasa dan kata-kata asli naskah. Jangan mengarang dialog baru.

OUTPUT JSON:`
}

export async function extractEpisodeDialogue(episodeId: number): Promise<DialogueExtraction> {
  const episode = db.select().from(episodes).where(and(eq(episodes.id, episodeId), isNull(episodes.deletedAt))).get()
  if (!episode) throw new HTTPException(404, { message: 'Episode tidak ditemukan.' })
  const shots = db.select().from(storyboards)
    .where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
    .orderBy(asc(storyboards.storyboardNumber), asc(storyboards.id)).all()
  const blankShots = shots.filter(shot => !(shot.dialogue ?? '').trim())
  if (!blankShots.length) return { filled: 0 }

  const script = (episode.scriptContent?.trim() || episode.content?.trim() || '')
  if (!script) return { filled: 0, reason: 'no-script' }

  const castRows = episodeCast(episodeId)
  const cast = castRows.map(row => row.name)
  const drama = db.select({ title: dramas.title }).from(dramas).where(eq(dramas.id, episode.dramaId)).get()
  const language = await getContentLanguage(episodeId)
  const model = await getModel(undefined)
  const agent = new Agent({
    id: 'dialogue-extractor',
    name: 'Dialogue extractor',
    model,
    instructions: 'You are a dialogue editor. Return only the requested JSON and never add commentary or markdown fences.',
  })

  logTaskProgress('DialogueExtract', 'start', { episodeId, shots: shots.length, cast: cast.length, language })
  let text = ''
  try {
    const result = await agent.generate(extractionPrompt({
      episodeTitle: episode.title,
      dramaTitle: drama?.title || '',
      language: languageNames[language] ?? language,
      cast,
      script,
      shots: shots.map(shot => ({
        number: shot.storyboardNumber, title: shot.title, description: shot.description, duration: shot.duration,
      })),
    }), {
      maxSteps: 1,
      modelSettings: { maxOutputTokens: 6_000 },
      abortSignal: AbortSignal.timeout(180_000),
    })
    text = result.text?.trim() || ''
  } catch (error) {
    logTaskError('DialogueExtract', 'model', { episodeId, error: (error as Error).message })
    throw new Error(`Gagal mengekstrak dialog dari naskah: ${(error as Error).message}`)
  }

  const rows = parseDialogueRows(text)
  const byNumber = new Map<number, string>()
  for (const row of rows) {
    const dialogue = normalizeExtractedDialogue(row.dialogue, cast)
    if (dialogue) byNumber.set(row.shot, dialogue)
  }
  if (!byNumber.size) {
    logTaskError('DialogueExtract', 'empty-output', { episodeId, preview: text.slice(0, 200) })
    return { filled: 0, reason: 'empty-output' }
  }

  let filled = 0
  db.transaction(tx => {
    for (const [index, shot] of blankShots.entries()) {
      const dialogue = byNumber.get(shot.storyboardNumber) || byNumber.get(index + 1)
      if (!dialogue) continue
      const saved = tx.update(storyboards)
        .set({ dialogue, updatedAt: new Date().toISOString() })
        .where(and(
          eq(storyboards.id, shot.id),
          isNull(storyboards.deletedAt),
          sql`trim(coalesce(${storyboards.dialogue}, '')) = ''`,
        )).run()
      if (saved.changes) filled++
    }
  })
  logTaskSuccess('DialogueExtract', 'saved', { episodeId, filled })
  return { filled }
}
