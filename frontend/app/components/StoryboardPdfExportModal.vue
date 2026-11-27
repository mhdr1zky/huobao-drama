<template>
  <Teleport to="body">
    <div v-if="open" class="overlay pdf-modal-overlay" @click.self="emit('close')">
      <div class="dialog pdf-dialog" role="dialog" aria-modal="true" aria-label="Ekspor Storyboard ke PDF untuk AI Video">
        <!-- Header Modal (Tidak Tercetak) -->
        <div class="pdf-modal-header no-print">
          <div class="header-info">
            <div class="pdf-icon-badge">
              <Printer :size="20" />
            </div>
            <div>
              <h2 class="modal-title">Ekspor Storyboard PDF (Google Flow & AI Video Ready)</h2>
              <p class="modal-subtitle">
                Dokumen terstruktur berstandar industri dengan parameter kamera lengkap, referensi aset (@Karakter/@Adegan), prompt video, dan keyframe.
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
              Cetak / Simpan PDF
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
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeAssets" />
              <span>Roster Karakter & Adegan</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeVideoPrompts" />
              <span>Prompt Video AI (Google Flow)</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeImagePrompts" />
              <span>Prompt Gambar Keyframe</span>
            </label>
            <label class="opt-checkbox">
              <input type="checkbox" v-model="opts.includeDialogue" />
              <span>Dialog & Narasi</span>
            </label>
          </div>
          <div class="shots-meta-summary">
            <strong>{{ storyboards.length }} Shot</strong> · Total Durasi: <strong>{{ totalDurationSec }} detik</strong>
          </div>
        </div>

        <!-- Area Pratinjau Dokumen PDF (Area ini yang dicetak ke PDF) -->
        <div class="pdf-modal-body" ref="printableAreaRef">
          <div class="storyboard-pdf-document">
            <!-- HALAMAN COVER / HEADER DOKUMEN PRODUKSI -->
            <header class="doc-header">
              <div class="doc-brand-row">
                <div class="brand-tag">AI SHORT-DRAMA PRODUCTION SUITE · STORYBOARD SHEET</div>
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

            <!-- SECTION 1: ENTITY ROSTER (KARAKTER & ADEGAN REFERENSI) -->
            <section v-if="opts.includeAssets && (charactersList.length || scenesList.length)" class="doc-section asset-roster-section">
              <h2 class="section-title">
                <span class="section-idx">01</span>
                INDEX ASET REFERENSI (ENTITY & ASSET ROSTER)
              </h2>
              <p class="section-hint">
                AI Pembuat Video (Google Flow): Gunakan entitas berikut untuk konsistensi karakter (Face/Costume consistency) dan pencahayaan latar.
              </p>

              <!-- Daftar Karakter -->
              <div v-if="charactersList.length" class="roster-block">
                <h3 class="roster-subheading">Karakter Resmi (@Characters):</h3>
                <div class="roster-table">
                  <div class="roster-tr roster-th">
                    <span class="th-name">Identitas / Tag</span>
                    <span class="th-role">Peran</span>
                    <span class="th-desc">Ciri Fisik & Tampilan Wajah</span>
                    <span class="th-style">Kostum / Styling</span>
                  </div>
                  <div v-for="c in charactersList" :key="c.id" class="roster-tr">
                    <span class="td-name font-mono">@{{ c.name }}</span>
                    <span class="td-role">{{ c.role || 'Karakter' }}</span>
                    <span class="td-desc">{{ c.appearance || '—' }}</span>
                    <span class="td-style">{{ c.styling || '—' }}</span>
                  </div>
                </div>
              </div>

              <!-- Daftar Adegan / Lokasi -->
              <div v-if="scenesList.length" class="roster-block" style="margin-top: 14px;">
                <h3 class="roster-subheading">Adegan & Lokasi Resmi (@Scenes):</h3>
                <div class="roster-table">
                  <div class="roster-tr roster-th">
                    <span class="th-name">Lokasi / Tag</span>
                    <span class="th-role">Waktu</span>
                    <span class="th-desc">Deskripsi Ruang & Lingkungan</span>
                    <span class="th-style">Tata Cahaya & Lighting</span>
                  </div>
                  <div v-for="s in scenesList" :key="s.id" class="roster-tr">
                    <span class="td-name font-mono">@{{ s.location }}</span>
                    <span class="td-role">{{ s.time || 'Siang' }}</span>
                    <span class="td-desc">{{ s.prompt || s.description || '—' }}</span>
                    <span class="td-style">{{ s.lighting || '—' }}</span>
                  </div>
                </div>
              </div>
            </section>

            <!-- SECTION 2: SHOT-BY-SHOT STORYBOARD SHEET -->
            <section class="doc-section storyboard-shots-section">
              <h2 class="section-title">
                <span class="section-idx">02</span>
                LEMBAR KERJA STORYBOARD LENGKAP (SHOT-BY-SHOT BREAKDOWN)
              </h2>
              <p class="section-hint">
                Instruksi AI: Setiap shot merupakan unit generasi video mandiri berdurasi 3-5 detik. Pastikan camera movement dan prompt dieksekusi secara sinkron.
              </p>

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

                    <!-- AI Video Generation Prompt (Google Flow Standard) -->
                    <div v-if="opts.includeVideoPrompts" class="shot-row prompt-row">
                      <div class="row-label">
                        <span>AI Video Prompt:</span>
                        <small class="prompt-badge">Google Flow / Runway</small>
                      </div>
                      <div class="row-content prompt-box font-mono">
                        {{ sb.videoPrompt || sb.video_prompt || generateFallbackVideoPrompt(sb) }}
                      </div>
                    </div>

                    <!-- Keyframe Image Prompt (Initial Frame) -->
                    <div v-if="opts.includeImagePrompts && (sb.imagePrompt || sb.image_prompt)" class="shot-row prompt-row">
                      <div class="row-label">
                        <span>Keyframe Prompt:</span>
                        <small class="prompt-badge image">First Frame Still</small>
                      </div>
                      <div class="row-content prompt-box image-prompt font-mono">
                        {{ sb.imagePrompt || sb.image_prompt }}
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <!-- FOOTER DOKUMEN -->
            <footer class="doc-footer">
              <div class="footer-left">
                <span>Dihasilkan secara otomatis oleh <strong>Huobao Short-Drama Production Studio</strong></span>
                <span> · Format Kompatibel: Google Flow, Runway Gen-3, Luma Dream Machine, Sora, Wan 2.1</span>
              </div>
              <div class="footer-right font-mono">
                Lembar Storyboard Resmi
              </div>
            </footer>
          </div>
        </div>

        <!-- Footer Modal (Tidak Tercetak) -->
        <div class="pdf-modal-footer no-print">
          <div class="footer-hint">
            💡 Tips: Pada dialog cetak peramban, pilih <strong>"Simpan sebagai PDF"</strong> (Save as PDF) dan atur tata letak ke <strong>Potret (Portrait)</strong> untuk hasil terbaik.
          </div>
          <div class="footer-buttons">
            <button type="button" class="btn" @click="emit('close')">Tutup</button>
            <button type="button" class="btn btn-primary" @click="triggerPrint">
              <Printer :size="15" />
              Cetak / Simpan ke PDF Sekarang
            </button>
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
})

