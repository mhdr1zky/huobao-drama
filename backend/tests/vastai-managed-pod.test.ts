import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { after, test } from 'node:test'
import { eq } from 'drizzle-orm'

const scratch = mkdtempSync(join(tmpdir(), 'huobao-vast-pod-'))
process.env.SQLITE_PATH = join(scratch, 'pods.sqlite3')
process.env.VAST_SSH_PUBLIC_KEY_PATH = join(scratch, 'missing.pub')
process.env.VAST_H3_WARMUP = 'false'

const { db, schema } = await import('../src/db/index.js')
const { default: settings } = await import('../src/routes/settings.js')
const { getOrProvisionComfyUIPod, getVastRenderEndpoint, retainVastPod, searchBestGPUOffers } = await import('../src/services/vastai.js')

after(() => {
  db.$client.close()
  rmSync(scratch, { recursive: true, force: true })
})

const baseUrl = 'https://console.vast.ai/api/v0'
const endpoint = 'http://203.0.113.7:41999'
const offer = {
  id: 71, gpu_name: 'RTX 4090', num_gpus: 1, dph_total: 0.32,
  inet_down: 900, inet_up: 300, reliability2: 0.99, direct_port_count: 2,
}

test('GPU search prioritizes both transfer rates below $0.003/GB before ranking by estimated cost', async (t) => {
  const preferred = [
    { ...offer, id: 1, dph_total: 0.32, inet_down_cost: 0.002, inet_up_cost: 0.002 },
    { ...offer, id: 2, dph_total: 0.321, inet_down_cost: 0, inet_up_cost: 0.001 },
  ]
  const fallback = [
    { ...offer, id: 3, dph_total: 0.20, inet_down_cost: 0.003, inet_up_cost: 0.001 },
    { ...offer, id: 4, dph_total: 0.21, inet_down_cost: 0.001, inet_up_cost: 0.003 },
    { ...offer, id: 5, dph_total: 0.10 },
  ]
  const queries: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const query = JSON.parse(new URL(url).searchParams.get('q')!)
    queries.push(query)
    return Response.json({ offers: query.inet_down_cost ? preferred : [...fallback, preferred[0]] })
  })

  const results = await searchBestGPUOffers('test-key', 1, 'RTX 4090')
  assert.deepEqual(queries[0].gpu_name, { eq: 'RTX 4090' })
  assert.deepEqual(queries[0].inet_down_cost, { lt: 0.003 })
  assert.deepEqual(queries[0].inet_up_cost, { lt: 0.003 })
  assert.equal(queries[1].inet_down_cost, undefined)
  assert.deepEqual(results.map(item => item.id), [2, 1, 3, 4, 5])
  assert.equal(results[0].inet_down_cost, 0)
  assert.equal(results[4].estimated_cost, null)
})
const instance = {
  id: 901, actual_status: 'running', intended_status: 'running', gpu_name: 'RTX 4090',
  dph_total: 0.32, public_ipaddr: '203.0.113.7', ports: { '8188/tcp': [{ HostPort: 41999 }] },
  search: { totalHour: 0.32, diskHour: 0.02 },
  instance: { totalHour: 0.31, diskHour: 0.02 },
}
const objectInfo = Object.fromEntries([
  'MolmoH3EncoderLoader', 'MolmoH3ReferenceToVideo', 'MiniMaxH3AudioLatentControlT8',
  'MiniMaxH3SigmaShift', 'LoadImage', 'LoadAudio', 'VHS_VideoCombine',
].map(node => [node, {}]))

test('render recovery looks up the original running instance without probing or renting a pod', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(new URL(url).pathname, '/api/v1/instances/')
    return Response.json({ instances: [{ ...instance, id: 902 }, instance] })
  })
  assert.equal(await getVastRenderEndpoint('test-key', instance.id), endpoint)
  await assert.rejects(getVastRenderEndpoint('test-key', 903), /status render belum terkonfirmasi/i)
  assert.equal(request.mock.callCount(), 2)
})

