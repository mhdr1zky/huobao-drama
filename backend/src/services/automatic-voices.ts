import type { ElevenLabsVoice } from './elevenlabs.js'
import type { VoiceCharacter } from './elevenlabs-dialogue.js'

interface Character extends VoiceCharacter {
  description?: string | null
  appearance?: string | null
  voiceDirection?: string | null
}

/** Prefer explicit character traits; never infer gender from a character's name. */
export function assignAutomaticVoices(characters: Character[], voices: ElevenLabsVoice[], language: string) {
  if (!voices.length) throw new Error('Tidak ada suara yang tersedia di akun ElevenLabs. Tambahkan suara ke akun lalu coba lagi.')
  const used = new Set(characters.map(character => character.voiceId).filter(Boolean))
  return [...characters].sort((a, b) => a.id - b.id).map(character => {
    if (character.voiceId?.trim()) return character
    const profile = [character.voiceDirection, character.description, character.appearance].filter(Boolean).join(' ').toLowerCase()
    const female = /\b(female|woman|girl|perempuan|wanita|gadis)\b/.test(profile)
    const male = /\b(male|man|boy|pria|lelaki|laki[ -]laki)\b/.test(profile)
    const gender = female === male ? undefined : female ? 'female' : 'male'
    const age = /\b(elderly|old|lansia|nenek|kakek)\b/.test(profile) ? 'old'
      : /\b(young|teen|muda|remaja)\b/.test(profile) ? 'young' : undefined
    const score = (voice: ElevenLabsVoice) =>
      (gender && voice.labels.gender === gender ? 100 : 0)
      + (voice.labels.language === language ? 20 : 0)
      + (age && voice.labels.age === age ? 10 : 0)
      + (!used.has(voice.voice_id) ? 5 : 0)
    const voice = [...voices].sort((a, b) => score(b) - score(a) || a.voice_id.localeCompare(b.voice_id))[0]
    used.add(voice.voice_id)
    return { ...character, voiceId: voice.voice_id }
  })
}
