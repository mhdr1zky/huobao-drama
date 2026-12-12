<template>
  <details class="multishot-panel" @toggle="togglePanel">
    <summary>{{ plan ? t('videoWorkspace.multi.suggestedTitle', { first: plan.shots[0].number, last: plan.shots.at(-1)?.number }) : t('videoWorkspace.multi.title') }}</summary>
    <div class="multishot-body">
      <header>
        <p>{{ t('videoWorkspace.multi.help') }}</p>
        <div class="multishot-fields">
          <button v-if="canRender && previewError" type="button" class="btn btn-sm btn-ghost" @click="emit('openAudio')">
            {{ t('videoWorkspace.multi.audio') }}
          </button>
          <button type="button" class="btn btn-sm btn-ghost" @click="emit('openExport')">
            {{ t('videoWorkspace.multi.exportClips') }}
          </button>
        </div>
      </header>
      <p v-if="!canRender" role="status">{{ t('videoWorkspace.multi.provider') }}</p>
      <p v-else-if="busy" role="status">{{ t('videoWorkspace.multi.checking') }}</p>
      <div v-else-if="previewError" class="multishot-fields">
        <p role="alert">{{ previewError }}</p>
        <button type="button" class="btn btn-xs" @click="loadSuggestion">{{ t('shotReview.retry') }}</button>
      </div>
      <div v-else-if="plan && suggestion" class="multishot-plan">
        <p role="status">{{ t('videoWorkspace.multi.ready', { n: plan.shots.length, duration: durationFormat.format((plan.endMs - plan.startMs) / 1000) }) }}</p>
        <button class="btn btn-sm btn-primary" type="button" :disabled="submitting || running || historyLoading"
          @click="emit('render', { ...suggestion.selection, version: plan.version, requestId })">
          {{ t(submitting ? 'videoWorkspace.multi.starting' : 'videoWorkspace.multi.make') }}
        </button>
        <p v-if="running" role="status">{{ t('videoWorkspace.multi.wait') }}</p>
        <details class="multishot-options">
          <summary>{{ t('videoWorkspace.multi.details') }}</summary>
          <p>{{ t('videoWorkspace.multi.frames', { n: plan.frameCount }) }}</p>
          <div class="multishot-refs">
            <figure v-for="(ref, index) in plan.refs" :key="ref.url">
              <img :src="source(ref.url)" :alt="ref.label" loading="lazy" />
              <figcaption>{{ index + 1 }} · {{ ref.label }}</figcaption>
            </figure>
          </div>
          <table>
            <thead><tr><th>{{ t('videoWorkspace.multi.shot') }}</th><th>{{ t('videoWorkspace.multi.cut') }}</th><th>{{ t('videoWorkspace.multi.dialogue') }}</th></tr></thead>
            <tbody>
              <tr v-for="shot in plan.shots" :key="shot.shotId">
                <td>{{ shot.number }}</td><td>{{ seconds(shot.startMs) }}–{{ seconds(shot.endMs) }}</td>
                <td><div v-for="turn in shot.turns" :key="turn.startMs">{{ turn.speaker }} · {{ seconds(turn.startMs) }}–{{ seconds(turn.endMs) }}</div></td>
              </tr>
            </tbody>
          </table>
          <details><summary>{{ t('videoWorkspace.multi.prompt') }}</summary><pre>{{ plan.prompt }}</pre></details>
        </details>
      </div>
      <p v-else role="status">{{ t('videoWorkspace.multi.noSuggestion') }}</p>

      <section v-if="history.length || historyError || historyLoading" class="multishot-results">
        <h3>{{ t('videoWorkspace.multi.results') }}</h3>
        <p v-if="historyLoading" role="status">{{ t('videoWorkspace.multi.loading') }}</p>
        <p v-if="historyError" role="alert">{{ historyError }}</p>
        <button v-if="historyError" type="button" class="btn btn-xs" @click="readHistory">{{ t('shotReview.retry') }}</button>
        <div v-for="entry in history" :key="entry.id" class="multishot-history">
          <div class="multishot-result-head">
            <span role="status">{{ t('videoWorkspace.multi.result', { numbers: entry.numbers.join(', '), status: status(entry) }) }}</span>
            <button v-if="entry.video" type="button" class="btn btn-xs" :aria-expanded="reviewing === entry.id"
              @click="reviewing = reviewing === entry.id ? undefined : entry.id">
              {{ t(reviewing === entry.id ? 'videoWorkspace.multi.closeVideo' : 'videoWorkspace.multi.reviewVideo') }}
            </button>
          </div>
          <p v-if="entry.error">{{ entry.error }}</p>
          <div v-if="entry.video && reviewing === entry.id && visible" class="multishot-player">
            <video ref="player" controls playsinline :src="source(entry.video)" />
            <div class="multishot-fields">
              <button type="button" class="btn btn-xs" @click="changeRate(1)">1×</button>
              <button type="button" class="btn btn-xs" @click="changeRate(0.5)">0,5×</button>
              <a :href="source(entry.video)" download>{{ t('videoWorkspace.multi.download') }}</a>
              <button v-if="entry.status === 'completed'" type="button" class="btn btn-xs"
                :disabled="measuringCuts !== undefined" @click="measureCuts(entry.id)">
                {{ t('videoWorkspace.multi.measureCuts') }}
              </button>
            </div>
            <p v-if="cutError?.id === entry.id" role="alert">{{ cutError.message }}</p>
            <ul v-if="cutReviews[entry.id]">
              <li v-for="cut in cutReviews[entry.id].cuts" :key="cut.shotNumber">
                {{ t('videoWorkspace.multi.cutComparison', { shot: cut.shotNumber, planned: seconds(cut.expectedMs),
                  measured: cut.actualMs === null ? t('videoWorkspace.multi.cutNotDetected') : seconds(cut.actualMs) }) }}
              </li>
              <li v-if="cutReviews[entry.id].extraCutsMs.length">
                {{ t('videoWorkspace.multi.extraCuts', { times: cutReviews[entry.id].extraCutsMs.map(seconds).join(', ') }) }}
              </li>
            </ul>
            <template v-if="entry.review === 'ready'">
              <p>{{ t('videoWorkspace.multi.applyHelp') }}</p>
              <button type="button" class="btn btn-sm btn-primary" :disabled="approving !== undefined" @click="approve(entry.id)">
                {{ t(approving === entry.id ? 'videoWorkspace.multi.applying' : 'videoWorkspace.multi.apply') }}
              </button>
            </template>
            <p v-if="approvalError?.id === entry.id" role="alert">{{ approvalError.message }}</p>
          </div>
        </div>
      </section>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { episodeAPI, type MultishotCutReview, type MultishotHistory, type MultishotRequest, type MultishotSuggestion } from '~/composables/useApi'

