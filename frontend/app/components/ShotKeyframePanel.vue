<template>
  <details class="keyframe-panel" :open="standalone || undefined">
    <summary>
      <strong>{{ t('videoWorkspace.opening.title') }}</strong>
      <span class="opening-status">{{ t(activeFrame ? 'videoWorkspace.opening.custom' : continuity.visual.customOpening ? 'keyframes.continuity.missing' : 'videoWorkspace.opening.auto') }}</span>
    </summary>
    <div class="opening-body">
      <p v-if="!activeFrame && continuity.visual.customOpening" role="status">{{ t('keyframes.continuity.openingHelp') }}</p>
      <p v-else-if="!activeFrame">{{ t(incomingAnchor ? 'videoWorkspace.opening.previousHelp' : 'videoWorkspace.opening.autoHelp') }}</p>
      <figure v-if="effectiveOpening" class="current-opening">
        <a :href="effectiveOpening" target="_blank" rel="noopener">
          <img :src="effectiveOpening" :alt="t('videoWorkspace.opening.activeImage')" loading="lazy" />
        </a>
      </figure>
      <fieldset class="visual-continuity" :disabled="renderPending">
        <legend>{{ t('keyframes.continuity.title') }}</legend>
        <label v-for="field in continuityFields" :key="field" class="field">
          {{ t(`keyframes.continuity.${field}`) }}
          <textarea :value="continuity.visual[field]" maxlength="500" rows="2"
            :placeholder="t(`keyframes.continuity.${field}Example`)"
            @input="updateVisualState(field, $event.target.value)" />
        </label>
        <label class="field">
          {{ t('keyframes.continuity.face') }}
          <textarea :value="continuity.face" maxlength="500" rows="2"
            :placeholder="t('keyframes.continuity.faceExample')"
            @input="emit('update:continuity', { ...continuity, face: $event.target.value })" />
        </label>
        <label class="keyframe-source-choice">
          <input type="checkbox" :checked="continuity.visual.customOpening"
            @change="updateVisualState('customOpening', $event.target.checked)" />
          {{ t('keyframes.continuity.requireOpening') }}
        </label>
        <button type="button" class="btn btn-xs" :disabled="savingContinuity || !continuityDirty"
          @click="emit('save-continuity')">
          {{ t(savingContinuity ? 'keyframes.continuity.saving' : 'keyframes.continuity.save') }}
        </button>
      </fieldset>
      <div class="keyframe-actions">
        <button type="button" class="btn btn-sm btn-primary"
          :disabled="generating || renderingBlocking || !draftPrompt.trim()" @click="generateKeyframe">
          {{ t(generating ? 'videoWorkspace.opening.generating' : 'videoWorkspace.opening.generate') }}
        </button>
        <button v-if="activeFrame && !continuity.visual.customOpening" type="button" class="btn btn-sm" :disabled="saving || renderPending" @click="useAutomaticAnchor">
          {{ t('videoWorkspace.opening.useAutomatic') }}
        </button>
      </div>
      <label v-if="positionStills.length" class="field">
        {{ t('videoWorkspace.opening.positionStill') }}
        <select class="input" :value="positionStill" :disabled="saving || renderPending"
          @change="emit('update:position-still', $event.target.value)">
          <option value="">{{ t('videoWorkspace.opening.noPositionStill') }}</option>
          <option v-for="still in positionStills" :key="still.path" :value="still.path">Shot {{ still.number }}</option>
        </select>
      </label>
      <figure v-if="selectedPositionStill" class="current-opening">
        <img :src="selectedPositionStill.url" :alt="t('videoWorkspace.opening.positionStill')" loading="lazy" />
        <button type="button" class="btn btn-sm" :disabled="saving || renderPending" @click="usePositionStill">
          {{ t('videoWorkspace.opening.useImage') }}
        </button>
      </figure>
      <label class="field import-field" @dragover.prevent @drop.prevent="readImage($event.dataTransfer.files[0])">
        {{ t('videoWorkspace.opening.upload') }}
        <input type="file" accept="image/png,image/jpeg,image/webp" :disabled="saving" @change="chooseImage" />
      </label>
      <p v-if="generationTask?.status === 'failed'" role="status">
        {{ generationTask.error_msg || t('videoWorkspace.opening.generationFailed') }}
      </p>
      <figure v-if="generatedUrl && generatedUrl !== activeFrame && !preview && !generating" class="current-opening">
        <figcaption>{{ t('videoWorkspace.opening.generated') }}</figcaption>
        <img :src="generatedUrl" :alt="t('videoWorkspace.opening.generated')" />
        <button type="button" class="btn btn-sm" :disabled="saving || reviewing" @click="reviewGenerated">
          {{ t('videoWorkspace.opening.review') }}
        </button>
      </figure>

      <div v-if="preview" class="opening-preview">
        <div class="preview" :style="{ aspectRatio: ratio }">
          <img :src="preview" :alt="t('videoWorkspace.opening.preview')" :style="{ objectFit: crop ? 'cover' : 'contain' }" />
        </div>
        <label v-if="ratioMismatch">
          <input v-model="crop" type="checkbox" :disabled="saving" />
          {{ t('videoWorkspace.opening.crop', { ratio: aspectRatio }) }}
        </label>
        <div class="keyframe-actions">
          <button type="button" class="btn btn-sm btn-primary" :disabled="saving || renderPending" @click="saveImage">
            {{ t('videoWorkspace.opening.useImage') }}
          </button>
          <button type="button" class="btn btn-sm" :disabled="saving" @click="clearPreview">
            {{ t('videoWorkspace.opening.discardPreview') }}
          </button>
        </div>
      </div>
      <p v-if="renderPending">{{ t('videoWorkspace.opening.waitForVideo') }}</p>
      <p v-if="message" role="status">{{ message }}</p>

      <details class="opening-options">
        <summary>{{ t('videoWorkspace.opening.options') }}</summary>
        <figure v-if="incomingAnchor && effectiveOpening !== incomingAnchor" class="current-opening">
          <figcaption>{{ t('videoWorkspace.opening.previousImage') }}</figcaption>
          <img :src="incomingAnchor" :alt="t('videoWorkspace.opening.previousImage')" loading="lazy" />
        </figure>
        <label class="keyframe-source-choice">
          <input type="checkbox" :checked="keyframeFromCharacter" :disabled="generating || renderingBlocking"
            @change="changeKeyframeSource($event.target.checked)" />
          Gunakan foto karakter sebagai acuan utama
        </label>
        <ol v-if="references.length" class="references">
          <li v-for="(reference, index) in references" :key="reference.url">
            <a :href="reference.url" target="_blank" rel="noopener">
              <img :src="reference.url" alt="" loading="lazy" />
              Gambar {{ index + 1 }} · {{ reference.label }}
            </a>
          </li>
        </ol>
        <label class="field">
          Instruksi gambar untuk AI
          <textarea v-model="draftPrompt" class="textarea" rows="6" />
        </label>
        <button type="button" class="btn btn-xs" @click="copyPrompt">{{ t('videoWorkspace.opening.copyPrompt') }}</button>
        <details class="blocking-layout" @toggle="loadBlocking($event.target.open)">
          <summary>Posisi tokoh dan kamera (Blender)</summary>
          <p v-if="loadingBlocking" role="status">Memuat denah…</p>
          <div v-else-if="blockingError">
            <p role="alert">{{ blockingError }}</p>
            <button type="button" class="btn btn-xs" @click="loadBlocking(true)">Coba lagi</button>
          </div>
          <form v-else-if="blockingLayout" @submit.prevent="renderBlocking">
            <template v-if="blockingLayout.cast.length">
              <button v-if="blockingLayout.previous" type="button" class="btn btn-xs"
                :disabled="renderingBlocking" @click="copyPreviousBlocking">
                Salin posisi dari shot {{ blockingLayout.previous.shot_number }}{{ blockingLayout.previous.from_previous_episode ? ' episode sebelumnya' : '' }}
              </button>
              <div class="blocking-map" aria-hidden="true">
                <span v-for="(actor, index) in blockingActors" :key="actor.character_id" class="blocking-marker"
                  :style="{ left: `${(actor.x_m + 2.5) * 18 + 5}%`, top: `${actor.y_m * 32 + 10}%` }">
                  <i :style="{ transform: `rotate(${actor.yaw_deg + 180}deg)` }" />
                  {{ index + 1 }}
                </span>
              </div>
              <fieldset v-for="(actor, index) in blockingActors" :key="actor.character_id" :disabled="renderingBlocking">
                <legend>{{ index + 1 }}. {{ blockingLayout.cast.find(item => item.id === actor.character_id)?.name }}</legend>
                <div class="blocking-fields">
                  <label class="field">X kiri/kanan (m)
                    <input v-model.number="actor.x_m" type="number" min="-2.5" max="2.5" step="0.01" required />
                  </label>
                  <label class="field">Y kedalaman (m)
                    <input v-model.number="actor.y_m" type="number" min="0" max="2.5" step="0.01" required />
                  </label>
                  <label class="field">Arah hadap (°)
                    <input v-model.number="actor.yaw_deg" type="number" min="-180" max="180" step="1" required />
                  </label>
                  <label class="field">Pose
                    <select v-model="actor.pose"><option value="standing">Berdiri</option><option value="sitting">Duduk</option></select>
                  </label>
                </div>
                <button v-if="blockingActors.length > 1" type="button" class="btn btn-xs btn-ghost"
                  @click="blockingActors.splice(index, 1)">Keluarkan dari denah</button>
              </fieldset>
              <label v-if="availableBlockingCast.length && blockingActors.length < 8" class="field">
                Tambah karakter
                <select :value="''" :disabled="renderingBlocking" @change="addBlockingActor($event)">
                  <option value="" disabled>Pilih karakter</option>
                  <option v-for="actor in availableBlockingCast" :key="actor.id" :value="actor.id">{{ actor.name }}</option>
                </select>
              </label>
            </template>
            <template v-else>
              <label class="field">
                Posisi dua tokoh
                <select v-model="blockingPose" :disabled="renderingBlocking">
                  <option value="standing">Berdiri berdampingan</option>
                  <option value="sitting">Duduk berdampingan</option>
                  <option value="facing">Berdiri berhadapan</option>
                </select>
              </label>
              <label class="field">
                Jarak antartokoh (m)
                <input v-model.number="blockingDistance" type="number" min="0.2" max="5" step="0.01" required :disabled="renderingBlocking" />
              </label>
            </template>
            <div class="blocking-fields">
              <label class="field">Kamera kiri/kanan (°)
                <input v-model.number="blockingAzimuth" type="number" min="-80" max="80" step="1" required :disabled="renderingBlocking" />
              </label>
              <label class="field">Tinggi kamera
                <select v-model="blockingAngle" :disabled="renderingBlocking">
                  <option value="">Ikuti storyboard</option>
                  <option value="eye-level">Sejajar mata</option>
                  <option value="low-angle">Rendah</option>
                  <option value="high-angle">Tinggi</option>
                </select>
              </label>
            </div>
            <button type="submit" class="btn btn-xs" :disabled="renderingBlocking || generating">
              {{ renderingBlocking ? 'Merender denah...' : 'Buat denah untuk gambar pembuka' }}
            </button>
          </form>
        </details>
        <section v-if="videoReferences.length">
          <strong>Referensi video sebelum render</strong>
          <p>Gunakan @NamaKarakter di prompt agar nomor gambar disesuaikan saat render.</p>
          <ol class="references">
            <li v-for="(reference, index) in videoReferences" :key="reference.url">
              <a :href="reference.url" target="_blank" rel="noopener">
                <img :src="reference.url" alt="" loading="lazy" />
                Gambar {{ index + 1 }} · {{ referenceRole[reference.role] }}{{ reference.label ? ` · ${reference.label}` : '' }}
              </a>
            </li>
          </ol>
        </section>
        <details v-if="renderedVideo" @toggle="reviewExpanded = $event.currentTarget.open">
          <summary>Periksa gambar pada video jadi</summary>
          <p v-if="staleRenderedKeyframe" role="status">Video ini memakai frame pembuka berbeda dari sumber yang aktif sekarang.</p>
          <div class="comparison">
            <figure v-if="renderedKeyframe">
              <figcaption>Gambar pembuka yang dipakai pada video ini</figcaption>
              <img :src="renderedKeyframe" alt="Gambar acuan yang tercatat pada tugas render" />
            </figure>
          </div>
          <p>Pilih bagian untuk melihatnya di pemutar video adegan.</p>
          <label class="field">
            <input v-model="denseReview" type="checkbox" />
            {{ t('videoWorkspace.opening.reviewContactSheet') }}
          </label>
          <div class="frame-review">
            <button v-for="(sample, index) in reviewSamples" :key="sample.label" type="button" class="btn btn-xs"
              @click="seekReviewFrame(sample.fraction)">
              <img v-if="reviewFrames[index]" :src="reviewFrames[index]" alt="" />
              {{ sample.label }}
            </button>
          </div>
          <ol v-if="renderedReferences.length" class="references">
            <li v-for="(url, index) in renderedReferences" :key="url">
              <a :href="url" target="_blank" rel="noopener">
                <img :src="url" alt="" loading="lazy" />
                Referensi pada render {{ index + 1 }}
              </a>
            </li>
          </ol>
        </details>
      </details>
    </div>
  </details>
