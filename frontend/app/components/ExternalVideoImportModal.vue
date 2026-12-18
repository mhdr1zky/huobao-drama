<template>
  <Teleport to="body">
    <div v-if="open" class="overlay ext-video-overlay" @click.self="emit('close')">
      <div class="dialog ext-video-dialog" role="dialog" aria-modal="true" aria-label="Akomodasi Video Eksternal">
        <!-- Header Modal -->
        <div class="ext-modal-header">
          <div class="header-info">
            <div class="header-icon-badge">
              <Film :size="20" />
            </div>
            <div>
              <h2 class="modal-title">Akomodasi Video Hasil Luar (Google Flow / Muse / Runway)</h2>
              <p class="modal-subtitle">
                Petakan video hasil render dari luar ke storyboard episode secara terstruktur, lengkap dengan ekstraksi Jangkar Adegan Terakhir.
              </p>
            </div>
          </div>
          <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
            <X :size="18" />
          </button>
        </div>

        <!-- Body Modal -->
        <div class="ext-modal-body">
          <!-- Dropzone Area Multi-File -->
          <div
            class="dropzone-box"
            :class="{ 'is-dragging': isDragging }"
            @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="handleFileDrop"
          >
            <div class="drop-icon">
              <UploadCloud :size="32" />
            </div>
            <div class="drop-texts">
              <strong class="drop-title">Tarik & Lepas File Video di Sini (Bisa Banyak Sekaligus)</strong>
              <p class="drop-desc">
                Mendukung <code>.mp4</code>, <code>.mov</code>, <code>.webm</code>. Sistem otomatis mendeteksi nomor shot dari nama file (contoh: <code>shot_01.mp4</code>, <code>GoogleFlow_02.mp4</code>, <code>shot10_ending.mp4</code>).
              </p>
            </div>
            <label class="btn btn-primary cursor-pointer drop-btn">
              <FolderUp :size="14" />
              <span>Pilih File Video Komputer</span>
              <input
                type="file"
                multiple
                accept="video/mp4,video/quicktime,video/webm"
                class="sr-only"
                @change="handleFileInput"
              />
            </label>
          </div>

          <!-- Highlight Khusus: Jangkar Adegan Terakhir (Final Frame Anchor) -->
          <div v-if="lastShotItem" class="anchor-capture-card">
            <div class="anchor-card-header">
              <div class="flex items-center gap-2">
                <span class="anchor-badge-icon">⚓</span>
                <div>
                  <h3 class="anchor-card-title">JANGKAR ADEGAN TERAKHIR (SHOT #{{ storyboards.length }})</h3>
                  <p class="anchor-card-subtitle">
                    Kunci kontinuitas visual ke Episode {{ Number(episodeNumber) + 1 }}. Frame akhir shot ini akan diekstrak otomatis sebagai referensi match-cut.
                  </p>
                </div>
              </div>
              <span v-if="lastShotCapturedFrame" class="pill-ready">
                <Check :size="12" /> Frame Akhir Siap
              </span>
              <span v-else class="pill-pending">
                Menunggu Video Shot #{{ storyboards.length }}
              </span>
            </div>

            <div class="anchor-card-content">
              <!-- Pratinjau Frame Jangkar yang Ditangkap -->
              <div class="anchor-frame-preview-box">
                <img
                  v-if="lastShotCapturedFrame"
                  :src="lastShotCapturedFrame"
                  alt="Ending Frame Anchor"
                  class="anchor-captured-img"
                />
                <div v-else class="anchor-placeholder">
                  <Camera :size="24" class="text-muted" />
                  <span>Frame terakhir akan muncul otomatis saat video Shot #{{ storyboards.length }} dimasukkan.</span>
                </div>
              </div>

              <div class="anchor-details-col">
                <div class="anchor-meta-line">
                  <strong>Adegan Penutup:</strong>
                  <span>{{ lastShotItem.storyboard.title || `Shot ${storyboards.length}` }}</span>
                </div>
                <div class="anchor-meta-line">
                  <strong>Deskripsi Ending:</strong>
                  <span class="truncate-2">{{ lastShotItem.storyboard.description || 'Kamera menyorot adegan penutup episode.' }}</span>
                </div>
                <div v-if="lastShotItem.file || lastShotItem.url" class="anchor-actions-row">
                  <button type="button" class="btn btn-xs" :disabled="capturingFrame" @click="captureLastFrame(lastShotItem)">
                    <Camera :size="12" />
                    <span>{{ capturingFrame ? 'Mengekstrak Frame...' : 'Ambil Ulang Frame Akhir' }}</span>
                  </button>
                  <span class="text-dim" style="font-size: 11px;">
                    Frame diekstrak di detik {{ lastShotVideoDuration.toFixed(1) }}s
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Tabel Pemetaan Seluruh Shot -->
          <div class="mapping-section">
            <div class="mapping-head">
              <div class="flex items-center gap-2">
                <Layers :size="15" class="text-primary" />
                <h3 class="mapping-title">Daftar Pemetaan Video ke Storyboard Episode</h3>
              </div>
              <span class="tag mono">
                {{ mappedCount }}/{{ mappedItems.length }} Shot Terpetakan
              </span>
            </div>

            <div class="shots-mapping-list">
              <div
                v-for="item in mappedItems"
                :key="item.index"
                class="shot-map-row"
                :class="{
                  'has-new-video': !!item.file || !!item.url,
                  'is-last-anchor': item.index === mappedItems.length - 1,
                }"
              >
                <!-- Kolom 1: Info Shot -->
                <div class="sm-col sm-col-info">
                  <div class="sm-shot-badge font-mono">
                    #{{ String(item.index + 1).padStart(2, '0') }}
                    <span v-if="item.index === mappedItems.length - 1" class="anchor-tag" title="Jangkar Adegan Terakhir">⚓</span>
                  </div>
                  <div class="sm-info-texts">
                    <strong class="sm-shot-title">{{ item.storyboard.title || `Shot ${item.index + 1}` }}</strong>
                    <div class="sm-dialogue-snippet truncate" :title="item.storyboard.dialogue || item.storyboard.description">
                      "{{ item.storyboard.dialogue || item.storyboard.description || 'Deskripsi shot' }}"
                    </div>
                  </div>
                </div>

                <!-- Kolom 2: Status & Pratinjau Video Saat Ini -->
                <div class="sm-col sm-col-current">
                  <div v-if="item.storyboard.video_url || item.storyboard.videoUrl" class="current-vid-badge">
                    <Check :size="12" class="text-success" />
                    <span>Video Lama Ada</span>
                  </div>
                  <div v-else class="current-vid-badge is-none">
                    <span>Belum Ada Video</span>
                  </div>
                </div>

                <!-- Kolom 3: File / URL Eksternal yang Dipetakan -->
                <div class="sm-col sm-col-mapping">
                  <div v-if="item.file" class="mapped-file-pill">
                    <FileVideo :size="13" class="text-primary" />
                    <span class="file-name font-mono truncate" :title="item.file.name">{{ item.file.name }}</span>
                    <span class="file-size font-mono">{{ formatFileSize(item.file.size) }}</span>
                    <button type="button" class="btn-remove" @click="removeItemVideo(item)" title="Hapus">
                      <X :size="12" />
                    </button>
                  </div>
                  <div v-else-if="item.url" class="mapped-url-pill">
                    <LinkIcon :size="13" class="text-primary" />
                    <span class="file-name font-mono truncate" :title="item.url">{{ item.url }}</span>
                    <button type="button" class="btn-remove" @click="removeItemVideo(item)" title="Hapus">
                      <X :size="12" />
                    </button>
                  </div>
                  <div v-else class="assign-inputs-group">
                    <label class="btn btn-xs btn-secondary cursor-pointer">
                      <Upload :size="11" /> Pilih Video
                      <input type="file" accept="video/*" class="sr-only" @change="assignSingleFile(item, $event)" />
                    </label>
                    <input
                      v-model="item.tempUrl"
                      type="url"
                      placeholder="Atau tempel URL (https://...)"
                      class="input input-xs font-mono url-input"
                      @keydown.enter.prevent="assignUrl(item)"
                    />
                    <button v-if="item.tempUrl" type="button" class="btn btn-xs" @click="assignUrl(item)">
                      Pasang
                    </button>
                  </div>
                </div>

                <!-- Kolom 4: Target Shot Selector (Jika auto-match ingin diubah) -->
                <div class="sm-col sm-col-target">
                  <select
                    v-if="item.file"
                    class="target-select"
                    :value="item.index"
                    @change="reassignTarget(item, Number($event.target.value))"
                  >
                    <option v-for="(sb, i) in storyboards" :key="i" :value="i">
                      Pindah ke Shot #{{ i + 1 }}
                    </option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Modal -->
        <div class="ext-modal-footer">
          <div class="footer-status-text">
            <span v-if="uploading">
              <Loader2 :size="14" class="animate-spin inline" />
              Menyimpan {{ uploadProgress.current }}/{{ uploadProgress.total }} video ke episode...
            </span>
            <span v-else-if="mappedCount > 0" class="text-success font-semibold">
              ✓ Siap menerapkan {{ mappedCount }} video hasil luar ke storyboard episode.
            </span>
            <span v-else class="text-dim">
              Tarik file video atau masukkan link URL untuk mulai memetakan.
            </span>
          </div>

          <div class="footer-actions">
            <button type="button" class="btn btn-ghost" :disabled="uploading" @click="emit('close')">
              Batal
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="uploading || mappedCount === 0"
              @click="applyAllVideos"
            >
              <Loader2 v-if="uploading" :size="14" class="animate-spin" />
              <Check v-else :size="14" />
              <span>Terapkan ke Storyboard ({{ mappedCount }} Video)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue'
