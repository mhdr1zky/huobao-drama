<template>
  <Teleport to="body">
    <div v-if="open" class="overlay audio-import-overlay" @click.self="emit('close')">
      <div class="dialog audio-import-dialog" role="dialog" aria-modal="true" aria-label="Unggah Batch Audio">
        <!-- Header Modal -->
        <div class="aim-header">
          <div class="header-info">
            <div class="header-icon-badge">
              <FolderUp :size="20" class="text-primary" />
            </div>
            <div>
              <h2 class="modal-title">Pusat Unggah Batch Audio (Voiceover, SFX, & BGM)</h2>
              <p class="modal-subtitle">
                Unggah banyak file audio sekaligus. Sistem otomatis mendeteksi apakah file tersebut dialog tokoh (Voiceover), efek suara (SFX), atau musik latar (BGM).
              </p>
            </div>
          </div>
          <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
            <X :size="18" />
          </button>
        </div>

        <!-- Panduan Aturan Penamaan File -->
        <div class="aim-naming-guide">
          <div class="guide-title">
            <Sparkles :size="14" class="text-warning" />
            <strong>Aturan Format Penamaan File (Agar Terdeteksi Otomatis):</strong>
          </div>
          <div class="guide-columns">
            <div class="guide-col dialog-guide">
              <div class="guide-col-head">
                <Mic :size="13" class="text-primary" />
                <strong>1. Voiceover / Dialog Karakter</strong>
              </div>
              <p class="guide-text">Untuk ucapan karakter yang disinkronkan gerakan bibirnya (Lip-Sync).</p>
              <div class="guide-examples font-mono">
                <span class="ex-chip">shot_01.mp3</span>
                <span class="ex-chip">JiangChen_01.mp3</span>
                <span class="ex-chip">dialog_02.wav</span>
                <span class="ex-chip">01.mp3</span>
              </div>
              <div class="guide-result">Dipetakan ke: <strong>Trek Dialog Shot Tersebut</strong></div>
            </div>

            <div class="guide-col sfx-guide">
              <div class="guide-col-head">
                <Sparkles :size="13" class="text-warning" />
                <strong>2. Sound Effects (Foley SFX)</strong>
              </div>
              <p class="guide-text">Untuk efek suara aksi fisik/lingkungan (pintu, tamparan, langkah, ledakan).</p>
              <div class="guide-examples font-mono">
                <span class="ex-chip">sfx_01.mp3</span>
                <span class="ex-chip">shot_01_sfx.mp3</span>
                <span class="ex-chip">foley_03.wav</span>
                <span class="ex-chip">sfx_shot4.mp3</span>
              </div>
              <div class="guide-result">Dipetakan ke: <strong>Trek SFX Shot Tersebut</strong></div>
            </div>

            <div class="guide-col bgm-guide">
              <div class="guide-col-head">
                <Music :size="13" class="text-purple" />
                <strong>3. Soundtrack & BGM (Suno AI)</strong>
              </div>
              <p class="guide-text">Untuk musik pengiring suasana emosi episode (Opening, Climax, Ending).</p>
              <div class="guide-examples font-mono">
                <span class="ex-chip">bgm_01.mp3 (Fase 1)</span>
                <span class="ex-chip">suno_climax.mp3</span>
                <span class="ex-chip">bgm_ending.mp3</span>
                <span class="ex-chip">bgm_fase2.mp3</span>
              </div>
              <div class="guide-result">Dipetakan ke: <strong>Musik Latar Episode</strong></div>
            </div>
          </div>
        </div>

        <!-- Body Modal -->
        <div class="aim-body">
          <!-- Dropzone Area Multi-File -->
          <div
            class="aim-dropzone"
            :class="{ 'is-dragging': isDragging }"
            @dragover.prevent="isDragging = true"
            @dragleave.prevent="isDragging = false"
            @drop.prevent="handleFileDrop"
          >
            <div class="drop-icon">
              <UploadCloud :size="30" />
            </div>
            <div class="drop-texts">
              <strong class="drop-title">Tarik & Lepas File Audio di Sini (Bisa Banyak Sekaligus)</strong>
              <p class="drop-desc">
                Mendukung format <code>.mp3</code>, <code>.wav</code>, <code>.m4a</code>, <code>.aac</code>, <code>.ogg</code> dari ElevenLabs, Suno AI, Gemini, atau rekaman sendiri.
              </p>
            </div>
            <label class="btn btn-primary cursor-pointer drop-btn">
              <FolderUp :size="14" />
              <span>Pilih File Audio Komputer</span>
              <input
                type="file"
                multiple
                accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
                class="sr-only"
                @change="handleFileInput"
              />
            </label>
          </div>

          <!-- Tabel Pemetaan File yang Dipilih -->
          <div v-if="queuedItems.length" class="aim-table-wrap">
            <div class="aim-table-head-bar">
              <div class="flex items-center gap-2">
                <Layers :size="14" class="text-primary" />
                <strong>Daftar File yang Dideteksi ({{ queuedItems.length }} File)</strong>
              </div>
              <button type="button" class="btn btn-xs btn-ghost text-danger" @click="queuedItems = []">
                <Trash2 :size="12" /> Bersihkan Semua
              </button>
            </div>

            <div class="aim-items-list">
              <div
                v-for="(item, idx) in queuedItems"
                :key="item.file.name + idx"
                class="aim-item-row"
                :class="item.type"
              >
                <!-- Info File Asli -->
                <div class="aim-file-info">
                  <span class="aim-type-pill" :class="item.type">
                    {{ item.type === 'dialog' ? '🎙️ Dialog' : item.type === 'sfx' ? '💥 SFX' : item.type === 'bgm' ? '🎵 BGM' : '❓ Abaikan' }}
                  </span>
                  <div class="aim-filename-group">
                    <strong class="aim-filename truncate" :title="item.file.name">{{ item.file.name }}</strong>
                    <span class="aim-filesize font-mono">{{ formatFileSize(item.file.size) }}</span>
                  </div>
                </div>

                <!-- Dropdown Pemetaan Manual jika AI salah tebak -->
                <div class="aim-mapping-target">
                  <label class="target-label">Target Alokasi:</label>
                  <select v-model="item.targetKey" class="aim-select font-mono" @change="onTargetChanged(item)">
                    <!-- Opsi Dialog -->
                    <optgroup label="🎙️ Dialog & Lip-Sync per Shot">
                      <option v-for="(sb, sIdx) in storyboards" :key="'d_' + sIdx" :value="'dialog:' + sIdx">
                        Dialog Shot #{{ sIdx + 1 }}: {{ sb.title || `Shot ${sIdx + 1}` }}
                      </option>
                    </optgroup>
                    <!-- Opsi SFX -->
                    <optgroup label="💥 Sound Effects (SFX)">
                      <option v-for="(sb, sIdx) in storyboards" :key="'s_' + sIdx" :value="'sfx:' + sIdx">
                        SFX Shot #{{ sIdx + 1 }}: {{ sb.title || `Shot ${sIdx + 1}` }}
                      </option>
                    </optgroup>
                    <!-- Opsi BGM -->
                    <optgroup label="🎵 Soundtrack BGM Episode">
                      <option value="bgm:0">BGM Fase 1: Pembuka / Tensi Rendah</option>
                      <option value="bgm:1">BGM Fase 2: Puncak Konflik / Negosiasi</option>
                      <option value="bgm:2">BGM Fase 3: Ending Gantung (Cliffhanger)</option>
                    </optgroup>
                    <!-- Opsi Skip -->
                    <option value="ignore">❌ Jangan Impor File Ini</option>
                  </select>
                </div>

                <!-- Pemutar Pratinjau Suara -->
                <div class="aim-audio-preview">
                  <audio controls :src="item.previewUrl" class="aim-native-player"></audio>
                </div>

                <!-- Tombol Hapus Row -->
                <button type="button" class="btn btn-xs btn-ghost text-danger" @click="removeItem(idx)" title="Hapus dari antrean">
                  <Trash2 :size="13" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Footer Modal -->
        <div class="aim-footer">
          <div class="footer-stats">
            <span v-if="queuedItems.length" class="stats-text">
              Siap diunggah: <strong>{{ queuedItems.filter(i => i.targetKey !== 'ignore').length }}</strong> file
              ({{ countByType('dialog') }} Dialog, {{ countByType('sfx') }} SFX, {{ countByType('bgm') }} BGM)
            </span>
            <span v-else class="text-dim" style="font-size: 11.5px;">
              Silakan pilih atau tarik file audio dari ElevenLabs, Suno, atau folder komputer Anda.
            </span>
          </div>

          <div class="footer-actions">
            <button type="button" class="btn btn-ghost" :disabled="isApplying" @click="emit('close')">
              Batal
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="!validItemsCount || isApplying"
              @click="applyAudioImport"
            >
              <Loader2 v-if="isApplying" :size="14" class="animate-spin" />
              <Check v-else :size="14" />
              <span>{{ isApplying ? `Mengunggah & Memetakan (${appliedProgress}/${validItemsCount})...` : `Terapkan ${validItemsCount} File Audio ke Episode` }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import {
  FolderUp, X, Sparkles, Mic, Music, UploadCloud, Layers, Trash2, Check, Loader2,
} from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { uploadAPI, storyboardAPI, episodeAPI } from '~/composables/useApi'

interface AudioQueueItem {
  file: File
  previewUrl: string
  type: 'dialog' | 'sfx' | 'bgm' | 'ignore'
  targetKey: string // e.g. "dialog:0", "sfx:2", "bgm:1", "ignore"
  targetIndex: number
}

const props = defineProps<{
  open: boolean
  storyboards: Array<any>
  episodeId: number
  episodeNumber?: number | string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'applied'): void
}>()

