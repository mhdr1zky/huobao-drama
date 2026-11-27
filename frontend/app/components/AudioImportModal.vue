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
            <strong>Aturan Format Penamaan File (Otomatis Terpetakan):</strong>
          </div>
          <div class="guide-columns is-two-cols">
            <div class="guide-col dialog-guide">
              <div class="guide-col-head">
                <Mic :size="13" class="text-primary" />
                <strong>1. Voiceover / Dialog Karakter per Shot (ElevenLabs)</strong>
              </div>
              <p class="guide-text">Untuk suara ucapan karakter agar gerakan bibir (Lip-Sync) otomatis sinkron di video.</p>
              <div class="guide-examples font-mono">
                <span class="ex-chip">audio1.wav</span>
                <span class="ex-chip">audio 2.mp3</span>
                <span class="ex-chip">shot_01.mp3</span>
                <span class="ex-chip">01.mp3</span>
                <span class="ex-chip">cola_kaleng.mp3</span>
              </div>
              <div class="guide-result">Dipetakan ke: <strong>Trek Dialog Shot Terkait</strong></div>
            </div>

            <div class="guide-col bgm-guide">
              <div class="guide-col-head">
                <Music :size="13" class="text-purple" />
                <strong>2. Musik Latar (BGM) Episode (Suno AI)</strong>
              </div>
              <p class="guide-text">Cukup 1 file lagu instrumental (1-2 menit) untuk mengiringi keseluruhan episode.</p>
              <div class="guide-examples font-mono">
                <span class="ex-chip">bgm.mp3</span>
                <span class="ex-chip">suno_episode.mp3</span>
                <span class="ex-chip">soundtrack.wav</span>
                <span class="ex-chip">theme_song.mp3</span>
              </div>
              <div class="guide-result">Dipetakan ke: <strong>Musik Latar Utama Episode</strong></div>
            </div>
          </div>
          <div class="aim-sfx-note">
            <Sparkles :size="12" class="text-warning" />
            <span><strong>Catatan Efek Suara (SFX):</strong> Efek suara (pintu, tamparan, langkah, dsb.) otomatis dihasilkan oleh model video AI saat pembuatan video, sehingga tidak perlu dibuat/diunggah satu per satu.</span>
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
                  <div class="target-head">
                    <label class="target-label">Target Alokasi:</label>
                    <span v-if="getSelectedDialogue(item)" class="target-cue truncate">
                      {{ getSelectedDialogue(item) }}
                    </span>
                  </div>
                  <select v-model="item.targetKey" class="aim-select font-mono" @change="onTargetChanged(item)">
                    <!-- Opsi Dialog -->
                    <optgroup label="🎙️ Dialog & Lip-Sync per Shot">
                      <option v-for="(sb, sIdx) in storyboards" :key="'d_' + sIdx" :value="'dialog:' + sIdx">
                        Shot #{{ sIdx + 1 }}: "{{ truncateText(sb.dialogue || sb.result || sb.description || `Shot ${sIdx + 1}`, 36) }}"
                      </option>
                    </optgroup>
                    <!-- Opsi Voiceover Utuh 1 Episode -->
                    <optgroup label="🎙️ Voiceover Utuh 1 Episode (ElevenLabs)">
                      <option value="voice:main">⭐ 1 File Voiceover Lengkap Seluruh Episode</option>
                    </optgroup>
                    <!-- Opsi BGM -->
                    <optgroup label="🎵 Musik Latar (BGM) Utama Episode">
                      <option value="bgm:main">🎵 1 Lagu BGM Utama Episode</option>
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
  type: 'dialog' | 'bgm' | 'voice' | 'ignore'
  targetKey: string // e.g. "dialog:0", "bgm:main", "voice:main", "ignore"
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

function countByType(type: 'dialog' | 'bgm' | 'voice') {
  return queuedItems.value.filter(i => i.type === type && i.targetKey !== 'ignore').length
}

function truncateText(text?: string, max = 35) {
  if (!text) return ''
  const clean = text.replace(/[\r\n\t]+/g, ' ').trim()
  return clean.length > max ? clean.slice(0, max) + '...' : clean
}

