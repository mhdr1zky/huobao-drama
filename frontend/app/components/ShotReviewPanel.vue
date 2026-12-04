<template>
  <details class="shot-reviews" @toggle="onToggle">
    <summary>{{ t('shotReview.title') }}</summary>
    <div v-if="loading && !loaded" role="status">{{ t('shotReview.loading') }}</div>
    <div v-else-if="!loaded && error">
      <p role="alert">{{ error }}</p>
      <button class="btn btn-xs" type="button" @click="load">{{ t('shotReview.retry') }}</button>
    </div>
    <template v-else-if="loaded">
      <form class="review-form" @submit.prevent="saveNote">
        <label class="field">
          {{ t('shotReview.category') }}
          <select v-model="category" :disabled="saving">
            <option v-for="item in categories" :key="item" :value="item">{{ t(`shotReview.categories.${item}`) }}</option>
          </select>
        </label>
        <label class="field">
          {{ t('shotReview.note') }}
          <textarea v-model="draft" class="textarea" rows="3" maxlength="2000" :disabled="saving"
            :placeholder="t('shotReview.placeholder')" required />
        </label>
        <div class="review-actions">
          <button class="btn btn-xs btn-primary" type="submit" :disabled="saving || !draft.trim()">
            {{ saving ? t('shotReview.saving') : t('shotReview.save') }}
          </button>
          <button class="btn btn-xs" type="button" :disabled="analyzing || saving || !!draft.trim() || !notes.length"
            @click="analyze">
            {{ analyzing ? t('shotReview.analyzing') : t(analyses.length ? 'shotReview.reanalyze' : 'shotReview.analyze') }}
          </button>
        </div>
      </form>
      <p v-if="notes.length" class="review-hint">{{ t('shotReview.hint') }}</p>
      <p v-if="draft.trim() && notes.length" class="review-hint">{{ t('shotReview.saveBeforeAnalysis') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="status" role="status">{{ status }}</p>

      <section v-if="analyses.length" class="review-analyses">
        <p v-if="analyses[0].through_note_id !== notes[0]?.id || analyses[0].source_note_count !== notes.length"
          role="status">{{ t('shotReview.newNotes') }}</p>
        <details v-for="(entry, index) in analyses" :key="entry.id" :open="index === 0">
          <summary>
            {{ t('shotReview.analysis') }} · <time :datetime="entry.created_at">{{ formatDate(entry.created_at) }}</time>
          </summary>
          <p class="review-hint">{{ t('shotReview.analysisBasis', { n: entry.source_note_count, id: entry.through_note_id }) }}</p>
          <p class="review-content">{{ entry.content }}</p>
        </details>
      </section>

      <h4 v-if="notes.length">{{ t('shotReview.history') }}</h4>
      <p v-else class="review-hint">{{ t('shotReview.empty') }}</p>
      <ul v-if="notes.length" class="review-history">
        <li v-for="entry in notes" :key="entry.id">
          <div class="review-hint">
            #{{ entry.id }} · {{ t(`shotReview.categories.${entry.category}`) }} ·
            <time :datetime="entry.created_at">{{ formatDate(entry.created_at) }}</time>
          </div>
          <p class="review-content">{{ entry.content }}</p>
        </li>
      </ul>
    </template>
  </details>
</template>

<script setup lang="ts">
import { startAiFeedback } from '~/composables/useAiFeedback'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError, storyboardAPI, type ShotReviewCategory, type ShotReviewEntry } from '~/composables/useApi'

const props = defineProps<{ shotId: number; reviewRevision: number; model?: string; configId?: number }>()
const emit = defineEmits<{ saved: [] }>()
const { t, locale } = useI18n()

const categories: ShotReviewCategory[] = ['visual', 'audio', 'continuity', 'workflow', 'other']
const category = ref<ShotReviewCategory>('visual')
const draft = ref('')
const entries = ref<ShotReviewEntry[]>([])
const notes = computed(() => entries.value.filter(entry => entry.kind === 'note'))
const analyses = computed(() => entries.value.filter(entry => entry.kind === 'analysis'))
const loading = ref(false)
const loaded = ref(false)
const saving = ref(false)
const analyzing = ref(false)
const error = ref('')
const status = ref('')
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }))

function formatDate(value: string) {
  return dateFormat.value.format(new Date(value))
}

function onToggle(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) void load()
}

watch(() => props.reviewRevision, () => {
  if (loaded.value || loading.value) void load()
})

let loadId = 0
async function load() {
  const requestId = ++loadId
  loading.value = true
  if (!loaded.value) error.value = ''
  try {
    const response = await storyboardAPI.reviews(props.shotId)
    if (requestId !== loadId) return
    const merged = new Map(entries.value.map(entry => [entry.id, entry]))
    for (const entry of response.entries) merged.set(entry.id, entry)
    entries.value = [...merged.values()].sort((a, b) => b.id - a.id)
    loaded.value = true
  } catch {
    if (requestId === loadId) error.value = t('shotReview.loadFailed')
  } finally {
    if (requestId === loadId) loading.value = false
  }
}

function addEntry(entry: ShotReviewEntry) {
  if (!entries.value.some(saved => saved.id === entry.id)) {
    entries.value.unshift(entry)
    entries.value.sort((a, b) => b.id - a.id)
  }
}

async function saveNote() {
  const content = draft.value.trim()
  if (saving.value || !content) return
  saving.value = true
  error.value = ''
  status.value = ''
  try {
    addEntry(await storyboardAPI.addReviewNote(props.shotId, category.value, content))
    emit('saved')
    draft.value = ''
    status.value = t('shotReview.saved')
  } catch {
    error.value = t('shotReview.saveFailed')
  } finally {
    saving.value = false
  }
}

async function analyze() {
  if (analyzing.value || saving.value || draft.value.trim() || !notes.value.length) return
  analyzing.value = true
  error.value = ''
  status.value = ''
  const feedback = startAiFeedback('review')
  try {
    addEntry(await storyboardAPI.analyzeReviews(props.shotId, {
      language: locale.value, model: props.model, config_id: props.configId,
    }))
    status.value = t('shotReview.analysisSaved')
    feedback.success()
  } catch (cause) {
    feedback.failure(cause)
    error.value = t(cause instanceof ApiError && cause.status === 409 ? 'shotReview.analysisBusy' : 'shotReview.analysisFailed')
  } finally {
    analyzing.value = false
  }
}
</script>

<style scoped>
.shot-reviews {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-1);
  font-size: 12px;
}
.shot-reviews summary { cursor: pointer; color: var(--text-0); font-weight: 650; }
.review-form { display: grid; gap: 8px; margin-top: 10px; }
.review-form select, .review-form textarea { width: 100%; }
.review-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.review-hint { color: var(--text-2); font-size: 11px; }
.review-analyses > details, .review-history > li {
  border-top: 1px solid var(--border);
  padding: 8px 0;
}
.review-history { list-style: none; margin: 0; padding: 0; }
.review-content { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