const emit = defineEmits(['close'])

const printableAreaRef = ref(null)
const copiedMarkdown = ref(false)

const opts = reactive({
  includeAssets: true,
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

function triggerPrint() {
  window.print()
}

function buildAiMarkdownText() {
  const lines = []
  lines.push(`# STORYBOARD PRODUCTION SHEET FOR AI VIDEO ENGINES`)
  lines.push(`- Title: ${props.dramaTitle}`)
  lines.push(`- Episode: Episode ${props.episodeNumber} - ${props.episodeTitle || ''}`)
  lines.push(`- Aspect Ratio: ${props.dramaAspectRatio}`)
  lines.push(`- Total Shots: ${props.storyboards.length}`)
  lines.push(`- Total Duration: ${totalDurationSec.value} seconds`)
  lines.push(`- Visual Art Style: ${props.dramaStyleName}`)
  lines.push(`- Target Engine: Google Flow / Runway / ComfyUI`)
  lines.push('')

  if (opts.includeAssets && props.charactersList.length) {
    lines.push(`## 1. CHARACTER ROSTER`)
    props.charactersList.forEach(c => {
      lines.push(`- @${c.name} (${c.role || 'Character'}): Appearance: ${c.appearance || 'Standard'}; Styling: ${c.styling || 'Standard'}`)
    })
    lines.push('')
  }

  if (opts.includeAssets && props.scenesList.length) {
    lines.push(`## 2. SCENE ROSTER`)
    props.scenesList.forEach(s => {
      lines.push(`- @${s.location} (${s.time || 'Day'}): Environment: ${s.prompt || s.description || 'Standard'}; Lighting: ${s.lighting || 'Standard'}`)
    })
    lines.push('')
  }

  lines.push(`## 3. SHOT BREAKDOWN & GENERATION PROMPTS`)
  props.storyboards.forEach((sb, idx) => {
    const shotNum = sb.storyboardNumber || sb.shot_number || (idx + 1)
    lines.push(`### SHOT #${String(shotNum).padStart(2, '0')}: ${sb.title || 'Shot ' + shotNum}`)
    lines.push(`- Duration: ${sb.duration || 4}s`)
    lines.push(`- Framing: ${sb.shotType || sb.shot_type || 'Medium Shot'} | Angle: ${sb.angle || 'Eye-level'} | Camera Motion: ${sb.movement || 'Slow zoom in'}`)
    lines.push(`- Location: ${sb.location || 'Scene'} (${sb.time || 'Day'})`)
    lines.push(`- Visual Action: ${sb.description || '-'}`)
    if (sb.atmosphere) lines.push(`- Atmosphere: ${sb.atmosphere}`)
    if (opts.includeVideoPrompts) {
      lines.push(`- AI Video Prompt: \`${sb.videoPrompt || sb.video_prompt || generateFallbackVideoPrompt(sb)}\``)
    }
    if (opts.includeImagePrompts && (sb.imagePrompt || sb.image_prompt)) {
      lines.push(`- Keyframe Prompt: \`${sb.imagePrompt || sb.image_prompt}\``)
    }
    lines.push('')
  })

  return lines.join('\n')
}

async function copyAiMarkdown() {
  try {
    const text = buildAiMarkdownText()
    await navigator.clipboard.writeText(text)
    copiedMarkdown.value = true
    toast.success('Format Markdown untuk Google Flow berhasil disalin ke clipboard!')
    setTimeout(() => { copiedMarkdown.value = false }, 3000)
  } catch {
    toast.error('Gagal menyalin teks ke clipboard')
  }
}

function downloadStandaloneHtml() {
  const content = printableAreaRef.value?.innerHTML || ''
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <title>Storyboard - ${props.dramaTitle} - Ep ${props.episodeNumber}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #fff; color: #111; margin: 0; padding: 24px; line-height: 1.5; }
    .storyboard-pdf-document { max-width: 900px; margin: 0 auto; }
    .doc-header { border-bottom: 3px solid #111; padding-bottom: 20px; margin-bottom: 24px; }
    .brand-tag { font-size: 11px; font-weight: 700; color: #555; text-transform: uppercase; letter-spacing: 1px; }
    .doc-drama-title { font-size: 26px; font-weight: 800; margin: 8px 0 4px; }
    .doc-episode-title { font-size: 16px; font-weight: 600; color: #444; margin-bottom: 16px; }
    .doc-meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; background: #f6f6f8; border: 1px solid #ddd; padding: 12px; border-radius: 6px; }
    .meta-item { display: flex; flex-direction: column; font-size: 11px; }
    .meta-label { font-weight: 700; color: #666; font-size: 9px; text-transform: uppercase; }
    .meta-val { font-weight: 600; color: #111; }
    .section-title { font-size: 14px; font-weight: 800; border-bottom: 2px solid #222; padding-bottom: 4px; margin: 28px 0 10px; text-transform: uppercase; }
    .roster-table { width: 100%; border: 1px solid #ddd; border-radius: 4px; overflow: hidden; font-size: 12px; margin-top: 8px; }
    .roster-tr { display: grid; grid-template-columns: 140px 100px 1fr 1fr; padding: 8px 10px; border-bottom: 1px solid #eee; }
    .roster-th { background: #f3f3f5; font-weight: 700; font-size: 11px; text-transform: uppercase; color: #555; }
    .shot-card { border: 1px solid #ccc; border-radius: 6px; padding: 14px; margin-bottom: 16px; page-break-inside: avoid; background: #fafafa; }
    .shot-card-header { display: flex; gap: 12px; border-bottom: 1px solid #e0e0e0; padding-bottom: 8px; margin-bottom: 10px; }
    .shot-num-box { background: #111; color: #fff; padding: 4px 10px; border-radius: 4px; text-align: center; }
    .shot-lbl { font-size: 9px; display: block; opacity: 0.8; }
    .shot-num { font-size: 18px; font-weight: 800; }
    .shot-title { font-size: 15px; font-weight: 700; margin: 0; }
    .shot-dur-badge { background: #e0e7ff; color: #3730a3; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 12px; margin-left: auto; }
    .shot-tags-row { display: flex; gap: 6px; margin-top: 4px; flex-wrap: wrap; }
    .pill-tag { background: #e5e7eb; padding: 2px 8px; border-radius: 3px; font-size: 11px; font-weight: 600; color: #374151; }
    .shot-row { display: grid; grid-template-columns: 140px 1fr; gap: 10px; font-size: 12px; margin-bottom: 6px; }
    .row-label { font-weight: 700; color: #4b5563; }
    .prompt-box { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px 10px; border-radius: 4px; font-family: monospace; font-size: 11px; line-height: 1.4; color: #0f172a; white-space: pre-wrap; }
    .prompt-badge { display: inline-block; font-size: 9px; background: #3b82f6; color: #fff; padding: 1px 5px; border-radius: 3px; text-transform: uppercase; font-weight: 700; margin-left: 4px; }
    .prompt-badge.image { background: #10b981; }
    .doc-footer { margin-top: 40px; padding-top: 14px; border-top: 1px solid #ccc; font-size: 11px; color: #666; display: flex; justify-content: space-between; }
    @media print {
      body { padding: 0; }
      .shot-card { border: 1px solid #999; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="storyboard-pdf-document">
    ${content}
  </div>
  <script>
    window.onload = function() { window.print(); }
  <\/script>
</body>
</html>`

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Storyboard-${props.dramaTitle.replace(/\s+/g, '_')}-Ep${props.episodeNumber}.html`
  a.click()
  URL.revokeObjectURL(url)
  toast.success('File HTML cetak berhasil diunduh. Buka file untuk mencetak ke PDF kapan saja!')
}
</script>

<style scoped>
/* ================= MODAL BASE STYLING ================= */
.pdf-modal-overlay {
  position: fixed; inset: 0;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(6px);
  display: flex; align-items: center; justify-content: center;
  z-index: 1000; padding: 16px;
}
.pdf-dialog {
  background: #18181c;
  border: 1px solid #2e2e38;
  border-radius: 12px;
  width: 100%; max-width: 980px;
  max-height: 94vh;
  display: flex; flex-direction: column;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
  color: #e4e4e7;
}

/* Header */
.pdf-modal-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 22px;
  border-bottom: 1px solid #2e2e38;
  background: #121216;
}
.header-info { display: flex; align-items: center; gap: 14px; }
.pdf-icon-badge {
  width: 40px; height: 40px; border-radius: 8px;
  background: rgba(59, 130, 246, 0.15); color: #3b82f6;
  display: flex; align-items: center; justify-content: center;
}
.modal-title { font-size: 16px; font-weight: 700; color: #fff; margin: 0; }
.modal-subtitle { font-size: 12px; color: #9ca3af; margin: 2px 0 0; max-width: 580px; }
.header-controls { display: flex; align-items: center; gap: 8px; }

/* Filter options */
.pdf-options-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 22px; background: #1f1f26;
  border-bottom: 1px solid #2e2e38;
  font-size: 12px;
}
.options-group { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.options-label { font-weight: 700; color: #9ca3af; }
.opt-checkbox { display: flex; align-items: center; gap: 6px; cursor: pointer; color: #e4e4e7; }
.shots-meta-summary { color: #60a5fa; font-weight: 600; }

/* Body preview */
.pdf-modal-body {
  flex: 1; overflow-y: auto;
  padding: 24px; background: #26262f;
  display: flex; justify-content: center;
}

/* ================= PRINTABLE PAPER / PDF CANVAS ================= */
.storyboard-pdf-document {
  background: #ffffff;
  color: #111827;
  width: 100%; max-width: 860px;
  padding: 40px;
  border-radius: 4px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  line-height: 1.5;
}

/* Header Dokumen Cetak */
.doc-header {
  border-bottom: 3px solid #111827;
  padding-bottom: 20px; margin-bottom: 24px;
}
.doc-brand-row {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 10px; font-weight: 700; color: #6b7280;
  letter-spacing: 1px; text-transform: uppercase;
}
.doc-drama-title {
  font-size: 26px; font-weight: 800; color: #111827;
  margin: 10px 0 4px; letter-spacing: -0.5px;
}
.doc-episode-title {
  font-size: 16px; font-weight: 600; color: #4b5563; margin-bottom: 16px;
}
.doc-meta-grid {
  display: grid; grid-template-columns: repeat(3, 1fr);
  gap: 8px; background: #f8fafc;
  border: 1px solid #e2e8f0; border-radius: 6px;
  padding: 12px;
}
.meta-item { display: flex; flex-direction: column; }
.meta-label { font-size: 9px; font-weight: 800; color: #64748b; letter-spacing: 0.5px; }
.meta-val { font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 1px; }
.meta-val.highlight { color: #2563eb; }

/* Section Title */
.doc-section { margin-bottom: 28px; }
.section-title {
  font-size: 13px; font-weight: 800; color: #0f172a;
  border-bottom: 2px solid #0f172a; padding-bottom: 4px;
  margin: 0 0 4px; display: flex; align-items: center; gap: 8px;
}
.section-idx {
  background: #0f172a; color: #fff;
  padding: 1px 6px; border-radius: 3px; font-size: 10px; font-weight: 800;
}
.section-hint {
  font-size: 10px; color: #64748b; margin: 2px 0 12px; font-style: italic;
}

/* Roster Tables */
.roster-subheading {
  font-size: 11px; font-weight: 700; color: #334155; margin: 0 0 6px;
}
.roster-table {
  border: 1px solid #e2e8f0; border-radius: 4px; overflow: hidden;
  font-size: 11px;
}
.roster-tr {
  display: grid; grid-template-columns: 140px 90px 1fr 1fr;
  padding: 6px 10px; border-bottom: 1px solid #f1f5f9; gap: 8px;
}
.roster-tr:last-child { border-bottom: none; }
.roster-th {
  background: #f1f5f9; font-weight: 700; font-size: 9px;
  text-transform: uppercase; color: #475569;
}
.td-name { font-weight: 700; color: #1e293b; }
.td-role { font-weight: 600; color: #64748b; }
.td-desc, .td-style { color: #334155; }

/* Shot Cards */
.shots-list { display: flex; flex-direction: column; gap: 16px; }
.shot-card {
  border: 1px solid #cbd5e1; border-radius: 6px;
  padding: 14px; background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  page-break-inside: avoid;
}
.shot-card-header {
  display: flex; gap: 12px; align-items: flex-start;
  border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 10px;
}
.shot-num-box {
  background: #0f172a; color: #ffffff;
  padding: 4px 10px; border-radius: 4px; text-align: center;
  flex-shrink: 0; min-width: 54px;
}
.shot-lbl { font-size: 8px; font-weight: 700; letter-spacing: 0.5px; opacity: 0.8; }
.shot-num { font-size: 18px; font-weight: 900; line-height: 1.1; }

.shot-header-main { flex: 1; }
.shot-title-row {
  display: flex; align-items: center; justify-content: space-between;
}
.shot-title { font-size: 15px; font-weight: 700; color: #0f172a; margin: 0; }
.shot-dur-badge {
  background: #dbeafe; color: #1e40af;
  padding: 2px 8px; border-radius: 4px; font-weight: 800; font-size: 11px;
}
.shot-tags-row {
  display: flex; gap: 5px; margin-top: 4px; flex-wrap: wrap; align-items: center;
}
.pill-tag {
  font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 3px;
}
.pill-tag.type { background: #f3e8ff; color: #6b21a8; }
.pill-tag.angle { background: #e0f2fe; color: #0369a1; }
.pill-tag.movement { background: #fef3c7; color: #92400e; }
.pill-tag.loc { background: #f1f5f9; color: #475569; }
.pill-tag.chars { background: #ecfdf5; color: #065f46; }

/* Card Content Rows */
.shot-card-body { display: flex; flex-direction: column; gap: 8px; font-size: 11px; }
.shot-row {
  display: grid; grid-template-columns: 130px 1fr; gap: 10px; align-items: baseline;
}
.row-label { font-weight: 700; color: #475569; font-size: 11px; }
.text-desc { color: #1e293b; line-height: 1.5; font-size: 12px; }
.text-atmosphere { color: #64748b; font-style: italic; }

.prompt-row { align-items: flex-start; }
.prompt-badge {
  display: block; font-size: 8px; font-weight: 800;
  color: #2563eb; text-transform: uppercase; margin-top: 2px;
}
.prompt-badge.image { color: #059669; }

.prompt-box {
  background: #f8fafc; border: 1px solid #cbd5e1;
  padding: 8px 10px; border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 10.5px; line-height: 1.45; color: #0f172a;
  white-space: pre-wrap; word-break: break-word;
}
.prompt-box.image-prompt {
  background: #f0fdf4; border-color: #bbf7d0; color: #064e3b;
}

/* Footer Dokumen */
.doc-footer {
  margin-top: 32px; padding-top: 14px;
  border-top: 1px solid #cbd5e1; font-size: 10px; color: #64748b;
  display: flex; justify-content: space-between; align-items: center;
}

/* Footer Modal */
.pdf-modal-footer {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 22px; background: #121216;
  border-top: 1px solid #2e2e38;
}
.footer-hint { font-size: 11px; color: #9ca3af; }
.footer-buttons { display: flex; gap: 8px; }

/* ================= PRINT CSS RULES (A4 / BROWSER PRINT) ================= */
@media print {
  body * {
    visibility: hidden;
  }
  .no-print, .no-print * {
    display: none !important;
  }
  .pdf-modal-overlay {
    position: static;
    background: transparent !important;
    padding: 0 !important;
  }
  .pdf-dialog {
    border: none !important;
    box-shadow: none !important;
    max-width: 100% !important;
    max-height: none !important;
    background: transparent !important;
    position: absolute;
    left: 0; top: 0; width: 100%;
  }
  .pdf-modal-body {
    padding: 0 !important;
    background: transparent !important;
  }
  .storyboard-pdf-document, .storyboard-pdf-document * {
    visibility: visible;
  }
  .storyboard-pdf-document {
    box-shadow: none !important;
    padding: 10mm !important;
    max-width: 100% !important;
    margin: 0 !important;
  }
  .shot-card {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    border: 1px solid #888 !important;
    margin-bottom: 12px !important;
  }
  @page {
    size: A4 portrait;
    margin: 10mm;
  }
}
</style>
