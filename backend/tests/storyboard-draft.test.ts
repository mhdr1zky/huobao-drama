import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eq } from 'drizzle-orm'

process.env.SQLITE_PATH = ':memory:'
process.env.MYSQL_AUTO_IMPORT = 'false'

const { db, schema } = await import('../src/db/index.js')
const { buildAgentRequestContext } = await import('../src/agents/context.js')
const { storyboardTools } = await import('../src/agents/tools/storyboard-tools.js')
const { createStoryboardDraft, finalizeStoryboardDraft } = await import('../src/services/storyboard-draft.js')
const { importStoryboardsForEpisode } = await import('../src/services/storyboard-import.js')
const { now } = await import('../src/utils/response.js')

function seedEpisode(title: string) {
  const ts = now()
  const drama = db.insert(schema.dramas).values({ title, type: 'modern', status: 'draft', createdAt: ts, updatedAt: ts }).returning().get()
  const episode = db.insert(schema.episodes).values({
    dramaId: drama.id,
    episodeNumber: 1,
    title,
    content: 'Nadia: "Kamu yakin?"\nRaka: "Yakin."',
    scriptContent: 'Nadia: "Kamu yakin?"\nRaka: "Yakin."',
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()
  return { drama, episode }
}

function row(shotNumber: number, overrides: Record<string, unknown> = {}) {
  return {
    shot_number: shotNumber,
    shot_type: 'Medium Close-up',
    angle: 'Eye-level',
    movement: 'Static',
    duration: 3,
    description: `Nadia turns her head at shot ${shotNumber}.`,
    result: 'Nadia faces Raka.',
    dialogue: '',
    image_prompt: 'Nadia seated on the left, Raka on the right.',
    video_prompt: `${shotNumber}-second single cut with no extra camera cut.`,
    ...overrides,
  }
}

async function draftContext(dramaId: number, episodeId: number) {
  const storyboardDraft = await createStoryboardDraft({ episodeId, dramaId })
  return { storyboardDraft, requestContext: buildAgentRequestContext({ dramaId, episodeId, storyboardDraft }) }
}

test('rejects dialogue in a wide shot, multiple speakers, and multi-cut descriptions with the shot number', async () => {
  const { drama, episode } = seedEpisode('Storyboard validation')
  const context = await draftContext(drama.id, episode.id)

  const wide = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { shot_type: 'Wide Shot', dialogue: 'Nadia: "Kamu yakin?"' })],
  }, context)
  assert.match(wide.error, /Shot 1/)
  assert.match(wide.error, /Wide Shot/)

  const speakers = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { dialogue: 'Nadia: "Kamu yakin?"\nRaka: "Yakin."' })],
  }, context)
  assert.match(speakers.error, /Shot 1/)
  assert.match(speakers.error, /more than one speaker/)

  const unreadable = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { dialogue: 'Nadia says the line without a colon' })],
  }, context)
  assert.match(unreadable.error, /unreadable dialogue/)

  const multiCut = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { description: '【Shot 1】 Nadia looks up. 【Shot 2】 Raka answers.' })],
  }, context)
  assert.match(multiCut.error, /multiple camera cuts/)

  const multiCutPrompt = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { video_prompt: '0-2s Nadia looks up. 【Shot 2】 Raka answers.' })],
  }, context)
  assert.match(multiCutPrompt.error, /multiple camera cuts in video_prompt/)

  const wideNoDialogue = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { shot_type: 'Wide Shot', dialogue: '' })],
  }, context)
  assert.equal(wideNoDialogue.draft, true)
  assert.equal(wideNoDialogue.count, 1)

  const offscreen = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(2, { shot_type: 'Wide Shot', dialogue: 'Nadia (O.S.): "Kamu yakin?"' })],
  }, context)
  assert.match(offscreen.error, /Shot 2.*Wide Shot/)
})

