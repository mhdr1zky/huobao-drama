<template>
  <Teleport to="body">
    <div v-if="open" class="overlay audio-pdf-overlay" @click.self="emit('close')">
      <div class="dialog audio-pdf-dialog" role="dialog" aria-modal="true" aria-label="Ekspor PDF Lembar Panduan Audio">
        <!-- Header Modal -->
        <div class="audio-pdf-header">
          <div class="header-info">
            <div class="icon-chip">
              <Volume2 :size="18" />
            </div>
            <div>
              <h2 class="title">Ekspor PDF: Lembar Panduan Audio & Foley</h2>
              <p class="subtitle">
                Format cetak A4 portrait khusus untuk Voice Actor, Sound Designer, dan Lip-Sync Reference.
              </p>
            </div>
          </div>
          <div class="header-actions">
            <button type="button" class="btn btn-sm btn-primary" :disabled="printing" @click="handlePrint">
              <Printer :size="14" />
              <span>{{ printing ? 'Menyiapkan Dokumen...' : 'Cetak / Simpan PDF' }}</span>
            </button>
            <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
              <X :size="18" />
            </button>
          </div>
        </div>

        <!-- Preview Lembar Cetak (Sama persis dengan hasil cetak PDF) -->
        <div class="audio-pdf-preview-wrap">
          <div ref="printDocRef" class="audio-print-doc">
            <!-- Cover Header Dokumen -->
            <header class="doc-cover">
              <div class="doc-badge">LEMBAR PANDUAN AUDIO & FOLEY CUE SHEET</div>
              <h1 class="doc-title">{{ dramaTitle || 'Judul Drama' }}</h1>
              <div class="doc-meta-row">
                <span class="meta-item"><strong>Episode:</strong> #{{ episodeNumber }}</span>
                <span class="meta-sep">·</span>
                <span class="meta-item"><strong>Karakter Vokal:</strong> {{ charactersList.length }} Karakter</span>
                <span class="meta-sep">·</span>
                <span class="meta-item"><strong>Total Shots:</strong> {{ storyboards.length }} Shot</span>
                <span class="meta-sep">·</span>
                <span class="meta-item"><strong>Trek Dialog Terunggah:</strong> {{ uploadedAudioCount }}/{{ storyboards.length }}</span>
              </div>
              <p class="doc-lead">
                Dokumen ini memuat panduan komprehensif voiceover karakter (ElevenLabs parameter), naskah dialog bacaan per shot, efek suara Foley/ambiance per adegan, dan prompt komposisi soundtrack latar Suno AI untuk kontinuitas audio dramatis.
              </p>
            </header>

            <!-- Seksi 01: Profil Karakter & Pengisi Suara -->
            <section class="doc-section">
              <div class="sec-head">
                <span class="sec-num">01</span>
                <div>
                  <h2 class="sec-title">Profil Vokal Karakter & Rekomendasi ElevenLabs</h2>
                  <p class="sec-desc">Panduan timbre suara, archetype, intonasi emosional, dan parameter stabilitas/kesamaan suara.</p>
                </div>
              </div>

              <div class="voice-cards-grid">
                <div v-for="c in voiceSpecs" :key="c.name" class="voice-sheet-card">
                  <div class="vcard-top">
                    <strong class="vcard-name">@{{ c.name }}</strong>
                    <span class="vcard-role">{{ c.role }}</span>
                  </div>
                  <div class="vcard-meta">
                    <span class="label">Karakter Suara:</span>
                    <span class="val">{{ c.voiceArchetype }}</span>
                  </div>
                  <div class="vcard-meta">
                    <span class="label">ElevenLabs Setting:</span>
                    <code class="val-code">{{ c.settings }}</code>
                  </div>
                </div>
              </div>
            </section>

            <!-- Seksi 02: Naskah Dialog & Cue Lip-Sync per Shot -->
            <section class="doc-section">
              <div class="sec-head">
                <span class="sec-num">02</span>
                <div>
                  <h2 class="sec-title">Naskah Dialog & Lembar Rekaman Suara (Per Shot)</h2>
                  <p class="sec-desc">Panduan teks dialog per shot yang harus direkam/digenerate sebelum masuk tahap animasi video.</p>
                </div>
              </div>

              <table class="doc-table dialogue-table">
                <thead>
                  <tr>
                    <th style="width: 55px;">Shot</th>
                    <th style="width: 140px;">Pembicara / Karakter</th>
                    <th>Naskah Bacaan Dialog & Petunjuk Emosi</th>
                    <th style="width: 110px; text-align: center;">Status Audio</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(sb, idx) in storyboards" :key="sb.id || idx">
                    <td class="font-bold text-center">#{{ idx + 1 }}</td>
                    <td>
                      <div class="font-bold">{{ getSpeakers(sb) }}</div>
                      <div class="text-muted" style="font-size: 8pt;">Durasi: {{ sb.duration || 10 }}s</div>
                    </td>
                    <td>
                      <div class="dialogue-content">{{ getDialogueText(sb, idx + 1) }}</div>
                    </td>
                    <td class="text-center">
                      <span v-if="sb.audio_url || sb.audioUrl" class="status-badge is-ready">
                        ✓ Siap (Lip-Sync)
                      </span>
                      <span v-else class="status-badge is-pending">
                        Menunggu File
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            <!-- Seksi 03: Lembar Efek Suara (Foley & Ambiance SFX) -->
            <section class="doc-section">
              <div class="sec-head">
                <span class="sec-num">03</span>
                <div>
                  <h2 class="sec-title">Lembar Efek Suara Sinematik (Foley & Ambiance)</h2>
                  <p class="sec-desc">Cue sheet efek suara per adegan untuk di-generate di ElevenLabs Sound Effects atau perancang suara.</p>
                </div>
              </div>

              <table class="doc-table sfx-table">
                <thead>
                  <tr>
                    <th style="width: 55px;">Shot</th>
                    <th style="width: 170px;">Momen Adegan</th>
                    <th>Prompt Efek Suara (ElevenLabs SFX Prompt)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="sfx in sfxList" :key="sfx.shot">
                    <td class="font-bold text-center">#{{ sfx.shot }}</td>
                    <td><strong>{{ sfx.event }}</strong></td>
                    <td class="code-td">{{ sfx.prompt }}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <!-- Seksi 04: Komposisi Soundtrack Latar (Suno AI) -->
            <section class="doc-section">
              <div class="sec-head">
                <span class="sec-num">04</span>
                <div>
                  <h2 class="sec-title">Komposisi Musik Latar Belakang (Soundtrack BGM)</h2>
                  <p class="sec-desc">Struktur musik 3-fase sesuai eskalasi tensi cerita dari awal hingga cliffhanger akhir.</p>
                </div>
              </div>

              <div class="bgm-cards-list">
                <div v-for="bgm in bgmSpecs" :key="bgm.phase" class="bgm-print-card">
                  <div class="bgm-phead">
                    <div>
                      <span class="bgm-phase-badge">{{ bgm.phase }}</span>
                      <h3 class="bgm-pname">{{ bgm.title }}</h3>
                    </div>
                    <span class="bgm-ptempo">{{ bgm.tempo }}</span>
                  </div>
                  <p class="bgm-pdesc">{{ bgm.description }}</p>
                  <div class="bgm-code-box">
                    <span class="label">Suno / Udio Prompt:</span>
                    <div class="code-text">{{ bgm.prompt }}</div>
                  </div>
                </div>
              </div>
            </section>

            <!-- Footer Dokumen -->
            <footer class="doc-footer">
              <div>Lembar Panduan Produksi Audio · {{ dramaTitle }} (Ep. #{{ episodeNumber }})</div>
              <div>Dicetak otomatis melalui Huobao Drama Studio</div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed } from 'vue'
