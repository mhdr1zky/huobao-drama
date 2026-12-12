<template>
  <section class="card pod-panel" aria-labelledby="vast-pod-title">
    <div class="pod-row">
      <div class="pod-main">
        <Cpu :size="18" class="pod-icon" />
        <div>
          <div class="pod-heading">
            <h3 id="vast-pod-title">Vast.ai GPU</h3>
            <span v-if="pod" class="pod-status" :class="'is-' + pod.phase" role="status">
              {{ t('components.vastPod.status.' + (pod.phase === 'ready' && pod.busy ? 'rendering' : pod.phase)) }}
            </span>
          </div>
          <p class="pod-details">
            {{ t('components.vastConfirm.balance') }}
            <strong class="pod-balance">{{ balance == null ? '—' : balanceFormatter.format(balance) }}</strong>
            <span v-if="balanceUnavailable" class="pod-balance-note">{{ t('components.vastPod.balanceUnavailable') }}</span>
          </p>
          <p v-if="pod?.instanceId" class="pod-details">
            #{{ pod.instanceId }}<template v-if="pod.gpuName"> · {{ pod.gpuName }}</template>
          </p>
        </div>
      </div>
      <div class="pod-actions">
        <button type="button" class="btn btn-sm" :disabled="refreshing || working" @click="refreshPanel">
          <RefreshCw :size="13" :class="{ 'animate-spin': refreshing }" />
          {{ t('components.vastPod.refresh') }}
        </button>
        <button v-if="canPrepare" type="button" class="btn btn-sm btn-primary" :disabled="working" @click="previewRental">
          <Loader2 v-if="action === 'preview'" :size="13" class="pod-spinner" aria-hidden="true" />
          {{ t(action === 'preview' ? 'components.vastPod.checkingOffer' : 'components.vastPod.prepare') }}
        </button>
        <button
          v-if="pod?.instanceId && pod.phase === 'stopped'"
          type="button"
          class="btn btn-sm btn-primary"
          :disabled="working || pod.busy || pod.preparing"
          @click="machineAction = { type: 'start', id: pod.instanceId }"
        >
          <Play :size="13" />
          {{ t('components.vastPod.start') }}
        </button>
        <button
          v-if="pod?.instanceId && !['stopping', 'stopped', 'destroying'].includes(pod.phase)"
          type="button"
          class="btn btn-sm"
          :disabled="working || pod.busy || pod.preparing"
          :title="pod.busy ? t('components.vastPod.inUse') : pod.preparing ? t('components.vastPod.setupProgress') : undefined"
          @click="machineAction = { type: 'stop', id: pod.instanceId }"
        >
          <Square :size="13" />
          {{ t('components.vastPod.stop') }}
        </button>
        <button
          v-if="pod?.instanceId"
          type="button"
          class="btn btn-sm pod-destroy"
          :disabled="working || pod.busy || ['stopping', 'destroying'].includes(pod.phase)"
          :title="pod.busy ? t('components.vastPod.inUse') : undefined"
          @click="machineAction = { type: 'destroy', id: pod.instanceId }"
        >
          <Trash2 :size="13" />
          {{ t('components.vastPod.destroy') }}
        </button>
      </div>
    </div>
    <div v-if="pod" class="pod-completion">
      <label class="pod-auto-render">
        <input v-model="autoRenderOnReady" type="checkbox">
        <span>{{ t('components.vastPod.autoRenderLabel') }}</span>
      </label>
      <div class="pod-completion-policy">
        <label for="vast-completion-action">{{ t('components.vastPod.completionLabel') }}</label>
        <select id="vast-completion-action" class="input" :value="pod.completionAction || 'default'" :disabled="working" @change="saveCompletionAction">
          <option value="default">{{ t('components.vastPod.completionDefault') }}</option>
          <option value="stop">{{ t('components.vastPod.completionStop') }}</option>
          <option value="destroy">{{ t('components.vastPod.completionDestroy') }}</option>
        </select>
      </div>
      <p v-if="pod.completionAction && pod.completionAction !== 'default'" class="pod-details">
        {{ t('components.vastPod.completionHint') }}
        {{ t(pod.completionAction === 'destroy' ? 'components.vastPod.completionDestroyHint' : 'components.vastPod.completionStopHint') }}
      </p>
    </div>
    <dl v-if="pod?.instanceId" class="pod-costs">
      <div>
        <dt>{{ t('components.vastPod.runningCost') }}</dt>
        <dd>{{ formatHourlyRate(pod.runningHourlyRate) }}</dd>
      </div>
      <div>
        <dt>{{ t('components.vastPod.stoppedCost') }}</dt>
        <dd>{{ formatHourlyRate(pod.stoppedHourlyRate) }}</dd>
      </div>
      <div>
        <dt>{{ t('components.vastPod.trackedCost') }}</dt>
        <dd>{{ estimatedCost == null ? '—' : costFormatter.format(estimatedCost) }}</dd>
      </div>
    </dl>
    <div v-if="setupPhase || action === 'preview'" class="pod-loading">
      <ol v-if="setupPhase" class="pod-steps" :aria-label="t('components.vastPod.setupProgress')">
        <li
          v-for="(step, index) in setupSteps"
          :key="step"
          :class="{ 'is-current': step === setupPhase, 'is-done': index < setupStepIndex }"
          :aria-current="step === setupPhase ? 'step' : undefined"
        >
          <Check v-if="index < setupStepIndex" :size="14" aria-hidden="true" />
          <Loader2 v-else-if="step === setupPhase" :size="14" class="pod-spinner" aria-hidden="true" />
          <span v-else class="pod-step-dot" aria-hidden="true" />
          {{ t('components.vastPod.status.' + step) }}
        </li>
      </ol>
      <div class="pod-progress" role="progressbar" :aria-label="t('components.vastPod.setupProgress')" />
      <p v-if="setupPhase" class="pod-details">{{ t('components.vastPod.setupHint.' + setupPhase) }}</p>
    </div>
    <p v-if="pod?.endpointUrl" class="pod-details pod-endpoint">
      <span>{{ t('components.vastPod.comfyAddress') }}</span>
      <a :href="pod.endpointUrl" target="_blank" rel="noopener noreferrer">{{ pod.endpointUrl }}</a>
    </p>
    <p v-if="connectionError || pod?.error" class="pod-error" role="alert">{{ connectionError || pod?.error }}</p>
    <p v-else-if="pod?.phase === 'stopped'" class="pod-details">{{ t('components.vastPod.stoppedNotice') }}</p>
    <p v-else-if="pod?.instanceId && pod.keepAlive && pod.phase !== 'stopping' && (!pod.completionAction || pod.completionAction === 'default')" class="pod-details">{{ t('components.vastPod.keepNotice') }}</p>

    <VastGpuConfirmDialog
      :open="rentalOpen"
      :loading="working"
      :offer="offer"
      :gpu-choices="gpuChoices"
      :credit="credit"
      prepare
      @confirm="prepare"
      @cancel="!working && (rentalOpen = false)"
    />
    <ConfirmDialog
      :open="machineAction != null"
      :title="machineAction ? t('components.vastPod.' + machineAction.type) : ''"
      :message="machineAction ? t('components.vastPod.' + machineAction.type + 'Message', { id: machineAction.id }) : ''"
      :confirm-text="machineAction ? t('components.vastPod.' + machineAction.type) : ''"
      :loading-text="machineAction?.type === 'start' ? t('components.vastPod.status.starting') : machineAction?.type === 'stop' ? t('components.vastPod.status.stopping') : undefined"
      :neutral="machineAction?.type !== 'destroy'"
      :loading="working"
      @confirm="updateMachine"
      @cancel="!working && (machineAction = null)"
    />
  </section>
