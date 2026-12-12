import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('approves the current opening, timeline and references and rejects outdated approvals', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-keyframe-review-'))
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = path.join(root, 'static')
  process.env.MYSQL_AUTO_IMPORT = 'false'
  const { db, schema } = await import('../src/db/index.js')
  t.after(async () => {
    db.$client.close()
    await fs.rm(root, { recursive: true, force: true })
  })
  const { default: storyboards } = await import('../src/routes/storyboards.js')
  const { default: episodes } = await import('../src/routes/episodes.js')
  const date = new Date().toISOString()
  const stamps = { createdAt: date, updatedAt: date }
  const drama = db.insert(schema.dramas).values({ ...stamps, title: 'Keyframe drama' }).returning().get()
  const episode = db.insert(schema.episodes).values({ ...stamps, dramaId: drama.id, episodeNumber: 1, title: 'Episode' }).returning().get()
  const [actor, unrelated] = db.insert(schema.characters).values([
    { ...stamps, dramaId: drama.id, name: 'Maya', imageUrl: 'static/maya.jpg' },
    { ...stamps, dramaId: drama.id, name: 'Ari', imageUrl: 'static/ari.jpg' },
  ]).returning().all()
  db.insert(schema.episodeCharacters).values([actor, unrelated].map(character => ({
    episodeId: episode.id, characterId: character.id, createdAt: date,
  }))).run()
  const [opening, continuation, newLocation] = db.insert(schema.storyboards).values([
    { ...stamps, episodeId: episode.id, storyboardNumber: 1, location: 'Dapur', videoPrompt: '@Maya masuk.',
      firstFrameImage: 'static/cut-a.jpg', lastFrameImage: 'static/end-a.jpg', dialogue: 'Maya: Halo.', audioUrl: 'static/audio-a.wav' },
    { ...stamps, episodeId: episode.id, storyboardNumber: 2, location: 'Dapur' },
    { ...stamps, episodeId: episode.id, storyboardNumber: 3, location: 'Halaman' },
  ]).returning().all()

  const read = async () => (await (await episodes.request(`/${episode.id}/storyboards`)).json()).data
    .map((shot: { keyframe_review: unknown }) => shot.keyframe_review)
  const save = (id: number, revision: string, approved = true) => storyboards.request(`/${id}/keyframe-review`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision, approved }),
  })
  const [first, second, third] = await read()
  assert.deepEqual([first.status, second.status, third.status], ['review', 'review', 'missing'])
  assert.equal(second.openingFrame, opening.lastFrameImage)
  assert.equal((await save(newLocation.id, third.revision)).status, 400)
  assert.equal((await save(opening.id, first.revision)).status, 200)
  assert.equal((await save(continuation.id, second.revision)).status, 200)
  assert.deepEqual((await read()).map((review: { status: string }) => review.status), ['approved', 'approved', 'missing'])

  db.update(schema.characters).set({ imageUrl: 'static/ari-v2.jpg' }).where(eq(schema.characters.id, unrelated.id)).run()
  assert.equal((await read())[0].status, 'approved')
  db.update(schema.characters).set({ imageUrl: 'static/maya-v2.jpg' }).where(eq(schema.characters.id, actor.id)).run()
  db.update(schema.storyboards).set({ lastFrameImage: 'static/end-a-v2.jpg' }).where(eq(schema.storyboards.id, opening.id)).run()
  const [changedAsset, changedAnchor] = await read()
  assert.equal(changedAsset.status, 'stale')
  assert.equal(changedAnchor.status, 'stale')
  const updateContinuity = (visual_continuity: unknown) => storyboards.request(`/${continuation.id}`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ visual_continuity }),
  })
  assert.equal((await updateContinuity({ start: 'a'.repeat(501) })).status, 400)
  const updated = await updateContinuity({ start: 'Maya under neutral light.', customOpening: true })
  assert.equal(updated.status, 200)
  const review = (await updated.json()).data.keyframe_review
  assert.equal(review.openingFrame, null)
  assert.equal((await save(continuation.id, review.revision)).status, 400)
  const continuationRow = (await (await episodes.request(`/${episode.id}/storyboards`)).json()).data[1]
  assert.equal(continuationRow.previous_shot_anchor_image, 'static/end-a-v2.jpg')
  assert.equal(continuationRow.continuity_first_frame_image, undefined)
  assert.equal(continuationRow.visual_continuity.start, 'Maya under neutral light.')
  assert.equal((await save(opening.id, first.revision)).status, 409)
  assert.equal((await save(opening.id, changedAsset.revision)).status, 200)

  const turns = [{ startMs: 400, endMs: 900 }]
  db.insert(schema.episodeAudioRevisions).values({
    id: 'locked', episodeId: episode.id, audioUrl: 'static/master.wav', audioName: 'Master WAV', durationMs: 1200,
    createdAt: date, timeline: JSON.stringify([{ shotId: opening.id, storyboardNumber: 1, startMs: 0, endMs: 1200,
      turns, dialogue: opening.dialogue, audioUrl: opening.audioUrl }]),
  }).run()
  const [retimed] = await read()
  assert.equal(retimed.status, 'stale')
  assert.deepEqual(retimed.timeline, { startMs: 0, endMs: 1200, turns })
  assert.equal((await save(opening.id, retimed.revision)).status, 200)
  assert.equal((await save(opening.id, retimed.revision, false)).status, 200)
  assert.equal((await read())[0].status, 'review')
  db.update(schema.storyboards).set({ dialogue: 'Maya: Selamat pagi.' }).where(eq(schema.storyboards.id, opening.id)).run()
  const [invalidTimeline] = await read()
  assert.equal(invalidTimeline.timelineStale, true)
  assert.equal((await save(opening.id, invalidTimeline.revision)).status, 400)
})
