import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeExtractedDialogue, parseDialogueRows } from '../src/services/dialogue-text.js'
import { sanitizeSoundEffect } from '../../shared/video-audio.mjs'

test('parseDialogueRows accepts markdown fences and shot keys', () => {
  const rows = parseDialogueRows('```json\n[{"shot":1,"dialogue":""},{"shot":2,"dialogue":"A: \\"Halo.\\""}]\n```')
  assert.deepEqual(rows, [
    { shot: 1, dialogue: '' },
    { shot: 2, dialogue: 'A: "Halo."' },
  ])
})

test('parseDialogueRows recovers unescaped quotes inside dialogue', () => {
  const rows = parseDialogueRows(`[
    { "shot": 1, "dialogue": "" },
    { "shot": 2, "dialogue": "Sun Jiao: "Nama?"\nJiang Chen: "Jiang Chen..."" }
  ]`)
  assert.equal(rows.length, 2)
  assert.equal(rows[1].shot, 2)
  assert.match(rows[1].dialogue, /Sun Jiao: "Nama\?"/)
})

test('normalizeExtractedDialogue keeps canonical cast names and drops narrative', () => {
  const dialogue = normalizeExtractedDialogue(
    'Jiang Chen (dalam hati): (gugup) "Aku harus pergi."\nSun Jiao: "Jangan bergerak."\n(Deskripsi kamera)',
    ['Jiang Chen', 'Sun Jiao'],
  )
  assert.equal(dialogue, 'Jiang Chen: "Aku harus pergi."\nSun Jiao: "Jangan bergerak."')
})

test('sanitizeSoundEffect strips the legacy prefix and description echoes', () => {
  const description = 'Jiang Chen masih terikat di kursi kayu. Ketegangan mereda saat ia menawarkan bayaran layak untuk jasa pemandu.'
  const polluted = [
    'Create environmental ambience and Foley based on this storyboard. Exclude speech and music. Jiang Chen masih terikat di kursi kayu. Ketegangan mereda saat ia menawarkan bayaran layak untuk jasa pemandu.',
    'Jiang Chen menawarkan bayaran layak untuk jasa pemandu saat ketegangan mereda di kursi kayu.',
    '[SFX 0.200-1.000] A chair creaks.',
    '[SFX 0.200-1.000] A chair creaks.',
  ].join('\n')
  assert.equal(sanitizeSoundEffect(polluted, description), '[SFX 0.200-1.000] A chair creaks.')
})