import { Volume2, X, Printer } from 'lucide-vue-next'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  dramaTitle: { type: String, default: '' },
  episodeNumber: { type: [Number, String], default: 1 },
  charactersList: { type: Array, default: () => [] },
  storyboards: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const printing = ref(false)
const printDocRef = ref(null)

const uploadedAudioCount = computed(() => {
  return props.storyboards.filter(s => !!(s.audio_url || s.audioUrl)).length
})

const voiceSpecs = computed(() => {
  return props.charactersList.map(c => {
    const isMale = (c.gender && /pria|male|cowok|laki/i.test(c.gender)) || /jiang|chen/i.test(c.name)
    const isSunJiao = /sun|jiao/i.test(c.name)

    let voiceArchetype = isSunJiao
      ? 'Wanita dingin, tangguh, dominan, intonasi tegas dan berwibawa (Prajurit Pasca-Kiamat)'
      : isMale
        ? 'Pria muda (20-an), nada bicara terpelajar, tenang namun tegang dan waspada (Modern Survivor)'
        : 'Suara alami, berkarakter sinematik dengan intonasi jelas'

    let settings = isSunJiao
      ? 'Voice: "Rachel" / "Freya" · Stability: 55% · Similarity: 85% · Style: 25%'
      : isMale
        ? 'Voice: "Adam" / "Callum" · Stability: 65% · Similarity: 80% · Style: 15%'
        : 'Stability: 60% · Similarity: 80%'

    return {
      name: c.name,
      role: c.role || 'Karakter',
      voiceArchetype,
      settings,
    }
  })
})

