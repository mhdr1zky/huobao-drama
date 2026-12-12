<template>
  <Teleport to="body">
    <div v-if="open" class="overlay kf-import-overlay" @click.self="!saving && emit('close')">
      <div class="dialog kf-import-dialog" role="dialog" aria-modal="true" aria-label="Impor Keyframe Manual">
        <header class="kf-modal-header">
          <div>
            <h2>Impor Keyframe (Upload Manual / Hasil AI Chat)</h2>
            <p>Unggah gambar keyframe hasil AI Chat lain secara massal atau per shot untuk dipetakan langsung ke Episode #{{ episodeNumber }}.</p>
          </div>
          <button type="button" class="btn-icon" :disabled="saving" aria-label="Tutup" @click="emit('close')">
            <X :size="18" />
          </button>
        </header>

        <div class="kf-modal-body">
          <div
            class="kf-dropzone"
            :class="{ 'is-dragging': isDragging }"
            @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="handleDrop"
          >
            <UploadCloud :size="28" class="kf-drop-icon" />
            <div class="kf-drop-texts">
              <strong>Tarik &amp; Lepas Gambar Keyframe di Sini (Bisa Banyak Sekaligus)</strong>
              <p>
                Mendukung <code>.png</code>, <code>.jpg</code>, <code>.webp</code>. Sistem otomatis mencocokkan nomor shot dari nama file (contoh: <code>shot_01.png</code>, <code>keyframe-02.jpg</code>, <code>03.webp</code>).
              </p>
            </div>
            <label class="btn btn-sm btn-primary kf-file-btn">
              <FolderUp :size="14" />
              <span>Pilih Gambar</span>
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                class="sr-only"
                :disabled="saving"
                @change="handleBatchInput"
              />
            </label>
          </div>

          <div class="kf-options-bar">
            <label class="kf-check">
              <input v-model="autoCrop" type="checkbox" :disabled="saving" />
              <span>Pangkas otomatis ke rasio <strong>{{ dramaAspectRatio }}</strong> jika rasio gambar berbeda</span>
            </label>
            <label class="kf-check">
              <input v-model="autoApprove" type="checkbox" :disabled="saving" />
              <span>Langsung setujui keyframe setelah diunggah (jika timeline audio valid)</span>
            </label>
          </div>

          <div v-if="unmatchedFiles.length" class="kf-unmatched-box">
            <strong>{{ unmatchedFiles.length }} file belum terpetakan ke shot:</strong>
            <div class="kf-unmatched-list">
              <div v-for="(item, idx) in unmatchedFiles" :key="item.uid" class="kf-unmatched-row">
                <img :src="item.previewUrl" alt="" class="kf-mini-thumb" />
                <div class="kf-unmatched-info">
                  <span class="kf-fname">{{ item.file.name }}</span>
                  <span class="kf-dim">{{ item.width }}×{{ item.height }}</span>
                </div>
                <select
                  class="input kf-shot-select"
                  :disabled="saving"
                  @change="assignUnmatched(idx, Number($event.target.value))"
                >
                  <option value="">-- Pilih Shot --</option>
                  <option v-for="shot in shotRows" :key="shot.id" :value="shot.id">
                    Shot #{{ shot.number }}{{ shot.title ? ` · ${shot.title}` : '' }}
                  </option>
                </select>
                <button type="button" class="btn-icon" :disabled="saving" aria-label="Hapus" @click="removeUnmatched(idx)">
                  <X :size="14" />
                </button>
              </div>
            </div>
          </div>

          <div class="kf-shot-list">
            <div v-for="row in shotRows" :key="row.id" class="kf-shot-row" :class="{ 'has-staged': !!stagedByShot[row.id] }">
              <div class="kf-shot-info">
                <div class="kf-shot-title">
                  <span class="kf-shot-num">Shot #{{ row.number }}</span>
                  <strong>{{ row.title || 'Opening Keyframe' }}</strong>
                </div>
                <p class="kf-shot-desc">{{ row.description || 'Tidak ada deskripsi' }}</p>
              </div>

              <div class="kf-shot-compare">
                <div class="kf-frame-slot">
                  <span class="kf-slot-label">Saat Ini</span>
                  <img v-if="row.currentFrame" :src="resolveUrl(row.currentFrame)" alt="" class="kf-slot-img" />
                  <span v-else class="kf-slot-empty">Kosong</span>
                </div>

                <span class="kf-arrow">→</span>

                <div class="kf-frame-slot">
                  <span class="kf-slot-label">Baru</span>
                  <template v-if="stagedByShot[row.id]">
                    <img :src="stagedByShot[row.id].previewUrl" alt="" class="kf-slot-img" />
                    <span class="kf-slot-meta">
                      {{ stagedByShot[row.id].width }}×{{ stagedByShot[row.id].height }}
                      <template v-if="stagedByShot[row.id].ratioMismatch"> · Crop {{ dramaAspectRatio }}</template>
                    </span>
                  </template>
                  <span v-else class="kf-slot-empty">Belum dipilih</span>
                </div>
              </div>

              <div class="kf-shot-actions">
                <label class="btn btn-xs kf-file-btn">
                  <span>{{ stagedByShot[row.id] ? 'Ganti' : 'Pilih Gambar' }}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    class="sr-only"
                    :disabled="saving"
                    @change="handleSingleInput(row.id, $event)"
                  />
                </label>
                <button
                  v-if="stagedByShot[row.id]"
                  type="button"
                  class="btn btn-xs btn-ghost"
                  :disabled="saving"
                  @click="clearStaged(row.id)"
                >
                  Hapus
                </button>
                <span v-if="uploadStatus[row.id]" class="kf-status-badge" :class="`is-${uploadStatus[row.id].state}`">
                  {{ uploadStatus[row.id].text }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <footer class="kf-modal-footer">
          <div class="kf-footer-summary">
            <span v-if="stagedCount">{{ stagedCount }} gambar keyframe siap disimpan.</span>
            <span v-else class="dim">Pilih atau tarik gambar keyframe untuk memulai.</span>
          </div>
          <div class="kf-footer-btns">
            <button type="button" class="btn btn-sm" :disabled="saving" @click="emit('close')">Tutup</button>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              :disabled="saving || !stagedCount"
              @click="saveAll"
            >
              <Loader2 v-if="saving" :size="14" class="animate-spin" />
              <span>{{ saving ? `Menyimpan (${savedCount}/${stagedCount})...` : `Simpan Keyframe (${stagedCount})` }}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { FolderUp, Loader2, UploadCloud, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { episodeAPI, storyboardAPI, uploadAPI } from '~/composables/useApi'
import { shotNumberOf } from '~/utils/keyframe-brief.mjs'

const props = defineProps({
  open: { type: Boolean, default: false },
  episodeId: { type: [Number, String], default: null },
  episodeNumber: { type: [Number, String], default: 1 },
  dramaAspectRatio: { type: String, default: '16:9' },
  storyboards: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'saved'])

const isDragging = ref(false)
const autoCrop = ref(true)
const autoApprove = ref(false)
const saving = ref(false)
const savedCount = ref(0)
const stagedByShot = reactive({})
const uploadStatus = reactive({})
const unmatchedFiles = ref([])

let uidSeq = 0

const targetRatio = computed(() => {
  const [w, h] = (props.dramaAspectRatio || '16:9').split(':').map(Number)
  return w > 0 && h > 0 ? w / h : 16 / 9
})

const shotRows = computed(() =>
  props.storyboards.map((sb, index) => ({
    id: sb.id,
    number: shotNumberOf(sb, index),
    title: (sb.title || '').trim(),
    description: (sb.description || '').trim(),
    currentFrame: sb.first_frame_image || sb.firstFrameImage || sb.keyframe_review?.openingFrame || '',
  })),
)

const stagedCount = computed(() => Object.keys(stagedByShot).length)

function resolveUrl(raw) {
  if (!raw) return ''
  if (/^(https?:\/\/|data:image\/|blob:|\/)/i.test(raw)) return raw
  return `/${raw}`
}

function revokeAll() {
  for (const key of Object.keys(stagedByShot)) {
    URL.revokeObjectURL(stagedByShot[key].previewUrl)
    delete stagedByShot[key]
  }
  for (const item of unmatchedFiles.value) {
    URL.revokeObjectURL(item.previewUrl)
  }
  unmatchedFiles.value = []
  for (const key of Object.keys(uploadStatus)) {
    delete uploadStatus[key]
  }
}

watch(() => props.open, (isOpen) => {
  if (!isOpen) revokeAll()
})

onBeforeUnmount(revokeAll)

function detectShotNumber(filename) {
  const base = filename.replace(/\.[^.]+$/, '')
  const explicit = base.match(/(?:shot|frame|keyframe|kf|scene|adegan)[_\s-]*0*(\d+)/i)
  if (explicit) return Number(explicit[1])
  const onlyNum = base.match(/^0*(\d+)$/)
  if (onlyNum) return Number(onlyNum[1])
  const trailing = base.match(/[_\s-]0*(\d+)$/)
  if (trailing) return Number(trailing[1])
  return null
}

async function readImageMeta(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error(`Format ${file.name} tidak didukung. Gunakan PNG, JPEG, atau WebP.`)
  }
  const previewUrl = URL.createObjectURL(file)
  const image = new Image()
  image.src = previewUrl
  try {
    await image.decode()
    const width = image.naturalWidth
    const height = image.naturalHeight
    const ratioMismatch = width > 0 && height > 0 && Math.abs(width / height - targetRatio.value) > 0.02
    return { uid: ++uidSeq, file, previewUrl, width, height, ratioMismatch, image }
  } catch (err) {
    URL.revokeObjectURL(previewUrl)
    throw err
  }
}

function setStagedForShot(shotId, entry) {
  if (stagedByShot[shotId]) {
    URL.revokeObjectURL(stagedByShot[shotId].previewUrl)
  }
  stagedByShot[shotId] = entry
  delete uploadStatus[shotId]
}

function clearStaged(shotId) {
  if (stagedByShot[shotId]) {
    URL.revokeObjectURL(stagedByShot[shotId].previewUrl)
    delete stagedByShot[shotId]
  }
  delete uploadStatus[shotId]
}

function removeUnmatched(idx) {
  const [removed] = unmatchedFiles.value.splice(idx, 1)
  if (removed) URL.revokeObjectURL(removed.previewUrl)
}

function assignUnmatched(idx, shotId) {
  if (!shotId) return
  const [item] = unmatchedFiles.value.splice(idx, 1)
  if (item) setStagedForShot(shotId, item)
}

async function processBatchFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean)
  if (!files.length) return
  const byNumber = new Map(shotRows.value.map(r => [r.number, r.id]))
  for (const file of files) {
    try {
      const meta = await readImageMeta(file)
      const num = detectShotNumber(file.name)
      const matchedId = num != null ? byNumber.get(num) : null
      if (matchedId) {
        setStagedForShot(matchedId, meta)
      } else {
        unmatchedFiles.value.push(meta)
      }
    } catch (err) {
      toast.error(err?.message || `Gagal membaca ${file.name}`)
    }
  }
}

