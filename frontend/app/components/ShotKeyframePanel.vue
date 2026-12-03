<template>
  <details ref="panel" class="keyframe-panel" @toggle="expanded = $event.target.open">
    <summary class="video-inspector-label">Keyframe</summary>
    <p>Buat gambar pembuka dengan model gambar aplikasi atau impor hasil Chat AI.</p>
    <section class="opening-source">
      <strong>Sumber frame pembuka</strong>
      <p>{{ activeFrame ? 'Keyframe manual' : 'Ikuti jangkar otomatis' }}</p>
      <p v-if="activeFrame && incomingAnchor && activeFrame !== incomingAnchor">
        Keyframe ini berbeda dari akhir shot sebelumnya. Pakai untuk pergantian sudut yang disengaja.
      </p>
      <p v-if="!activeFrame && !incomingAnchor">Jangkar akan tersedia setelah frame akhir shot sebelumnya ada.</p>
      <div v-if="incomingAnchor || activeFrame" class="comparison">
        <figure v-if="incomingAnchor">
          <figcaption>Frame akhir shot sebelumnya</figcaption>
          <img :src="incomingAnchor" alt="Jangkar dari shot sebelumnya" loading="lazy" />
        </figure>
        <figure v-if="activeFrame">
          <figcaption>Keyframe manual aktif</figcaption>
          <img :src="activeFrame" alt="Keyframe manual aktif" loading="lazy" />
        </figure>
      </div>
      <button v-if="activeFrame" type="button" class="btn btn-xs" :disabled="saving || renderPending" @click="useAutomaticAnchor">
        Ikuti jangkar otomatis
      </button>
      <p v-if="renderPending">Perubahan sumber pembuka tersedia setelah render berjalan selesai.</p>
    </section>
    <label class="field facial-continuity">
      Kondisi wajah di shot ini
      <textarea :value="facialContinuity" maxlength="500" rows="2"
        placeholder="Contoh: Sun Jiao kembali ke warna kulit netral setelah sempat memerah."
        @input="$emit('update:facial-continuity', $event.target.value)" />
    </label>
    <button type="button" class="btn btn-xs" :disabled="savingFacialContinuity || !facialContinuityDirty"
      @click="$emit('save-facial-continuity')">
      {{ savingFacialContinuity ? 'Menyimpan…' : 'Simpan kondisi wajah' }}
    </button>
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
    <details class="blocking-layout">
      <summary>Denah 3D (Blender)</summary>
      <form @submit.prevent="renderBlocking">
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
        <button type="submit" class="btn btn-xs" :disabled="renderingBlocking || generating">
          {{ renderingBlocking ? 'Merender denah...' : 'Buat denah untuk keyframe' }}
        </button>
      </form>
    </details>
    <label class="keyframe-source-choice">
      <input type="checkbox" :checked="keyframeFromCharacter" :disabled="generating || renderingBlocking"
        @change="changeKeyframeSource($event.target.checked)" />
      Buat ulang frame pembuka dari referensi karakter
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
      Prompt final gambar
      <textarea v-model="draftPrompt" rows="6" />
    </label>
    <div class="keyframe-actions">
      <button type="button" class="btn btn-xs btn-primary" :disabled="generating || renderingBlocking || !draftPrompt.trim()" @click="generateKeyframe">
        {{ generating ? 'Membuat keyframe...' : 'Generate Keyframe' }}
      </button>
      <button type="button" class="btn btn-xs" @click="copyPrompt">Salin prompt</button>
    </div>
    <p v-if="generationTask?.status === 'failed'" role="status">
      {{ generationTask.error_msg || 'Generate keyframe gagal.' }}
    </p>
    <figure v-if="generatedUrl">
      <figcaption>Hasil generate otomatis</figcaption>
      <img :src="generatedUrl" alt="Hasil generate keyframe" />
      <button type="button" class="btn btn-xs" :disabled="saving || reviewing" @click="reviewGenerated">
        Tinjau dan gunakan hasil
      </button>
    </figure>

    <label class="field import-field" @dragover.prevent @drop.prevent="readImage($event.dataTransfer.files[0])">
      Impor gambar dari Chat AI
      <input type="file" accept="image/png,image/jpeg,image/webp" :disabled="saving" @change="chooseImage" />
    </label>
    <template v-if="preview">
      <div class="preview" :style="{ aspectRatio: ratio }">
        <img :src="preview" alt="Preview keyframe yang akan disimpan" :style="{ objectFit: crop ? 'cover' : 'contain' }" />
      </div>
      <div>{{ width }} × {{ height }}</div>
      <label v-if="ratioMismatch">
        <input v-model="crop" type="checkbox" :disabled="saving" />
        Pangkas bagian tengah ke {{ aspectRatio }}
      </label>
      <button type="button" class="btn btn-xs btn-primary" :disabled="saving || renderPending" @click="saveImage">
        Pakai sebagai First Frame
      </button>
    </template>
    <p v-if="message" role="status">{{ message }}</p>

    <section v-if="expanded && renderedVideo">
      <p v-if="staleRenderedKeyframe" role="status">Video ini memakai frame pembuka berbeda dari sumber yang aktif sekarang.</p>
      <div class="comparison">
        <figure v-if="renderedKeyframe">
          <figcaption>Keyframe pada tugas render ini</figcaption>
          <img :src="renderedKeyframe" alt="Gambar acuan yang tercatat pada tugas render" />
        </figure>
        <figure>
          <figcaption>Hasil render</figcaption>
          <video ref="reviewVideo" :key="renderedVideo" :src="renderedVideo" controls playsinline preload="metadata" />
        </figure>
      </div>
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
    </section>
  </details>
