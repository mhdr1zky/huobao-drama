import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { now } from '../utils/response.js'
import { logTaskError, logTaskProgress, logTaskSuccess, logTaskWarn } from '../utils/task-logger.js'
import { inspectComfyNodes, PI_H3_PRESET, submitH3Warmup } from './comfyui-client.js'

// ─── Vast.ai Dashboard API base ───────────────────────────────────────────────
const VAST_API_BASE = 'https://console.vast.ai/api/v0'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface VastAccountInfo {
  ok: boolean
  email?: string
  credit?: number
  error?: string
}

export interface VastOffer {
  id: number
  gpu_name: string
  num_gpus: number
  dph_total: number
  inet_down: number
  inet_up: number
  reliability: number
  geolocation?: string
  direct_port_count: number
  public_ipaddr?: string
  inet_down_cost: number | null
  inet_up_cost: number | null
  estimated_cost: number | null
}

export interface VastInstance {
  id: number
  actual_status: string
  intended_status?: string
  status_msg?: string
  public_ipaddr?: string
  ssh_host?: string
  ssh_port?: number
  direct_port_start?: number
  direct_port_end?: number
  ports?: Record<string, any>
  gpu_name: string
  dph_total: number
  storage_total_cost?: number
  search?: { totalHour?: number; diskHour?: number }
  instance?: { totalHour?: number; diskHour?: number }
  image?: string
}

type PodPhase = 'idle' | 'renting' | 'starting' | 'warming' | 'ready' | 'failed' | 'stopping' | 'stopped' | 'destroying'
export type VastCompletionAction = 'default' | 'stop' | 'destroy'

class ComfyReadinessTimeout extends Error {}

interface ManagedPod {
  key: string
  preset?: typeof PI_H3_PRESET
  instanceId?: number
  keepAlive: boolean
  phase: PodPhase
  instance?: VastInstance
  error?: string
  preparation?: Promise<string>
  controller?: AbortController
  idleTimer?: NodeJS.Timeout
  renders: number
  batchActive?: boolean
  batchTimeoutTimer?: NodeJS.Timeout
  completionAction: VastCompletionAction
  completionTimer?: NodeJS.Timeout
  renderFailed?: boolean
  destroying?: boolean
  startPending?: boolean
  stopPending?: boolean
  warmupController?: AbortController
}

const managedPods = new Map<string, ManagedPod>()

export function isVastAutoRent(baseUrl?: string | null): boolean {
  if (!baseUrl) return true
  try { return new URL(baseUrl).hostname === 'console.vast.ai' } catch { return false }
}

function managedPod(apiKey: string): ManagedPod {
  const key = `vast_pod:${createHash('sha256').update(apiKey.trim()).digest('hex')}`
  const cached = managedPods.get(key)
  if (cached) return cached
  const row = db.select({ value: schema.appSettings.value }).from(schema.appSettings)
    .where(eq(schema.appSettings.key, key)).get()
  const saved: { instanceId?: number; keepAlive?: boolean; preset?: typeof PI_H3_PRESET } = row ? JSON.parse(row.value) : {}
  const preference = db.select({ value: schema.appSettings.value }).from(schema.appSettings)
    .where(eq(schema.appSettings.key, `${key}:completion_action`)).get()?.value
  const pod: ManagedPod = {
    key, instanceId: saved.instanceId, keepAlive: Boolean(saved.keepAlive), preset: saved.preset,
    phase: saved.instanceId ? 'starting' : 'idle', renders: 0,
    completionAction: preference === 'stop' || preference === 'destroy' ? preference : 'default',
  }
  managedPods.set(key, pod)
  return pod
}

function saveManagedPod(pod: ManagedPod) {
  if (!pod.instanceId) {
    db.delete(schema.appSettings).where(eq(schema.appSettings.key, pod.key)).run()
    return
  }
  const value = JSON.stringify({ instanceId: pod.instanceId, keepAlive: pod.keepAlive, preset: pod.preset })
  const updatedAt = now()
  db.insert(schema.appSettings).values({ key: pod.key, value, updatedAt })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedAt } }).run()
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

function timeoutMsFromSeconds(value: string | undefined, fallbackSeconds: number): number {
  const seconds = Number(value)
  return (Number.isSafeInteger(seconds) && seconds > 0 ? seconds : fallbackSeconds) * 1_000
}

async function vastGet<T = any>(apiKey: string, path: string): Promise<T> {
  const res = await fetch(`${VAST_API_BASE}${path}`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`Vast.ai GET ${path} → HTTP ${res.status}`)
  return res.json()
}

