import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.SQLITE_PATH = ':memory:'
process.env.MYSQL_AUTO_IMPORT = 'false'
const { db, schema } = await import('../src/db/index.js')
const { prepareAudio, splitAudioScript } = await import('../src/services/prepare-audio.js')
const scriptContent = [
  '## S01 | INT · Rumah | Pagi',
  'Raka menoleh.',
  '[SFX] Bel pintu.',
  '**Raka:** (pelan) "Siapa?"',
  'Nadia (O.S.): Aku.',
  '## S02 | EXT · Jalan | Siang',
  '[BGM] Piano',
  'Raka: Tunggu!',
  'Pintu tertutup.',
].join('\n')

test('separates speech, action and cues and leaves unstructured prose alone', () => {
  const shots = splitAudioScript(scriptContent)
  assert.equal(shots.length, 4)
  assert.equal(shots[0].dialogue, 'Raka: "Siapa?"')
  assert.match(shots[0].description, /menoleh.*pelan/s)
  assert.equal(shots[0].soundEffect, 'Bel pintu.')
  assert.equal(shots[1].offscreen, true)
  assert.equal(shots[2].bgmPrompt, 'Piano')
  assert.equal(shots[3].location, 'Jalan')
  assert.equal(shots[3].dialogue, '')
  assert.ok(shots.every(s => s.duration > 0))
  assert.deepEqual(splitAudioScript('Cerita biasa tanpa format.'), [])
})

test('preparation reuses voices and never replaces an existing storyboard', () => {
  const ts = { createdAt: '2026-01-01', updatedAt: '2026-01-01' }
  const drama = db.insert(schema.dramas).values({ title: 'Test', type: 'modern', status: 'draft', ...ts }).returning().get()
  const dramaId = drama.id
  const ep = db.insert(schema.episodes).values({ dramaId, title: 'Test', episodeNumber: 1, scriptContent, ...ts }).returning().get()
  db.insert(schema.characters).values({ dramaId, name: 'Raka', voiceId: 'existing', ...ts }).run()
  assert.equal(prepareAudio(ep.id), 4)
  const before = db.select().from(schema.storyboards).all()
  assert.ok(before[0].sceneId && before[0].sceneId !== before[2].sceneId)
  db.update(schema.episodes).set({ scriptContent: 'Ari: Halo.' }).run()
  assert.equal(prepareAudio(ep.id), 0)
  assert.deepEqual(db.select().from(schema.storyboards).all(), before)
  assert.equal(db.select().from(schema.characters).all().length, 2)
  assert.equal(db.select().from(schema.episodeCharacters).all().length, 2)
  assert.equal(db.select().from(schema.storyboardCharacters).all().length, 2)
  assert.equal(db.select().from(schema.characters).get()?.voiceId, 'existing')
})
