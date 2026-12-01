import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assetCatalog, boundReferences, storyboardBrief, briefText } from '../../shared/storyboard-brief.mjs'
import { splitStoryboard } from '../../shared/storyboard-export.mjs'

const catalog = assetCatalog({
  charactersList: [{ id: 11, name: 'Rani', appearance: 'Jaket biru', voice_direction: 'Tenang' }],
  scenesList: [{ id: 21, location: 'Stasiun' }], propsList: [{ id: 31, name: 'Koper' }],
})
const shot = { duration: 30, video_prompt: 'Rani naik kereta.', description: 'Rani naik kereta.', dialogue: 'Rani: Aku berangkat.', character_ids: '["11"]', sceneId: '21', propIds: ['31'] }
const create = (part, extra = {}) => storyboardBrief({ part, partCount: 2, catalog, assetFile: 'assets.pdf', audioMode: 'native', ...extra })

test('a single canonical brief contains each shot visual and dialogue once', () => {
  const part = splitStoryboard([shot])[0]
  const brief = create(part)
  const output = briefText(brief)
  assert.equal(output.split('Rani naik kereta.').length - 1, 1)
  assert.equal(output.split('Rani: Aku berangkat.').length - 1, 1)
  assert.equal(brief.reviewRequired, false)
  assert.equal(brief.shots[0].timing, '0-30s')
  assert.deepEqual(brief.references.map(a => a.id), ['CHAR-11', 'SCENE-21', 'PROP-31'])
  assert.match(output, /Create ONE 30-second video/)
  assert.doesNotMatch(output, /NATIVE VIDEO AUDIO|4k ultra-realistic|Generate exactly/)
})

test('split dialogue is explicitly unassigned, with no conflicting instruction to speak it all', () => {
  const parts = splitStoryboard([{ ...shot, duration: 65 }])
  const brief = create(parts[1], { previousFile: 'part-1.pdf', nextFile: 'part-3.pdf' })
  const output = briefText(brief)
  assert.equal(brief.reviewRequired, true)
  assert.match(output, /TIMING REVIEW REQUIRED/)
  assert.match(output, /Unassigned source dialogue: Rani: Aku berangkat\./)
  assert.match(output, /30-60s of the original 65s shot/)
  assert.match(output, /Continue from the actual final video frame of part-1.pdf/)
  assert.match(output, /starting reference for part-3.pdf/)
  assert.doesNotMatch(output, /EXACT DIALOGUE|Next episode reference/)
})

test('silent mode, optional fields, and final continuity respect export settings', () => {
  const part = splitStoryboard([{ ...shot, image_prompt: 'Keyframe unik', sound_effect: 'Pintu kereta', bgm_prompt: 'Piano' }])[0]
  const brief = create(part, { audioMode: 'separate', includeDialogue: false })
  assert.match(briefText(brief), /Generate silent picture/)
  assert.doesNotMatch(briefText(brief), /Aku berangkat|Keyframe unik|Pintu kereta|Piano/)
  assert.match(briefText(brief), /Next episode reference/)
  const expanded = create(part, { includeImagePrompts: true, includeAudioSpecs: true, includeEpisodeAnchor: false })
  for (const value of ['Keyframe unik', 'Pintu kereta', 'Piano']) assert.ok(briefText(expanded).includes(value))
  assert.doesNotMatch(briefText(expanded), /Next episode reference/)
})

test('asset matching supports embedded names, numeric/string IDs, and invalid ID lists', () => {
  assert.deepEqual(boundReferences({ characters: ['@Rani'], prop_ids: 'invalid', scene_id: 21 }, catalog).map(a => a.id), ['CHAR-11', 'SCENE-21'])
  assert.deepEqual(boundReferences({ characters: [{ id: '11' }] }, catalog).map(a => a.id), ['CHAR-11'])
  assert.deepEqual(boundReferences({}, catalog), [])
  assert.equal(storyboardBrief({ part: null }), null)
})
