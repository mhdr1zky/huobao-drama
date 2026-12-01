interface AudioShot { dialogue?: string | null; sound_effect?: string | null; soundEffect?: string | null; bgm_prompt?: string | null; bgmPrompt?: string | null }
interface AudioCharacter { name: string; voice_direction?: string | null; voiceDirection?: string | null }
export function nativeAudioPrompt(shot: AudioShot, characters: AudioCharacter[], language?: string): string
export function supportsNativeAudio(provider: string, model?: string | null): boolean
export function nativeVisualPrompt(prompt: string, characters: AudioCharacter[]): string