import {
  Film, X, UploadCloud, FolderUp, Check, Camera, Layers,
  FileVideo, Link as LinkIcon, Upload, Loader2,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { uploadAPI, storyboardAPI } from '~/composables/useApi'

const props = defineProps({
  open: { type: Boolean, default: false },
  episodeNumber: { type: [Number, String], default: 1 },
  storyboards: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'applied'])

const isDragging = ref(false)
const uploading = ref(false)
const capturingFrame = ref(false)
const uploadProgress = reactive({ current: 0, total: 0 })

// Struktur item pemetaan per shot
const mappedItems = ref([])
const lastShotCapturedFrame = ref('')
const lastShotVideoDuration = ref(0)

function initMappedItems() {
  mappedItems.value = props.storyboards.map((sb, idx) => ({
    index: idx,
    storyboard: sb,
    file: null,
    url: '',
    tempUrl: '',
    capturedLastFrame: '',
  }))
  lastShotCapturedFrame.value = ''
  lastShotVideoDuration.value = 0
}

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    initMappedItems()
  }
})

onMounted(() => {
  if (props.open) initMappedItems()
})

const lastShotItem = computed(() => {
  if (!mappedItems.value.length) return null
  return mappedItems.value[mappedItems.value.length - 1]
})

const mappedCount = computed(() => {
  return mappedItems.value.filter(item => !!item.file || !!item.url).length
})

function formatFileSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Auto-matching nama file ke nomor shot
 * Contoh: "shot-1.mp4", "02.mp4", "GoogleFlow_Shot_10.mp4", "muse-scene3.mp4"
 */
function detectShotIndex(filename, totalShots) {
  const clean = filename.toLowerCase()

  // Match kata khusus ending / anchor -> shot terakhir
  if (/ending|anchor|cliffhanger|final/i.test(clean)) {
    return totalShots - 1
  }

  // Pola shot_01, shot-1, shot1, s01, sc01
  const patterns = [
    /(?:shot|scene|sc|sh)[_-]?0*(\d+)/i,
    /(?:^|[^\d])0*(\d+)(?:\.mp4|\.mov|\.webm|$)/i,
  ]

  for (const p of patterns) {
    const match = clean.match(p)
    if (match && match[1]) {
      const num = parseInt(match[1], 10)
      if (num >= 1 && num <= totalShots) {
        return num - 1 // 0-indexed
      }
    }
  }

  return -1
}

function processIncomingFiles(files) {
  const fileList = Array.from(files).filter(f => /\.(mp4|mov|webm)$/i.test(f.name) || f.type.startsWith('video/'))
  if (!fileList.length) {
    toast.error('Tidak ada file video yang valid (.mp4, .mov, .webm).')
    return
  }

  let matchedAny = false
  const total = props.storyboards.length

  fileList.forEach(file => {
    let targetIdx = detectShotIndex(file.name, total)

    // Jika tidak terdeteksi polanya, cari slot kosong pertama
    if (targetIdx < 0 || targetIdx >= total) {
      targetIdx = mappedItems.value.findIndex(item => !item.file && !item.url)
    }

    if (targetIdx >= 0 && targetIdx < total) {
      mappedItems.value[targetIdx].file = file
      mappedItems.value[targetIdx].url = ''
      matchedAny = true

      // Jika memetakan shot terakhir, langsung ekstrak frame jangkar
      if (targetIdx === total - 1) {
        captureLastFrame(mappedItems.value[targetIdx])
      }
    }
  })

  if (matchedAny) {
    toast.success(`${fileList.length} video berhasil dipetakan ke storyboard!`)
  } else {
    toast.info('File video diterima. Silakan atur penempatan shot secara manual.')
  }
}

