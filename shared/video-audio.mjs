/** Used by API generation and every export so economy-mode instructions stay identical. */
export function nativeAudioPrompt(shot, characters, language = 'id') {
  const dialogue = String(shot.dialogue || '').trim()
  const speakers = new Set(dialogue.split('\n').map(line => line.split(/[:：]/)[0].replace(/^@/, '').trim().toLowerCase()))
  const voices = characters.filter(c => speakers.has(c.name.trim().toLowerCase()))
    .map(c => `${c.name}: ${c.voice_direction || c.voiceDirection || 'Natural, clear voice; keep the same timbre and accent across shots.'}`)
  return [
    '[NATIVE VIDEO AUDIO — ECONOMY MODE]',
    `Generate picture and synchronized sound together. Spoken language: ${language}.`,
    'Keep character voices consistent across shots. Match visible mouth movements to the exact spoken dialogue. Do not read speaker labels or bracketed emotion directions aloud.',
    'Only the current on-screen speaker articulates. Keep the listeners’ lips at rest and preserve pauses. Off-screen narration does not move any visible character’s lips.',
    voices.length ? `VOICE CAST:\n${voices.join('\n')}` : '',
    dialogue ? `EXACT DIALOGUE (no extra lines):\n${dialogue}` : 'NO SPEECH: this shot has no dialogue. Do not invent narration or dialogue.',
    shot.sound_effect || shot.soundEffect ? `SFX: ${shot.sound_effect || shot.soundEffect}` : 'SFX: subtle ambience and foley matching visible actions.',
    shot.bgm_prompt || shot.bgmPrompt ? `MUSIC: ${shot.bgm_prompt || shot.bgmPrompt}` : 'MUSIC: subtle score below dialogue; preserve continuity with adjacent shots.',
    'No subtitles. Do not cut off dialogue; if it cannot fit, split the shot before rendering.',
  ].filter(Boolean).join('\n\n')
}

export function supportsNativeAudio(provider, model) {
  const value = (model || '').toLowerCase()
  return (provider === 'volcengine' && value.includes('seedance-2'))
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