test('resubmitting a batch replaces staged rows instead of creating duplicates, then finalizes once', async () => {
  const { drama, episode } = seedEpisode('Storyboard retry')
  const context = await draftContext(drama.id, episode.id)

  const first = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1), row(2)],
  }, context)
  assert.equal(first.draft_count, 2)

  const retry = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { description: 'Corrected opening action.' }), row(2)],
  }, context)
  assert.equal(retry.draft_count, 2)

  const finalized = await storyboardTools.finalizeStoryboards.execute!({}, context)
  assert.equal(finalized.finalized, true)
  assert.equal(finalized.count, 2)
  assert.equal(db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all().length, 0)
  finalizeStoryboardDraft(context.storyboardDraft)

  const saved = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  assert.equal(saved.length, 2)
  assert.equal(saved.find(shot => shot.storyboardNumber === 1)?.description, 'Corrected opening action.')

  const already = await storyboardTools.finalizeStoryboards.execute!({}, context)
  assert.equal(already.finalized, true)
  assert.equal(already.already_finalized, true)
})

test('Generate Storyboard publishes the marked draft only when the provider finishes successfully', async t => {
  const { drama, episode } = seedEpisode('Generasi storyboard')
  const timestamp = now()
  const old = db.insert(schema.storyboards).values({
    episodeId: episode.id, storyboardNumber: 1, description: 'Storyboard lama.',
    createdAt: timestamp, updatedAt: timestamp,
  }).returning().get()
  const { mastra } = await import('../src/mastra/index.js')
  const { default: route } = await import('../src/routes/agent.js')
  const agent = mastra.getAgent('storyboard_breaker')
  let mode: 'unfinished' | 'failure' | 'success' = 'unfinished'
  const current = () => db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  t.mock.method(agent, 'generate', async (_messages: unknown, context: Awaited<ReturnType<typeof draftContext>>) => {
    await storyboardTools.saveStoryboards.execute!({ storyboards: [
      row(1, { dialogue: 'Nadia: "Kamu yakin?"' }),
      row(2, { description: 'Raka menatap Nadia dalam diam.' }),
      row(3, { dialogue: 'Raka: "Yakin."' }),
    ] }, context)
    if (mode !== 'unfinished') {
      assert.equal((await storyboardTools.finalizeStoryboards.execute!({}, context)).finalized, true)
      assert.equal(current()[0].id, old.id)
    }
    if (mode === 'failure') throw new Error('Simulated provider interruption')
    return { text: 'Draf siap.' }
  })
  const request = () => route.request('/storyboard_breaker/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Bagi storyboard', drama_id: drama.id, episode_id: episode.id }),
  })
  assert.equal((await request()).status, 400)
  assert.equal(current()[0].id, old.id)
  mode = 'failure'
  assert.equal((await request()).status, 400)
  assert.equal(current()[0].id, old.id)
  mode = 'success'
  assert.equal((await request()).status, 200)
  assert.deepEqual(current().map(shot => shot.storyboardNumber), [1, 2, 3])
})

test('finalization is atomic and rolls back when a staged asset reference disappears', async () => {
  const { drama, episode } = seedEpisode('Storyboard rollback')
  const ts = now()
  const old = db.insert(schema.storyboards).values({
    episodeId: episode.id,
    storyboardNumber: 1,
    description: 'Old storyboard survives failed finalization.',
    duration: 4,
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()
  const character = db.insert(schema.characters).values({
    dramaId: drama.id,
    name: 'Nadia',
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()

  const draft = await createStoryboardDraft({ episodeId: episode.id, dramaId: drama.id })
  const context = { requestContext: buildAgentRequestContext({ dramaId: drama.id, episodeId: episode.id, storyboardDraft: draft }) }
  const staged = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { character_ids: [character.id] }), row(2)],
  }, context)
  assert.equal(staged.draft_count, 2)

  await storyboardTools.finalizeStoryboards.execute!({}, context)
  db.update(schema.characters).set({ deletedAt: now() }).where(eq(schema.characters.id, character.id)).run()

  assert.throws(() => finalizeStoryboardDraft(draft), /references missing character_ids/)
  const saved = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  assert.equal(saved.length, 1)
  assert.equal(saved[0].id, old.id)
  assert.equal(saved[0].description, old.description)
})