async function vastRequest<T = any>(apiKey: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${VAST_API_BASE}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Vast.ai ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * Periksa akun & saldo Vast.ai menggunakan API key dashboard.
 * Endpoint: GET /api/v0/users/current/
 */
export async function checkVastAccount(apiKey: string): Promise<VastAccountInfo> {
  try {
    const data = await vastGet(apiKey, '/users/current/')
    const credit = typeof data.credit === 'number' ||
      (typeof data.credit === 'string' && data.credit.trim()) ? Number(data.credit) : undefined
    return {
      ok: true,
      email: data.email ?? data.username,
      credit: Number.isFinite(credit) ? credit : undefined,
    }
  } catch (err: any) {
    return { ok: false, error: err.message ?? 'Failed to connect to Vast.ai' }
  }
}

/**
 * Cari penawaran GPU terbaik dari marketplace Vast.ai.
 * Endpoint: GET /api/v0/bundles/?q=<json_filter>
 *
 * Field yang dipakai API nyata:
 *  - reliability2 (bukan reliability)
 *  - dph_total, inet_down, inet_up, direct_port_count, gpu_name
 */
const VAST_MIN_DISK_GB = 150
const VAST_PREFERRED_TRANSFER_RATE = 0.003
const VAST_GPU_MODELS = ['RTX 5090', 'RTX 4090', 'RTX 4090 D', 'RTX 6000 Ada'] as const

type VastGpuModel = typeof VAST_GPU_MODELS[number]

function transferRate(rate: unknown): number | null {
  return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0 ? rate : null
}

export async function searchBestGPUOffers(
  apiKey: string,
  maxDph = 1.2,
  gpu: VastGpuModel | readonly VastGpuModel[] = VAST_GPU_MODELS[0],
  offerId?: number,
): Promise<VastOffer[]> {
  try {
    const diskGb = Math.max(VAST_MIN_DISK_GB, Number(process.env.VAST_DISK_GB) || 0)
    const query = {
      rentable: { eq: true },
      num_gpus: { eq: 1 },
      verified: { eq: true },
      cpu_ram: { gte: 40_000 },
      disk_space: { gte: diskGb },
      allocated_storage: diskGb,
      reliability2: { gte: 0.98 },
      inet_down: { gte: 1_000 },
      cuda_max_good: { gte: 13 },
      inet_up: { gte: 50 },
      direct_port_count: { gte: 1 },
      dph_total: { lte: maxDph },
      order: [['dph_total', 'asc'], ['inet_down_cost', 'asc'], ['inet_up_cost', 'asc']],
      gpu_name: typeof gpu === 'string' ? { eq: gpu } : { in: gpu },
      ...(offerId === undefined ? {} : { ask_contract_id: { eq: offerId } }),
    }

    async function fetchOffers(filters: object): Promise<any[]> {
      const data = await vastGet<any>(apiKey, `/bundles/?q=${encodeURIComponent(JSON.stringify({ ...query, ...filters }))}`)
      return Array.isArray(data.offers) ? data.offers : []
    }

    const preferred = offerId === undefined ? await fetchOffers({
      inet_down_cost: { lt: VAST_PREFERRED_TRANSFER_RATE },
      inet_up_cost: { lt: VAST_PREFERRED_TRANSFER_RATE },
    }) : []
    const raw = preferred.length >= 10 ? preferred : [
      ...new Map([...await fetchOffers({}), ...preferred].map(o => [o?.id, o])).values(),
    ]

    const offers: VastOffer[] = raw.filter(o => Number.isFinite(o?.dph_total)).map(o => {
      const downloadRate = transferRate(o.inet_down_cost)
      const uploadRate = transferRate(o.inet_up_cost)

      return {
        id: o.id,
        gpu_name: o.gpu_name,
        num_gpus: o.num_gpus,
        dph_total: o.dph_total,
        inet_down: Math.round(o.inet_down),
        inet_up: Math.round(o.inet_up),
        reliability: o.reliability2 ?? o.reliability ?? 0.9,
        geolocation: o.geolocation,
        direct_port_count: o.direct_port_count,
        public_ipaddr: o.public_ipaddr,
        inet_down_cost: downloadRate,
        inet_up_cost: uploadRate,
        // Bandingkan 1 jam sewa, 1 GB unduhan, dan 1 GB unggahan.
        estimated_cost: downloadRate === null || uploadRate === null
          ? null
          : o.dph_total + downloadRate + uploadRate,
      }
    })

    const hasPreferredRates = (offer: VastOffer) =>
      (offer.inet_down_cost ?? Infinity) < VAST_PREFERRED_TRANSFER_RATE
      && (offer.inet_up_cost ?? Infinity) < VAST_PREFERRED_TRANSFER_RATE

    offers.sort((a, b) =>
      Number(hasPreferredRates(b)) - Number(hasPreferredRates(a))
      || (a.estimated_cost ?? Infinity) - (b.estimated_cost ?? Infinity)
      || a.dph_total - b.dph_total
      || b.reliability - a.reliability
      || a.id - b.id)
    return offers.slice(0, 10)
  } catch (e: any) {
    logTaskError('VastAI', 'search-offers-failed', { error: e.message })
    return []
  }
}

const instanceListRequests = new Map<string, Promise<VastInstance[]>>()

async function fetchInstanceList(apiKey: string): Promise<VastInstance[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://console.vast.ai/api/v1/instances/', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 429 && attempt < 2) {
      const retryAfter = res.headers.get('Retry-After')
      const retryMs = retryAfter && /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Date.parse(retryAfter ?? '') - Date.now()
      const waitMs = Math.max(2_000 * 2 ** attempt, Number.isNaN(retryMs) ? 0 : retryMs)
      if (waitMs <= 30_000) {
        await res.body?.cancel().catch(() => {})
        await delay(waitMs)
        continue
      }
    }
    if (!res.ok) throw new Error(`Vast.ai GET /api/v1/instances/ → HTTP ${res.status}`)
    const data = await res.json()
    if (!Array.isArray(data.instances)) throw new Error('Respons daftar instance Vast.ai tidak valid')
    return data.instances
  }
}

export async function listInstances(apiKey: string, strict = false): Promise<VastInstance[]> {
  const key = apiKey.trim()
  let request = instanceListRequests.get(key)
  if (!request) {
    request = fetchInstanceList(key).finally(() => instanceListRequests.delete(key))
    instanceListRequests.set(key, request)
  }
  try {
    return await request
  } catch (err: any) {
    logTaskError('VastAI', 'list-instances-failed', { error: err.message })
    if (strict) throw err
    return []
  }
}

/**
 * Sewa satu GPU dari offer yang sudah dipilih.
 * Endpoint: PUT /api/v0/asks/{offer_id}/
 *
 * Rentals Vast.ai tidak perlu Docker Compose atau ComfyUI;
 * aplikasi hanya butuh akses SSH atau port terbuka untuk memanggil API.
 * Image default: pytorch dengan CUDA – bisa diganti sesuai kebutuhan.
 */