</template>

<script setup>
import { startAiFeedback, waitForAiTask, reportAiTask } from '~/composables/useAiFeedback'
import { writeClipboardText } from '~/utils/clipboard'
import { useI18n } from 'vue-i18n'
import { blenderAPI, uploadAPI, storyboardAPI } from '~/composables/useApi'

const props = defineProps({
  standalone: Boolean,
  shotId: { type: Number, required: true },
  prompt: { type: String, required: true },
  generate: { type: Function, required: true },
  generateBlocking: { type: Function, required: true },
  generationTask: { type: Object, default: null },
  references: { type: Array, required: true },
  positionStills: { type: Array, default: () => [] },
  positionStill: { type: String, default: '' },
  keyframeFromCharacter: Boolean,
  videoReferences: { type: Array, default: () => [] },
  continuity: { type: Object, required: true },
  savingContinuity: Boolean,
  continuityDirty: Boolean,
  aspectRatio: { type: String, required: true },
  activeFrame: { type: String, default: '' },
  incomingAnchor: { type: String, default: '' },
  renderPending: { type: Boolean, default: false },
  renderedKeyframe: { type: String, default: '' },
  staleRenderedKeyframe: Boolean,
  renderedReferences: { type: Array, default: () => [] },
  renderedVideo: { type: String, default: '' },
  reviewPlayer: { type: Object, default: null },
})
const emit = defineEmits(['saved', 'update:keyframe-from-character', 'update:continuity', 'save-continuity', 'update:position-still'])
const { t } = useI18n()
const continuityFields = ['start', 'change', 'end']
const effectiveOpening = computed(() => props.activeFrame || (props.continuity.visual.customOpening ? '' : props.incomingAnchor))
function updateVisualState(field, value) {
  emit('update:continuity', { ...props.continuity, visual: { ...props.continuity.visual, [field]: value } })
}
const selectedPositionStill = computed(() => props.positionStills.find(still => still.path === props.positionStill))
const draftPrompt = ref(props.prompt)
watch(() => props.prompt, (next, previous) => {
  if (draftPrompt.value === previous) draftPrompt.value = next
})
const customKeyframePrompts = new Map()
async function changeKeyframeSource(fromCharacter) {
  const oldMode = props.keyframeFromCharacter
  if (draftPrompt.value === props.prompt) customKeyframePrompts.delete(oldMode)
  else customKeyframePrompts.set(oldMode, draftPrompt.value)
  emit('update:keyframe-from-character', fromCharacter)
  await nextTick()
  draftPrompt.value = customKeyframePrompts.get(fromCharacter) ?? props.prompt
}

