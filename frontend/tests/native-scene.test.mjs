import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeTimeline, sceneKey, checkTake, prismMediaError } from '../../shared/native-scene.mjs'

test('timeline accounts for pauses, quiet shots and no spoken labels', () => {
  const rows = nativeTimeline([{duration:3}, {duration:1,dialogue:'Rani: [lirih] Aku ingin pulang sekarang'}, {duration:0}])
  assert.deepEqual(rows.map(x=>[x.start,x.end,x.suggested,x.crowded]), [[0,3,0,false],[3,4,3,true],[4,14,0,false]])
})
test('PRISM snapshots isolate changes and legacy takes remain readable', () => {
  const shot = {dialogue:'Rani: Halo',duration:4}
  const p = {sceneMode:'native',prismScene:sceneKey(shot)}
  assert.equal(checkTake(p,'native',{...shot,audioUrl:'old.wav'}),'')
  for (const edit of [{dialogue:'Lain'}, {duration:5}, {soundEffect:'rain'}]) assert.ok(checkTake(p,'native',{...shot,...edit}))
  assert.ok(checkTake(p,'separate',shot))
  assert.ok(checkTake({sceneMode:'separate'},'native',shot))
  assert.equal(checkTake({},'separate',shot),'')
})
test('validate embedded track and H3 frame-aligned duration', () => {
  assert.ok(prismMediaError({hasAudio:false,duration:8},192))
  assert.ok(prismMediaError({hasAudio:true,videoDuration:4,duration:8},192))
  assert.equal(prismMediaError({hasAudio:true,videoDuration:8.04},192),'')
})
