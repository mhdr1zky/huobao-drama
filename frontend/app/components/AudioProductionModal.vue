<template>
  <Teleport to="body">
    <div v-if="open" class="overlay audio-modal-overlay" @click.self="emit('close')">
      <div class="dialog audio-dialog" role="dialog" aria-modal="true" aria-label="Studio Produksi Audio">
        <!-- Header Modal -->
        <div class="audio-modal-header">
          <div class="header-info">
            <div class="audio-icon-badge">
              <Volume2 :size="20" />
            </div>
            <div>
              <h2 class="modal-title">Studio Produksi Audio (ElevenLabs & Suno AI Ready)</h2>
              <p class="modal-subtitle">
                Panduan suara karakter, naskah dialog siap generate di ElevenLabs, efek suara Foley (SFX), dan prompt soundtrack musik latar.
              </p>
            </div>
          </div>
          <div class="header-controls">
            <button type="button" class="btn btn-sm btn-primary" @click="copyAllAudioPrompts">
              <Check v-if="copiedAll" :size="14" class="text-success" />
              <Copy v-else :size="14" />
              {{ copiedAll ? 'Semua Tersalin!' : 'Salin Semua Prompt Audio' }}
            </button>
            <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
              <X :size="18" />
            </button>
          </div>
        </div>

        <!-- Tab Navigasi Audio -->
        <div class="audio-tabs-bar">
          <button
            type="button"
            class="audio-tab-btn"
            :class="{ active: activeTab === 'tts' }"
            @click="activeTab = 'tts'"
          >
            <Mic :size="14" />
            <span>Voiceover & TTS (ElevenLabs)</span>
            <span class="tab-count">{{ audioVoiceSpecs.length }}</span>
          </button>
          <button
            type="button"
            class="audio-tab-btn"
            :class="{ active: activeTab === 'sfx' }"
            @click="activeTab = 'sfx'"
          >
            <Sparkles :size="14" />
            <span>Sound Effects (Foley SFX)</span>
            <span class="tab-count">{{ sfxList.length }}</span>
          </button>
          <button
            type="button"
            class="audio-tab-btn"
            :class="{ active: activeTab === 'bgm' }"
            @click="activeTab = 'bgm'"
          >
            <Music :size="14" />
            <span>Soundtrack & BGM (Suno AI)</span>
            <span class="tab-count">{{ bgmTrackSpecs.length }}</span>
          </button>
        </div>

        <!-- Body Modal Konten -->
        <div class="audio-modal-body">
          <!-- TAB 1: VOICEOVER & TTS -->
          <div v-if="activeTab === 'tts'" class="tab-pane">
            <div class="pane-hint">
              Pilih karakter di bawah, salin parameter ElevenLabs dan naskah dialognya untuk langsung di-generate di
              <a href="https://elevenlabs.io" target="_blank" rel="noopener noreferrer" class="link">ElevenLabs</a>
              atau AI Voice gratis (seperti Edge TTS / Fish Audio / Clipchamp).
            </div>

            <div class="tts-grid">
              <div v-for="v in audioVoiceSpecs" :key="v.name" class="tts-card">
                <div class="tts-card-head">
                  <div class="tts-title-group">
                    <strong class="tts-name">@{{ v.name }}</strong>
                    <span class="pill-tag">{{ v.role }}</span>
                  </div>
                  <button type="button" class="btn btn-sm" @click="copyText(v.dialogueText, `Naskah @${v.name}`)">
                    <Copy :size="12" /> Salin Dialog
                  </button>
                </div>

                <div class="tts-meta-row">
                  <span class="meta-label">Karakter Vokal:</span>
                  <span class="meta-text">{{ v.voiceArchetype }}</span>
                </div>

                <div class="tts-meta-row">
                  <span class="meta-label">Rekomendasi ElevenLabs:</span>
                  <span class="meta-code font-mono">{{ v.settings }}</span>
                </div>

                <div class="tts-script-area">
                  <div class="script-header">Naskah Dialog Episode Ini:</div>
                  <pre class="script-code font-mono">{{ v.dialogueText }}</pre>
                </div>
              </div>
            </div>
          </div>

          <!-- TAB 2: SOUND EFFECTS (SFX) -->
          <div v-if="activeTab === 'sfx'" class="tab-pane">
            <div class="pane-hint">
              Prompt efek suara sinematik per momen adegan untuk di-generate di ElevenLabs Sound Effects atau alat pembuat suara lainnya.
            </div>

            <div class="sfx-table-container">
              <table class="sfx-ui-table">
                <thead>
                  <tr>
                    <th style="width: 80px;">Shot</th>
                    <th style="width: 220px;">Momen Adegan</th>
                    <th>Prompt Final SFX (ElevenLabs SFX)</th>
                    <th style="width: 90px; text-align: right;">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="sfx in sfxList" :key="sfx.shot">
                    <td class="font-mono font-bold text-primary">Shot #{{ sfx.shot }}</td>
                    <td><strong>{{ sfx.event }}</strong></td>
                    <td class="font-mono sfx-prompt-td">{{ sfx.prompt }}</td>
                    <td style="text-align: right;">
                      <button type="button" class="btn btn-xs" @click="copyText(sfx.prompt, `SFX Shot #${sfx.shot}`)">
                        <Copy :size="11" /> Salin
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- TAB 3: SOUNDTRACK & BGM -->
          <div v-if="activeTab === 'bgm'" class="tab-pane">
            <div class="pane-hint">
              Komposisi musik latar 3-fase mengikuti alur tensi cerita. Copy prompt di bawah ke
              <a href="https://suno.com" target="_blank" rel="noopener noreferrer" class="link">Suno AI</a> atau
              <a href="https://udio.com" target="_blank" rel="noopener noreferrer" class="link">Udio</a>.
            </div>

            <div class="bgm-grid">
              <div v-for="b in bgmTrackSpecs" :key="b.phase" class="bgm-ui-card">
                <div class="bgm-card-header">
                  <div>
                    <span class="bgm-badge">{{ b.phase }}</span>
                    <h3 class="bgm-title">{{ b.title }}</h3>
                  </div>
                  <div class="bgm-tempo-badge font-mono">{{ b.tempo }}</div>
                </div>
                <p class="bgm-desc">{{ b.description }}</p>
                <div class="bgm-prompt-box">
                  <div class="bgm-prompt-label">Suno / Udio Prompt:</div>
                  <div class="bgm-prompt-text font-mono">{{ b.prompt }}</div>
                </div>
                <div class="bgm-card-footer">
                  <button type="button" class="btn btn-sm btn-primary" @click="copyText(b.prompt, `BGM ${b.title}`)">
                    <Copy :size="12" /> Salin Prompt BGM
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed } from 'vue'
import { Volume2, X, Copy, Check, Mic, Sparkles, Music } from 'lucide-vue-next'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  charactersList: { type: Array, default: () => [] },
  storyboards: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const activeTab = ref('tts')
