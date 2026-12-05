const actionCue = /^[\t ]*\[ACTION[\t ]+(\d+(?:\.\d{1,3})?)[\t ]*[-–][\t ]*(\d+(?:\.\d{1,3})?)[\t ]*s?\][\t ]*(.+)$/gim

export function checkShotActionTiming(
  prompt: string | null,
  shotNumber: number | null,
  timing: { startMs: number; endMs: number; turns: { startMs: number; endMs: number }[] },
) {
  for (const [, start, end, action] of (prompt ?? '').matchAll(actionCue)) {
    const startMs = timing.startMs + Math.round(Number(start) * 1000)
    const endMs = timing.startMs + Math.round(Number(end) * 1000)
    if (endMs <= startMs || endMs > timing.endMs) {
      return `Shot ${shotNumber}: waktu aksi «${action}» berada di luar durasi shot.`
    }
    const spokenTurn = timing.turns.findIndex(turn => startMs < turn.endMs && endMs > turn.startMs)
    if (spokenTurn !== -1) {
      return `Shot ${shotNumber}: aksi «${action}» bertabrakan dengan giliran dialog ${spokenTurn + 1}. Geser aksi ke jeda atau sesuaikan batas shot.`
    }
  }
}

export function offsetShotActionTimings(prompt: string, offsetMs: number) {
  return prompt.replace(actionCue, (_cue, start, end, action) => {
    const at = (seconds: string) => ((offsetMs + Math.round(Number(seconds) * 1000)) / 1000).toFixed(3)
    return `From ${at(start)} to ${at(end)} seconds of the clip: ${action}`
  })
}
