import { parseDialogueLine } from './elevenlabs-dialogue.js'

type Cue = { startMs: number; endMs: number; text: string }

export function shotSubtitleCues(shot: {
  startMs: number
  dialogue: string
  turns: { startMs: number; endMs: number; words?: { startMs: number; endMs: number }[] }[]
}): Cue[] {
  const lines = shot.dialogue.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return shot.turns.flatMap((turn, index) => {
    const text = parseDialogueLine(lines[index] ?? '')?.text.replace(/\[[^\]]*\]/g, '').trim()
    if (!text) return []
    return [{
      startMs: (turn.words?.[0]?.startMs ?? turn.startMs) - shot.startMs,
      endMs: (turn.words?.at(-1)?.endMs ?? turn.endMs) - shot.startMs,
      text,
    }]
  })
}

function assTime(ms: number) {
  const cs = Math.round(ms / 10)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${Math.floor(cs / 360000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`
}

export function episodeSubtitlesAss(cues: Cue[], width: number, height: number) {
  const isPortrait = height > width
  const fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.05))
  const marginV = Math.round(height * (isPortrait ? 0.22 : 0.10))
  const marginH = Math.round(width * (isPortrait ? 0.08 : 0.06))
  const outline = Math.max(2, Math.round(fontSize / 16))
  const shadow = Math.max(1, Math.round(fontSize / 32))
  const lines = cues.map(cue => {
    const text = cue.text.replace(/[{}]/g, character => character === '{' ? '｛' : '｝')
      .replaceAll('\\', '＼').replace(/\s+/g, ' ').trim()
    return `Dialogue: 0,${assTime(cue.startMs)},${assTime(Math.max(cue.startMs + 10, cue.endMs))},Default,,0,0,0,,${text}`
  })
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${width}`, `PlayResY: ${height}`, 'WrapStyle: 0', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial,${fontSize},&H00FFFFFF,&H00FFFFFF,&H00181818,&H64000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},2,${marginH},${marginH},${marginV},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...lines, '',
  ].join('\n')
}
