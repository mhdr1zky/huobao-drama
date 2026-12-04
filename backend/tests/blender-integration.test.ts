import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBlenderStillConfig, mapShotTypeToLens, resolveDimensions } from '../src/services/blender-render.js'
import { checkBlenderSuite, setCustomBlenderBin } from '../src/utils/blender.js'
import { db, schema } from '../src/db/index.js'
import { getStoryboardBlockingLayout, verifyBlockingCast } from '../src/services/blender-layout.js'
import blenderRoutes from '../src/routes/blender.js'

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

test('layout restores the current shot and matches predecessor coordinates by character ID across episodes', async () => {
  const timestamp = new Date().toISOString()
  const dates = { createdAt: timestamp, updatedAt: timestamp }
  const drama = db.insert(schema.dramas).values({ title: 'Blocking continuity', ...dates }).returning().get()
  const episode = (episodeNumber: number) => db.insert(schema.episodes)
    .values({ dramaId: drama.id, episodeNumber, title: `Episode ${episodeNumber}`, ...dates }).returning().get()
  const previous = episode(1)
  const current = episode(2)
  const rani = db.insert(schema.characters).values({ name: 'Rani', dramaId: drama.id, ...dates }).returning().get()
  const ari = db.insert(schema.characters).values({ name: 'Ari', dramaId: drama.id, ...dates }).returning().get()
  const savedPosition = { character_id: rani.id, x_m: -0.75, y_m: 0.9, yaw_deg: -25, pose: 'standing' as const }
  const ending = db.insert(schema.storyboards).values({
    episodeId: previous.id, storyboardNumber: 7, location: 'Ruang Tamu', time: 'Malam',
    blenderParams: JSON.stringify({ actors: [savedPosition, { ...savedPosition, character_id: ari.id }] }), ...dates,
  }).returning().get()
  const opening = db.insert(schema.storyboards).values({
    episodeId: current.id, storyboardNumber: 3, location: 'Ruang Tamu', time: 'Malam',
    blenderParams: JSON.stringify({ actors: [{ ...savedPosition, x_m: 1.2 }], cameraAzimuthDeg: 30 }), ...dates,
  }).returning().get()
  db.insert(schema.storyboardCharacters).values([
    { storyboardId: ending.id, characterId: rani.id },
    { storyboardId: ending.id, characterId: ari.id },
    { storyboardId: opening.id, characterId: rani.id },
  ]).run()
  const accepted = await blenderRoutes.request(`/storyboards/${opening.id}/blocking`)
  assert.equal(accepted.status, 200)
  const layout = (await accepted.json()).data
  assert.deepEqual(layout.previous, { shot_number: 7, from_previous_episode: true, actors: [savedPosition] })
  assert.equal(layout.actors[0].x_m, 1.2)
  assert.equal(layout.camera_azimuth_deg, 30)
  assert.throws(() => verifyBlockingCast([{ ...savedPosition, character_id: ari.id }], opening.id, drama.id), /terhubung/)
  const otherScene = db.insert(schema.storyboards).values({
    episodeId: current.id, storyboardNumber: 4, location: 'Ruang Tamu', time: 'Pagi', ...dates,
  }).returning().get()
  db.insert(schema.storyboardCharacters).values({ storyboardId: otherScene.id, characterId: rani.id }).run()
  assert.equal(getStoryboardBlockingLayout(otherScene.id).previous, null)
  const duplicate = await blenderRoutes.request(`/storyboards/${opening.id}/blocking`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actors: [savedPosition, savedPosition] }),
  })
  assert.equal(duplicate.status, 400)
})
