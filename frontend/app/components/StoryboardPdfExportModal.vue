<template>
  <Teleport to="body">
    <div v-if="open" class="overlay pdf-modal-overlay" @click.self="emit('close')">
      <div class="dialog pdf-dialog" role="dialog" aria-modal="true" aria-label="Ekspor Storyboard & Asset Sheets ke PDF untuk AI Video">
        <!-- Header Modal (Tidak Tercetak) -->
        <div class="pdf-modal-header no-print">
          <div class="header-info">
            <div class="pdf-icon-badge">
              <Printer :size="20" />
            </div>
            <div>
              <h2 class="modal-title">Ekspor Storyboard & Asset Sheets (Google Flow & AI Video Ready)</h2>
              <p class="modal-subtitle">
                Dokumen komprehensif berisi Character Bible & Sheets, Scene Sheets, Prop Sheets, serta Shot-by-Shot Storyboard lengkap dengan prompt video AI.
              </p>
            </div>
          </div>
          <div class="header-controls">
            <button type="button" class="btn btn-sm" @click="copyAiMarkdown">
              <Check v-if="copiedMarkdown" :size="14" class="text-success" />
              <Copy v-else :size="14" />
              {{ copiedMarkdown ? 'Tersalin!' : 'Salin Teks AI' }}
            </button>
            <button type="button" class="btn btn-sm" @click="downloadStandaloneHtml">
              <Download :size="14" />
              Unduh HTML Cetak
            </button>
            <button type="button" class="btn btn-sm btn-primary" @click="triggerPrint">
              <Printer :size="14" />
              Cetak / Simpan PDF (Semua {{ storyboards.length }} Shot)
            </button>
            <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
              <X :size="18" />
            </button>
          </div>
        </div>

        <!-- Filter / Pengaturan Opsi Ekspor (Tidak Tercetak) -->
        <div class="pdf-options-bar no-print">
          <div class="options-group">
            <span class="options-label">Sertakan Bagian:</span>
            <label class="opt-checkbox" :class="{ disabled: !charactersList.length }">
              <input type="checkbox" v-model="opts.includeCharacterSheets" :disabled="!charactersList.length" />
              <span>Character Sheets ({{ charactersList.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !scenesList.length }">
              <input type="checkbox" v-model="opts.includeSceneSheets" :disabled="!scenesList.length" />
              <span>Scene Sheets ({{ scenesList.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !propsList.length }">
              <input type="checkbox" v-model="opts.includePropSheets" :disabled="!propsList.length" />
              <span>Prop Sheets ({{ propsList.length }})</span>
            </label>
            <label class="opt-checkbox" :class="{ disabled: !storyboards.length }">
              <input type="checkbox" v-model="opts.includeStoryboards" :disabled="!storyboards.length" />
              <span>Storyboard Shots ({{ storyboards.length }})</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeVideoPrompts" />
              <span>Prompt Video AI</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeImagePrompts" />
              <span>Prompt Keyframe</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeDialogue" />
              <span>Dialog & Audio</span>
            </label>
          </div>
          <div class="shots-meta-summary">
            <strong>{{ charactersList.length }} Karakter</strong> · <strong>{{ scenesList.length }} Adegan</strong> · <strong>{{ propsList.length }} Prop</strong> · <strong>{{ storyboards.length }} Shot ({{ totalDurationSec }}s)</strong>
          </div>
        </div>

        <!-- Area Pratinjau Dokumen PDF (Area ini yang dicetak ke PDF) -->
        <div class="pdf-modal-body" ref="printableAreaRef">
          <div class="storyboard-pdf-document">
            <!-- HALAMAN COVER / HEADER DOKUMEN PRODUKSI -->
            <header class="doc-header">
              <div class="doc-brand-row">
                <div class="brand-tag">AI SHORT-DRAMA PRODUCTION SUITE · PRODUCTION BIBLE & STORYBOARD</div>
                <div class="doc-date">{{ formattedDate }}</div>
              </div>
              <h1 class="doc-drama-title">{{ dramaTitle || 'Judul Drama Tidak Diberi Nama' }}</h1>
              <div class="doc-episode-title">
                Episode {{ episodeNumber }}: {{ episodeTitle || 'Episode ' + episodeNumber }}
              </div>

              <!-- Metadata Grid untuk AI Video Reader -->
              <div class="doc-meta-grid">
                <div class="meta-item">
                  <span class="meta-label">TARGET AI ENGINE</span>
                  <span class="meta-val highlight">Google Flow / Runway / ComfyUI</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">ASPECT RATIO</span>
                  <span class="meta-val">{{ dramaAspectRatio || '16:9' }}</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">TOTAL SHOTS</span>
                  <span class="meta-val">{{ storyboards.length }} Shots</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">TOTAL RUNTIME</span>
                  <span class="meta-val">{{ totalDurationSec }} Detik (± {{ Math.ceil(totalDurationSec / 60) }} Menit)</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">VISUAL ART STYLE</span>
                  <span class="meta-val">{{ dramaStyleName || 'Cinematic Film Realism' }}</span>
                </div>
                <div class="meta-item">
                  <span class="meta-label">VIDEO MODEL CONFIG</span>
                  <span class="meta-val">{{ videoModelName || 'Universal Video Model' }}</span>
                </div>
              </div>
            </header>

            <!-- SEKSI 1: DETAILED CHARACTER SHEETS (BIBLE KARAKTER LENGKAP) -->
            <section v-if="opts.includeCharacterSheets && charactersList.length" class="doc-section sheet-section character-sheet-section">
              <div class="section-header-banner">
                <div class="section-num">01</div>
                <div>
                  <h2 class="section-title">DETAILED CHARACTER SHEETS (PROFIL & REFERENSI VISUAL KARAKTER)</h2>
                  <p class="section-hint">
                    Panduan AI Generator (Google Flow): Gunakan data karakter ini untuk menjaga konsistensi wajah (face consistency), busana (wardrobe), dan ciri fisik di seluruh adegan.
                  </p>
                </div>
              </div>

              <div class="character-sheets-container">
                <article
                  v-for="(c, idx) in charactersList"
                  :key="c.id || idx"
                  class="character-card-sheet"
                >
                  <!-- Baris Header Karakter -->
                  <div class="char-sheet-head">
                    <div class="char-id-block">
                      <span class="char-tag-prefix">@</span>
                      <strong class="char-name">{{ c.name }}</strong>
                    </div>
                    <div class="char-badges">
                      <span class="pill-badge role-badge">{{ c.role || 'Karakter Utama' }}</span>
                      <span v-if="c.gender" class="pill-badge gender-badge">{{ c.gender }}</span>
                      <span v-if="c.voiceAudioName || c.voice_audio_name" class="pill-badge voice-badge">
                        🎙️ {{ c.voiceAudioName || c.voice_audio_name }}
                      </span>
                    </div>
                  </div>

                  <!-- Konten Body Kartu Karakter -->
                  <div class="char-sheet-body">
                    <!-- Kolom Gambar Potret Referensi (Jika Ada) -->
                    <div class="char-portrait-col">
                      <div class="portrait-box">
                        <img
                          v-if="c.image_url || c.imageUrl"
                          :src="formatAssetImgSrc(c)"
                          :alt="c.name"
                          class="portrait-img"
                        />
                        <div v-else class="portrait-placeholder">
                          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                          <span>Tanpa Foto Profil</span>
                        </div>
                      </div>
                      <div class="portrait-caption font-mono">ID: @{{ c.name }}</div>
                    </div>

                    <!-- Kolom Detail Atribut & Spesifikasi Fisik -->
                    <div class="char-details-col">
                      <div class="detail-row">
                        <span class="detail-label">Ciri Fisik & Wajah:</span>
                        <div class="detail-content text-appearance">
                          {{ c.appearance || '—' }}
                        </div>
                      </div>

                      <div class="detail-row">
                        <span class="detail-label">Busana & Styling:</span>
                        <div class="detail-content text-styling">
                          {{ c.styling || '—' }}
                        </div>
                      </div>

                      <div v-if="c.personality || c.description" class="detail-row">
                        <span class="detail-label">Kepribadian / Bio:</span>
                        <div class="detail-content text-bio">
                          {{ c.personality || c.description }}
                        </div>
                      </div>

                      <!-- AI Consistency Prompt / Turnaround Prompt -->
                      <div v-if="c.finalPrompt || c.final_prompt" class="detail-row prompt-row">
                        <span class="detail-label">AI Prompt Acuan (Turnaround Prompt):</span>
                        <div class="detail-content code-content font-mono">
                          {{ c.finalPrompt || c.final_prompt }}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 2: DETAILED SCENE & ENVIRONMENT SHEETS (LEMBAR DESAIN LOKASI & LATAR) -->
            <section v-if="opts.includeSceneSheets && scenesList.length" class="doc-section sheet-section scene-sheet-section">
              <div class="section-header-banner">
                <div class="section-num">02</div>
                <div>
                  <h2 class="section-title">SCENE & ENVIRONMENT SHEETS (LEMBAR SPESIFIKASI LOKASI & LATAR)</h2>
                  <p class="section-hint">
                    Panduan AI Generator: Menjelaskan arsitektur ruang, pencahayaan alami/buatan, dan atmosfer lingkungan untuk menjaga kontinuitas visual antar shot.
                  </p>
                </div>
              </div>

              <div class="scene-sheets-container">
                <article
                  v-for="(s, idx) in scenesList"
                  :key="s.id || idx"
                  class="scene-card-sheet"
                >
                  <div class="scene-sheet-head">
                    <div class="scene-id-block">
                      <span class="scene-tag-prefix">📍</span>
                      <strong class="scene-name">{{ s.location }}</strong>
                    </div>
                    <div class="scene-badges">
                      <span class="pill-badge time-badge">⏰ Waktu: {{ s.time || 'Pagi' }}</span>
                      <span v-if="s.lighting" class="pill-badge light-badge">💡 Lighting: {{ s.lighting }}</span>
                    </div>
                  </div>

                  <div class="scene-sheet-body">
                    <!-- Kolom Gambar Lanskap Adegan (Jika Ada) -->
                    <div class="scene-landscape-col">
                      <div class="landscape-box">
                        <img
                          v-if="s.image_url || s.imageUrl"
                          :src="formatAssetImgSrc(s)"
                          :alt="s.location"
                          class="landscape-img"
                        />
                        <div v-else class="landscape-placeholder">
                          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                          <span>Tanpa Foto Adegan</span>
                        </div>
                      </div>
                      <div class="landscape-caption font-mono">LOKASI: @{{ s.location }}</div>
                    </div>

                    <!-- Kolom Spesifikasi Lingkungan -->
                    <div class="scene-details-col">
                      <div class="detail-row">
                        <span class="detail-label">Tata Ruang & Arsitektur:</span>
                        <div class="detail-content text-env">
                          {{ s.prompt || s.description || '—' }}
                        </div>
                      </div>

                      <div v-if="s.lighting" class="detail-row">
                        <span class="detail-label">Pencahayaan & Atmosfer:</span>
                        <div class="detail-content text-light">
                          {{ s.lighting }}
                        </div>
                      </div>

                      <!-- AI Fixed Environment Prompt -->
                      <div v-if="s.finalPrompt || s.final_prompt" class="detail-row prompt-row">
                        <span class="detail-label">AI Fixed Scene Prompt:</span>
                        <div class="detail-content code-content font-mono">
                          {{ s.finalPrompt || s.final_prompt }}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 3: DETAILED PROP & KEY ITEM SHEETS (LEMBAR PROPERTI & OBJEK PENTING) -->
            <section v-if="opts.includePropSheets && propsList.length" class="doc-section sheet-section prop-sheet-section">
              <div class="section-header-banner">
                <div class="section-num">03</div>
                <div>
                  <h2 class="section-title">PROP & KEY ITEM SHEETS (LEMBAR BARANG & OBJEK UTAMA)</h2>
                  <p class="section-hint">
                    Panduan AI Generator: Objek interaksi utama karakter yang memerlukan konsistensi bentuk, tekstur, dan fungsi di dalam adegan.
                  </p>
                </div>
              </div>

              <div class="prop-sheets-container">
                <article
                  v-for="(p, idx) in propsList"
                  :key="p.id || idx"
                  class="prop-card-sheet"
                >
                  <div class="prop-sheet-head">
                    <div class="prop-id-block">
                      <span class="prop-tag-prefix">📦</span>
                      <strong class="prop-name">{{ p.name }}</strong>
                    </div>
                    <div class="prop-badges">
                      <span class="pill-badge type-badge">{{ p.type || 'Properti / Objek' }}</span>
                    </div>
                  </div>

                  <div class="prop-sheet-body">
                    <!-- Kolom Gambar Item (Jika Ada) -->
                    <div class="prop-thumb-col">
                      <div class="prop-thumb-box">
                        <img
                          v-if="p.image_url || p.imageUrl"
                          :src="formatAssetImgSrc(p)"
                          :alt="p.name"
                          class="prop-thumb-img"
                        />
                        <div v-else class="prop-placeholder">
                          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                          <span>Tanpa Foto Prop</span>
                        </div>
                      </div>
                      <div class="prop-caption font-mono">ITEM: @{{ p.name }}</div>
                    </div>

                    <!-- Kolom Detail Objek -->
                    <div class="prop-details-col">
                      <div class="detail-row">
                        <span class="detail-label">Fungsi & Deskripsi Visual:</span>
                        <div class="detail-content text-prop-desc">
                          {{ p.description || p.prompt || '—' }}
                        </div>
                      </div>

                      <div v-if="p.finalPrompt || p.final_prompt" class="detail-row prompt-row">
                        <span class="detail-label">AI Prop Generation Prompt:</span>
                        <div class="detail-content code-content font-mono">
                          {{ p.finalPrompt || p.final_prompt }}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- SEKSI 4: SHOT-BY-SHOT STORYBOARD SHEET -->
            <section v-if="opts.includeStoryboards && storyboards.length" class="doc-section sheet-section storyboard-shots-section">
              <div class="section-header-banner">
                <div class="section-num">04</div>
                <div>
                  <h2 class="section-title">STORYBOARD SHOT-BY-SHOT BREAKDOWN (LEMBAR KERJA SHOT LENGKAP)</h2>
                  <p class="section-hint">
                    Instruksi AI Pembuat Video (Google Flow): Setiap shot merupakan unit generasi video mandiri 3-5 detik. Sinkronkan camera framing, angle, dan camera movement dengan prompt video di bawah.
                  </p>
                </div>
              </div>

              <div class="shots-list">
                <article
                  v-for="(sb, idx) in storyboards"
                  :key="sb.id || idx"
                  class="shot-card"
                >
                  <!-- Baris Header Shot -->
                  <div class="shot-card-header">
                    <div class="shot-num-box">
                      <span class="shot-lbl">SHOT</span>
                      <span class="shot-num">#{{ String(sb.storyboardNumber || sb.shot_number || (idx + 1)).padStart(2, '0') }}</span>
                    </div>

                    <div class="shot-header-main">
                      <div class="shot-title-row">
                        <h3 class="shot-title">{{ sb.title || `Shot ${idx + 1}` }}</h3>
                        <span class="shot-dur-badge">{{ sb.duration || 4 }}s</span>
                      </div>
                      <div class="shot-tags-row">
                        <span class="pill-tag type">{{ sb.shotType || sb.shot_type || 'Medium Shot' }}</span>
                        <span class="pill-tag angle">{{ sb.angle || 'Eye-level' }}</span>
                        <span class="pill-tag movement">{{ sb.movement || 'Slow zoom in' }}</span>
                        <span v-if="sb.location" class="pill-tag loc">📍 {{ sb.location }} · {{ sb.time || 'Pagi' }}</span>
                        <span v-if="getBoundCharNames(sb).length" class="pill-tag chars">
                          👤 {{ getBoundCharNames(sb).join(', ') }}
                        </span>
                      </div>
                    </div>
                  </div>

                  <!-- Konten Shot: Aksi, Suasana, Dialog -->
                  <div class="shot-card-body">
                    <!-- Aksi & Deskripsi Visual -->
                    <div class="shot-row">
                      <div class="row-label">Visual & Aksi:</div>
                      <div class="row-content text-desc">
                        {{ sb.description || 'Tidak ada deskripsi visual.' }}
                      </div>
                    </div>

                    <!-- Suasana & Lighting -->
                    <div v-if="sb.atmosphere" class="shot-row">
                      <div class="row-label">Suasana & Lighting:</div>
                      <div class="row-content text-atmosphere">
                        {{ sb.atmosphere }}
                      </div>
                    </div>

                    <!-- Dialog / Narasi -->
                    <div v-if="opts.includeDialogue && (sb.dialogue || sb.result)" class="shot-row">
                      <div class="row-label">Dialog / Audio:</div>
                      <div class="row-content text-dialogue">
                        {{ sb.dialogue || sb.result }}
                      </div>
                    </div>

                    <!-- Prompt Video AI (Google Flow / Runway Format) -->
                    <div v-if="opts.includeVideoPrompts" class="shot-prompt-box video-prompt-box">
                      <div class="prompt-box-header">
                        <div class="pbox-title">
                          <Sparkles :size="13" />
                          <span>PROMPT VIDEO AI (GOOGLE FLOW / RUNWAY FORMAT)</span>
                        </div>
                        <span class="pbox-badge">Duration: {{ sb.duration || 4 }}s</span>
                      </div>
                      <div class="prompt-box-content font-mono">
                        {{ sb.videoPrompt || sb.video_prompt || generateFallbackVideoPrompt(sb) }}
                      </div>
                    </div>

                    <!-- Prompt Gambar Keyframe Awalan -->
                    <div v-if="opts.includeImagePrompts && (sb.imagePrompt || sb.image_prompt)" class="shot-prompt-box image-prompt-box">
                      <div class="prompt-box-header">
                        <div class="pbox-title">
                          <FileText :size="13" />
                          <span>KEYFRAME INITIAL IMAGE PROMPT (IMAGE-TO-VIDEO START)</span>
                        </div>
                        <span class="pbox-badge">Midjourney / FLUX / SDXL</span>
                      </div>
                      <div class="prompt-box-content font-mono">
                        {{ sb.imagePrompt || sb.image_prompt }}
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- FOOTER DOKUMEN CETAK -->
            <footer class="doc-footer">
              <div class="footer-divider"></div>
              <div class="footer-content">
                <div>Dihasilkan secara otomatis oleh <strong>Huobao AI Shorts Studio</strong> untuk integrasi pipeline video generatif.</div>
                <div class="footer-page-tag font-mono">END OF PRODUCTION SPECIFICATION SHEET</div>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { Printer, Download, Copy, Check, X, FileText, Sparkles } from 'lucide-vue-next'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  dramaTitle: { type: String, default: '' },
  episodeNumber: { type: [Number, String], default: 1 },
  episodeTitle: { type: String, default: '' },
  dramaAspectRatio: { type: String, default: '16:9' },
  dramaStyleName: { type: String, default: '' },
  videoModelName: { type: String, default: '' },
  storyboards: { type: Array, default: () => [] },
  charactersList: { type: Array, default: () => [] },
  scenesList: { type: Array, default: () => [] },
  propsList: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const printableAreaRef = ref(null)
const copiedMarkdown = ref(false)

const opts = reactive({
  includeCharacterSheets: true,
  includeSceneSheets: true,
  includePropSheets: true,
  includeStoryboards: true,
  includeVideoPrompts: true,
  includeImagePrompts: true,
  includeDialogue: true,
})

const totalDurationSec = computed(() => {
  return props.storyboards.reduce((acc, sb) => acc + (Number(sb.duration) || 4), 0)
})

const formattedDate = computed(() => {
  const d = new Date()
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
})

function formatAssetImgSrc(item) {
  const raw = item?.image_url || item?.imageUrl || ''
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return raw
  return `/${raw}`
}

function getBoundCharNames(sb) {
  if (Array.isArray(sb.characters) && sb.characters.length) {
    return sb.characters.map(c => typeof c === 'string' ? c : (c.name || ''))
  }
  return []
}

function generateFallbackVideoPrompt(sb) {
  const shotType = sb.shotType || sb.shot_type || 'Cinematic shot'
  const angle = sb.angle || 'Eye-level'
  const move = sb.movement || 'Slow zoom in'
  const desc = sb.description || ''
  return `${shotType}, ${angle}, ${move}. ${desc}. 4k ultra-realistic cinematic lighting.`
}

const PRINT_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #ffffff !important; color: #111827 !important; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 12.5px; line-height: 1.5; height: auto !important; min-height: 100% !important; overflow: visible !important; }
  .storyboard-pdf-document { max-width: 920px; margin: 0 auto; padding: 10px; }
  .doc-header { border-bottom: 2px solid #111827; padding-bottom: 14px; margin-bottom: 22px; }
  .doc-brand-row { display: flex; justify-content: space-between; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #6b7280; margin-bottom: 6px; font-weight: 700; }
  .doc-drama-title { font-size: 24px; font-weight: 800; color: #000; margin-bottom: 4px; line-height: 1.2; }
  .doc-episode-title { font-size: 15px; font-weight: 600; color: #374151; margin-bottom: 14px; }
  .doc-meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #f9fafb; padding: 10px; border-radius: 6px; border: 1px solid #e5e7eb; }
  .meta-item { display: flex; flex-direction: column; font-size: 11px; }
  .meta-label { font-weight: 800; color: #6b7280; font-size: 9px; letter-spacing: 0.04em; }
  .meta-val { font-weight: 600; color: #111; margin-top: 2px; }
  .meta-val.highlight { color: #2563eb; font-weight: 700; }
  .sheet-section { margin-bottom: 26px; }
  .section-header-banner { display: flex; align-items: center; gap: 10px; margin: 24px 0 14px 0; border-bottom: 2px solid #2563eb; padding-bottom: 8px; }
  .section-num { font-size: 20px; font-weight: 900; color: #2563eb; background: #eff6ff; padding: 2px 9px; border-radius: 4px; }
  .section-title { font-size: 14px; font-weight: 800; color: #111827; }
  .section-hint { font-size: 10.5px; color: #4b5563; margin-top: 2px; }
  .character-card-sheet, .scene-card-sheet, .prop-card-sheet, .shot-card {
    border: 1px solid #d1d5db; border-radius: 6px; padding: 12px 14px; margin-bottom: 14px; background: #ffffff;
    page-break-inside: avoid !important; break-inside: avoid !important;
  }
  .char-sheet-head, .scene-sheet-head, .prop-sheet-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e7eb; padding-bottom: 7px; margin-bottom: 10px; }
  .char-name, .scene-name, .prop-name { font-size: 15px; font-weight: 800; color: #111; }
  .char-tag-prefix, .scene-tag-prefix, .prop-tag-prefix { color: #2563eb; font-weight: 800; margin-right: 2px; }
  .pill-badge { font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: #f3f4f6; color: #374151; border: 1px solid #e5e7eb; margin-left: 5px; }
  .pill-badge.role-badge { background: #dbeafe; color: #1d4ed8; border-color: #bfdbfe; }
  .pill-badge.time-badge { background: #fef3c7; color: #92400e; border-color: #fde68a; }
  .char-sheet-body, .scene-sheet-body, .prop-sheet-body { display: flex; gap: 14px; }
  .portrait-box, .landscape-box, .prop-thumb-box { width: 110px; height: 130px; border: 1px solid #e5e7eb; border-radius: 4px; overflow: hidden; background: #f9fafb; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .landscape-box { width: 150px; height: 100px; }
  .prop-thumb-box { width: 90px; height: 90px; }
  .portrait-img, .landscape-img, .prop-thumb-img { width: 100%; height: 100%; object-fit: cover; }
  .portrait-placeholder, .landscape-placeholder, .prop-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; color: #9ca3af; font-size: 9px; text-align: center; }
  .portrait-caption, .landscape-caption, .prop-caption { font-size: 8.5px; color: #6b7280; text-align: center; margin-top: 3px; font-weight: 600; }
  .char-details-col, .scene-details-col, .prop-details-col { flex: 1; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .detail-row { display: flex; flex-direction: column; gap: 2px; }
  .detail-label { font-size: 9.5px; font-weight: 700; color: #4b5563; text-transform: uppercase; letter-spacing: 0.03em; }
  .detail-content { font-size: 12px; color: #1f2937; line-height: 1.4; word-break: break-word; }
  .code-content { background: #f8f9fa; border: 1px solid #e5e7eb; border-radius: 4px; padding: 6px 8px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 10px; word-break: break-word; color: #0f172a; line-height: 1.35; }
  .shot-card-header { display: flex; gap: 10px; border-bottom: 1px solid #e5e7eb; padding-bottom: 7px; margin-bottom: 8px; }
  .shot-num-box { background: #111827; color: #fff; padding: 3px 8px; border-radius: 4px; text-align: center; min-width: 52px; }
  .shot-num { font-size: 15px; font-weight: 800; display: block; }
  .shot-lbl { font-size: 8px; opacity: 0.8; letter-spacing: 0.05em; display: block; }
  .shot-header-main { flex: 1; }
  .shot-title-row { display: flex; justify-content: space-between; align-items: center; }
  .shot-title { font-size: 13.5px; font-weight: 800; color: #111; }
  .shot-dur-badge { background: #eff6ff; color: #1d4ed8; font-weight: 700; padding: 1px 7px; border-radius: 4px; font-size: 10.5px; }
  .shot-tags-row { display: flex; gap: 5px; margin-top: 3px; flex-wrap: wrap; }
  .pill-tag { font-size: 9.5px; padding: 1px 5px; border-radius: 3px; background: #f3f4f6; color: #374151; font-weight: 500; }
  .pill-tag.type { background: #e0e7ff; color: #3730a3; font-weight: 700; }
  .pill-tag.angle { background: #fef3c7; color: #92400e; }
  .pill-tag.movement { background: #ecfdf5; color: #065f46; }
  .shot-card-body { display: flex; flex-direction: column; gap: 6px; }
  .shot-row { display: flex; flex-direction: column; gap: 1px; }
  .row-label { font-size: 9.5px; font-weight: 700; color: #4b5563; text-transform: uppercase; }
  .row-content { font-size: 12px; color: #1f2937; line-height: 1.4; }
  .shot-prompt-box { margin-top: 6px; border-radius: 4px; padding: 6px 8px; border: 1px solid #e5e7eb; background: #f9fafb; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 10px; word-break: break-word; }
  .video-prompt-box { border-left: 3px solid #2563eb; }
  .image-prompt-box { border-left: 3px solid #059669; }
  .prompt-box-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; }
  .pbox-title { font-weight: 800; font-size: 9px; color: #374151; display: flex; align-items: center; gap: 4px; }
  .pbox-badge { font-size: 8.5px; color: #6b7280; font-weight: 600; }
  .prompt-box-content { font-size: 10px; color: #0f172a; line-height: 1.35; }
  .doc-footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #e5e7eb; font-size: 9.5px; color: #6b7280; display: flex; justify-content: space-between; }
  @page { size: A4 portrait; margin: 10mm; }
`

function triggerPrint() {
  if (!printableAreaRef.value) return
  const contentHtml = printableAreaRef.value.innerHTML
  const title = `Storyboard_Bible_${props.dramaTitle || 'Drama'}_Ep${props.episodeNumber}`

  try {
    let iframe = document.getElementById('storyboard-pdf-print-iframe')
    if (iframe) {
      iframe.remove()
    }
    iframe = document.createElement('iframe')
    iframe.id = 'storyboard-pdf-print-iframe'
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = 'none'
    iframe.style.visibility = 'hidden'
    document.body.appendChild(iframe)

    const doc = iframe.contentWindow.document
    doc.open()
    doc.write(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>${PRINT_CSS}</style>
</head>
<body>
  <div class="storyboard-pdf-document">
    ${contentHtml}
  </div>
</body>
</html>`)
    doc.close()

    iframe.contentWindow.focus()
    setTimeout(() => {
      iframe.contentWindow.print()
    }, 350)
  } catch (e) {
    // Fallback jika iframe dihalangi kebijakan browser
    window.print()
  }
}

function buildAiMarkdownText() {
  const lines = []
  lines.push(`# AI SHORT-DRAMA PRODUCTION SPECIFICATION BIBLE`)
  lines.push(`- **Drama Title**: ${props.dramaTitle}`)
  lines.push(`- **Episode**: Episode ${props.episodeNumber} - ${props.episodeTitle || ''}`)
  lines.push(`- **Target Engine**: Google Flow / Runway / ComfyUI`)
  lines.push(`- **Aspect Ratio**: ${props.dramaAspectRatio}`)
  lines.push(`- **Visual Style**: ${props.dramaStyleName || 'Cinematic Film Realism'}`)
  lines.push(`- **Total Storyboard Shots**: ${props.storyboards.length}`)
  lines.push(`- **Total Runtime**: ${totalDurationSec.value} seconds\n`)

  if (opts.includeCharacterSheets && props.charactersList.length) {
    lines.push(`## 01. DETAILED CHARACTER SHEETS (FACE & WARDROBE CONSISTENCY)\n`)
    props.charactersList.forEach(c => {
      lines.push(`### Character: @${c.name}`)
      lines.push(`- **Role**: ${c.role || 'Main Character'}`)
      if (c.appearance) lines.push(`- **Physical Appearance**: ${c.appearance}`)
      if (c.styling) lines.push(`- **Costume & Wardrobe**: ${c.styling}`)
      if (c.personality || c.description) lines.push(`- **Personality & Bio**: ${c.personality || c.description}`)
      if (c.finalPrompt || c.final_prompt) {
        lines.push(`- **Visual Consistency Turnaround Prompt**:\n\`\`\`text\n${c.finalPrompt || c.final_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includeSceneSheets && props.scenesList.length) {
    lines.push(`## 02. SCENE & ENVIRONMENT SPECIFICATION SHEETS\n`)
    props.scenesList.forEach(s => {
      lines.push(`### Scene: @${s.location}`)
      lines.push(`- **Time of Day**: ${s.time || 'Day'}`)
      if (s.prompt || s.description) lines.push(`- **Space & Architecture**: ${s.prompt || s.description}`)
      if (s.lighting) lines.push(`- **Lighting & Atmosphere**: ${s.lighting}`)
      if (s.finalPrompt || s.final_prompt) {
        lines.push(`- **Fixed Scene Environment Prompt**:\n\`\`\`text\n${s.finalPrompt || s.final_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includePropSheets && props.propsList.length) {
    lines.push(`## 03. PROP & KEY ITEM SHEETS\n`)
    props.propsList.forEach(p => {
      lines.push(`### Prop: @${p.name}`)
      lines.push(`- **Category / Type**: ${p.type || 'Object'}`)
      if (p.description || p.prompt) lines.push(`- **Description**: ${p.description || p.prompt}`)
      if (p.finalPrompt || p.final_prompt) {
        lines.push(`- **AI Prop Prompt**:\n\`\`\`text\n${p.finalPrompt || p.final_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  if (opts.includeStoryboards && props.storyboards.length) {
    lines.push(`## 04. STORYBOARD SHOT-BY-SHOT BREAKDOWN\n`)
    props.storyboards.forEach((sb, idx) => {
      const num = sb.storyboardNumber || sb.shot_number || (idx + 1)
      const boundChars = getBoundCharNames(sb)
      lines.push(`### Shot #${num}: ${sb.title || 'Shot ' + num} [${sb.duration || 4}s]`)
      lines.push(`- **Framing / Angle / Movement**: ${sb.shotType || sb.shot_type || 'Medium Shot'} | ${sb.angle || 'Eye-level'} | ${sb.movement || 'Slow zoom in'}`)
      if (sb.location) lines.push(`- **Location**: @${sb.location} (${sb.time || 'Day'})`)
      if (boundChars.length) lines.push(`- **Characters Present**: ${boundChars.map(n => '@' + n).join(', ')}`)
      lines.push(`- **Visual Action**: ${sb.description || ''}`)
      if (sb.atmosphere) lines.push(`- **Atmosphere & Lighting**: ${sb.atmosphere}`)
      if (opts.includeDialogue && (sb.dialogue || sb.result)) lines.push(`- **Dialogue / Audio**: ${sb.dialogue || sb.result}`)

      if (opts.includeVideoPrompts) {
        const vPrompt = sb.videoPrompt || sb.video_prompt || generateFallbackVideoPrompt(sb)
        lines.push(`- **Google Flow Video Prompt**:\n\`\`\`text\n${vPrompt}\n\`\`\``)
      }
      if (opts.includeImagePrompts && (sb.imagePrompt || sb.image_prompt)) {
        lines.push(`- **Keyframe Image Prompt**:\n\`\`\`text\n${sb.imagePrompt || sb.image_prompt}\n\`\`\``)
      }
      lines.push('')
    })
  }

  return lines.join('\n')
}

async function copyAiMarkdown() {
  try {
    const text = buildAiMarkdownText()
    await navigator.clipboard.writeText(text)
    copiedMarkdown.value = true
    toast.success('Spesifikasi Produksi & Storyboard AI disalin ke clipboard!')
    setTimeout(() => { copiedMarkdown.value = false }, 3000)
  } catch (err) {
    toast.error('Gagal menyalin teks ke clipboard: ' + (err?.message || err))
  }
}

function downloadStandaloneHtml() {
  if (!printableAreaRef.value) return
  const contentHtml = printableAreaRef.value.innerHTML
  const title = `Storyboard_Bible_${props.dramaTitle || 'Drama'}_Ep${props.episodeNumber}`

  const fullHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    ${PRINT_CSS}
  </style>
</head>
<body>
  <div class="storyboard-pdf-document">
    ${contentHtml}
  </div>
</body>
</html>`

  const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${title}.html`
  a.click()
  URL.revokeObjectURL(url)
  toast.success('File HTML Cetak berhasil diunduh!')
}
</script>

<style scoped>
.pdf-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.pdf-dialog {
  background: var(--bg-surface, #1e1e24);
  color: var(--text-base, #e5e7eb);
  width: 100%;
  max-width: 1120px;
  height: 92vh;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.pdf-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(0, 0, 0, 0.2);
}

.header-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pdf-icon-badge {
  width: 36px;
  height: 36px;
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
  color: #fff;
  margin: 0;
}

.modal-subtitle {
  font-size: 11px;
  color: #9ca3af;
  margin: 2px 0 0 0;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pdf-options-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 20px;
  background: rgba(255, 255, 255, 0.03);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  flex-wrap: wrap;
  gap: 8px;
}

.options-group {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.options-label {
  font-weight: 600;
  color: #9ca3af;
  font-size: 11px;
}

.opt-checkbox {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: #d1d5db;
  font-size: 11px;
  user-select: none;
}

.opt-checkbox.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.shots-meta-summary {
  font-size: 11px;
  color: #9ca3af;
}

.pdf-modal-body {
  flex: 1;
  overflow-y: auto;
  background: #2a2a32;
  padding: 24px;
  display: flex;
  justify-content: center;
}

/* KERTAS PUTIH DOKUMEN CETAK (A4 PREVIEW) */
.storyboard-pdf-document {
  background: #ffffff;
  color: #111827;
  width: 100%;
  max-width: 900px;
  min-height: 100%;
  padding: 36px 40px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.5;
}

/* HEADER DOKUMEN */
.doc-header {
  border-bottom: 2px solid #111827;
  padding-bottom: 16px;
  margin-bottom: 24px;
}

.doc-brand-row {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  letter-spacing: 0.08em;
  font-weight: 700;
  color: #6b7280;
  margin-bottom: 8px;
}

.doc-drama-title {
  font-size: 26px;
  font-weight: 800;
  color: #111827;
  line-height: 1.2;
  margin: 0 0 4px 0;
}

.doc-episode-title {
  font-size: 16px;
  font-weight: 600;
  color: #374151;
  margin-bottom: 16px;
}

.doc-meta-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 12px;
}

.meta-item {
  display: flex;
  flex-direction: column;
}

.meta-label {
  font-size: 9px;
  font-weight: 800;
  color: #6b7280;
  letter-spacing: 0.05em;
}

.meta-val {
  font-size: 12px;
  font-weight: 600;
  color: #111827;
  margin-top: 2px;
}

.meta-val.highlight {
  color: #2563eb;
  font-weight: 700;
}

/* SECTIONS */
.sheet-section {
  margin-bottom: 28px;
}

.section-header-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 2px solid #2563eb;
  padding-bottom: 8px;
  margin-bottom: 16px;
}

.section-num {
  font-size: 20px;
  font-weight: 900;
  color: #2563eb;
  background: #eff6ff;
  padding: 2px 10px;
  border-radius: 4px;
}

.section-title {
  font-size: 14px;
  font-weight: 800;
  color: #111827;
  margin: 0;
  letter-spacing: 0.02em;
}

.section-hint {
  font-size: 11px;
  color: #4b5563;
  margin: 2px 0 0 0;
}

/* CARDS */
.character-card-sheet,
.scene-card-sheet,
.prop-card-sheet,
.shot-card {
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 14px;
  margin-bottom: 16px;
  background: #ffffff;
  page-break-inside: avoid;
}

.char-sheet-head,
.scene-sheet-head,
.prop-sheet-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #e5e7eb;
  padding-bottom: 8px;
  margin-bottom: 12px;
}

.char-name,
.scene-name,
.prop-name {
  font-size: 15px;
  font-weight: 800;
  color: #111827;
}

.char-tag-prefix,
.scene-tag-prefix,
.prop-tag-prefix {
  color: #2563eb;
  font-weight: 800;
  margin-right: 2px;
}

.char-badges,
.scene-badges,
.prop-badges {
  display: flex;
  gap: 6px;
}

.pill-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #374151;
  border: 1px solid #e5e7eb;
}

.pill-badge.role-badge {
  background: #dbeafe;
  color: #1d4ed8;
  border-color: #bfdbfe;
}

.pill-badge.time-badge {
  background: #fef3c7;
  color: #92400e;
  border-color: #fde68a;
}

.char-sheet-body,
.scene-sheet-body,
.prop-sheet-body {
  display: flex;
  gap: 16px;
}

.portrait-box,
.landscape-box,
.prop-thumb-box {
  width: 120px;
  height: 140px;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  overflow: hidden;
  background: #f9fafb;
  display: flex;
  align-items: center;
  justify-content: center;
}

.landscape-box {
  width: 160px;
  height: 110px;
}

.prop-thumb-box {
  width: 100px;
  height: 100px;
}

.portrait-img,
.landscape-img,
.prop-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.portrait-placeholder,
.landscape-placeholder,
.prop-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: #9ca3af;
  font-size: 10px;
  text-align: center;
  padding: 8px;
}

.portrait-caption,
.landscape-caption,
.prop-caption {
  font-size: 9px;
  color: #6b7280;
  text-align: center;
  margin-top: 4px;
  font-weight: 600;
}

.char-details-col,
.scene-details-col,
.prop-details-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detail-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.detail-label {
  font-size: 10px;
  font-weight: 700;
  color: #4b5563;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.detail-content {
  font-size: 12.5px;
  color: #1f2937;
  line-height: 1.45;
}

.code-content {
  background: #f8f9fa;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 6px 8px;
  font-size: 10.5px;
  line-height: 1.4;
  word-break: break-word;
  color: #0f172a;
}

/* SHOT CARDS */
.shot-card-header {
  display: flex;
  gap: 12px;
  border-bottom: 1px solid #e5e7eb;
  padding-bottom: 8px;
  margin-bottom: 10px;
}

.shot-num-box {
  background: #111827;
  color: #fff;
  padding: 4px 10px;
  border-radius: 4px;
  text-align: center;
  min-width: 56px;
}

.shot-lbl {
  font-size: 8px;
  opacity: 0.8;
  letter-spacing: 0.05em;
  display: block;
}

.shot-num {
  font-size: 16px;
  font-weight: 800;
  display: block;
}

.shot-header-main {
  flex: 1;
}

.shot-title-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.shot-title {
  font-size: 14px;
  font-weight: 800;
  color: #111827;
  margin: 0;
}

.shot-dur-badge {
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
}

.shot-tags-row {
  display: flex;
  gap: 6px;
  margin-top: 4px;
  flex-wrap: wrap;
}

.pill-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #374151;
  font-weight: 500;
}

.pill-tag.type {
  background: #e0e7ff;
  color: #3730a3;
  font-weight: 700;
}

.pill-tag.angle {
  background: #fef3c7;
  color: #92400e;
}

.pill-tag.movement {
  background: #ecfdf5;
  color: #065f46;
}

.shot-card-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.shot-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.row-label {
  font-size: 10px;
  font-weight: 700;
  color: #4b5563;
  text-transform: uppercase;
}

.row-content {
  font-size: 12.5px;
  color: #1f2937;
  line-height: 1.45;
}

.shot-prompt-box {
  border-radius: 4px;
  padding: 8px 10px;
  border: 1px solid #e5e7eb;
  background: #f9fafb;
}

.video-prompt-box {
  border-left: 3px solid #2563eb;
}

.image-prompt-box {
  border-left: 3px solid #059669;
}

.prompt-box-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.pbox-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 9.5px;
  font-weight: 800;
  color: #374151;
  letter-spacing: 0.03em;
}

.pbox-badge {
  font-size: 9px;
  color: #6b7280;
  font-weight: 600;
}

.prompt-box-content {
  font-size: 10.5px;
  color: #0f172a;
  line-height: 1.4;
  word-break: break-word;
}

/* FOOTER */
.doc-footer {
  margin-top: 32px;
  padding-top: 12px;
  border-top: 1px solid #e5e7eb;
  font-size: 10px;
  color: #6b7280;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

/* MEDIA PRINT RULE */
@media print {
  /* Sembunyikan elemen antarmuka web */
  body * {
    visibility: hidden;
  }

  .pdf-modal-overlay,
  .pdf-dialog,
  .pdf-modal-body,
  .storyboard-pdf-document,
  .storyboard-pdf-document * {
    visibility: visible;
  }

  .no-print {
    display: none !important;
  }

  .pdf-modal-overlay {
    position: static !important;
    background: transparent !important;
    padding: 0 !important;
    margin: 0 !important;
  }

  .pdf-dialog {
    width: 100% !important;
    max-width: none !important;
    height: auto !important;
    background: #ffffff !important;
    border: none !important;
    box-shadow: none !important;
  }

  .pdf-modal-body {
    padding: 0 !important;
    background: #ffffff !important;
    overflow: visible !important;
  }

  .storyboard-pdf-document {
    box-shadow: none !important;
    padding: 0 !important;
    max-width: none !important;
  }

  @page {
    size: A4 portrait;
    margin: 12mm 10mm 12mm 10mm;
  }

  .character-card-sheet,
  .scene-card-sheet,
  .prop-card-sheet,
  .shot-card {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    border: 1px solid #bbb !important;
  }
}
</style>
