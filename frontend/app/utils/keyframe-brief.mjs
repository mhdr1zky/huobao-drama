import { characterFaceReference } from './shot-video-references.mjs'
import { selectShotReferences } from '../../../shared/shot-reference-selection.mjs'
import { keyframeCamera, speakersFirst } from '../../../shared/camera-framing.mjs'

const text = value => (value == null ? '' : String(value).trim())

export function parseVisualContinuity(shot) {
  const raw = shot?.visual_continuity ?? shot?.visualContinuity
  if (raw && typeof raw === 'object') {
    return {
      start: text(raw.start),
      change: text(raw.change),
      end: text(raw.end),
      customOpening: Boolean(raw.customOpening),
    }
  }
  try {
    const parsed = JSON.parse(raw || '{}')
    return {
      start: text(parsed?.start),
      change: text(parsed?.change),
      end: text(parsed?.end),
      customOpening: Boolean(parsed?.customOpening),
    }
  } catch {
    return { start: '', change: '', end: '', customOpening: false }
  }
}

export function shotNumberOf(shot, fallbackIndex = 0) {
  return Number(shot?.storyboard_number ?? shot?.storyboardNumber) || fallbackIndex + 1
}

export function shotFileSlug(shotNumber) {
  return `shot_${String(shotNumber).padStart(2, '0')}.png`
}

function getIds(raw) {
  if (Array.isArray(raw)) return raw.map(Number).filter(n => Number.isInteger(n) && n > 0)
  try {
    const parsed = JSON.parse(raw || '[]')
    return Array.isArray(parsed) ? parsed.map(Number).filter(n => Number.isInteger(n) && n > 0) : []
  } catch {
    return []
  }
}

export function resolveShotAssets(shot, { characters = [], scenes = [], props = [] }) {
  return selectShotReferences({
    videoPrompt: shot?.video_prompt || shot?.videoPrompt || '',
    sceneId: shot?.scene_id || shot?.sceneId,
    location: shot?.location,
    time: shot?.time,
    characterIds: getIds(shot?.character_ids ?? shot?.characterIds),
    propIds: getIds(shot?.prop_ids ?? shot?.propIds),
  }, { characters, scenes, props })
}

function defaultResolveUrl(raw) {
  if (!raw) return ''
  if (/^(https?:\/\/|data:image\/|blob:|\/)/i.test(raw)) return raw
  return `/${raw}`
}

export function buildShotKeyframeReferences({
  shot,
  previousShot = null,
  selection,
  positionStillPath = '',
  positionStillOptions = [],
  keyframeFromCharacter = false,
  resolveUrl = defaultResolveUrl,
}) {
  if (!shot) return []
  const { scene, characters = [], props = [] } = selection || {}
  const visual = parseVisualContinuity(shot)
  const refs = new Map()
  const add = (path, label, kind = 'asset', assetId = '') => {
    const url = resolveUrl(path)
    if (url && !refs.has(url)) refs.set(url, { url, rawPath: path, label, kind, assetId })
  }

  if (positionStillPath && positionStillOptions.some(item => item.path === positionStillPath)) {
    add(positionStillPath, 'Still patokan posisi: jaga jarak, sisi layar, arah hadap, dan letak properti.', 'position')
  }
  if (scene) {
    add(scene.image_url || scene.imageUrl, `Lokasi: ${scene.location}`, 'scene', `SCENE-${scene.id}`)
  }
  for (const character of speakersFirst(characters, shot.dialogue)) {
    const face = characterFaceReference(character)
    add(face, `Identitas wajah: ${character.name}`, 'face', `CHAR-${character.id}`)
    add(
      character.image_url || character.imageUrl,
      `${face ? 'Kostum dan proporsi' : 'Wajah dan kostum'}: ${character.name}`,
      'character',
      `CHAR-${character.id}`,
    )
  }
  for (const prop of props) {
    add(prop.image_url || prop.imageUrl, `Properti: ${prop.name}`, 'prop', `PROP-${prop.id}`)
  }
  if (!keyframeFromCharacter && !visual.customOpening && previousShot) {
    add(
      previousShot.last_frame_image || previousShot.lastFrameImage,
      'Akhir shot sebelumnya: acuan posisi, arah pandang dan properti',
      'previous',
    )
  }
  const blockingRaw = shot.blender_blocking_url || shot.blenderBlockingUrl
  const blocking = resolveUrl(blockingRaw)
  if (blocking) {
    let markers = []
    try {
      const params = JSON.parse(shot.blender_params || shot.blenderParams || 'null')
      if (Array.isArray(params?.actorMarkers)) {
        markers = params.actorMarkers.flatMap(marker => {
          const actor = characters.find(character => character.id === marker.character_id)
          return actor ? [`${actor.name} = ${marker.color}`] : []
        })
      }
    } catch { /* Denah lama mungkin belum menyimpan warna penanda. */ }
    refs.set(blocking, {
      url: blocking,
      rawPath: blockingRaw,
      kind: 'blocking',
      assetId: '',
      label: [
        'Denah Blender untuk shot ini: utamakan posisi, jarak, arah hadap, dan komposisi kameranya.',
        markers.length ? `Warna penanda posisi: ${markers.join(', ')}.` : '',
        'Ikuti gambar lokasi dan karakter untuk identitas dan warna kostum.',
      ].filter(Boolean).join(' '),
    })
  }
  return [...refs.values()]
}

