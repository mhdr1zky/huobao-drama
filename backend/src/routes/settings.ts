/**
 * 应用设置路由 — 全局配置的读写入口（当前：AI 内容语言）
 */
import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { getContentLanguage, setContentLanguage, getToursSeen, setToursSeen, getBannedWords, setBannedWords, CONTENT_LANGUAGES, type ContentLanguage } from '../services/app-settings.js'
import { addElevenLabsApiKeys, getElevenLabsSettings, listElevenLabsVoices, MAX_ELEVENLABS_KEYS, removeElevenLabsApiKey, setElevenLabsPrimaryKey, withElevenLabsKeys } from '../services/elevenlabs.js'
import { getGeminiTtsKey, setGeminiTtsKey } from '../services/gemini-tts.js'
import { checkLocalNetwork } from '../utils/network-check.js'
import { detectLanAccessInfo } from '../utils/lan-info.js'
import {
  checkVastAccount, searchBestGPUOffers, searchVastGpuChoices, listInstances, rentInstance, destroyInstance,
  isVastAutoRent, getManagedVastPodStatus, prepareManagedVastPod, startManagedVastPod, stopManagedVastPod, destroyManagedVastPod,
  hasActiveVastRender, setVastCompletionAction, beginVastBatch, endVastBatch,
} from '../services/vastai.js'
import { checkRunPodAccount, listRunPodPods, listRunPodGpuTypes, stopRunPod, terminateRunPod } from '../services/runpod.js'
import { PI_H3_PRESET } from '../services/comfyui-client.js'
import { checkBlenderSuite, setCustomBlenderBin } from '../utils/blender.js'
import { success, badRequest, serverError } from '../utils/response.js'

const app = new Hono()

function vastConfigKey(id: string) {
  const configId = Number(id)
  if (!Number.isSafeInteger(configId) || configId < 1) throw new Error('Konfigurasi Vast.ai tidak valid.')
  const config = db.select().from(schema.aiServiceConfigs)
    .where(eq(schema.aiServiceConfigs.id, configId)).get()
  if (config?.provider !== 'vastai' || config.serviceType !== 'video' || !isVastAutoRent(config.baseUrl) || !config.apiKey.trim()) {
    throw new Error('Pilih konfigurasi video Vast.ai Auto-Rent yang valid.')
  }
  return config.apiKey.trim()
}

function assertNoVastRender(apiKey: string, operation: 'menghapus' | 'menghentikan' = 'menghapus') {
  if (hasActiveVastRender(apiKey)) throw new Error(`Tunggu sampai render yang aktif selesai sebelum ${operation} pod.`)
}

const validElevenLabsKey = (key: unknown): key is string =>
  typeof key === 'string' && key.length <= 512 && !/[\r\n]/.test(key)

app.get('/elevenlabs', c => success(c, getElevenLabsSettings()))

app.get('/gemini-tts', c => success(c, { configured: Boolean(getGeminiTtsKey()) }))
app.put('/gemini-tts', async c => {
  const body = await c.req.json().catch(() => null)
  if (typeof body?.api_key !== 'string' || body.api_key.length > 512 || !/^[\x20-\x7e]*$/.test(body.api_key)) {
    return badRequest(c, 'API key Google AI Studio tidak valid.')
  }
  const key = body.api_key.trim()
  setGeminiTtsKey(key)
  return success(c, { configured: Boolean(key) })
})

app.get('/blender', async c => {
  const suite = await checkBlenderSuite(true)
  return success(c, { available: suite.available, version: suite.version, bin_path: suite.binPath })
})