</template>

<script setup lang="ts">
import { Check, Cpu, Loader2, Play, RefreshCw, Square, Trash2 } from 'lucide-vue-next'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { settingsAPI, type VastCompletionAction, type VastGpuChoice, type VastGpuOffer, type VastPodStatus } from '~/composables/useApi'
import ConfirmDialog from '~/components/ConfirmDialog.vue'
import VastGpuConfirmDialog from '~/components/VastGpuConfirmDialog.vue'

const props = defineProps<{ configId: number; workflowPreset?: string }>()
const emit = defineEmits<{ 'pod-ready': [{ instanceId: number }] }>()
const { t } = useI18n()
const AUTO_RENDER_STORAGE_KEY = 'huobao:vastai:auto-render-on-ready'
function readAutoRenderPreference(): boolean {
  try {
    return localStorage.getItem(AUTO_RENDER_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}
const autoRenderOnReady = ref(readAutoRenderPreference())
watch(autoRenderOnReady, (enabled) => {
  try {
    localStorage.setItem(AUTO_RENDER_STORAGE_KEY, enabled ? '1' : '0')
  } catch {}
})
const SETUP_TRANSITION_PHASES = new Set<VastPodStatus['phase']>(['renting', 'starting', 'warming'])
let lastPodPhase: VastPodStatus['phase'] | undefined
let autoTriggeredForInstance: number | undefined
const pod = ref<VastPodStatus | null>(null)
function applyPodStatus(next: VastPodStatus) {
  const prevPhase = lastPodPhase
  lastPodPhase = next.phase
  pod.value = next
  if (next.phase !== 'ready') {
    autoTriggeredForInstance = undefined
    return
  }
  if (
    autoRenderOnReady.value
    && !next.busy
    && next.instanceId
    && prevPhase !== undefined
    && SETUP_TRANSITION_PHASES.has(prevPhase)
    && autoTriggeredForInstance !== next.instanceId
  ) {
    autoTriggeredForInstance = next.instanceId
    emit('pod-ready', { instanceId: next.instanceId })
  }
}
const offer = ref<VastGpuOffer | null>(null)
const credit = ref<number>()
const balance = ref<number>()
const balanceUnavailable = ref(false)
const balanceFormatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' })
const costFormatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 6 })
const currentRate = computed(() => {
  if (pod.value?.providerStatus === 'running') return pod.value.runningHourlyRate
  if (pod.value?.phase === 'stopped' || pod.value?.providerStatus === 'stopped') return pod.value.stoppedHourlyRate
  if (pod.value?.providerStatus === 'exited') return pod.value.stoppedHourlyRate
})
const estimatedCost = ref<number>()
let lastCostTick = performance.now()
let costPoll: ReturnType<typeof setInterval> | undefined
let balanceRefreshing = false
const rentalOpen = ref(false)
type MachineAction = 'start' | 'stop' | 'destroy'
const machineAction = ref<{ type: MachineAction; id: number } | null>(null)
const refreshing = ref(false)
const action = ref<'preview' | 'prepare' | 'policy' | MachineAction | null>(null)
const working = computed(() => action.value !== null)
const connectionError = ref('')
const setupSteps = ['renting', 'starting', 'warming'] as const
const setupPhase = computed(() => {
  if (action.value === 'prepare') return 'renting'
  if (action.value === 'stop' || action.value === 'destroy') return undefined
  return setupSteps.find(step => step === pod.value?.phase)
})
const setupStepIndex = computed(() => setupPhase.value ? setupSteps.indexOf(setupPhase.value) : -1)
const canPrepare = computed(() => pod.value && !pod.value.instanceId && !pod.value.busy
  && ['idle', 'failed'].includes(pod.value.phase))
