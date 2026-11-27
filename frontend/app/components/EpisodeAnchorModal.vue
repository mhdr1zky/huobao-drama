<template>
  <Teleport to="body">
    <div v-if="open" class="overlay anchor-modal-overlay" @click.self="emit('close')">
      <div class="dialog anchor-dialog" role="dialog" aria-modal="true" aria-label="Jangkar Adegan Terakhir">
        <!-- Header Modal -->
        <div class="anchor-modal-header">
          <div class="header-info">
            <div class="anchor-icon-badge">
              <Anchor :size="20" />
            </div>
            <div>
              <h2 class="modal-title">Jangkar Adegan Terakhir (Episode Continuity Bridge)</h2>
              <p class="modal-subtitle">
                Mengunci keadaan akhir Episode {{ episodeNumber }} (Shot #{{ anchorData?.shotNumber }}) agar Episode {{ Number(episodeNumber) + 1 }} tersambung secara mulus tanpa diskontinuitas visual.
              </p>
            </div>
          </div>
          <div class="header-controls">
            <button type="button" class="btn btn-sm btn-primary" @click="copyContinuityPrompt">
              <Check v-if="copied" :size="14" class="text-success" />
              <Copy v-else :size="14" />
              {{ copied ? 'Prompt Tersalin!' : 'Salin Match-Cut Prompt Ep ' + (Number(episodeNumber) + 1) }}
            </button>
            <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
              <X :size="18" />
            </button>
          </div>
        </div>

        <div class="anchor-modal-body" v-if="anchorData">
          <!-- KARTU FRAME TERAKHIR -->
          <div class="anchor-card-frame">
            <div class="card-frame-header">
              <span class="badge-shot">ENDING SHOT #{{ anchorData.shotNumber }}</span>
              <strong class="shot-title">{{ anchorData.title }}</strong>
              <span class="loc-tag">📍 {{ anchorData.location }} · {{ anchorData.time }}</span>
            </div>

            <div class="frame-content-grid">
              <div class="col-state">
                <h4 class="subhead">Status Akhir di Detik Terakhir (Final Frame State Lock):</h4>
                <div class="state-item">
                  <span class="lbl">Aset / Karakter Hadir:</span>
                  <div class="val font-semibold text-primary">
                    {{ anchorData.characters.join(', ') || 'Karakter Utama' }}
                  </div>
                </div>

                <div class="state-item">
                  <span class="lbl">Keadaan Busana & Properti:</span>
                  <div class="val">{{ anchorData.propState }}</div>
                </div>

                <div class="state-item">
                  <span class="lbl">Kondisi Dramatis & Emosional:</span>
                  <div class="val">{{ anchorData.emotionalState }}</div>
                </div>

                <div class="state-item">
                  <span class="lbl">Aksi Visual Ending:</span>
                  <div class="val text-desc">{{ anchorData.visualAction }}</div>
                </div>
              </div>

              <div class="col-bridge">
                <h4 class="subhead">Jembatan Pembuka Episode {{ Number(episodeNumber) + 1 }} (Opening Hook):</h4>
                <div class="bridge-instruction-box">
                  <p class="bridge-desc">{{ anchorData.nextEpOpeningConcept }}</p>

                  <div class="prompt-box">
                    <div class="p-head">
                      <span>SEAMLESS MATCH-CUT PROMPT (EPISODE {{ Number(episodeNumber) + 1 }} OPENING):</span>
                      <button class="btn btn-xs" @click="copyContinuityPrompt">
                        <Copy :size="11" /> Salin
                      </button>
                    </div>
                    <pre class="p-code font-mono">{{ anchorData.continuityPrompt }}</pre>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="anchor-tip">
            <strong>💡 Tips Sutradara AI:</strong> Saat membuat naskah atau storyboard untuk <strong>Episode {{ Number(episodeNumber) + 1 }}</strong>, masukkan prompt match-cut di atas sebagai adegan pembuka (Shot #1) agar perpindahan antar-episode terasa seperti film layar lebar tanpa jeda canggung.
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed } from 'vue'
import { Anchor, X, Copy, Check } from 'lucide-vue-next'
import { toast } from 'vue-sonner'

const props = defineProps({
  open: { type: Boolean, default: false },
  episodeNumber: { type: [Number, String], default: 1 },
  storyboards: { type: Array, default: () => [] },
  charactersList: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])
const copied = ref(false)

const anchorData = computed(() => {
  if (!props.storyboards.length) return null
  const last = props.storyboards[props.storyboards.length - 1]
  const shotNum = last.storyboardNumber || last.shot_number || props.storyboards.length

  let chars = []
  if (Array.isArray(last.characters) && last.characters.length) {
    chars = last.characters.map(c => typeof c === 'string' ? c : (c.name || ''))
  } else {
    chars = props.charactersList.map(c => c.name)
  }

  const loc = last.location || 'Kota Wanghai - Jalanan'
  const tm = last.time || 'Siang Hari'

  return {
    shotNumber: shotNum,
    title: last.title || `Shot ${shotNum}`,
    location: loc,
    time: tm,
    characters: chars,
    visualAction: last.description || 'Kamera menyorot karakter dalam momen penting di akhir adegan.',
    emotionalState: last.atmosphere || 'Tegang, penuh ketidakpastian, dan rasa ingin tahu mendalam mengenai kelanjutan nasib.',
    propState: 'Ransel bertahan hidup dipanggul erat, senjata/belati terhunus siaga di tangan, busana sedikit terkoyak namun utuh.',
    nextEpOpeningConcept: `Membuka Episode ${Number(props.episodeNumber) + 1} tepat di detik setelah ending ini: kamera melakukan slow crane down atau aerial zoom dari langit berdebu ${loc}, menyorot pandangan punggung Jiang Chen dan Sun Jiao yang melangkah maju memasuki jalanan berbahaya.`,
    continuityPrompt: `Cinematic continuity match-cut from ruined city rooftop edge to street level in ${loc}, midday harsh sunlight, dusty post-apocalyptic atmosphere, seamless continuation from Episode ${props.episodeNumber} final frame, 4k photorealistic cinematic film still.`,
  }
})

async function copyContinuityPrompt() {
  if (!anchorData.value) return
  try {
    await navigator.clipboard.writeText(anchorData.value.continuityPrompt)
    copied.value = true
    toast.success('Prompt Kontinuitas Episode Selanjutnya disalin!')
    setTimeout(() => { copied.value = false }, 3000)
  } catch {
    toast.error('Gagal menyalin ke clipboard.')
  }
}
</script>

<style scoped>
.anchor-modal-overlay {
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

.anchor-dialog {
  background: var(--bg-surface, #1e1e24);
  color: var(--text-base, #e5e7eb);
  width: 100%;
  max-width: 900px;
  max-height: 85vh;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.anchor-modal-header {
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

.anchor-icon-badge {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(245, 158, 11, 0.2);
  color: #fbbf24;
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

.anchor-modal-body {
  padding: 20px;
  overflow-y: auto;
}

.anchor-card-frame {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(245, 158, 11, 0.25);
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 16px;
}

.card-frame-header {
  display: flex;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 10px;
  margin-bottom: 14px;
}

.badge-shot {
  background: #d97706;
  color: #fff;
  font-size: 10px;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 4px;
}

.shot-title {
  font-size: 15px;
  color: #fff;
}

.loc-tag {
  margin-left: auto;
  font-size: 11px;
  color: #9ca3af;
}

.frame-content-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}

.subhead {
  font-size: 12px;
  font-weight: 700;
  color: #fbbf24;
  margin-bottom: 10px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.state-item {
  margin-bottom: 10px;
}

.state-item .lbl {
  font-size: 10px;
  color: #9ca3af;
  text-transform: uppercase;
  font-weight: 700;
  display: block;
  margin-bottom: 2px;
}

.state-item .val {
  font-size: 12.5px;
  color: #e5e7eb;
  line-height: 1.4;
}

.bridge-instruction-box {
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(255, 255, 255, 0.06);
  padding: 12px;
  border-radius: 6px;
}

.bridge-desc {
  font-size: 12px;
  color: #d1d5db;
  line-height: 1.45;
  margin-bottom: 12px;
}

.prompt-box {
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid rgba(245, 158, 11, 0.2);
  padding: 8px 10px;
  border-radius: 4px;
}

.p-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 9px;
  font-weight: 800;
  color: #fbbf24;
  margin-bottom: 4px;
}

.p-code {
  font-size: 11px;
  color: #fef08a;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.4;
  margin: 0;
}

.anchor-tip {
  font-size: 12px;
  color: #d1d5db;
  background: rgba(59, 130, 246, 0.08);
  border-left: 3px solid #3b82f6;
  padding: 10px 14px;
  border-radius: 4px;
  line-height: 1.45;
}
</style>