app.put('/blender', async c => {
  const body = await c.req.json().catch(() => null)
  const binPath = typeof body?.bin_path === 'string' ? body.bin_path.trim() : ''
  setCustomBlenderBin(binPath || null)
  const suite = await checkBlenderSuite(true)
  if (binPath && !suite.available) {
    return badRequest(c, 'Path Blender tidak valid atau tidak dapat dijalankan.')
  }
  return success(c, { available: suite.available, version: suite.version, bin_path: suite.binPath })
})
app.put('/elevenlabs', async c => {
  const body = await c.req.json().catch(() => null)
  if (!validElevenLabsKey(body?.api_key)) {
    return badRequest(c, 'API key tidak valid.')
  }
  try {
    setElevenLabsPrimaryKey(body.api_key.trim())
    return success(c, getElevenLabsSettings())
  } catch {
    return serverError(c, 'API key ElevenLabs tidak dapat disimpan.')
  }
})
app.post('/elevenlabs', async c => {
  const body = await c.req.json().catch(() => null)
  const keys: unknown = body?.api_keys
  if (!Array.isArray(keys) || !keys.length || keys.length > MAX_ELEVENLABS_KEYS ||
      !keys.every(key => validElevenLabsKey(key) && key.trim())) {
    return badRequest(c, `Masukkan 1–${MAX_ELEVENLABS_KEYS} API key ElevenLabs yang valid.`)
  }
  try {
    if (!addElevenLabsApiKeys(keys.map(key => key.trim()))) {
      return badRequest(c, `Maksimal ${MAX_ELEVENLABS_KEYS} API key ElevenLabs dapat disimpan.`)
    }
    return success(c, getElevenLabsSettings())
  } catch {
    return serverError(c, 'API key ElevenLabs tidak dapat disimpan.')
  }
})
app.delete('/elevenlabs/keys/:id', c => {
  try {
    removeElevenLabsApiKey(c.req.param('id'))
    return success(c, getElevenLabsSettings())
  } catch {
    return serverError(c, 'API key ElevenLabs tidak dapat dihapus.')
  }
})
app.get('/elevenlabs/voices', async c => {
  try { return success(c, { voices: await withElevenLabsKeys(listElevenLabsVoices) }) }
  catch (error) { return badRequest(c, (error as Error).message) }
})

// GET /network-check — Diagnostik koneksi internet PC lokal
app.get('/network-check', async (c) => {
  const result = await checkLocalNetwork()
  return success(c, result)
})

// GET /lan-access — Informasi akses LAN / HP di jaringan Wi-Fi yang sama
app.get('/lan-access', async (c) => {
  const info = await detectLanAccessInfo(c.req.header('host'))
  return success(c, info)
})

app.get('/vastai/managed-capabilities', c => success(c, { piH3Rental: true }))

