<template>
  <button
    type="button"
    class="restart-button"
    :disabled="!available || restarting"
    :aria-busy="restarting"
    :title="t(!available ? 'layout.restart.unavailable' : 'layout.restart.label')"
    @click="restartApp"
  >
    <RotateCw :size="15" :stroke-width="1.8" :class="{ spinning: restarting }" aria-hidden="true" />
    <span aria-live="polite">{{ t(restarting ? 'layout.restart.inProgress' : 'layout.restart.label') }}</span>
  </button>
</template>

<script setup lang="ts">
import { RotateCw } from 'lucide-vue-next'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { useDesktopBridge } from '~/composables/useDesktopBridge'

const { t } = useI18n()
const desktop = useDesktopBridge()
const available = ref(Boolean(desktop?.restartApp))
const restarting = ref(false)
const endpoint = '/api/v1/app-restart'
const storageKey = 'huobao:pending-restart'

interface PendingRestart {
  generation: string
  deadline: number
}

function storePendingRestart(pending?: PendingRestart) {
  // Vite may reload the page as soon as the frontend reconnects.
  try {
    if (pending) sessionStorage.setItem(storageKey, JSON.stringify(pending))
    else sessionStorage.removeItem(storageKey)
  } catch { /* Restart also works when session storage is unavailable. */ }
}

async function getRestartState(): Promise<{ available: boolean; generation?: string } | undefined> {
  try {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
    if (response.ok) return (await response.json()).data
  } catch { /* The services may still be starting. */ }
}

async function waitForRestart({ generation, deadline }: PendingRestart) {
  while (Date.now() < deadline) {
    const state = await getRestartState()
    if (state?.available && state.generation === generation) {
      storePendingRestart()
      window.location.reload()
      return
    }
    await new Promise(resolve => setTimeout(resolve, 750))
  }
  storePendingRestart()
  toast.error(t('layout.restart.timeout'))
  restarting.value = false
  available.value = Boolean((await getRestartState())?.available)
}

async function restartApp() {
  if (!available.value || restarting.value || !window.confirm(t('layout.restart.confirm'))) return
  restarting.value = true
  try {
    if (desktop?.restartApp) {
      await desktop.restartApp()
      window.location.reload()
      return
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'X-Huobao-Restart': '1' },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Restart request failed (${response.status})`)
    const pending = { generation: (await response.json()).data.generation, deadline: Date.now() + 120_000 }
    storePendingRestart(pending)
    await waitForRestart(pending)
  } catch {
    toast.error(t('layout.restart.failed'))
    restarting.value = false
  }
}

onMounted(async () => {
  if (desktop?.restartApp) return
  let pending: PendingRestart | null = null
  try { pending = JSON.parse(sessionStorage.getItem(storageKey) || 'null') } catch { /* Storage may be unavailable. */ }
  if (pending) {
    restarting.value = true
    await waitForRestart(pending)
    return
  }
  available.value = Boolean((await getRestartState())?.available)
})
</script>

<style scoped>
.restart-button { background: transparent; font-family: inherit; cursor: pointer; }
.spinning { animation: restart-spin 1s linear infinite; }
@keyframes restart-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .spinning { animation: none; }
}
</style>
