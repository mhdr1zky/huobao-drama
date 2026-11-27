<template>
  <Teleport to="body">
    <div v-if="open" class="overlay import-modal-overlay" @click.self="emit('close')">
      <div class="dialog import-dialog" role="dialog" aria-modal="true" aria-label="Impor Storyboard AI Chat">
        <div class="import-header">
          <div class="import-title-group">
            <div class="import-icon">
              <Film :size="20" :stroke-width="1.8" />
            </div>
            <div>
              <h2 class="import-title">Impor Storyboard dari AI Chat</h2>
              <p class="import-subtitle">Tempelkan hasil respons JSON pemecahan storyboard (shots) dari AI Chat di bawah ini</p>
            </div>
          </div>
          <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
            <X :size="18" />
          </button>
        </div>

        <div class="import-body">
          <div class="input-section">
            <label class="field-label">
              <span>Hasil Respons JSON Storyboard:</span>
              <span class="field-hint">Mendukung blok ```json, format {"storyboards": [...]}, atau array shot [...]</span>
            </label>
            <textarea
              v-model="rawInput"
              class="import-textarea"
              placeholder='Tempelkan JSON dari ChatGPT / Claude di sini, contoh:&#10;{&#10;  "storyboards": [&#10;    {&#10;      "shot_number": 1,&#10;      "title": "Awal Ketegangan",&#10;      "shot_type": "Close-up",&#10;      "description": "Rangga menatap lawan bicaranya...",&#10;      "duration": 4&#10;    }&#10;  ]&#10;}'
              rows="9"
            ></textarea>
          </div>

          <!-- Pratinjau Deteksi Hasil Parsing -->
          <div v-if="parseStatus.parsed" class="preview-card">
            <div class="preview-head">
              <span class="preview-badge success">
                <Check :size="13" /> Format Terdeteksi
              </span>
              <span class="preview-summary">
                <strong>{{ parsedShots.length }} Shot</strong> terdeteksi · Estimasi total durasi: <strong>{{ totalDuration }} detik</strong>
              </span>
            </div>

            <!-- List shot ringkasan -->
            <div class="shot-preview-list">
              <div
                v-for="(s, i) in parsedShots.slice(0, 6)"
                :key="i"
                class="shot-preview-item"
              >
                <span class="shot-num-badge">#{{ s.shot_number || (i + 1) }}</span>
                <div class="shot-preview-content">
                  <div class="shot-preview-title">
                    <span class="tag tag-accent">{{ s.shot_type || 'Shot' }}</span>
                    <strong>{{ s.title || `Shot ${s.shot_number || (i + 1)}` }}</strong>
                    <span v-if="s.location" class="tag tag-ghost">{{ s.location }}</span>
                    <span class="tag tag-ghost ml-auto">{{ s.duration || 4 }}s</span>
                  </div>
                  <div class="shot-preview-desc">
                    {{ s.description || s.video_prompt || s.image_prompt || '—' }}
                  </div>
                </div>
              </div>

              <div v-if="parsedShots.length > 6" class="shot-more-indicator">
                + {{ parsedShots.length - 6 }} shot lainnya akan diimpor
              </div>
            </div>

            <!-- Opsi Gantikan Storyboard Lama -->
            <label class="replace-checkbox-row">
              <input type="checkbox" v-model="replaceExisting" />
              <span>Gantikan storyboard yang sudah ada pada episode ini (bersihkan shot lama)</span>
            </label>
          </div>

          <div v-else-if="parseStatus.error" class="error-notice">
            <AlertCircle :size="16" />
            <span>{{ parseStatus.error }}</span>
          </div>
        </div>

        <div class="import-footer">
          <button type="button" class="btn" @click="emit('close')">Batal</button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="!parseStatus.parsed || isSubmitting"
            @click="submitImport"
          >
            <Loader2 v-if="isSubmitting" :size="14" class="animate-spin" />
            <Film v-else :size="14" />
            {{ isSubmitting ? 'Mengimpor...' : `Impor ${parsedShots.length ? parsedShots.length + ' Shot' : 'Storyboard'}` }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { Film, X, Check, AlertCircle, Loader2 } from 'lucide-vue-next'
import { episodeAPI } from '~/composables/useApi'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  episodeId: { type: Number, required: true },
})

const emit = defineEmits(['close', 'imported'])

const rawInput = ref('')
const isSubmitting = ref(false)
const replaceExisting = ref(true)

watch(() => props.open, (val) => {
  if (val) {
    rawInput.value = ''
    isSubmitting.value = false
    replaceExisting.value = true
  }
})

function cleanJsonString(raw) {
  if (!raw) return ''
  return raw
    // Normalisasi kutip miring ke kutip ganda standar
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
    // Normalisasi kutip tunggal miring
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'")
    // Hapus zero-width space & BOM
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    // Hapus baris komentar // ...
    .replace(/\/\/[^\n\r]*/g, '')
    // Hapus blok komentar /* ... */
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // Hapus trailing comma sebelum } atau ]
    .replace(/,\s*([}\]])/g, '$1')
}

function extractJson(text) {
  if (!text) return null
  const cleaned = cleanJsonString(text.trim())

  // 1. Blok markdown ```json ... ```
  const mdMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (mdMatch) {
    try {
      return JSON.parse(cleanJsonString(mdMatch[1].trim()))
    } catch {}
  }

  // 2. Coba parse langsung
  try {
    return JSON.parse(cleaned)
  } catch {}

  // 3. Cari kurung siku pertama sampai terakhir (array)
  const firstBracket = cleaned.indexOf('[')
  const lastBracket = cleaned.lastIndexOf(']')
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    try {
      return JSON.parse(cleanJsonString(cleaned.slice(firstBracket, lastBracket + 1)))
    } catch {}
  }

  // 4. Cari kurung kurawal pertama sampai terakhir (objek)
  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(cleanJsonString(cleaned.slice(firstBrace, lastBrace + 1)))
    } catch {}
  }

  return null
}

const parsedShots = computed(() => {
  if (!rawInput.value.trim()) return []
  const data = extractJson(rawInput.value)
  if (!data) return []

  if (Array.isArray(data)) {
    return data
  }
  if (Array.isArray(data.storyboards)) {
    return data.storyboards
  }
  if (Array.isArray(data.shots)) {
    return data.shots
  }
  if (Array.isArray(data.segments)) {
    return data.segments
  }
  return []
})

const totalDuration = computed(() => {
  return parsedShots.value.reduce((acc, s) => acc + (Number(s.duration) > 0 ? Number(s.duration) : 4), 0)
})

const parseStatus = computed(() => {
  const text = rawInput.value.trim()
  if (!text) {
    return { parsed: false, error: null }
  }

  if (parsedShots.value.length > 0) {
    return {
      parsed: true,
      error: null,
      summary: `${parsedShots.value.length} shot terdeteksi`,
    }
  }

  return {
    parsed: false,
    error: 'Format JSON belum valid atau tidak ditemukan array storyboards/shots. Pastikan format output AI Chat berupa JSON.',
  }
})

async function submitImport() {
  if (!parsedShots.value.length) return
  isSubmitting.value = true
  try {
    const payload = {
      storyboards: parsedShots.value,
      replace_existing: replaceExisting.value,
    }

    const res = await episodeAPI.importStoryboards(props.episodeId, payload)
    toast.success(`Berhasil mengimpor ${res.created} shot storyboard! (Durasi: ${res.totalDuration}s)`)
    emit('imported', res)
    emit('close')
  } catch (err) {
    toast.error(err.message || 'Gagal mengimpor storyboard')
  } finally {
    isSubmitting.value = false
  }
}
</script>

<style scoped>
.import-modal-overlay {
  position: fixed; inset: 0;
  background: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center;
  z-index: 1000; padding: 20px;
}
.import-dialog {
  background: var(--bg-1, #1e1e24);
  border: 1px solid var(--border, #333);
  border-radius: var(--radius-lg, 12px);
  width: 100%; max-width: 680px;
  max-height: 90vh; display: flex; flex-direction: column;
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.45);
}
.import-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 18px 22px; border-bottom: 1px solid var(--border, #2a2a32);
}
.import-title-group { display: flex; align-items: center; gap: 12px; }
.import-icon {
  width: 38px; height: 38px; border-radius: 9px;
  background: rgba(249, 115, 22, 0.12);
  color: #f97316;
  display: flex; align-items: center; justify-content: center;
}
.import-title { font-size: 16px; font-weight: 700; margin: 0; color: var(--text-0, #fff); }
.import-subtitle { font-size: 12px; color: var(--text-2, #888); margin: 2px 0 0; }
.btn-icon {
  background: transparent; border: none; color: var(--text-2, #888);
  cursor: pointer; padding: 6px; border-radius: 6px; display: flex;
}
.btn-icon:hover { color: var(--text-0, #fff); background: var(--bg-hover, rgba(255,255,255,0.06)); }

.import-body { padding: 20px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }
.field-label { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--text-1, #ccc); }
.field-hint { font-size: 11px; color: var(--text-3, #777); font-weight: 400; }
.import-textarea {
  width: 100%; font-family: var(--font-mono, monospace); font-size: 12px;
  background: var(--bg-0, #141418); border: 1px solid var(--border, #333);
  border-radius: var(--radius, 8px); padding: 12px; color: var(--text-0, #eee);
  resize: vertical; line-height: 1.5;
}
.import-textarea:focus { outline: none; border-color: #f97316; }

.preview-card {
  background: var(--bg-0, #141418); border: 1px solid rgba(34, 197, 94, 0.3);
  border-radius: var(--radius, 8px); padding: 14px 16px; display: flex; flex-direction: column; gap: 12px;
}
.preview-head { display: flex; align-items: center; justify-content: space-between; }
.preview-badge.success {
  display: inline-flex; align-items: center; gap: 5px;
  background: rgba(34, 197, 94, 0.15); color: #22c55e;
  font-size: 11px; font-weight: 650; padding: 3px 8px; border-radius: 12px;
}
.preview-summary { font-size: 12px; color: var(--text-1, #ccc); }

.shot-preview-list {
  display: flex; flex-direction: column; gap: 6px;
  max-height: 220px; overflow-y: auto;
}
.shot-preview-item {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 8px 10px; background: rgba(255, 255, 255, 0.03);
  border-radius: 6px; border: 1px solid var(--border, #2a2a32);
}
.shot-num-badge {
  font-size: 11px; font-weight: 700; color: #f97316;
  background: rgba(249, 115, 22, 0.1); padding: 2px 6px; border-radius: 4px;
}
.shot-preview-content { flex: 1; min-width: 0; }
.shot-preview-title { display: flex; align-items: center; gap: 6px; font-size: 12px; margin-bottom: 2px; }
.shot-preview-desc { font-size: 11px; color: var(--text-2, #888); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.shot-more-indicator { font-size: 11px; color: var(--text-2, #888); text-align: center; padding: 4px 0; font-style: italic; }

.replace-checkbox-row {
  display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-2, #aaa);
  cursor: pointer; user-select: none; padding-top: 4px; border-top: 1px solid var(--border, #2a2a32);
}

.error-notice {
  display: flex; align-items: center; gap: 8px;
  background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3);
  color: #ef4444; border-radius: var(--radius, 8px); padding: 10px 14px; font-size: 12px;
}

.import-footer {
  display: flex; align-items: center; justify-content: flex-end; gap: 10px;
  padding: 14px 22px; border-top: 1px solid var(--border, #2a2a32);
}
</style>
