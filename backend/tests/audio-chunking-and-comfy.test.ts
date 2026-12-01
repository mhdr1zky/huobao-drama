import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alignFrameCount17kPlus5, computeChunkSplitPoints, parseSilenceDetectOutput } from '../src/services/audio-chunking.js'
import { buildComfyWorkflowGraph } from '../src/services/comfyui-client.js'

test('alignFrameCount17kPlus5 always returns N = 17*k + 5', () => {
  for (const sec of [1.2, 4.5, 10.0, 14.0]) {
    const frames = alignFrameCount17kPlus5(sec, 24)
    assert.equal((frames - 5) % 17, 0, `frames=${frames} for ${sec}s`)
    assert.ok(frames / 24 >= sec)
  }
})

test('parseSilenceDetectOutput parses ffmpeg silencedetect stderr', () => {
  const stderr = [
    '[silencedetect @ 0x1] silence_start: 4.12',
    '[silencedetect @ 0x1] silence_end: 4.68 | silence_duration: 0.56',
    '[silencedetect @ 0x1] silence_start: 12.50',
    '[silencedetect @ 0x1] silence_end: 13.10 | silence_duration: 0.60',
  ].join('\n')
  const silences = parseSilenceDetectOutput(stderr)
  assert.deepEqual(silences, [
    { start: 4.12, end: 4.68 },
    { start: 12.5, end: 13.1 },
  ])
})

test('computeChunkSplitPoints splits > 15s audio at silence midpoint before maxChunkSec', () => {
  const chunks = computeChunkSplitPoints(24.0, [
    { start: 4.0, end: 4.4 },
    { start: 12.2, end: 12.8 },
  ], 14.0)
  assert.equal(chunks.length, 2)
  assert.deepEqual(chunks[0], { startSec: 0, endSec: 12.5 })
  assert.deepEqual(chunks[1], { startSec: 12.5, endSec: 24 })
})

test('buildComfyWorkflowGraph injects uploaded assets & parameters into h3_audio_driven and controlnet_sequence', async () => {
  const h3 = await buildComfyWorkflowGraph('h3_audio_driven', {
    prompt: 'r34l1sm test dialogue',
    uploadedImages: ['shot1.png'],
    uploadedAudio: 'chunk_0.wav',
    frameCount: 124,
    seed: 999,
  })
  assert.equal(h3.img_0.inputs.image, 'shot1.png')
  assert.equal(h3.aud_0.inputs.audio_file, 'chunk_0.wav')
  assert.equal(h3.ref_0.inputs.prompt, 'r34l1sm test dialogue')
  assert.equal(h3.ref_0.inputs.length, 124)
  assert.equal(h3.sampler.inputs.seed, 999)

  const cn = await buildComfyWorkflowGraph('controlnet_sequence', {
    sequenceDir: '/tmp/blender/seq-sb-1',
    seed: 123,
  })
  assert.equal(cn.seq_0.inputs.directory, '/tmp/blender/seq-sb-1')
  assert.equal(cn.sampler.inputs.seed, 123)
})
