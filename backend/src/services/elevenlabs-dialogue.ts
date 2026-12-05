import { parseDialogueSpeaker } from '../../../shared/video-audio.mjs'

export interface VoiceCharacter { id: number; name: string; voiceId?: string | null }
export class DialogueError extends Error {}
type DialogueInput = { voice_id: string; text: string }
const MAX_TAKE_CHARACTERS = 2000
const MAX_TAKE_VOICES = 10
const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()

export function parseDialogueLine(line: string) {
  const match = line.match(/^([^:：]+)[:：]\s*(.+)$/)
  if (!match) return null
  const label = parseDialogueSpeaker(match[1])
  let text = match[2].trim()
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith('“') && text.endsWith('”'))) text = text.slice(1, -1).trim()
  return { ...label, text }
}

/** Match exact speaker names; guessing can silently assign the wrong actor's voice. */
export function buildShotDialogPayload(dialogue: string, characters: VoiceCharacter[], language: string, { allowMultipleTakes = false } = {}) {
  const inputs: DialogueInput[] = []
  for (const raw of dialogue.split('\n').map(line => line.trim()).filter(Boolean)) {
    const turn = parseDialogueLine(raw)
    if (!turn) throw new DialogueError(`Format dialog harus Nama Karakter: ucapan. Baris: ${raw.slice(0, 80)}`)
    const name = normalize(turn.speaker)
    const matches = characters.filter(character => normalize(character.name) === name)
    // Duplicate cast rows can exist from older extractions. Prefer the row that has a
    // voice; if several distinct voices match, refuse instead of guessing the actor.
    const voiced = matches.filter(character => character.voiceId?.trim())
    const match = voiced.length === 1 ? voiced[0] : matches.length === 1 ? matches[0] : undefined
    if (!match) throw new DialogueError(`Pembicara "${turn.speaker}" tidak cocok dengan satu karakter episode. Periksa nama pada dialog.`)
    const voice = match.voiceId?.trim()
    if (!voice) throw new DialogueError(`Atur Voice ID ElevenLabs untuk "${match.name}" terlebih dahulu.`)
    if (!turn.text) throw new DialogueError(`Ucapan "${match.name}" kosong.`)
    inputs.push({ voice_id: voice, text: turn.text })
  }
  if (!inputs.length) throw new DialogueError('Shot ini belum memiliki dialog. Ekstrak atau impor dialog dari naskah terlebih dahulu.')
  if (!allowMultipleTakes && inputs.reduce((sum, input) => sum + input.text.length, 0) > MAX_TAKE_CHARACTERS) {
    throw new DialogueError('Dialog melebihi 2.000 karakter. Bagi menjadi beberapa shot agar audio dan video tetap sinkron.')
  }
  if (!allowMultipleTakes && new Set(inputs.map(input => input.voice_id)).size > MAX_TAKE_VOICES) {
    throw new DialogueError('Maksimal 10 suara berbeda per shot.')
  }
  if (!['id', 'en', 'zh', 'ja', 'ko'].includes(language)) throw new DialogueError('Bahasa konten tidak didukung.')
  return { model_id: 'eleven_v3', language_code: language, inputs }
}

export function splitDialogueTakes(inputs: DialogueInput[]) {
  const batches: DialogueInput[][] = []
  let batch: DialogueInput[] = []
  let characters = 0
  const voices = new Set<string>()
  for (const [index, input] of inputs.entries()) {
    if (input.text.length > MAX_TAKE_CHARACTERS) {
      throw new DialogueError(`Giliran dialog ${index + 1} melebihi 2.000 karakter. Pisahkan ucapannya menjadi beberapa baris pendek.`)
    }
    if (characters + input.text.length > MAX_TAKE_CHARACTERS
      || (!voices.has(input.voice_id) && voices.size === MAX_TAKE_VOICES)) {
      batches.push(batch)
      batch = []
      voices.clear()
      characters = 0
    }
    batch.push(input)
    characters += input.text.length
    voices.add(input.voice_id)
  }
  if (batch.length) batches.push(batch)
  return batches
}
