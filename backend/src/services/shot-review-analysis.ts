import { and, eq, isNull, lte } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import type { z } from 'zod'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { generateProductionReview, reviewRenderContext, type reviewModelInput } from './production-review.js'

const { episodes, shotReviews, storyboards } = schema
const analyzing = new Set<number>()
type ModelSelection = z.infer<typeof reviewModelInput>

export function getReviewShot(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return undefined
  return db.select({ shot: storyboards }).from(storyboards).innerJoin(episodes, eq(episodes.id, storyboards.episodeId))
    .where(and(eq(storyboards.id, id), isNull(storyboards.deletedAt), isNull(episodes.deletedAt))).get()?.shot
}

export async function analyzeShotReviews(shotId: number, selection: ModelSelection, throughNoteId?: number) {
  const shot = getReviewShot(shotId)
  if (!shot) throw new HTTPException(404)
  if (analyzing.has(shotId)) throw new HTTPException(409, { message: 'Analisis shot ini sedang berjalan.' })

  const notes = db.select({ id: shotReviews.id, category: shotReviews.category, content: shotReviews.content })
    .from(shotReviews).where(and(
      eq(shotReviews.storyboardId, shotId),
      eq(shotReviews.kind, 'note'),
      throughNoteId === undefined ? undefined : lte(shotReviews.id, throughNoteId),
    )).orderBy(shotReviews.id).all()
  if (!notes.length) throw new HTTPException(400, { message: 'Simpan setidaknya satu catatan terlebih dahulu.' })

  analyzing.add(shotId)
  try {
    const shotContext = {
      number: shot.storyboardNumber,
      title: shot.title?.slice(0, 300),
      durationSeconds: shot.duration,
      description: shot.description?.slice(0, 4_000),
      dialogue: shot.dialogue?.slice(0, 2_000),
      videoPrompt: shot.videoPrompt?.slice(0, 4_000),
      facialContinuity: shot.facialContinuity,
      render: reviewRenderContext(shot, shot.firstFrameImage),
    }
    // Keep each model request bounded without dropping any source notes.
    const groups: (typeof notes)[] = [[]]
    let groupSize = 0
    for (const note of notes) {
      const noteSize = JSON.stringify(note).length
      if (groupSize + noteSize > 16_000) {
        groups.push([])
        groupSize = 0
      }
      groups[groups.length - 1].push(note)
      groupSize += noteSize
    }

    let content: string
    if (groups.length === 1) {
      content = await generateProductionReview('shot', { shot: shotContext, notes }, selection)
    } else {
      let findings: string[] = []
      for (const group of groups) {
        findings.push(await generateProductionReview('shot', {
          phase: 'collect findings and retain the note IDs for every distinct issue',
          shot: shotContext, notes: group,
        }, selection))
      }
      while (findings.length > 1) {
        const combined: string[] = []
        for (let index = 0; index < findings.length; index += 4) {
          const partial = findings.slice(index, index + 4)
          combined.push(partial.length === 1 ? partial[0] : await generateProductionReview('shot', {
            phase: 'consolidate the supplied findings into one review while preserving their source note IDs',
            shot: { number: shot.storyboardNumber, title: shotContext.title },
            findings: partial,
          }, selection))
        }
        findings = combined
      }
      content = findings[0]
    }

    if (!getReviewShot(shotId)) throw new HTTPException(404)
    return db.insert(shotReviews).values({
      storyboardId: shotId, kind: 'analysis', content, throughNoteId: notes[notes.length - 1].id,
      sourceNoteCount: notes.length, createdAt: now(),
    }).returning().get()
  } finally {
    analyzing.delete(shotId)
  }
}