const referenceRole = { face: 'Potret wajah', costume: 'Gambar karakter', scene: 'Lokasi', prop: 'Properti', opening: 'Frame pembuka' }
const summarySamples = [
  { label: 'Awal', fraction: 0 },
  { label: 'Tengah', fraction: 0.5 },
  { label: 'Akhir', fraction: 1 },
]
const reviewSamples = ref(summarySamples)
const denseReview = ref(false)
const reviewFrames = ref([])

function frameTime(duration, fraction) {
  return Math.min(Math.max(0, duration - 0.08), Math.max(0.08, duration * fraction))
}

function seekReviewFrame(fraction) {
  const video = props.reviewPlayer
  if (video && Number.isFinite(video.duration)) {
    video.pause()
    video.currentTime = frameTime(video.duration, fraction)
    video.scrollIntoView({ block: 'nearest' })
    video.focus({ preventScroll: true })
  }
}
const preview = ref('')
const width = ref(0)
const height = ref(0)
const reviewExpanded = ref(false)
watch([reviewExpanded, () => props.renderedVideo, denseReview], async ([isOpen, url, dense], _, onCleanup) => {
  reviewFrames.value = []
  reviewSamples.value = summarySamples
  if (!url) reviewExpanded.value = false
  if (!isOpen || !url) return
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(dense ? 30000 : 12000)])
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.preload = 'auto'
  function waitFor(event) {
    return new Promise((resolve, reject) => {
      const listeners = new AbortController()
      const finish = callback => () => {
        listeners.abort()
        signal.removeEventListener('abort', abort)
        callback()
      }
      const abort = finish(reject)
      if (signal.aborted) return abort()
      signal.addEventListener('abort', abort, { once: true })
      video.addEventListener(event, finish(resolve), { once: true, signal: listeners.signal })
      video.addEventListener('error', finish(reject), { once: true, signal: listeners.signal })
    })
  }
  onCleanup(() => controller.abort())
  try {
    const loaded = waitFor('loadeddata')
    video.src = url
    await loaded
    if (!Number.isFinite(video.duration) || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = Math.max(1, Math.round(canvas.width * video.videoHeight / video.videoWidth))
    const context = canvas.getContext('2d')
    if (!context) return
    reviewSamples.value = dense
      ? Array.from({ length: Math.ceil(Math.min(video.duration, 30) * 2) }, (_, index) => ({
        label: `${(index / 2).toFixed(1)} s`, fraction: index / 2 / video.duration,
      }))
      : summarySamples
    for (const sample of reviewSamples.value) {
      const time = frameTime(video.duration, sample.fraction)
      if (Math.abs(video.currentTime - time) > 0.01) {
        const seeked = waitFor('seeked')
        video.currentTime = time
        await seeked
      }
      if (signal.aborted) return
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      reviewFrames.value.push(canvas.toDataURL('image/jpeg', 0.8))
    }
  } catch {
    // The player and seek buttons remain available for media that cannot be captured.
  } finally {
    video.removeAttribute('src')
    video.load()
  }
})
const crop = ref(false)
const message = ref('')
const saving = ref(false)
const submitting = ref(false)
const renderingBlocking = ref(false)
const blockingPose = ref('standing')
const blockingDistance = ref(0.85)
const blockingAzimuth = ref(0)
const blockingAngle = ref('')
const blockingLayout = ref(null)
const blockingActors = ref([])
const loadingBlocking = ref(false)
const blockingError = ref('')
const availableBlockingCast = computed(() => (blockingLayout.value?.cast ?? [])
  .filter(actor => !blockingActors.value.some(entry => entry.character_id === actor.id)))