function createConfig(apiKey: string) {
  const timestamp = new Date().toISOString()
  return Number(db.insert(schema.aiServiceConfigs).values({
    serviceType: 'video', provider: 'vastai', name: apiKey, baseUrl, apiKey,
    createdAt: timestamp, updatedAt: timestamp,
  }).run().lastInsertRowid)
}

function statusPath(id: number) {
  return `/vastai/managed/${id}`
}

async function readyBefore(read: () => boolean) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (read()) return
    await delay(5)
  }
  assert.fail('Provisioning did not reach the expected stage')
}

test('H3 warm-up runs once per startup and its failure never blocks a ready pod', async (t) => {
  process.env.VAST_H3_WARMUP = 'true'
  t.after(() => { process.env.VAST_H3_WARMUP = 'false' })
  const key = 'fixture-h3-warmup-key'
  const timestamp = new Date().toISOString()
  db.insert(schema.appSettings).values({
    key: `vast_pod:${createHash('sha256').update(key).digest('hex')}`,
    value: JSON.stringify({ instanceId: instance.id, keepAlive: true }),
    updatedAt: timestamp,
  }).run()
  const route = statusPath(createConfig(key))
  let submissions = 0
  const firstHistory = Promise.withResolvers<Response>()
  let waitingForHistory = false
  let running = true
  let comfyUp = true
  let audioProbes = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/v1/instances/')) return Response.json({
      instances: [running ? instance : { ...instance, actual_status: 'exited', intended_status: 'stopped' }],
    })
    if (url === `${baseUrl}/instances/901/` && init?.method === 'PUT') {
      running = true
      return Response.json({ success: true })
    }
    if (url.startsWith(`${endpoint}/object_info/`)) {
      const node = url.split('/').at(-1)!
      if (node === 'LoadAudio' && ++audioProbes === 1) throw new TypeError('fetch failed')
      return Response.json({ [node]: objectInfo[node] })
    }
    if (url === `${endpoint}/system_stats`) return new Response(null, { status: comfyUp ? 200 : 503 })
    if (url === `${endpoint}/upload/image`) {
      const file = (init?.body as FormData).get('image') as File
      assert.equal(file.type, 'audio/wav')
      return Response.json({ name: 'h3-warmup.wav', type: 'input' })
    }
    if (url === `${endpoint}/prompt`) {
      const { prompt, number } = JSON.parse(init?.body as string)
      assert.equal(number, Number.MAX_SAFE_INTEGER)
      assert.equal(prompt.img_0.class_type, 'EmptyImage')
      assert.equal(prompt.aud_0.inputs.audio, 'h3-warmup.wav')
      assert.equal(prompt.ref_0.inputs.length, 22)
      assert.equal(prompt.combine.inputs.save_output, false)
      assert.deepEqual(prompt.combine.inputs.images, ['decode_0', 0])
      return Response.json({ prompt_id: `warmup-${++submissions}` })
    }
    if (url === `${endpoint}/history/warmup-1` && !waitingForHistory) {
      waitingForHistory = true
      return firstHistory.promise
    }
    if (url.startsWith(`${endpoint}/history/warmup-`)) {
      const id = url.split('/').at(-1)!
      return Response.json({
        [id]: { status: { completed: true, status_str: 'success' } },
      })
    }
    assert.fail(`Unexpected request: ${url}`)
  })

  assert.equal((await (await settings.request(route)).json()).data.phase, 'ready')
  assert.equal(audioProbes, 2)
  await readyBefore(() => waitingForHistory)
  const first = getOrProvisionComfyUIPod(key)
  assert.equal(getOrProvisionComfyUIPod(key), first)
  assert.equal(await first, endpoint)
  firstHistory.resolve(Response.json({ 'warmup-1': { status: { completed: false, status_str: 'error' } } }))
  await delay(0)
  const ready = (await (await settings.request(route)).json()).data
  assert.equal(ready.phase, 'ready')
  assert.equal(ready.endpointUrl, endpoint)
  assert.equal(await getOrProvisionComfyUIPod(key), endpoint)
  assert.equal(submissions, 1)

  comfyUp = false
  assert.equal((await (await settings.request(route)).json()).data.phase, 'warming')
  comfyUp = true
  assert.equal((await (await settings.request(route)).json()).data.phase, 'ready')
  await readyBefore(() => submissions === 2)
  assert.equal(submissions, 2)

  running = false
  assert.equal((await (await settings.request(route)).json()).data.phase, 'stopped')
  const { startManagedVastPod } = await import('../src/services/vastai.js')
  await startManagedVastPod(key, instance.id)
  await readyBefore(() => submissions === 3)
  assert.equal(await getOrProvisionComfyUIPod(key), endpoint)
  assert.equal(submissions, 3)
})