const isDragging = ref(false)
const queuedItems = ref<AudioQueueItem[]>([])
const isApplying = ref(false)
const appliedProgress = ref(0)

const validItemsCount = computed(() => {
  return queuedItems.value.filter(i => i.targetKey !== 'ignore').length
})

function countByType(type: 'dialog' | 'sfx' | 'bgm') {
  return queuedItems.value.filter(i => i.type === type && i.targetKey !== 'ignore').length
}

function handleFileInput(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files) {
    addFiles(Array.from(input.files))
    input.value = ''
  }
}

function handleFileDrop(e: DragEvent) {
  isDragging.value = false
  if (e.dataTransfer?.files) {
    addFiles(Array.from(e.dataTransfer.files))
  }
}

function addFiles(files: File[]) {
  const audioFiles = files.filter(f => /\.(mp3|wav|m4a|aac|ogg)$/i.test(f.name) || f.type.startsWith('audio/'))
  if (!audioFiles.length) {
    toast.error('Tidak ada file audio (.mp3, .wav, .m4a) yang valid.')
    return
  }

  const totalShots = props.storyboards.length || 10
  for (const file of audioFiles) {
    const detected = detectAudioTarget(file.name, totalShots)
    const previewUrl = URL.createObjectURL(file)
    queuedItems.value.push({
      file,
      previewUrl,
      type: detected.type,
      targetKey: detected.targetKey,
      targetIndex: detected.targetIndex,
    })
  }

  toast.success(`${audioFiles.length} file audio ditambahkan ke antrean pemetaan.`)
}