const props = defineProps<{ episodeId: number; focusShotId: number; canRender: boolean; submitting: boolean; revision: number; openingRevision: number }>()
const emit = defineEmits<{ render: [options: MultishotRequest]; finished: []; opened: []; openAudio: []; openExport: [] }>()
const { t, locale } = useI18n()
const durationFormat = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }))
const visible = ref(false)
const suggestion = ref<MultishotSuggestion | null>(null)
const plan = computed(() => suggestion.value?.plan)
const requestId = ref('')
const history = ref<MultishotHistory[]>([])
const busy = ref(false)
const previewError = ref('')
const historyError = ref('')
const approvalError = ref<{ id: number; message: string }>()
const historyLoading = ref(false)
const approving = ref<number>()
const reviewing = ref<number>()
const measuringCuts = ref<number>()
const cutError = ref<{ id: number; message: string }>()
const cutReviews = ref<Record<number, MultishotCutReview>>({})
const player = ref<HTMLVideoElement[]>([])
const running = computed(() => history.value.some(entry => ['pending', 'queued', 'processing', 'running'].includes(entry.status)))
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false
let historyRequest = 0
let suggestionRequest = 0

function togglePanel(event: Event) {
  visible.value = (event.currentTarget as HTMLDetailsElement).open
  if (!visible.value) return
  emit('opened')
  void readHistory()
  if (!busy.value && !plan.value) void loadSuggestion()
}

function source(url: string) { return /^(https?:|data:)/i.test(url) ? url : `/${url.replace(/^\//, '')}` }
function seconds(ms: number) {
  return new Intl.NumberFormat(locale.value, { maximumFractionDigits: 3 }).format(ms / 1000)
}

