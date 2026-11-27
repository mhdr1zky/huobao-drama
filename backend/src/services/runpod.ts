import { logTaskError, logTaskProgress, logTaskSuccess, logTaskWarn } from '../utils/task-logger.js'

// ─── RunPod GraphQL API base ──────────────────────────────────────────────────
export const RUNPOD_GRAPHQL_ENDPOINT = 'https://api.runpod.io/graphql'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RunPodAccountInfo {
  ok: boolean
  id?: string
  email?: string
  clientBalance?: number
  error?: string
}

export interface RunPodPort {
  ip?: string
  isIpPublic?: boolean
  privatePort: number
  publicPort?: number
  type?: string
}

export interface RunPodRuntime {
  uptimeInSeconds?: number
  ports?: RunPodPort[]
}

export interface RunPodPod {
  id: string
  name: string
  desiredStatus: string
  lastStatusChange?: string
  costPerHr?: number
  gpuCount?: number
  runtime?: RunPodRuntime
  proxyUrl?: string
}

export interface RunPodGpuType {
  id: string
  displayName: string
  memoryInGb: number
  securePrice?: number | null
  communityPrice?: number | null
  oneMonthPrice?: number | null
  threeMonthPrice?: number | null
}

// ─── Internal GraphQL helper ──────────────────────────────────────────────────

export async function runpodGraphQL<T = any>(
  apiKey: string,
  query: string,
  variables?: Record<string, any>
): Promise<T> {
  const cleanKey = apiKey.trim()
  const endpoint = cleanKey.startsWith('http')
    ? cleanKey
    : `${RUNPOD_GRAPHQL_ENDPOINT}?api_key=${encodeURIComponent(cleanKey)}`

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${cleanKey}`,
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`RunPod HTTP ${res.status}: ${text.slice(0, 240)}`)
  }

  const json: any = await res.json()
  if (json.errors && json.errors.length > 0) {
    const msg = json.errors.map((e: any) => e.message).join('; ')
    throw new Error(`RunPod GraphQL Error: ${msg}`)
  }

  return json.data as T
}

// ─── Public API ────────────────────────────────────────────────────────────────

/**
 * Periksa akun & saldo RunPod menggunakan API key dashboard (rpa_...).
 */
export async function checkRunPodAccount(apiKey: string): Promise<RunPodAccountInfo> {
  try {
    const query = `
      query {
        myself {
          id
          email
          clientBalance
        }
      }
    `
    const data = await runpodGraphQL<{ myself: { id: string; email: string; clientBalance: number } }>(apiKey, query)
    return {
      ok: true,
      id: data.myself?.id,
      email: data.myself?.email,
      clientBalance: typeof data.myself?.clientBalance === 'number' ? data.myself.clientBalance : 0,
    }
  } catch (err: any) {
    logTaskError('RunPod', 'check-account-failed', { error: err.message })
    return {
      ok: false,
      error: err.message || 'Gagal terhubung ke RunPod Dashboard',
    }
  }
}

/**
 * Mengambil daftar Pod yang dimiliki oleh akun pengguna.
 */
export async function listRunPodPods(apiKey: string): Promise<RunPodPod[]> {
  try {
    const query = `
      query {
        myself {
          id
          pods {
            id
            name
            desiredStatus
            lastStatusChange
            costPerHr
            gpuCount
            runtime {
              uptimeInSeconds
              ports {
                ip
                isIpPublic
                privatePort
                publicPort
                type
              }
            }
          }
        }
      }
    `
    const data = await runpodGraphQL<{ myself: { pods: any[] } }>(apiKey, query)
    const rawPods = data.myself?.pods || []
    return rawPods.map(p => ({
      id: p.id,
      name: p.name,
      desiredStatus: p.desiredStatus,
      lastStatusChange: p.lastStatusChange,
      costPerHr: p.costPerHr,
      gpuCount: p.gpuCount,
      runtime: p.runtime,
      // ComfyUI proxy URL otomatis untuk port 8188 di RunPod
      proxyUrl: `https://${p.id}-8188.proxy.runpod.net`,
    }))
  } catch (err: any) {
    logTaskError('RunPod', 'list-pods-failed', { error: err.message })
    throw err
  }
}

/**
 * Mengambil daftar GPU Types yang tersedia di RunPod beserta harganya.
 */
export async function listRunPodGpuTypes(apiKey: string): Promise<RunPodGpuType[]> {
  try {
    const query = `
      query {
        gpuTypes {
          id
          displayName
          memoryInGb
          securePrice
          communityPrice
          oneMonthPrice
          threeMonthPrice
        }
      }
    `
    const data = await runpodGraphQL<{ gpuTypes: RunPodGpuType[] }>(apiKey, query)
    return data.gpuTypes || []
  } catch (err: any) {
    logTaskError('RunPod', 'list-gpu-types-failed', { error: err.message })
    throw err
  }
}

/**
 * Mencari Pod aktif yang sedang berjalan dan siap menerima request ComfyUI / Video.
 * Jika ditemukan, mengembalikan URL ComfyUI proxy (https://[POD_ID]-8188.proxy.runpod.net).
 */
export async function getOrFindActiveRunPod(apiKey: string): Promise<string | null> {
  try {
    const pods = await listRunPodPods(apiKey)
    const runningPod = pods.find(p => p.desiredStatus === 'RUNNING' || (p.runtime?.uptimeInSeconds && p.runtime.uptimeInSeconds > 0))
    if (runningPod) {
      logTaskSuccess('RunPod', 'active-pod-found', { podId: runningPod.id, proxyUrl: runningPod.proxyUrl })
      return runningPod.proxyUrl || `https://${runningPod.id}-8188.proxy.runpod.net`
    }
    return null
  } catch (err: any) {
    logTaskWarn('RunPod', 'find-active-pod-failed', { error: err.message })
    return null
  }
}

/**
 * Hentikan (Stop) Pod RunPod
 */
export async function stopRunPod(apiKey: string, podId: string): Promise<boolean> {
  const query = `
    mutation {
      podStop(input: { podId: "${podId}" }) {
        id
        desiredStatus
      }
    }
  `
  const data = await runpodGraphQL<any>(apiKey, query)
  return !!data?.podStop?.id
}

/**
 * Hapus / Terminate Pod RunPod
 */
export async function terminateRunPod(apiKey: string, podId: string): Promise<boolean> {
  const query = `
    mutation {
      podTerminate(input: { podId: "${podId}" })
    }
  `
  const data = await runpodGraphQL<any>(apiKey, query)
  return data?.podTerminate === true || data?.podTerminate === null
}
