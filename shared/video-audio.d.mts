interface AudioShot { dialogue?: string | null; sound_effect?: string | null; soundEffect?: string | null; bgm_prompt?: string | null; bgmPrompt?: string | null; description?: string | null; result?: string | null }
interface AudioCharacter { name: string; voice_direction?: string | null; voiceDirection?: string | null }
export function isSilentSoundEffect(cue?: string | null): boolean
export function isNoMusicCue(cue?: string | null): boolean
export function sanitizeSoundEffect(cue?: string | null, description?: string | null): string
export function parseDialogueSpeaker(label: string): { speaker: string; offscreen: boolean }
export function nativeAudioPrompt(shot: AudioShot, characters: AudioCharacter[], language?: string): string
export function supportsNativeAudio(provider: string, model?: string | null): boolean
export function nativeVisualPrompt(prompt: string, characters: AudioCharacter[]): string
