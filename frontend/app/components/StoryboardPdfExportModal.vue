<template>
  <Teleport to="body">
    <div v-if="open" class="pdf-modal-overlay" @click.self="emit('close')">
      <div class="pdf-dialog" role="dialog" aria-modal="true" aria-label="Ekspor referensi aset dan storyboard">
        <header class="pdf-modal-header">
          <div>
            <h2>Ekspor Referensi & Storyboard</h2>
            <p>Satu file storyboard = satu permintaan video, berisi urutan beberapa shot.</p>
          </div>
          <button type="button" class="btn-icon" aria-label="Tutup" @click="emit('close')"><X :size="20" /></button>
        </header>

        <div class="pdf-export-controls">
          <div class="pdf-file-selectors">
            <label>Batas durasi per file
              <select v-model.number="maxPartSeconds" aria-label="Batas durasi per file">
                <option v-for="seconds in [5, 10, 15, 30]" :key="seconds" :value="seconds">{{ seconds }} detik</option>
              </select>
            </label>
            <label>File yang dipratinjau / diekspor
              <select v-model="selectedDocument" aria-label="File yang diekspor">
                <option value="assets">Referensi Aset (karakter, lokasi, properti)</option>
                <option v-for="part in storyboardParts" :key="part.number" :value="String(part.number)">
                  Bagian {{ part.number }}/{{ storyboardParts.length }} · {{ formatSeconds(part.start) }}-{{ formatSeconds(part.end) }}s · {{ formatSeconds(part.duration) }} detik
                </option>
              </select>
            </label>
          </div>
          <p class="pdf-help">Pilih dan simpan setiap file terpisah. Batas 30 detik menghasilkan rentang 0-30s, 30-60s, dan seterusnya. Gambar referensi diunggah melalui input referensi generator.</p>
          <div class="pdf-export-options">
            <template v-if="isAssetDocument">
              <label><input v-model="opts.includeCharacterSheets" type="checkbox" /> Karakter</label>
              <label><input v-model="opts.includeSceneSheets" type="checkbox" /> Lokasi</label>
              <label><input v-model="opts.includePropSheets" type="checkbox" /> Properti</label>
            </template>
            <template v-else>
              <label><input v-model="opts.includeVideoPrompts" type="checkbox" :disabled="audioMode === 'native'" /> Gunakan prompt video</label>
              <label><input v-model="opts.includeDialogue" type="checkbox" :disabled="audioMode === 'native'" /> Dialog sumber</label>
              <label><input v-model="opts.includeImagePrompts" type="checkbox" /> Prompt keyframe (opsional)</label>
              <label v-if="audioMode !== 'native'"><input v-model="opts.includeAudioSpecs" type="checkbox" /> Detail audio (opsional)</label>
              <label v-if="isLastPart"><input v-model="opts.includeEpisodeAnchor" type="checkbox" /> Kontinuitas episode berikutnya</label>
            </template>
          </div>
          <p v-if="brief?.reviewRequired" class="pdf-review-notice">Ada dialog pada shot yang melewati batas file. Alokasi kata per fragmen perlu ditinjau; PDF menandainya sebagai <strong>Unassigned source dialogue</strong> agar seluruh dialog tidak diulang.</p>
          <div class="pdf-actions">
            <button v-if="!isAssetDocument" type="button" class="btn btn-sm" @click="copyPartPrompt"><Copy :size="14" /> Salin Prompt Bagian ({{ formatSeconds(activePart?.duration || 0) }}s)</button>
            <button type="button" class="btn btn-sm" @click="copyAiText"><Check v-if="copiedText" :size="14" /><Copy v-else :size="14" /> {{ copiedText ? 'Tersalin!' : 'Salin Teks AI' }}</button>
            <button type="button" class="btn btn-sm" @click="downloadStandaloneHtml"><Download :size="14" /> Unduh HTML Cetak</button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="printing" @click="triggerPrint"><Printer :size="14" /> {{ printing ? 'Menyiapkan...' : 'Cetak / Simpan PDF Terpilih' }}</button>
          </div>
        </div>

        <div class="pdf-preview">
          <article ref="printableAreaRef" class="export-document">
            <template v-if="isAssetDocument">
              <header>
                <p class="export-eyebrow">ASSET REFERENCE SHEET</p>
                <h1>{{ dramaTitle || 'Drama' }}</h1>
                <p class="export-subtitle">Episode {{ episodeNumber }}<template v-if="episodeTitle"> - {{ episodeTitle }}</template></p>
                <dl class="export-meta export-meta-wide">
                  <div><dt>File</dt><dd>{{ assetFileName }}.pdf</dd></div>
                  <div><dt>Purpose</dt><dd>Shared character, location and prop references for all storyboard parts.</dd></div>
                </dl>
              </header>
              <section class="export-section">
                <h2>01. Reference rules</h2>
                <p>Match the asset IDs in each storyboard to this sheet and the uploaded reference images. Keep identities, wardrobe, colors, shapes and voice directions consistent. These are references, not additional scenes to generate.</p>
              </section>
              <section class="export-section">
                <h2>02. Asset catalog</h2>
                <p v-if="!visibleAssets.length">No assets selected or available.</p>
                <article v-for="asset in visibleAssets" :key="asset.id" class="export-asset" :class="{ 'export-asset-with-image': asset.image }">
                  <div class="export-asset-header">
                    <p class="export-asset-kind">{{ asset.kind }}</p>
                    <h3>{{ asset.id }} - {{ asset.name || 'Unnamed asset' }}</h3>
                  </div>
                  <img v-if="asset.image" :src="assetImageSrc(asset.image)" :alt="`${asset.id} reference image`" class="export-reference-image" />
                  <p v-else class="export-no-image">Reference image: not supplied.</p>
                  <dl>
                    <div v-for="entry in asset.fields.filter(f => audioMode !== 'native' || f.label !== 'Voice ID')" :key="entry.label" class="export-field"><dt>{{ entry.label }}</dt><dd>{{ entry.value }}</dd></div>
                  </dl>
                </article>
              </section>
            </template>

            <template v-else-if="brief">
              <header>
                <p class="export-eyebrow">VIDEO GENERATION BRIEF</p>
                <h1>{{ brief.title }}</h1>
                <p class="export-subtitle">{{ brief.subtitle }}</p>
                <dl class="export-meta"><div v-for="entry in brief.metadata" :key="entry.label"><dt>{{ entry.label }}</dt><dd>{{ entry.value }}</dd></div></dl>
              </header>
              <section class="export-section">
                <h2>01. Output instructions</h2>
                <ol><li v-for="rule in brief.rules" :key="rule">{{ rule }}</li></ol>
              </section>
              <section class="export-section">
                <h2>02. Asset references</h2>
                <p v-if="!brief.references.length">No bound assets. Confirm the references before generation.</p>
                <p v-else class="export-reference">{{ brief.references.map(asset => `${asset.id}: ${asset.name}`).join(' | ') }}</p>
              </section>
              <section class="export-section">
                <h2>03. Shot timeline (local video time)</h2>
                <article v-for="(shot, index) in brief.shots" :key="index" class="export-shot" :class="{ 'export-shot-short': shortShot(shot) }">
                  <div class="export-shot-heading"><span class="export-time">{{ shot.timing }}</span><h3>Shot {{ shot.number }}<template v-if="shot.title"> - {{ shot.title }}</template></h3><span>({{ shot.duration }})</span></div>
                  <dl><div v-for="entry in shot.fields" :key="entry.label" class="export-field" :class="{ 'export-field-compact': compactFields.includes(entry.label) }"><dt>{{ entry.label }}</dt><dd>{{ entry.value }}</dd></div></dl>
                </article>
              </section>
              <section class="export-section export-continuity">
                <h2>04. Continuity</h2>
                <dl><div v-for="entry in brief.continuity" :key="entry.label" class="export-field"><dt>{{ entry.label }}</dt><dd>{{ entry.value }}</dd></div></dl>
              </section>
            </template>
          </article>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Check, Copy, Download, Printer, X } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { writeClipboardText } from '~/utils/clipboard'
