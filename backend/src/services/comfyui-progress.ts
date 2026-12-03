import { joinProviderUrl } from './adapters/url.js'
import type { AIConfig } from './adapters/types.js'

const renderProgress = new Map<number, number>()

export function getComfyRenderProgress(taskId: number) {
  return renderProgress.get(taskId) ?? null
}

export async function withComfyRenderProgress<T>(
  id: number, config: AIConfig, promptId: string, poll: () => Promise<T>,
): Promise<T> {
  const isVast = config.provider === 'vastai'
  const isRunPod = config.provider === 'runpod' && !!config.baseUrl
    && !config.baseUrl.includes('api.runpod.ai/v2')
  if ((!isVast && !isRunPod) || typeof WebSocket === 'undefined') return poll()

  // Node accepts handshake headers beyond the browser WebSocket signature.
  const NodeWebSocket = WebSocket as unknown as new (
    url: URL, options?: { headers: Record<string, string> },
  ) => WebSocket
  const baseUrl = config.baseUrl || 'http://127.0.0.1:8188'
  let socket: WebSocket | undefined
  let reconnect: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  function connect() {
    try {
      const url = new URL(joinProviderUrl(baseUrl, '', '/ws'))
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      url.searchParams.set('clientId', isVast ? `huobao-task-${id}` : `huobao-runpod-${id}`)
      socket = new NodeWebSocket(url, config.apiKey
        ? { headers: { Authorization: `Bearer ${config.apiKey}` } }
        : undefined)
      socket.addEventListener('close', () => {
        if (stopped) return
        renderProgress.delete(id)
        reconnect = setTimeout(connect, 5000)
      })
      socket.addEventListener('message', event => {
        if (stopped || typeof event.data !== 'string') return
        try {
          const { type, data } = JSON.parse(event.data)
          if (data?.prompt_id !== promptId) return
          if (type === 'executing') renderProgress.delete(id)
          if (type !== 'progress') return
          const { value, max } = data
          if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value < 0 || value > max) return
          renderProgress.set(id, Math.floor(value * 100 / max))
        } catch { /* Ignore unrelated or malformed socket events. */ }
      })
    } catch { /* History polling remains available without the socket. */ }
  }

  connect()
  try {
    return await poll()
  } finally {
    stopped = true
    clearTimeout(reconnect)
    socket?.close()
    renderProgress.delete(id)
  }
}