function handleDrop(event) {
  isDragging.value = false
  if (saving.value) return
  void processBatchFiles(event.dataTransfer?.files)
}

function handleBatchInput(event) {
  void processBatchFiles(event.target.files)
  event.target.value = ''
}

async function handleSingleInput(shotId, event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const meta = await readImageMeta(file)
    setStagedForShot(shotId, meta)
  } catch (err) {
    toast.error(err?.message || `Gagal membaca ${file.name}`)
  }
}

async function maybeCropFile(entry, shotId) {
  if (!autoCrop.value || !entry.ratioMismatch) return entry.file
  const { width, height, image } = entry
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.min(width, Math.round(height * targetRatio.value)))
  canvas.height = Math.max(1, Math.min(height, Math.round(width / targetRatio.value)))
  const ctx = canvas.getContext('2d')
  if (!ctx) return entry.file
  ctx.drawImage(
    image,
    (width - canvas.width) / 2,
    (height - canvas.height) / 2,
    canvas.width,
    canvas.height,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return entry.file
  return new File([blob], `keyframe-shot-${shotId}.png`, { type: 'image/png' })
}

async function saveAll() {
  const entries = Object.entries(stagedByShot)
  if (!entries.length || saving.value) return
  saving.value = true
  savedCount.value = 0
  const updatedShotIds = []
  let failed = 0
  let lastErrorMsg = ''

  for (const [idStr, entry] of entries) {
    const shotId = Number(idStr)
    uploadStatus[shotId] = { state: 'uploading', text: 'Mengunggah...' }
    try {
      const file = await maybeCropFile(entry, shotId)
      const uploaded = await uploadAPI.image(file)
      const path = String(uploaded.url || uploaded.path || '').replace(/^\/+/, '')
      await storyboardAPI.update(shotId, { first_frame_image: path })
      uploadStatus[shotId] = { state: 'done', text: 'Tersimpan' }
      updatedShotIds.push(shotId)
      savedCount.value++
    } catch (err) {
      failed++
      const rawMsg = err?.message || 'Gagal'
      const friendlyMsg = /failed to fetch|networkerror|load failed/i.test(rawMsg)
        ? 'Koneksi ke server gagal (pastikan backend/server aktif lalu coba lagi).'
        : rawMsg
      lastErrorMsg = friendlyMsg
      uploadStatus[shotId] = { state: 'error', text: friendlyMsg }
    }
  }

  if (autoApprove.value && updatedShotIds.length && props.episodeId) {
    try {
      const freshShots = await episodeAPI.storyboards(Number(props.episodeId))
      const list = Array.isArray(freshShots) ? freshShots : []
      for (const shotId of updatedShotIds) {
        const shot = list.find(s => s.id === shotId)
        const review = shot?.keyframe_review
        if (review?.revision && review.openingFrame && !review.timelineStale) {
          await storyboardAPI.saveKeyframeReview(shotId, review.revision, true).catch(() => {})
        }
      }
    } catch { /* Non-fatal if auto-approve cannot fetch fresh revisions */ }
  }

  for (const shotId of updatedShotIds) {
    clearStaged(shotId)
  }

  saving.value = false
  if (updatedShotIds.length) {
    emit('saved')
    toast.success(`${updatedShotIds.length} keyframe berhasil disimpan.`)
    if (!failed) emit('close')
  }
  if (failed) {
    toast.error(lastErrorMsg || `${failed} keyframe gagal disimpan.`)
  }
}
</script>

