import { taskAPI } from '~/composables/useApi'

interface RenderNotification {
  title: string
  body: string
}

const storageKey = 'huobao:pending-render-notifications'

export default defineNuxtPlugin(() => {
  const desktop = (window as Window & {
    huobaoDesktop?: {
      notifyRenderDone?: (message: RenderNotification) => Promise<void>
    }
  }).huobaoDesktop
  const pending = new Map<number, RenderNotification>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let checking = false
  let permissionRequested = false

  try {
    const saved = sessionStorage.getItem(storageKey)
    if (saved) {
      for (const [id, message] of JSON.parse(saved)) pending.set(id, message)
    }
  } catch {
    // Tracking still works in memory when session storage is unavailable.
  }

  function savePending() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify([...pending]))
    } catch {
      // Keep tracking in memory.
    }
  }

  function requestPermission() {
    if (desktop?.notifyRenderDone || permissionRequested || !('Notification' in window)) return
    if (Notification.permission !== 'default') return
    permissionRequested = true
    void Notification.requestPermission().catch(() => {})
  }

  async function show(message: RenderNotification, id: number | string) {
    if (desktop?.notifyRenderDone) {
      await desktop.notifyRenderDone(message)
    } else if ('Notification' in window && Notification.permission === 'granted') {
      const notification = new Notification(message.title, { body: message.body, tag: `render-${id}` })
      notification.onclick = () => {
        window.focus()
        notification.close()
      }
    }
  }

  function schedule() {
    if (!pending.size || timer !== undefined || checking) return
    timer = setTimeout(check, 5000)
  }

  async function check() {
    timer = undefined
    checking = true
    try {
      await Promise.all([...pending].map(async ([id, message]) => {
        const task = await taskAPI.get(id).catch(() => undefined)
        if (task === undefined || pending.get(id) !== message) return
        const completed = task?.status === 'completed' && !task.sfxPending
        if (task?.status && !completed && !['failed', 'cancelled'].includes(task.status)) return
        pending.delete(id)
        savePending()
        if (completed) await show(message, id).catch(() => {})
      }))
    } finally {
      checking = false
      schedule()
    }
  }

  function track(id: number | undefined, message: RenderNotification) {
    if (!id) return
    pending.set(id, message)
    savePending()
    schedule()
  }

  schedule()
  return { provide: { renderNotifications: {
    requestPermission,
    track,
    show: (message: RenderNotification, id: number | string) => show(message, id).catch(() => {}),
  } } }
})
