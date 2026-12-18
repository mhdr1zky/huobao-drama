import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alignFrameCount17kPlus5, computeChunkSplitPoints, parseSilenceDetectOutput } from '../src/services/audio-chunking.js'
import { buildComfyWorkflowGraph, cancelComfyVideo, ComfyRenderError, ComfyTrackingError, getComfyVideoSize, inspectComfyNodes, PI_H3_PRESET, pollComfyVideo, uploadMediaToComfyUI } from '../src/services/comfyui-client.js'
import { VastAIVideoAdapter } from '../src/services/adapters/vastai-video.js'
import { nativeAudioPrompt, supportsNativeAudio } from '../../shared/video-audio.mjs'
import { cameraDirection } from '../../shared/camera-framing.mjs'

test('local H3 retains speaker framing, opening reference and native speech at 480p', async () => {
  const shot = { dialogue: 'Rani: Halo!', shotType: 'Medium Close-up' }
  const prompt = [cameraDirection(shot), nativeAudioPrompt(shot, [], 'id')].join('\n')
  const graph = await buildComfyWorkflowGraph('h3_audio_driven', {
    nativeAudio: true, prompt, width: 864, height: 480, uploadedImages: ['rani.png'], openingImageIndex: 0,
  })
  assert.match(graph.ref_0.inputs.prompt, /Begin the video with <Picture 1>[\s\S]*35–45%.*Focus on Rani\..*eyes and lips sharp[\s\S]*Halo!/)
  assert.equal(graph.img_0.inputs.image, 'rani.png')
})

test('PRISM native audio decodes sampler audio with dialogue, effects and music', async () => {
  assert.equal(supportsNativeAudio('vastai', 'MiniMax-H3-Multishot'), true)
  assert.equal(supportsNativeAudio('vastai', 'Wan-2.1-Multishot'), false)
  const prompt = nativeAudioPrompt({ dialogue: 'Rani: Halo!', sound_effect: 'Rain', bgm_prompt: 'Piano' }, [], 'id')
  const graph = await buildComfyWorkflowGraph('h3_audio_driven', { nativeAudio: true, prompt })
  assert.match(graph.ref_0.inputs.prompt, /Halo![\s\S]*Rain[\s\S]*Piano/)
  assert.equal(graph.aud_ctrl, undefined)
  assert.equal(graph.aud_0, undefined)
  assert.deepEqual(graph.decode_audio, { class_type: 'VAEDecodeAudio', inputs: { samples: ['sampler', 0], vae: ['vae_audio', 0] } })
  assert.deepEqual(graph.combine.inputs.audio, ['decode_audio', 0])
  await assert.rejects(buildComfyWorkflowGraph(PI_H3_PRESET, { nativeAudio: true }), /PRISM/)
  await assert.rejects(buildComfyWorkflowGraph('h3_audio_driven', { nativeAudio: true, uploadedAudio: 'voice.wav' }), /PRISM/)
})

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
    uploadedImages: ['refs/scene.png', 'refs/character.png', 'refs/prop.png'],
    uploadedAudio: 'chunk_0.wav',
    frameCount: 124,
    seed: 999,
  })
  assert.equal(h3.img_0.inputs.image, 'refs/scene.png')
  assert.equal(h3.img_1.inputs.image, 'refs/character.png')
  assert.equal(h3.img_2.inputs.image, 'refs/prop.png')
  assert.deepEqual(h3.ref_0.inputs['ref_images.ref_image_2'], ['img_2', 0])
  assert.equal(h3.aud_0.class_type, 'LoadAudio')
  assert.equal(h3.aud_0.inputs.audio, 'chunk_0.wav')
  assert.equal(h3.ref_0.inputs.prompt, 'r34l1sm test dialogue\n\nsteady gaze, natural blinking, consistent eye direction. No subtitles, no captions, no on-screen text, no watermark.')
  assert.equal(h3.ref_0.inputs.length, 124)
  assert.equal(h3.noise.inputs.noise_seed, 999)
  assert.deepEqual(h3.aud_ctrl.inputs.av_latent, ['ref_0', 1])
  assert.deepEqual(h3.sampler.inputs.latent_image, ['aud_ctrl', 0])
  assert.deepEqual(h3.combine.inputs.audio, ['aud_ctrl', 1])

  const cn = await buildComfyWorkflowGraph('controlnet_sequence', {
    sequenceDir: '/tmp/blender/seq-sb-1',
    seed: 123,
  })
  assert.equal(cn.seq_0.inputs.directory, '/tmp/blender/seq-sb-1')
  assert.equal(cn.sampler.inputs.seed, 123)
})

test('H3 directs the opening composition to the uploaded continuity reference', async () => {
  const graph = await buildComfyWorkflowGraph('h3_audio_driven', {
    prompt: 'Keep the room in <Picture 1> and continue the action.',
    uploadedImages: ['room.png', 'character.png', 'previous-shot.png'],
    openingImageIndex: 2,
  })
  assert.deepEqual(graph.ref_0.inputs['ref_images.ref_image_2'], ['img_2', 0])
  assert.equal(graph.img_2.inputs.image, 'previous-shot.png')
  assert.match(graph.ref_0.inputs.prompt, /^Begin the video with <Picture 3>/)
  assert.match(graph.ref_0.inputs.prompt, /Keep the room in <Picture 1>/)
})