import { splitStoryboard, formatSeconds } from '../../../shared/storyboard-export.mjs'
import { assetCatalog, storyboardBrief, briefText } from '../../../shared/storyboard-brief.mjs'
import documentCss from '../utils/storyboard-document.css?raw'

const props = defineProps({
  open: { type: Boolean, default: false },
  dramaTitle: { type: String, default: '' },
  episodeNumber: { type: [Number, String], default: 1 },
  episodeTitle: { type: String, default: '' },
  dramaAspectRatio: { type: String, default: '16:9' },
  dramaStyleName: { type: String, default: '' },
  videoModelName: { type: String, default: '' },
  audioMode: { type: String, default: 'separate' },
  contentLanguage: { type: String, default: 'id' },
  storyboards: { type: Array, default: () => [] },
  charactersList: { type: Array, default: () => [] },
  scenesList: { type: Array, default: () => [] },
  propsList: { type: Array, default: () => [] },
})
const emit = defineEmits(['close'])
const compactFields = ['Assets', 'Source interval', 'Camera', 'Location / time', 'Atmosphere', 'Speech', 'SFX', 'Music']
const maxPartSeconds = ref(30)
const selectedDocument = ref('assets')
const copiedText = ref(false)
const printing = ref(false)
const printableAreaRef = ref(null)
let copiedTimer
let printFrame
const opts = reactive({ includeCharacterSheets: true, includeSceneSheets: true, includePropSheets: true, includeVideoPrompts: true, includeDialogue: true, includeImagePrompts: false, includeAudioSpecs: false, includeEpisodeAnchor: true })
const storyboardParts = computed(() => splitStoryboard(props.storyboards, maxPartSeconds.value))
const isAssetDocument = computed(() => selectedDocument.value === 'assets')
const activePart = computed(() => isAssetDocument.value ? null : storyboardParts.value[Number(selectedDocument.value) - 1] || null)
const isLastPart = computed(() => !!activePart.value && activePart.value.number === storyboardParts.value.length)
const catalog = computed(() => assetCatalog(props))
const visibleAssets = computed(() => catalog.value.filter(a => ({ Character: opts.includeCharacterSheets, Location: opts.includeSceneSheets, Prop: opts.includePropSheets })[a.kind]))
const fileBase = computed(() => `${props.dramaTitle || 'Drama'}_Ep${props.episodeNumber}`.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_'))
const assetFileName = computed(() => `Referensi_Aset_${fileBase.value}`)
function partFileName(part) { return `Storyboard_${fileBase.value}_Bagian_${String(part.number).padStart(2, '0')}_${formatSeconds(part.start)}-${formatSeconds(part.end)}s` }
const exportFileName = computed(() => activePart.value ? partFileName(activePart.value) : assetFileName.value)
const brief = computed(() => storyboardBrief({
  part: activePart.value, partCount: storyboardParts.value.length, catalog: catalog.value,
  dramaTitle: props.dramaTitle, episodeNumber: props.episodeNumber, episodeTitle: props.episodeTitle,
  aspectRatio: props.dramaAspectRatio, style: props.dramaStyleName, audioMode: props.audioMode, language: props.contentLanguage,
  assetFile: `${assetFileName.value}.pdf`,
  previousFile: activePart.value?.number > 1 ? `${partFileName(storyboardParts.value[activePart.value.number - 2])}.pdf` : '',
  nextFile: activePart.value && !isLastPart.value ? `${partFileName(storyboardParts.value[activePart.value.number])}.pdf` : '',
  ...opts,
}))

watch([maxPartSeconds, () => props.storyboards], () => { selectedDocument.value = 'assets' }, { deep: true })
watch(selectedDocument, () => { copiedText.value = false })
onBeforeUnmount(() => { clearTimeout(copiedTimer); printFrame?.remove() })

function assetImageSrc(raw) {
  if (/^(https?:\/\/|data:image\/|blob:|\/)/i.test(raw)) return raw
  return `/${raw}`
}
function shortShot(shot) { return shot.fields.length < 9 && shot.fields.reduce((length, entry) => length + entry.value.length, 0) < 700 }

function assetText() {
  return ['ASSET REFERENCE SHEET', props.dramaTitle || 'Drama', `Episode ${props.episodeNumber} - ${props.episodeTitle}`, `File: ${assetFileName.value}.pdf`,
    'Match these IDs to the storyboard and uploaded reference images. Preserve identities, wardrobe, locations, props and voices.',
    ...visibleAssets.value.flatMap(asset => [`\n${asset.id} - ${asset.name} (${asset.kind})`, ...asset.fields.filter(f => props.audioMode !== 'native' || f.label !== 'Voice ID').map(f => `${f.label}: ${f.value}`)]),
  ].join('\n')
}
async function copyAiText() {
  try {
    await writeClipboardText(isAssetDocument.value ? assetText() : briefText(brief.value))
    copiedText.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copiedText.value = false }, 2500)
    toast.success('Teks file terpilih disalin.')
  } catch { toast.error('Gagal menyalin teks. Periksa izin clipboard browser.') }
}
async function copyPartPrompt() {
  if (brief.value) await copyAiText()
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])) }
function documentHtml() {
  const clone = printableAreaRef.value.cloneNode(true)
  clone.querySelectorAll('img').forEach(img => { img.src = new URL(img.getAttribute('src'), window.location.href).href })
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(exportFileName.value)}</title><style>${documentCss}\n@page { size: A4; margin: 15mm 16mm 17mm; @bottom-right { content: counter(page); font: 9pt Arial; color: #526276; } }</style></head><body>${clone.outerHTML}</body></html>`
}
async function triggerPrint() {
  if (!printableAreaRef.value || printing.value) return
  printing.value = true
  let timeout
  try {
    printFrame?.remove()
    printFrame = document.createElement('iframe')
    printFrame.id = 'storyboard-pdf-print-iframe'
    printFrame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
    document.body.appendChild(printFrame)
    const doc = printFrame.contentDocument
    doc.open()
    doc.write(documentHtml())
    doc.close()
    await Promise.race([
      Promise.all([...Array.from(doc.images, img => img.decode().catch(() => {})), doc.fonts.ready]),
      new Promise(resolve => { timeout = setTimeout(resolve, 8000) }),
    ])
    printFrame.contentWindow.focus()
    printFrame.contentWindow.print()
  } catch { toast.error('Gagal membuka cetak. Gunakan Unduh HTML Cetak lalu cetak file tersebut.') }
  finally { clearTimeout(timeout); printing.value = false }
}
function downloadStandaloneHtml() {
  if (!printableAreaRef.value) return
  const url = URL.createObjectURL(new Blob([documentHtml()], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${exportFileName.value}.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<style src="../utils/storyboard-document.css"></style>
<style scoped>
.pdf-modal-overlay { position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgb(0 0 0 / .7); }
.pdf-dialog { display: flex; flex-direction: column; width: min(1100px, 100%); height: 94vh; overflow: hidden; border-radius: 12px; border: 1px solid #4b5563; background: var(--bg-surface, #1e1e24); color: var(--text-base, #e5e7eb); }
.pdf-modal-header { display: flex; align-items: start; justify-content: space-between; gap: 12px; padding: 16px 20px; border-bottom: 1px solid #475569; }
.pdf-modal-header h2 { margin: 0; font-size: 17px; }
.pdf-modal-header p, .pdf-help { margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: #cbd5e1; }
.pdf-export-controls { padding: 12px 20px; max-height: 42vh; overflow: auto; flex-shrink: 0; border-bottom: 1px solid #475569; }
.pdf-file-selectors { display: flex; flex-wrap: wrap; gap: 12px 20px; }
.pdf-file-selectors label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; min-width: 0; }
.pdf-file-selectors select { padding: 7px; max-width: 100%; background: var(--bg-surface, #1e1e24); color: inherit; border: 1px solid #64748b; border-radius: 5px; }
.pdf-export-options, .pdf-actions { display: flex; flex-wrap: wrap; gap: 10px 14px; margin-top: 12px; }
.pdf-export-options label { display: flex; align-items: center; gap: 5px; font-size: 12px; }
.pdf-review-notice { border-left: 3px solid #d6a750; padding-left: 8px; font-size: 12px; line-height: 1.5; }
.pdf-preview { flex: 1; min-height: 0; overflow: auto; padding: 20px; background: #cbd5df; }
.pdf-actions .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 10px; cursor: pointer; }
@media (max-width: 640px) { .pdf-modal-overlay { padding: 4px; } .pdf-modal-header, .pdf-export-controls { padding: 12px; } .pdf-preview { padding: 8px; } .pdf-file-selectors label { width: 100%; } .pdf-preview :deep(.export-document) { padding: 6mm; } }
</style>