const copiedAll = ref(false)

const audioVoiceSpecs = computed(() => {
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

    const dialogues = []
    props.storyboards.forEach(sb => {
      const text = sb.dialogue || sb.result || ''
      if (text && text.toLowerCase().includes(c.name.toLowerCase())) {
        dialogues.push(text)
      }
    })

    if (!dialogues.length && isSunJiao) {
      dialogues.push('Sun Jiao: "Nama?"')
      dialogues.push('Sun Jiao: "Jawab dengan jujur, atau cambuk ini akan mengukir garis jelek di wajah tampanmu. Dari mana asalmu?"')
      dialogues.push('Sun Jiao: "Cola? Kaleng aneh ini... kamu benar-benar punya cadangan makanan bersih?"')
    } else if (!dialogues.length && isMale) {
      dialogues.push('Jiang Chen: (menelan ludah tegang) "Jiang Chen... Namaku Jiang Chen."')
      dialogues.push('Jiang Chen: "Jangan serang, di dalam ransel itu ada makanan dan minuman yang masih baru! Coba kamu periksa sendiri."')
      dialogues.push('Jiang Chen: (dalam hati menatap kota) "Dunia ini memang neraka... tapi bagi orang yang bisa bolak-balik membawa pasokan, ini adalah tambang emas tak ternilai!"')
    }

    return {
      name: c.name,
      role: c.role || 'Karakter',
      voiceArchetype,
      settings,
      dialogueText: dialogues.join('\n\n'),
    }
  })
})

const sfxList = [
  {
    shot: 1,
    event: 'Ambiance Ruang Hancur & Cahaya Pagi',
    prompt: 'Subtle howling post-apocalyptic morning wind through broken glass window, creaking wooden chair, soft dust motes settling, quiet tense room ambiance.',
  },
  {
    shot: 3,
    event: 'Langkah Sepatu Bot & Kokang Pistol Laser',
    prompt: 'Heavy tactical combat boots stomping on broken glass and debris, sharp sci-fi laser pistol cocking hum, leather whip rustling menacingly.',
  },
  {
    shot: 4,
    event: 'Gesekan Cambuk di Pipi Jiang Chen',
    prompt: 'Close-up tactile leather whip gently scraping against human skin, nervous rapid breathing, subtle swallow sound.',
  },
  {
    shot: 7,
    event: 'Kaleng Cola Menggelinding di Lantai Semen',
    prompt: 'Hollow aluminum soda can bouncing and rolling on dusty concrete floor, metallic clinking with small gravel particles, sudden silence.',
  },
  {
    shot: 9,
    event: 'Tebasan Belati Memotong Tali',
    prompt: 'Sharp combat knife slicing through thick taut hemp rope with two crisp swift cuts, rope snaps, fabric rustling as a man quickly stands up, heavy backpack zipper opening.',
  },
  {
    shot: 10,
    event: 'Ending Cliffhanger - Reruntuhan Kota Wanghai',
    prompt: 'Vast desolate post-apocalyptic wasteland wind howling across ruined skyscrapers, distant eerie zombie guttural groans, echoing metallic stress noises.',
  },
]