function handleFileDrop(e) {
  isDragging.value = false
  if (e.dataTransfer?.files) {
    processIncomingFiles(e.dataTransfer.files)
  }
}

function handleFileInput(e) {
  if (e.target?.files) {
    processIncomingFiles(e.target.files)
    e.target.value = ''
  }
}

function assignSingleFile(item, e) {
  const file = e.target?.files?.[0]
  if (!file) return
  item.file = file
  item.url = ''
  if (item.index === props.storyboards.length - 1) {
    captureLastFrame(item)
  }
  e.target.value = ''
}

function assignUrl(item) {
  const url = (item.tempUrl || '').trim()
  if (!url) return
  if (!/^https?:\/\//i.test(url)) {
    toast.error('Harap masukkan URL yang valid diawali dengan http:// atau https://')
    return
  }
  item.url = url
  item.file = null
  item.tempUrl = ''
  if (item.index === props.storyboards.length - 1) {
    captureLastFrame(item)
  }
}

function removeItemVideo(item) {
  item.file = null
  item.url = ''
  item.tempUrl = ''
  if (item.index === props.storyboards.length - 1) {
    lastShotCapturedFrame.value = ''
  }
}

function reassignTarget(sourceItem, newIndex) {
  if (newIndex === sourceItem.index) return
  const targetItem = mappedItems.value[newIndex]
  if (!targetItem) return

  // Swap file / url
  const tempFile = targetItem.file
  const tempUrl = targetItem.url

  targetItem.file = sourceItem.file
  targetItem.url = sourceItem.url

  sourceItem.file = tempFile
  sourceItem.url = tempUrl

  // Re-capture anchor jika shot terakhir berubah
  if (targetItem.index === props.storyboards.length - 1) {
    captureLastFrame(targetItem)
  } else if (sourceItem.index === props.storyboards.length - 1) {
    captureLastFrame(sourceItem)
  }
}

/**
 * Ekstraksi Frame Terakhir Menggunakan HTML5 Video & Canvas di Browser
 */
async function captureLastFrame(item) {
  if (!item) return
  const videoSrc = item.file ? URL.createObjectURL(item.file) : item.url
  if (!videoSrc) return

  capturingFrame.value = true
  try {
    const video = document.createElement('video')
    video.crossOrigin = 'anonymous'
    video.preload = 'metadata'
    video.src = videoSrc

    await new Promise((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error('Gagal memuat metadata video.'))
    })

    const dur = video.duration || 1
    lastShotVideoDuration.value = dur

    // Seek ke frame paling akhir (durasi - 0.05s)
    const targetTime = Math.max(0, dur - 0.05)
    video.currentTime = targetTime

    await new Promise((resolve) => {
      video.onseeked = () => resolve()
    })

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
      lastShotCapturedFrame.value = dataUrl
      item.capturedLastFrame = dataUrl
    }
  } catch (err) {
    console.warn('Gagal mengekstrak frame otomatis:', err)
  } finally {
    capturingFrame.value = false
  }
}

/**
 * Konversi base64 DataURL menjadi File Blob untuk di-upload
 */
function dataURLtoFile(dataurl, filename) {
  const arr = dataurl.split(',')
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg'
  const bstr = atob(arr[1])
  let n = bstr.length
  const u8arr = new Uint8Array(n)
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n)
  }
  return new File([u8arr], filename, { type: mime })
}