function h3Onstart(preset?: typeof PI_H3_PRESET) {
  const piH3 = preset === PI_H3_PRESET
  return [
    '#!/bin/bash',
    '(exec > >(tee -a /root/huobao-setup.log) 2>&1',
    'C=""; for d in /workspace/ComfyUI /opt/ComfyUI /opt/workspace-internal/ComfyUI /root/ComfyUI /app/ComfyUI; do [ -d "$d/custom_nodes" ] && C="$d" && break; done',
    'if [ -z "$C" ]; then C=$(dirname "$(find / -maxdepth 4 -name "main.py" -path "*ComfyUI*" 2>/dev/null | head -n1)"); fi',
    'echo "[huobao] ComfyUI dir: $C"',
    '[ -z "$C" ] || [ ! -d "$C" ] && exit 1',
    'PY=$(command -v python3 || echo /venv/main/bin/python)',
    '[ -x /venv/main/bin/python ] && PY=/venv/main/bin/python',
    'echo "[huobao] Python: $PY"',
    'cd "$C/custom_nodes" || exit 0',
    'for r in kijai/ComfyUI-KJNodes Kosinkadink/ComfyUI-VideoHelperSuite T8mars/comfyui-minimax-h3-audio-T8 alisson-anjos/ComfyUI-Molmo2-H3; do',
    '  d=$(basename "$r"); [ -d "$d" ] || git clone -q --depth 1 "https://github.com/$r"',
    'done',
    ...(piH3 ? [
      'PIFLOW_COMMIT=4355cc47944e3dbfb175d5f4be3f5af0cfdc08f1',
      'if [ ! -d ComfyUI-piFlow ]; then git init -q ComfyUI-piFlow || exit 1; fi',
      'if [ "$(git -C ComfyUI-piFlow rev-parse HEAD 2>/dev/null)" != "$PIFLOW_COMMIT" ]; then',
      '  git -C ComfyUI-piFlow fetch -q --depth 1 https://github.com/Lakonik/ComfyUI-piFlow "$PIFLOW_COMMIT" && git -C ComfyUI-piFlow checkout -q FETCH_HEAD || exit 1',
      'fi',
    ] : []),
    'for d in ComfyUI-KJNodes ComfyUI-VideoHelperSuite comfyui-minimax-h3-audio-T8; do',
    '  [ -f "$d/requirements.txt" ] && "$PY" -m pip install -q --root-user-action=ignore -r "$d/requirements.txt"',
    'done',
    '"$PY" -m pip install -q --root-user-action=ignore --no-deps molmo_utils accelerate==1.16.0 || exit 1',
    ...(piH3 ? [
      '"$PY" -m pip install -q --root-user-action=ignore -r ComfyUI-Molmo2-H3/requirements-molmo.txt || exit 1',
    ] : []),
    'M="$C/models"; H="https://huggingface.co"',
    'mkdir -p "$M/diffusion_models" "$M/loras" "$M/vae" "$M/text_encoders/Molmo2-8B-Minimax-H3/projections" "$M/text_encoders/Molmo2-8B-Minimax-H3/quantization"',
    'dl() {',
    '  [ -s "$1" ] && [ ! -e "$1.aria2" ] && return 0',
    '  echo "[huobao] Downloading $(basename "$1")"',
    '  if command -v aria2c >/dev/null 2>&1; then',
    '    aria2c -q -c -x 16 -s 16 -k 16M --file-allocation=none --auto-file-renaming=false -d "$(dirname "$1")" -o "$(basename "$1").part" "$2" || return 1',
    '  else',
    '    curl -sfL --retry 3 -o "$1.part" "$2" || return 1',
    '  fi',
    '  mv -f "$1.part" "$1"',
    '}',
    'pids=()',
    ...(piH3 ? [
      'dl "$M/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors" "$H/Comfy-Org/MiniMax-H3/resolve/main/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors" &',
      'pids+=("$!")',
      'dl "$M/loras/pi_h3_2step_adapter.safetensors" "$H/Lakonik/pi-H3/resolve/main/pi_h3_2step_adapter/diffusion_pytorch_model.safetensors" &',
      'pids+=("$!")',
    ] : [
      'dl "$M/diffusion_models/PRISM_DMAD_PDMD_int8.safetensors" "$H/Woovee/h3-prism-dmad-pdmd-runpod/resolve/main/diffusion_models/PRISM_DMAD_PDMD_int8.safetensors" &',
      'pids+=("$!")',
    ]),
    'dl "$M/loras/h3-realism-people-t2v-i2v-r2v.safetensors" "$H/fal/MiniMax-H3-Realism-People-LoRA/resolve/main/h3-realism-people-t2v-i2v-r2v.safetensors" &',
    'pids+=("$!")',
    'dl "$M/vae/minimax_h3_video_vae_int8_convrot.safetensors" "$H/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_video_vae_int8_convrot.safetensors" &',
    'pids+=("$!")',
    'dl "$M/vae/minimax_h3_audio_vae_fp32.safetensors" "$H/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_audio_vae_fp32.safetensors" &',
    'pids+=("$!")',
    'MO="$M/text_encoders/Molmo2-8B-Minimax-H3"',
    'for f in molmo2_8b_int8_convrot.safetensors projections/molmo2-8b-h3-tap24-phaseb-pilot.safetensors config.json configuration_molmo2.py convrot_config.json convrot_runtime.py generation_config.json image_processing_molmo2.py merges.txt modeling_molmo2.py preprocessor_config.json processing_molmo2.py processor_config.json special_tokens_map.json tokenizer.json tokenizer_config.json vocab.json added_tokens.json chat_template.jinja video_preprocessor_config.json video_processing_molmo2.py quantization/convrot_runtime.py; do',
    '  dl "$MO/$f" "$H/Alissonerdx/Molmo2-8B-Minimax-H3/resolve/main/$f" &',
    '  pids+=("$!")',
    'done',
    'download_failed=0',
    'for pid in "${pids[@]}"; do wait "$pid" || download_failed=1; done',
    'if [ "$download_failed" = 1 ]; then echo "[huobao] H3 model download failed"; exit 1; fi',
    ...(piH3 ? [
      '[ "$(stat -c %s "$M/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors")" = 20970379616 ] || { echo "[huobao] Invalid pi-H3 UNet size"; exit 1; }',
      '[ "$(stat -c %s "$M/loras/pi_h3_2step_adapter.safetensors")" = 503383808 ] || { echo "[huobao] Invalid pi-H3 adapter size"; exit 1; }',
    ] : []),
    'echo "[huobao] H3 model downloads complete"',
    'if command -v supervisorctl >/dev/null 2>&1 && supervisorctl status comfyui >/dev/null 2>&1; then',
    '  supervisorctl restart comfyui || true',
    'else',
    '  pkill -f "main.py.*8188" || true',
    '  nohup "$PY" "$C/main.py" --listen 0.0.0.0 --port 8188 > /root/comfyui.log 2>&1 &',
    'fi',
    'touch /tmp/.huobao_h3_ready',
    ') &',
  ].join('\n')
}