test('a confirmed rental is reused by render and publishes its URL only after readiness', async (t) => {
  const configId = createConfig('fixture-vast-api-key')
  const route = statusPath(configId)
  let rented = false
  let rentCalls = 0
  let destroyAllowed = false
  let comfyUp = true
  let readinessStarted = false
  const nodeResponse = Promise.withResolvers<Response>()
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/bundles/')) return Response.json({ offers: [offer] })
    if (url.endsWith('/users/current/')) return Response.json({ credit: 5 })
    if (url.endsWith('/asks/71/')) {
      rentCalls++
      rented = true
      return Response.json({ new_contract: instance.id })
    }
    if (url === `${baseUrl}/instances/901/` && init?.method === 'DELETE') {
      if (destroyAllowed) rented = false
      return Response.json({ success: destroyAllowed })
    }
    if (url.endsWith('/api/v1/instances/')) return Response.json({ instances: rented ? [instance] : [] })
    if (url === `${endpoint}/system_stats`) return new Response('', { status: comfyUp ? 200 : 503 })
    if (url.startsWith(`${endpoint}/object_info/`)) {
      readinessStarted = true
      return nodeResponse.promise.then(response => response.clone())
    }
    assert.fail(`Unexpected request: ${url}`)
  })

  const preflight = await (await settings.request(`${route}/preflight`)).json()
  assert.equal(preflight.data.offer.id, offer.id)
  assert.equal(rentCalls, 0)
  const start = () => settings.request(route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offer_id: offer.id }),
  })
  const [first, second] = await Promise.all([start(), start()])
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  const release = retainVastPod('fixture-vast-api-key')
  const sameRental = getOrProvisionComfyUIPod('fixture-vast-api-key')
  await readyBefore(() => readinessStarted)
  const warming = await (await settings.request(route)).json()
  assert.equal(warming.data.instanceId, instance.id)
  assert.equal(warming.data.phase, 'warming')
  assert.equal(warming.data.endpointUrl, undefined)
  assert.equal(rentCalls, 1)

  nodeResponse.resolve(Response.json(objectInfo))
  assert.equal(await sameRental, endpoint)
  const ready = await (await settings.request(route)).json()
  assert.equal(ready.data.endpointUrl, endpoint)
  assert.equal(ready.data.keepAlive, true)
  assert.equal(ready.data.busy, true)
  assert.equal((await settings.request(`${route}/901`, { method: 'DELETE' })).status, 400)
  release()

  comfyUp = false
  const unreachable = await (await settings.request(route)).json()
  assert.equal(unreachable.data.phase, 'warming')
  assert.equal(unreachable.data.endpointUrl, undefined)
  assert.equal((await settings.request(`${route}/901`, { method: 'DELETE' })).status, 400)
  assert.equal((await (await settings.request(route)).json()).data.instanceId, instance.id)

  destroyAllowed = true
  assert.equal((await settings.request(`${route}/901`, { method: 'DELETE' })).status, 200)
  assert.equal((await (await settings.request(route)).json()).data.phase, 'idle')
  await assert.rejects(getOrProvisionComfyUIPod('fixture-vast-api-key', {
    expectedInstanceId: instance.id,
  }), /tidak tersedia/)
  assert.equal(rentCalls, 1)
})

