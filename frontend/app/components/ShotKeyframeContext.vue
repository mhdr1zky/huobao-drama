<template>
  <section class="keyframe-context">
    <h3>{{ title }}</h3>
    <p><strong>{{ t('common.scene') }}</strong> · {{ location || t('keyframes.noLocation') }}</p>
    <p v-if="camera"><strong>{{ t('keyframes.camera') }}</strong> · {{ camera }}</p>
    <p v-if="description" class="shot-description">{{ description }}</p>
    <div class="keyframe-dialogue">
      <strong>{{ t('keyframes.dialogue') }}</strong>
      <p v-if="review?.timelineStale" role="status">{{ t('keyframes.timelineStale') }}</p>
      <p v-else-if="review?.timeline" class="dim">
        {{ t('keyframes.episodeRange', { start: seconds(review.timeline.startMs / 1000), end: seconds(review.timeline.endMs / 1000) }) }}
      </p>
      <p v-else-if="timingError" role="status">{{ t('keyframes.timingError') }}</p>
      <p v-else-if="lines.length && !pending" class="dim">
        {{ t(localTiming?.length ? 'keyframes.shotRange' : 'keyframes.noTiming') }}
      </p>
      <p v-if="!lines.length" class="dim">{{ t('keyframes.silent') }}</p>
      <ul v-else>
        <li v-for="(line, index) in lines" :key="index">
          <span v-if="ranges[index]" class="turn-time">{{ seconds(ranges[index].startSec) }}–{{ seconds(ranges[index].endSec) }} s</span>
          <span>{{ line }}</span>
        </li>
      </ul>
      <audio v-if="audioUrl" :src="audioUrl" controls preload="none" />
    </div>

    <section class="keyframe-assets">
      <strong>{{ t('keyframes.assets') }}</strong>
      <p v-if="!boundAssets.length" class="dim">{{ t('keyframes.noAssets') }}</p>
      <ul v-else class="keyframe-asset-list">
        <li v-for="asset in boundAssets" :key="asset.key">
          <a v-if="asset.imageUrl" :href="asset.imageUrl" target="_blank" rel="noopener">
            <img :src="asset.imageUrl" :alt="asset.name" loading="lazy" />
          </a>
          <span><small class="dim">{{ asset.typeLabel }}</small><br />{{ asset.name }}<small v-if="!asset.imageUrl" class="dim"><br />{{ t('keyframes.noImage') }}</small></span>
        </li>
      </ul>
      <details v-if="assets.length">
        <summary>{{ t('keyframes.editAssets') }}</summary>
        <ul class="keyframe-bindings">
          <li v-for="asset in assets" :key="asset.key">
            <button type="button" class="btn btn-xs" :aria-pressed="asset.bound"
              :disabled="saving || asset.automatic" @click="emit('bind', asset)">
              {{ asset.typeLabel }} · {{ asset.name }}{{ asset.automatic ? ` · ${t('episode.ref.automatic')}` : '' }}
            </button>
          </li>
        </ul>
      </details>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { storyboardAPI, type DialogueTimingRange, type KeyframeReview } from '~/composables/useApi'

type Asset = { id: number; key: string; kind: string; typeLabel: string; name: string;
  imageUrl: string; bound: boolean; automatic: boolean }
const props = defineProps<{ shotId: number; title: string; location: string; camera: string; description: string;
  dialogue: string; audioUrl: string; review?: KeyframeReview; assets: Asset[]; saving: boolean }>()
const emit = defineEmits<{ bind: [asset: Asset] }>()
const { t, locale } = useI18n()
const formatter = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 3 }))
const seconds = (value: number) => formatter.value.format(value)
const lines = computed(() => props.dialogue.split(/\r?\n/).map(line => line.trim()).filter(Boolean))
const boundAssets = computed(() => props.assets.filter(asset => asset.bound))
const localTiming = ref<DialogueTimingRange[]>([])
const pending = ref(false)
const timingError = ref(false)
const ranges = computed(() => props.review?.timeline?.turns.map(turn => ({
  startSec: turn.startMs / 1000, endSec: turn.endMs / 1000,
})) ?? localTiming.value)

watch(() => [props.shotId, props.audioUrl, props.dialogue, props.review?.revision], async (_, __, onCleanup) => {
  localTiming.value = []
  pending.value = false
  timingError.value = false
  if (!props.audioUrl || !lines.value.length || props.review?.timeline || props.review?.timelineStale) return
  let current = true
  onCleanup(() => { current = false })
  pending.value = true
  try {
    const result = await storyboardAPI.dialogueTiming(props.shotId)
    if (current) localTiming.value = result.timing?.timings ?? []
  } catch {
    if (current) timingError.value = true
  } finally {
    if (current) pending.value = false
  }
}, { immediate: true })
</script>

<style scoped>
.keyframe-context { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--surface-outline); border-radius: var(--radius); }
.keyframe-context h3, .keyframe-context p { margin: 0; }
.shot-description { white-space: pre-wrap; overflow-wrap: anywhere; }
.keyframe-dialogue, .keyframe-assets { display: grid; gap: 6px; padding-top: 10px; border-top: 1px solid var(--surface-outline); }
.keyframe-dialogue ul, .keyframe-asset-list, .keyframe-bindings { list-style: none; margin: 0; padding: 0; }
.keyframe-dialogue li { display: flex; flex-wrap: wrap; gap: 4px 8px; padding-block: 3px; }
.turn-time { font-variant-numeric: tabular-nums; color: var(--text-2); }
.keyframe-dialogue audio { width: min(100%, 420px); }
.keyframe-asset-list, .keyframe-bindings { display: flex; flex-wrap: wrap; gap: 6px; }
.keyframe-asset-list li { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid var(--surface-outline); border-radius: var(--radius); }
.keyframe-asset-list img { width: 46px; height: 42px; object-fit: cover; display: block; border-radius: 4px; }
.keyframe-bindings { padding-top: 6px; }
.keyframe-bindings button[aria-pressed='true'] { border-color: var(--accent); }
summary { cursor: pointer; }
</style>