async function attachRentalSshKey(apiKey: string, instanceId: number): Promise<void> {
  const configuredPath = process.env.VAST_SSH_PUBLIC_KEY_PATH?.trim()
  const keyPath = configuredPath || join(homedir(), '.ssh', 'id_ed25519.pub')
  let sshKey: string
  try {
    const contents = (await readFile(keyPath, 'utf8')).trim()
    const match = /^((?:ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521))[ \t]+[A-Za-z0-9+/]+={0,2})(?:[ \t]+[^\r\n]*)?$/.exec(contents)
    if (!match) {
      logTaskWarn('VastAI', 'ssh-public-key-invalid', { instanceId })
      return
    }
    sshKey = match[1]
  } catch (error) {
    logTaskWarn('VastAI', 'ssh-public-key-unavailable', {
      instanceId,
      source: configuredPath ? 'VAST_SSH_PUBLIC_KEY_PATH' : 'default-ed25519-public-key',
      code: (error as NodeJS.ErrnoException).code,
    })
    return
  }

  try {
    const result = await vastRequest<{ success?: boolean }>(apiKey, 'POST', `/instances/${instanceId}/ssh`, {
      ssh_key: sshKey,
    })
    if (!result?.success) {
      logTaskWarn('VastAI', 'ssh-key-attach-rejected', { instanceId })
      return
    }
    logTaskSuccess('VastAI', 'ssh-key-attached', { instanceId })
  } catch (error) {
    const status = error instanceof Error ? /→ HTTP (\d{3})/.exec(error.message)?.[1] : undefined
    logTaskWarn('VastAI', 'ssh-key-attach-failed', { instanceId, status })
  }
}

export async function rentInstance(
  apiKey: string,
  offerId: number,
  opts: {
    image?: string
    diskGb?: number
    runtype?: 'ssh' | 'jupyter' | 'args'
    env?: Record<string, string>
    onstart?: string
    preset?: typeof PI_H3_PRESET
    onRented?: (instanceId: number) => void
  } = {},
): Promise<{ instanceId: number; instanceApiKey?: string }> {
  const payload: Record<string, unknown> = {
    image: opts.image ?? (process.env.VAST_IMAGE || 'vastai/comfy:v0.46.0-cuda-12.9-py312'),
    disk: Math.max(VAST_MIN_DISK_GB, opts.diskGb ?? (Number(process.env.VAST_DISK_GB) || 0)),
    runtype: opts.runtype ?? 'ssh',
    target_state: 'running',
    env: opts.env && Object.keys(opts.env).length
      ? opts.env
      : {
          '-p 8188:8188': '1',
          PORTAL_CONFIG: 'localhost:8188:8188:/:ComfyUI',
          COMFYUI_ARGS: '--listen 0.0.0.0 --port 8188',
        },
  }
  const onstartScript = opts.onstart ?? process.env.VAST_ONSTART ?? h3Onstart(opts.preset)
  if (onstartScript) payload.onstart = onstartScript

  const data = await vastRequest<any>(apiKey, 'PUT', `/asks/${offerId}/`, payload)

  if (!data?.new_contract) {
    throw new Error(`Vast.ai tidak mengembalikan ID kontrak. Response: ${JSON.stringify(data).slice(0, 200)}`)
  }

  opts.onRented?.(data.new_contract)
  if (payload.runtype === 'ssh') {
    await attachRentalSshKey(apiKey, data.new_contract)
  }
  return { instanceId: data.new_contract, instanceApiKey: data.instance_api_key }
}

/** Delete a rental and report the result confirmed by Vast.ai. */
export async function destroyInstance(apiKey: string, instanceId: number): Promise<boolean> {
  try {
    logTaskProgress('VastAI', 'destroy-instance', { instanceId })
    const result = await vastRequest<{ success?: boolean }>(apiKey, 'DELETE', `/instances/${instanceId}/`)
    if (!result?.success) throw new Error('Vast.ai belum mengonfirmasi penghapusan pod')
    logTaskSuccess('VastAI', 'instance-destroyed', { instanceId })
    return true
  } catch (error) {
    logTaskError('VastAI', 'destroy-instance-failed', { instanceId, error: (error as Error).message })
    return false
  }
}

export const destroyPod = destroyInstance

export async function waitForRunning(
  apiKey: string,
  instanceId: number,
  timeoutMs = timeoutMsFromSeconds(process.env.VAST_INSTANCE_START_TIMEOUT_SECONDS, 1_200),
  signal?: AbortSignal,
  onStatus?: (instance: VastInstance) => void,
  resuming = false,
): Promise<VastInstance> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    signal?.throwIfAborted()
    const instances = await listInstances(apiKey)
    signal?.throwIfAborted()
    const instance = instances.find(item => item.id === instanceId)
    if (instance) {
      onStatus?.(instance)
      logTaskProgress('VastAI', 'poll-instance-status', {
        instanceId, actual_status: instance.actual_status, intended_status: instance.intended_status,
      })
      if (instance.actual_status === 'running') return instance
      const awaitingResume = resuming && Date.now() - start < 30_000
      if (instance.actual_status === 'error' || (!awaitingResume &&
        (instance.intended_status === 'stopped' || instance.actual_status === 'exited'))) {
        throw new Error(`Pod Vast.ai #${instanceId} gagal startup (${instance.actual_status})`)
      }
    }
    await delay(8_000, undefined, { signal })
  }
  throw new Error(`Timeout (${timeoutMs / 1000}s) menunggu instance Vast.ai ${instanceId} running`)
}