test('status rediscovers a saved pod without creating a rental', async (t) => {
  const apiKey = 'fixture-restart-api-key'
  const configId = createConfig(apiKey)
  const settingsKey = `vast_pod:${createHash('sha256').update(apiKey).digest('hex')}`
  db.insert(schema.appSettings).values({
    key: settingsKey, value: JSON.stringify({ instanceId: instance.id, keepAlive: true }),
    updatedAt: new Date().toISOString(),
  }).run()

  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    assert.notEqual(init?.method, 'PUT')
    if (url.endsWith('/api/v1/instances/')) return Response.json({ instances: [instance] })
    if (url.startsWith(`${endpoint}/object_info/`)) return Response.json(objectInfo)
    assert.fail(`Unexpected request: ${url}`)
  })

  const status = await (await settings.request(statusPath(configId))).json()
  assert.equal(status.data.phase, 'ready')
  assert.equal(status.data.endpointUrl, endpoint)
  assert.equal(status.data.keepAlive, true)
  assert.ok(db.select().from(schema.appSettings).where(eq(schema.appSettings.key, settingsKey)).get())
})

test('the managed balance endpoint returns account credit and distinguishes zero from missing credit', async (t) => {
  const route = statusPath(createConfig('fixture-balance-key'))
  let credit: string | number | undefined = '5.25'
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, `${baseUrl}/users/current/`)
    return Response.json({ credit, email: 'fixture@example.test' })
  })

  const balance = () => settings.request(`${route}/balance`)
  const response = await balance()
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual((await response.json()).data, { credit: 5.25 })
  credit = 0
  assert.deepEqual((await (await balance()).json()).data, { credit: 0 })
  credit = undefined
  assert.equal((await balance()).status, 400)
})

test('automatic completion waits for all three renders and supports stop or destroy', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const actions: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/v1/instances/')) return Response.json({ instances: [instance] })
    if (url.startsWith(`${endpoint}/object_info/`) || url === `${endpoint}/system_stats`) return Response.json(objectInfo)
    assert.equal(url, `${baseUrl}/instances/${instance.id}/`)
    if (init?.method === 'PUT') assert.deepEqual(JSON.parse(String(init.body)), { state: 'stopped' })
    actions.push(String(init?.method))
    return Response.json({ success: true })
  })

  for (const [action, method] of [['stop', 'PUT'], ['destroy', 'DELETE']]) {
    const apiKey = `fixture-completion-${action}`
    const route = statusPath(createConfig(apiKey))
    db.insert(schema.appSettings).values({
      key: `vast_pod:${createHash('sha256').update(apiKey).digest('hex')}`,
      value: JSON.stringify({ instanceId: instance.id, keepAlive: true }),
      updatedAt: new Date().toISOString(),
    }).run()
    assert.equal((await settings.request(`${route}/completion-action`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    })).status, 200)
    const status = await (await settings.request(route)).json()
    assert.equal(status.data.phase, 'ready')
    assert.equal(status.data.completionAction, action)
    actions.length = 0

    const finish = Array.from({ length: 3 }, () => retainVastPod(apiKey))
    finish[0](true)
    finish[1](true)
    t.mock.timers.tick(30_000)
    assert.deepEqual(actions, [])
    finish[2](true)
    t.mock.timers.tick(29_999)
    assert.deepEqual(actions, [])
    t.mock.timers.tick(1)
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.deepEqual(actions, [method])
  }
})