test('finalization refuses to overwrite a storyboard edited while generation was running', async () => {
  const { drama, episode } = seedEpisode('Storyboard conflict')
  const ts = now()
  const old = db.insert(schema.storyboards).values({
    episodeId: episode.id,
    storyboardNumber: 1,
    description: 'Before generation.',
    duration: 4,
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()

  const draft = await createStoryboardDraft({ episodeId: episode.id, dramaId: drama.id })
  const context = { requestContext: buildAgentRequestContext({ dramaId: drama.id, episodeId: episode.id, storyboardDraft: draft }) }
  await storyboardTools.saveStoryboards.execute!({ storyboards: [row(1), row(2)] }, context)
  await storyboardTools.finalizeStoryboards.execute!({}, context)

  db.update(schema.storyboards).set({ description: 'Edited during generation.', updatedAt: ts })
    .where(eq(schema.storyboards.id, old.id)).run()

  assert.throws(() => finalizeStoryboardDraft(draft), /berubah selama Generate Storyboard/)
  const saved = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  assert.equal(saved.length, 1)
  assert.equal(saved[0].description, 'Edited during generation.')
})

test('finalization requires a complete numbered sequence and a non-empty video_prompt', async () => {
  const { drama, episode } = seedEpisode('Storyboard completeness')
  const draft = await createStoryboardDraft({ episodeId: episode.id, dramaId: drama.id })
  const context = { requestContext: buildAgentRequestContext({ dramaId: drama.id, episodeId: episode.id, storyboardDraft: draft }) }

  await storyboardTools.saveStoryboards.execute!({ storyboards: [row(1), row(3)] }, context)
  const gap = await storyboardTools.finalizeStoryboards.execute!({}, context)
  assert.match(gap.error, /numbered 1-2 without gaps/)
  assert.equal(draft.finalized, false)

  const missingPrompt = await createStoryboardDraft({ episodeId: episode.id, dramaId: drama.id })
  const missingContext = { requestContext: buildAgentRequestContext({ dramaId: drama.id, episodeId: episode.id, storyboardDraft: missingPrompt }) }
  await storyboardTools.saveStoryboards.execute!({ storyboards: [row(1, { video_prompt: '' })] }, missingContext)
  const missing = await storyboardTools.finalizeStoryboards.execute!({}, missingContext)
  assert.match(missing.error, /missing video_prompt/)
  assert.equal(missingPrompt.finalized, false)
  assert.equal(db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all().length, 0)
})

test('accepts narration in a wide shot without treating it as a visible speaker', async () => {
  const { drama, episode } = seedEpisode('Storyboard narration')
  const context = await draftContext(drama.id, episode.id)

  const narration = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { shot_type: 'Wide Shot', dialogue: 'Narration: "Hujan turun sejak pagi."' })],
  }, context)
  assert.equal(narration.draft, true)
  assert.equal(narration.draft_count, 1)

  const os = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(2, { shot_type: 'Medium Close-up', dialogue: 'Nadia (O.S.): "Kamu yakin?"' })],
  }, context)
  assert.equal(os.draft_count, 2)

  const mixed = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(3, { shot_type: 'Medium Close-up', dialogue: 'Narration: "Hujan turun."\nNadia: "Kamu yakin?"' })],
  }, context)
  assert.match(mixed.error, /Shot 3/)
  assert.match(mixed.error, /more than one speaker/)
})

test('rejects non-positive durations and asset references outside the drama', async () => {
  const { drama, episode } = seedEpisode('Storyboard numeric validation')
  const other = seedEpisode('Other drama')
  const context = await draftContext(drama.id, episode.id)

  const duration = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { duration: 0 })],
  }, context)
  assert.match(duration.error, /Shot 1/)
  assert.match(duration.error, /positive duration/)

  const scene = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { scene_id: 9999 })],
  }, context)
  assert.match(scene.error, /Shot 1/)
  assert.match(scene.error, /scene_id/)

  const character = await storyboardTools.saveStoryboards.execute!({
    storyboards: [row(1, { character_ids: [9999] })],
  }, context)
  assert.match(character.error, /Shot 1/)
  assert.match(character.error, /character_ids/)

  assert.equal(db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, other.episode.id)).all().length, 0)
})

