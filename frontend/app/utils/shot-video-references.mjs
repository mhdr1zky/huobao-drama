import { speakersFirst } from '../../../shared/camera-framing.mjs'

export function characterFaceReference(character) {
  return character.face_image_url || character.faceImageUrl || ''
}

function assetImage(asset) {
  return asset?.image_url || asset?.imageUrl || ''
}

export function planShotVideoReferences({ scene, characters, props }, { limit, openingFrame = '', reserveOpening = false, dialogue = '' }) {
  const sceneRef = { url: assetImage(scene), label: scene?.location, role: 'scene' }
  const cast = characters.map(character => ({
    character,
    face: characterFaceReference(character),
    costume: assetImage(character),
  }))
  const legacy = [
    sceneRef,
    ...cast.map(({ character, costume }) => ({ url: costume, label: character.name, role: 'costume' })),
    ...props.map(prop => ({ url: assetImage(prop), label: prop.name, role: 'prop' })),
  ]
  const portraits = cast.map(({ character, face }) => ({ url: face, label: character.name, role: 'face' }))
  const legacyByUrl = new Map()
  for (const entry of legacy) {
    if (entry.url && !legacyByUrl.has(entry.url)) legacyByUrl.set(entry.url, entry)
  }

  const slots = new Map()
  const capacity = limit - Number(reserveOpening)
  const add = entry => {
    if (entry.url && !slots.has(entry.url) && slots.size < capacity) slots.set(entry.url, entry)
  }
  add({ url: openingFrame, role: 'opening' })
  add(sceneRef)
  const faces = cast.map(({ face }, index) => face ? portraits[index] : legacy[index + 1])
  for (const character of speakersFirst(characters, dialogue)) add(faces[characters.indexOf(character)])
  for (const entry of legacy) add(entry)

  const references = [...slots.values()]
  return {
    references,
    urls: references.map(entry => entry.url),
    legacy: [...legacyByUrl.values()].slice(0, limit),
    omittedFaces: cast.filter(({ face, costume }) => (face || costume) && !slots.has(face || costume))
      .map(({ character }) => character.name),
  }
}

export function remapShotReferenceNumbers(prompt, legacy, urls) {
  return prompt.replace(/@图片(\d+)|<Picture (\d+)>/gi, (mention, localIndex, pictureIndex) => {
    const entry = legacy[Number(localIndex || pictureIndex) - 1]
    if (!entry) return mention
    const index = urls.indexOf(entry.url)
    return index >= 0 ? `@图片${index + 1}` : entry.label
  })
}
