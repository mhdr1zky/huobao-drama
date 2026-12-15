/** A pacing estimate only. Speaker names and acting cues are never spoken. */
export function nativeScene(shot) {
  const seconds = Number(shot.duration || 10)
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('Durasi adegan tidak valid.')
  const turns = String(shot.dialogue || '').split(/\r?\n/)
    .map(line => line.replace(/^[^:：]+[:：]/u, '').replace(/\[[^\]]*\]/gu, '').trim()).filter(Boolean)
  const speech = turns.join(' ')
  const suggested = speech ? Math.ceil(Math.max(speech.split(/\s+/).length / 2.5, speech.length / 15)
    + 0.5 + (turns.length - 1) * 0.25) : 0
  return { seconds, suggested, crowded: suggested > seconds }
}

export function nativeTimeline(shots) {
  let end = 0
  return shots.map(shot => {
    const scene = nativeScene(shot)
    const start = end
    end += scene.seconds
    return { ...scene, start, end }
  })
}

export function sceneKey(shot) {
  return JSON.stringify([nativeScene(shot).seconds, shot.dialogue, shot.videoPrompt, shot.description,
    shot.result, shot.soundEffect, shot.bgmPrompt, shot.firstFrameImage, shot.referenceImages,
    shot.movement, shot.shotType, shot.angle, shot.facialContinuity, shot.visualContinuity])
}

export function checkTake(params, mode, shot) {
  if (params.sceneMode && params.sceneMode !== (mode || 'separate')) return 'Mode audio berubah.'
  if (params.prismScene && params.prismScene !== sceneKey(shot)) return 'Isi atau durasi adegan berubah.'
  return ''
}

export function prismMediaError(media, frames) {
  if (!media.hasAudio) return 'Hasil PRISM tidak memiliki trek audio. Periksa VAEDecodeAudio dan VHS_VideoCombine di ComfyUI.'
  const seconds = media.videoDuration || media.duration
  if (!seconds || Math.abs(seconds * 24 - frames) > 2.01) return 'Durasi video PRISM tidak sesuai dengan jumlah frame render.'
  return ''
}