/**
 * Terapkan Seluruh Video yang Dipetakan ke Storyboards
 */
async function applyAllVideos() {
  const targets = mappedItems.value.filter(item => !!item.file || !!item.url)
  if (!targets.length) return

  uploading.value = true
  uploadProgress.total = targets.length
  uploadProgress.current = 0

  let successCount = 0

  try {
    for (const item of targets) {
      let finalVideoUrl = ''
      uploadProgress.current++

      // 1. Jika file lokal, upload via uploadAPI.video
      if (item.file) {
        const res = await uploadAPI.video(item.file)
        finalVideoUrl = res.url.replace(/^\/+/, '')
      } else if (item.url) {
        finalVideoUrl = item.url
      }

      // 2. Jika ini adalah shot terakhir dan memiliki frame jangkar yang ditangkap, simpan gambarnya
      let lastFrameImgUrl = ''
      if (item.index === props.storyboards.length - 1 && item.capturedLastFrame) {
        try {
          const imgFile = dataURLtoFile(item.capturedLastFrame, `anchor_shot_${item.index + 1}.jpg`)
          const imgRes = await uploadAPI.image(imgFile)
          lastFrameImgUrl = imgRes.url.replace(/^\/+/, '')
        } catch (e) {
          console.warn('Gagal upload gambar jangkar:', e)
        }
      }

      // 3. Update database storyboard
      const updatePayload = {
        video_url: finalVideoUrl,
      }
      if (lastFrameImgUrl) {
        updatePayload.last_frame_image = lastFrameImgUrl
      }

      await storyboardAPI.update(item.storyboard.id, updatePayload)
      successCount++
    }

    toast.success(`Sebanyak ${successCount} video eksternal telah ditambahkan ke urutan klip episode.`)
    emit('applied')
    emit('close')
  } catch (err) {
    toast.error('Terjadi kendala saat menyimpan video: ' + (err.message || 'Error'))
  } finally {
    uploading.value = false
  }
}
</script>

