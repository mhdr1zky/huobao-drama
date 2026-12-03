import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planShotVideoReferences, remapShotReferenceNumbers } from '../app/utils/shot-video-references.mjs'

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