function validHourlyRate(rate: number | undefined) {
  return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0 ? rate : undefined
}

function podStatus(pod: ManagedPod) {
  const instance = pod.instance
  const running = instance?.actual_status === 'running'
  return {
    phase: pod.destroying ? 'destroying' as const : pod.stopPending ? 'stopping' as const : pod.phase,
    instanceId: pod.instanceId,
    gpuName: pod.instance?.gpu_name,
    hourlyRate: pod.instance?.dph_total,
    runningHourlyRate: (running ? validHourlyRate(instance?.instance?.totalHour) : undefined)
      ?? validHourlyRate(instance?.search?.totalHour)
      ?? (running ? validHourlyRate(instance?.dph_total) : undefined),
    stoppedHourlyRate: validHourlyRate(instance?.instance?.diskHour)
      ?? validHourlyRate(instance?.storage_total_cost)
      ?? validHourlyRate(instance?.search?.diskHour),
    providerStatus: pod.instance?.actual_status,
    endpointUrl: !pod.destroying && !pod.stopPending && pod.phase === 'ready' && pod.instance ? buildInstanceEndpoint(pod.instance) : undefined,
    keepAlive: pod.keepAlive,
    busy: pod.renders > 0,
    preparing: Boolean(pod.preparation),
    completionAction: pod.completionAction,
    error: pod.error,
  }
}

export async function getManagedVastPodStatus(apiKey: string) {
  const pod = managedPod(apiKey)
  const instanceId = pod.instanceId
  const phase = pod.phase
  if (!instanceId || pod.preparation || pod.destroying || pod.startPending || pod.stopPending) return podStatus(pod)

  const instance = (await listInstances(apiKey, true)).find(item => item.id === instanceId)
  if (pod.instanceId !== instanceId || pod.phase !== phase || pod.preparation || pod.destroying || pod.startPending || pod.stopPending) {
    return podStatus(pod)
  }
  if (!instance) {
    clearManagedPod(pod)
    return podStatus(pod)
  }
  pod.instance = instance
  const stoppedPhase = getStoppedPhase(instance)
  if (stoppedPhase) {
    resetH3Warmup(pod)
    pod.phase = stoppedPhase
    resetIdleTimer(apiKey, pod)
    return podStatus(pod)
  }
  if (pod.phase === 'stopping') return podStatus(pod)
  if (instance.actual_status === 'running') {
    const previousPhase = pod.phase
    const endpoint = buildInstanceEndpoint(instance)
    const ready = previousPhase === 'ready'
      ? await comfyResponding(endpoint)
      : await comfyReady(endpoint, undefined, pod.preset)
    if (pod.instance === instance && pod.phase === previousPhase && !pod.preparation && !pod.destroying && !pod.stopPending) {
      if (!ready && previousPhase === 'ready') resetH3Warmup(pod)
      pod.phase = ready ? 'ready' : 'warming'
      if (ready) {
        if (previousPhase === 'failed' || previousPhase === 'warming') pod.error = undefined
        if (!pod.idleTimer) resetIdleTimer(apiKey, pod)
        startH3Warmup(pod, endpoint)
      }
    }
  } else if (pod.phase !== 'failed') {
    resetH3Warmup(pod)
    pod.phase = 'starting'
  }
  return podStatus(pod)
}

function getStoppedPhase(instance: VastInstance) {
  if (instance.actual_status === 'stopped') return 'stopped'
  if (instance.intended_status !== 'stopped') return undefined
  return instance.actual_status === 'exited' ? 'stopped' : 'stopping'
}

function assertPodCanRender(pod: ManagedPod) {
  if (pod.destroying) throw new Error('Pod Vast.ai sedang dihapus')
  if (pod.stopPending || pod.phase === 'stopping') throw new Error('Pod Vast.ai sedang dihentikan')
  if (pod.startPending) throw new Error('Pod Vast.ai sedang dinyalakan')
  if (pod.phase === 'stopped') throw new Error('Nyalakan kembali pod dari panel Vast.ai GPU sebelum merender.')
}

export async function getVastRenderEndpoint(apiKey: string, instanceId: number): Promise<string> {
  const instance = (await listInstances(apiKey, true)).find(item => item.id === instanceId)
  if (instance?.actual_status !== 'running' || !(instance.public_ipaddr || instance.ssh_host)) {
    throw new Error(`Pod Vast.ai #${instanceId} asal belum dapat diakses. Status render belum terkonfirmasi.`)
  }
  return buildInstanceEndpoint(instance)
}

export function searchVastGpuChoices(apiKey: string, maxDph: number) {
  return Promise.all(VAST_GPU_MODELS.map(async gpu => ({
    gpu,
    offers: await searchBestGPUOffers(apiKey, maxDph, gpu),
  })))
}

export function prepareManagedVastPod(
  apiKey: string,
  offerId?: number,
  { preset, keepAlive = true }: { preset?: typeof PI_H3_PRESET; keepAlive?: boolean } = {},
) {
  const pod = managedPod(apiKey)
  assertPodCanRender(pod)
  pod.keepAlive = keepAlive
  if (pod.idleTimer) clearTimeout(pod.idleTimer)
  pod.idleTimer = undefined
  if (pod.instanceId) saveManagedPod(pod)
  void getOrProvisionComfyUIPod(apiKey, { offerId, preset }).catch(() => {})
  return podStatus(pod)
}

export function setVastCompletionAction(apiKey: string, action: VastCompletionAction) {
  const pod = managedPod(apiKey)
  const key = `${pod.key}:completion_action`
  const updatedAt = now()
  db.insert(schema.appSettings).values({ key, value: action, updatedAt })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value: action, updatedAt } }).run()
  pod.completionAction = action
  if (action === 'default') {
    clearTimeout(pod.completionTimer)
    pod.completionTimer = undefined
  }
  resetIdleTimer(apiKey, pod)
  return { completionAction: action }
}