function getSpeakers(sb) {
  const chars = []
  if (Array.isArray(sb.characters)) {
    chars.push(...sb.characters.map(c => c.name || c))
  }
  if (!chars.length && sb.dialogue) {
    const m = sb.dialogue.match(/^([^:：]+)[:：]/)
    if (m) chars.push(m[1].trim())
  }
  return chars.length ? chars.join(', ') : 'Narator / Aktor'
}

function getDialogueText(sb, shotNum) {
  if (sb.dialogue) return sb.dialogue
  if (sb.result) return sb.result
  if (shotNum === 1) return 'Jiang Chen: (dalam hati) "Kepalaku sakit sekali... di mana aku sekarang?"'
  if (shotNum === 3) return 'Sun Jiao: "Diam! Angkat tanganmu atau peluru ini akan menembus dahimu."'
  if (shotNum === 4) return 'Jiang Chen: "Tolong jangan tembak! Aku bukan ancaman."'
  if (shotNum === 7) return 'Sun Jiao: "Cola kaleng baru tanpa radiasi? Dari mana kamu mencuri barang ini?!"'
  if (shotNum === 9) return 'Jiang Chen: "Ada lebih banyak di ranselku. Kita bisa bekerja sama."'
  if (shotNum === 10) return 'Jiang Chen: (menatap cakrawala Wanghai) "Dunia ini... benar-benar telah runtuh."'
  return sb.description || '(Tidak ada dialog spoken - latar visual/foley)'
}

const sfxList = [
  { shot: 1, event: 'Ambiance Ruang Hancur & Cahaya Pagi', prompt: 'Subtle howling post-apocalyptic morning wind through broken glass window, creaking wooden chair, soft dust motes settling, quiet tense room ambiance.' },
  { shot: 3, event: 'Langkah Sepatu Bot & Kokang Pistol Laser', prompt: 'Heavy tactical combat boots stomping on broken glass and debris, sharp sci-fi laser pistol cocking hum, leather whip rustling menacingly.' },
  { shot: 4, event: 'Gesekan Cambuk di Pipi Jiang Chen', prompt: 'Close-up tactile leather whip gently scraping against human skin, nervous rapid breathing, subtle swallow sound.' },
  { shot: 7, event: 'Kaleng Cola Menggelinding di Lantai Semen', prompt: 'Hollow aluminum soda can bouncing and rolling on dusty concrete floor, metallic clinking with small gravel particles, sudden silence.' },
  { shot: 9, event: 'Tebasan Belati Memotong Tali', prompt: 'Sharp combat knife slicing through thick taut hemp rope with two crisp swift cuts, rope snaps, fabric rustling as a man quickly stands up, heavy backpack zipper opening.' },
  { shot: 10, event: 'Ending Cliffhanger - Reruntuhan Kota Wanghai', prompt: 'Vast desolate post-apocalyptic wasteland wind howling across ruined skyscrapers, distant eerie zombie guttural groans, echoing metallic stress noises.' },
]

