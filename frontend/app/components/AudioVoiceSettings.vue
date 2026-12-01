<template>
  <section class="voice-settings card">
    <div class="voice-heading">
      <strong>{{ mode === 'native' ? t('audioIntegration.nativeTitle') : 'ElevenLabs' }}</strong>
      <span v-if="mode !== 'native'" class="tag">{{ t(configured ? 'audioIntegration.configured' : 'audioIntegration.noKey') }}</span>
    </div>
    <p v-if="mode !== 'native'" class="dim">{{ t('audioIntegration.keyHelp') }}</p>
    <template v-if="mode !== 'native'">
      <details :open="!configured">
        <summary>{{ t('audioIntegration.keySettings') }}</summary>
        <p class="dim">{{ t('audioIntegration.keyFallbackHelp') }}</p>
        <ul v-if="keys.length" class="voice-key-list">
          <li v-for="(key, index) in keys" :key="key.id" class="voice-key-row">
            <span>{{ index === 0 ? t('audioIntegration.primaryKey') : t('audioIntegration.backupKey', { n: index }) }}</span>
            <code v-if="key.last_four">••••{{ key.last_four }}</code>
            <button type="button" class="btn btn-sm btn-ghost" :disabled="busy" @click="removeKey(key.id)">
              {{ t('audioIntegration.removeKey') }}
            </button>
          </li>
        </ul>
        <form class="voice-key-form" @submit.prevent="saveKeys">
          <p :id="keyPasteHelpId" class="dim">{{ t('audioIntegration.keyPasteHelp') }}</p>
          <input v-for="(_, index) in pendingKeys" :key="index" v-model="pendingKeys[index]" class="input" type="password"
            autocomplete="new-password" :placeholder="t('audioIntegration.keyPlaceholder')"
            :aria-label="`${t('audioIntegration.keySettings')} ${index + 1}`" :aria-describedby="keyPasteHelpId"
            :disabled="busy" maxlength="512" @paste="pasteKeys($event, index)" />
          <div class="voice-key-row">
            <button type="button" class="btn btn-sm" :disabled="busy || pendingKeys.length >= maxKeys" @click="pendingKeys.push('')">
              {{ t('audioIntegration.addKeyField') }}
            </button>
            <button class="btn btn-sm btn-primary" :disabled="busy || !pendingKeys.some(key => key.trim())">{{ t('common.save') }}</button>
          </div>
        </form>
      </details>
      <p class="dim">{{ t('audioIntegration.autoVoiceHelp') }}</p>
    </template>
    <p v-if="error" role="alert" class="text-danger">{{ error }}</p>
    <div class="voice-cast">
    <div v-for="character in characters" :key="character.id" class="voice-character">
      <strong>{{ character.name }}</strong>
      <label v-if="mode !== 'native'" class="field">
        <span class="field-label">Voice ID ElevenLabs</span>
        <input v-model.trim="drafts[character.id].voice" class="input" type="text" maxlength="128" :placeholder="t('audioIntegration.manualVoice')" />
        <span class="dim">{{ t('audioIntegration.voiceIdHelp') }}</span>
      </label>
      <label class="field">
        <span class="field-label">{{ t('audioIntegration.voicePreset') }}</span>
        <select class="input" value="" @change="applyPreset(character.id, $event)">
          <option value="">{{ t('audioIntegration.customVoice') }}</option>
          <option v-for="preset in presets" :key="preset" :value="preset">{{ t(`audioIntegration.presets.${preset}`) }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field-label">{{ t('audioIntegration.direction') }}</span>
        <textarea v-model="drafts[character.id].direction" class="textarea" rows="3" maxlength="600" :placeholder="t('audioIntegration.directionHelp')"></textarea>
      </label>
      <button class="btn btn-sm" :disabled="busy || !dirty(character)" @click="saveVoice(character)">{{ t('audioIntegration.saveVoice') }}</button>
    </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, reactive, watch, onMounted, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { settingsAPI, characterAPI } from '~/composables/useApi'
import { toast } from 'vue-sonner'
const props = defineProps({ characters: { type: Array, default: () => [] }, mode: { type: String, default: 'separate' } })
const emit = defineEmits(['saved', 'configured'])
const { t } = useI18n()
const maxKeys = 20
const keyPasteHelpId = useId()
const pendingKeys = ref([''])
const keys = ref([])
const configured = computed(() => keys.value.length > 0)
const busy = ref(false)
const error = ref('')
const drafts = reactive({})
const presets = ['natural', 'warm', 'deep', 'bright', 'calm', 'firm']
watch(() => props.characters, characters => {
  for (const c of characters) drafts[c.id] = { voice: c.voice_id || c.voiceId || '', direction: c.voice_direction || c.voiceDirection || '' }
}, { immediate: true })
function dirty(c) { return drafts[c.id]?.voice !== (c.voice_id || c.voiceId || '') || drafts[c.id]?.direction !== (c.voice_direction || c.voiceDirection || '') }
function applyPreset(id, event) {
  if (event.target.value) drafts[id].direction = t(`audioIntegration.presetText.${event.target.value}`)
  event.target.value = ''
}
async function readStatus() {
  if (props.mode === 'native') return
  busy.value = true
  try { applySettings(await settingsAPI.elevenLabs()) }
  catch (err) { error.value = err.message }
  finally { busy.value = false }
}
function applySettings(settings) {
  keys.value = settings.keys
  emit('configured', settings.configured)
}
function pasteKeys(event, index) {
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (!/[\r\n,;]/.test(text)) return
  event.preventDefault()

  const pasted = text.split(/[\r\n,;]+/).map(key => key.trim()).filter(Boolean)
  if (!pasted.length) return

  const next = [...pendingKeys.value.slice(0, index), ...pasted, ...pendingKeys.value.slice(index + 1)]
  const filled = [...new Set(next.map(key => key.trim()).filter(Boolean))]
  if (filled.length > maxKeys) {
    error.value = t('audioIntegration.keyPasteLimit', { n: maxKeys })
    return
  }
  pendingKeys.value = filled
  error.value = ''
}
async function saveKeys() {
  const newKeys = pendingKeys.value.map(key => key.trim()).filter(Boolean)
  if (busy.value || !newKeys.length) return
  busy.value = true; error.value = ''
  try {
    applySettings(await settingsAPI.addElevenLabsKeys(newKeys))
    pendingKeys.value = ['']
    toast.success(t('audioIntegration.saved'))
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
async function removeKey(id) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    applySettings(await settingsAPI.removeElevenLabsKey(id))
    toast.success(t('audioIntegration.saved'))
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
async function saveVoice(character) {
  busy.value = true; error.value = ''
  try {
    await characterAPI.setElevenLabsVoice(character.id, drafts[character.id].voice.trim(), drafts[character.id].direction.trim())
    emit('saved'); toast.success(t('audioIntegration.saved'))
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
onMounted(readStatus)
</script>

<style scoped>
.voice-settings { padding: 16px; margin-bottom: 16px; color: var(--text-0); }
.voice-heading,.voice-key-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.voice-settings p { font-size:12px; line-height:1.6; margin:8px 0; }
.voice-settings summary { cursor:pointer; font-size:12px; margin:10px 0; }
.voice-key-list { list-style:none; padding:0; margin:12px 0; }
.voice-key-list li { margin:4px 0; }
.voice-key-form { display:grid; gap:8px; margin:12px 0; }
.voice-key-form p { margin:0; }
.voice-character { display:grid; gap:10px; border-top:1px solid var(--border); padding-top:14px; margin-top:14px; }
.voice-cast { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr)); gap:16px; }
.voice-character audio { max-width:100%; height:34px; }
.voice-character .btn { justify-self:start; }
.voice-character textarea { width:100%; resize:vertical; }
</style>
