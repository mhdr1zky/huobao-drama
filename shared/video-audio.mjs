export function isSilentSoundEffect(cue) {
  return cue?.trim().toUpperCase() === 'SILENCE'
}

export function isNoMusicCue(cue) {
  return cue?.trim().toUpperCase() === 'NO_MUSIC'
}

const LEGACY_SFX_PREFIX = /create environmental ambience and foley based on this storyboard\.?\s*exclude speech and music\.?\s*/gi

/**
 * sound_effect must contain sound cues, never the visual script. Old storyboard
 * rows (and some imports) echoed the full scene description plus the legacy SFX
 * instruction prefix; feeding that to ElevenLabs produced narration-like audio.
 */
const wordsOf = text => new Set(String(text || '').toLocaleLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [])

/** A sound cue may paraphrase the scene, but it must not be the scene text. */
function echoesDescription(line, descriptionWords) {
  if (descriptionWords.size < 6) return false
  const lineWords = wordsOf(line)
  if (lineWords.size < 6) return false
  let shared = 0
  for (const word of lineWords) if (descriptionWords.has(word)) shared++
  return shared / lineWords.size >= 0.5
}

export function sanitizeSoundEffect(cue, description = '') {
  const descriptionText = String(description || '').trim()
  const descriptionWords = wordsOf(descriptionText)
  const seen = new Set()
  return String(cue || '').replace(LEGACY_SFX_PREFIX, '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .filter(line => {
      if (descriptionText && (line === descriptionText ||
        (line.length > 60 && descriptionText.length > 60 && line.includes(descriptionText)) ||
        echoesDescription(line, descriptionWords))) return false
      const key = line.toLocaleLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .join('\n')
}

export function parseDialogueSpeaker(label) {
  const name = label.trim().replace(/^@/, '').trim()
  const marker = /\s*\(O\.S\.\)$/iu
  const speaker = name.replace(marker, '').trim()
  const offscreen = marker.test(name) || /^(?:narator|narasi|narrator|narration|voice[ -]?over|旁白|画外音|ナレーション|내레이션)$/iu.test(speaker)
  return { speaker, offscreen }
}

/** Used by API generation and every export so economy-mode instructions stay identical. */
export function nativeAudioPrompt(shot, characters, language = 'id') {
  const dialogue = String(shot.dialogue || '').trim()
  const soundEffect = sanitizeSoundEffect(shot.sound_effect || shot.soundEffect || '', shot.description || shot.result || '')
  const silentEffects = isSilentSoundEffect(soundEffect)
  const music = (shot.bgm_prompt || shot.bgmPrompt || '').trim()
  const turns = dialogue.split('\n').filter(line => line.trim()).map(line => parseDialogueSpeaker(line.split(/[:：]/, 1)[0]))
  const speakers = new Set(turns.map(turn => turn.speaker.toLowerCase()))
  const offscreenTurns = turns.flatMap((turn, index) => turn.offscreen ? [index + 1] : [])
  const voices = characters.filter(c => speakers.has(c.name.trim().toLowerCase()))
    .map(c => `${c.name}: ${c.voice_direction || c.voiceDirection || 'Natural, clear voice; keep the same timbre and accent across shots.'}`)
  return [
    '[NATIVE VIDEO AUDIO — ECONOMY MODE]',
    `Generate picture and synchronized sound together. Spoken language: ${language === 'id' ? 'Bahasa Indonesia (Indonesian)' : language}.`,
    language === 'id' ? 'Use natural Indonesian pronunciation and conversational rhythm. Speak the supplied lines verbatim. Never translate names, read stage directions or add filler.' : '',
    'Keep character voices consistent across shots. Match visible mouth movements to the exact spoken dialogue. Do not read speaker labels or bracketed emotion directions aloud.',
    'Only the current on-screen speaker articulates. Keep the listeners’ lips at rest and preserve pauses. Off-screen narration does not move any visible character’s lips.',
    Number(shot.duration) > 0 ? `Target length: ${Number(shot.duration)} seconds. Leave a brief lead-in and a clean ending. Speak each line once, in order, at a natural pace.` : '',
    voices.length ? `VOICE CAST:\n${voices.join('\n')}` : '',
    dialogue ? `EXACT DIALOGUE (no extra lines):\n${dialogue}` : 'NO SPEECH: this shot has no dialogue. Do not invent narration or dialogue.',
    offscreenTurns.length ? `Off-screen dialogue turns: ${offscreenTurns.join(', ')}. Keep every visible mouth at rest for these turns. (O.S.) is a direction and is never spoken.` : '',
    silentEffects ? 'SFX: intentional quiet throughout the shot. Keep the background and Foley silent.'
      : `SFX: ${soundEffect || 'subtle ambience and foley matching visible actions.'}`,
    isNoMusicCue(music) || (!music && silentEffects) ? 'MUSIC: no score.'
      : `MUSIC: ${music || 'subtle score below dialogue; preserve continuity with adjacent shots.'}`,
    'No subtitles. Do not cut off dialogue; if it cannot fit, split the shot before rendering.',
  ].filter(Boolean).join('\n\n')
}

export function supportsNativeAudio(provider, model) {
  const value = (model || '').toLowerCase()
  return (provider === 'volcengine' && value.includes('seedance-2'))
    || (['vastai', 'comfyui'].includes(provider) && /^minimax-h3(?:-multishot|-prism)?$/.test(value))
    || (provider === 'minimax' && value.startsWith('minimax-h3'))
    || (provider === 'aliyun' && ['wan3.0-video', 'wan3.0-video-prime'].includes(value))
}

export function nativeVisualPrompt(prompt, characters) {
  let result = prompt
  for (const c of [...characters].sort((a, b) => b.name.length - a.name.length)) {
    result = result.split(`#${c.name}音色`).join(c.name).split(`#${c.name}`).join(c.name)
  }
  return result
}