export function hasActiveVastRender(apiKey: string) {
  return Boolean(db.select({ id: schema.sysTask.id }).from(schema.sysTask)
    .innerJoin(schema.aiServiceConfigs, eq(schema.aiServiceConfigs.id, schema.sysTask.configId))
    .where(and(eq(schema.sysTask.provider, 'vastai'), eq(sql`trim(${schema.aiServiceConfigs.apiKey})`, apiKey.trim()),
      inArray(schema.sysTask.status, ['pending', 'queued', 'processing']))).get())
}

const BATCH_HOLD_TIMEOUT_MS = 15 * 60_000

function clearBatchHold(pod: ManagedPod) {
  pod.batchActive = false
  clearTimeout(pod.batchTimeoutTimer)
  pod.batchTimeoutTimer = undefined
}

function refreshBatchTimeout(apiKey: string, pod: ManagedPod) {
  clearTimeout(pod.batchTimeoutTimer)
  if (!pod.batchActive) return
  pod.batchTimeoutTimer = setTimeout(() => {
    pod.batchTimeoutTimer = undefined
    pod.batchActive = false
    if (!pod.renders && !pod.renderFailed && pod.instanceId) {
      scheduleCompletionAction(apiKey, pod, pod.instanceId)
    }
    resetIdleTimer(apiKey, pod)
  }, BATCH_HOLD_TIMEOUT_MS)
  pod.batchTimeoutTimer.unref()
}

export function beginVastBatch(apiKey: string) {
  const pod = managedPod(apiKey)
  pod.batchActive = true
  if (!pod.renders && !pod.completionTimer) pod.renderFailed = false
  clearTimeout(pod.completionTimer)
  pod.completionTimer = undefined
  if (pod.idleTimer) clearTimeout(pod.idleTimer)
  pod.idleTimer = undefined
  refreshBatchTimeout(apiKey, pod)
  return { batchActive: true }
}

export function endVastBatch(apiKey: string, completed = true) {
  const pod = managedPod(apiKey)
  clearBatchHold(pod)
  if (!completed) pod.renderFailed = true
  if (completed && !pod.renders && !pod.renderFailed && pod.instanceId) {
    scheduleCompletionAction(apiKey, pod, pod.instanceId)
  }
  resetIdleTimer(apiKey, pod)
  return { batchActive: false }
}

function scheduleCompletionAction(apiKey: string, pod: ManagedPod, instanceId: number) {
  if (pod.completionAction === 'default' || pod.batchActive) return
  clearTimeout(pod.completionTimer)
  pod.completionTimer = setTimeout(() => {
    pod.completionTimer = undefined
    const action = pod.completionAction
    if (action === 'default' || pod.batchActive || pod.instanceId !== instanceId || pod.renders || pod.renderFailed ||
        pod.destroying || pod.startPending || pod.stopPending || !['ready', 'warming'].includes(pod.phase)) return
    if (hasActiveVastRender(apiKey) || pod.preparation) {
      scheduleCompletionAction(apiKey, pod, instanceId)
      return
    }
    const request = action === 'stop' ? stopManagedVastPod(apiKey, instanceId) : destroyManagedVastPod(apiKey, instanceId)
    void request.catch(error => {
      logTaskWarn('VastAI', 'completion-action-failed', { instanceId, action, error: (error as Error).message })
      pod.error = `Aksi otomatis Vast.ai gagal: ${(error as Error).message}`
    })
  }, 30_000)
  pod.completionTimer.unref()
}

export function retainVastPod(apiKey: string): (completed?: boolean) => void {
  const pod = managedPod(apiKey)
  assertPodCanRender(pod)
  if (!pod.renders && !pod.completionTimer) pod.renderFailed = false
  clearTimeout(pod.completionTimer)
  pod.completionTimer = undefined
  pod.renders++
  if (pod.idleTimer) clearTimeout(pod.idleTimer)
  pod.idleTimer = undefined
  if (pod.batchActive) {
    clearTimeout(pod.batchTimeoutTimer)
    pod.batchTimeoutTimer = undefined
  }
  return completed => {
    pod.renders--
    if (completed === false) pod.renderFailed = true
    if (pod.batchActive) refreshBatchTimeout(apiKey, pod)
    if (completed && !pod.renders && !pod.renderFailed && !pod.batchActive && pod.instanceId) {
      scheduleCompletionAction(apiKey, pod, pod.instanceId)
    }
    resetIdleTimer(apiKey, pod)
  }
}

export async function startManagedVastPod(apiKey: string, instanceId: number, { keepAlive = true } = {}) {
  const pod = managedPod(apiKey)
  if (pod.instanceId !== instanceId) throw new Error('Pod ini sudah berubah. Muat ulang status sebelum menyalakan.')
  if (pod.destroying || pod.stopPending || pod.preparation || pod.renders) {
    throw new Error('Tunggu sampai operasi yang aktif selesai sebelum menyalakan pod.')
  }
  if (pod.startPending) throw new Error('Pod Vast.ai sedang dinyalakan')
  if (pod.phase !== 'stopped') throw new Error('Hanya pod yang sudah berhenti yang dapat dinyalakan.')

  pod.startPending = true
  try {
    const result = await vastRequest<{ success?: boolean; msg?: string }>(apiKey, 'PUT', `/instances/${instanceId}/`, { state: 'running' })
    if (!result?.success) throw new Error(result?.msg || 'Vast.ai belum mengonfirmasi permintaan start. Coba lagi.')
    pod.phase = 'starting'
    resetH3Warmup(pod)
    pod.error = undefined
    pod.keepAlive = keepAlive
    resetIdleTimer(apiKey, pod)
    saveManagedPod(pod)
  } finally {
    pod.startPending = false
  }
  if (h3WarmupEnabled()) {
    void getOrProvisionComfyUIPod(apiKey, { expectedInstanceId: instanceId, resuming: true }).catch(() => {})
  }
  return podStatus(pod)
}

