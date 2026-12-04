import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.SQLITE_PATH = ':memory:'
process.env.MYSQL_AUTO_IMPORT = 'false'
const { db, schema } = await import('../src/db/index.js')
const { buildAgentRequestContext } = await import('../src/agents/context.js')
const { storyboardTools } = await import('../src/agents/tools/storyboard-tools.js')
const { extractTools } = await import('../src/agents/tools/extract-tools.js')

test('storyboard context returns the visible closing state in shot order', async () => {
  const timestamp = new Date().toISOString()
  const timestamps = { createdAt: timestamp, updatedAt: timestamp }
  const drama = db.insert(schema.dramas).values({ title: 'Continuity test', ...timestamps }).returning().get()
  const episode = db.insert(schema.episodes).values({
    dramaId: drama.id, episodeNumber: 1, title: 'The agreement', content: 'They negotiate before he is freed.',
    ...timestamps,
  }).returning().get()

  db.insert(schema.storyboards).values([
    { episodeId: episode.id, storyboardNumber: 9, description: 'The rope is cut.', result: 'His wrists are free.', ...timestamps },
    { episodeId: episode.id, storyboardNumber: 8, description: 'He nods in agreement.', result: 'His wrists are still tied.', ...timestamps },
    { episodeId: episode.id, storyboardNumber: 7, description: 'He makes an offer.', ...timestamps },
  ]).run()

  const requestContext = buildAgentRequestContext({ dramaId: drama.id, episodeId: episode.id })
  const result = await storyboardTools.readStoryboardContext.execute!({}, { requestContext })
  assert.ok('existing_storyboards' in result)
  assert.deepEqual(result.existing_storyboards.map(shot => [shot.shot_number, shot.result]), [
    [7, ''],
    [8, 'His wrists are still tied.'],
    [9, 'His wrists are free.'],
  ])
})

test('episode handoff includes the previous shot state and preserves character visuals', async () => {
  const now = new Date().toISOString()
  const timestamps = { createdAt: now, updatedAt: now }
  const drama = db.insert(schema.dramas).values({ title: 'Continuity handoff', ...timestamps }).returning().get()
  const episode = (episodeNumber: number) => db.insert(schema.episodes).values({
    dramaId: drama.id, title: `Episode ${episodeNumber}`, content: 'Rani waits by the door.', episodeNumber, ...timestamps,
  }).returning().get()
  const previous = episode(1)
  const current = episode(2)
  const rani = db.insert(schema.characters).values({
    dramaId: drama.id, name: 'Rani', appearance: 'Curly hair', styling: 'Green jacket', finalPrompt: 'Reference sheet', ...timestamps,
  }).returning().get()
  const ending = db.insert(schema.storyboards).values({
    episodeId: previous.id, storyboardNumber: 8, result: 'Rani has her right hand on the handle.', bgmPrompt: 'Low piano continues.',
    ...timestamps,
  }).returning().get()
  db.insert(schema.storyboardCharacters).values({ storyboardId: ending.id, characterId: rani.id }).run()
  const dialogue = 'Rani (O.S.): "Tunggu."'
  const audioUrl = 'static/audio/dialogue.mp3'
  const timings = [{ startSec: 0.5, endSec: 1.5 }]
  db.insert(schema.storyboards).values({
    episodeId: current.id, storyboardNumber: 1, dialogue, audioUrl,
    dialogueTiming: JSON.stringify({ audioUrl, dialogue, timings }), facialContinuity: 'Rain on Rani’s cheeks.',
    ...timestamps,
  }).run()
  const context = { requestContext: buildAgentRequestContext({ dramaId: drama.id, episodeId: current.id }) }
  await extractTools.saveDedupCharacters.execute!({
    characters: [{ name: 'Rani', appearance: 'Straight hair', styling: 'Black dress' }],
  }, context)
  const result = await storyboardTools.readStoryboardContext.execute!({}, context)
  assert.ok('existing_storyboards' in result)
  assert.deepEqual(result.previous_episode_ending?.characters, ['Rani'])
  assert.equal(result.previous_episode_ending?.result, ending.result)
  assert.equal(result.previous_episode_ending?.bgm_prompt, ending.bgmPrompt)
  assert.deepEqual(result.existing_storyboards[0].dialogue_timing, { source: 'manual', timings })
  assert.equal(result.existing_storyboards[0].facial_continuity, 'Rain on Rani’s cheeks.')
  assert.equal(result.characters[0].appearance, 'Curly hair')
  assert.equal(result.characters[0].styling, 'Green jacket')
})