function detectAudioTarget(filename: string, totalShots: number): { type: 'dialog' | 'sfx' | 'bgm' | 'ignore'; targetKey: string; targetIndex: number } {
  const clean = filename.toLowerCase()

  // 1. Deteksi BGM
  if (/bgm|soundtrack|music|musik|suno|theme|score/i.test(clean)) {
    if (/fase[_-]?1|phase[_-]?1|opening|awal|intro|theme|pembuka/i.test(clean)) {
      return { type: 'bgm', targetKey: 'bgm:0', targetIndex: 0 }
    }
    if (/fase[_-]?2|phase[_-]?2|climax|konflik|klimaks|tension|action/i.test(clean)) {
      return { type: 'bgm', targetKey: 'bgm:1', targetIndex: 1 }
    }
    if (/fase[_-]?3|phase[_-]?3|ending|penutup|cliffhanger|final|out/i.test(clean)) {
      return { type: 'bgm', targetKey: 'bgm:2', targetIndex: 2 }
    }
    // Jika hanya bgm_01 / bgm_02
    const numMatch = clean.match(/(?:bgm|music|suno)[_-]?0*([1-3])/i)
    if (numMatch && numMatch[1]) {
      const idx = parseInt(numMatch[1], 10) - 1
      return { type: 'bgm', targetKey: `bgm:${idx}`, targetIndex: idx }
    }
    return { type: 'bgm', targetKey: 'bgm:0', targetIndex: 0 }
  }

  // 2. Deteksi SFX (Sound Effects / Foley)
  if (/sfx|foley|effect|efek|ambient|suara[_-]pintu|tamparan|langkah/i.test(clean)) {
    const num = extractShotNumber(clean, totalShots)
    if (num >= 0) {
      return { type: 'sfx', targetKey: `sfx:${num}`, targetIndex: num }
    }
    return { type: 'sfx', targetKey: 'sfx:0', targetIndex: 0 }
  }

  // 3. Default: Voiceover / Dialog Karakter
  const num = extractShotNumber(clean, totalShots)
  if (num >= 0) {
    return { type: 'dialog', targetKey: `dialog:${num}`, targetIndex: num }
  }

  // Jika nama file berisi nama karakter umum
  if (/dialog|dialogue|vo|voice|speak|tts/i.test(clean)) {
    return { type: 'dialog', targetKey: 'dialog:0', targetIndex: 0 }
  }

  return { type: 'dialog', targetKey: 'dialog:0', targetIndex: 0 }
}

