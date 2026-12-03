<template>
  <details class="direction-panel" @toggle="loadPresets">
    <summary>
      {{ t('productionDirection.edit') }}
      <span v-if="currentStyle" class="dim">{{ currentStyle }}</span>
    </summary>
    <form class="direction-form" @submit.prevent="save">
      <p class="field-hint">{{ t('productionDirection.projectScope') }}</p>
      <ProductionDirectionFields v-model="draft" :presets="presets" :disabled="saving" />
      <button class="btn btn-primary btn-sm" type="submit" :disabled="saving">
        {{ t('common.save') }}
      </button>
    </form>
  </details>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { dramaAPI, stylePresetAPI } from '~/composables/useApi'
import { localizedStyleName } from '~/utils/style-presets'
import { toastError } from '~/composables/useToast'
import { toast } from 'vue-sonner'

const props = defineProps({ drama: { type: Object, required: true } })
const emit = defineEmits(['saved'])
const { t } = useI18n()
const presets = ref([])
const loaded = ref(false)
const saving = ref(false)
const draft = ref({})
const currentStyle = computed(() => localizedStyleName(
  presets.value.find(preset => preset.value === props.drama.style) || props.drama.style, t,
))

watch([
  () => props.drama.id,
  () => props.drama.style,
  () => props.drama.production_format,
  () => props.drama.genre,
  () => props.drama.mood,
], ([, style, format, genre, mood]) => {
  draft.value = {
    style: style || '',
    production_format: format || '',
    genre: genre || '',
    mood: mood || '',
  }
}, { immediate: true })

async function loadPresets(event) {
  if (!event.currentTarget.open || loaded.value) return
  try {
    presets.value = await stylePresetAPI.list()
    loaded.value = true
  } catch (error) {
    toastError(error)
  }
}

async function save() {
  saving.value = true
  const fields = { ...draft.value }
  try {
    await dramaAPI.update(props.drama.id, fields)
    emit('saved', fields)
    toast.success(t('productionDirection.saved'))
  } catch (error) {
    toastError(error)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.direction-panel { flex: 0 0 auto; max-height: min(60vh, 600px); overflow: auto; border-bottom: 1px solid var(--border); }
.direction-panel summary { padding: 10px 16px; cursor: pointer; font-weight: 600; }
.direction-panel summary span { margin-inline-start: 8px; font-size: 12px; font-weight: 400; }
.direction-form { display: grid; gap: 10px; padding: 0 16px 12px; }
.direction-form button { justify-self: start; }
</style>
