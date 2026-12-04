import { desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { db, schema } from '../db/index.js'
import { isReviewModelAvailable, reviewModelInput } from '../services/production-review.js'
import { analyzeShotReviews, getReviewShot } from '../services/shot-review-analysis.js'
import { badRequest, created, notFound, now, success } from '../utils/response.js'
import { toSnakeCase, toSnakeCaseArray } from '../utils/transform.js'

const app = new Hono()
const { shotReviews } = schema

const noteInput = z.object({
  category: z.enum(shotReviews.category.enumValues),
  content: z.string().trim().min(1).max(2_000),
})
app.get('/', c => {
  const shot = getReviewShot(Number(c.req.param('id')))
  if (!shot) return notFound(c)
  const entries = db.select().from(shotReviews)
    .where(eq(shotReviews.storyboardId, shot.id)).orderBy(desc(shotReviews.id)).all()
  return success(c, { entries: toSnakeCaseArray(entries) })
})

app.post('/', async c => {
  const input = noteInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Kategori wajib valid dan catatan harus berisi 1–2.000 karakter.')
  const shot = getReviewShot(Number(c.req.param('id')))
  if (!shot) return notFound(c)

  const entry = db.insert(shotReviews).values({
    storyboardId: shot.id, kind: 'note', ...input.data, createdAt: now(),
  }).returning().get()
  return created(c, toSnakeCase(entry))
})

app.post('/analysis', async c => {
  const input = reviewModelInput.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Pengaturan analisis tidak valid.')
  const shotId = Number(c.req.param('id'))
  if (!isReviewModelAvailable(input.data.config_id)) return badRequest(c, 'Pilih konfigurasi model teks yang aktif.')
  try {
    const entry = await analyzeShotReviews(shotId, input.data)
    return created(c, toSnakeCase(entry))
  } catch (error) {
    if (error instanceof HTTPException) return c.json({ code: error.status, message: error.message }, error.status)
    console.error('Shot review analysis failed', { shotId, error: error instanceof Error ? error.name : 'UnknownError' })
    return c.json({ code: 502, message: 'Analisis gagal. Periksa konfigurasi model teks dan coba lagi.' }, 502)
  }
})

export default app