test('stopping a managed pod preserves the rental and blocks rendering until restart', async (t) => {
  const apiKey = 'fixture-stop-key'
  const route = statusPath(createConfig(apiKey))
  const settingsKey = `vast_pod:${createHash('sha256').update(apiKey).digest('hex')}`
  db.insert(schema.appSettings).values({
    key: settingsKey, value: JSON.stringify({ instanceId: instance.id, keepAlive: false }),
    updatedAt: new Date().toISOString(),
  }).run()

  let stopAllowed = false
  let stopCalls = 0
  let startAllowed = false
  let startCalls = 0
  let providerInstance = instance
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/v1/instances/')) return Response.json({ instances: [providerInstance] })
    if (url.startsWith(`${endpoint}/object_info/`) || url === `${endpoint}/system_stats`) return Response.json(objectInfo)
    assert.equal(url, `${baseUrl}/instances/${instance.id}/`)
    assert.equal(init?.method, 'PUT')
    if (String(init?.body) === JSON.stringify({ state: 'running' })) {
      startCalls++
      return Response.json({ success: startAllowed })
    }
    assert.deepEqual(JSON.parse(String(init?.body)), { state: 'stopped' })
    stopCalls++
    return Response.json({ success: stopAllowed })
  })

  const stop = () => settings.request(`${route}/${instance.id}/stop`, { method: 'POST' })
  const start = (id = instance.id) => settings.request(`${route}/${id}/start`, { method: 'POST' })
  const status = async () => (await (await settings.request(route)).json()).data
  const running = await status()
  assert.equal(running.phase, 'ready')
  assert.equal(running.runningHourlyRate, 0.31)
  assert.equal(running.stoppedHourlyRate, 0.02)
  assert.equal((await start()).status, 400)
  assert.equal(startCalls, 0)
  const release = retainVastPod(apiKey)
  assert.equal((await stop()).status, 400)
  assert.equal(stopCalls, 0)
  release()

  assert.equal((await stop()).status, 400)
  assert.equal((await status()).endpointUrl, endpoint)
  stopAllowed = true
  const accepted = await stop()
  assert.equal(accepted.status, 200)
  assert.equal((await accepted.json()).data.phase, 'stopping')
  assert.equal((await status()).phase, 'stopping')
  assert.equal((await status()).endpointUrl, undefined)
  assert.equal((await stop()).status, 200)
  assert.equal(stopCalls, 2)

  providerInstance = { ...instance, actual_status: 'exited', intended_status: 'stopped', instance: { totalHour: 0.02, diskHour: 0.02 } }
  const stopped = await status()
  assert.equal(stopped.phase, 'stopped')
  assert.equal(stopped.runningHourlyRate, 0.32)
  assert.equal(stopped.stoppedHourlyRate, 0.02)
  assert.equal(stopped.instanceId, instance.id)
  assert.deepEqual(JSON.parse(db.select().from(schema.appSettings)
    .where(eq(schema.appSettings.key, settingsKey)).get()!.value), { instanceId: instance.id, keepAlive: true })
  await assert.rejects(getOrProvisionComfyUIPod(apiKey), /nyalakan kembali/i)

  assert.equal((await start(instance.id + 1)).status, 400)
  assert.equal(startCalls, 0)
  assert.equal((await start()).status, 400)
  assert.equal((await status()).phase, 'stopped')
  startAllowed = true
  const restarted = await start()
  assert.equal(restarted.status, 200)
  const starting = (await restarted.json()).data
  assert.equal(starting.phase, 'starting')
  assert.equal(starting.instanceId, instance.id)
  assert.equal(starting.endpointUrl, undefined)
  assert.equal(startCalls, 2)

  providerInstance = instance
  assert.equal((await status()).endpointUrl, endpoint)
  assert.equal(await getOrProvisionComfyUIPod(apiKey), endpoint)
})