const reviewing = ref(false)
const generating = computed(() => submitting.value
  || ['pending', 'queued', 'processing', 'running'].includes(props.generationTask?.status))
const generatedUrl = computed(() => {
  const path = props.generationTask?.local_path
  return props.generationTask?.status === 'completed' && path ? '/' + path.replace(/^\/+/, '') : ''
})
const ratio = computed(() => {
  const [w, h] = props.aspectRatio.split(':').map(Number)
  return w > 0 && h > 0 ? w / h : 16 / 9
})
const ratioMismatch = computed(() => Math.abs(width.value / height.value / ratio.value - 1) > 0.01)
let sourceFile
let sourceImage
let sourcePath
let loadVersion = 0

onBeforeUnmount(() => {
  loadVersion++
  if (preview.value) URL.revokeObjectURL(preview.value)
})

async function loadBlocking(open) {
  if (!open || blockingLayout.value || loadingBlocking.value) return
  loadingBlocking.value = true
  blockingError.value = ''
  try {
    const layout = await blenderAPI.layout(props.shotId)
    blockingActors.value = layout.actors
    blockingPose.value = layout.pose ?? 'standing'
    blockingDistance.value = layout.distance_m ?? 0.85
    blockingAzimuth.value = layout.camera_azimuth_deg ?? 0
    blockingAngle.value = layout.camera_angle ?? ''
    blockingLayout.value = layout
  } catch (error) {
    blockingError.value = error.message || 'Denah Blender gagal dimuat.'
  } finally {
    loadingBlocking.value = false
  }
}

