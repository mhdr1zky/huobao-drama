import { Hono } from 'hono'
import { success, badRequest } from '../utils/response.js'
import { renderStoryboardBlocking, renderStoryboardSequence } from '../services/blender-render.js'

const app = new Hono()

app.post('/storyboards/:id/blocking', async (c) => {
  const storyboardId = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  try {
    const result = await renderStoryboardBlocking(storyboardId, {
      pose: body?.pose,
      distanceM: typeof body?.distance_m === 'number' ? body.distance_m : undefined,
      yawDeg: typeof body?.yaw_deg === 'number' ? body.yaw_deg : undefined,
      lensMm: typeof body?.lens_mm === 'number' ? body.lens_mm : undefined,
      cameraAngle: body?.camera_angle,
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
  try {
    const result = await renderStoryboardSequence(storyboardId, {
      pose: body?.pose,
      distanceM: typeof body?.distance_m === 'number' ? body.distance_m : undefined,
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