test('replace_existing clears earlier staged rows only after the new batch validates', async () => {
  const { drama, episode } = seedEpisode('Storyboard replace draft')
  const context = await draftContext(drama.id, episode.id)

  await storyboardTools.saveStoryboards.execute!({ storyboards: [row(1), row(2), row(3)] }, context)
  const rejected = await storyboardTools.saveStoryboards.execute!({
    replace_existing: true,
    storyboards: [row(1, { shot_type: 'Wide Shot', dialogue: 'Nadia: "Kamu yakin?"' })],
  }, context)
  assert.ok(rejected.error)

  const stillThree = await storyboardTools.saveStoryboards.execute!({ storyboards: [row(3)] }, context)
  assert.equal(stillThree.draft_count, 3)

  const replaced = await storyboardTools.saveStoryboards.execute!({
    replace_existing: true,
    storyboards: [row(1, { description: 'New single plan.' })],
  }, context)
  assert.equal(replaced.draft_count, 1)

  const finalized = await storyboardTools.finalizeStoryboards.execute!({}, context)
  assert.equal(finalized.count, 1)
  finalizeStoryboardDraft(context.storyboardDraft)
  const saved = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  assert.equal(saved.length, 1)
  assert.equal(saved[0].description, 'New single plan.')
})

test('legacy direct save and import still accept multi-sub-shot rows without draft validation', async () => {
  const { drama, episode } = seedEpisode('Legacy storyboard path')
  const legacyDescription = '【Shot 1】 Nadia looks up. 【Shot 2】 Raka answers.'
  const direct = await storyboardTools.saveStoryboards.execute!({
    replace_existing: true,
    storyboards: [row(1, {
      shot_type: 'Wide Shot',
      dialogue: 'Nadia: "Kamu yakin?"\nRaka: "Yakin."',
      description: legacyDescription,
    })],
  }, { requestContext: buildAgentRequestContext({ dramaId: drama.id, episodeId: episode.id }) })
  assert.equal(direct.count, 1)
  const directSaved = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  assert.equal(directSaved[0].description, legacyDescription)
  assert.equal(directSaved[0].dialogue, 'Nadia: "Kamu yakin?"\nRaka: "Yakin."')

  const imported = await importStoryboardsForEpisode(episode.id, {
    replace_existing: true,
    storyboards: [{
      shot_number: 1,
      shot_type: 'Medium Shot',
      description: legacyDescription,
      dialogue: 'Nadia: "Kamu yakin?"',
      duration: 4,
    }],
  })
  assert.equal(imported.created, 1)
  const importedSaved = db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episode.id)).all()
  assert.equal(importedSaved.length, 1)
  assert.equal(importedSaved[0].description, legacyDescription)
  assert.equal(importedSaved[0].shotType, 'Medium Shot')
})

function seedOldStoryboard(episodeId: number, description = 'Old storyboard survives.') {
  const ts = now()
  return db.insert(schema.storyboards).values({
    episodeId,
    storyboardNumber: 1,
    description,
    duration: 4,
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()
}

function savedStoryboards(episodeId: number) {
  return db.select().from(schema.storyboards).where(eq(schema.storyboards.episodeId, episodeId)).all()
}

function toolResult(toolName: string, result: unknown) {
  return { payload: { toolName, result } }
}

function generatedResult(entries: any[]) {
  return { text: 'Storyboard complete.', steps: [{ toolResults: entries }], toolResults: entries, toolCalls: [] }
}

async function postStoryboardChat(dramaId: number, episodeId: number) {
  const { default: agentRoutes } = await import('../src/routes/agent.ts')
  return agentRoutes.request('/storyboard_breaker/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Generate storyboard', drama_id: dramaId, episode_id: episodeId }),
  })
}

async function stubStoryboardGenerate(t: any, generate: (options: any) => Promise<any>) {
  const { mastra } = await import('../src/mastra/index.ts')
  const agent = mastra.getAgent('storyboard_breaker')
  t.mock.method(agent, 'generate', async (_messages: any, options: any) => generate(options))
}

test('storyboard route does not commit when the provider fails after the finalize marker', async (t) => {
  const { drama, episode } = seedEpisode('Storyboard provider failure')
  const old = seedOldStoryboard(episode.id)

  await stubStoryboardGenerate(t, async (options) => {
    const context = { requestContext: options.requestContext }
    await storyboardTools.saveStoryboards.execute!({ storyboards: [row(1), row(2)] }, context)
    await storyboardTools.finalizeStoryboards.execute!({}, context)
    throw new Error('provider disconnected after finalize')
  })

  const response = await postStoryboardChat(drama.id, episode.id)
  assert.equal(response.status, 400)
  assert.match((await response.json()).message, /provider disconnected after finalize/)

  const saved = savedStoryboards(episode.id)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].id, old.id)
  assert.equal(saved[0].description, old.description)
})