<style scoped>
.ext-video-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 12px;
}
.ext-video-dialog {
  background: var(--surface-primary, #111827);
  border: 1px solid var(--border-color, #1f2937);
  border-radius: 12px;
  width: 950px;
  max-width: 100%;
  max-height: calc(100dvh - 24px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
}
.ext-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid var(--border-color, #1f2937);
  background: rgba(255, 255, 255, 0.02);
}
.header-info {
  display: flex;
  align-items: center;
  gap: 12px;
}
.header-icon-badge {
  flex: 0 0 38px;
  height: 38px;
  border-radius: 8px;
  background: rgba(59, 130, 246, 0.15);
  color: #60a5fa;
  display: flex;
  align-items: center;
  justify-content: center;
}
.modal-title {
  font-size: 16px;
  font-weight: 700;
  color: #f3f4f6;
  margin: 0;
}
.modal-subtitle {
  font-size: 12px;
  color: #9ca3af;
  margin: 2px 0 0 0;
}
.ext-modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
/* Dropzone */
.dropzone-box {
  border: 2px dashed rgba(59, 130, 246, 0.4);
  background: rgba(59, 130, 246, 0.04);
  border-radius: 10px;
  padding: 24px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 10px;
  transition: all 0.2s ease;
}
.dropzone-box.is-dragging {
  border-color: #3b82f6;
  background: rgba(59, 130, 246, 0.12);
}
.drop-icon {
  color: #60a5fa;
}
.drop-title {
  font-size: 14px;
  color: #f3f4f6;
}
.drop-desc {
  font-size: 11.5px;
  color: #9ca3af;
  margin: 4px 0 0 0;
  max-width: 600px;
}
.drop-desc code {
  color: #93c5fd;
  background: rgba(255, 255, 255, 0.08);
  padding: 1px 4px;
  border-radius: 3px;
}
.drop-btn {
  margin-top: 4px;
}

/* Jangkar Adegan Terakhir Card */
.anchor-capture-card {
  background: rgba(245, 158, 11, 0.06);
  border: 1px solid rgba(245, 158, 11, 0.35);
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.anchor-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid rgba(245, 158, 11, 0.2);
  padding-bottom: 8px;
}
.anchor-badge-icon {
  font-size: 20px;
}
.anchor-card-title {
  font-size: 13.5px;
  font-weight: 700;
  color: #fbbf24;
  margin: 0;
}
.anchor-card-subtitle {
  font-size: 11px;
  color: #d1d5db;
  margin: 2px 0 0 0;
}
.pill-ready {
  font-size: 11px;
  font-weight: 700;
  background: rgba(34, 197, 94, 0.2);
  color: #4ade80;
  padding: 3px 8px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.pill-pending {
  font-size: 11px;
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.15);
  padding: 3px 8px;
  border-radius: 4px;
}
.anchor-card-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  align-items: center;
}
.anchor-frame-preview-box {
  width: min(100%, 240px);
  aspect-ratio: 16 / 9;
  background: #000000;
  border: 1px solid rgba(245, 158, 11, 0.3);
  border-radius: 6px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.anchor-captured-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.anchor-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  padding: 12px;
  font-size: 10.5px;
  color: #6b7280;
}
.anchor-details-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.anchor-meta-line {
  font-size: 12px;
  color: #e5e7eb;
}
.anchor-meta-line strong {
  color: #fbbf24;
  margin-right: 6px;
}
.truncate-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.anchor-actions-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
}

/* Mapping Section */
.mapping-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mapping-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 2px;
}
.mapping-title {
  font-size: 13.5px;
  font-weight: 600;
  color: #f3f4f6;
  margin: 0;
}
.shots-mapping-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.shot-map-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid var(--border-color, #1f2937);
  border-radius: 8px;
  padding: 8px 12px;
  transition: all 0.2s ease;
}
.shot-map-row.has-new-video {
  border-color: rgba(59, 130, 246, 0.4);
  background: rgba(59, 130, 246, 0.04);
}
.shot-map-row.is-last-anchor {
  border-left: 3px solid #f59e0b;
}
.sm-col-info {
  display: flex;
  align-items: center;
  gap: 10px;
}
.sm-shot-badge {
  font-size: 12px;
  font-weight: 700;
  color: #60a5fa;
  background: rgba(59, 130, 246, 0.15);
  padding: 3px 6px;
  border-radius: 4px;
}
.anchor-tag {
  color: #fbbf24;
}
.sm-info-texts {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.sm-shot-title {
  font-size: 12.5px;
  color: #f3f4f6;
}
.sm-dialogue-snippet {
  font-size: 11px;
  color: #9ca3af;
  font-style: italic;
}
.current-vid-badge {
  font-size: 11px;
  display: flex;
  align-items: center;
  gap: 4px;
  color: #86efac;
}
.current-vid-badge.is-none {
  color: #6b7280;
}
.mapped-file-pill, .mapped-url-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(59, 130, 246, 0.15);
  border: 1px solid rgba(59, 130, 246, 0.35);
  padding: 4px 8px;
  border-radius: 6px;
}
.file-name {
  font-size: 11.5px;
  color: #93c5fd;
  flex: 1;
}
.file-size {
  font-size: 10px;
  color: #60a5fa;
}
.btn-remove {
  background: transparent;
  border: none;
  color: #ef4444;
  cursor: pointer;
  padding: 2px;
  display: flex;
  align-items: center;
}
.assign-inputs-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.url-input {
  flex: 1 1 9rem;
  min-width: 0;
  font-size: 11px;
}
.target-select {
  background: #1f2937;
  color: #d1d5db;
  border: 1px solid #374151;
  border-radius: 4px;
  font-size: 11px;
  padding: 3px 6px;
  width: 100%;
}

/* Footer Modal */
.ext-modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid var(--border-color, #1f2937);
  background: rgba(255, 255, 255, 0.02);
}
.footer-status-text {
  font-size: 12px;
}
.footer-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

@media (min-width: 48rem) {
  .ext-modal-overlay { padding: 20px; }
  .ext-modal-dialog { max-height: 90dvh; }
  .ext-modal-header { padding: 16px 20px; }
  .ext-modal-body { padding: 18px 20px; }
  .ext-modal-footer { padding: 14px 20px; }
  .anchor-card-content { grid-template-columns: 240px minmax(0, 1fr); }
  .shot-map-row { grid-template-columns: minmax(0, 260px) minmax(0, 120px) minmax(0, 1fr) 132px; }
}
</style>