function status(entry: MultishotHistory) {
  if (entry.status === 'completed') {
    return t('videoWorkspace.multi.status.' + (entry.review === 'applied' ? 'applied' : entry.review === 'ready' ? 'ready' : 'stale'))
  }
  if (['pending', 'queued', 'processing', 'running'].includes(entry.status)) return t('videoWorkspace.multi.status.processing')
  if (entry.status === 'failed' || entry.status === 'cancelled') return t('videoWorkspace.multi.status.' + entry.status)
  return entry.status
}
function changeRate(rate: number) {
  if (player.value[0]) player.value[0].playbackRate = rate
}

async function measureCuts(id: number) {
  if (measuringCuts.value !== undefined) return
  measuringCuts.value = id
  cutError.value = undefined
  try {
    cutReviews.value[id] = await episodeAPI.reviewMultishotCuts(props.episodeId, id)
  } catch (error) {
    cutError.value = { id, message: error instanceof Error ? error.message : t('videoWorkspace.multi.checkFailed') }
  } finally {
    measuringCuts.value = undefined
  }
}

async function approve(id: number) {
  if (approving.value !== undefined) return
  approving.value = id
  approvalError.value = undefined
  try {
    await episodeAPI.approveMultishot(props.episodeId, id)
    await readHistory()
    emit('finished')
  } catch (cause) {
    approvalError.value = { id, message: cause instanceof Error ? cause.message : t('videoWorkspace.multi.approvalFailed') }
  }
  finally { approving.value = undefined }
}

function newRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

async function loadSuggestion() {
  const request = ++suggestionRequest
  const isCurrent = () => !disposed && request === suggestionRequest
  suggestion.value = null
  previewError.value = ''
  busy.value = props.canRender
  if (!props.canRender) return
  try {
    const result = await episodeAPI.suggestDialogueMultishot(props.episodeId, props.focusShotId)
    if (!isCurrent()) return
    suggestion.value = result.suggestion
    if (result.suggestion) requestId.value = newRequestId()
  } catch (cause) {
    if (isCurrent()) previewError.value = cause instanceof Error ? cause.message : t('videoWorkspace.multi.checkFailed')
  }
  finally { if (isCurrent()) busy.value = false }
}

async function readHistory() {
  clearTimeout(timer)
  const request = ++historyRequest
  const wasRunning = running.value
  historyLoading.value = !history.value.length
  try {
    const result = await episodeAPI.multishotHistory(props.episodeId)
    if (disposed || request !== historyRequest) return
    history.value = result
    historyError.value = ''
    if (wasRunning && !running.value) {
      emit('finished')
    }
  } catch (cause) {
    if (disposed || request !== historyRequest) return
    historyError.value = cause instanceof Error ? cause.message : t('videoWorkspace.multi.historyFailed')
  } finally {
    if (!disposed && request === historyRequest) {
      historyLoading.value = false
      if (running.value) timer = setTimeout(readHistory, 4000)
    }
  }
}

onMounted(loadSuggestion)
watch([() => props.focusShotId, () => props.canRender, () => props.openingRevision], loadSuggestion)
watch(() => props.revision, () => {
  requestId.value = newRequestId()
  void readHistory()
})
onUnmounted(() => { disposed = true; clearTimeout(timer) })
</script>

<style scoped>
.multishot-panel { border: 1px solid var(--surface-outline); border-radius: var(--radius); background: var(--surface-raised); }
.multishot-panel > summary { padding: 10px 12px; }
.multishot-body { padding: 0 12px 12px; }
.multishot-panel h3, .multishot-panel p { margin: 0 0 6px; }
.multishot-panel h3 { font-size: 14px; }
.multishot-panel header p { color: var(--text-2); }
.multishot-fields, .multishot-refs, .multishot-result-head { display: flex; gap: 8px 12px; flex-wrap: wrap; margin: 8px 0; }
.multishot-fields { align-items: end; }
.multishot-result-head { align-items: center; }
.multishot-options { margin-block: 12px; }
summary { cursor: pointer; font-weight: 650; }
.multishot-plan, .multishot-results { border-top: 1px solid var(--surface-outline); padding-top: 12px; margin-top: 12px; }
.multishot-history + .multishot-history { border-top: 1px solid var(--surface-outline); }
.multishot-player { padding-bottom: 10px; }
.multishot-player video { display: block; width: min(100%, 560px); max-height: 440px; background: var(--bg-2); }
figure { width: 94px; margin: 0; }
img { width: 94px; height: 94px; border-radius: 4px; object-fit: contain; }
table { border-collapse: collapse; }
th, td { text-align: left; border-bottom: 1px solid var(--surface-outline); padding: 4px 8px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
