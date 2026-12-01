import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBlenderStillConfig, mapShotTypeToLens, resolveDimensions } from '../src/services/blender-render.js'
import { checkBlenderSuite, setCustomBlenderBin } from '../src/utils/blender.js'

test('mapShotTypeToLens maps shot types to focal lengths', () => {
  assert.equal(mapShotTypeToLens('ECU'), 85)
  assert.equal(mapShotTypeToLens('Medium Close-up'), 50)
  assert.equal(mapShotTypeToLens('Wide Shot'), 24)
  assert.equal(mapShotTypeToLens('Medium Shot'), 35)
})

test('resolveDimensions handles 9:16, 16:9, and 1:1', () => {
  assert.deepEqual(resolveDimensions('9:16'), { width: 576, height: 1024 })
  assert.deepEqual(resolveDimensions('16:9'), { width: 1024, height: 576 })
  assert.deepEqual(resolveDimensions('1:1'), { width: 768, height: 768 })
})

test('buildBlenderStillConfig infers lens & angle from storyboard', () => {
  const cfg = buildBlenderStillConfig(
    { shotType: 'Close-Up', angle: 'Low Angle' },
    { pose: 'sitting', distanceM: 0.78, aspectRatio: '9:16' },
    '/tmp/out.png',
    '/tmp/depth.png',
  )
  assert.equal(cfg.lens_mm, 50)
  assert.equal(cfg.camera_angle, 'low-angle')
  assert.equal(cfg.pose, 'sitting')
  assert.equal(cfg.distance_m, 0.78)
  assert.equal(cfg.output_depth, '/tmp/depth.png')
})

test('checkBlenderSuite degrades gracefully when invalid BLENDER_BIN is set', async () => {
  setCustomBlenderBin('/nonexistent/path/to/blender')
  const suite = await checkBlenderSuite(true)
  assert.equal(suite.available, false)
  assert.equal(suite.binPath, null)
  setCustomBlenderBin(null)
})
