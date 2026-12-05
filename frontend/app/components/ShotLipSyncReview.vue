<template>
  <details class="video-disclosure">
    <summary>{{ t('videoWorkspace.lipReview.title') }}</summary>
    <form class="lip-review-form" @submit.prevent="measure">
      <label>
        {{ t('videoWorkspace.lipReview.cleanAudio') }}
        <input type="file" accept=".wav,audio/wav" :disabled="busy" @change="selectAudio" />
      </label>
      <label>
        {{ t('videoWorkspace.lipReview.offset') }}
        <input v-model.number="offset" class="input" type="number" min="0" step="0.001" :disabled="busy" />
      </label>
      <button class="btn btn-sm" type="submit" :disabled="busy || !audio">
        {{ t(busy ? 'videoWorkspace.lipReview.measuring' : 'videoWorkspace.lipReview.measure') }}
      </button>
      <p v-if="error" role="alert">{{ error }}</p>
      <dl v-if="report" aria-live="polite">
        <dt>{{ t('videoWorkspace.lipReview.correlation') }}</dt><dd>{{ display(report.correlation) }}</dd>
        <dt>{{ t('videoWorkspace.lipReview.faceCoverage') }}</dt><dd>{{ Math.round(report.faceCoverage * 100) }}%</dd>
        <dt>{{ t('videoWorkspace.lipReview.speakingOpening') }}</dt><dd>{{ display(report.speakingOpening) }}</dd>
        <dt>{{ t('videoWorkspace.lipReview.silentOpening') }}</dt><dd>{{ display(report.silentOpening) }}</dd>
        <dt>{{ t('videoWorkspace.lipReview.lag') }}</dt><dd>{{ display(report.bestLagFrames) }}</dd>
      </dl>
    </form>
  </details>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { storyboardAPI, type LipSyncMeasurement } from '~/composables/useApi'

const props = defineProps<{ shotId: number }>()
const { t } = useI18n()
const audio = ref<File>()
const offset = ref<number | ''>(0)
const busy = ref(false)
const error = ref('')
const report = ref<LipSyncMeasurement>()
const display = (value: number | null) => value ?? '—'

function selectAudio(event: Event) {
  audio.value = (event.target as HTMLInputElement).files?.[0]
  report.value = undefined
}

async function measure() {
  if (!audio.value || busy.value) return
  busy.value = true
  error.value = ''
  report.value = undefined
  try { report.value = await storyboardAPI.measureLipSync(props.shotId, audio.value, Number(offset.value)) }
  catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause) }
  finally { busy.value = false }
}
</script>

<style scoped>
.lip-review-form { display: grid; gap: 8px; padding: 8px 12px 12px; }
label { display: grid; gap: 6px; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; }
</style>
