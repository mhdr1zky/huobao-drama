import fs from 'node:fs/promises'
import path from 'node:path'
import { STORAGE_ROOT } from '../utils/paths.js'
import { parseDialogueLine } from './elevenlabs-dialogue.js'

export interface DialogueTiming {
  startSec: number
  endSec: number
}

export function dialogueTimings(segments: unknown, inputs: { voice_id: string }[], duration: number): DialogueTiming[] | undefined {
  if (!Array.isArray(segments)) return
  const times = new Map<number, DialogueTiming>()
  for (const value of segments) {
    if (!value || typeof value !== 'object') return
    const { dialogue_input_index: index, start_time_seconds: start, end_time_seconds: end, voice_id: voice } = value
    if (!Number.isInteger(index) || !inputs[index] || inputs[index].voice_id !== voice ||
      !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > duration + 0.25) return
    const previous = times.get(index)
    times.set(index, {
      startSec: Math.min(previous?.startSec ?? start, start),
      endSec: Math.min(duration, Math.max(previous?.endSec ?? end, end)),
    })
  }
  const ordered = inputs.map((_, index) => times.get(index))
  if (!ordered.every((time, index): time is DialogueTiming => !!time && time.endSec > time.startSec &&
    (!index || time.startSec >= (ordered[index - 1]?.startSec ?? 0)))) return
  return ordered
}

export async function readDialogueTimings(audioUrl: string, dialogue: string): Promise<DialogueTiming[] | undefined> {
  const file = /^\/?static\/audio\/(shot-\d+-[a-f0-9-]{36}\.mp3)$/i.exec(audioUrl)?.[1]
  if (!file) return
  try {
    const data = JSON.parse(await fs.readFile(path.join(STORAGE_ROOT, 'audio', `${file}.timing.json`), 'utf8'))
    if (data.dialogue === dialogue && Array.isArray(data.timings) && data.timings.length === dialogueLines(dialogue).length &&
      data.timings.every((time: DialogueTiming) => Number.isFinite(time?.startSec) && Number.isFinite(time.endSec) &&
        time.startSec >= 0 && time.endSec > time.startSec)) return data.timings
  } catch { /* Existing and manually uploaded tracks can lack timing metadata. */ }
}

const dialogueLines = (dialogue: string) => dialogue.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
const offscreen = /^(?:narator|narrator|voice[ -]?over|旁白|画外音|ナレーション|내레이션)$/iu

export function shotLipSyncPrompt(dialogue: string, options: {
  timings?: DialogueTiming[]
  segment?: DialogueTiming
  silentShot?: boolean
} = {}): string {
  const lines = dialogueLines(dialogue)
  if (!lines.length && options.silentShot) return 'Speech continuity: this shot is silent. Do not animate speech or invent dialogue.'
  const audio = options.segment ? 'this segment’s supplied dialogue audio' : 'the supplied dialogue audio'
  const rule = `Lip-sync direction: ${audio} controls the speech. Match mouth movement to its actual words and pauses. Keep the listener’s lips at rest and do not animate speech for off-screen narration. Avoid mouth gestures that conflict with speaking. Keep the active on-screen speaker’s mouth visible whenever framing permits.`
  const { segment, timings } = options
  if (segment && timings?.length && timings.length === lines.length) {
    const cues = lines.flatMap((line, index) => {
      const time = timings[index]
      const start = Math.max(time.startSec, segment.startSec)
      const end = Math.min(time.endSec, segment.endSec)
      if (end <= start) return []
      const turn = parseDialogueLine(line)
      if (!turn) return []
      const speaker = offscreen.test(turn.speaker) ? `Off-screen narration (${turn.speaker}); no visible mouth movement` : `${turn.speaker} speaks`
      return [`${(start - segment.startSec).toFixed(2)}–${(end - segment.startSec).toFixed(2)}s: ${speaker}.`]
    })
    return [rule, cues.length ? `Speaker timing relative to this segment:\n${cues.join('\n')}` : 'This segment contains no speaking turns. Keep mouths at rest.'].join('\n')
  }
  const cast = lines.map(line => {
    const turn = parseDialogueLine(line)
    if (!turn?.speaker || !turn.text) return line
    return offscreen.test(turn.speaker) ? `Off-screen narration (${turn.speaker}): ${turn.text}` : `${turn.speaker}: ${turn.text}`
  })
  return [rule, cast.length ? `Speaker and transcript reference. Animate only the turns heard in the supplied audio; never replay a turn from another segment:\n${cast.join('\n')}` : 'Follow the supplied audio for speech and pauses.'].join('\n')
}
