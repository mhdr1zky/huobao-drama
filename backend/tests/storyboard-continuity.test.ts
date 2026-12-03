import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.SQLITE_PATH = ':memory:'
process.env.MYSQL_AUTO_IMPORT = 'false'
const { db, schema } = await import('../src/db/index.js')
const { buildAgentRequestContext } = await import('../src/agents/context.js')
const { storyboardTools } = await import('../src/agents/tools/storyboard-tools.js')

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