function addBlockingActor(event) {
  const character_id = Number(event.target.value)
  if (!availableBlockingCast.value.some(actor => actor.id === character_id) || blockingActors.value.length >= 8) return
  blockingActors.value.push({ character_id, x_m: 0, y_m: 0.6, yaw_deg: 0, pose: 'standing' })
  event.target.value = ''
}

function copyPreviousBlocking() {
  const previous = new Map(blockingLayout.value.previous.actors.map(actor => [actor.character_id, actor]))
  blockingActors.value = blockingActors.value.map(actor => ({ ...(previous.get(actor.character_id) ?? actor) }))
  for (const actor of previous.values()) {
    if (blockingActors.value.length >= 8) break
    if (availableBlockingCast.value.some(character => character.id === actor.character_id)) blockingActors.value.push({ ...actor })
  }
}

async function renderBlocking() {
  if (renderingBlocking.value || generating.value) return
  const previousPrompt = props.prompt
  renderingBlocking.value = true
  message.value = ''
  try {
    const positioning = blockingActors.value.length
      ? { actors: blockingActors.value }
      : { pose: blockingPose.value, distance_m: blockingDistance.value }
    await props.generateBlocking(props.shotId, {
      ...positioning,
      camera_angle: blockingAngle.value || undefined,
      camera_azimuth_deg: blockingAzimuth.value,
    })
    await nextTick()
    if (draftPrompt.value !== props.prompt && draftPrompt.value !== previousPrompt) {
      const currentReferenceLines = props.references.map((item, i) => `Gambar ${i + 1} = ${item.label}`)
      const body = draftPrompt.value.replace(/^Gambar \d+ = .*$/gm, '').trim()
      draftPrompt.value = [currentReferenceLines.join('\n'), body].filter(Boolean).join('\n\n')
    }
    message.value = 'Denah ditambahkan ke referensi. Buat keyframe untuk melihat hasil fotorealistis.'
  } catch (error) {
    message.value = error.message || 'Gagal merender denah Blender.'
  } finally {
    renderingBlocking.value = false
  }
}