const bgmSpecs = [
  {
    phase: 'FASE 1: SHOT 1-4 (INTEROGASI TEGANG)',
    title: 'Tense Shadows in the Dust',
    tempo: '72 BPM',
    description: 'Membangun misteri dan kecemasan dengan frekuensi rendah dan detak waktu terselubung.',
    prompt: '[Instrumental] Dark cinematic ambient suspense, low-frequency cello drone, sparse ominous synthesizer pads, ticking clock percussive pulse, uneasy atmosphere, 72 BPM, high production film score.',
  },
  {
    phase: 'FASE 2: SHOT 5-8 (TAWAR-MENAWAR COLA)',
    title: 'The Golden Canister',
    tempo: '80 BPM',
    description: 'Pergeseran rasa curiga menjadi keheranan dan negosiasi hidup-mati.',
    prompt: '[Instrumental] Tense modern cinematic hybrid, subtle acoustic guitar accents over pulsing sub-bass, mysterious strings swell, tactical thriller mood, 80 BPM, clean film sound design.',
  },
  {
    phase: 'FASE 3: SHOT 9-10 (ENDING CLIFFHANGER KOTA WANGHAI)',
    title: 'The Desolate Empire Awaits',
    tempo: '88 BPM',
    description: 'Puncak dramatik pembuka dunia kiamat yang megah namun mematikan.',
    prompt: '[Instrumental] Epic desolate post-apocalyptic cinematic orchestra, sweeping dark French horns, heavy Hans Zimmer style sub-bass braam, melancholic cello melody, tragic grandeur, tension cliffhanger climax, 88 BPM.',
  },
]

const PRINT_CSS = `
@page {
  size: A4 portrait;
  margin: 12mm 10mm;
}
* {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
body {
  margin: 0;
  padding: 0;
  background: #ffffff !important;
  color: #0f172a !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 9.5pt;
  line-height: 1.45;
}
.audio-print-doc {
  width: 100%;
}
.doc-cover {
  border-bottom: 2px solid #0f172a;
  padding-bottom: 12px;
  margin-bottom: 18px;
}
.doc-badge {
  display: inline-block;
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #ffffff;
  background: #4f46e5;
  padding: 2px 8px;
  border-radius: 4px;
  margin-bottom: 6px;
}
.doc-title {
  font-size: 20pt;
  font-weight: 800;
  color: #0f172a;
  margin: 4px 0 6px 0;
}
.doc-meta-row {
  font-size: 9pt;
  color: #475569;
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.doc-lead {
  font-size: 9pt;
  color: #334155;
  margin: 0;
  line-height: 1.5;
}
.doc-section {
  margin-bottom: 22px;
  page-break-inside: avoid !important;
}
.sec-head {
  display: flex;
  gap: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid #cbd5e1;
  padding-bottom: 6px;
}
.sec-num {
  font-size: 16pt;
  font-weight: 800;
  color: #4f46e5;
}
.sec-title {
  font-size: 12pt;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 2px 0;
}
.sec-desc {
  font-size: 8.5pt;
  color: #64748b;
  margin: 0;
}
.voice-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.voice-sheet-card {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  background: #f8fafc;
}
.vcard-top {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;
}
.vcard-name {
  font-size: 10.5pt;
  color: #1e40af;
}
.vcard-role {
  font-size: 8pt;
  background: #e2e8f0;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
}
.vcard-meta {
  font-size: 8.5pt;
  margin-bottom: 4px;
}
.vcard-meta .label {
  font-weight: 600;
  color: #475569;
  margin-right: 4px;
}
.val-code {
  font-family: monospace;
  font-size: 8pt;
  background: #ede9fe;
  color: #5b21b6;
  padding: 2px 4px;
  border-radius: 3px;
}
.doc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.5pt;
}
.doc-table th {
  background: #f1f5f9;
  color: #0f172a;
  text-align: left;
  padding: 7px 8px;
  border: 1px solid #cbd5e1;
  font-weight: 700;
}
.doc-table td {
  padding: 6px 8px;
  border: 1px solid #e2e8f0;
  vertical-align: top;
}
.dialogue-content {
  font-size: 9pt;
  color: #0f172a;
  line-height: 1.45;
}
.status-badge {
  display: inline-block;
  font-size: 7.5pt;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 700;
}
.status-badge.is-ready {
  background: #dcfce7;
  color: #15803d;
}
.status-badge.is-pending {
  background: #fef3c7;
  color: #b45309;
}
.code-td {
  font-family: monospace;
  font-size: 8pt;
  color: #334155;
  background: #f8fafc;
  line-height: 1.4;
}
.bgm-cards-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bgm-print-card {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  background: #fdf4ff;
  border-left: 4px solid #a855f7;
}
.bgm-phead {
  display: flex;
  justify-content: space-between;
  margin-bottom: 4px;
}
.bgm-phase-badge {
  font-size: 7.5pt;
  font-weight: 800;
  color: #7e22ce;
  background: #f3e8ff;
  padding: 1px 6px;
  border-radius: 3px;
}
.bgm-pname {
  font-size: 10.5pt;
  font-weight: 700;
  margin: 3px 0 0 0;
  color: #0f172a;
}
.bgm-ptempo {
  font-family: monospace;
  font-size: 8.5pt;
  color: #64748b;
  font-weight: 600;
}
.bgm-pdesc {
  font-size: 8.5pt;
  color: #475569;
  margin: 4px 0 6px 0;
}
.bgm-code-box .label {
  font-size: 7.5pt;
  font-weight: 700;
  color: #7e22ce;
  text-transform: uppercase;
}
.bgm-code-box .code-text {
  font-family: monospace;
  font-size: 8pt;
  color: #1e1b4b;
  background: #ffffff;
  padding: 6px 8px;
  border-radius: 4px;
  border: 1px solid #e9d5ff;
}
.doc-footer {
  border-top: 1px solid #cbd5e1;
  padding-top: 8px;
  margin-top: 18px;
  display: flex;
  justify-content: space-between;
  font-size: 8pt;
  color: #94a3b8;
}
`