function extractShotNumber(clean: string, totalShots: number): number {
  if (/ending|anchor|cliffhanger|final/i.test(clean)) return totalShots - 1
  const patterns = [
    /(?:shot|scene|sc|sh|dialog|dialogue|audio|sfx|foley)[_-]?0*(\d+)/i,
    /(?:^|[^\d])0*(\d+)(?:\.mp3|\.wav|\.m4a|\.aac|\.ogg|$)/i,
  ]
  for (const p of patterns) {
    const match = clean.match(p)
    if (match && match[1]) {
      const n = parseInt(match[1], 10)
      if (n >= 1 && n <= totalShots) return n - 1
    }
  }
  return -1
}

function onTargetChanged(item: AudioQueueItem) {
  if (item.targetKey === 'ignore') {
    item.type = 'ignore'
    item.targetIndex = -1
  } else if (item.targetKey.startsWith('dialog:')) {
    item.type = 'dialog'
    item.targetIndex = parseInt(item.targetKey.replace('dialog:', ''), 10)
  } else if (item.targetKey.startsWith('sfx:')) {
    item.type = 'sfx'
    item.targetIndex = parseInt(item.targetKey.replace('sfx:', ''), 10)
  } else if (item.targetKey.startsWith('bgm:')) {
    item.type = 'bgm'
    item.targetIndex = parseInt(item.targetKey.replace('bgm:', ''), 10)
  }
}

function removeItem(idx: number) {
  const item = queuedItems.value[idx]
  if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl)
  queuedItems.value.splice(idx, 1)
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

async function applyAudioImport() {
  const validItems = queuedItems.value.filter(i => i.targetKey !== 'ignore')
  if (!validItems.length) return

  isApplying.value = true
  appliedProgress.value = 0
  const toastId = toast.loading(`Mengunggah ${validItems.length} file audio ke database...`)

  let successCount = 0
  const bgmTracksToUpdate: Record<number, { url: string; name: string }> = {}

  for (const item of validItems) {
    try {
      const uploadRes = await uploadAPI.audio(item.file)
      const cleanUrl = uploadRes.url.replace(/^\/+/, '')

      if (item.type === 'dialog') {
        const targetSb = props.storyboards[item.targetIndex]
        if (targetSb?.id) {
          await storyboardAPI.update(targetSb.id, {
            audio_url: cleanUrl,
            audio_name: item.file.name,
          })
          successCount++
        }
      } else if (item.type === 'sfx') {
        const targetSb = props.storyboards[item.targetIndex]
        if (targetSb?.id) {
          await storyboardAPI.update(targetSb.id, {
            sfx_audio_url: cleanUrl,
            sfx_audio_name: item.file.name,
          })
          successCount++
        }
      } else if (item.type === 'bgm') {
        bgmTracksToUpdate[item.targetIndex] = {
          url: cleanUrl,
          name: item.file.name,
        }
        successCount++
      }
    } catch (err: any) {
      console.warn('Gagal upload file audio:', item.file.name, err)
    } finally {
      appliedProgress.value++
    }
  }

  // Jika ada track BGM, simpan ke episodes
  if (Object.keys(bgmTracksToUpdate).length > 0 && props.episodeId) {
    try {
      const payload: Record<string, any> = {
        bgm_tracks: JSON.stringify(bgmTracksToUpdate),
      }
      if (bgmTracksToUpdate[0]?.url) {
        payload.bgm_audio_url = bgmTracksToUpdate[0].url
        payload.bgm_audio_name = bgmTracksToUpdate[0].name
      }
      await episodeAPI.update(props.episodeId, payload)
    } catch (e) {
      console.warn('Gagal update episode BGM tracks:', e)
    }
  }

  isApplying.value = false
  toast.success(`Berhasil menerapkan ${successCount} file audio ke episode!`, { id: toastId })
  emit('applied')
  emit('close')
}
</script>

