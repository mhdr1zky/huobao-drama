export const MAX_STORYBOARD_SECONDS = 30

export function shotDuration(value) {
  const seconds = Number(value)
  return Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.round(seconds * 1000)) / 1000 : 4
}

export function formatSeconds(value) {
  return String(Math.round(value * 1000) / 1000)
}

// Work in milliseconds so fractional shot lengths cannot push a file over its limit.
// Fill consecutive time windows (0-30, 30-60, ...), splitting shots at window boundaries.
export function splitStoryboard(storyboards, maxSeconds = MAX_STORYBOARD_SECONDS) {
  const limit = Math.round(Math.min(MAX_STORYBOARD_SECONDS, shotDuration(maxSeconds)) * 1000)
  const parts = []
  let current = null
  let timeline = 0

  for (const [sourceIndex, shot] of storyboards.entries()) {
    const duration = Math.round(shotDuration(shot.duration) * 1000)
    const fragmentCount = Math.ceil(((timeline % limit) + duration) / limit)
    for (let offset = 0, fragmentIndex = 1; offset < duration; fragmentIndex++) {
      if (!current || current.durationMs === limit) {
        current = { number: parts.length + 1, startMs: timeline, durationMs: 0, shots: [] }
        parts.push(current)
      }
      const length = Math.min(limit - current.durationMs, duration - offset)
      current.shots.push({
        ...shot,
        duration: length / 1000,
        _export: {
          sourceIndex,
          shotNumber: shot.storyboard_number || shot.storyboardNumber || shot.shot_number || sourceIndex + 1,
          sourceDuration: duration / 1000,
          offset: offset / 1000,
          endOffset: (offset + length) / 1000,
          localStart: current.durationMs / 1000,
          localEnd: (current.durationMs + length) / 1000,
          fragmentIndex,
          fragmentCount,
        },
      })
      current.durationMs += length
      timeline += length
      offset += length
    }
  }
  return parts.map(({ startMs, durationMs, ...part }) => ({
    ...part,
    start: startMs / 1000,
    end: (startMs + durationMs) / 1000,
    duration: durationMs / 1000,
  }))
}
