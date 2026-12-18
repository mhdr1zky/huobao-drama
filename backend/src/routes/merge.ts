import { Hono } from 'hono'
import { and, eq, isNull } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { success, badRequest } from '../utils/response.js'
import { mergeEpisodeVideos, type MergeAudioOptions } from '../services/ffmpeg-merge.js'
import { RenderInputReviewRequired } from '../services/render-input-review.js'
import { toSnakeCase } from '../utils/transform.js'
import { logTaskError, logTaskStart, logTaskSuccess } from '../utils/task-logger.js'

const app = new Hono()

const ALLOWED_MERGE_RATIOS = new Set(['9:16', '16:9', '1:1', '3:4', '4:3', 'adaptive'])

// POST /episodes/:id/merge — 拼接镜头视频(body.storyboard_ids 可选,只拼所选)
app.post('/episodes/:id/merge', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const [ep] = await db.select().from(schema.episodes).where(eq(schema.episodes.id, episodeId))
  if (!ep) return badRequest(c, '剧集不存在')

  let storyboardIds: number[] | undefined
  let audioOptions: MergeAudioOptions = {}
  try {
    const body = await c.req.json()
    if (Array.isArray(body?.storyboard_ids)) {
      storyboardIds = body.storyboard_ids.map(Number).filter(Boolean)
    }
    if (body && typeof body === 'object') {
      const requestedRatio = typeof body.aspect_ratio === 'string' && ALLOWED_MERGE_RATIOS.has(body.aspect_ratio.trim())
        ? body.aspect_ratio.trim()
        : undefined
      const requestedFit = body.fit_mode === 'cover' || body.fit_mode === 'contain' ? body.fit_mode : undefined
      audioOptions = {
        includeSubtitles: body.include_subtitles === true,
        frameRate: body.frame_rate === 60 ? 60 : undefined,
        useMixedAudio: body.use_mixed_audio !== undefined ? Boolean(body.use_mixed_audio) : undefined,
        includeBgm: body.include_bgm !== undefined ? Boolean(body.include_bgm) : undefined,
        bgmVolume: typeof body.bgm_volume === 'number' ? body.bgm_volume : undefined,
        autoDucking: body.auto_ducking !== undefined ? Boolean(body.auto_ducking) : undefined,
        keepVideoAudio: body.keep_video_audio !== undefined ? Boolean(body.keep_video_audio) : undefined,
        reviewedRenderToken: typeof body.reviewed_render_token === 'string' ? body.reviewed_render_token : undefined,
        aspectRatio: requestedRatio,
        fitMode: requestedFit,
      }
    }
  } catch { /* 无 body 时拼接全部 */ }

  try {
    logTaskStart('MergeAPI', 'episode-merge', { episodeId, dramaId: ep.dramaId, storyboardIds, audioOptions })
    const mergeId = await mergeEpisodeVideos(episodeId, ep.dramaId, storyboardIds, audioOptions)
    logTaskSuccess('MergeAPI', 'episode-merge', { episodeId, mergeId })
    return success(c, { merge_id: mergeId, status: 'processing' })
  } catch (err: any) {
    if (err instanceof RenderInputReviewRequired) return c.json({
      code: 409, message: err.message, data: { issues: err.issues, review_token: err.reviewToken },
    }, 409)
    logTaskError('MergeAPI', 'episode-merge', { episodeId, error: err.message })
    return badRequest(c, err.message)
  }
})

// GET /episodes/:id/merge — 查询最新拼接状态
app.get('/episodes/:id/merge', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const merges = await db.select().from(schema.videoMerges)
    .where(eq(schema.videoMerges.episodeId, episodeId))


  const latest = merges[merges.length - 1]
  if (!latest) return success(c, null)

  return success(c, toSnakeCase(latest))
})

// GET /episodes/:id/merges — 成片列表(全部拼接记录,新的在前)
app.get('/episodes/:id/merges', async (c) => {
  const episodeId = Number(c.req.param('id'))
  const merges = await db.select().from(schema.videoMerges)
    .where(and(eq(schema.videoMerges.episodeId, episodeId), isNull(schema.videoMerges.deletedAt)))
  merges.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  return success(c, merges.slice(0, 30).map(toSnakeCase))
})

export default app
