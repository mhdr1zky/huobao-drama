<template>
  <Teleport to="body">
    <div v-if="open" class="overlay import-modal-overlay" @click.self="emit('close')">
      <div class="dialog import-dialog" role="dialog" aria-modal="true" aria-label="Impor Hasil AI Chat">
        <div class="import-header">
          <div class="import-title-group">
            <div class="import-icon">
              <Download :size="20" :stroke-width="1.8" />
            </div>
            <div>
              <h2 class="import-title">{{ modalTitle }}</h2>
              <p class="import-subtitle">Tempelkan hasil respons JSON dari AI Chat gratisan di bawah ini</p>
            </div>
          </div>
          <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
            <X :size="18" />
          </button>
        </div>

        <div class="import-body">
          <div class="input-section">
            <label class="field-label">
              <span>Hasil Respons AI Chat:</span>
              <span class="field-hint">Mendukung JSON murni, blok markdown ```json, atau naskah terformat</span>
            </label>
            <textarea
              v-model="rawInput"
              class="import-textarea"
              :placeholder="placeholderText"
              rows="10"
            ></textarea>
          </div>

          <!-- Pratinjau Deteksi Hasil Parsing -->
          <div v-if="parseStatus.parsed" class="preview-card">
            <div class="preview-head">
              <span class="preview-badge success">
                <Check :size="13" /> Format Terdeteksi
              </span>
              <span class="preview-summary">{{ parseStatus.summary }}</span>
            </div>

            <!-- List item ringkasan -->
            <div class="preview-items-grid">
              <div v-if="parsedData.characters?.length" class="asset-preview-col">
                <div class="col-title">👤 Karakter ({{ parsedData.characters.length }})</div>
                <div class="tag-list">
                  <span v-for="(c, i) in parsedData.characters.slice(0, 8)" :key="i" class="asset-tag">
                    {{ c.name }} <small v-if="c.role">({{ c.role }})</small>
                  </span>
                  <span v-if="parsedData.characters.length > 8" class="asset-tag more">
                    +{{ parsedData.characters.length - 8 }} lainnya
                  </span>
                </div>
              </div>

              <div v-if="parsedData.scenes?.length" class="asset-preview-col">
                <div class="col-title">🎬 Adegan ({{ parsedData.scenes.length }})</div>
                <div class="tag-list">
                  <span v-for="(s, i) in parsedData.scenes.slice(0, 8)" :key="i" class="asset-tag">
                    {{ s.location }} <small v-if="s.time">· {{ s.time }}</small>
                  </span>
                  <span v-if="parsedData.scenes.length > 8" class="asset-tag more">
                    +{{ parsedData.scenes.length - 8 }} lainnya
                  </span>
                </div>
              </div>

              <div v-if="parsedData.props?.length" class="asset-preview-col">
                <div class="col-title">📦 Properti ({{ parsedData.props.length }})</div>
                <div class="tag-list">
                  <span v-for="(p, i) in parsedData.props.slice(0, 8)" :key="i" class="asset-tag">
                    {{ p.name }} <small v-if="p.type">({{ p.type }})</small>
                  </span>
                  <span v-if="parsedData.props.length > 8" class="asset-tag more">
                    +{{ parsedData.props.length - 8 }} lainnya
                  </span>
                </div>
              </div>

              <div v-if="parsedScriptText" class="asset-preview-col full-width">
                <div class="col-title">📜 Naskah Skenario Terformat</div>
                <div class="script-preview-text">
                  {{ parsedScriptText.slice(0, 200) }}...
                </div>
              </div>
            </div>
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
            :disabled="!canImport || isSubmitting"
            @click="doImport"
          >
            <Loader2 v-if="isSubmitting" :size="15" class="animate-spin" />
            <Download v-else :size="15" />
            {{ isSubmitting ? 'Mengimpor…' : 'Impor ke Proyek' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { Download, X, Check, AlertCircle, Loader2 } from 'lucide-vue-next'
import { episodeAPI } from '~/composables/useApi'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  episodeId: { type: Number, required: true },
  target: { type: String, default: 'all' }, // 'characters' | 'scenes' | 'props' | 'all' | 'script'
})

const emit = defineEmits(['close', 'imported'])

const rawInput = ref('')
const isSubmitting = ref(false)

watch(() => props.open, (val) => {
  if (val) {
    rawInput.value = ''
    isSubmitting.value = false
  }
})

const modalTitle = computed(() => {
  if (props.target === 'script') return 'Impor Naskah dari AI Chat'
  if (props.target === 'characters') return 'Impor Karakter dari AI Chat (JSON)'
  if (props.target === 'scenes') return 'Impor Adegan dari AI Chat (JSON)'
  if (props.target === 'props') return 'Impor Properti dari AI Chat (JSON)'
  return 'Impor Aset Produksi dari AI Chat (JSON)'
})

const placeholderText = computed(() => {
  if (props.target === 'script') {
    return 'Tempelkan naskah terformat hasil AI Chat di sini (misal: ## S01 | INT · Lokasi | Waktu ...)'
  }
  return `Tempelkan respons JSON dari AI Chat di sini, contoh:
{
  "characters": [ { "name": "Rangga", "role": "Protagonis" } ],
  "scenes": [ { "location": "Kedai Kopi", "time": "Senja" } ],
  "props": [ { "name": "Buku Puisi", "type": "Dokumen" } ]
}`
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

// Ekstraksi JSON cerdas dari teks bebas (menghapus markdown ```json ... ``` dan teks pengantar)
function extractJson(text) {
  if (!text) return null
  const cleaned = cleanJsonString(text.trim())

  // 1. Coba parse langsung
  try {
    return JSON.parse(cleaned)
  } catch {}

  // 2. Coba ekstrak dari blok markdown ```json ... ``` atau ``` ... ```
  const mdMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (mdMatch) {
    try {
      return JSON.parse(cleanJsonString(mdMatch[1].trim()))
    } catch {}
  }

  // 3. Cari kurung kurawal pertama dan terakhir { ... }
  const firstBrace = cleaned.indexOf('{')
  const lastBrace = cleaned.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(cleanJsonString(cleaned.slice(firstBrace, lastBrace + 1)))
    } catch {}
  }

  // 4. Cari kurung siku pertama dan terakhir [ ... ]
  const firstBracket = cleaned.indexOf('[')
  const lastBracket = cleaned.lastIndexOf(']')
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    try {
      return JSON.parse(cleanJsonString(cleaned.slice(firstBracket, lastBracket + 1)))
    } catch {}
  }

  return null
}

const parsedScriptText = computed(() => {
  if (props.target !== 'script') return null
  const text = rawInput.value.trim()
  if (!text) return null

  // Jika teks berupa JSON { "script": "..." }
  const json = extractJson(text)
  if (json && typeof json.script === 'string') {
    return json.script.trim()
  }

  // Atau teks skenario polos yang mengandung ## S...
  if (text.includes('##') || text.length > 20) {
    return text
  }
  return null
})

const parsedData = computed(() => {
  if (props.target === 'script') {
    return { script: parsedScriptText.value }
  }

  const json = extractJson(rawInput.value)
  if (!json) return {}

  // Jika user menempelkan array langsung [ ... ]
  if (Array.isArray(json)) {
    if (props.target === 'characters') return { characters: json }
    if (props.target === 'scenes') return { scenes: json }
    if (props.target === 'props') return { props: json }
    return { characters: json }
  }

  // Jika berupa object { characters: [...], scenes: [...], props: [...] }
  return {
    characters: Array.isArray(json.characters) ? json.characters : [],
    scenes: Array.isArray(json.scenes) ? json.scenes : [],
    props: Array.isArray(json.props) ? json.props : [],
  }
})

const parseStatus = computed(() => {
  const text = rawInput.value.trim()
  if (!text) return { parsed: false, error: null }

  if (props.target === 'script') {
    if (parsedScriptText.value) {
      return {
        parsed: true,
        summary: `Naskah terdeteksi (${parsedScriptText.value.length} karakter)`,
      }
    }
    return { parsed: false, error: 'Format naskah belum terdeteksi. Pastikan naskah memuat teks adegan.' }
  }

  const data = parsedData.value
  const cCount = data.characters?.length || 0
  const sCount = data.scenes?.length || 0
  const pCount = data.props?.length || 0

  if (cCount > 0 || sCount > 0 || pCount > 0) {
    const parts = []
    if (cCount) parts.push(`${cCount} Karakter`)
    if (sCount) parts.push(`${sCount} Adegan`)
    if (pCount) parts.push(`${pCount} Properti`)
    return {
      parsed: true,
      summary: parts.join(', '),
    }
  }

  return {
    parsed: false,
    error: 'Gagal mendeteksi JSON aset yang valid. Pastikan Anda menyalin struktur JSON lengkap dari AI Chat.',
  }
})

const canImport = computed(() => {
  if (props.target === 'script') {
    return !!parsedScriptText.value
  }
  const data = parsedData.value
  return (data.characters?.length || 0) + (data.scenes?.length || 0) + (data.props?.length || 0) > 0
})

async function doImport() {
  if (!canImport.value || isSubmitting.value) return
  isSubmitting.value = true

  try {
    if (props.target === 'script') {
      const content = parsedScriptText.value
      await episodeAPI.update(props.episodeId, { script_content: content })
      toast.success('Naskah berhasil diimpor ke episode!')
      emit('imported', { type: 'script', content })
      emit('close')
      return
    }

    const payload = {
      characters: parsedData.value.characters || [],
      scenes: parsedData.value.scenes || [],
      props: parsedData.value.props || [],
    }

    const res = await episodeAPI.importAssets(props.episodeId, payload)
    const parts = []
    if (res?.characters?.created || res?.characters?.merged) {
      parts.push(`Karakter: ${res.characters.created} baru, ${res.characters.merged} diperbarui`)
    }
    if (res?.scenes?.created || res?.scenes?.reused) {
      parts.push(`Adegan: ${res.scenes.created} baru, ${res.scenes.reused} dipakai ulang`)
    }
    if (res?.props?.created || res?.props?.merged) {
      parts.push(`Properti: ${res.props.created} baru, ${res.props.merged} diperbarui`)
    }

    toast.success(`Berhasil mengimpor aset! ${parts.join(' | ')}`)
    emit('imported', res)
    emit('close')
  } catch (err) {
    toast.error(err?.message || 'Gagal mengimpor data aset.')
  } finally {
    isSubmitting.value = false
  }
}
</script>

<style scoped>
.import-modal-overlay {
  z-index: 9999;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  position: fixed;
  inset: 0;
  backdrop-filter: blur(4px);
}
.import-dialog {
  width: 680px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 48px);
  background: var(--bg-1, #1e1e24);
  border: 1px solid var(--border-color, #2e2e38);
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
}
.import-header {
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-color, #2e2e38);
}
.import-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}
.import-icon {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  background: var(--accent-bg, rgba(99, 102, 241, 0.15));
  color: var(--accent, #6366f1);
  display: flex;
  align-items: center;
  justify-content: center;
}
.import-title {
  font-size: 15px;
  font-weight: 700;
  margin: 0;
  color: var(--text-0, #fff);
}
.import-subtitle {
  font-size: 12px;
  color: var(--text-2, #999);
  margin: 2px 0 0;
}
.import-body {
  padding: 18px 20px;
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.field-label {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-1, #ccc);
}
.field-hint {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-3, #777);
}
.import-textarea {
  width: 100%;
  height: 180px;
  resize: vertical;
  background: var(--bg-0, #121216);
  border: 1px solid var(--border-color, #2a2a34);
  border-radius: 8px;
  padding: 12px;
  color: var(--text-1, #ddd);
  font-family: monospace;
  font-size: 12px;
  line-height: 1.5;
}
.preview-card {
  background: rgba(34, 197, 94, 0.05);
  border: 1px solid rgba(34, 197, 94, 0.2);
  border-radius: 8px;
  padding: 14px;
}
.preview-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.preview-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(34, 197, 94, 0.15);
  color: #22c55e;
}
.preview-summary {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-1, #ddd);
}
.preview-items-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.asset-preview-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.col-title {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-2, #aaa);
  text-transform: uppercase;
}
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.asset-tag {
  background: var(--bg-2, #25252e);
  border: 1px solid var(--border-color, #333);
  padding: 3px 8px;
  border-radius: 4px;
  font-size: 11px;
  color: var(--text-1, #ddd);
}
.asset-tag.more {
  background: transparent;
  color: var(--text-3, #888);
}
.script-preview-text {
  font-family: monospace;
  font-size: 11px;
  background: var(--bg-0, #121216);
  padding: 8px 10px;
  border-radius: 4px;
  color: var(--text-2, #aaa);
  max-height: 80px;
  overflow: hidden;
}
.error-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.2);
  border-radius: 8px;
  padding: 10px 14px;
  color: #ef4444;
  font-size: 12px;
}
.import-footer {
  padding: 14px 20px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  border-top: 1px solid var(--border-color, #2e2e38);
  background: var(--bg-0, #141418);
}
</style>