test('ComfyUI output size follows the selected tier and orientation', () => {
  for (const [tier, short, long] of [
    ['480p', 480, 854],
    ['720p', 720, 1280],
    ['1080p', 1080, 1920],
  ] as const) {
    assert.deepEqual(getComfyVideoSize(tier, '16:9'), { width: long, height: short })
    assert.deepEqual(getComfyVideoSize(tier, '9:16'), { width: short, height: long })
    assert.deepEqual(getComfyVideoSize(tier, '1:1'), { width: short, height: short })
  }
})

test('H3 and Wan workflows use the supplied render dimensions', async () => {
  const landscape = await buildComfyWorkflowGraph('h3_audio_driven', { width: 864, height: 480 })
  assert.equal(landscape.ref_0.inputs.width, 864)
  assert.equal(landscape.ref_0.inputs.height, 480)
  const portrait = await buildComfyWorkflowGraph('wan_s2v', { width: 480, height: 864 })
  assert.equal(portrait.s2v.inputs.width, 480)
  assert.equal(portrait.s2v.inputs.height, 864)
})

test('H3 without dialogue still saves video and uses the uploaded image', async () => {
  const graph = await buildComfyWorkflowGraph('h3_audio_driven', { uploadedImages: ['refs/shot.png'] })
  assert.equal(graph.img_0.inputs.image, 'refs/shot.png')
  assert.deepEqual(graph.sampler.inputs.latent_image, ['ref_0', 1])
  assert.equal(graph.aud_0, undefined)
  assert.equal(graph.aud_ctrl, undefined)
  assert.equal(graph.combine.inputs.audio, undefined)
  assert.equal(graph.combine.class_type, 'VHS_VideoCombine')
  assert.equal(graph.combine.inputs.save_output, true)
})

test('pi-H3 connects the two-step scheduler and locks the supplied audio', async () => {
  const graph = await buildComfyWorkflowGraph(PI_H3_PRESET, {
    prompt: 'Sun Jiao listens.',
    uploadedImages: ['sun.png', 'opening.png'],
    openingImageIndex: 1,
    uploadedAudio: 'dialogue.wav',
    frameCount: 141,
    width: 576,
    height: 1024,
    seed: 0,
  })
  assert.equal(graph.unet_0.inputs.unet_name, 'minimax_h3_ref2va_pruned_int8_convrot.safetensors')
  assert.equal(graph.pi_adapter.inputs.adapter_name, 'pi_h3_2step_adapter.safetensors')
  assert.deepEqual(graph.sigma_shift.inputs.model, ['pi_adapter', 0])
  assert.equal(graph.sigmas.class_type, 'pi-Flow Scheduler')
  assert.deepEqual(graph.sigmas.inputs.model, ['sigma_shift', 0])
  assert.equal(graph.sigmas.inputs.steps, 2)
  assert.equal(graph.sigmas.inputs.max_raw_t, 0.93)
  assert.equal(graph.sigmas.inputs.final_step_size_scale, 0.6)
  assert.deepEqual(graph.guider.inputs.model, ['attention', 0])
  assert.deepEqual(graph.sampler.inputs.latent_image, ['aud_ctrl', 0])
  assert.deepEqual(graph.combine.inputs.audio, ['aud_ctrl', 1])
  assert.equal(graph.combine.inputs.crf, 12)
  assert.equal(graph.combine.inputs.trim_to_audio, false)
  assert.equal(graph.aud_0.inputs.audio, 'dialogue.wav')
  assert.equal(graph.ref_0.inputs.length, 141)
  assert.equal(graph.noise.inputs.noise_seed, 0)
  assert.match(graph.ref_0.inputs.prompt, /^r34l1sm\n\nBegin the video with <Picture 2>/)

  const silent = await buildComfyWorkflowGraph(PI_H3_PRESET, { uploadedImages: ['opening.png'] })
  assert.equal(silent.aud_ctrl, undefined)
  assert.deepEqual(silent.sampler.inputs.latent_image, ['ref_0', 1])
  assert.equal(silent.combine.inputs.audio, undefined)
})

test('pi-H3 preflight reports missing scheduler and model files', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const node = decodeURIComponent(new URL(url).pathname.split('/').at(-1)!)
    if (node === 'pi-Flow Scheduler') return Response.json({})
    const input = node === 'UNETLoader'
      ? { required: { unet_name: [['PRISM_DMAD_PDMD_int8.safetensors']] } }
      : node === 'Load LakonLab Adapter'
        ? { optional: { adapter_name: ['COMBO', { options: ['pi_h3_2step_adapter.safetensors'] }] } }
        : undefined
    return Response.json({ [node]: { input } })
  })
  const result = await inspectComfyNodes('http://localhost:8188', undefined, PI_H3_PRESET, false)
  assert.equal(result.ok, false)
  assert.deepEqual(result.missing, ['minimax_h3_ref2va_pruned_int8_convrot.safetensors', 'pi-Flow Scheduler'])
})