let poll: ReturnType<typeof setInterval> | undefined
let balancePoll: ReturnType<typeof setInterval> | undefined
let actionVersion = 0

function formatHourlyRate(rate?: number) {
  return rate == null ? '—' : `${costFormatter.format(rate)} ${t('components.vastConfirm.perHour')}`
}

function updateCost(rate?: number) {
  const now = performance.now()
  if (rate != null) estimatedCost.value = (estimatedCost.value ?? 0) + rate * (now - lastCostTick) / 3_600_000
  lastCostTick = now
}

watch([() => pod.value?.instanceId, currentRate], ([id, rate], [previousId, previousRate]) => {
  if (id !== previousId) {
    estimatedCost.value = rate == null ? undefined : 0
    lastCostTick = performance.now()
  } else {
    updateCost(previousRate)
  }
})

function reportError(error: unknown) {
  connectionError.value = error instanceof Error ? error.message : t('components.vastPod.refreshFailed')
}

async function refresh() {
  if (refreshing.value || working.value) return
  refreshing.value = true
  const version = actionVersion
  try {
    const status = await settingsAPI.vastPodStatus(props.configId)
    if (version === actionVersion) {
      applyPodStatus(status)
      connectionError.value = ''
    }
  } catch (error) {
    if (version === actionVersion) reportError(error)
  } finally {
    refreshing.value = false
  }
}

