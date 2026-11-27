import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildLanguageDirective } from '../src/agents/language.js'
import { CONTENT_LANGUAGES } from '../src/services/app-settings.js'
import { promptFilePath } from '../src/agents/prompts.js'
import { buildAgentRequestContext, getContentLanguageFromRC } from '../src/agents/context.js'
import { normalizeName, normalizeLocation, importAllAssets } from '../src/services/asset-import.js'
import { db, schema } from '../src/db/index.js'
import { now } from '../src/utils/response.js'

test('i18n Indonesian support in backend configuration', () => {
  // 1. CONTENT_LANGUAGES includes 'id'
  assert.ok((CONTENT_LANGUAGES as readonly string[]).includes('id'), "CONTENT_LANGUAGES must include 'id'")

  // 2. buildLanguageDirective('id') includes Bahasa Indonesia with highest priority
  const directive = buildLanguageDirective('id')
  assert.match(directive, /Output Language \(HIGHEST PRIORITY\)/)
  assert.match(directive, /Bahasa Indonesia/)

  // 3. buildAgentRequestContext respects language: 'id'
  const rc = buildAgentRequestContext({ episodeId: 1, dramaId: 1, language: 'id' })
  assert.equal(getContentLanguageFromRC(rc), 'id')
})

test('prompt and skill files exist for Indonesian locale', () => {
  const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') // Windows path cleanup

  // Prompt files
  for (const agentType of ['script_rewriter', 'extractor', 'storyboard_breaker', 'prompt_generator']) {
    const relPath = promptFilePath(agentType, 'id')
    assert.equal(relPath, `prompts/${agentType}.id.md`)
    const fullPath = join(root, 'workspace', relPath)
    assert.ok(existsSync(fullPath), `Prompt file ${fullPath} must exist`)
    const content = readFileSync(fullPath, 'utf8')
    assert.ok(content.length > 50, `Prompt file ${relPath} should not be empty`)
  }

  // Skill files
  const skills = [
    'script-rewriter/SKILL.id.md',
    'extractor/SKILL.id.md',
    'storyboard-breaker/SKILL.id.md',
    'prompt-generator/character-prompt/SKILL.id.md',
    'prompt-generator/scene-prompt/SKILL.id.md',
    'prompt-generator/prop-prompt/SKILL.id.md',
    'prompt-generator/video-prompt/SKILL.id.md',
  ]
  for (const sk of skills) {
    const fullPath = join(root, 'workspace', 'skills', sk)
    assert.ok(existsSync(fullPath), `Skill file ${fullPath} must exist`)
  }
})

test('asset-import normalization and deduplication logic', async () => {
  // Normalization
  assert.equal(normalizeName('Rangga (protagonis)'), 'rangga')
  assert.equal(normalizeName('Cinta (pemeran utama) '), 'cinta')
  assert.equal(normalizeLocation('  Kedai Kopi  '), 'kedaikopi')

  // Create isolated test drama & episode
  const ts = now()
  const drama = db.insert(schema.dramas).values({
    title: 'Test Drama Import',
    aspectRatio: '16:9',
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()

  const ep = db.insert(schema.episodes).values({
    dramaId: drama.id,
    episodeNumber: 1,
    title: 'Test Ep',
    createdAt: ts,
    updatedAt: ts,
  }).returning().get()

  // 1. Initial import of characters, scenes, props
  const firstImport = await importAllAssets(drama.id, ep.id, {
    characters: [
      { name: 'Rangga', role: 'Protagonis', appearance: 'Tinggi tegap', styling: 'Jaket kulit' },
    ],
    scenes: [
      { location: 'Kedai Kopi', time: 'Senja', prompt: 'Kedai kopi hangat', lighting: 'Cahaya jingga' },
    ],
    props: [
      { name: 'Buku Puisi', type: 'Dokumen', description: 'Buku bersampul cokelat tua kusam' },
    ],
  })

  assert.equal(firstImport.characters.created, 1)
  assert.equal(firstImport.scenes.created, 1)
  assert.equal(firstImport.props.created, 1)

  // 2. Second import with duplicate/near-name: should merge/reuse instead of creating new
  const secondImport = await importAllAssets(drama.id, ep.id, {
    characters: [
      { name: 'Rangga (protagonis)', role: 'Tokoh Utama', appearance: 'Tinggi tegap berwibawa' },
      { name: 'Cinta', role: 'Heroin', appearance: 'Gadis manis' },
    ],
    scenes: [
      { location: 'kedai kopi', time: 'Senja', lighting: 'Cahaya temaram' },
    ],
    props: [
      { name: 'Buku Puisi', description: 'Buku bersampul cokelat dengan bercak tinta' },
    ],
  })

  assert.equal(secondImport.characters.created, 1) // Cinta is new
  assert.equal(secondImport.characters.merged, 1)  // Rangga is merged
  assert.equal(secondImport.scenes.reused, 1)     // Kedai Kopi reused
  assert.equal(secondImport.props.merged, 1)      // Buku Puisi merged
})
