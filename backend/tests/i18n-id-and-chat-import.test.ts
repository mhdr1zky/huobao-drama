import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildLanguageDirective } from '../src/agents/language.js'
import { CONTENT_LANGUAGES } from '../src/services/app-settings.js'
import { promptFilePath } from '../src/agents/prompts.js'
import { buildAgentRequestContext, getContentLanguageFromRC } from '../src/agents/context.js'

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