export function buildShotKeyframePrompt({
  shot,
  previousShot = null,
  scene = null,
  references = [],
  aspectRatio = '9:16',
  keyframeFromCharacter = false,
  descriptionOverride = null,
}) {
  if (!shot) return ''
  const refs = references.map((item, i) => `Gambar ${i + 1} = ${item.label}`)
  const location = [scene?.location || shot.location, scene?.time || shot.time].filter(Boolean).join(' · ')
  const description = descriptionOverride ?? shot.description
  const imagePrompt = shot.image_prompt || shot.imagePrompt
  const videoPrompt = shot.video_prompt || shot.videoPrompt
  const timeline = shot.keyframe_review?.timeline
  const firstTurn = timeline?.turns?.[0]
  const delay = firstTurn ? (firstTurn.startMs - timeline.startMs) / 1000 : 0
  const face = text(shot.facial_continuity ?? shot.facialContinuity)
  const visual = parseVisualContinuity(shot)
  const useOwnOpening = keyframeFromCharacter || visual.customOpening
  const source = useOwnOpening ? (description || imagePrompt || videoPrompt) : (imagePrompt || description || videoPrompt)

  return [
    `Buat satu gambar sinematik rasio ${aspectRatio} sebagai frame pembuka adegan berikut.`,
    ...refs,
    location,
    keyframeCamera(shot, source),
    delay > 0 && `Ucapan pertama mulai ${delay.toFixed(2)} detik setelah awal shot. Pada gambar pembuka, tampilkan pose dan ekspresi sebelum tokoh berbicara.`,
    !useOwnOpening && previousShot && [
      'Kontinuitas: gambar pembuka ini terjadi tepat setelah shot sebelumnya.',
      previousShot.description && `Konteks shot sebelumnya: ${previousShot.description}`,
      'Pertahankan keadaan akhir tokoh dan properti. Jika denah Blender tersedia, gunakan denah tersebut sebagai acuan posisi dan kamera untuk shot ini. Gambar hanya momen pembuka; tunda perubahan yang terjadi sesudahnya.',
    ].filter(Boolean).join(' '),
    source,
    face && `Kondisi wajah untuk shot ini: ${face}. Sesuaikan pantulan cahaya, warna kulit dan riasan dengan kondisi ini.`,
    visual.start && `Kondisi visual pada frame pertama: ${visual.start}. Tampilkan kondisi ini sebelum aksi atau perubahan yang terjadi selama shot.`,
    'Gunakan komposisi pada awal aksi. Pertahankan identitas, pakaian, tata ruang dan properti sesuai acuan. Tunjukkan pose, arah pandang, posisi tokoh dan ruang untuk gerakan kamera berikutnya. Keluarkan satu gambar utuh.',
  ].filter(Boolean).join('\n\n')
}

export function keyframeBriefText({
  dramaTitle = '',
  episodeNumber = 1,
  episodeTitle = '',
  aspectRatio = '9:16',
  styleName = '',
  assets = [],
  shotSpecs = [],
}) {
  const lines = [
    'KEYFRAME GENERATION BRIEF (EXTERNAL AI CHAT)',
    `Drama: ${dramaTitle || 'Drama'}`,
    `Episode: ${episodeNumber}${episodeTitle ? ` - ${episodeTitle}` : ''}`,
    `Aspect Ratio: ${aspectRatio}`,
    styleName ? `Visual Style: ${styleName}` : '',
    '',
    'RULES:',
    `- Generate ONE cinematic opening keyframe image per shot in ${aspectRatio} aspect ratio.`,
    '- Match every "Gambar N" reference in the shot prompt to the reference images in the uploaded PDF.',
    '- Keep character faces, costumes, room layout, props, lighting, and screen direction strictly consistent.',
    '- Suggested output filenames: shot_01.png, shot_02.png, etc.',
  ].filter(v => v !== undefined)

  if (assets.length) {
    lines.push('', 'ASSET CATALOG:')
    for (const asset of assets) {
      lines.push(`- ${asset.id} (${asset.kind}): ${asset.name}${asset.summary ? ` — ${asset.summary}` : ''}`)
    }
  }

  for (const item of shotSpecs) {
    lines.push(
      '',
      `=== SHOT #${item.number}${item.title ? ` - ${item.title}` : ''} (${item.fileName}) ===`,
      item.location ? `Location: ${item.location}` : '',
      item.camera ? `Camera: ${item.camera}` : '',
      'Prompt:',
      item.prompt,
    )
  }

  return lines.filter(Boolean).join('\n')
}