export async function stopManagedVastPod(apiKey: string, instanceId: number) {
  const pod = managedPod(apiKey)
  if (pod.instanceId !== instanceId) throw new Error('Pod ini sudah berubah. Muat ulang status sebelum menghentikan.')
  if (pod.renders) throw new Error('Tunggu sampai render yang aktif selesai sebelum menghentikan pod.')
  if (pod.preparation) throw new Error('Tunggu sampai penyiapan pod selesai sebelum menghentikannya.')
  if (pod.destroying) throw new Error('Pod Vast.ai sedang dihapus')
  if (pod.startPending) throw new Error('Pod Vast.ai sedang dinyalakan')
  if (pod.stopPending || pod.phase === 'stopping' || pod.phase === 'stopped') return podStatus(pod)

  pod.stopPending = true
  try {
    const result = await vastRequest<{ success?: boolean }>(apiKey, 'PUT', `/instances/${instanceId}/`, { state: 'stopped' })
    if (!result?.success) throw new Error('Vast.ai belum mengonfirmasi permintaan stop. Coba lagi.')
    pod.phase = 'stopping'
    resetH3Warmup(pod)
    pod.error = undefined
    pod.keepAlive = true
    saveManagedPod(pod)
  } finally {
    pod.stopPending = false
    resetIdleTimer(apiKey, pod)
  }
  return podStatus(pod)
}

export async function destroyManagedVastPod(apiKey: string, instanceId: number): Promise<void> {
  const pod = managedPod(apiKey)
  if (pod.instanceId !== instanceId) throw new Error('Pod ini sudah berubah. Muat ulang status sebelum menghapus.')
  if (pod.renders) throw new Error('Tunggu sampai render yang aktif selesai sebelum menghapus pod.')
  if (pod.destroying) throw new Error('Pod Vast.ai sedang dihapus')
  if (pod.startPending) throw new Error('Pod Vast.ai sedang dinyalakan')
  if (pod.stopPending || pod.phase === 'stopping') throw new Error('Pod Vast.ai sedang dihentikan')
  pod.destroying = true
  if (!(await destroyInstance(apiKey, instanceId))) {
    pod.destroying = false
    throw new Error('Vast.ai belum mengonfirmasi penghapusan pod. Coba lagi.')
  }
  clearManagedPod(pod)
}

function clearManagedPod(pod: ManagedPod) {
  pod.controller?.abort()
  clearBatchHold(pod)
  clearTimeout(pod.completionTimer)
  pod.completionTimer = undefined
  if (pod.idleTimer) clearTimeout(pod.idleTimer)
  pod.instanceId = undefined
  pod.instance = undefined
  pod.preset = undefined
  resetH3Warmup(pod)
  pod.controller = undefined
  pod.preparation = undefined
  pod.idleTimer = undefined
  pod.destroying = false
  pod.phase = 'idle'
  pod.keepAlive = false
  pod.error = undefined
  saveManagedPod(pod)
}

export function getOrProvisionComfyUIPod(
  apiKey: string,
  { offerId, expectedInstanceId, resuming, preset }: {
    offerId?: number; expectedInstanceId?: number; resuming?: boolean; preset?: typeof PI_H3_PRESET
  } = {},
): Promise<string> {
  const pod = managedPod(apiKey)
  try {
    assertPodCanRender(pod)
  } catch (error) {
    return Promise.reject(error)
  }
  if (expectedInstanceId && pod.instanceId !== expectedInstanceId) {
    return Promise.reject(new Error('Pod yang dipilih sudah tidak tersedia. Periksa status Vast.ai sebelum melanjutkan.'))
  }
  if (pod.preparation) return pod.preparation

  const controller = new AbortController()
  const { signal } = controller
  pod.controller = controller
  pod.error = undefined
  if (!pod.instanceId) pod.phase = 'renting'
  const prepare = async () => {
    let monitorStartup = false
    try {
      let instance: VastInstance | undefined
      if (pod.instanceId) {
        const instances = await listInstances(apiKey, true)
        signal.throwIfAborted()
        instance = instances.find(item => item.id === pod.instanceId)
        const stoppedPhase = instance && getStoppedPhase(instance)
        if (stoppedPhase && !resuming) {
          pod.phase = stoppedPhase
          assertPodCanRender(pod)
        }
        if (!instance) {
          pod.instanceId = undefined
          pod.instance = undefined
          resetH3Warmup(pod)
          saveManagedPod(pod)
          if (expectedInstanceId || (pod.keepAlive && !offerId)) {
            throw new Error('Pod yang disiapkan sudah berakhir. Konfirmasi sewa baru untuk melanjutkan.')
          }
        }
      }
      if (!pod.instanceId) {
        pod.phase = 'renting'
        const offer = offerId
          ? (await searchBestGPUOffers(apiKey, 1, VAST_GPU_MODELS, offerId)).find(item => item.id === offerId)
          : (await searchBestGPUOffers(apiKey, 1))[0]
        if (!offer) {
          throw new Error(offerId
            ? 'Penawaran GPU yang dipilih sudah tidak tersedia atau tidak lagi memenuhi spesifikasi dan batas harga. Buka ulang daftar mesin.'
            : 'Tidak ada penawaran GPU yang memenuhi spesifikasi dan batas harga.')
        }
        logTaskProgress('VastAI', 'offer-selected', { offerId: offer.id, gpu: offer.gpu_name, dph: offer.dph_total })
        await rentInstance(apiKey, offer.id, {
          preset,
          onRented(instanceId) {
            monitorStartup = true
            pod.instanceId = instanceId
            pod.preset = preset
            pod.phase = 'starting'
            saveManagedPod(pod)
            logTaskSuccess('VastAI', 'instance-rented', { instanceId, offerId: offer.id })
          },
        })
      }
      signal.throwIfAborted()
      monitorStartup = true
      if (instance?.actual_status !== 'running') {
        pod.phase = 'starting'
        instance = await waitForRunning(apiKey, pod.instanceId!, undefined, signal, status => { pod.instance = status }, resuming)
      }
      pod.instance = instance
      pod.phase = 'warming'
      const endpoint = buildInstanceEndpoint(instance)
      await waitForComfyUIReady(endpoint, signal, pod.preset)
      signal.throwIfAborted()
      pod.phase = 'ready'
      resetIdleTimer(apiKey, pod)
      startH3Warmup(pod, endpoint)
      return endpoint
    } catch (error) {
      if (!signal.aborted && !pod.destroying && pod.phase !== 'stopping' && pod.phase !== 'stopped') {
        if (pod.keepAlive && pod.instanceId && error instanceof ComfyReadinessTimeout) {
          // Manually prepared pods stay available while the panel continues checking readiness.
          logTaskWarn('VastAI', 'manual-pod-still-warming', { instanceId: pod.instanceId })
        } else {
          if (pod.instanceId && monitorStartup && !pod.keepAlive) {
            pod.destroying = true
            if (await destroyInstance(apiKey, pod.instanceId)) clearManagedPod(pod)
            pod.destroying = false
          }
          pod.phase = 'failed'
          pod.error = (error as Error).message
        }
      }
      throw error
    } finally {
      if (pod.controller === controller) {
        pod.preparation = undefined
        pod.controller = undefined
      }
    }
  }
  pod.preparation = prepare()
  return pod.preparation
}