test('a readiness timeout preserves a manually prepared pod and auto-rent still cleans up', async (t) => {
  const previousTimeout = process.env.VAST_COMFY_READY_TIMEOUT_SECONDS
  process.env.VAST_COMFY_READY_TIMEOUT_SECONDS = '1'
  t.after(() => {
    if (previousTimeout === undefined) delete process.env.VAST_COMFY_READY_TIMEOUT_SECONDS
    else process.env.VAST_COMFY_READY_TIMEOUT_SECONDS = previousTimeout
  })

  const key = 'fixture-manual-timeout-key'
  const route = statusPath(createConfig(key))
  let rented = false
  let comfyReady = false
  let destroyCalls = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/bundles/')) return Response.json({ offers: [offer] })
    if (url.endsWith('/asks/71/')) {
      rented = true
      return Response.json({ new_contract: instance.id })
    }
    if (url.endsWith('/api/v1/instances/')) return Response.json({ instances: rented ? [instance] : [] })
    if (url.startsWith(`${endpoint}/object_info/`)) {
      return comfyReady ? Response.json(objectInfo) : new Response('', { status: 503 })
    }
    if (url.endsWith('/instances/901/') && init?.method === 'DELETE') {
      destroyCalls++
      rented = false
      return Response.json({ success: true })
    }
    assert.fail(`Unexpected request: ${url}`)
  })

  const begin = await settings.request(route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offer_id: offer.id }),
  })
  assert.equal(begin.status, 200)
  await assert.rejects(getOrProvisionComfyUIPod(key), /belum siap setelah 1s/)
  assert.equal(destroyCalls, 0)
  const warming = await (await settings.request(route)).json()
  assert.equal(warming.data.phase, 'warming')
  assert.equal(warming.data.instanceId, instance.id)
  assert.equal(warming.data.keepAlive, true)

  comfyReady = true
  const ready = await (await settings.request(route)).json()
  assert.equal(ready.data.phase, 'ready')
  assert.equal(ready.data.endpointUrl, endpoint)
  assert.equal((await settings.request(`${route}/901`, { method: 'DELETE' })).status, 200)
  assert.equal(destroyCalls, 1)

  comfyReady = false
  await assert.rejects(getOrProvisionComfyUIPod('fixture-auto-timeout-key'), /belum siap setelah 1s/)
  assert.equal(destroyCalls, 2)
})

test('batch hold keeps pod alive between sequential clips until batch ends', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const apiKey = 'fixture-batch-hold-key'
  const route = statusPath(createConfig(apiKey))
  db.insert(schema.appSettings).values({
    key: `vast_pod:${createHash('sha256').update(apiKey).digest('hex')}`,
    value: JSON.stringify({ instanceId: instance.id, keepAlive: true }),
    updatedAt: new Date().toISOString(),
  }).run()

  let destroyCalls = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/v1/instances/')) return Response.json({ instances: [instance] })
    if (url.startsWith(`${endpoint}/object_info/`) || url === `${endpoint}/system_stats`) return Response.json(objectInfo)
    if (url === `${baseUrl}/instances/${instance.id}/` && init?.method === 'DELETE') {
      destroyCalls++
      return Response.json({ success: true })
    }
    assert.fail(`Unexpected request: ${url} (${init?.method})`)
  })

  assert.equal((await settings.request(`${route}/completion-action`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'destroy' }),
  })).status, 200)
  assert.equal((await settings.request(route)).status, 200)

  assert.equal((await settings.request(`${route}/batch/start`, { method: 'POST' })).status, 200)

  // Clip 1 finishes, then 120s passes (e.g. background tab throttling) before Clip 2 starts.
  const finishClip1 = retainVastPod(apiKey)
  finishClip1(true)
  t.mock.timers.tick(120_000)
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(destroyCalls, 0)

  // Clip 2 runs and finishes while batch hold is still active.
  const finishClip2 = retainVastPod(apiKey)
  finishClip2(true)
  t.mock.timers.tick(30_000)
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(destroyCalls, 0)

  // Ending batch with completed=true schedules destroy after the 30s grace period.
  assert.equal((await settings.request(`${route}/batch/end`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ completed: true }),
  })).status, 200)
  t.mock.timers.tick(29_999)
  assert.equal(destroyCalls, 0)
  t.mock.timers.tick(1)
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(destroyCalls, 1)
})
