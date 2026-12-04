import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import Database from 'better-sqlite3'

test('keeps independent shot notes and persists each analysis of a saved note snapshot', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'huobao-shot-reviews-'))
  const databasePath = path.join(root, 'test.sqlite3')
  process.env.SQLITE_PATH = databasePath
  process.env.HUOBAO_DATA_DIR = root
  process.env.MYSQL_AUTO_IMPORT = 'false'
  let closeDb: (() => void) | undefined
  t.after(async () => {
    closeDb?.()
    await fs.rm(root, { recursive: true, force: true })
  })
  const { db, schema } = await import('../src/db/index.js')
  closeDb = () => db.$client.close()
  const { default: storyboards } = await import('../src/routes/storyboards.js')
  const { default: episodes } = await import('../src/routes/episodes.js')

  const timestamps = { createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  const episode = db.insert(schema.episodes).values({
    ...timestamps, dramaId: 1, episodeNumber: 1, title: 'Episode',
  }).returning().get()
  const [shot, other] = db.insert(schema.storyboards).values([
    { ...timestamps, episodeId: episode.id, storyboardNumber: 1, description: 'Kamera mendekat.' },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 2 },
  ]).returning().all()
  const config = db.insert(schema.aiServiceConfigs).values({
    ...timestamps, name: 'Review model', serviceType: 'text', provider: 'openai',
    baseUrl: 'https://api.openai.com', apiKey: 'test', model: '["review-test"]', isActive: true,
  }).returning().get()

  const post = (url: string, body: object) => storyboards.request(url, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const reviewsUrl = `/${shot.id}/reviews`
  const analyze = () => post(`${reviewsUrl}/analysis`, { language: 'id', config_id: config.id })
  assert.equal((await storyboards.request('/0/reviews')).status, 404)
  assert.equal((await analyze()).status, 400)
  assert.equal((await post(reviewsUrl, { category: 'audio', content: '   ' })).status, 400)
  const firstNote = await post(reviewsUrl, { category: 'visual', content: '  Arah pandang berubah.  ' })
  assert.equal(firstNote.status, 201)
  const { data: note } = await firstNote.json()
  assert.equal(note.content, 'Arah pandang berubah.')
  assert.deepEqual((await (await storyboards.request(`/${other.id}/reviews`)).json()).data.entries, [])

  let calls = 0
  let bulk = false
  let markBulkStarted!: () => void
  let releaseBulk!: () => void
  const bulkStarted = new Promise<void>(resolve => { markBulkStarted = resolve })
  const bulkPaused = new Promise<void>(resolve => { releaseBulk = resolve })
  const reviewedNoteIds: number[] = []
  let markStarted!: () => void
  let release!: () => void
  const started = new Promise<void>(resolve => { markStarted = resolve })
  const paused = new Promise<void>(resolve => { release = resolve })
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.match(String(input), /\/chat\/completions$/)
    const request = JSON.parse(String(init?.body))
    const context = JSON.parse(request.messages.find((message: { role: string }) => message.role === 'user').content)
    if (bulk) {
      assert.equal(request.model, 'bulk-review-test')
      if (context.shot.number === 2) return Response.json({ error: { message: 'Test provider failure' } }, { status: 400 })
      if (context.shot.number === 1 && context.notes) {
        if (!reviewedNoteIds.length) {
          markBulkStarted()
          await bulkPaused
        }
        reviewedNoteIds.push(...context.notes.map((item: { id: number }) => item.id))
      }
      const content = context.findings ? 'Hasil gabungan shot 1.' : `Hasil shot ${context.shot.number}.`
      return Response.json({
        id: 'bulk-analysis', created: 0, model: request.model,
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
      })
    }
    if (context.shots) {
      assert.deepEqual(context.shots.map((item: { number: number }) => item.number), [1, 2])
      assert.equal(context.totalNoteCount, 3)
      return Response.json({
        id: 'episode-analysis', created: 0, model: 'review-test',
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'Periksa kontinuitas antar-shot.' } }],
      })
    }
    assert.equal(context.shot.description, 'Kamera mendekat.')
    assert.equal(context.notes[0].content, note.content)
    calls++
    assert.equal(context.notes.length, calls)
    if (calls === 1) {
      markStarted()
      await paused
    }
    return Response.json({
      id: `analysis-${calls}`, created: 0, model: 'review-test',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: `Periksa kontinuitas ${calls}.` } }],
    })
  })

  const first = analyze()
  await Promise.race([started, first.then(res => assert.fail(`Model call did not pause: ${res.status}`))])
  let secondNote
  try {
    assert.equal((await analyze()).status, 409)
    secondNote = (await (await post(reviewsUrl, { category: 'audio', content: 'Dialog terpotong.' })).json()).data
  } finally {
    release()
  }
  const firstResult = await first
  assert.equal(firstResult.status, 201)
  assert.equal((await firstResult.json()).data.through_note_id, note.id)
  const secondResult = await analyze()
  assert.equal(secondResult.status, 201)
  const { data: latest } = await secondResult.json()
  assert.equal(latest.source_note_count, 2)
  assert.equal(latest.through_note_id, secondNote.id)
  const { data: history } = await (await storyboards.request(reviewsUrl)).json()
  assert.deepEqual(history.entries.map((entry: { kind: string }) => entry.kind), ['analysis', 'analysis', 'note', 'note'])

  assert.equal((await post(`/${other.id}/reviews`, { category: 'continuity', content: 'Posisi tubuh berubah.' })).status, 201)
  const episodeUrl = `/${episode.id}/reviews`
  const mergedReview = await episodes.request(`${episodeUrl}/analysis`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ config_id: config.id }),
  })
  assert.equal(mergedReview.status, 201)
  const { data: episodeReview } = await (await episodes.request(episodeUrl)).json()
  assert.equal(episodeReview.entries[0].source_shot_count, 2)
  assert.equal(episodeReview.entries[0].source_note_count, 3)
  assert.equal(episodeReview.entries[0].content, 'Periksa kontinuitas antar-shot.')

  const [third, withoutNotes] = db.insert(schema.storyboards).values([
    { ...timestamps, episodeId: episode.id, storyboardNumber: 3 },
    { ...timestamps, episodeId: episode.id, storyboardNumber: 4 },
  ]).returning().all()
  assert.equal((await post(`/${third.id}/reviews`, { category: 'workflow', content: 'Uji pratinjau.' })).status, 201)
  const olderAndNewerNotes = db.insert(schema.shotReviews).values(Array.from({ length: 21 }, (_, index) => ({
    storyboardId: shot.id, kind: 'note' as const, category: 'visual' as const,
    content: `${index} ${'A'.repeat(1_800)}`, createdAt: timestamps.createdAt,
  }))).returning().all()
  bulk = true
  const batchUrl = `${episodeUrl}/shot-analysis`
  const startBatch = () => episodes.request(batchUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config_id: config.id, model: 'bulk-review-test' }),
  })
  assert.equal((await startBatch()).status, 200)
  await bulkStarted
  try {
    const { data: duplicate } = await (await startBatch()).json()
    assert.equal(duplicate.batch.total, 3)
  } finally {
    releaseBulk()
  }
  let batch
  for (let attempt = 0; attempt < 100; attempt++) {
    batch = (await (await episodes.request(batchUrl)).json()).data.batch
    if (batch.status === 'done') break
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.deepEqual(batch, { status: 'done', total: 3, saved: 2, failed_shot_numbers: [2] })
  assert.deepEqual(reviewedNoteIds, [note.id, secondNote.id, ...olderAndNewerNotes.map(item => item.id)])
  const bulkResult = (await (await storyboards.request(reviewsUrl)).json()).data.entries[0]
  assert.equal(bulkResult.source_note_count, 23)
  assert.equal(bulkResult.content, 'Hasil gabungan shot 1.')
  assert.equal((await (await storyboards.request(`/${third.id}/reviews`)).json()).data.entries[0].content, 'Hasil shot 3.')
  assert.deepEqual((await (await storyboards.request(`/${withoutNotes.id}/reviews`)).json()).data.entries, [])

  const persisted = new Database(databasePath, { readonly: true })
  try {
    assert.deepEqual(persisted.prepare('SELECT content FROM shot_reviews WHERE id = ?').get(latest.id), { content: 'Periksa kontinuitas 2.' })
  } finally {
    persisted.close()
  }
  await storyboards.request(`/${shot.id}`, { method: 'DELETE' })
  assert.equal((await storyboards.request(reviewsUrl)).status, 404)
  assert.equal(db.select().from(schema.shotReviews).all().some(entry => entry.storyboardId === shot.id), false)
})
