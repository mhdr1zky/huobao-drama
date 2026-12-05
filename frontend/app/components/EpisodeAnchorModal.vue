<template>
  <Teleport to="body">
    <div v-if="open" class="overlay anchor-modal-overlay" @click.self="emit('close')">
      <div class="dialog anchor-dialog" role="dialog" aria-modal="true" aria-labelledby="scene-anchor-title">
        <div class="anchor-modal-header">
          <div class="header-info">
            <div class="anchor-icon-badge"><Anchor :size="20" /></div>
            <div>
              <h2 id="scene-anchor-title" class="modal-title">Frame Penutup Episode</h2>
              <p class="modal-subtitle">{{ status }}</p>
            </div>
          </div>
          <div class="header-controls">
            <button v-if="frameUrl" type="button" class="btn btn-sm btn-primary" @click="copyContinuityPrompt">
              <Copy :size="14" /> Salin catatan kontinuitas
            </button>
            <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
              <X :size="18" />
            </button>
          </div>
        </div>

        <div v-if="ending" class="anchor-modal-body">
          <figure class="anchor-card-frame">
            <img v-if="frameUrl && !imageFailed" :key="frameUrl" class="scene-anchor-image" :src="frameUrl" alt="Frame penutup episode" @error="imageFailed = true" />
            <div v-else class="frame-preview">
              <video
                v-if="videoUrl && !videoFailed"
                :key="videoUrl"
                :src="videoUrl"
                :class="{ 'preview-pending': !videoReady }"
                class="scene-anchor-image"
                preload="auto"
                muted
                playsinline
                aria-label="Pratinjau frame terakhir video shot penutup"
                @loadedmetadata="seekToEnding"
                @loadeddata="showVideoFrame"
                @seeked="showVideoFrame"
                @error="videoFailed = true"
              />
              <p v-if="!videoReady || videoFailed" class="preview-message" role="status">{{ previewMessage }}</p>
            </div>
            <figcaption class="card-frame-caption">
              <span class="badge-shot">Shot #{{ shotNumber }}</span>
              <strong>{{ ending.title }}</strong>
            </figcaption>
          </figure>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Anchor, X, Copy } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { writeClipboardText } from '~/utils/clipboard'

const props = defineProps({
  open: { type: Boolean, default: false },
  episodeNumber: { type: [Number, String], default: 1 },
  storyboards: { type: Array, default: () => [] },
  mediaUrl: { type: Function, required: true },
})

const emit = defineEmits(['close'])
const ending = computed(() => props.storyboards.at(-1))
const shotNumber = computed(() => ending.value?.storyboard_number ?? ending.value?.storyboardNumber)
const frameUrl = computed(() => props.mediaUrl(ending.value?.last_frame_image || ending.value?.lastFrameImage))
const videoUrl = computed(() => props.mediaUrl(
  ending.value?.video_url || ending.value?.videoUrl || ending.value?.composed_video_url || ending.value?.composedVideoUrl,
))
const imageFailed = ref(false)
const videoFailed = ref(false)
const videoReady = ref(false)

watch([() => props.open, frameUrl], () => { imageFailed.value = false })
watch([() => props.open, videoUrl, frameUrl], () => {
  videoReady.value = false
  videoFailed.value = false
})

const previewMessage = computed(() => {
  if (videoUrl.value && !videoFailed.value) return 'Memuat frame terakhir video…'
  if (imageFailed.value || videoFailed.value) return 'Frame penutup tidak dapat dimuat.'
  return 'Frame penutup tersedia setelah video shot terakhir dibuat.'
})

function seekToEnding(event) {
  const video = event.currentTarget
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    videoFailed.value = true
    return
  }
  video.currentTime = Math.max(0, video.duration - 0.05)
}

function showVideoFrame(event) {
  const video = event.currentTarget
  if (!video.seeking && Math.abs(video.duration - video.currentTime) <= 0.051) {
    videoReady.value = true
  }
}
const notes = computed(() => {
  const shot = ending.value
  if (!shot) return ''
  return [[shot.location, shot.time].filter(Boolean).join(' · '), shot.description, shot.atmosphere]
    .filter(Boolean).join('\n')
})
const status = computed(() => {
  if (!frameUrl.value) return 'Referensi visual untuk shot pembuka episode berikutnya.'
  const next = Number(props.episodeNumber) + 1
  switch (ending.value?.continuity_target_status) {
    case 'applied': return `Otomatis tersedia untuk shot pembuka Episode ${next}.`
    case 'manual': return `Jangkar tersimpan. Shot pembuka Episode ${next} memakai frame yang dipilih pengguna.`
    default: return `Jangkar tersimpan dan menunggu storyboard Episode ${next}.`
  }
})

async function copyContinuityPrompt() {
  try {
    await writeClipboardText([
      `Gunakan frame akhir Episode ${props.episodeNumber}, shot #${shotNumber.value}, sebagai referensi visual pembuka.`,
      notes.value,
    ].filter(Boolean).join('\n'))
    toast.success('Catatan kontinuitas disalin.')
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
  color: var(--text-0);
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
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
}

.header-controls {
  display: flex;
  gap: 8px;
  margin-left: auto;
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
  flex-shrink: 0;
  background: var(--accent-bg);
  color: var(--text-0);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-0);
  margin: 0;
}

.modal-subtitle {
  font-size: 13px;
  color: var(--text-2);
  margin: 2px 0 0 0;
}

.anchor-modal-body {
  padding: 20px;
  overflow-y: auto;
}

.scene-anchor-image {
  display: block;
  width: 100%;
  max-height: 60vh;
  object-fit: contain;
  background: #0b1018;
}

.anchor-card-frame {
  background: var(--surface-muted);
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}

.card-frame-caption {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--border);
}

.badge-shot {
  flex-shrink: 0;
  background: var(--accent-bg);
  color: var(--text-0);
  font-size: 12px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 4px;
}

.frame-preview {
  position: relative;
}

.preview-pending {
  position: absolute;
  visibility: hidden;
}

.preview-message {
  padding: 36px 16px;
  color: var(--text-2);
  text-align: center;
}
</style>