test('storyboard route commits after generation succeeds and the draft is marked final', async (t) => {
  const { drama, episode } = seedEpisode('Storyboard provider success')
  const old = seedOldStoryboard(episode.id)

  await stubStoryboardGenerate(t, async (options) => {
    const context = { requestContext: options.requestContext }
    const saved = await storyboardTools.saveStoryboards.execute!({
      storyboards: [row(1, { description: 'Nadia speaks first.' }), row(2, { description: 'Raka reacts.' })],
    }, context)
    const finalized = await storyboardTools.finalizeStoryboards.execute!({}, context)
    return generatedResult([
      toolResult('save_storyboards', saved),
      toolResult('finalize_storyboards', finalized),
    ])
  })

  const response = await postStoryboardChat(drama.id, episode.id)
  assert.equal(response.status, 200)

  const saved = savedStoryboards(episode.id)
  assert.equal(saved.length, 2)
  assert.notEqual(saved[0].id, old.id)
  assert.deepEqual(saved.map(shot => [shot.storyboardNumber, shot.description]), [
    [1, 'Nadia speaks first.'],
    [2, 'Raka reacts.'],
  ])
})

test('storyboard route leaves the old storyboard intact when the agent never marks the draft final', async (t) => {
  const { drama, episode } = seedEpisode('Storyboard no marker')
  const old = seedOldStoryboard(episode.id)

  await stubStoryboardGenerate(t, async (options) => {
    const context = { requestContext: options.requestContext }
    const saved = await storyboardTools.saveStoryboards.execute!({ storyboards: [row(1), row(2)] }, context)
    return generatedResult([toolResult('save_storyboards', saved)])
  })

  const response = await postStoryboardChat(drama.id, episode.id)
  assert.equal(response.status, 400)
  assert.match((await response.json()).message, /belum lengkap/)

  const saved = savedStoryboards(episode.id)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].id, old.id)
  assert.equal(saved[0].description, old.description)
})

test('storyboard route commits a corrected retry once without duplicate rows', async (t) => {
  const { drama, episode } = seedEpisode('Storyboard draft retry route')
  seedOldStoryboard(episode.id)

  await stubStoryboardGenerate(t, async (options) => {
    const context = { requestContext: options.requestContext }
    await storyboardTools.saveStoryboards.execute!({
      storyboards: [row(1, { description: 'First draft.' }), row(2)],
    }, context)
    const retried = await storyboardTools.saveStoryboards.execute!({
      storyboards: [row(1, { description: 'Corrected draft.' }), row(2)],
    }, context)
    const finalized = await storyboardTools.finalizeStoryboards.execute!({}, context)
    return generatedResult([
      toolResult('save_storyboards', retried),
      toolResult('finalize_storyboards', finalized),
    ])
  })

  const response = await postStoryboardChat(drama.id, episode.id)
  assert.equal(response.status, 200)

  const saved = savedStoryboards(episode.id)
  assert.deepEqual(saved.map(shot => shot.storyboardNumber), [1, 2])
  assert.equal(saved.find(shot => shot.storyboardNumber === 1)?.description, 'Corrected draft.')
})

test('storyboard_breaker exposes only read, save, and finalize while prompt_generator keeps update', async () => {
  const { agentRegistry } = await import('../src/agents/index.ts')
  const breakdownTools = Object.keys(await agentRegistry.storyboard_breaker.listTools()).sort()
  assert.deepEqual(breakdownTools, ['finalizeStoryboards', 'readStoryboardContext', 'saveStoryboards'])

  const promptTools = Object.keys(await agentRegistry.prompt_generator.listTools())
  assert.ok(promptTools.includes('updateStoryboard'))
  assert.ok(!promptTools.includes('saveStoryboards'))
  assert.ok(!promptTools.includes('finalizeStoryboards'))
})