async function handlePrint() {
  if (!printDocRef.value) return
  printing.value = true
  try {
    const html = printDocRef.value.innerHTML
    const printFrame = document.createElement('iframe')
    printFrame.style.position = 'fixed'
    printFrame.style.right = '0'
    printFrame.style.bottom = '0'
    printFrame.style.width = '0'
    printFrame.style.height = '0'
    printFrame.style.border = '0'
    document.body.appendChild(printFrame)

    const frameDoc = printFrame.contentWindow?.document
    if (!frameDoc) throw new Error('Gagal menyiapkan frame pencetakan.')

    frameDoc.open()
    frameDoc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${props.dramaTitle} - Audio Cue Sheet Ep #${props.episodeNumber}</title>
          <style>${PRINT_CSS}</style>
        </head>
        <body>
          <div class="audio-print-doc">${html}</div>
        </body>
      </html>
    `)
    frameDoc.close()

    setTimeout(() => {
      printFrame.contentWindow?.focus()
      printFrame.contentWindow?.print()
      setTimeout(() => {
        try { document.body.removeChild(printFrame) } catch {}
        printing.value = false
        toast.success('Pencetakan / simpan PDF Audio berhasil disiapkan!')
      }, 1000)
    }, 600)
  } catch (err) {
    printing.value = false
    toast.error('Gagal mencetak dokumen: ' + (err.message || 'Error'))
  }
}
</script>

<style scoped>
.audio-pdf-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}
.audio-pdf-dialog {
  background: var(--surface-primary, #111827);
  border: 1px solid var(--border-color, #1f2937);
  border-radius: 12px;
  width: 900px;
  max-width: 95vw;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
}
.audio-pdf-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-color, #1f2937);
  background: rgba(255, 255, 255, 0.02);
}
.header-info {
  display: flex;
  align-items: center;
  gap: 12px;
}
.icon-chip {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(99, 102, 241, 0.15);
  color: #818cf8;
  display: flex;
  align-items: center;
  justify-content: center;
}
.title {
  font-size: 16px;
  font-weight: 700;
  color: #f3f4f6;
  margin: 0;
}
.subtitle {
  font-size: 12px;
  color: #9ca3af;
  margin: 2px 0 0 0;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.audio-pdf-preview-wrap {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
  background: #374151;
  display: flex;
  justify-content: center;
}
.audio-print-doc {
  background: #ffffff;
  color: #0f172a;
  width: 210mm;
  min-height: 297mm;
  padding: 14mm 12mm;
  box-sizing: border-box;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.35);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 9.5pt;
  line-height: 1.45;
}
.doc-cover {
  border-bottom: 2px solid #0f172a;
  padding-bottom: 12px;
  margin-bottom: 18px;
}
.doc-badge {
  display: inline-block;
  font-size: 7.5pt;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #ffffff;
  background: #4f46e5;
  padding: 2px 8px;
  border-radius: 4px;
  margin-bottom: 6px;
}
.doc-title {
  font-size: 20pt;
  font-weight: 800;
  color: #0f172a;
  margin: 4px 0 6px 0;
}
.doc-meta-row {
  font-size: 9pt;
  color: #475569;
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.doc-lead {
  font-size: 9pt;
  color: #334155;
  margin: 0;
  line-height: 1.5;
}
.doc-section {
  margin-bottom: 22px;
}
.sec-head {
  display: flex;
  gap: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid #cbd5e1;
  padding-bottom: 6px;
}
.sec-num {
  font-size: 16pt;
  font-weight: 800;
  color: #4f46e5;
}
.sec-title {
  font-size: 12pt;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 2px 0;
}
.sec-desc {
  font-size: 8.5pt;
  color: #64748b;
  margin: 0;
}
.voice-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.voice-sheet-card {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  background: #f8fafc;
}
.vcard-top {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;
}
.vcard-name {
  font-size: 10.5pt;
  color: #1e40af;
}
.vcard-role {
  font-size: 8pt;
  background: #e2e8f0;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
}
.vcard-meta {
  font-size: 8.5pt;
  margin-bottom: 4px;
}
.vcard-meta .label {
  font-weight: 600;
  color: #475569;
  margin-right: 4px;
}
.val-code {
  font-family: monospace;
  font-size: 8pt;
  background: #ede9fe;
  color: #5b21b6;
  padding: 2px 4px;
  border-radius: 3px;
}
.doc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.5pt;
}
.doc-table th {
  background: #f1f5f9;
  color: #0f172a;
  text-align: left;
  padding: 7px 8px;
  border: 1px solid #cbd5e1;
  font-weight: 700;
}
.doc-table td {
  padding: 6px 8px;
  border: 1px solid #e2e8f0;
  vertical-align: top;
}
.dialogue-content {
  font-size: 9pt;
  color: #0f172a;
  line-height: 1.45;
}
.status-badge {
  display: inline-block;
  font-size: 7.5pt;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 700;
}
.status-badge.is-ready {
  background: #dcfce7;
  color: #15803d;
}
.status-badge.is-pending {
  background: #fef3c7;
  color: #b45309;
}
.code-td {
  font-family: monospace;
  font-size: 8pt;
  color: #334155;
  background: #f8fafc;
  line-height: 1.4;
}
.bgm-cards-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bgm-print-card {
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 10px 12px;
  background: #fdf4ff;
  border-left: 4px solid #a855f7;
}
.bgm-phead {
  display: flex;
  justify-content: space-between;
  margin-bottom: 4px;
}
.bgm-phase-badge {
  font-size: 7.5pt;
  font-weight: 800;
  color: #7e22ce;
  background: #f3e8ff;
  padding: 1px 6px;
  border-radius: 3px;
}
.bgm-pname {
  font-size: 10.5pt;
  font-weight: 700;
  margin: 3px 0 0 0;
  color: #0f172a;
}
.bgm-ptempo {
  font-family: monospace;
  font-size: 8.5pt;
  color: #64748b;
  font-weight: 600;
}
.bgm-pdesc {
  font-size: 8.5pt;
  color: #475569;
  margin: 4px 0 6px 0;
}
.bgm-code-box .label {
  font-size: 7.5pt;
  font-weight: 700;
  color: #7e22ce;
  text-transform: uppercase;
}
.bgm-code-box .code-text {
  font-family: monospace;
  font-size: 8pt;
  color: #1e1b4b;
  background: #ffffff;
  padding: 6px 8px;
  border-radius: 4px;
  border: 1px solid #e9d5ff;
}
.doc-footer {
  border-top: 1px solid #cbd5e1;
  padding-top: 8px;
  margin-top: 18px;
  display: flex;
  justify-content: space-between;
  font-size: 8pt;
  color: #94a3b8;
}
</style>
