<template>
  <details class="dialogue-timing">
    <summary>{{ t(state?.timing ? 'dialogueTiming.ready' : state ? 'dialogueTiming.missing' : 'dialogueTiming.title') }}</summary>
    <p v-if="state?.timing">{{ t(state.timing.source === 'manual' ? 'dialogueTiming.manual' : 'dialogueTiming.generated') }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error" class="btn btn-xs" type="button" :disabled="busy" @click="load">{{ t('shotReview.retry') }}</button>
    <p v-if="saved" role="status">{{ t('dialogueTiming.saved') }}</p>
    <form v-if="state?.lines.length" @submit.prevent="save">
      <p>{{ t('dialogueTiming.hint') }}</p>
      <fieldset v-for="(line, index) in state.lines" :key="index" :disabled="busy">
        <legend>{{ line }}</legend>
        <div v-for="field in fields" :key="field" class="timing-range">
          <label>
            {{ t(field === 'startSec' ? 'dialogueTiming.start' : 'dialogueTiming.end') }}
            <input v-model.number="draft[index][field]" type="number" step="any" min="0" required />
          </label>
          <button type="button" class="btn btn-xs" :disabled="!player"
            @click="mark(index, field)">{{ t(field === 'startSec' ? 'dialogueTiming.markStart' : 'dialogueTiming.markEnd') }}</button>
        </div>
      </fieldset>
      <button class="btn btn-xs btn-primary" type="submit" :disabled="busy">{{ t('common.save') }}</button>
    </form>
  </details>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError, storyboardAPI, type DialogueTimingRange, type ShotDialogueTiming } from '~/composables/useApi'

const props = defineProps<{ shotId: number; player?: HTMLAudioElement | null }>()
const { t } = useI18n()
const fields = ['startSec', 'endSec'] as const
const state = ref<ShotDialogueTiming>()
const draft = ref<Array<Record<(typeof fields)[number], number | ''>>>([])
const busy = ref(false)
const saved = ref(false)
const error = ref('')

function apply(next: ShotDialogueTiming) {
  state.value = next
  draft.value = next.lines.map((_, index) => {
    const timing = next.timing?.timings[index]
    return timing ? { ...timing } : { startSec: '', endSec: '' }
  })
}

async function load() {
  busy.value = true
  saved.value = false
  error.value = ''
  try {
    apply(await storyboardAPI.dialogueTiming(props.shotId))
  } catch {
    error.value = t('dialogueTiming.loadFailed')
  } finally {
    busy.value = false
  }
}

function mark(index: number, field: (typeof fields)[number]) {
  if (props.player) draft.value[index][field] = Math.floor(props.player.currentTime * 100) / 100
}

async function save() {
  if (!state.value || busy.value) return
  const timings = draft.value.filter((range): range is DialogueTimingRange => range.startSec !== '' && range.endSec !== '')
  if (timings.length !== state.value.lines.length) return
  busy.value = true
  saved.value = false
  error.value = ''
  try {
    apply(await storyboardAPI.saveDialogueTiming(props.shotId, state.value.version, timings))
    saved.value = true
  } catch (cause) {
    error.value = t(cause instanceof ApiError && cause.status === 409 ? 'dialogueTiming.conflict' : 'dialogueTiming.saveFailed')
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.dialogue-timing { margin-top: 8px; padding: 8px; border: 1px solid var(--border); border-radius: 6px; }
summary { cursor: pointer; font-weight: 650; }
fieldset { min-width: 0; margin: 0 0 8px; padding: 6px; border: 1px solid var(--border); }
legend { max-width: 100%; overflow-wrap: anywhere; }
.timing-range { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 4px 0; }
.timing-range input { width: 5rem; margin-left: 4px; }
</style>