<style scoped>
.kf-import-overlay { position: fixed; inset: 0; z-index: 1200; background: rgba(15, 23, 42, .62); display: grid; place-items: center; padding: 16px; }
.kf-import-dialog { width: min(920px, 100%); max-height: 90vh; background: var(--surface, #fff); color: var(--text-1, #182431); border: 1px solid var(--surface-outline, #d5dee8); border-radius: var(--radius-lg, 12px); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; box-shadow: 0 24px 64px rgba(0, 0, 0, .28); }
.kf-modal-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--surface-outline, #d5dee8); }
.kf-modal-header h2 { margin: 0; font-size: 16px; }
.kf-modal-header p { margin: 2px 0 0; font-size: 12px; color: var(--text-2, #526276); }
.kf-modal-body { overflow: auto; padding: 16px 18px; display: grid; gap: 14px; align-content: start; }
.kf-dropzone { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 16px; border: 2px dashed var(--surface-outline, #cbd5df); border-radius: 10px; background: var(--surface-raised, #f8fafc); transition: border-color .15s, background .15s; }
.kf-dropzone.is-dragging { border-color: var(--primary, #2563eb); background: rgba(37, 99, 235, .06); }
.kf-drop-icon { color: var(--text-2, #526276); flex-shrink: 0; }
.kf-drop-texts { flex: 1; min-width: 220px; }
.kf-drop-texts strong { display: block; font-size: 13.5px; margin-bottom: 3px; }
.kf-drop-texts p { margin: 0; font-size: 12px; color: var(--text-2, #526276); }
.kf-file-btn { position: relative; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.kf-options-bar { display: flex; flex-wrap: wrap; gap: 16px; font-size: 12.5px; }
.kf-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.kf-unmatched-box { padding: 12px; border: 1px solid #f59e0b; border-radius: 8px; background: rgba(245, 158, 11, .08); display: grid; gap: 8px; font-size: 12.5px; }
.kf-unmatched-list { display: grid; gap: 8px; }
.kf-unmatched-row { display: flex; align-items: center; gap: 10px; }
.kf-mini-thumb { width: 48px; height: 32px; object-fit: cover; border-radius: 4px; background: #000; }
.kf-unmatched-info { flex: 1; min-width: 0; display: grid; }
.kf-fname { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kf-dim { font-size: 11px; color: var(--text-2, #526276); }
.kf-shot-select { max-width: 220px; font-size: 12px; }
.kf-shot-list { display: grid; gap: 8px; }
.kf-shot-row { display: grid; grid-template-columns: minmax(180px, 1fr) auto auto; gap: 12px; align-items: center; padding: 10px 12px; border: 1px solid var(--surface-outline, #d5dee8); border-radius: 8px; background: var(--surface, #fff); }
.kf-shot-row.has-staged { border-color: var(--primary, #2563eb); background: rgba(37, 99, 235, .03); }
.kf-shot-title { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.kf-shot-num { font-weight: 700; color: var(--primary, #2563eb); white-space: nowrap; }
.kf-shot-desc { margin: 3px 0 0; font-size: 11.5px; color: var(--text-2, #526276); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kf-shot-compare { display: flex; align-items: center; gap: 8px; }
.kf-frame-slot { display: grid; justify-items: center; gap: 3px; width: 92px; }
.kf-slot-label { font-size: 10px; text-transform: uppercase; letter-spacing: .04em; color: var(--text-2, #526276); }
.kf-slot-img { width: 92px; height: 52px; object-fit: cover; border-radius: 4px; border: 1px solid var(--surface-outline, #d5dee8); background: #000; }
.kf-slot-empty { width: 92px; height: 52px; display: grid; place-items: center; font-size: 11px; color: var(--text-2, #526276); border: 1px dashed var(--surface-outline, #cbd5df); border-radius: 4px; }
.kf-slot-meta { font-size: 10px; color: var(--text-2, #526276); text-align: center; }
.kf-arrow { color: var(--text-2, #526276); font-size: 14px; }
.kf-shot-actions { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; min-width: 96px; }
.kf-status-badge { font-size: 11px; font-weight: 600; }
.kf-status-badge.is-uploading { color: #2563eb; }
.kf-status-badge.is-done { color: #16a34a; }
.kf-status-badge.is-error { color: #dc2626; }
.kf-modal-footer { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 18px; border-top: 1px solid var(--surface-outline, #d5dee8); background: var(--surface-raised, #f8fafc); }
.kf-footer-summary { font-size: 12.5px; }
.kf-footer-btns { display: flex; gap: 8px; }
@media (max-width: 700px) {
  .kf-shot-row { grid-template-columns: 1fr; }
  .kf-shot-actions { flex-direction: row; justify-content: flex-start; }
}
</style>
