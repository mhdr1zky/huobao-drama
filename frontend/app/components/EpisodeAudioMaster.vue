<template>
  <section class="audio-master" aria-labelledby="audio-master-title">
    <h3 id="audio-master-title">{{ t('title') }} <span v-if="state?.revision">· {{ t(state.stale ? 'stale' : 'locked') }}</span></h3>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="!state && busy" role="status">{{ t('loading') }}</p>
    <button v-if="error" class="btn btn-xs" type="button" :disabled="busy" @click="load">{{ t('retry') }}</button>
    <p v-if="state && !state.shots.length">{{ t('needsStoryboard') }}</p>
    <p v-if="state?.stale" role="status">{{ t('staleHelp') }}</p>
    <p v-else-if="state?.revision && !message">{{ t('readyHelp') }}</p>
    <div v-if="state?.shots.length && !state.revision" class="audio-master-ai">
      <label class="audio-master-range">
        {{ t('dialogueProvider') }}
        <select v-model="provider" :disabled="busy || generating || geminiKeyBusy" @change="loadGeminiKey">
          <option value="elevenlabs">ElevenLabs</option>
          <option value="gemini">Google AI Studio</option>
        </select>
      </label>
      <template v-if="provider === 'gemini'">
        <p class="dim">{{ t('geminiHelp') }}</p>
        <form class="audio-master-range gemini-key" @submit.prevent="saveGeminiKey(geminiKey)">
          <label>
            {{ geminiConfigured ? t('replaceGeminiKey') : 'API key' }}
            <input v-model="geminiKey" type="password" autocomplete="off" spellcheck="false" maxlength="512" :disabled="geminiKeyBusy || generating" />
          </label>
          <button type="submit" class="btn btn-xs" :disabled="geminiKeyBusy || generating || !geminiKey.trim()">
            {{ t(geminiKeySaving ? 'savingKey' : 'saveKey') }}
          </button>
          <button v-if="geminiConfigured" type="button" class="btn btn-xs" :disabled="geminiKeyBusy || generating"
            @click="saveGeminiKey('')">{{ t('removeKey') }}</button>
          <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener noreferrer">{{ t('getGeminiKey') }}</a>
        </form>
        <p v-if="geminiKeyError" role="alert">{{ geminiKeyError }}</p>
        <p v-else-if="geminiKeyNotice" class="dim" role="status">{{ geminiKeyNotice }}</p>
      </template>
      <template v-else>
        <label v-if="dialogueShotCount" class="audio-master-sfx-toggle">
          <input v-model="timelineMode" type="checkbox" :disabled="busy || generating" />
          {{ t('timelineMode') }}
        </label>
        <p class="dim">{{ t(usingTimeline ? 'timelineHelp' : 'generateAiHelp') }}</p>
        <div v-if="usingTimeline" class="audio-master-shot">
          <div class="audio-master-range">
            <button type="button" class="btn btn-sm" :disabled="busy || generating" @click="prepareTimeline()">
              {{ t(timelineReady ? 'refreshTimeline' : 'buildTimeline') }}
            </button>
            <span role="status">{{ clips.filter(Boolean).length }} / {{ rows.length }}</span>
            <button v-if="workingTurn !== null" type="button" class="btn btn-xs" @click="stopTimeline = true">{{ t('stopTimeline') }}</button>
          </div>
          <div class="turn-list">
            <div v-for="(row, index) in rows" :key="index" class="audio-master-turn">
              <strong>{{ t('turnNumber', { n: index + 1 }) }} · {{ t('shot', { number: row.number }) }}</strong>
              <span v-if="row.time"> · {{ row.time }}</span>
              <div>{{ row.line }}</div>
              <div class="audio-master-range">
                <audio v-if="row.clip" :src="`/${row.clip.audioUrl}?v=${row.clip.stamp}`" controls preload="none" />
                <button type="button" class="btn btn-xs" :disabled="busy || generating" @click="prepareTimeline(index)">
                  {{ t(workingTurn === index ? 'generatingShort' : row.clip ? 'redoTurn' : 'buildTurn') }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </template>
      <label class="audio-master-sfx-toggle">
        <input v-model="includeSfx" type="checkbox" :disabled="generating" /> {{ t(provider === 'gemini' ? 'includeElevenSfx' : 'includeSfx') }}
      </label>
      <label class="audio-master-sfx-toggle">
        <input v-model="includeBgm" type="checkbox" /> {{ t('includeBgm') }}
      </label>
      <label v-if="!usingTimeline" class="audio-master-sfx-toggle">
        <input v-model="autoExtract" type="checkbox" /> {{ t('autoExtract') }}
      </label>
      <button type="button" class="btn btn-sm btn-primary"
        :disabled="busy || generating || geminiKeyBusy || (usingTimeline && !timelineReady) || (provider === 'gemini' && !geminiConfigured)" @click="generateAi">
        {{ t(generating ? 'generatingShort' : usingTimeline ? 'assembleTimeline' : 'generateAi') }}
      </button>
    </div>
    <Teleport to="body">
      <div v-if="generating" class="am-overlay" role="status" aria-live="polite">
        <div class="am-card">
          <div class="am-spinner" aria-hidden="true"></div>
          <strong>{{ t('generatingTitle') }}</strong>
          <p class="am-sub dim">{{ autoExtract && !dialogueShotCount ? t('genSubPrepare') : t('genSub', { n: dialogueShotCount }) }}</p>
          <div class="am-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        </div>
      </div>
    </Teleport>
    <p v-if="audioUrl && audioUrl !== state?.revision?.audioUrl">{{ t('draftRecording') }}</p>
    <audio v-if="audioUrl" ref="player" :src="`/${audioUrl}`" controls @loadedmetadata="readDuration" />
    <button v-if="state?.revision" type="button" class="btn btn-sm btn-danger" :disabled="busy" @click="showDeleteConfirm = true">
      {{ t('deleteMaster') }}
    </button>
    <ConfirmDialog :open="showDeleteConfirm" :title="t('deleteMaster')" :message="t('deleteConfirm')"
      :loading="busy" @confirm="deleteMaster" @cancel="!busy && (showDeleteConfirm = false)" />
    <div v-if="state?.revision && !state.stale && dialogueShotCount" class="audio-master-range">
      <button v-if="!hasWordTiming" class="btn btn-sm" type="button" :disabled="busy" @click="verifyTiming">
        {{ verifying ? t('verifying') : t('verifyTiming') }}
      </button>
      <span v-if="!hasWordTiming" class="dim">{{ t('verifyHelp') }}</span>
      <button v-if="timelineEntries.length" class="btn btn-sm" type="button" :disabled="busy" @click="downloadTimeline">{{ t('downloadTimeline') }}</button>
    </div>
    <details v-if="state?.revision && !state.stale" class="audio-master-shot">
      <summary>{{ t('previewShots') }}</summary>
      <label>
        {{ t('chooseShot') }}
        <select v-model="previewShotId">
          <option :value="null" disabled>{{ t('chooseShot') }}</option>
          <option v-for="shot in state.shots" :key="shot.id" :value="shot.id">
            {{ t('shot', { number: shot.number }) }}{{ shot.title ? ` · ${shot.title}` : '' }}
          </option>
        </select>
      </label>
      <template v-if="previewShot">
        <audio :key="previewShot.audioUrl" :src="`/${previewShot.audioUrl}`" controls preload="none" />
        <a class="btn btn-xs" :href="`/${previewShot.audioUrl}`" :download="`audio-induk-${previewShot.storyboardNumber}.wav`">{{ t('download') }}</a>
      </template>
    </details>
    <details v-if="state?.shots.length || state?.revision" :key="state.revision?.id ?? 'unlocked'"
      :open="state.stale" class="audio-master-shot">
      <summary>{{ t(state.revision ? 'edit' : 'uploadOwn') }}</summary>
      <p>{{ t('help') }}</p>
      <form @submit.prevent="save">
        <fieldset :disabled="busy || generating">
          <label>{{ t('wav') }} <input type="file" accept=".wav,audio/wav,audio/x-wav" @change="upload" /></label>
          <span v-if="audioName">{{ audioName }}</span>
          <template v-if="durationMs">
            <label>{{ t('import') }} <input type="file" accept=".json,application/json" @change="importTimeline" /></label>
            <p>{{ t('boundaries') }}</p>
            <details v-for="(shot, index) in state.shots" :key="shot.id" class="audio-master-shot" :open="index === 0">
              <summary>{{ t('shot', { number: shot.number }) }}<template v-if="shot.title"> · {{ shot.title }}</template></summary>
              <p>{{ t('startsAt', { time: index ? draft[index - 1].endSec ?? '–' : 0 }) }}</p>
              <div v-if="index < state.shots.length - 1" class="audio-master-range">
                <label>{{ t('clipEnd') }} <input v-model.number="draft[index].endSec" type="number" min="0" :max="durationMs / 1000" step="0.001" /></label>
                <button class="btn btn-xs" type="button" @click="draft[index].endSec = playbackTime()">{{ t('mark') }}</button>
              </div>
              <p v-else>{{ t('endsAt', { time: durationMs / 1000 }) }}</p>
              <div v-for="(line, lineIndex) in shot.lines" :key="lineIndex" class="audio-master-turn">
                <p>{{ line }}</p>
                <div v-for="field in fields" :key="field" class="audio-master-range">
                  <label>{{ t(field) }}
                    <input v-model.number="draft[index].turns[lineIndex][field]" type="number" min="0" :max="durationMs / 1000" step="0.001"
                      @input="delete draft[index].turns[lineIndex].words" />
                  </label>
                  <button class="btn btn-xs" type="button" @click="markTurn(draft[index].turns[lineIndex], field)">{{ t('mark') }}</button>
                </div>
              </div>
            </details>
          </template>
          <div class="audio-master-range">
            <button class="btn btn-sm btn-primary" type="submit" :disabled="!durationMs || !state.shots.length">{{ t('lock') }}</button>
            <button v-if="state.revision" class="btn btn-sm" type="button" @click="release">{{ t('release') }}</button>
          </div>
        </fieldset>
      </form>
    </details>
  </section>
</template>

<script setup lang="ts">
import ConfirmDialog from '~/components/ConfirmDialog.vue'
import { startAiFeedback } from '~/composables/useAiFeedback'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { DialogueClip } from '~/composables/useApi'
import { useI18n } from 'vue-i18n'
import { ApiError, episodeAPI, settingsAPI, uploadAPI, type EpisodeAudioShot, type EpisodeAudioState, type EpisodeAudioTurn } from '~/composables/useApi'
import { parseDialogueSpeaker } from '../../../shared/video-audio.mjs'

const { t } = useI18n({ useScope: 'local', fallbackLocale: 'id', messages: {
  id: {
    timelineMode: 'Gunakan timeline dialog per giliran (disarankan jika transkripsi gagal)',
    timelineHelp: 'Buat dan dengarkan klip sebelum mengunci Audio Induk. Klip baru atau yang dibuat ulang memakai kredit ElevenLabs. Waktu mengikuti durasi klip, tanpa transkripsi per kata.',
    buildTimeline: 'Buat atau lanjutkan timeline dialog', refreshTimeline: 'Muat ulang timeline', stopTimeline: 'Berhenti setelah klip ini',
    turnNumber: 'Giliran {n}', buildTurn: 'Buat klip', redoTurn: 'Buat ulang', assembleTimeline: 'Susun dan kunci Audio Induk',
    title: 'Audio Induk', locked: 'Terkunci', stale: 'Perlu ditinjau', needsStoryboard: 'Buat papan cerita untuk menentukan batas audio tiap klip.',
    loading: 'Memuat Audio Induk…', retry: 'Muat ulang',
    readyHelp: 'Dengarkan hasilnya, lalu lanjut ke Gambar Pembuka untuk meninjau gambar pembuka tiap klip.',
    staleHelp: 'Papan Cerita atau audio per klip berubah. Periksa waktu dan kunci ulang sebelum membuat video.',
    previewShots: 'Pratinjau audio per klip', chooseShot: 'Pilih klip', download: 'Unduh WAV',
    verifyTiming: 'Verifikasi waktu per kata', verifying: 'Memeriksa rekaman…',
    verifyHelp: 'Opsional. Verifikasi waktu per kata memakai kredit ElevenLabs. Waktu per giliran sudah tersedia.',
    verified: 'Waktu per kata diperiksa dan disimpan pada Audio Induk.',
    downloadTimeline: 'Unduh jam-induk.json',
    edit: 'Sesuaikan waktu atau lepas kunci', uploadOwn: 'Pakai rekaman WAV sendiri', draftRecording: 'Rekaman baru, belum dikunci',
    help: 'Dengarkan rekaman lengkap episode, isi batas klip dan waktu dialog, lalu kunci. Potongannya akan dipakai sebagai audio klip untuk membuat video H3.',
    wav: 'WAV episode', import: 'Impor jam-induk.json', boundaries: 'Gunakan waktu dari awal WAV. Letakkan batas klip di jeda dialog.',
    shot: 'Klip {number}', startsAt: 'Awal klip {time} detik', endsAt: 'Akhir klip {time} detik', clipEnd: 'Akhir klip (detik)',
    startSec: 'Awal ucapan (detik)', endSec: 'Akhir ucapan (detik)', mark: 'Pakai posisi pemutar',
    lock: 'Kunci dan gunakan untuk video', release: 'Lepas kunci', invalidWav: 'Pilih berkas WAV episode.',
    invalidImport: 'Impor gagal. Pastikan giliran dan nama tokoh di jam-induk.json mengikuti dialog papan cerita.',
    imported: 'Waktu dialog diimpor. Periksa waktu dan batas klip sebelum mengunci.',
    incomplete: 'Isi semua batas klip dan awal serta akhir setiap ucapan.',
    saved: 'Audio Induk terkunci. Potongan WAV sekarang tersedia di setiap klip.',
    released: 'Kunci dilepas. Potongan WAV masih tersedia dan audio tiap klip bisa diedit kembali.', failed: 'Audio Induk tidak dapat dimuat.',
    deleteMaster: 'Hapus Audio Induk',
    deleteConfirm: 'Audio Induk dan potongan WAV dari rekaman ini akan dihapus. Naskah dan dialog papan cerita tetap tersimpan.',
    deleted: 'Audio Induk dihapus. Anda bisa membuat Audio Induk baru atau mengunggah WAV.',
    deleteCleanupFailed: 'Audio Induk sudah dilepas dari episode, tetapi sebagian file WAV gagal dihapus dari penyimpanan.',
    generateAi: 'Buat Audio Induk dengan AI', generatingShort: 'Membuat…', generatingTitle: 'Membuat Audio Induk dengan AI',
    generateAiHelp: 'Jika dialog masih kosong, aplikasi mengekstraknya dari naskah. Dialog panjang dibagi di batas giliran, lalu digabung. Waktu kata, jeda, efek suara, dan musik latar diselaraskan sebelum audio dikunci. Proses memakai kredit ElevenLabs.',
    dialogueProvider: 'Penyedia dialog',
    geminiHelp: 'Gemini membuat WAV per giliran dengan suara yang ditetapkan menurut urutan kemunculan tokoh. Aplikasi menyusun WAV per klip dan mengunci Audio Induk.',
    geminiKeySaved: 'kunci API Google AI Studio tersimpan.',
    geminiKeyRemoved: 'kunci API Google AI Studio dihapus.',
    geminiKeyRouteMissing: 'Backend belum memuat pengaturan Google AI Studio. Mulai ulang backend Huobao Drama, lalu coba lagi.',
    savingKey: 'Menyimpan…',
    replaceGeminiKey: 'kunci API baru', saveKey: 'Simpan kunci', removeKey: 'Hapus kunci', getGeminiKey: 'Buat kunci API di Google AI Studio',
    includeElevenSfx: 'Sertakan efek suara (memakai kunci API dan kredit ElevenLabs)',
    includeSfx: 'Sertakan efek suara', includeBgm: 'Sertakan musik latar (jika diunggah)',
    autoExtract: 'Isi dialog otomatis dari naskah (bila semua klip masih kosong)',
    genSub: '{n} klip berdialog', genSubPrepare: 'Menyiapkan dialog dari naskah, lalu membuat audio…',
    generated: 'Audio Induk terkunci. Dengarkan hasilnya, lalu lanjut ke Gambar Pembuka.',
    generatedExtracted: 'Dialog diekstrak dari naskah, lalu Audio Induk dikunci. Periksa dialog tiap klip bila perlu.',
  },
  en: {
    timelineMode: 'Use a per-turn dialogue timeline (recommended if transcription fails)',
    timelineHelp: 'Generate and review clips before locking the master. New and regenerated clips use ElevenLabs credits. Timing follows clip duration without word-level transcription.',
    buildTimeline: 'Build or resume dialogue timeline', refreshTimeline: 'Refresh timeline', stopTimeline: 'Stop after this clip',
    turnNumber: 'Turn {n}', buildTurn: 'Generate clip', redoTurn: 'Regenerate', assembleTimeline: 'Assemble and lock master audio',
    title: 'Master audio', locked: 'Locked', stale: 'Needs review', needsStoryboard: 'Create a storyboard to set the audio boundaries for each shot.',
    loading: 'Loading master audio…', retry: 'Reload',
    readyHelp: 'Listen, then continue to Keyframes to review the opening still for each shot.',
    staleHelp: 'The storyboard or shot audio changed. Review the timing and lock it again before rendering.',
    previewShots: 'Preview shot audio', chooseShot: 'Choose a shot', download: 'Download WAV',
    verifyTiming: 'Verify word timing', verifying: 'Checking recording…',
    verifyHelp: 'Optional word timing verification uses ElevenLabs credits. Turn timing is already available.',
    verified: 'Word timing was checked and saved with the master audio.',
    downloadTimeline: 'Download jam-induk.json',
    edit: 'Adjust timing or release lock', uploadOwn: 'Use your own WAV recording', draftRecording: 'New recording, not yet locked',
    help: 'Play one episode take, mark shot boundaries and dialogue times, then lock it. H3 uses the resulting WAV slices as shot audio.',
    wav: 'Episode WAV', import: 'Import jam-induk.json', boundaries: 'Enter times from the start of the WAV. Place cuts in dialogue pauses.',
    shot: 'Shot {number}', startsAt: 'Clip starts at {time} seconds', endsAt: 'Clip ends at {time} seconds', clipEnd: 'Clip end (seconds)',
    startSec: 'Speech start (seconds)', endSec: 'Speech end (seconds)', mark: 'Use playback position',
    lock: 'Lock for rendering', release: 'Release lock', invalidWav: 'Choose an episode WAV file.',
    invalidImport: 'Import failed. Check that jam-induk.json matches the storyboard speaker names and turn order.',
    imported: 'Dialogue times imported. Review the timing and shot boundaries before locking.',
    incomplete: 'Fill in each clip boundary and each speech start and end.',
    saved: 'Master audio locked. The WAV slices are now available on each shot.',
    released: 'Lock released. The WAV slices remain available and shot audio is editable again.', failed: 'Could not load master audio.',
    deleteMaster: 'Delete master audio',
    deleteConfirm: 'The master audio and WAV slices from this take will be deleted. The script and storyboard dialogue will be kept.',
    deleted: 'Master audio deleted. You can generate a new master or upload a WAV.',
    deleteCleanupFailed: 'The master audio was removed from the episode, but some WAV files could not be deleted from storage.',
    generateAi: 'Generate master audio with AI', generatingShort: 'Generating…', generatingTitle: 'Generating master audio with AI',
    generateAiHelp: 'If all dialogue fields are empty, the app extracts dialogue from the script. Long dialogue is split between turns and joined. Word timing, pauses, sound effects, and BGM are aligned before locking. This uses ElevenLabs credits.',
    dialogueProvider: 'Dialogue provider',
    geminiHelp: 'Gemini generates one WAV per turn and assigns voices in order of first appearance. The app assembles WAVs by shot and locks the master audio.',
    geminiKeySaved: 'Google AI Studio API key saved.',
    geminiKeyRemoved: 'Google AI Studio API key removed.',
    geminiKeyRouteMissing: 'The backend has not loaded Google AI Studio settings. Restart the Huobao Drama backend and try again.',
    savingKey: 'Saving…',
    replaceGeminiKey: 'New API key', saveKey: 'Save key', removeKey: 'Remove key', getGeminiKey: 'Create a Google AI Studio API key',
    includeElevenSfx: 'Include sound effects (uses an ElevenLabs API key and credits)',
    includeSfx: 'Include sound effects', includeBgm: 'Include BGM (when uploaded)',
    autoExtract: 'Fill dialogue from the script automatically (when all shots are empty)',
    genSub: '{n} shots with dialogue', genSubPrepare: 'Preparing dialogue from the script, then generating audio…',
    generated: 'Master audio locked. Listen, then continue to Keyframes.',
    generatedExtracted: 'Dialogue was extracted from the script, then the master audio was locked. Review each shot dialogue if needed.',
  },
} })

const props = defineProps<{ episodeId: number }>()
const emit = defineEmits<{ saved: []; loaded: [status: 'unlocked' | 'locked' | 'stale'] }>()
const fields = ['startSec', 'endSec'] as const
type DraftTurn = { startSec?: number | ''; endSec?: number | ''; words?: EpisodeAudioTurn['words'] }
const state = ref<EpisodeAudioState>()
const draft = ref<Array<{ endSec?: number | ''; turns: DraftTurn[] }>>([])
const player = ref<HTMLAudioElement>()
const audioUrl = ref('')
const audioName = ref('')
const durationMs = ref(0)
const busy = ref(false)
const error = ref('')
const message = ref('')
const showDeleteConfirm = ref(false)
const generating = ref(false)
const verifying = ref(false)
const provider = ref<'elevenlabs' | 'gemini'>('elevenlabs')
const geminiKey = ref('')
const geminiConfigured = ref(false)
const geminiKeyBusy = ref(false)
const geminiKeySaving = ref(false)
const geminiKeyError = ref('')
const geminiKeyNotice = ref('')
const includeSfx = ref(true)
const includeBgm = ref(true)
const autoExtract = ref(true)
const previewShotId = ref<number | null>(null)
const previewShot = computed(() => state.value?.revision?.timeline.find(shot => shot.shotId === previewShotId.value))

const dialogueShotCount = computed(() => state.value?.shots.filter(shot => shot.lines.length).length ?? 0)
const timelineMode = ref(false)
const usingTimeline = computed(() => provider.value === 'elevenlabs' && timelineMode.value && dialogueShotCount.value > 0)
const clips = ref<DialogueClip[]>([])
const workingTurn = ref<number | null>(null)
const stopTimeline = ref(false)
onUnmounted(() => { stopTimeline.value = true })
const rows = computed(() => {
  let index = 0
  let cursor = 0
  let known = true
  return (state.value?.shots ?? []).flatMap(shot => {
    const start = cursor
    const turns = shot.lines.map(line => {
      const clip = clips.value[index++]
      if (!clip) known = false
      const time = known ? `${((cursor + clip.startMs) / 1000).toFixed(2)}–${((cursor + clip.endMs) / 1000).toFixed(2)} s` : ''
      if (clip) cursor += clip.durationMs
      return { number: shot.number, line, clip, time }
    })
    cursor = Math.max(cursor, start + shot.durationMs)
    return turns
  })
})
const timelineReady = computed(() => rows.value.length > 0 && rows.value.every(row => row.clip))

function prepareTimeline(single?: number) {
  return perform(async () => {
    const current = state.value
    if (!current || current.revision) return
    stopTimeline.value = false
    try {
      for (const index of single === undefined ? rows.value.keys() : [single]) {
        if (stopTimeline.value) break
        workingTurn.value = index
        const replace = single !== undefined && !!clips.value[index]
        clips.value[index] = await episodeAPI.prepareDialogueTurn(props.episodeId, current.version, index, replace)
      }
    } catch (cause) {
      throw new Error(t('turnNumber', { n: (workingTurn.value ?? 0) + 1 }) + ' · ' + (cause instanceof Error ? cause.message : t('failed')))
    } finally {
      workingTurn.value = null
    }
  })
}
const timelineEntries = computed(() => state.value?.revision?.timeline.flatMap(shot => {
  const lines = shot.dialogue.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return shot.turns.map((turn, index) => ({
    siapa: parseDialogueSpeaker(lines[index]?.split(/[:：]/, 1)[0] ?? '').speaker,
    mulai: turn.startMs / 1000,
    selesai: turn.endMs / 1000,
    kata: turn.words?.map(word => [word.text, word.startMs / 1000, word.endMs / 1000]),
  }))
}) ?? [])
const hasWordTiming = computed(() => timelineEntries.value.length > 0 && timelineEntries.value.every(entry => entry.kata?.length))

function downloadTimeline() {
  const entries = timelineEntries.value.map((entry, giliran) => ({ giliran, ...entry }))
  const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'jam-induk.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function verifyTiming() {
  return perform(async () => {
    if (!state.value?.revision) return
    verifying.value = true
    try {
      apply(await episodeAPI.verifyAudioMaster(props.episodeId, state.value.version))
      message.value = t('verified')
      emit('saved')
    } finally {
      verifying.value = false
    }
  })
}

async function updateGeminiKey(operation: () => Promise<{ configured: boolean }>, saving = false) {
  if (geminiKeyBusy.value) return
  geminiKeyBusy.value = true
  geminiKeySaving.value = saving
  geminiKeyError.value = ''
  geminiKeyNotice.value = ''
  try {
    geminiConfigured.value = (await operation()).configured
    geminiKey.value = ''
    if (geminiConfigured.value || saving) {
      geminiKeyNotice.value = t(geminiConfigured.value ? 'geminiKeySaved' : 'geminiKeyRemoved')
    }
  } catch (cause) {
    geminiKeyError.value = cause instanceof ApiError && cause.status === 404
      ? t('geminiKeyRouteMissing')
      : cause instanceof Error ? cause.message : t('failed')
  } finally {
    geminiKeyBusy.value = false
    geminiKeySaving.value = false
  }
}

function loadGeminiKey() {
  if (provider.value === 'gemini') return updateGeminiKey(settingsAPI.geminiTts)
  geminiKey.value = ''
}

function saveGeminiKey(key: string) {
  return updateGeminiKey(() => settingsAPI.setGeminiTtsKey(key.trim()), true)
}

async function generateAi() {
  if (busy.value || generating.value) return
  generating.value = true
  error.value = ''
  message.value = ''
  const feedback = startAiFeedback('audio')
  const hadDialogue = dialogueShotCount.value
  try {
    const result = await episodeAPI.generateAudioMaster(props.episodeId, {
      provider: provider.value,
      timeline: usingTimeline.value && state.value ? { version: state.value.version, clips: clips.value } : undefined,
      include_sfx: includeSfx.value,
      include_bgm: includeBgm.value,
      auto_extract: autoExtract.value,
    })
    apply(result)
    message.value = !hadDialogue && dialogueShotCount.value ? t('generatedExtracted') : t('generated')
    feedback.success()
    emit('saved')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('failed')
    feedback.failure(cause, error.value)
  } finally {
    generating.value = false
  }
}

function apply(next: EpisodeAudioState) {
  if (next.version !== state.value?.version) clips.value = []
  state.value = next
  previewShotId.value = null
  audioUrl.value = next.revision?.audioUrl ?? ''
  audioName.value = next.revision?.audioName ?? ''
  durationMs.value = next.revision?.durationMs ?? 0
  const previous = new Map(next.revision?.timeline.map(shot => [shot.shotId, shot]))
  draft.value = next.shots.map(shot => {
    const last = previous.get(shot.id)
    const oldDialogue = last?.dialogue.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    const matches = JSON.stringify(oldDialogue) === JSON.stringify(shot.lines)
    return { endSec: last && last.endMs / 1000, turns: matches && last ? last.turns.map(turn => ({
      startSec: turn.startMs / 1000, endSec: turn.endMs / 1000, words: turn.words,
    })) : shot.lines.map(() => ({})) }
  })
  emit('loaded', next.stale ? 'stale' : next.revision ? 'locked' : 'unlocked')
}

async function perform(job: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try { await job() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : t('failed') }
  finally { busy.value = false }
}

const load = () => perform(async () => apply(await episodeAPI.audioMaster(props.episodeId)))
onMounted(load)

function readDuration() {
  if (player.value && Number.isFinite(player.value.duration) && audioUrl.value !== state.value?.revision?.audioUrl) {
    durationMs.value = Math.floor(player.value.duration * 1000 + 0.001)
  }
}

function selectedFile(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  return file
}

function upload(event: Event) {
  const file = selectedFile(event)
  if (!file) return
  return perform(async () => {
    if (!/\.wav$/i.test(file.name)) throw new Error(t('invalidWav'))
    const uploaded = await uploadAPI.audio(file)
    durationMs.value = 0
    audioUrl.value = uploaded.path
    audioName.value = file.name
    draft.value = state.value?.shots.map(shot => ({ turns: shot.lines.map(() => ({})) })) ?? []
  })
}

function playbackTime() { return player.value ? Math.round(player.value.currentTime * 1000) / 1000 : undefined }
function markTurn(turn: DraftTurn, field: typeof fields[number]) {
  turn[field] = playbackTime()
  delete turn.words
}

function importTimeline(event: Event) {
  const file = selectedFile(event)
  if (!file || !state.value) return
  return perform(async () => {
    const normalize = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
    const entries: unknown = await file.text().then(text => JSON.parse(text)).catch(() => null)
    const lines = state.value!.shots.flatMap(shot => shot.lines)
    if (!Array.isArray(entries) || entries.length !== lines.length) throw new Error(t('invalidImport'))
    const turns = entries.map((entry, index): DraftTurn => {
      const label = lines[index].match(/^([^:：]+)[:：]/)?.[1]
      if (!entry || entry.giliran !== index || !label || typeof entry.siapa !== 'string' ||
        normalize(parseDialogueSpeaker(label).speaker) !== normalize(entry.siapa) ||
        !Number.isFinite(entry.mulai) || !Number.isFinite(entry.selesai) || entry.selesai <= entry.mulai) throw new Error(t('invalidImport'))
      const words = Array.isArray(entry.kata) ? entry.kata.map((word: unknown) => {
        if (!Array.isArray(word) || typeof word[0] !== 'string' || !Number.isFinite(word[1]) || !Number.isFinite(word[2])) throw new Error(t('invalidImport'))
        return { text: word[0], startMs: Math.round(word[1] * 1000), endMs: Math.round(word[2] * 1000) }
      }) : undefined
      return { startSec: entry.mulai, endSec: entry.selesai, words }
    })
    let firstTurn = 0
    state.value!.shots.forEach((shot, index) => {
      draft.value[index].turns = turns.slice(firstTurn, firstTurn + shot.lines.length)
      firstTurn += shot.lines.length
      const end = draft.value[index].turns.at(-1)?.endSec
      const following = turns[firstTurn]?.startSec
      if (typeof end === 'number' && typeof following === 'number' && state.value!.shots[index + 1]?.lines.length && draft.value[index].endSec == null) {
        draft.value[index].endSec = Math.round((end + following) * 500) / 1000
      }
    })
    message.value = t('imported')
  })
}

const ms = (seconds: number | '' | undefined) => typeof seconds === 'number' && Number.isFinite(seconds) ? Math.round(seconds * 1000) : undefined

function save() {
  return perform(async () => {
    const current = state.value
    if (!current) return
    const shots = current.shots.map((shot, index): EpisodeAudioShot => {
      const startMs = index ? ms(draft.value[index - 1].endSec) : 0
      const endMs = index === current.shots.length - 1 ? durationMs.value : ms(draft.value[index].endSec)
      if (startMs === undefined || endMs === undefined) throw new Error(t('incomplete'))
      const turns = draft.value[index].turns.map(turn => {
        const start = ms(turn.startSec)
        const end = ms(turn.endSec)
        if (start === undefined || end === undefined) throw new Error(t('incomplete'))
        return { startMs: start, endMs: end, words: turn.words }
      })
      return { shotId: shot.id, startMs, endMs, turns }
    })
    apply(await episodeAPI.lockAudioMaster(props.episodeId, { version: current.version, audioUrl: audioUrl.value, audioName: audioName.value, shots }))
    message.value = t('saved')
    emit('saved')
  })
}

function release() {
  return perform(async () => {
    if (!state.value) return
    apply(await episodeAPI.releaseAudioMaster(props.episodeId, state.value.version))
    message.value = t('released')
    emit('saved')
  })
}

function deleteMaster() {
  return perform(async () => {
    const current = state.value
    try {
      if (!current?.revision) return
      player.value?.pause()
      const result = await episodeAPI.deleteAudioMaster(props.episodeId, current.version)
      apply(result)
      if (result.cleanupFailed) error.value = t('deleteCleanupFailed')
      else message.value = t('deleted')
      emit('saved')
    } finally {
      showDeleteConfirm.value = false
    }
  })
}
</script>

<style scoped>
.audio-master { border: 1px solid var(--border); border-radius: 8px; padding: 12px; }
summary { cursor: pointer; font-weight: 650; }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
audio { display: block; max-width: 100%; margin: 8px 0; }
.audio-master-shot { margin: 8px 0; padding: 8px; border: 1px solid var(--border); border-radius: 6px; }
.audio-master-turn { margin: 6px 0; padding: 4px 0; border-top: 1px solid var(--border); }
.turn-list { max-height: 360px; overflow: auto; font-size: 13px; overflow-wrap: anywhere; }
.turn-list audio { height: 34px; margin: 0; }
.audio-master-range { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 6px 0; }
.audio-master-range input { width: 7rem; }
.gemini-key input { width: min(16rem, 100%); }

.audio-master-ai { margin: 10px 0; padding: 10px; border: 1px dashed var(--border); border-radius: 8px; background: var(--bg-soft, #fafafa); }
.audio-master-ai .btn { gap: 6px; }
.audio-master-ai .dim { margin: 6px 0 0; font-size: 12px; }
.audio-master-sfx-toggle { display: flex; align-items: center; gap: 6px; font-size: 12px; margin-bottom: 8px; cursor: pointer; }
.audio-master-sfx-toggle input { cursor: pointer; }

.am-overlay {
  position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
  background: rgba(10, 12, 18, 0.55); backdrop-filter: blur(3px); animation: am-fade 0.18s ease;
}
.am-card {
  min-width: 320px; max-width: 90vw; padding: 28px 32px; border-radius: 14px; text-align: center;
  background: var(--bg, #111318); border: 1px solid var(--border); box-shadow: 0 18px 50px rgba(0,0,0,0.45);
  animation: am-pop 0.22s cubic-bezier(0.2, 0.8, 0.3, 1.1);
}
.am-card strong { display: block; margin-top: 16px; font-size: 15px; }
.am-sub { margin: 0; font-size: 12px; }

.am-spinner {
  width: 46px; height: 46px; margin: 0 auto; border-radius: 50%;
  border: 3px solid var(--border); border-top-color: var(--accent, #4f8cff);
  animation: am-spin 0.8s linear infinite;
}
.am-dots { display: flex; gap: 6px; justify-content: center; margin-top: 16px; }
.am-dots span { width: 7px; height: 7px; border-radius: 50%; background: var(--accent, #4f8cff); opacity: 0.25; animation: am-bounce 1.2s infinite; }
.am-dots span:nth-child(2) { animation-delay: 0.15s; }
.am-dots span:nth-child(3) { animation-delay: 0.3s; }

@keyframes am-spin { to { transform: rotate(360deg); } }
@keyframes am-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes am-pop { from { opacity: 0; transform: scale(0.94) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
@keyframes am-bounce { 0%, 60%, 100% { transform: translateY(0); opacity: 0.25; } 30% { transform: translateY(-5px); opacity: 1; } }
</style>