async function generateKeyframe() {
  if (generating.value || renderingBlocking.value || !draftPrompt.value.trim()) return
  submitting.value = true
  message.value = ''
  const feedback = startAiFeedback('opening')
  try {
    const id = await props.generate(props.shotId, draftPrompt.value.trim(), props.references.map(item => item.url), props.aspectRatio)
    void waitForAiTask(id).then(task => reportAiTask(task, feedback))
  } catch (error) {
    feedback.failure(error)
    message.value = error.message || 'Generate keyframe gagal.'
  } finally {
    submitting.value = false
  }
}

async function reviewGenerated() {
  if (reviewing.value || saving.value || !generatedUrl.value) return
  reviewing.value = true
  const url = generatedUrl.value
  const version = loadVersion
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Gambar hasil generate tidak bisa dimuat.')
    const blob = await response.blob()
    if (version !== loadVersion) return
    await readImage(blob, url)
  } catch (error) {
    message.value = error.message || 'Gambar hasil generate tidak bisa dimuat.'
  } finally {
    reviewing.value = false
  }
}

async function copyPrompt() {
  try {
    await writeClipboardText(draftPrompt.value)
    message.value = 'Prompt disalin.'
  } catch {
    message.value = 'Salin teks langsung dari kolom prompt.'
  }
}

function chooseImage(event) {
  void readImage(event.target.files[0])
  event.target.value = ''
}

function clearPreview() {
  loadVersion++
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
  sourceFile = undefined
  sourceImage = undefined
  sourcePath = ''
}

async function readImage(file, savedPath = '') {
  if (!file || saving.value) return
  const version = ++loadVersion
  message.value = ''
  if (!savedPath && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    message.value = 'Pilih file PNG, JPEG, atau WebP.'
    return
  }
  const url = URL.createObjectURL(file)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    if (version !== loadVersion) return
    if (preview.value) URL.revokeObjectURL(preview.value)
    sourceFile = file
    sourceImage = image
    sourcePath = savedPath
    width.value = image.naturalWidth
    height.value = image.naturalHeight
    crop.value = ratioMismatch.value
    preview.value = url
  } catch {
    if (version === loadVersion) message.value = 'Gambar tidak bisa dibuka.'
  } finally {
    if (preview.value !== url) URL.revokeObjectURL(url)
  }
}

async function useAutomaticAnchor() {
  if (saving.value || props.renderPending) return
  saving.value = true
  message.value = ''
  try {
    await storyboardAPI.update(props.shotId, { first_frame_image: null })
    emit('saved')
    message.value = t('videoWorkspace.opening.autoSaved')
  } catch (error) {
    message.value = error.message || 'Gagal mengaktifkan jangkar otomatis.'
  } finally {
    saving.value = false
  }
}

