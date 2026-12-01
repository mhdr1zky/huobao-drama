import { formatSeconds } from './storyboard-export.mjs'
import { nativeVisualPrompt } from './video-audio.mjs'

const text = value => value == null ? '' : String(value).trim()
const field = (label, value) => ({ label, value: text(value) })
const fields = entries => entries.filter(entry => entry.value)
const list = value => {
  if (Array.isArray(value)) return value
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
}

export function assetCatalog({ charactersList = [], scenesList = [], propsList = [] }) {
  return [
    ...charactersList.map((item, i) => ({ item, id: `CHAR-${item.id ?? i + 1}`, kind: 'Character', name: text(item.name), fields: fields([
      field('Role', item.role), field('Appearance', item.appearance), field('Wardrobe', item.styling),
      field('Description', item.personality || item.description), field('Visual reference', item.finalPrompt || item.final_prompt),
      field('Voice direction', item.voice_direction || item.voiceDirection), field('Voice ID', item.voice_id || item.voiceId),
    ]) })),
    ...scenesList.map((item, i) => ({ item, id: `SCENE-${item.id ?? i + 1}`, kind: 'Location', name: text(item.location), fields: fields([
      field('Time of day', item.time), field('Environment', item.prompt || item.description), field('Lighting', item.lighting),
      field('Visual reference', item.finalPrompt || item.final_prompt),
    ]) })),
    ...propsList.map((item, i) => ({ item, id: `PROP-${item.id ?? i + 1}`, kind: 'Prop', name: text(item.name), fields: fields([
      field('Type', item.type), field('Description', item.description || item.prompt), field('Visual reference', item.finalPrompt || item.final_prompt),
    ]) })),
  ].map(asset => ({ ...asset, image: asset.item.image_url || asset.item.imageUrl || '' }))
}

export function boundReferences(shot, catalog) {
  const characterIds = list(shot.character_ids ?? shot.characterIds).map(String)
  const propIds = list(shot.prop_ids ?? shot.propIds).map(String)
  const embedded = list(shot.characters)
  return catalog.filter(asset => {
    if (asset.kind === 'Character') return characterIds.includes(String(asset.item.id)) || embedded.some(c =>
      typeof c === 'string' ? c.replace(/^@/, '') === asset.name : (c?.id != null && String(c.id) === String(asset.item.id)) || c?.name === asset.name)
    if (asset.kind === 'Location') return (asset.item.id != null && String(asset.item.id) === String(shot.scene_id ?? shot.sceneId)) || (asset.name && asset.name === shot.location)
    return propIds.includes(String(asset.item.id))
  })
}