const bgmTrackSpecs = [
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

async function copyText(text, label = 'Teks') {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${label} berhasil disalin ke clipboard!`)
  } catch {
    toast.error('Gagal menyalin ke clipboard.')
  }
}

async function copyAllAudioPrompts() {
  const parts = []
  parts.push('# AUDIO PRODUCTION SPECIFICATION (ELEVENLABS TTS, SFX & SUNO BGM)\n')
  parts.push('## A. VOICEOVER & TTS DIALOGUES')
  audioVoiceSpecs.value.forEach(v => {
    parts.push(`### @${v.name} (${v.role})`)
    parts.push(`- Setting: ${v.settings}`)
    parts.push(`- Dialog:\n${v.dialogueText}\n`)
  })

  parts.push('## B. SOUND EFFECTS (ELEVENLABS SFX)')
  sfxList.forEach(s => {
    parts.push(`- Shot #${s.shot} (${s.event}): ${s.prompt}`)
  })

  parts.push('\n## C. SOUNDTRACK (SUNO / UDIO)')
  bgmTrackSpecs.forEach(b => {
    parts.push(`- ${b.title} [${b.tempo}]: ${b.prompt}`)
  })

  try {
    await navigator.clipboard.writeText(parts.join('\n'))
    copiedAll.value = true
    toast.success('Seluruh Prompt Audio (TTS, SFX, BGM) disalin ke clipboard!')
    setTimeout(() => { copiedAll.value = false }, 3000)
  } catch {
    toast.error('Gagal menyalin teks.')
  }
}
</script>

<style scoped>
.audio-modal-overlay {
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

.audio-dialog {
  background: var(--bg-surface, #1e1e24);
  color: var(--text-base, #e5e7eb);
  width: 100%;
  max-width: 980px;
  height: 85vh;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.audio-modal-header {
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

.audio-icon-badge {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(139, 92, 246, 0.2);
  color: #a78bfa;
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

.audio-tabs-bar {
  display: flex;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding: 0 16px;
  gap: 8px;
}

.audio-tab-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: #9ca3af;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.audio-tab-btn:hover {
  color: #fff;
}

.audio-tab-btn.active {
  color: #a78bfa;
  border-bottom-color: #a78bfa;
  background: rgba(139, 92, 246, 0.08);
}

.tab-count {
  font-size: 10px;
  background: rgba(255, 255, 255, 0.1);
  padding: 1px 6px;
  border-radius: 10px;
}

.audio-modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
}

.pane-hint {
  font-size: 12px;
  color: #9ca3af;
  background: rgba(255, 255, 255, 0.04);
  padding: 10px 14px;
  border-radius: 6px;
  margin-bottom: 16px;
  border-left: 3px solid #8b5cf6;
}

.pane-hint .link {
  color: #a78bfa;
  text-decoration: underline;
}

.tts-grid {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.tts-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  padding: 14px;
}

.tts-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.tts-name {
  font-size: 15px;
  color: #fff;
}

.pill-tag {
  font-size: 10px;
  background: rgba(139, 92, 246, 0.2);
  color: #c4b5fd;
  padding: 2px 6px;
  border-radius: 4px;
  margin-left: 6px;
}

.tts-meta-row {
  font-size: 12px;
  margin-bottom: 6px;
  display: flex;
  gap: 6px;
}

.meta-label {
  color: #9ca3af;
  font-weight: 600;
}

.meta-text {
  color: #d1d5db;
}

.meta-code {
  color: #a78bfa;
  background: rgba(139, 92, 246, 0.1);
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 11px;
}

.tts-script-area {
  margin-top: 10px;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 6px;
  padding: 10px;
}

.script-header {
  font-size: 10px;
  text-transform: uppercase;
  color: #9ca3af;
  font-weight: 700;
  margin-bottom: 6px;
}

.script-code {
  font-size: 11.5px;
  color: #e5e7eb;
  white-space: pre-wrap;
  line-height: 1.5;
  margin: 0;
}

.sfx-ui-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.sfx-ui-table th {
  text-align: left;
  padding: 8px 12px;
  background: rgba(0, 0, 0, 0.2);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  color: #9ca3af;
  font-size: 11px;
}

.sfx-ui-table td {
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}

.sfx-prompt-td {
  color: #d1d5db;
  font-size: 11px;
}

.bgm-grid {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bgm-ui-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  padding: 14px;
}

.bgm-card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 8px;
}

.bgm-badge {
  font-size: 9px;
  background: rgba(139, 92, 246, 0.2);
  color: #c4b5fd;
  padding: 2px 6px;
  border-radius: 3px;
  font-weight: 700;
}

.bgm-title {
  font-size: 14px;
  color: #fff;
  margin: 4px 0 0 0;
}

.bgm-tempo-badge {
  font-size: 11px;
  color: #9ca3af;
}

.bgm-desc {
  font-size: 12px;
  color: #9ca3af;
  margin-bottom: 10px;
}

.bgm-prompt-box {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.06);
  padding: 8px 12px;
  border-radius: 6px;
  margin-bottom: 10px;
}

.bgm-prompt-label {
  font-size: 10px;
  color: #9ca3af;
  font-weight: 700;
  margin-bottom: 4px;
}

.bgm-prompt-text {
  font-size: 11.5px;
  color: #e5e7eb;
}
</style>
