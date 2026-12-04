import { and, count, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { db, schema } from '../db/index.js'
import { generateProductionReview, isReviewModelAvailable, reviewModelInput, reviewRenderContext } from '../services/production-review.js'
import { analyzeShotReviews } from '../services/shot-review-analysis.js'
import { badRequest, created, notFound, now, success } from '../utils/response.js'
import { toSnakeCase, toSnakeCaseArray } from '../utils/transform.js'

const app = new Hono()
const { episodes, storyboards, shotReviews, episodeReviews } = schema
const analysisNoteLimit = 40
const analyzing = new Set<number>()
const shotBatches = new Map<number, {
  status: 'running' | 'done'
  total: number
  saved: number
  failed_shot_numbers: number[]
}>()

function getEpisode(value: string | undefined) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) return undefined
  return db.select().from(episodes).where(and(eq(episodes.id, id), isNull(episodes.deletedAt))).get()
}

function activeEpisodeNotes(episodeId: number) {
  return and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt), eq(shotReviews.kind, 'note'))
}

function noteTotals(episodeId: number) {
  return db.select({ totalNoteCount: count(), throughNoteId: max(shotReviews.id) }).from(shotReviews)
    .innerJoin(storyboards, eq(storyboards.id, shotReviews.storyboardId))
    .where(activeEpisodeNotes(episodeId)).get()!
}

function readReviewInput(episodeId: number) {
  return db.transaction(() => {
    const totals = noteTotals(episodeId)
    if (!totals.throughNoteId) return null

    // Give shots an equal chance to be represented before adding older notes for the same shot.
    const candidates = db.select({
      id: shotReviews.id,
      shotId: shotReviews.storyboardId,
      category: shotReviews.category,
      content: sql<string>`substr(${shotReviews.content}, 1, 600)`.as('note_excerpt'),
      rank: sql<number>`row_number() over (partition by ${shotReviews.storyboardId} order by ${shotReviews.id} desc)`.as('shot_note_rank'),
    }).from(shotReviews).innerJoin(storyboards, eq(storyboards.id, shotReviews.storyboardId))
      .where(activeEpisodeNotes(episodeId)).as('episode_notes')
    const notes = db.select({ id: candidates.id, shotId: candidates.shotId, category: candidates.category, content: candidates.content })
      .from(candidates).orderBy(sql`${candidates.rank} asc`, desc(candidates.id)).limit(analysisNoteLimit).all()
    const shotIds = [...new Set(notes.map(note => note.shotId))]
    const orderedShots = db.select({
      id: storyboards.id, sceneId: storyboards.sceneId, lastFrameImage: storyboards.lastFrameImage,
    }).from(storyboards).where(and(eq(storyboards.episodeId, episodeId), isNull(storyboards.deletedAt)))
      .orderBy(storyboards.storyboardNumber, storyboards.id).all()
    const predecessor = new Map(orderedShots.map((shot, index) => [shot.id, orderedShots[index - 1]]))
    const shots = db.select().from(storyboards).where(inArray(storyboards.id, shotIds))
      .orderBy(storyboards.storyboardNumber, storyboards.id).all().map(shot => {
        const previous = predecessor.get(shot.id)
        const expectedOpening = shot.firstFrameImage || (previous?.sceneId === shot.sceneId ? previous?.lastFrameImage : undefined)
        return {
          number: shot.storyboardNumber, title: shot.title?.slice(0, 200), durationSeconds: shot.duration,
          description: shot.description?.slice(0, 350),
          sceneChanged: Boolean(shot.sceneId && previous?.sceneId && shot.sceneId !== previous.sceneId),
          render: reviewRenderContext(shot, expectedOpening),
          notes: notes.filter(note => note.shotId === shot.id).map(({ id, category, content }) => ({ id, category, content })),
        }
      })
    return {
      throughNoteId: totals.throughNoteId,
      totalNoteCount: totals.totalNoteCount,
      sourceNoteCount: notes.length,
      sourceShotCount: shots.length,
      shots,
    }
  })
}

