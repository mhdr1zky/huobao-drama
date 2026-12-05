<template>
  <details class="video-disclosure" @toggle="opened = $event.currentTarget.open">
    <summary>{{ t('videoWorkspace.post.title') }}</summary>
    <div v-if="opened" class="post-panel">
      <p>{{ t('videoWorkspace.post.help') }}</p>
      <fieldset v-if="faces.length" :disabled="busy || running">
        <legend>{{ t('videoWorkspace.post.faceRefine') }}</legend>
        <label v-for="face in faces" :key="face.id">
          <input v-model="selectedFaces" type="checkbox" :value="face.id"
            :disabled="selectedFaces.length >= 2 && !selectedFaces.includes(face.id)" />
          {{ face.name }}
        </label>
      </fieldset>
      <label><input v-model="upscale" type="checkbox" :disabled="busy || running" /> DLSS 2×</label>
      <button class="btn btn-sm" type="button" :disabled="busy || running" @click="start">
        {{ t('videoWorkspace.post.start') }}
      </button>
      <p v-if="error" role="alert">{{ error }}</p>
      <ul v-if="jobs.length">
        <li v-for="job in jobs" :key="job.id">
          <span v-if="job.status === 'processing'" role="status">{{ job.stage }}</span>
          <span v-else-if="job.error">{{ job.error }}</span>
          <template v-else-if="job.video">
            <video v-if="previewId === job.id" controls playsinline :src="mediaUrl(job.video)" />
            <button class="btn btn-xs" type="button" :aria-expanded="previewId === job.id"
              @click="previewId = previewId === job.id ? undefined : job.id">
              {{ t('videoWorkspace.multi.reviewVideo') }}
            </button>
            <button v-if="!job.applied" class="btn btn-xs btn-primary" type="button" :disabled="busy || running" @click="apply(job.id)">
              {{ t('videoWorkspace.post.apply') }}
            </button>
            <span v-else>{{ t('videoWorkspace.post.applied') }}</span>
          </template>
        </li>
      </ul>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { settingsAPI, storyboardAPI, type ShotPostprocessJob } from '~/composables/useApi'

const props = defineProps<{
  shotId: number
  faces: { id: number; name: string }[]
  configId?: number
  managedVast: boolean
  mediaUrl: (path: string) => string
}>()
const emit = defineEmits<{ applied: [] }>()
const { t } = useI18n()
const opened = ref(false)
const busy = ref(false)
const error = ref('')
const upscale = ref(false)
const selectedFaces = ref<number[]>([])
const jobs = ref<ShotPostprocessJob[]>([])
const previewId = ref<number>()
const running = computed(() => jobs.value.some(job => job.status === 'processing'))
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false

async function refresh() {
  if (timer) clearTimeout(timer)
  try {
    jobs.value = await storyboardAPI.postprocessHistory(props.shotId)
    if (running.value && opened.value && !disposed) timer = setTimeout(refresh, 2500)
  } catch (cause) {
    if (!disposed) error.value = cause instanceof Error ? cause.message : String(cause)
  }
}

watch(opened, active => {
  if (active) void refresh()
  else if (timer) clearTimeout(timer)
})
onUnmounted(() => {
  disposed = true
  if (timer) clearTimeout(timer)
})

async function start() {
  busy.value = true
  error.value = ''
  try {
    const instance = props.managedVast && props.configId ? await settingsAPI.vastPodStatus(props.configId) : undefined
    await storyboardAPI.startPostprocess(props.shotId, {
      faceIds: selectedFaces.value, upscale: upscale.value, configId: props.configId, vastInstanceId: instance?.instanceId,
    })
    await refresh()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally { busy.value = false }
}

async function apply(jobId: number) {
  busy.value = true
  error.value = ''
  try {
    await storyboardAPI.applyPostprocess(props.shotId, jobId)
    emit('applied')
    await refresh()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally { busy.value = false }
}
</script>

<style scoped>
.post-panel { display: grid; gap: 8px; padding: 8px 12px 12px; }
fieldset label { display: block; }
li { margin-block: 6px; }
video { display: block; max-width: 100%; max-height: 260px; }
</style>
