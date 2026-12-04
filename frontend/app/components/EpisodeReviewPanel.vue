<template>
  <details class="episode-reviews" @toggle="onToggle">
    <summary>{{ t('episodeReview.title') }}</summary>
    <div class="episode-review-body">
      <p v-if="loading" role="status">{{ t('shotReview.loading') }}</p>
      <p v-if="loadError" role="alert">{{ t('shotReview.loadFailed') }}</p>
      <button v-if="loadError" class="btn btn-xs" type="button" @click="load">{{ t('shotReview.retry') }}</button>
      <template v-if="review">
        <div class="episode-review-actions">
          <button class="btn btn-xs btn-primary" type="button"
            :disabled="loading || analyzing || !review.total_note_count" @click="analyze">
            {{ analyzing ? t('shotReview.analyzing') : t(review.entries.length ? 'episodeReview.resummarize' : 'episodeReview.summarize') }}
          </button>
          <span>{{ t('episodeReview.noteCount', { n: review.total_note_count }) }}</span>
        </div>
        <p v-if="review.total_note_count">{{ t('episodeReview.hint', { n: review.analysis_note_limit }) }}</p>
        <p v-else>{{ t('episodeReview.empty') }}</p>
        <div class="episode-review-batch">
          <button class="btn btn-xs" type="button"
            :disabled="loading || startingBatch || batch?.status === 'running' || !review.total_note_count" @click="startBatch">
            {{ t('episodeReview.batch.start') }}
          </button>
          <p>{{ t('episodeReview.batch.hint') }}</p>
          <p v-if="batch?.status === 'running'" role="status">
            {{ t('episodeReview.batch.progress', { done: batch.saved + batch.failed_shot_numbers.length, total: batch.total }) }}
          </p>
          <p v-else-if="batch" role="status">{{ t('episodeReview.batch.done', { saved: batch.saved, total: batch.total }) }}</p>
          <p v-if="batch?.failed_shot_numbers.length" role="status">
            {{ t('episodeReview.batch.failedShots', { shots: batch.failed_shot_numbers.join(', ') }) }}
          </p>
          <p v-if="batchError" role="alert">{{ t('episodeReview.batch.error') }}</p>
        </div>
        <p v-if="analysisError" role="alert">{{ analysisError }}</p>
        <p v-if="status" role="status">{{ status }}</p>
        <p v-if="notesChanged" role="status">{{ t('episodeReview.changed') }}</p>
        <details v-for="(entry, index) in review.entries" :key="entry.id" :open="index === 0" class="episode-review-result">
          <summary>{{ t('shotReview.analysis') }} · <time :datetime="entry.created_at">{{ formatDate(entry.created_at) }}</time></summary>
          <p>{{ t('episodeReview.basis', { used: entry.source_note_count, total: entry.total_note_count, shots: entry.source_shot_count }) }}</p>
          <div class="episode-review-content">{{ entry.content }}</div>
        </details>
      </template>
    </div>
  </details>
</template>

<script setup lang="ts">
import { startAiFeedback } from '~/composables/useAiFeedback'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError, episodeAPI, type ShotReviewBatch } from '~/composables/useApi'

const props = defineProps<{ episodeId: number; noteRevision: number; model?: string; configId?: number }>()
const emit = defineEmits<{ shotAnalysisSaved: [] }>()
const { t, locale } = useI18n()
const review = ref<Awaited<ReturnType<typeof episodeAPI.reviews>>>()
const isOpen = ref(false)
const loading = ref(false)
const analyzing = ref(false)
const loadError = ref(false)
const analysisError = ref('')
const status = ref('')
const batch = ref<ShotReviewBatch | null>(null)
const startingBatch = ref(false)
const batchError = ref(false)
let batchTimer: ReturnType<typeof setTimeout> | undefined
let batchRequestId = 0
let batchFeedback: ReturnType<typeof startAiFeedback> | undefined
let loadId = 0

const notesChanged = computed(() => {
  const newest = review.value?.entries[0]
  return newest && (newest.through_note_id !== review.value?.through_note_id || newest.total_note_count !== review.value?.total_note_count)
})
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }))

