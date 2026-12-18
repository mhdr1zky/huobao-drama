import { parseDialogueSpeaker } from './video-audio.mjs'

/**
 * The app historically accepted many spellings for the same framing. Validate
 * against a canonical list so "Close up", "CLOSE-UP", "CU", and "Close-up"
 * cannot slip through as different values.
 */
const FRAMING_PATTERNS = [
  { framing: 'ECU', pattern: /(extreme\s*close[\s-]?up|extreme\s*closeup|\bxcu\b|\becu\b|大特写|超大特写|익스트림\s*클로즈업|エクストリーム\s*クローズアップ)/gi },
  { framing: 'MCU', pattern: /(medium\s*close[\s-]?up|medium\s*closeup|\bmcu\b|中近景|미디엄\s*클로즈업|ミディアム\s*クローズアップ)/gi },
  { framing: 'TWO', pattern: /(two[\s-]?shot|2[\s-]?shot|双人镜头|투\s*샷|ツー\s*ショット)/gi },
  { framing: 'OTS', pattern: /(over[\s-]*the[\s-]*shoulder|\bots\b|过肩镜头|어깨\s*너머|オーバー[\s-]*ザ[\s-]*ショルダー)/gi },
  { framing: 'CU', pattern: /(close[\s-]?up|closeup|\bcu\b|特写|클로즈업|クローズアップ)/gi },
  { framing: 'MS', pattern: /(medium\s*shot|\bms\b|mid[\s-]*shot|中景|미디엄\s*샷|ミディアム\s*ショット)/gi },
  { framing: 'WS', pattern: /(wide\s*shot|long\s*shot|full\s*shot|establishing\s*shot|\bws\b|\bls\b|全景|远景|와이드\s*샷|롱\s*샷|ワイド\s*ショット|ロング\s*ショット)/gi },
]

export function normalizeShotFraming(shotType) {
  const raw = (shotType || '').trim()
  const found = []
  let remaining = raw
  for (const { framing, pattern } of FRAMING_PATTERNS) {
    pattern.lastIndex = 0
    if (!pattern.test(remaining)) continue
    found.push(framing)
    remaining = remaining.replace(pattern, ' ')
  }
  const unique = [...new Set(found)]
  return {
    raw,
    explicit: Boolean(raw),
    canonical: unique.length === 1 ? unique[0] : null,
    found: unique,
    ambiguous: unique.length > 1,
  }
}

// Select one subject per cut. Never turn a narrator or an off-screen voice into a visible actor.
function visibleSpeakers(dialogue) {
  const lines = (dialogue || '').split(/\r?\n/).filter(line => line.trim())
  const speakers = new Map()
  for (const line of lines) {
    const match = line.match(/^([^:：]+)[:：]\s*\S/)
    if (!match) return null
    const { speaker, offscreen } = parseDialogueSpeaker(match[1])
    if (!offscreen && speaker) speakers.set(speaker.normalize('NFKC').toLowerCase(), speaker)
  }
  return speakers
}

// Prioritize speaking faces when a local workflow only accepts a few references.
export function speakersFirst(characters, dialogue) {
  const speakers = visibleSpeakers(dialogue)
  if (!speakers?.size) return characters
  const speaking = character => speakers.has((character.name || '').normalize('NFKC').trim().toLowerCase())
  return [...characters].sort((a, b) => Number(speaking(b)) - Number(speaking(a)))
}

// A labelled line is an unambiguous override, even for camera terms we don't recognize.
function labelledCamera(prompt) {
  return prompt?.match(/(?:^|\n|\[)[ \t]*(?:kamera|camera|镜头)[ \t]*[:：][ \t]*([^\]\r\n]+)/iu)?.[1].trim() || ''
}

export function customCamera(prompt) {
  if (!prompt) return ''
  const labelled = labelledCamera(prompt)
  if (labelled) return labelled
  // Match camera instructions, avoiding dialogue, asset labels and reference-sheet descriptions.
  const cue = /^(?:(?:gunakan|pakai|ambil|use|shoot|frame)(?:\s+(?:a|an|dengan))?\s+)?(?:kamera\s+(?:dari|bergerak|menjauh|mendekat|mengikuti|statis|rendah|tinggi)|camera\s+(?:tracks|moves|pans|tilts|zooms|pulls|pushes)|(?:extreme\s+)?(?:wide|long|full|medium|two|establishing|tracking)[ -]shot|(?:medium\s+|extreme\s+)?close[ -]?up|over[ -]the[ -]shoulder|handheld|dolly|zoom|(?:low|high|dutch)[ -]angle|bird['’]?s[ -]eye|sudut\s+(?:rendah|tinggi)|bidikan\s+(?:lebar|dekat))\b/iu
  return prompt.split(/\r?\n|(?<=[.!?])\s+/u).map(line => line.trim()).find(line => cue.test(line)) || ''
}

export function keyframeCamera(shot, source) {
  const direction = cameraDirection(shot, 'image', source)
  const custom = customCamera(source) || customCamera(shot.video_prompt || shot.videoPrompt)
  const metadata = custom ? [shot.atmosphere] : [shot.shot_type || shot.shotType, shot.angle, shot.atmosphere]
  return [direction, metadata.filter(Boolean).join(' · ')].filter(Boolean).join('\n\n')
}

export function cameraDirection(shot, medium = 'video', prompt = '') {
  const video = shot.video_prompt || shot.videoPrompt
  const image = shot.image_prompt || shot.imagePrompt
  if (medium === 'video') {
    if (customCamera(prompt) || customCamera(video)) return ''
  } else {
    if (labelledCamera(prompt)) return ''
    const explicit = labelledCamera(video)
    if (explicit) return `Kamera: ${explicit}`
    if (customCamera(prompt || image)) return ''
    const instruction = customCamera(video)
    if (instruction) return `Kamera: ${instruction}`
  }
  const speakers = visibleSpeakers(shot.dialogue)
  if (!speakers) return ''
  const { canonical } = normalizeShotFraming(shot.shotType || shot.shot_type)
  const motion = medium === 'video' ? ' Keep the camera steady through speech, with smooth movement and minimal motion blur.' : ''
  if (!speakers.size) {
    if (shot.dialogue?.trim() || !['MCU', 'CU', 'ECU'].includes(canonical)) return ''
    return 'Keep the featured detail in sharp focus. For a facial reaction, resolve the eyes and preserve natural expression.'
  }
  if (speakers.size > 1) {
    return 'Keep the existing composition. Hold focus on the active speaker as each voice takes its turn, keeping eyes and lips clear.' + motion
  }
  const [speaker] = speakers.values()
  const size = canonical === 'ECU' ? 'Extreme close-up, keep lip articulation in frame'
    : canonical === 'CU' ? 'Close-up, frame the face from forehead to chin'
    : 'Medium close-up, chest up, face about 35–45% of frame height'
  const angle = shot.angle?.trim() ? '' : ' at eye level'
  const framing = shot.blenderBlockingUrl || shot.blender_blocking_url ? 'Match the layout camera' : size + angle
  return `${framing}. Focus on ${speaker}. Keep eyes and lips sharp and unobstructed, preserve facial identity and fine texture, and soften the background.${motion}`
}