export function storyboardBrief({ part, partCount, catalog = [], dramaTitle = '', episodeNumber = 1, episodeTitle = '', aspectRatio = '16:9', style = '', audioMode = 'separate', language = 'id', assetFile = '', previousFile = '', nextFile = '', includeVideoPrompts = true, includeDialogue = true, includeImagePrompts = false, includeAudioSpecs = false, includeEpisodeAnchor = true }) {
  if (!part) return null
  const characters = catalog.filter(a => a.kind === 'Character').map(a => a.item)
  const shots = part.shots.map(shot => {
    const info = shot._export
    const split = info.fragmentCount > 1
    const dialogue = text(shot.dialogue || (audioMode !== 'native' ? shot.result : ''))
    const visual = (includeVideoPrompts || audioMode === 'native') ? shot.videoPrompt || shot.video_prompt || shot.description : shot.description
    const refs = boundReferences(shot, catalog)
    return {
      number: info.shotNumber,
      title: text(shot.title),
      timing: `${formatSeconds(info.localStart)}-${formatSeconds(info.localEnd)}s`,
      duration: `${formatSeconds(shot.duration)}s`,
      refs,
      reviewRequired: split && !!dialogue && (includeDialogue || audioMode === 'native'),
      fields: fields([
        split ? field('Source interval', `Shot ${info.shotNumber}, fragment ${info.fragmentIndex}/${info.fragmentCount}; ${formatSeconds(info.offset)}-${formatSeconds(info.endOffset)}s of the original ${formatSeconds(info.sourceDuration)}s shot. Use only this interval.`) : field('', ''),
        field('Assets', refs.map(a => `${a.id} (${a.name})`).join('; ') || 'No bound assets. Resolve character, location and prop references before generation.'),
        field(split ? 'Source visual context' : 'Visual', nativeVisualPrompt(text(visual) || 'No visual instruction supplied.', characters)),
        field('Camera', [shot.shotType || shot.shot_type, shot.angle, shot.movement].filter(Boolean).join(' | ')),
        field('Location / time', [shot.location, shot.time].filter(Boolean).join(' / ')), field('Atmosphere', shot.atmosphere),
        (includeDialogue || audioMode === 'native') && dialogue ? field(split ? 'Unassigned source dialogue' : 'Dialogue', dialogue) : field('', ''),
        audioMode === 'native' && !dialogue ? field('Speech', 'None. Do not invent dialogue or narration.') : field('', ''),
        (audioMode === 'native' || includeAudioSpecs) ? field('SFX', shot.sound_effect || shot.soundEffect) : field('', ''),
        (audioMode === 'native' || includeAudioSpecs) ? field('Music', shot.bgm_prompt || shot.bgmPrompt) : field('', ''),
        includeImagePrompts ? field('Opening keyframe prompt', shot.imagePrompt || shot.image_prompt) : field('', ''),
      ]),
    }
  })
  const references = [...new Map(shots.flatMap(s => s.refs).map(a => [a.id, a])).values()]
  const reviewRequired = shots.some(s => s.reviewRequired)
  const rules = [
    `Create ONE ${formatSeconds(part.duration)}-second video. All shots below belong to this single generation request.`,
    'Use local times from 0s. Cut at each shot boundary. The episode range identifies the source.',
    'Match asset IDs to the sheet and uploaded images; preserve identity, wardrobe, props, lighting and screen direction. Add no unlisted events.',
    audioMode === 'native'
      ? `Audio: synchronize picture, speech and lips. Spoken language: ${language}. Use reference voices and assigned Dialogue only. Do not speak labels or directions. No subtitles.`
      : 'Generate silent picture. Dialogue is editing context for separately produced audio; do not synthesize speech or narration.',
    part.shots.some(s => s._export.fragmentCount > 1) ? 'Split shot: perform only its marked source interval; continue the action instead of restarting.' : '',
    reviewRequired ? 'TIMING REVIEW REQUIRED: allocate Unassigned source dialogue before generation; never repeat the whole dialogue per fragment.' : '',
  ].filter(Boolean)
  const last = part.shots.at(-1)
  const continuity = fields([
    field('Start', previousFile ? `Continue from the actual final video frame of ${previousFile}. Match positions, movement, lighting and voice. Do not repeat completed action or dialogue.` : 'Start the episode using the supplied asset references.'),
    field('End', nextFile ? `Stop at ${formatSeconds(part.duration)}s. Save the final video frame as the starting reference for ${nextFile}.` : `Stop at ${formatSeconds(part.duration)}s. This is the final part of this episode.`),
    !nextFile && includeEpisodeAnchor ? field('Next episode reference', `Use the actual final rendered frame of shot ${last._export.shotNumber}. Preserve its visible state; do not invent a new opening scene.`) : field('', ''),
  ])
  return {
    title: text(dramaTitle) || 'Drama', subtitle: `Episode ${episodeNumber}${episodeTitle ? ` - ${episodeTitle}` : ''} | Part ${part.number}/${partCount}`,
    metadata: fields([field('Output', `1 video / ${formatSeconds(part.duration)}s`), field('Episode range', `${formatSeconds(part.start)}-${formatSeconds(part.end)}s`), field('Aspect ratio', aspectRatio), field('Visual style', style), field('Asset file', assetFile)]),
    rules, references, shots, continuity, reviewRequired,
  }
}

export function briefText(brief) {
  if (!brief) return ''
  return [
    'VIDEO GENERATION BRIEF', brief.title, brief.subtitle,
    ...brief.metadata.map(f => `${f.label}: ${f.value}`),
    '\n01. OUTPUT INSTRUCTIONS', ...brief.rules.map((r, i) => `${i + 1}. ${r}`),
    '\n02. ASSET REFERENCES', ...brief.references.map(a => `${a.id}: ${a.name}`),
    '\n03. SHOT TIMELINE (LOCAL VIDEO TIME)',
    ...brief.shots.flatMap(s => [`\n[${s.timing}] SHOT ${s.number}${s.title ? ` - ${s.title}` : ''} (${s.duration})`, ...s.fields.map(f => `${f.label}: ${f.value}`)]),
    '\n04. CONTINUITY', ...brief.continuity.map(f => `${f.label}: ${f.value}`),
  ].join('\n')
}