test('upload sends image bytes and preserves the ComfyUI input subfolder', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    assert.equal(url, 'http://localhost:8188/upload/image')
    assert.equal(request.method, 'POST')
    const file = (request.body as FormData).get('image') as File
    assert.equal(file.type, 'image/png')
    assert.equal(await file.text(), 'image')
    return Response.json({ name: 'shot.png', subfolder: 'refs', type: 'input' })
  })
  assert.equal(
    await uploadMediaToComfyUI('http://localhost:8188', undefined, 'data:image/png;base64,aW1hZ2U='),
    'refs/shot.png',
  )
})

test('upload retries transient timeout errors before succeeding', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    return Response.json({ name: 'retry.png', type: 'input' })
  })
  assert.equal(
    await uploadMediaToComfyUI('http://localhost:8188', undefined, 'data:image/png;base64,cmV0cnk='),
    'retry.png',
  )
  assert.equal(calls, 2)
})

const comfyConfig = { provider: 'vastai', baseUrl: 'http://localhost:8188', model: 'H3', apiKey: '' }

test('cancellation addresses only the selected ComfyUI prompt and requires acknowledgement', async (t) => {
  let cancelled = true
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    assert.equal(url, 'http://localhost:8188/api/jobs/prompt-1/cancel')
    assert.equal(request.method, 'POST')
    return Response.json({ cancelled })
  })
  assert.equal(await cancelComfyVideo(comfyConfig, 'prompt-1'), true)
  cancelled = false
  assert.equal(await cancelComfyVideo(comfyConfig, 'prompt-1'), false)
  fetchMock.mock.mockImplementation(async (url: string, request: RequestInit) => {
    if (url.endsWith('/cancel')) return new Response(null, { status: 404 })
    assert.equal(url, 'http://localhost:8188/queue')
    assert.equal(request.method, undefined)
    return Response.json({ queue_running: [[0, 'prompt-1']], queue_pending: [] })
  })
  await assert.rejects(cancelComfyVideo(comfyConfig, 'prompt-1'), /belum mendukung/)
})

test('legacy ComfyUI deletes only a queued prompt and checks it did not finish during cancellation', async (t) => {
  let deleted = false
  let history = {}
  t.mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    if (url.endsWith('/cancel')) return new Response(null, { status: 404 })
    if (url.endsWith('/history/prompt-1')) return Response.json(history)
    assert.equal(url, 'http://localhost:8188/queue')
    if (request.method === 'POST') {
      assert.deepEqual(JSON.parse(String(request.body)), { delete: ['prompt-1'] })
      deleted = true
      return new Response(null)
    }
    return Response.json({
      queue_running: [[0, 'other-prompt']],
      queue_pending: deleted ? [] : [[1, 'prompt-1']],
    })
  })
  assert.equal(await cancelComfyVideo(comfyConfig, 'prompt-1'), true)
  deleted = false
  history = { 'prompt-1': { outputs: {} } }
  assert.equal(await cancelComfyVideo(comfyConfig, 'prompt-1'), false)
})

test('confirmed cancellation stops polling without another upstream request', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch')
  const controller = new AbortController()
  const pending = pollComfyVideo(new VastAIVideoAdapter(), comfyConfig, 'prompt-1',
    { attempts: 2, intervalMs: 60_000 }, controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('ComfyUI polling survives a disconnect and keeps waiting while its prompt is running', async (t) => {
  let historyReads = 0
  let queueReads = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (new URL(url).pathname === '/queue') {
      queueReads++
      return Response.json({ queue_running: [[0, 'prompt-1']], queue_pending: [] })
    }
    assert.equal(new URL(url).pathname, '/history/prompt-1')
    historyReads++
    if (historyReads === 1) throw new TypeError('fetch failed')
    if (historyReads === 2) return Response.json({})
    return Response.json({ 'prompt-1': { outputs: { combine: { gifs: [{ filename: 'shot.mp4' }] } } } })
  })
  const video = await pollComfyVideo(new VastAIVideoAdapter(), comfyConfig, 'prompt-1', { attempts: 2, intervalMs: 0 })
  assert.equal(new URL(video).searchParams.get('filename'), 'shot.mp4')
  assert.equal(queueReads, 1)
})

test('ComfyUI polling distinguishes a confirmed render error from missing status', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ 'prompt-1': { status: { status_str: 'error' } } }))
  const poll = () => pollComfyVideo(new VastAIVideoAdapter(), comfyConfig, 'prompt-1', { attempts: 1, intervalMs: 0 })
  await assert.rejects(poll, ComfyRenderError)
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 503 }))
  await assert.rejects(poll, ComfyTrackingError)
})

test('ComfyUI polling stops early when the prompt is repeatedly absent from history and queue', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(url.endsWith('/queue') ? { queue_running: [], queue_pending: [] } : {}))
  await assert.rejects(
    pollComfyVideo(new VastAIVideoAdapter(), comfyConfig, 'prompt-1', { attempts: 300, intervalMs: 0 }),
    ComfyTrackingError,
  )
  assert.equal(fetchMock.mock.callCount(), 4)
})
