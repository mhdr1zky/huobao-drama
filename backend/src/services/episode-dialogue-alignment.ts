import { parseDialogueLine } from './elevenlabs-dialogue.js'
import type { AudioSilenceInterval } from './audio-chunking.js'

export interface TimedWord {
  text: string
  startMs: number
  endMs: number
}

export interface TimedTurn {
  startMs: number
  endMs: number
  words: TimedWord[]
}

export function alignEpisodeDialogue(
  lines: string[], transcript: unknown[], durationMs: number, language?: string, fallback?: TimedTurn[],
) {
  const segmenter = new Intl.Segmenter(language, { granularity: 'word' })
  const tokenize = (text: string) => Array.from(segmenter.segment(text.normalize('NFKC').toLowerCase()))
    .filter(part => part.isWordLike)
    .map(part => part.segment.replace(/[^\p{L}\p{N}\p{M}]/gu, ''))
    .filter(Boolean)
  const expected = lines.flatMap((line, turn) => {
    const dialogue = parseDialogueLine(line)
    const tokens = tokenize(dialogue?.text.replace(/\[[^\]]*\]/g, '') ?? '')
    if (!tokens.length) throw new Error(`Giliran ${turn + 1} tidak memiliki teks dialog yang dapat diverifikasi.`)
    return tokens.map(text => ({ text, turn }))
  })
  const words: TimedWord[] = []
  const events: number[] = []
  for (const item of transcript) {
    if (!item || typeof item !== 'object') continue
    const { type, text, start, end } = item as Record<string, unknown>
    if (type === 'audio_event' && typeof start === 'number' && Number.isFinite(start)) events.push(Math.round(start * 1000))
    if (type !== 'word' || typeof text !== 'string' || !tokenize(text).length) continue
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)) {
      throw new Error('Scribe mengembalikan kata tanpa waktu yang valid.')
    }
    const startMs = Math.round(start * 1000)
    const endMs = Math.round(end * 1000)
    if (startMs < (words.at(-1)?.endMs ?? 0) || endMs <= startMs || endMs > durationMs) {
      throw new Error('Waktu kata dari Scribe tumpang tindih atau berada di luar WAV.')
    }
    words.push({ text, startMs, endMs })
  }
  const actual = words.flatMap((word, index) => tokenize(word.text).map(text => ({ text, index })))
  const width = actual.length + 1
  const cells = (expected.length + 1) * width
  if (cells > 12_000_000) throw new Error('Dialog terlalu panjang untuk diverifikasi sebagai satu take. Bagi episode menjadi bagian yang lebih pendek.')

  // Longest common subsequence keeps matches in recording order through small transcription errors.
  const matches = new Uint32Array(cells)
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = actual.length - 1; j >= 0; j--) {
      const cell = i * width + j
      matches[cell] = expected[i].text === actual[j].text
        ? 1 + matches[cell + width + 1]
        : Math.max(matches[cell + width], matches[cell + 1])
    }
  }
  if (!expected.length || matches[0] / Math.max(expected.length, actual.length) < 0.85) {
    throw new Error('Kurang dari 85% kata cocok antara naskah dan rekaman. Periksa take sebelum mengunci Audio Induk.')
  }
  const owners = new Map<number, number>()
  const matchedTurns = new Set<number>()
  for (let i = 0, j = 0; i < expected.length && j < actual.length;) {
    const cell = i * width + j
    if (expected[i].text === actual[j].text) {
      const { turn } = expected[i++]
      const { index } = actual[j++]
      if (owners.has(index) && owners.get(index) !== turn) throw new Error('Kata Scribe melewati batas dua giliran.')
      owners.set(index, turn)
      matchedTurns.add(turn)
    } else if (matches[cell + width] >= matches[cell + 1]) {
      i++
    } else {
      j++
    }
  }
  const missing = lines.findIndex((_, index) => !matchedTurns.has(index))
  if (missing !== -1) {
    // Scribe can omit a short reply. Only use independently timed turns from the same audio.
    if (fallback?.length === lines.length && fallback.every(({ startMs, endMs }, index) =>
      startMs >= (fallback[index - 1]?.endMs ?? 0) && endMs > startMs && endMs <= durationMs)) {
      const turns = fallback.map(turn => ({ ...turn, words: [...turn.words] }))
      for (const [index, owner] of owners) {
        const word = words[index]
        const turn = turns[owner]
        if (!fallback[owner].words.length && word.startMs >= turn.startMs && word.endMs <= turn.endMs) {
          turn.words.push(word)
        }
      }
      return { turns, events }
    }
    throw new Error(`Giliran ${missing + 1} «${lines[missing].slice(0, 100)}» tidak ditemukan di rekaman. Periksa take sebelum mengunci Audio Induk.`)
  }

  const groups = lines.map((): TimedWord[] => [])
  const assigned = [...owners.entries()]
  let next = 0
  words.forEach((word, index) => {
    while (next < assigned.length && assigned[next][0] < index) next++
    const left = assigned[next - 1]
    const right = assigned[next]
    const nearerLeft = left && (!right || word.startMs - words[left[0]].endMs <= words[right[0]].startMs - word.endMs)
    const turn = owners.get(index) ?? (nearerLeft ? left[1] : right[1])
    groups[turn].push(word)
  })
  const turns: TimedTurn[] = groups.map(words => ({
    startMs: words[0].startMs, endMs: words[words.length - 1].endMs, words,
  }))
  if (turns.some((turn, index) => index > 0 && turn.startMs < turns[index - 1].endMs)) {
    throw new Error('Waktu dua giliran saling tumpang tindih. Periksa urutan ucapan pada take.')
  }
  return { turns, events }
}

export function findDialogueCut(left: TimedTurn, right: TimedTurn, silences: AudioSilenceInterval[], events: number[]) {
  const nextSound = events.filter(time => time >= left.endMs - 50 && time < right.startMs)
    .reduce((earliest, time) => Math.min(earliest, time), right.startMs)
  const gaps = silences.map(silence => ({
    start: Math.max(left.endMs, Math.ceil(silence.start * 1000)),
    end: Math.min(nextSound, Math.floor(silence.end * 1000)),
  })).filter(gap => gap.end - gap.start >= 40)
  gaps.sort((a, b) => (b.end - b.start) - (a.end - a.start))
  return gaps.length ? Math.floor((gaps[0].start + gaps[0].end) / 2) : undefined
}
