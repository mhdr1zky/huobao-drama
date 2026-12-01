import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildShotMuxPlan } from '../src/services/ffmpeg-audio-mix.js'
import { buildEpisodeAudioMixFilter } from '../src/services/ffmpeg-merge.js'

test('buildShotMuxPlan pads video with tpad when dialogue is longer than video', () => {
  const plan = buildShotMuxPlan({
    videoPath: '/tmp/shot.mp4',
    videoInfo: { duration: 4.0, hasVideo: true, hasAudio: true },
    dialoguePath: '/tmp/dlg.mp3',
    dialogueInfo: { duration: 6.5, hasVideo: false, hasAudio: true },
    sfxPath: '/tmp/sfx.mp3',
    sfxInfo: { duration: 5.0, hasVideo: false, hasAudio: true },
    options: { keepVideoAudio: false, autoDucking: true },
  })

  assert.equal(plan.targetDuration, 6.5)
  assert.equal(plan.padVideoSeconds, 2.5)
  assert.equal(plan.videoFilter, '[vout]')
  assert.equal(plan.hasAudioOutput, true)
  assert.ok(plan.audioFilter?.includes('tpad=stop_mode=clone:stop_duration=2.5'))
  assert.ok(plan.audioFilter?.includes('sidechaincompress'))
  assert.ok(plan.audioFilter?.includes('loudnorm=I=-16'))
  assert.deepEqual(plan.inputFiles, ['/tmp/shot.mp4', '/tmp/dlg.mp3', '/tmp/sfx.mp3'])
})

test('buildShotMuxPlan keeps video copy when video is longer than dialogue and no SFX', () => {
  const plan = buildShotMuxPlan({
    videoPath: '/tmp/shot.mp4',
    videoInfo: { duration: 8.0, hasVideo: true, hasAudio: false },
    dialoguePath: '/tmp/dlg.mp3',
    dialogueInfo: { duration: 3.2, hasVideo: false, hasAudio: true },
    sfxPath: null,
    sfxInfo: null,
  })

  assert.equal(plan.targetDuration, 8.0)
  assert.equal(plan.padVideoSeconds, 0)
  assert.equal(plan.videoFilter, null)
  assert.ok(plan.audioFilter?.includes('apad=whole_dur=8.000'))
  assert.ok(plan.audioFilter?.includes('loudnorm=I=-16'))
})

test('buildEpisodeAudioMixFilter builds multi-phase BGM with sidechain auto-ducking', () => {
  const mix = buildEpisodeAudioMixFilter({
    totalDuration: 30,
    bgmSegments: [
      { filePath: '/tmp/bgm1.mp3', startSec: 0, durationSec: 15 },
      { filePath: '/tmp/bgm2.mp3', startSec: 15, durationSec: 15 },
    ],
    bgmVolume: 0.25,
    autoDucking: true,
    keepVideoAudio: true,
  })

  assert.ok(mix)
  assert.equal(mix.inputFiles.length, 2)
  assert.deepEqual(mix.loopFlags, [true, true])
  assert.ok(mix.filter.includes('afade=t=in'))
  assert.ok(mix.filter.includes('afade=t=out'))
  assert.ok(mix.filter.includes('adelay=15000|15000'))
  assert.ok(mix.filter.includes('sidechaincompress'))
  assert.ok(mix.filter.includes('loudnorm=I=-16'))
})

test('buildEpisodeAudioMixFilter returns null when no BGM, no voiceover, and keeping video audio', () => {
  const mix = buildEpisodeAudioMixFilter({
    totalDuration: 20,
    bgmSegments: [],
    keepVideoAudio: true,
  })
  assert.equal(mix, null)
})
