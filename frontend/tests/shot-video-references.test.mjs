import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planShotVideoReferences, remapShotReferenceNumbers } from '../app/utils/shot-video-references.mjs'
import { buildShotKeyframePrompt, buildShotKeyframeReferences } from '../app/utils/keyframe-brief.mjs'
import { cameraDirection } from '../../shared/camera-framing.mjs'

const shot = {
  scene: { location: 'Apartemen', image_url: 'room.jpg' },
  characters: [
    { name: 'Jiang Chen', image_url: 'jiang.jpg' },
    { name: 'Sun Jiao', image_url: 'costume.jpg', face_image_url: 'face.jpg' },
  ],
  props: [{ name: 'Kaleng', image_url: 'can.jpg' }],
}

test('the portrait has a separate numbered slot from costume and the manual opening frame', () => {
  const plan = planShotVideoReferences(shot, { limit: 9, openingFrame: 'opening.jpg', reserveOpening: true })
  assert.deepEqual(plan.urls, ['opening.jpg', 'room.jpg', 'jiang.jpg', 'face.jpg', 'costume.jpg', 'can.jpg'])
  assert.deepEqual(plan.references[3], { url: 'face.jpg', label: 'Sun Jiao', role: 'face' })
  assert.equal(remapShotReferenceNumbers('@图片3 and <Picture 4>', plan.legacy, plan.urls), '@图片5 and @图片6')
})

test('speaker portrait comes first in limited reference slots and matches the opening composition', () => {
  const dialogue = 'Sun Jiao: Halo.\nSun Jiao: Apa kabar?'
  const plan = planShotVideoReferences(shot, { limit: 2, dialogue })
  assert.deepEqual(plan.urls, ['room.jpg', 'face.jpg'])
  assert.deepEqual(plan.omittedFaces, ['Jiang Chen'])
  const refs = buildShotKeyframeReferences({ shot: { dialogue }, selection: shot, resolveUrl: path => path })
  assert.equal(refs[1].url, 'face.jpg')
  const opening = buildShotKeyframePrompt({ shot: { dialogue, shot_type: 'MCU' }, references: refs })
  assert.match(opening, /35–45%.*Focus on Sun Jiao/)
  assert.doesNotMatch(opening, /motion blur/)
  assert.match(cameraDirection({ dialogue, shotType: 'CU', angle: 'low angle' }), /^Close-up.*Focus on Sun Jiao.*minimal motion blur/)
  assert.doesNotMatch(cameraDirection({ dialogue, angle: 'low angle' }), /eye level/)
  assert.doesNotMatch(cameraDirection({ dialogue, blenderBlockingUrl: 'layout.png' }), /chest up/)
})

test('camera leaves narration, offscreen voices and establishing shots alone', () => {
  for (const dialogue of ['Narator: Suatu hari.', 'Rani (O.S.): Halo.', '', 'unlabelled']) {
    assert.equal(cameraDirection({ dialogue, shotType: 'Wide Shot' }), '')
  }
  assert.match(cameraDirection({ dialogue: 'A: Hai.\nB: Halo.' }), /active speaker/)
  assert.match(cameraDirection({ dialogue: 'A (O.S.): Hai.\nB: Halo.' }), /Focus on B\./)
  assert.match(cameraDirection({ shot_type: 'Close-up' }), /facial reaction/)
})

test('custom camera lines replace automatic framing for the current shot only', () => {
  const shot = { dialogue: 'Rani: Halo.', shot_type: 'Medium Close-up', angle: 'Eye level', description: 'Rani duduk.' }
  const custom = { ...shot, video_prompt: 'Kamera: Wide Shot dari sudut rendah\nRani duduk.' }
  assert.equal(cameraDirection(custom), '')
  const opening = buildShotKeyframePrompt({ shot: custom })
  assert.match(opening, /Wide Shot dari sudut rendah/)
  assert.doesNotMatch(opening, /35–45%|Medium Close-up|Eye level/)
  assert.equal(cameraDirection(shot, 'video', 'Gunakan Wide Shot untuk Rani.'), '')
  assert.equal(cameraDirection(shot, 'image', '[Camera: silhouette in the mist]'), '')
  assert.match(cameraDirection(shot, 'video', 'Rani: "Wide shot!"'), /35–45%/)
  assert.match(cameraDirection(shot), /Focus on Rani/)
})

test('the H3 slot limit prioritizes faces and keeps room for an automatic opening frame', () => {
  const plan = planShotVideoReferences(shot, { limit: 5, reserveOpening: true })
  assert.deepEqual(plan.urls, ['room.jpg', 'jiang.jpg', 'face.jpg', 'costume.jpg'])
  assert.deepEqual(plan.omittedFaces, [])
  assert.equal(remapShotReferenceNumbers('@图片4', plan.legacy, plan.urls), 'Kaleng')
})

test('existing shots retain their reference order when dedicated portraits are unavailable', () => {
  const plan = planShotVideoReferences({
    ...shot,
    characters: shot.characters.map(({ face_image_url, ...character }) => character),
  }, { limit: 9, reserveOpening: true })
  assert.deepEqual(plan.urls, ['room.jpg', 'jiang.jpg', 'costume.jpg', 'can.jpg'])
  assert.equal(remapShotReferenceNumbers('@图片3', plan.legacy, plan.urls), '@图片3')
})