async function comfyReady(endpointUrl: string, signal?: AbortSignal, preset?: typeof PI_H3_PRESET): Promise<boolean> {
  const timeout = AbortSignal.timeout(21_000)
  const probeSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  try {
    return (await inspectComfyNodes(endpointUrl, undefined, preset ?? 'h3_audio_driven', true, probeSignal)).ok
  } catch { return false }
}

function h3WarmupEnabled(): boolean {
  return process.env.VAST_H3_WARMUP !== 'false'
}

async function readH3Warmup(endpoint: string, promptId: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(8_000)
  const response = await fetch(`${endpoint}/history/${encodeURIComponent(promptId)}`, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw new Error(`Riwayat warm-up H3 tidak dapat dibaca (${response.status})`)
  return ((await response.json())[promptId]?.status ?? null) as { completed?: boolean; status_str?: string } | null
}

function resetH3Warmup(pod: ManagedPod) {
  pod.warmupController?.abort()
  pod.warmupController = undefined
}

function startH3Warmup(pod: ManagedPod, endpoint: string) {
  if (!h3WarmupEnabled() || pod.warmupController || pod.renders) return
  const controller = new AbortController()
  pod.warmupController = controller
  const instanceId = pod.instanceId
  logTaskProgress('VastAI', 'h3-warmup-starting', { instanceId })
  void runH3Warmup(endpoint, controller.signal, pod.preset).then(() => {
    if (!controller.signal.aborted) logTaskSuccess('VastAI', 'h3-warmup-completed', { instanceId })
  }).catch(error => {
    if (!controller.signal.aborted) logTaskWarn('VastAI', 'h3-warmup-failed', { instanceId, error: (error as Error).message })
  })
}

async function runH3Warmup(endpoint: string, signal: AbortSignal, preset?: typeof PI_H3_PRESET) {
  const promptId = await submitH3Warmup(endpoint, signal, preset)
  const timeoutMs = timeoutMsFromSeconds(process.env.VAST_H3_WARMUP_TIMEOUT_SECONDS, 600)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    signal.throwIfAborted()
    const status = await readH3Warmup(endpoint, promptId, signal).catch(() => undefined)
    if (status?.completed && status.status_str === 'success') return
    if (status?.status_str === 'error') {
      throw new Error(`ComfyUI melaporkan kegagalan warm-up H3 (prompt ${promptId})`)
    }
    const remaining = deadline - Date.now()
    if (remaining > 0) await delay(Math.min(2_000, remaining), undefined, { signal })
  }
  throw new ComfyReadinessTimeout(`Warm-up H3 belum selesai setelah ${timeoutMs / 1000}s`)
}

async function comfyResponding(endpointUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${endpointUrl}/system_stats`, { signal: AbortSignal.timeout(4_000) })
    return response.ok
  } catch { return false }
}

async function waitForComfyUIReady(endpointUrl: string, signal: AbortSignal, preset?: typeof PI_H3_PRESET): Promise<void> {
  const timeoutMs = timeoutMsFromSeconds(process.env.VAST_COMFY_READY_TIMEOUT_SECONDS, 1_200)
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    signal.throwIfAborted()
    if (await comfyReady(endpointUrl, signal, preset)) {
      logTaskSuccess('VastAI', 'comfyui-http-ready', { endpointUrl })
      return
    }
    const remainingMs = timeoutMs - (Date.now() - start)
    if (remainingMs > 0) await delay(Math.min(8_000, remainingMs), undefined, { signal })
  }
  throw new ComfyReadinessTimeout(`ComfyUI dan node H3 belum siap setelah ${timeoutMs / 1000}s`)
}

function buildInstanceEndpoint(inst: VastInstance): string {
  const host = inst.public_ipaddr ?? inst.ssh_host ?? '127.0.0.1'
  const mapped8188 = inst.ports?.['8188/tcp']?.[0]?.HostPort
  const port = mapped8188 ?? inst.direct_port_start ?? 8188
  return `http://${host}:${port}`
}

function resetIdleTimer(apiKey: string, pod: ManagedPod) {
  if (pod.idleTimer) clearTimeout(pod.idleTimer)
  pod.idleTimer = undefined
  if (pod.destroying || pod.stopPending || pod.keepAlive || pod.batchActive || pod.completionAction !== 'default' || pod.renders || pod.phase !== 'ready' || !pod.instanceId) return
  const instanceId = pod.instanceId
  const idleMinutes = Number(process.env.VAST_IDLE_MINUTES || 45)
  pod.idleTimer = setTimeout(() => {
    void destroyManagedVastPod(apiKey, instanceId).catch(error => {
      logTaskWarn('VastAI', 'idle-destroy-failed', { instanceId, error: (error as Error).message })
    })
  }, idleMinutes * 60 * 1000)
  pod.idleTimer.unref()
}
