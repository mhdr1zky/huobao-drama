import { useI18n } from 'vue-i18n'

const storageKey = 'huobao:workflow:h3'
const prism = 'h3_audio_driven'
const pi = 'pi_h3_2step'

export function useH3Workflow(audioMode) {
  const { t } = useI18n()
  const preference = useState(storageKey, () => {
    try { return localStorage.getItem(storageKey) === pi ? pi : prism }
    catch { return prism }
  })
  const native = computed(() => audioMode?.value === 'native')
  const h3Workflow = computed({
    get: () => native.value ? prism : preference.value,
    set(value) {
      if (native.value || ![pi, prism].includes(value)) return
      preference.value = value
      try { localStorage.setItem(storageKey, value) } catch {}
    },
  })
  const h3WorkflowOptions = computed(() => [
    { key: prism, model: t('episode.topbar.prismSteps') },
    { key: pi, model: t('episode.topbar.piH3Steps'),
      disabledReason: native.value ? t('audioIntegration.separate') : '' },
  ])
  return { h3Workflow, h3WorkflowOptions, PI_H3_PRESET: pi }
}