</template>

<script setup>
import { uploadAPI, storyboardAPI } from '~/composables/useApi'

const props = defineProps({
  shotId: { type: Number, required: true },
  prompt: { type: String, required: true },
  generate: { type: Function, required: true },
  generateBlocking: { type: Function, required: true },
  generationTask: { type: Object, default: null },
  references: { type: Array, required: true },
  keyframeFromCharacter: Boolean,
  videoReferences: { type: Array, default: () => [] },
  facialContinuity: { type: String, default: '' },
  savingFacialContinuity: Boolean,
  facialContinuityDirty: Boolean,
  aspectRatio: { type: String, required: true },
  activeFrame: { type: String, default: '' },
  incomingAnchor: { type: String, default: '' },
  renderPending: { type: Boolean, default: false },
  renderedKeyframe: { type: String, default: '' },
  staleRenderedKeyframe: Boolean,
  renderedReferences: { type: Array, default: () => [] },
  renderedVideo: { type: String, default: '' },
})
const emit = defineEmits(['saved', 'update:keyframe-from-character', 'update:facial-continuity', 'save-facial-continuity'])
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
const reviewSamples = [
  { label: 'Awal', fraction: 0 },
  { label: 'Tengah', fraction: 0.5 },
  { label: 'Akhir', fraction: 1 },
]
const reviewVideo = ref(null)
const reviewFrames = ref([])

function frameTime(duration, fraction) {
  return Math.min(Math.max(0, duration - 0.08), Math.max(0.08, duration * fraction))
}

function seekReviewFrame(fraction) {
  const video = reviewVideo.value
  if (video && Number.isFinite(video.duration)) {
    video.pause()
    video.currentTime = frameTime(video.duration, fraction)
  }
}
const preview = ref('')
const width = ref(0)
const height = ref(0)
const expanded = ref(false)
watch([expanded, () => props.renderedVideo], async ([isOpen, url], _, onCleanup) => {
  reviewFrames.value = []
  if (!isOpen || !url) return
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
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
    for (const sample of reviewSamples) {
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
const panel = ref(null)
defineExpose({
  show() {
    if (!panel.value) return
    panel.value.open = true
    panel.value.scrollIntoView({ block: 'start' })
  },
})
const crop = ref(false)
const message = ref('')
const saving = ref(false)
const submitting = ref(false)
const renderingBlocking = ref(false)
const blockingPose = ref('standing')
const blockingDistance = ref(0.85)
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

async function renderBlocking() {
  if (renderingBlocking.value || generating.value) return
  const previousPrompt = props.prompt
  renderingBlocking.value = true
  message.value = ''
  try {
    await props.generateBlocking(props.shotId, { pose: blockingPose.value, distance_m: blockingDistance.value })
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
  try {
    await props.generate(props.shotId, draftPrompt.value.trim(), props.references.map(item => item.url), props.aspectRatio)
  } catch (error) {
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
    await navigator.clipboard.writeText(draftPrompt.value)
    message.value = 'Prompt disalin.'
  } catch {
    message.value = 'Salin teks langsung dari kolom prompt.'
  }
}

function chooseImage(event) {
  void readImage(event.target.files[0])
  event.target.value = ''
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
    message.value = 'Render berikutnya mengikuti jangkar otomatis yang tersedia saat tugas dikirim.'
  } catch (error) {
    message.value = error.message || 'Gagal mengaktifkan jangkar otomatis.'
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
    message.value = 'Keyframe aktif diperbarui.'
  } catch (error) {
    message.value = error.message || 'Gagal menyimpan keyframe.'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.keyframe-panel { display: grid; gap: 8px; padding-block: 8px; }
.keyframe-panel > * { margin-block: 6px; }
.keyframe-source-choice { display:flex; align-items:center; gap:6px; }
.frame-review { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:6px; margin:8px 0; }
.frame-review button { display:grid; justify-items:center; gap:4px; }
.frame-review img { display:block; width:100%; height:auto; }
summary { cursor: pointer; }
.opening-source { display: grid; gap: 6px; }
.opening-source p { margin: 0; }
.blocking-layout form { display: grid; gap: 6px; margin-top: 6px; }
.keyframe-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.field { display: grid; gap: 4px; }
textarea { width: 100%; resize: vertical; }
.import-field { border: 1px dashed currentColor; padding: 8px; }
.references, figure { margin: 0; }
.references { padding-left: 18px; }
.references img { width: 32px; height: 24px; object-fit: cover; vertical-align: middle; }
.preview { width: 100%; overflow: hidden; }
.preview img { width: 100%; height: 100%; }
figure img, figure video { display: block; width: 100%; }
.comparison { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
</style>