<style scoped>
.audio-import-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.78);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1050;
  padding: 16px;
}
.audio-import-dialog {
  background: #111827;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  width: 100%;
  max-width: 960px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 24px 48px -12px rgba(0, 0, 0, 0.7);
}

/* Header */
.aim-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.header-info {
  display: flex;
  align-items: center;
  gap: 12px;
}
.header-icon-badge {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: rgba(56, 189, 248, 0.12);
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
  color: #94a3b8;
  margin: 2px 0 0 0;
}

/* Naming Guide */
.aim-naming-guide {
  background: rgba(15, 23, 42, 0.6);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding: 12px 20px;
}
.guide-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #f1f5f9;
  margin-bottom: 10px;
}
.guide-columns {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 10px;
}
@media (max-width: 820px) {
  .guide-columns {
    grid-template-columns: 1fr;
  }
}
.guide-col {
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.guide-col.dialog-guide {
  border-left: 3px solid #38bdf8;
}
.guide-col.sfx-guide {
  border-left: 3px solid #f59e0b;
}
.guide-col.bgm-guide {
  border-left: 3px solid #a855f7;
}
.guide-col-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: #e2e8f0;
}
.guide-text {
  font-size: 10.5px;
  color: #94a3b8;
  margin: 0;
  line-height: 1.35;
}
.guide-examples {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}
.ex-chip {
  background: rgba(0, 0, 0, 0.4);
  color: #a5f3fc;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
}
.sfx-guide .ex-chip {
  color: #fde68a;
}
.bgm-guide .ex-chip {
  color: #e9d5ff;
}
.guide-result {
  font-size: 10px;
  color: #64748b;
  margin-top: 2px;
}
.guide-result strong {
  color: #cbd5e1;
}

/* Body */
.aim-body {
  padding: 16px 20px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* Dropzone */
.aim-dropzone {
  border: 2px dashed rgba(255, 255, 255, 0.15);
  border-radius: 10px;
  padding: 18px 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.015);
  transition: all 0.2s;
}
.aim-dropzone.is-dragging {
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.08);
}
.drop-icon {
  color: #38bdf8;
}
.drop-title {
  font-size: 13px;
  color: #e2e8f0;
}
.drop-desc {
  font-size: 11px;
  color: #94a3b8;
  margin: 2px 0 6px 0;
}
.drop-desc code {
  color: #38bdf8;
  background: rgba(56, 189, 248, 0.1);
  padding: 1px 4px;
  border-radius: 3px;
}

/* Table */
.aim-table-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.aim-table-head-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #e2e8f0;
}
.aim-items-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 280px;
  overflow-y: auto;
  padding-right: 4px;
}
.aim-item-row {
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  padding: 8px 12px;
  display: grid;
  grid-template-columns: 1.5fr 1.6fr 1fr auto;
  align-items: center;
  gap: 12px;
}
.aim-file-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.aim-type-pill {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  white-space: nowrap;
}
.aim-type-pill.dialog {
  background: rgba(56, 189, 248, 0.15);
  color: #38bdf8;
}
.aim-type-pill.sfx {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}
.aim-type-pill.bgm {
  background: rgba(168, 85, 247, 0.15);
  color: #c084fc;
}
.aim-type-pill.ignore {
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
}
.aim-filename-group {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.aim-filename {
  font-size: 11.5px;
  color: #f1f5f9;
}
.aim-filesize {
  font-size: 10px;
  color: #64748b;
}
.aim-mapping-target {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.target-label {
  font-size: 10px;
  color: #94a3b8;
}
.aim-select {
  background: #0f172a;
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: #f8fafc;
  border-radius: 6px;
  font-size: 11px;
  padding: 4px 8px;
  outline: none;
}
.aim-select:focus {
  border-color: #38bdf8;
}
.aim-native-player {
  width: 100%;
  height: 28px;
}

/* Footer */
.aim-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(15, 23, 42, 0.4);
}
.stats-text {
  font-size: 12px;
  color: #cbd5e1;
}
.stats-text strong {
  color: #38bdf8;
}
.footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
