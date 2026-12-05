/**
 * Pure helpers for turning AI dialogue-extraction output into storyboard dialogue.
 * Kept free of DB imports so they can be unit tested without opening SQLite.
 */

const normalizeName = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()

export interface ExtractedDialogueRow {
  shot: number
  dialogue: string
}

/** Parse a shot → dialogue JSON array, tolerating markdown fences and unescaped quotes. */
export function parseDialogueRows(raw: string): ExtractedDialogueRow[] {
  const text = raw.replace(/```(?:json)?/gi, '').trim()
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  const json = start >= 0 && end > start ? text.slice(start, end + 1) : text

  const coerce = (value: unknown): ExtractedDialogueRow[] => {
    if (!Array.isArray(value)) return []
    return value.flatMap(item => {
      if (!item || typeof item !== 'object') return []
      const record = item as Record<string, unknown>
      const shot = Number(record.shot ?? record.shot_number ?? record.number)
      if (!Number.isInteger(shot) || shot <= 0) return []
      return [{ shot, dialogue: String(record.dialogue ?? '').trim() }]
    })
  }
  try {
    const parsed = coerce(JSON.parse(json))
    if (parsed.length) return parsed
  } catch { /* fall back to the tolerant parser below */ }

  // AI output often contains unescaped quotes inside "dialogue" values.
  const rows: ExtractedDialogueRow[] = []
  const chunks = json.replace(/^\s*\[/, '').replace(/\]\s*$/, '').split(/\},?\s*\{/)
  for (const chunk of chunks) {
    const shotMatch = chunk.match(/"shot(?:_number)?"\s*:\s*(\d+)/)
    if (!shotMatch) continue
    const dialogueMatch = chunk.match(/"dialogue"\s*:\s*"([\s\S]*)"/)
    const dialogue = dialogueMatch
      ? dialogueMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trimEnd()
      : ''
    rows.push({ shot: Number(shotMatch[1]), dialogue })
  }
  return rows
}

/** Force `Nama: "ucapan"` lines, strip stage directions from labels, and drop empty lines. */
export function normalizeExtractedDialogue(raw: string, cast: string[]): string {
  const names = cast.map(name => ({ name, key: normalizeName(name) }))
  return raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean).flatMap(line => {
    const match = line.match(/^([^:：]+)[:：]\s*([\s\S]+)$/)
    if (!match) return []
    const offscreen = /\(O\.S\.\)$/i.test(match[1].trim())
    const base = match[1].trim().replace(/\s*\([^)]*\)\s*$/g, '').trim()
    const found = names.find(item => item.key === normalizeName(base))
    const speaker = found?.name ?? base
    const text = match[2].replace(/^(?:\((?:[^)]*)\)\s*)+/, '').trim()
    if (!text) return []
    return [`${speaker}${offscreen ? ' (O.S.)' : ''}: ${text}`]
  }).join('\n')
}
