import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('episode reviews use a balanced snapshot of active shots and persist reanalysis', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'huobao-episode-review-'))
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.MYSQL_AUTO_IMPORT = 'false'
  const { db, schema } = await import('../src/db/index.js')
  t.after(async () => {
    db.$client.close()
    await rm(root, { recursive: true, force: true })
  })
  const { default: episodes } = await import('../src/routes/episodes.js')
  const now = new Date().toISOString()
  const timestamps = { createdAt: now, updatedAt: now }
  const [episode, otherEpisode] = db.insert(schema.episodes).values([
    { ...timestamps, dramaId: 1, episodeNumber: 1, title: 'Episode 1' },
    { ...timestamps, dramaId: 1, episodeNumber: 2, title: 'Episode 2' },
  ]).returning().all()
  const [firstShot, secondShot, deletedShot, otherShot] = db.insert(schema.storyboards).values([
    { ...timestamps, episodeId: episode.id, storyboardNumber: 1, sceneId: 1, lastFrameImage: 'static/current-anchor.png' },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 2, sceneId: 1, videoUrl: 'static/current.mp4', audioUrl: 'static/current.mp3' },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 3, deletedAt: now },
    { ...timestamps, episodeId: otherEpisode.id, storyboardNumber: 1 },
  ]).returning().all()
  const config = db.insert(schema.aiServiceConfigs).values({
    ...timestamps, name: 'Fixture', serviceType: 'text', provider: 'openai', baseUrl: 'https://api.openai.com',
    apiKey: 'fixture-key', model: '["review-test"]', isActive: true,
  }).returning().get()
  db.insert(schema.sysTask).values({
    ...timestamps, type: 'video', storyboardId: secondShot.id, status: 'completed', localPath: secondShot.videoUrl,
    params: JSON.stringify({ firstFrameUrl: 'static/old-anchor.png', drivenAudioUrl: 'static/old.mp3', chunks: [{}, {}] }),
  }).run()
  const reviewUrl = `/${episode.id}/reviews`
  const analyze = () => episodes.request(`${reviewUrl}/analysis`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ config_id: config.id }),
  })
  assert.equal((await analyze()).status, 400)

  const note = (storyboardId: number, content: string) => ({
    storyboardId, content, kind: 'note' as const, category: 'continuity' as const, createdAt: now,
  })
  const secondShotNote = db.insert(schema.shotReviews).values(note(secondShot.id, 'Acuan terlihat dari versi lama.')).returning().get()
  db.insert(schema.shotReviews).values([
    ...Array.from({ length: 41 }, (_, i) => note(firstShot.id, `Catatan ${i}`)),
    note(deletedShot.id, 'DELETED_SHOT'),
    note(otherShot.id, 'OTHER_EPISODE'),
  ]).run()

  let calls = 0
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body))
    const data = request.messages.find((message: { role: string }) => message.role === 'user').content
    assert.doesNotMatch(data, /DELETED_SHOT|OTHER_EPISODE|static\/|fixture-key/)
    const context = JSON.parse(data)
    assert.equal(context.sourceShotCount, 2)
    assert.equal(context.sourceNoteCount, 40)
    assert.equal(context.shots[1].notes[0].id, secondShotNote.id)
    assert.equal(context.shots[1].render.currentTask.openingMatchesCurrentReference, false)
    assert.equal(context.shots[1].render.currentTask.drivenAudioMatchesCurrentTrack, false)
    calls++
    return Response.json({
      id: `review-${calls}`, created: 0, model: 'review-test',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: `Perbaiki alur ${calls}.` } }],
    })
  })
  const first = await analyze()
  assert.equal(first.status, 201)
  const { data: firstReview } = await first.json()
  assert.equal(firstReview.total_note_count, 42)
  const newestNote = db.insert(schema.shotReviews).values(note(firstShot.id, 'Acuan baru sudah diperiksa.')).returning().get()
  const second = await analyze()
  assert.equal(second.status, 201)
  const { data: history } = await (await episodes.request(reviewUrl)).json()
  assert.equal(history.through_note_id, newestNote.id)
  assert.deepEqual(history.entries.map((entry: { content: string }) => entry.content), ['Perbaiki alur 2.', 'Perbaiki alur 1.'])
  db.update(schema.episodes).set({ deletedAt: now }).where(eq(schema.episodes.id, episode.id)).run()
  assert.equal((await episodes.request(reviewUrl)).status, 404)
})
