import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitStoryboard, shotDuration } from '../../shared/storyboard-export.mjs'

test('keeps shot order, full duration and original data across separate parts', () => {
  const shots = [12, 12, 10, 20, 6].map((duration, index) => ({ id: index, duration, dialogue: `Dialog ${index}` }))
  const before = structuredClone(shots)
  const parts = splitStoryboard(shots)
  assert.deepEqual(parts.map(p => p.duration), [30, 30])
  assert.deepEqual(parts.map(p => [p.start, p.end]), [[0, 30], [30, 60]])
  assert.deepEqual(parts.flatMap(p => p.shots.map(s => s.id)), [0, 1, 2, 2, 3, 4])
  assert.equal(parts[0].shots[2].duration, 6)
  assert.equal(parts[1].shots[0].duration, 4)
  assert.equal(parts[1].shots[0]._export.offset, 6)
  assert.equal(parts[1].shots[0]._export.fragmentIndex, 2)
  assert.equal(parts[1].shots[0]._export.fragmentCount, 2)
  assert.deepEqual(shots, before)
})

test('splits a shot that crosses a fixed window even when its own duration fits the limit', () => {
  const parts = splitStoryboard([{ duration: 25 }, { duration: 20 }, { duration: 20 }])
  assert.deepEqual(parts.map(p => [p.start, p.end]), [[0, 30], [30, 60], [60, 65]])
  assert.deepEqual(parts.map(p => p.shots.map(s => [s._export.sourceIndex, s.duration, s._export.localStart, s._export.localEnd])), [
    [[0, 25, 0, 25], [1, 5, 25, 30]],
    [[1, 15, 0, 15], [2, 15, 15, 30]],
    [[2, 5, 0, 5]],
  ])
  for (const part of parts) for (const shot of part.shots) {
    assert.ok(shot._export.endOffset <= shot._export.sourceDuration)
    assert.ok(shot._export.fragmentIndex <= shot._export.fragmentCount)
  }
})

test('splits overlong shots with source offsets and preserves their content', () => {
  const parts = splitStoryboard([{ id: 3, storyboard_number: 7, duration: 65, dialogue: 'Dialog asli', video_prompt: 'Aksi asli' }])
  assert.deepEqual(parts.map(p => p.duration), [30, 30, 5])
  const fragments = parts.flatMap(p => p.shots)
  assert.deepEqual(fragments.map(s => [s._export.offset, s._export.endOffset]), [[0, 30], [30, 60], [60, 65]])
  for (const shot of fragments) {
    assert.equal(shot._export.shotNumber, 7)
    assert.equal(shot._export.fragmentCount, 3)
    assert.equal(shot.dialogue, 'Dialog asli')
    assert.equal(shot.video_prompt, 'Aksi asli')
  }
})

test('handles exact limits, fractions, empty input and invalid durations', () => {
  assert.deepEqual(splitStoryboard([]), [])
  assert.deepEqual(splitStoryboard([{ duration: 30 }, { duration: 30 }]).map(p => p.duration), [30, 30])
  assert.deepEqual(splitStoryboard(Array.from({ length: 301 }, () => ({ duration: 0.1 }))).map(p => p.duration), [30, 0.1])
  for (const value of [undefined, null, '', 0, -3, 'oops', Infinity, NaN]) assert.equal(shotDuration(value), 4)
  assert.equal(shotDuration('2.5'), 2.5)
  assert.deepEqual(splitStoryboard([{ duration: 70 }], 100).map(p => p.duration), [30, 30, 10])
  assert.deepEqual(splitStoryboard([{ duration: 31 }], 10).map(p => p.duration), [10, 10, 10, 1])
})
