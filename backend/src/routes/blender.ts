import { Hono } from 'hono'
import { z } from 'zod'
import { success, badRequest } from '../utils/response.js'
import { renderStoryboardBlocking, renderStoryboardSequence } from '../services/blender-render.js'
import { blockingActorsSchema, getStoryboardBlockingLayout } from '../services/blender-layout.js'

const app = new Hono()
const layoutSchema = z.object({
  actors: blockingActorsSchema.optional(),
  camera_azimuth_deg: z.number().min(-80).max(80).optional(),
  camera_angle: z.enum(['eye-level', 'low-angle', 'high-angle']).optional(),
})

app.get('/storyboards/:id/blocking', c => {
  try {
    return success(c, getStoryboardBlockingLayout(Number(c.req.param('id'))))
  } catch (err) {
    return badRequest(c, (err as Error).message)
  }
})

app.post('/storyboards/:id/blocking', async (c) => {
  const storyboardId = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  const layout = layoutSchema.safeParse(body)
  if (!layout.success) return badRequest(c, 'Periksa posisi karakter dan sudut kamera pada denah.')
  try {
    const result = await renderStoryboardBlocking(storyboardId, {
      actors: layout.data.actors,
      pose: body?.pose,
      distanceM: typeof body?.distance_m === 'number' ? body.distance_m : undefined,
      yawDeg: typeof body?.yaw_deg === 'number' ? body.yaw_deg : undefined,
      lensMm: typeof body?.lens_mm === 'number' ? body.lens_mm : undefined,
      cameraAngle: layout.data.camera_angle,
      cameraAzimuthDeg: layout.data.camera_azimuth_deg,
      aspectRatio: body?.aspect_ratio,
      samples: typeof body?.samples === 'number' ? body.samples : undefined,
      includeDepth: Boolean(body?.include_depth),
      setAsFirstFrame: Boolean(body?.set_as_first_frame),
    })
    return success(c, result)
  } catch (err: any) {
    return badRequest(c, err?.message || 'Gagal merender blocking Blender')
  }
})

app.post('/storyboards/:id/sequence', async (c) => {
  const storyboardId = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  const layout = layoutSchema.safeParse(body)
  if (!layout.success) return badRequest(c, 'Periksa posisi karakter dan sudut kamera pada denah.')
  try {
    const result = await renderStoryboardSequence(storyboardId, {
      actors: layout.data.actors,
      pose: body?.pose,
      distanceM: typeof body?.distance_m === 'number' ? body.distance_m : undefined,
      yawDeg: typeof body?.yaw_deg === 'number' ? body.yaw_deg : undefined,
      cameraAngle: layout.data.camera_angle,
      cameraAzimuthDeg: layout.data.camera_azimuth_deg,
      lensMm: typeof body?.lens_mm === 'number' ? body.lens_mm : undefined,
      aspectRatio: body?.aspect_ratio,
      fps: typeof body?.fps === 'number' ? body.fps : undefined,
      durationSec: typeof body?.duration_sec === 'number' ? body.duration_sec : undefined,
      camDollyY: typeof body?.cam_dolly_y === 'number' ? body.cam_dolly_y : undefined,
      samples: typeof body?.samples === 'number' ? body.samples : undefined,
    })
    return success(c, result)
  } catch (err: any) {
    return badRequest(c, err?.message || 'Gagal merender frame sequence Blender')
  }
})

export default app