async function usePositionStill() {
  const still = selectedPositionStill.value
  if (!still || saving.value || props.renderPending) return
  saving.value = true
  message.value = ''
  try {
    await storyboardAPI.update(props.shotId, { first_frame_image: still.path.replace(/^\/+/, '') })
    emit('saved')
    message.value = t('videoWorkspace.opening.saved')
  } catch (error) {
    message.value = error.message || t('videoWorkspace.opening.generationFailed')
  } finally {
    saving.value = false
  }
}

async function saveImage() {
  if (!sourceFile || saving.value || props.renderPending) return
  saving.value = true
  message.value = ''
  try {
    let file = sourceFile
    let path = sourcePath
    if (crop.value && ratioMismatch.value) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.min(width.value, Math.round(height.value * ratio.value)))
      canvas.height = Math.max(1, Math.min(height.value, Math.round(width.value / ratio.value)))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Preview tidak bisa dipangkas.')
      context.drawImage(sourceImage, (width.value - canvas.width) / 2, (height.value - canvas.height) / 2,
        canvas.width, canvas.height, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Gambar hasil pangkas tidak bisa disimpan.')
      file = new File([blob], `keyframe-${props.shotId}.png`, { type: 'image/png' })
      path = ''
    }
    if (!path) path = (await uploadAPI.image(file)).url
    await storyboardAPI.update(props.shotId, { first_frame_image: path.replace(/^\/+/, '') })
    emit('saved')
    clearPreview()
    message.value = t('videoWorkspace.opening.saved')
  } catch (error) {
    message.value = error.message || 'Gagal menyimpan keyframe.'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.keyframe-panel { border: 1px solid var(--surface-outline); border-radius: var(--radius); background: var(--surface-raised); }
.keyframe-panel > summary { padding: 10px 12px; }
.opening-status { margin-inline-start: 8px; color: var(--text-2); font-size: 12px; }
.opening-body, .opening-preview { display: grid; gap: 10px; min-width: 0; }
.opening-body { padding: 0 12px 12px; }
.opening-body p { margin: 0; }
.opening-options { border-top: 1px solid var(--surface-outline); padding-top: 10px; }
.opening-options > :not(summary) { margin-block: 8px; }
.visual-continuity { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 10px; border: 1px solid var(--surface-outline); }
.visual-continuity button { justify-self: start; }
.current-opening, .opening-preview { width: min(100%, 420px); }
.current-opening img { max-height: 220px; object-fit: contain; object-position: center; background: var(--bg-2); }
.current-opening button { margin-top: 6px; }
.keyframe-source-choice { display:flex; align-items:center; gap:6px; }
.frame-review { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:6px; margin:8px 0; }
.frame-review button { display:grid; justify-items:center; gap:4px; }
.frame-review img { display:block; width:100%; height:auto; }
summary { cursor: pointer; }
.blocking-layout form { display: grid; gap: 6px; margin-top: 6px; }
.blocking-layout fieldset { min-width: 0; margin: 0; border: 1px solid var(--border, #464650); border-radius: 6px; }
.blocking-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 6px; }
.blocking-fields input, .blocking-fields select { width: 100%; min-width: 0; }
.blocking-map {
  position: relative;
  min-height: 104px;
  border: 1px solid var(--border, #464650);
  border-radius: 6px;
  background-image: linear-gradient(90deg, #8883 1px, transparent 1px), linear-gradient(#8883 1px, transparent 1px);
  background-size: 18% 32%;
  background-position: 5% 10%;
}
.blocking-marker {
  position: absolute;
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  isolation: isolate;
  background: var(--accent, #6254a6);
  color: white;
  font-size: 11px;
}
.blocking-marker i { position: absolute; inset: -4px; z-index: -1; }
.blocking-marker i::before {
  content: '';
  position: absolute;
  top: -4px;
  left: calc(50% - 4px);
  border-inline: 4px solid transparent;
  border-bottom: 6px solid var(--accent, #6254a6);
}
.keyframe-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.field { display: grid; gap: 4px; }
textarea { width: 100%; resize: vertical; }
.import-field { width: fit-content; max-width: 100%; }
.import-field input { max-width: 100%; }
.references, figure { margin: 0; }
.references { padding-left: 18px; }
.references img { width: 32px; height: 24px; object-fit: cover; vertical-align: middle; }
.preview { width: 100%; overflow: hidden; }
.preview img { width: 100%; height: 100%; }
figure img { display: block; width: 100%; }
.comparison { max-width: 220px; margin-block: 8px; }
</style>