app.get('/', c => {
  const episode = getEpisode(c.req.param('id'))
  if (!episode) return notFound(c)
  const entries = db.select().from(episodeReviews).where(eq(episodeReviews.episodeId, episode.id))
    .orderBy(desc(episodeReviews.id)).all()
  return success(c, {
    entries: toSnakeCaseArray(entries),
    ...toSnakeCase(noteTotals(episode.id)),
    analysis_note_limit: analysisNoteLimit,
  })
})

app.get('/shot-analysis', c => {
  const episode = getEpisode(c.req.param('id'))
  if (!episode) return notFound(c)
  return success(c, { batch: shotBatches.get(episode.id) ?? null })
})

app.post('/shot-analysis', async c => {
  const input = reviewModelInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Pengaturan analisis tidak valid.')
  const episode = getEpisode(c.req.param('id'))
  if (!episode) return notFound(c)
  if (shotBatches.get(episode.id)?.status === 'running') return success(c, { batch: shotBatches.get(episode.id) })
  if (!isReviewModelAvailable(input.data.config_id)) return badRequest(c, 'Pilih konfigurasi model teks yang aktif.')

  const shots = db.select({ id: storyboards.id, number: storyboards.storyboardNumber, throughNoteId: max(shotReviews.id) })
    .from(shotReviews).innerJoin(storyboards, eq(storyboards.id, shotReviews.storyboardId))
    .where(activeEpisodeNotes(episode.id)).groupBy(storyboards.id).orderBy(storyboards.storyboardNumber, storyboards.id).all()
  if (!shots.length) return badRequest(c, 'Simpan setidaknya satu catatan shot terlebih dahulu.')

  const batch: NonNullable<ReturnType<typeof shotBatches.get>> = {
    status: 'running', total: shots.length, saved: 0, failed_shot_numbers: [],
  }
  shotBatches.set(episode.id, batch)
  void (async () => {
    for (const shot of shots) {
      try {
        await analyzeShotReviews(shot.id, input.data, shot.throughNoteId!)
        batch.saved++
      } catch (error) {
        batch.failed_shot_numbers.push(shot.number)
        console.error('Batch shot review failed', { shotId: shot.id, error: error instanceof Error ? error.name : 'UnknownError' })
      }
    }
    batch.status = 'done'
  })()
  return success(c, { batch })
})

app.post('/analysis', async c => {
  const input = reviewModelInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Pengaturan analisis tidak valid.')
  const episode = getEpisode(c.req.param('id'))
  if (!episode) return notFound(c)
  if (analyzing.has(episode.id)) return c.json({ code: 409, message: 'Analisis episode ini sedang berjalan.' }, 409)
  if (!isReviewModelAvailable(input.data.config_id)) return badRequest(c, 'Pilih konfigurasi model teks yang aktif.')

  const evidence = readReviewInput(episode.id)
  if (!evidence) return badRequest(c, 'Simpan setidaknya satu catatan shot terlebih dahulu.')
  const { shots, ...basis } = evidence
  analyzing.add(episode.id)
  try {
    const content = await generateProductionReview('episode', {
      episodeNumber: episode.episodeNumber, audioMode: episode.audioMode, resolution: episode.resolution, ...basis, shots,
    }, input.data)
    if (!getEpisode(String(episode.id))) return notFound(c)
    const entry = db.insert(episodeReviews).values({ episodeId: episode.id, ...basis, content, createdAt: now() }).returning().get()
    return created(c, toSnakeCase(entry))
  } catch (error) {
    console.error('Episode review analysis failed', { episodeId: episode.id, error: error instanceof Error ? error.name : 'UnknownError' })
    return c.json({ code: 502, message: 'Analisis gagal. Periksa konfigurasi model teks dan coba lagi.' }, 502)
  } finally {
    analyzing.delete(episode.id)
  }
})

export default app
