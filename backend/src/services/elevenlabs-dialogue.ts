export interface VoiceCharacter { id: number; name: string; voiceId?: string | null }
export class DialogueError extends Error {}
const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/** Match exact speaker names; guessing can silently assign the wrong actor's voice. */
export function buildShotDialogPayload(dialogue: string, characters: VoiceCharacter[], language: string) {
  const inputs: { voice_id: string; text: string }[] = []
  for (const raw of dialogue.split('\n').map(line => line.trim()).filter(Boolean)) {
    const match = raw.match(/^([^:：]+)[:：]\s*(.+)$/)
    if (!match) throw new DialogueError(`Format dialog harus Nama Karakter: ucapan. Baris: ${raw.slice(0, 80)}`)
    const name = normalize(match[1].replace(/^@/, ''))
    const matches = characters.filter(character => normalize(character.name) === name)
    if (matches.length !== 1) throw new DialogueError(`Pembicara "${match[1]}" tidak cocok dengan satu karakter episode. Periksa nama pada dialog.`)
    const voice = matches[0].voiceId?.trim()
    if (!voice) throw new DialogueError(`Atur Voice ID ElevenLabs untuk "${matches[0].name}" terlebih dahulu.`)
    let text = match[2].trim()
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith('“') && text.endsWith('”'))) text = text.slice(1, -1).trim()
    if (!text) throw new DialogueError(`Ucapan "${matches[0].name}" kosong.`)
    inputs.push({ voice_id: voice, text })
  }
  if (!inputs.length) throw new DialogueError('Shot ini belum memiliki dialog. Ekstrak atau impor dialog dari naskah terlebih dahulu.')
  if (inputs.reduce((sum, input) => sum + input.text.length, 0) > 2000) {
    throw new DialogueError('Dialog melebihi 2.000 karakter. Bagi menjadi beberapa shot agar audio dan video tetap sinkron.')
  }
  if (new Set(inputs.map(input => input.voice_id)).size > 10) throw new DialogueError('Maksimal 10 suara berbeda per shot.')
  if (!['id', 'en', 'zh', 'ja', 'ko'].includes(language)) throw new DialogueError('Bahasa konten tidak didukung.')
  return { model_id: 'eleven_v3', language_code: language, inputs }
}