function getSelectedDialogue(item: AudioQueueItem): string {
  if (item.targetKey === 'voice:main') return '⭐ Voiceover Master: Naskah Lengkap Seluruh Episode'
  if (item.targetKey === 'bgm:main') return '🎵 BGM Instrumental Pengiring Seluruh Episode'
  if (item.type === 'dialog' && item.targetIndex >= 0) {
    const sb = props.storyboards[item.targetIndex]
    return sb?.dialogue || sb?.result || sb?.description || ''
  }
  return ''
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

function findBestShotMatchByText(filename: string): number {
  const cleanName = filename.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/gi, ' ')
  const words = cleanName.split(/\s+/).filter(w => w.length >= 3 && !['audio', 'sound', 'voice', 'shot', 'elevenlabs', 'mp3', 'wav', 'track', 'dialog'].includes(w))
  if (!words.length) return -1

  let bestIndex = -1
  let maxMatches = 0

  props.storyboards.forEach((sb, sIdx) => {
    const text = (sb.dialogue || sb.result || sb.description || '').toLowerCase()
    let matches = 0
    for (const w of words) {
      if (text.includes(w)) matches++
    }
    if (matches > maxMatches) {
      maxMatches = matches
      bestIndex = sIdx
    }
  })

  return maxMatches > 0 ? bestIndex : -1
}

function detectAudioTarget(filename: string, totalShots: number): { type: 'dialog' | 'bgm' | 'voice' | 'ignore'; targetKey: string; targetIndex: number } {
  const clean = filename.toLowerCase()

  // 1. Deteksi Voiceover Utuh 1 Episode
  if (/voiceover_full|naskah_lengkap|master_voice|episode_voice|full_audio|master_audio|audio_lengkap/i.test(clean)) {
    return { type: 'voice', targetKey: 'voice:main', targetIndex: 0 }
  }

  // 2. Deteksi BGM
  if (/bgm|soundtrack|music|musik|suno|theme|score/i.test(clean)) {
    return { type: 'bgm', targetKey: 'bgm:main', targetIndex: 0 }
  }

  // 3. Pencocokan Cerdas Dialog Shot:
  // a. Cek nomor shot di nama file (misal audio1.wav, audio (1).wav, shot_02.mp3, 03.wav)
  const num = extractShotNumber(clean, totalShots)
  if (num >= 0) {
    return { type: 'dialog', targetKey: `dialog:${num}`, targetIndex: num }
  }

  // b. Cek kemiripan kata di naskah dialog shot (misal nama file mengandung kata dalam dialog)
  const textMatch = findBestShotMatchByText(clean)
  if (textMatch >= 0) {
    return { type: 'dialog', targetKey: `dialog:${textMatch}`, targetIndex: textMatch }
  }

  // c. Jika nama file berisi nama karakter
  for (let sIdx = 0; sIdx < props.storyboards.length; sIdx++) {
    const sb = props.storyboards[sIdx]
    const charName = (sb.character || sb.charName || '').toLowerCase()
    if (charName && clean.includes(charName)) {
      return { type: 'dialog', targetKey: `dialog:${sIdx}`, targetIndex: sIdx }
    }
  }

  return { type: 'dialog', targetKey: 'dialog:0', targetIndex: 0 }
}

function extractShotNumber(clean: string, totalShots: number): number {
  if (/ending|anchor|cliffhanger|final/i.test(clean)) return totalShots - 1
  const patterns = [
    /(?:shot|scene|sc|sh|dialog|dialogue|audio|track|vo)[\s_-]*\(?0*(\d+)\)?/i,
    /\(0*(\d+)\)/i,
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
  } else if (item.targetKey === 'bgm:main') {
    item.type = 'bgm'
    item.targetIndex = 0
  } else if (item.targetKey === 'voice:main') {
    item.type = 'voice'
    item.targetIndex = 0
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
  const toastId = toast.loading(`Mengunggah ${validItems.length} file audio ke episode...`)

  let successCount = 0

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
      } else if (item.type === 'bgm' && props.episodeId) {
        await episodeAPI.update(props.episodeId, {
          bgm_audio_url: cleanUrl,
          bgm_audio_name: item.file.name,
        })
        successCount++
      } else if (item.type === 'voice' && props.episodeId) {
        await episodeAPI.update(props.episodeId, {
          voice_audio_url: cleanUrl,
          voice_audio_name: item.file.name,
        })
        successCount++
      }
    } catch (err: any) {
      console.warn('Gagal upload file audio:', item.file.name, err)
    } finally {
      appliedProgress.value++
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
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.aim-sfx-note {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(245, 158, 11, 0.08);
  border: 1px solid rgba(245, 158, 11, 0.2);
  border-radius: 6px;
  padding: 6px 12px;
  margin-top: 10px;
  font-size: 11px;
  color: #fde68a;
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
.aim-type-pill.voice {
  background: rgba(52, 211, 153, 0.15);
  color: #34d399;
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
  min-width: 0;
}
.target-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.target-label {
  font-size: 10px;
  color: #94a3b8;
  flex-shrink: 0;
}
.target-cue {
  font-size: 10px;
  color: #38bdf8;
  font-style: italic;
  max-width: 200px;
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