async function refreshBalance() {
  if (balanceRefreshing) return
  balanceRefreshing = true
  try {
    balance.value = (await settingsAPI.vastBalance(props.configId)).credit
    balanceUnavailable.value = false
  } catch {
    balance.value = undefined
    balanceUnavailable.value = true
  } finally {
    balanceRefreshing = false
  }
}

function refreshPanel() {
  void refresh()
  void refreshBalance()
}

async function saveCompletionAction(event: Event) {
  const select = event.target as HTMLSelectElement
  const previous = pod.value?.completionAction || 'default'
  actionVersion++
  action.value = 'policy'
  connectionError.value = ''
  try {
    const { completionAction } = await settingsAPI.setVastCompletionAction(props.configId, select.value as VastCompletionAction)
    if (pod.value) pod.value = { ...pod.value, completionAction }
  } catch (error) {
    select.value = previous
    reportError(error)
  } finally {
    action.value = null
  }
}

const gpuChoices = ref<VastGpuChoice[]>([])

async function previewRental() {
  if (working.value) return
  actionVersion++
  action.value = 'preview'
  connectionError.value = ''
  try {
    const preflight = await settingsAPI.vastPreflight(props.configId)
    applyPodStatus(preflight.pod)
    if (!preflight.pod.instanceId && preflight.pod.phase !== 'renting' && preflight.gpuChoices?.length) {
      gpuChoices.value = preflight.gpuChoices
      offer.value = preflight.offer ?? null
      credit.value = preflight.credit
      rentalOpen.value = true
    } else if (!preflight.pod.instanceId && preflight.pod.phase !== 'renting') {
      connectionError.value = t('components.vastPod.noOffer')
    }
  } catch (error) {
    reportError(error)
  } finally {
    action.value = null
  }
}

async function prepare(machine: VastGpuOffer) {
  if (working.value) return
  actionVersion++
  action.value = 'prepare'
  connectionError.value = ''
  try {
    applyPodStatus(await settingsAPI.prepareVastPod(props.configId, machine.id, props.workflowPreset))
    rentalOpen.value = false
  } catch (error) {
    rentalOpen.value = false
    reportError(error)
  } finally {
    action.value = null
  }
}

async function updateMachine() {
  if (working.value || !machineAction.value) return
  const { type, id } = machineAction.value
  actionVersion++
  action.value = type
  connectionError.value = ''
  try {
    if (type === 'start') {
      applyPodStatus(await settingsAPI.startManagedVastPod(props.configId, id))
    } else if (type === 'stop') {
      applyPodStatus(await settingsAPI.stopManagedVastPod(props.configId, id))
    } else {
      await settingsAPI.destroyManagedVastPod(props.configId, id)
      applyPodStatus({ phase: 'idle', keepAlive: false, busy: false, completionAction: pod.value?.completionAction })
    }
  } catch (error) {
    reportError(error)
  } finally {
    machineAction.value = null
    action.value = null
  }
}

