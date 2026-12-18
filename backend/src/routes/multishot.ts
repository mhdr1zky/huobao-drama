import { Hono } from 'hono'
import { randomInt } from 'node:crypto'
import { and, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '../db/index.js'
import { PI_H3_PRESET } from '../services/comfyui-client.js'
import { findVideoRequest, generateVideo, resolveDramaAspectRatio } from '../services/generation.js'
import { approveMultishot, planMultishot, reviewMultishotCuts, suggestDialogueMultishot, verifyMultishotMedia } from '../services/multishot.js'
import { queueSceneAnchor } from '../services/scene-anchor.js'
import { safeTaskError } from '../services/video-download.js'
import { badRequest, success } from '../utils/response.js'

const app = new Hono()
const selection = z.object({ shotIds: z.array(z.number().int().positive()).min(2), opening: z.enum(['keyframe', 'continue']) })
const identifier = z.number().int().positive().optional()
const request = selection.extend({
  version: z.string(), requestId: z.string().uuid(), configId: identifier, vastInstanceId: identifier, vastOfferId: identifier,
  aspectRatio: z.string().optional(), forceNew: z.boolean().optional(),
})

app.get('/', c => {
  const rows = db.select().from(schema.sysTask).where(and(eq(schema.sysTask.type, 'video'),
    sql`json_extract(CASE WHEN json_valid(${schema.sysTask.params}) THEN ${schema.sysTask.params} END, '$.multishot.episodeId') = ${Number(c.req.param('id'))}`))
    .orderBy(desc(schema.sysTask.id)).limit(5).all()
  return success(c, rows.map(row => {
    const params = JSON.parse(row.params!)
    return { id: row.id, status: row.status, stage: row.stage, video: row.localPath, review: params.multishotReview,
      numbers: params.multishot.shots.map((shot: { number: number }) => shot.number), error: row.errorMsg }
  }))
})

app.post('/preview', async c => {
  const input = selection.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Pilih setidaknya dua shot berurutan.')
  try {
    const plan = planMultishot(Number(c.req.param('id')), input.data.shotIds, input.data.opening)
    await verifyMultishotMedia(plan)
    return success(c, plan)
  } catch (error) { return badRequest(c, (error as Error).message) }
})

app.get('/suggest/:shotId', async c => {
  const shotId = z.number().int().positive().safeParse(Number(c.req.param('shotId')))
  if (!shotId.success) return badRequest(c, 'Potongan kamera tidak valid.')
  try {
    const suggestion = suggestDialogueMultishot(Number(c.req.param('id')), shotId.data)
    if (suggestion) await verifyMultishotMedia(suggestion.plan)
    return success(c, { suggestion })
  } catch (error) { return badRequest(c, (error as Error).message) }
})

app.post('/render', async c => {
  const input = request.safeParse(await c.req.json().catch(() => null))
  if (!input.success) return badRequest(c, 'Periksa pratinjau multishot sebelum merender.')
  const { shotIds, opening, version, configId, vastInstanceId, vastOfferId, aspectRatio, requestId, forceNew } = input.data
  try {
    const previous = findVideoRequest(shotIds[0], requestId)
    if (previous && JSON.parse(previous.params!).multishot?.episodeId === Number(c.req.param('id'))) return success(c, { id: previous.id })
    const plan = planMultishot(Number(c.req.param('id')), shotIds, opening)
    if (version !== plan.version) return c.json({ code: 409, message: 'Acuan atau Audio Induk berubah. Buat ulang pratinjau.' }, 409)
    const id = await generateVideo({ storyboardId: shotIds[0], prompt: plan.prompt, multishot: plan,
      workflowPreset: PI_H3_PRESET, configId: configId ?? plan.configId ?? undefined, resolution: plan.resolution ?? undefined,
      aspectRatio: aspectRatio || resolveDramaAspectRatio(plan.dramaId), seed: randomInt(2 ** 32), vastInstanceId, vastOfferId, requestId, forceNew })
    return success(c, { id })
  } catch (error) { return badRequest(c, (error as Error).message) }
})

app.get('/:taskId/cuts', async c => {
  try {
    return success(c, await reviewMultishotCuts(Number(c.req.param('id')), Number(c.req.param('taskId'))))
  } catch (error) { return badRequest(c, (error as Error).message) }
})

app.post('/:taskId/approve', async c => {
  const episodeId = Number(c.req.param('id'))
  const taskId = Number(c.req.param('taskId'))
  try {
    for (const { shotId, url } of await approveMultishot(episodeId, taskId)) {
      queueSceneAnchor(episodeId, shotId)
    }
    return success(c, { id: taskId })
  } catch (error) { return c.json({ code: 409, message: safeTaskError(error) }, 409) }
})

export default app
