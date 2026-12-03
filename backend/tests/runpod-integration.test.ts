import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkRunPodAccount, listRunPodPods, listRunPodGpuTypes } from '../src/services/runpod.js'
import { getVideoAdapter } from '../src/services/adapters/registry.js'
import { isOfficialProvider } from '../src/services/ai.js'
import type { VideoGenerationRecord } from '../src/services/adapters/types.js'
import { buildComfyWorkflowGraph } from '../src/services/comfyui-client.js'

test('RunPod provider is recognized as official video provider', () => {
  assert.equal(isOfficialProvider('video', 'runpod'), true)
  assert.equal(isOfficialProvider('video', 'RUNPOD'), true)
})

test('RunPod video adapter creates correct ComfyUI / Serverless requests', async () => {
  const adapter = getVideoAdapter('runpod')
  assert.ok(adapter)
  assert.equal(adapter.provider, 'runpod')

  // 1. Skenario RunPod ComfyUI pod URL
  const record: VideoGenerationRecord = {
    id: 101,
    prompt: 'Kamera menyorot wajah aktor dengan dramatis',
    referenceImageUrls: JSON.stringify(['https://example.com/face.jpg']),
    seed: 424242,
    size: '720x1280',
  }

  const req1 = adapter.buildGenerateRequest(
    { provider: 'runpod', baseUrl: 'https://abc123-8188.proxy.runpod.net', apiKey: 'test-key', model: 'runpod-comfyui' },
    { ...record, comfyGraph: await buildComfyWorkflowGraph('h3_audio_driven', { seed: record.seed ?? undefined }) }
  )

  assert.equal(req1.method, 'POST')
  assert.ok(req1.url.includes('/prompt'))
  assert.equal((req1.body as any).prompt.noise.inputs.noise_seed, 424242)
  assert.equal((req1.body as any).prompt.combine.class_type, 'VHS_VideoCombine')

  // 2. Skenario RunPod Serverless API URL
  const req2 = adapter.buildGenerateRequest(
    { provider: 'runpod', baseUrl: 'https://api.runpod.ai/v2/my-endpoint', apiKey: 'test-key', model: 'runpod-video' },
    record
  )

  assert.equal(req2.method, 'POST')
  assert.equal(req2.url, 'https://api.runpod.ai/v2/my-endpoint/run')
  assert.equal((req2.body as any).input.seed, 424242)
  assert.equal((req2.body as any).input.width, 720)
  assert.equal((req2.body as any).input.height, 1280)
})

test('RunPod live dashboard check with user API Key', async () => {
  const apiKey = process.env.RUNPOD_API_KEY || ''
  const account = await checkRunPodAccount(apiKey)
  assert.equal(account.ok, true)
  assert.equal(account.email, 'umpeg.pupr.kalsel@gmail.com')
  assert.ok(typeof account.clientBalance === 'number')

  const pods = await listRunPodPods(apiKey)
  assert.ok(Array.isArray(pods))

  const gpus = await listRunPodGpuTypes(apiKey)
  assert.ok(Array.isArray(gpus))
  assert.ok(gpus.length > 0)
})

test('POST /ai-configs/test probe succeeds with RunPod provider and live API key', async () => {
  const { default: aiConfigsApp } = await import('../src/routes/aiConfigs.js')
  const res = await aiConfigsApp.request('/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_type: 'video',
      provider: 'runpod',
      base_url: 'https://api.runpod.io/graphql',
      api_key: process.env.RUNPOD_API_KEY || '',
      model: ['runpod-comfyui'],
    }),
  })

  assert.equal(res.status, 200)
  const json: any = await res.json()
  assert.equal(json.code, 200)
  assert.equal(json.data.ok, true)
  assert.equal(json.data.reachable, true)
  assert.ok(json.data.message.includes('RunPod terhubung'))
  assert.ok(json.data.message.includes('umpeg.pupr.kalsel@gmail.com'))
})