app.get('/vastai/managed/:configId', async (c) => {
  try {
    return success(c, await getManagedVastPodStatus(vastConfigKey(c.req.param('configId'))))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.put('/vastai/managed/:configId/completion-action', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const body = await c.req.json().catch(() => null)
    const action = body?.action
    if (action !== 'default' && action !== 'stop' && action !== 'destroy') return badRequest(c, 'Aksi otomatis tidak valid.')
    return success(c, setVastCompletionAction(apiKey, action))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.post('/vastai/managed/:configId/batch/start', (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    return success(c, beginVastBatch(apiKey))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.post('/vastai/managed/:configId/batch/end', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const body = await c.req.json().catch(() => null)
    const completed = body?.completed !== false
    return success(c, endVastBatch(apiKey, completed))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.get('/vastai/managed/:configId/balance', async (c) => {
  c.header('Cache-Control', 'no-store')
  try {
    const account = await checkVastAccount(vastConfigKey(c.req.param('configId')))
    if (!account.ok || account.credit == null) {
      return badRequest(c, account.error || 'Saldo akun Vast.ai tidak tersedia.')
    }
    return success(c, { credit: account.credit })
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.get('/vastai/managed/:configId/preflight', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const pod = await getManagedVastPodStatus(apiKey)
    if (pod.phase === 'destroying') throw new Error('Pod Vast.ai sedang dihapus.')
    if (pod.instanceId || pod.phase === 'renting') return success(c, { pod })
    const [account, gpuChoices] = await Promise.all([checkVastAccount(apiKey), searchVastGpuChoices(apiKey, 1)])
    if (!account.ok) throw new Error(account.error || 'Gagal memverifikasi akun Vast.ai.')
    return success(c, { pod, gpuChoices, offer: gpuChoices.find(choice => choice.offers.length)?.offers[0] ?? null, credit: account.credit })
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.post('/vastai/managed/:configId', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const body = await c.req.json().catch(() => null)
    const offerId = body?.offer_id
    if (!Number.isSafeInteger(offerId) || offerId < 1) return badRequest(c, 'Konfirmasi penawaran GPU sebelum menyewa.')
    const preset = body?.workflow_preset
    const keepAlive = body?.keep_alive
    if (preset !== undefined && preset !== PI_H3_PRESET) return badRequest(c, 'Preset pod tidak didukung.')
    if (keepAlive !== undefined && typeof keepAlive !== 'boolean') return badRequest(c, 'Pilihan masa aktif pod tidak valid.')
    return success(c, prepareManagedVastPod(apiKey, offerId, { preset, keepAlive }))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.post('/vastai/managed/:configId/:instanceId/start', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const instanceId = Number(c.req.param('instanceId'))
    if (!Number.isSafeInteger(instanceId) || instanceId < 1) return badRequest(c, 'ID pod Vast.ai tidak valid.')
    const body = await c.req.json().catch(() => null)
    const keepAlive = body?.keep_alive
    if (keepAlive !== undefined && typeof keepAlive !== 'boolean') return badRequest(c, 'Pilihan masa aktif pod tidak valid.')
    return success(c, await startManagedVastPod(apiKey, instanceId, { keepAlive }))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.post('/vastai/managed/:configId/:instanceId/stop', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const instanceId = Number(c.req.param('instanceId'))
    if (!Number.isSafeInteger(instanceId) || instanceId < 1) return badRequest(c, 'ID pod Vast.ai tidak valid.')
    assertNoVastRender(apiKey, 'menghentikan')
    return success(c, await stopManagedVastPod(apiKey, instanceId))
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

app.delete('/vastai/managed/:configId/:instanceId', async (c) => {
  try {
    const apiKey = vastConfigKey(c.req.param('configId'))
    const instanceId = Number(c.req.param('instanceId'))
    if (!Number.isSafeInteger(instanceId) || instanceId < 1) return badRequest(c, 'ID pod Vast.ai tidak valid.')
    assertNoVastRender(apiKey)
    await destroyManagedVastPod(apiKey, instanceId)
    return success(c, { destroyed: true, instanceId })
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

// POST /vastai/check — Periksa saldo akun & koneksi Vast.ai
app.post('/vastai/check', async (c) => {
  const body = await c.req.json().catch(() => null)
  const apiKey = body?.api_key
  if (!apiKey) return badRequest(c, 'API Key Vast.ai diperlukan')
  const info = await checkVastAccount(apiKey)
  return success(c, info)
})

// POST /vastai/offers — Cari penawaran GPU terbaik
app.post('/vastai/offers', async (c) => {
  const body = await c.req.json().catch(() => null)
  const apiKey = body?.api_key
  const maxBudget = Number(body?.max_budget || 1.2)
  if (!apiKey) return badRequest(c, 'API Key Vast.ai diperlukan')
  const offers = await searchBestGPUOffers(apiKey, maxBudget)
  return success(c, { offers })
})

// POST /vastai/preflight — Cek pod aktif atau ambil rincian penawaran GPU terbaik + saldo akun
app.post('/vastai/preflight', async (c) => {
  const body = await c.req.json().catch(() => null)
  const apiKey = body?.api_key
  const maxBudget = Number(body?.max_budget || 1.2)
  if (!apiKey) return badRequest(c, 'API Key Vast.ai diperlukan')

  const account = await checkVastAccount(apiKey)
  if (!account.ok) {
    return badRequest(c, account.error || 'Gagal memverifikasi akun Vast.ai')
  }

  const instances = await listInstances(apiKey)
  const activeRunning = instances.find(i => i.actual_status === 'running')
  if (activeRunning) {
    return success(c, {
      alreadyRunning: true,
      instance: {
        id: activeRunning.id,
        gpu_name: activeRunning.gpu_name,
        dph_total: activeRunning.dph_total,
        public_ipaddr: activeRunning.public_ipaddr,
        ssh_host: activeRunning.ssh_host,
      },
      credit: account.credit,
      email: account.email,
    })
  }

  const offers = await searchBestGPUOffers(apiKey, maxBudget)
  const bestOffer = offers[0] || null

  return success(c, {
    alreadyRunning: false,
    offer: bestOffer,
    credit: account.credit,
    email: account.email,
  })
})

// GET /vastai/instances — List semua instance aktif milik akun
app.get('/vastai/instances', async (c) => {
  const apiKey = c.req.query('api_key')
  if (!apiKey) return badRequest(c, 'api_key query param diperlukan')
  const instances = await listInstances(apiKey)
  return success(c, { instances })
})

// POST /vastai/rent — Sewa GPU instance dari offer ID yang dipilih
app.post('/vastai/rent', async (c) => {
  const body = await c.req.json().catch(() => null)
  const { api_key: apiKey, offer_id: offerId, image, disk_gb: diskGb } = body ?? {}
  if (!apiKey || !offerId) return badRequest(c, 'api_key dan offer_id diperlukan')
  try {
    const result = await rentInstance(apiKey, Number(offerId), {
      image: image ?? undefined,
      diskGb: diskGb ? Number(diskGb) : undefined,
      runtype: 'ssh',
    })
    return success(c, result)
  } catch (err: any) {
    return badRequest(c, err.message)
  }
})

// DELETE /vastai/instances/:id — Hancurkan instance
app.delete('/vastai/instances/:id', async (c) => {
  const apiKey = c.req.query('api_key')
  const instanceId = Number(c.req.param('id'))
  if (!apiKey) return badRequest(c, 'api_key query param diperlukan')
  if (!instanceId) return badRequest(c, 'Instance ID tidak valid')
  try {
    assertNoVastRender(apiKey.trim())
    const pod = await getManagedVastPodStatus(apiKey)
    if (pod.instanceId === instanceId) await destroyManagedVastPod(apiKey, instanceId)
    else if (!(await destroyInstance(apiKey, instanceId))) return badRequest(c, 'Vast.ai belum mengonfirmasi penghapusan pod.')
    return success(c, { destroyed: true, instanceId })
  } catch (error) {
    return badRequest(c, (error as Error).message)
  }
})

// POST /runpod/check — Periksa saldo akun & user info RunPod
app.post('/runpod/check', async (c) => {
  const body = await c.req.json().catch(() => null)
  const apiKey = body?.api_key
  if (!apiKey) return badRequest(c, 'API Key RunPod diperlukan')
  const info = await checkRunPodAccount(apiKey)
  return success(c, info)
})

// GET /runpod/pods — List semua pod aktif di akun RunPod
app.get('/runpod/pods', async (c) => {
  const apiKey = c.req.query('api_key')
  if (!apiKey) return badRequest(c, 'api_key query param diperlukan')
  try {
    const pods = await listRunPodPods(apiKey)
    return success(c, { pods })
  } catch (err: any) {
    return badRequest(c, err.message)
  }
})

// GET /runpod/gpus — List GPU types & harga di RunPod
app.get('/runpod/gpus', async (c) => {
  const apiKey = c.req.query('api_key')
  if (!apiKey) return badRequest(c, 'api_key query param diperlukan')
  try {
    const gpus = await listRunPodGpuTypes(apiKey)
    return success(c, { gpus })
  } catch (err: any) {
    return badRequest(c, err.message)
  }
})

// POST /runpod/pods/:id/stop — Hentikan Pod RunPod
app.post('/runpod/pods/:id/stop', async (c) => {
  const body = await c.req.json().catch(() => null)
  const apiKey = body?.api_key
  const podId = c.req.param('id')
  if (!apiKey || !podId) return badRequest(c, 'api_key dan podId diperlukan')
  const ok = await stopRunPod(apiKey, podId)
  return success(c, { success: ok, podId })
})

// DELETE /runpod/pods/:id — Hapus / Terminate Pod RunPod
app.delete('/runpod/pods/:id', async (c) => {
  const apiKey = c.req.query('api_key')
  const podId = c.req.param('id')
  if (!apiKey || !podId) return badRequest(c, 'api_key dan podId diperlukan')
  const ok = await terminateRunPod(apiKey, podId)
  return success(c, { destroyed: ok, podId })
})

// GET /content-language — 当前 AI 内容语言
app.get('/content-language', async (c) => {
  return success(c, { language: await getContentLanguage() })
})

// PUT /content-language — 设置 AI 内容语言（body: { language: 'zh'|'en'|'ja'|'ko' }）
app.put('/content-language', async (c) => {
  const body = await c.req.json().catch(() => null)
  const language = body?.language
  if (!(CONTENT_LANGUAGES as readonly string[]).includes(language)) {
    return badRequest(c, `language 必须是 ${CONTENT_LANGUAGES.join(' / ')} 之一`)
  }
  const saved = await setContentLanguage(language as ContentLanguage)
  return success(c, { language: saved })
})

// GET /tours-seen — 已看过的引导漫游 id 列表
app.get('/tours-seen', async (c) => {
  return success(c, { seen: await getToursSeen() })
})

// PUT /tours-seen — 写入已看过的引导漫游 id 列表（body: { seen: string[] }）
app.put('/tours-seen', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!Array.isArray(body?.seen) || !body.seen.every((v: unknown) => typeof v === 'string')) {
    return badRequest(c, 'seen 必须是字符串数组')
  }
  return success(c, { seen: await setToursSeen(body.seen) })
})

// GET /banned-words — AI 改写屏蔽词 [{ word, replace }]
app.get('/banned-words', async (c) => success(c, { words: getBannedWords() }))

// PUT /banned-words — 覆盖保存（body: { words: [{ word, replace? }] }）
app.put('/banned-words', async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!Array.isArray(body?.words)) return badRequest(c, 'words 必须是数组')
  return success(c, { words: setBannedWords(body.words) })
})

export default app