function formatDate(value: string) {
  return dateFormat.value.format(new Date(value))
}

function onToggle(event: Event) {
  isOpen.value = (event.currentTarget as HTMLDetailsElement).open
  if (isOpen.value) {
    void load()
    if (!startingBatch.value) void refreshBatch()
  }
}

onUnmounted(() => {
  clearTimeout(batchTimer)
  batchRequestId++
  batchFeedback?.dismiss()
  batchFeedback = undefined
})

function updateBatch(result: ShotReviewBatch | null) {
  if (result?.saved && result.saved !== batch.value?.saved) emit('shotAnalysisSaved')
  batch.value = result
  if (result?.status === 'running') batchTimer = setTimeout(refreshBatch, 1_500)
  else if (batchFeedback) {
    if (!result) batchFeedback.warning()
    else if (result.failed_shot_numbers.length || result.saved !== result.total) {
      batchFeedback.failure(t('episodeReview.batch.done', { saved: result.saved, total: result.total }))
    } else batchFeedback.success()
    batchFeedback = undefined
  }
}

async function refreshBatch() {
  clearTimeout(batchTimer)
  const requestId = ++batchRequestId
  try {
    const result = await episodeAPI.shotReviewBatch(props.episodeId)
    if (requestId !== batchRequestId) return
    batchError.value = false
    updateBatch(result.batch)
  } catch {
    if (requestId !== batchRequestId) return
    batchError.value = true
    if (batch.value?.status === 'running') batchTimer = setTimeout(refreshBatch, 3_000)
  }
}

async function startBatch() {
  if (startingBatch.value || batch.value?.status === 'running' || !review.value?.total_note_count) return
  clearTimeout(batchTimer)
  const requestId = ++batchRequestId
  startingBatch.value = true
  batchFeedback = startAiFeedback('review')
  batchError.value = false
  try {
    const result = await episodeAPI.analyzeAllShots(props.episodeId, {
      language: locale.value, model: props.model, config_id: props.configId,
    })
    if (requestId === batchRequestId) updateBatch(result.batch)
  } catch (cause) {
    if (requestId === batchRequestId) {
      batchError.value = true
      batchFeedback?.failure(cause)
      batchFeedback = undefined
    }
  } finally {
    startingBatch.value = false
  }
}

watch(() => props.noteRevision, () => {
  if (isOpen.value) void load()
})

async function load() {
  const requestId = ++loadId
  loading.value = true
  loadError.value = false
  try {
    const result = await episodeAPI.reviews(props.episodeId)
    if (loadId === requestId) review.value = result
  } catch {
    if (loadId === requestId) loadError.value = true
  } finally {
    if (loadId === requestId) loading.value = false
  }
}

async function analyze() {
  if (loading.value || analyzing.value || !review.value?.total_note_count) return
  analyzing.value = true
  analysisError.value = ''
  status.value = ''
  const feedback = startAiFeedback('review')
  try {
    const entry = await episodeAPI.analyzeReviews(props.episodeId, {
      language: locale.value, model: props.model, config_id: props.configId,
    })
    if (review.value && !review.value.entries.some(result => result.id === entry.id)) review.value.entries.unshift(entry)
    status.value = t('shotReview.analysisSaved')
    feedback.success()
    await load()
  } catch (cause) {
    feedback.failure(cause)
    analysisError.value = t(cause instanceof ApiError && cause.status === 409 ? 'episodeReview.busy' : 'shotReview.analysisFailed')
  } finally {
    analyzing.value = false
  }
}
</script>

<style scoped>
.episode-reviews { padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; color: var(--text-1); font-size: 12px; }
.episode-reviews summary { cursor: pointer; color: var(--text-0); font-weight: 650; }
.episode-review-body { margin-top: 8px; }
.episode-review-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.episode-review-batch { margin: 8px 0; padding-top: 8px; border-top: 1px solid var(--border); }
.episode-review-result { border-top: 1px solid var(--border); padding: 8px 0; }
.episode-review-content { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
