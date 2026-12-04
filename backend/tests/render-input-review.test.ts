import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

test('render input review survives history cleanup and binds export approval to the exact versions', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'huobao-render-review-'))
  process.env.SQLITE_PATH = path.join(root, 'test.sqlite3')
  process.env.HUOBAO_DATA_DIR = root
  process.env.STORAGE_PATH = path.join(root, 'static')
  process.env.MYSQL_AUTO_IMPORT = 'false'
  const { db, schema } = await import('../src/db/index.js')
  t.after(async () => {
    db.$client.close()
    await rm(root, { recursive: true, force: true })
  })
  const { reviewRenderInputs, verifyRenderInputs, RenderInputReviewRequired } = await import('../src/services/render-input-review.js')
  const { incomingSceneAnchor, previousSceneShot } = await import('../src/services/scene-anchor.js')
  const { default: tasks } = await import('../src/routes/tasks.js')
  const { default: merge } = await import('../src/routes/merge.js')
  const { default: storyboards } = await import('../src/routes/storyboards.js')
  const now = new Date().toISOString()
  const stamps = { createdAt: now, updatedAt: now }
  const episode = db.insert(schema.episodes).values({ ...stamps, dramaId: 1, episodeNumber: 1, title: 'Episode' }).returning().get()
  db.insert(schema.episodeScenes).values({ episodeId: episode.id, sceneId: 1, createdAt: now }).run()
  const [parent, child, nextScene] = db.insert(schema.storyboards).values([
    { ...stamps, episodeId: episode.id, storyboardNumber: 7, sceneId: 1, videoUrl: 'static/current.mp4', lastFrameImage: 'static/images/anchor-1-new.jpg' },
    { ...stamps, episodeId: episode.id, storyboardNumber: 8, sceneId: 1, videoUrl: 'static/child.mp4', audioUrl: 'static/current.mp3',
      composedVideoUrl: 'static/child-mix.mp4', lastFrameImage: 'static/images/anchor-2-current.jpg' },
    { ...stamps, episodeId: episode.id, storyboardNumber: 9, sceneId: 2 },
  ]).returning().all()
  const oldFrame = 'static/images/anchor-1-old.jpg'
  const oldAudio = 'static/old.mp3'
  const task = db.insert(schema.sysTask).values({
    ...stamps, storyboardId: child.id, type: 'video', status: 'completed', localPath: child.videoUrl,
    params: JSON.stringify({ firstFrameUrl: oldFrame, drivenAudioUrl: oldAudio }),
  }).returning().get()
  const expected = ['opening_changed', 'dialogue_audio_changed']
  assert.equal(previousSceneShot(nextScene), undefined)
  assert.equal(await incomingSceneAnchor(episode.id, nextScene.id), undefined)
  assert.deepEqual(reviewRenderInputs(child).reasons, expected)
  const remove = await tasks.request(`/${task.id}?video_history_only=true`, { method: 'DELETE' })
  assert.equal(remove.status, 200)
  assert.equal(db.select().from(schema.sysTask).where(eq(schema.sysTask.id, task.id)).get(), undefined)
  assert.deepEqual(reviewRenderInputs(child).reasons, expected)

  const response = await merge.request(`/episodes/${episode.id}/merge`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ storyboard_ids: [child.id] }),
  })
  assert.equal(response.status, 409)
  const { data } = await response.json()
  assert.deepEqual(data.issues[0].reasons, expected)
  assert.equal(db.select().from(schema.videoMerges).all().length, 0)
  assert.doesNotThrow(() => verifyRenderInputs([child], true, data.review_token))

  const updateAudio = await storyboards.request(`/${child.id}`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ audio_url: '/static/another.mp3' }),
  })
  assert.equal(updateAudio.status, 200)
  const refreshedChild = db.select().from(schema.storyboards).where(eq(schema.storyboards.id, child.id)).get()!
  assert.equal(refreshedChild.composedVideoUrl, null)
  assert.equal(refreshedChild.lastFrameImage, child.lastFrameImage)
  assert.throws(() => verifyRenderInputs([refreshedChild], true, data.review_token), RenderInputReviewRequired)

  db.update(schema.storyboards).set({ lastFrameImage: oldFrame }).where(eq(schema.storyboards.id, parent.id)).run()
  assert.deepEqual(reviewRenderInputs({ ...refreshedChild, audioUrl: oldAudio }).reasons, [])
  db.insert(schema.sysTask).values({
    ...stamps, storyboardId: child.id, type: 'video', status: 'completed', localPath: child.videoUrl,
    params: JSON.stringify({ openingReference: { frame: oldFrame, source: { shotId: parent.id, video: 'static/old-video.mp4' } } }),
  }).run()
  assert.deepEqual(reviewRenderInputs(child).reasons, ['opening_changed'])
})