onMounted(() => {
  refreshPanel()
  poll = setInterval(refresh, 8_000)
  balancePoll = setInterval(refreshBalance, 60_000)
  costPoll = setInterval(() => updateCost(currentRate.value), 1_000)
})
onUnmounted(() => {
  clearInterval(poll)
  clearInterval(balancePoll)
  clearInterval(costPoll)
})
</script>

<style scoped>
.pod-panel { padding: 12px 14px; margin: 0 0 12px; }
.pod-row, .pod-main, .pod-heading, .pod-actions { display: flex; align-items: center; gap: 9px; }
.pod-row { justify-content: space-between; flex-wrap: wrap; }
.pod-heading, .pod-actions { flex-wrap: wrap; }
.pod-heading h3 { font-size: 13px; margin: 0; }
.pod-icon { color: var(--text-2); flex-shrink: 0; }
.pod-status { color: var(--text-2); font-size: 11px; }
.pod-status.is-ready { color: var(--success, #2da675); }
.pod-status.is-failed, .pod-error, .pod-destroy { color: var(--action-danger, #d45b57); }
.pod-status.is-starting, .pod-status.is-warming, .pod-status.is-renting { color: var(--warning, #c18a35); }
.pod-details, .pod-error { font-size: 12px; margin: 4px 0 0; }
.pod-details { color: var(--text-2); }
.pod-balance { margin-inline-start: 6px; color: var(--text-0); font-variant-numeric: tabular-nums; }
.pod-balance-note { margin-inline-start: 6px; }
.pod-completion { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 16px; margin-top: 12px; font-size: 12px; }
.pod-auto-render { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-weight: 500; color: var(--text-0); }
.pod-completion-policy { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.pod-completion select { width: auto; max-width: 100%; }
.pod-completion p { flex-basis: 100%; margin: 0; }
.pod-costs { display: flex; flex-wrap: wrap; gap: 10px 24px; margin: 12px 0 0; padding-top: 10px; border-top: 1px solid var(--border); }
.pod-costs dt { color: var(--text-2); font-size: 11px; }
.pod-costs dd { margin: 3px 0 0; color: var(--text-0); font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.pod-endpoint a { margin-inline-start: 8px; color: var(--accent); overflow-wrap: anywhere; text-decoration: underline; }
.pod-actions .btn { display: inline-flex; align-items: center; gap: 5px; }
.pod-loading { margin-top: 12px; }
.pod-steps { display: flex; flex-wrap: wrap; gap: 6px 18px; list-style: none; padding: 0; margin: 0 0 8px; }
.pod-steps li { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-2); }
.pod-steps li.is-current { color: var(--accent, #e78146); font-weight: 600; }
.pod-steps li.is-done { color: var(--success, #2da675); }
.pod-step-dot { width: 6px; height: 6px; margin-inline: 4px; border-radius: 50%; background: currentColor; }
.pod-spinner { animation: pod-spin 1s linear infinite; flex-shrink: 0; }
.pod-progress { height: 3px; border-radius: 999px; background: var(--bg-3, #34343e); overflow: hidden; }
.pod-progress::after {
  content: '';
  display: block;
  width: 36%;
  height: 100%;
  border-radius: inherit;
  background: var(--accent, #e78146);
  animation: pod-slide 1.65s ease-in-out infinite;
}
@keyframes pod-spin { to { transform: rotate(1turn); } }
@keyframes pod-slide {
  from { transform: translateX(-100%); }
  to { transform: translateX(278%); }
}
@media (prefers-reduced-motion: reduce) {
  .pod-spinner, .pod-progress::after { animation: none; }
  .pod-progress::after { margin-inline: auto; }
}
</style>
