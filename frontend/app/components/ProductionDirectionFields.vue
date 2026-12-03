<template>
  <fieldset class="direction-fields">
    <legend class="field-label">{{ t('productionDirection.title') }}</legend>
    <label class="field">
      <span class="field-label">{{ t('productionDirection.visualStyle') }}</span>
      <BaseSelect v-model="direction.style" :options="styleOptions" :placeholder="t('index.createDialog.stylePlaceholder')" searchable />
      <span v-if="description" class="field-hint">{{ description }}</span>
    </label>
    <div v-if="illustratedStyles.length" class="style-gallery" role="group" :aria-label="t('productionDirection.examples')">
      <button
        v-for="preset in illustratedStyles"
        :key="preset.value"
        type="button"
        class="style-card"
        :aria-pressed="direction.style === preset.value"
        @click="direction.style = preset.value"
      >
        <span class="style-still" :style="{ backgroundPosition: previewPosition(preset.value) }" aria-hidden="true" />
        <span class="style-name">{{ localizedStyleName(preset, t) }}</span>
      </button>
    </div>
    <div class="direction-inputs">
      <label v-for="field in fields" :key="field" class="field">
        <span class="field-label">{{ t(`productionDirection.fields.${field}.label`) }}</span>
        <input
          v-model.trim="direction[field]"
          class="input"
          maxlength="120"
          :placeholder="t(`productionDirection.fields.${field}.example`)"
        />
      </label>
    </div>
  </fieldset>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { localizedStyleDesc, localizedStyleName } from '~/utils/style-presets'

const props = defineProps({ presets: { type: Array, required: true } })
const direction = defineModel({ type: Object, required: true })
const { t } = useI18n()
const fields = ['production_format', 'genre', 'mood']
const previewOrder = [
  '3d', 'anime', 'ghibli', 'watercolor',
  'comic', 'guofeng', 'webtoon', 'noir',
  'dracin-modern', 'sitcom', 'stand-up', 'dracin-period',
  'horror', 'documentary', 'cyberpunk', 'romance',
]
const styleOptions = computed(() => {
  const options = props.presets.map(preset => ({ label: localizedStyleName(preset, t), value: preset.value }))
  const current = direction.value.style
  if (current && !options.some(option => option.value === current)) {
    options.unshift({ label: localizedStyleName(current, t), value: current })
  }
  return options
})
const illustratedStyles = computed(() => props.presets.filter(preset => previewOrder.includes(preset.value)))
const description = computed(() => localizedStyleDesc(props.presets.find(preset => preset.value === direction.value.style), t))

function previewPosition(style) {
  const index = previewOrder.indexOf(style)
  return `${(index % 4) * 100 / 3}% ${Math.floor(index / 4) * 100 / 3}%`
}
</script>

<style scoped>
.direction-fields { display: grid; gap: 12px; min-width: 0; padding: 12px 0 0; border: 0; margin: 0; }
.style-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(115px, 1fr)); gap: 8px; max-height: 252px; overflow: auto; padding: 3px; }
.style-card { display: flex; flex-direction: column; overflow: hidden; min-width: 0; padding: 0; border: 1px solid var(--border); border-radius: 8px; text-align: left; color: inherit; background: transparent; cursor: pointer; }
.style-card[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: -2px; }
.style-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.style-still { width: 100%; aspect-ratio: 4 / 3; background-image: url('/images/production-styles.webp'); background-size: 400% 400%; background-repeat: no-repeat; }
.style-name { padding: 6px 8px; font-size: 12px; }
.direction-inputs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
</style>
