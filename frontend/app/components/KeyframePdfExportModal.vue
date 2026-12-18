<template>
  <Teleport to="body">
    <div v-if="open" class="pdf-modal-overlay" @click.self="emit('close')">
      <div class="pdf-dialog" role="dialog" aria-modal="true" aria-label="Ekspor PDF Keyframe untuk AI Chat">
        <header class="pdf-modal-header">
          <div>
            <h2>Ekspor PDF Keyframe (AI Chat Pack)</h2>
            <p>Satu PDF lengkap berisi referensi visual aset, denah, kontinuitas, dan prompt presisi untuk diunggah ke AI Chat lain.</p>
          </div>
          <button type="button" class="btn-icon" aria-label="Tutup" @click="emit('close')"><X :size="20" /></button>
        </header>

        <div class="pdf-export-controls">
          <div class="pdf-file-selectors">
            <label>Cakupan Shot
              <select v-model="scope" aria-label="Cakupan Shot">
                <option value="all">Semua Shot ({{ storyboards.length }} shot)</option>
                <option value="missing" :disabled="!missingShotsCount">Belum Ada Keyframe ({{ missingShotsCount }} shot)</option>
                <option v-if="selectedShot" value="selected">Shot Terpilih Saja (Shot #{{ selectedShotNum }})</option>
              </select>
            </label>
            <label>Mode Acuan Pembuka
              <select v-model="referenceMode" aria-label="Mode Acuan Pembuka">
                <option value="auto">Sesuai Pengaturan Per-Shot (Default)</option>
                <option value="character">Acuan Karakter Utama (Abaikan Frame Sebelumnya)</option>
              </select>
            </label>
          </div>

          <p class="pdf-help">
            Unggah file PDF ini ke AI Chat (ChatGPT, Gemini, dll.) lalu minta AI membuat gambar keyframe per shot sesuai prompt &amp; gambar acuan di dalamnya. Beri nama hasil gambar <code>shot_01.png</code>, <code>shot_02.png</code>, dst. agar otomatis cocok saat diimpor kembali.
          </p>

          <div class="pdf-export-options">
            <label><input v-model="opts.includeAssetCatalog" type="checkbox" /> Katalog Referensi Aset Lengkap</label>
            <label><input v-model="opts.includeShotRefThumbnails" type="checkbox" /> Thumbnail Acuan (Gambar 1..N) per Shot</label>
            <label><input v-model="opts.includeAssetDetails" type="checkbox" /> Deskripsi Detail Karakter/Lokasi/Properti</label>
          </div>

          <div class="pdf-actions">
            <button type="button" class="btn btn-sm" :disabled="!shotSpecs.length" @click="copyAiText">
              <Check v-if="copiedText" :size="14" /><Copy v-else :size="14" />
              {{ copiedText ? 'Tersalin!' : 'Salin Teks & Prompt AI' }}
            </button>
            <button type="button" class="btn btn-sm" :disabled="!shotSpecs.length" @click="downloadStandaloneHtml">
              <Download :size="14" /> Unduh HTML Cetak
            </button>
            <button type="button" class="btn btn-sm btn-primary" :disabled="printing || !shotSpecs.length" @click="triggerPrint">
              <Printer :size="14" /> {{ printing ? 'Menyiapkan...' : 'Cetak / Simpan PDF' }}
            </button>
          </div>
        </div>

        <div class="pdf-preview">
          <div v-if="!shotSpecs.length" class="kf-empty-preview">
            Tidak ada shot yang cocok dengan cakupan filter saat ini.
          </div>
          <article v-else ref="printableAreaRef" class="export-document kf-export-doc">
            <header>
              <p class="export-eyebrow">KEYFRAME GENERATION BRIEF · SELF-CONTAINED AI PACK</p>
              <h1>{{ dramaTitle || 'Drama' }}</h1>
              <p class="export-subtitle">Episode {{ episodeNumber }}<template v-if="episodeTitle"> - {{ episodeTitle }}</template></p>
              <dl class="export-meta">
                <div><dt>Aspect Ratio</dt><dd>{{ dramaAspectRatio }}</dd></div>
                <div><dt>Visual Style</dt><dd>{{ dramaStyleName || 'Cinematic' }}</dd></div>
                <div><dt>Total Shots</dt><dd>{{ shotSpecs.length }} shot</dd></div>
                <div><dt>Output Format</dt><dd>1 opening keyframe image per shot (shot_01.png, shot_02.png, ...)</dd></div>
              </dl>
            </header>

            <section class="export-section">
              <h2>01. Generation Rules for AI</h2>
              <ol>
                <li>Generate <strong>ONE</strong> cinematic opening keyframe image for each requested shot strictly in <strong>{{ dramaAspectRatio }}</strong> aspect ratio<template v-if="dramaStyleName"> and <strong>{{ dramaStyleName }}</strong> visual style</template>.</li>
                <li>Match every <code>Gambar N</code> reference listed in a shot prompt to the reference images embedded in that shot card and in Section 02 (Asset Catalog).</li>
                <li>Strictly preserve character facial identity, hairstyle, wardrobe, colors, room layout, props, lighting, and screen direction. Do not add unlisted elements, text, or watermarks.</li>
                <li>When a Blender layout (Denah Blender) is included, prioritize the exact actor positions, distances, facing directions, and camera framing shown, while applying character/location visual appearance from the asset sheets.</li>
                <li>Save or name each generated image using its suggested filename (e.g. <code>shot_01.png</code>) for seamless batch import.</li>
              </ol>
            </section>

            <section v-if="opts.includeAssetCatalog" class="export-section">
              <h2>02. Master Asset Reference Catalog</h2>
              <p v-if="!usedAssets.length" class="export-no-image">No bound assets found for the selected shots.</p>
              <article v-for="asset in usedAssets" :key="asset.id" class="export-asset kf-asset-card">
                <div class="export-asset-header">
                  <p class="export-asset-kind">{{ asset.kind }}</p>
                  <h3>{{ asset.id }} - {{ asset.name || 'Unnamed asset' }}</h3>
                </div>
                <div class="kf-asset-images" v-if="asset.faceImage || asset.image">
                  <figure v-if="asset.faceImage" class="kf-asset-fig">
                    <img :src="assetImageSrc(asset.faceImage)" :alt="`${asset.name} face portrait`" class="export-reference-image" />
                    <figcaption>Potret Wajah</figcaption>
                  </figure>
                  <figure v-if="asset.image" class="kf-asset-fig">
                    <img :src="assetImageSrc(asset.image)" :alt="`${asset.name} reference`" class="export-reference-image" />
                    <figcaption>{{ asset.faceImage ? 'Kostum & Proporsi' : 'Referensi Utama' }}</figcaption>
                  </figure>
                </div>
                <p v-else class="export-no-image">Reference image: not supplied.</p>
                <dl v-if="opts.includeAssetDetails && asset.fields.length">
                  <div v-for="entry in asset.fields" :key="entry.label" class="export-field export-field-compact">
                    <dt>{{ entry.label }}</dt><dd>{{ entry.value }}</dd>
                  </div>
                </dl>
              </article>
            </section>

            <section class="export-section">
              <h2>{{ opts.includeAssetCatalog ? '03.' : '02.' }} Shot-by-Shot Keyframe Prompts</h2>
              <article v-for="item in shotSpecs" :key="item.id" class="export-shot kf-shot-card">
                <div class="export-shot-heading">
                  <span class="export-time">Shot #{{ item.number }}</span>
                  <h3><template v-if="item.title">{{ item.title }}</template><template v-else>Opening Keyframe</template></h3>
                  <span class="kf-filename-tag">Output: <code>{{ item.fileName }}</code></span>
                </div>

                <dl class="kf-shot-meta">
                  <div v-if="item.location" class="export-field export-field-compact"><dt>Location / Time</dt><dd>{{ item.location }}</dd></div>
                  <div v-if="item.camera" class="export-field export-field-compact"><dt>Camera &amp; Mood</dt><dd>{{ item.camera }}</dd></div>
                </dl>

                <div v-if="opts.includeShotRefThumbnails && item.references.length" class="kf-ref-grid">
                  <figure v-for="(refItem, rIdx) in item.references" :key="`${item.id}-${rIdx}`" class="kf-ref-item">
                    <img :src="assetImageSrc(refItem.url)" :alt="`Gambar ${rIdx + 1}`" />
                    <figcaption><strong>Gambar {{ rIdx + 1 }}</strong> · {{ refItem.label }}</figcaption>
                  </figure>
                </div>

                <div class="kf-prompt-box">
                  <div class="kf-prompt-label">Exact Keyframe Prompt</div>
                  <pre class="kf-prompt-text">{{ item.prompt }}</pre>
                </div>
              </article>
            </section>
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
import { characterFaceReference } from '~/utils/shot-video-references.mjs'
import {
  buildShotKeyframePrompt,
  buildShotKeyframeReferences,
  keyframeBriefText,
  resolveShotAssets,
  shotFileSlug,
  shotNumberOf,
} from '~/utils/keyframe-brief.mjs'
import documentCss from '../utils/storyboard-document.css?raw'

const props = defineProps({
  open: { type: Boolean, default: false },
  dramaTitle: { type: String, default: '' },
  episodeNumber: { type: [Number, String], default: 1 },
  episodeTitle: { type: String, default: '' },
  dramaAspectRatio: { type: String, default: '9:16' },
  dramaStyleName: { type: String, default: '' },
  storyboards: { type: Array, default: () => [] },
  charactersList: { type: Array, default: () => [] },
  scenesList: { type: Array, default: () => [] },
  propsList: { type: Array, default: () => [] },
  selectedShotId: { type: [Number, String, null], default: null },
  keyframeFromCharacter: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])

const scope = ref('all')
const referenceMode = ref('auto')
const copiedText = ref(false)
const printing = ref(false)
const printableAreaRef = ref(null)
let copiedTimer
let printFrame

const opts = reactive({
  includeAssetCatalog: true,
  includeShotRefThumbnails: true,
  includeAssetDetails: true,
})

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    referenceMode.value = props.keyframeFromCharacter ? 'character' : 'auto'
    copiedText.value = false
  }
})

onBeforeUnmount(() => {
  clearTimeout(copiedTimer)
  printFrame?.remove()
})

const selectedShot = computed(() =>
  props.storyboards.find(sb => sb.id === props.selectedShotId) || null,
)
const selectedShotNum = computed(() => {
  if (!selectedShot.value) return 1
  const idx = props.storyboards.findIndex(sb => sb.id === selectedShot.value.id)
  return shotNumberOf(selectedShot.value, idx)
})
const missingShotsCount = computed(() =>
  props.storyboards.filter(sb => !(sb.first_frame_image || sb.firstFrameImage || sb.keyframe_review?.openingFrame)).length,
)

function assetImageSrc(raw) {
  if (!raw) return ''
  if (/^(https?:\/\/|data:image\/|blob:|\/)/i.test(raw)) return raw
  return `/${raw}`
}

const filteredShotsWithIndex = computed(() => {
  const list = props.storyboards.map((shot, index) => ({ shot, index }))
  if (scope.value === 'selected' && selectedShot.value) {
    return list.filter(item => item.shot.id === selectedShot.value.id)
  }
  if (scope.value === 'missing') {
    return list.filter(item => !(item.shot.first_frame_image || item.shot.firstFrameImage || item.shot.keyframe_review?.openingFrame))
  }
  return list
})

const shotSpecs = computed(() => {
  const useCharacterAnchor = referenceMode.value === 'character'
  return filteredShotsWithIndex.value.map(({ shot, index }) => {
    const previousShot = index > 0 ? props.storyboards[index - 1] : null
    const selection = resolveShotAssets(shot, {
      characters: props.charactersList,
      scenes: props.scenesList,
      props: props.propsList,
    })
    const references = buildShotKeyframeReferences({
      shot,
      previousShot,
      selection,
      keyframeFromCharacter: useCharacterAnchor,
      resolveUrl: assetImageSrc,
    })
    const number = shotNumberOf(shot, index)
    const location = [selection.scene?.location || shot.location, selection.scene?.time || shot.time].filter(Boolean).join(' · ')
    const camera = [shot.shot_type || shot.shotType, shot.angle, shot.atmosphere].filter(Boolean).join(' · ')
    const prompt = buildShotKeyframePrompt({
      shot,
      previousShot,
      scene: selection.scene,
      references,
      aspectRatio: props.dramaAspectRatio || '9:16',
      keyframeFromCharacter: useCharacterAnchor,
    })
    return {
      id: shot.id,
      number,
      title: (shot.title || '').trim(),
      fileName: shotFileSlug(number),
      location,
      camera,
      references,
      prompt,
      selection,
    }
  })
})

const usedAssets = computed(() => {
  const map = new Map()
  const addField = (arr, label, val) => {
    const text = val == null ? '' : String(val).trim()
    if (text) arr.push({ label, value: text })
  }
  for (const spec of shotSpecs.value) {
    const { scene, characters, props: shotProps } = spec.selection
    if (scene && !map.has(`SCENE-${scene.id}`)) {
      const fields = []
      addField(fields, 'Time', scene.time)
      addField(fields, 'Environment', scene.prompt || scene.description)
      addField(fields, 'Lighting', scene.lighting)
      map.set(`SCENE-${scene.id}`, {
        id: `SCENE-${scene.id}`,
        kind: 'Location',
        name: scene.location,
        image: scene.image_url || scene.imageUrl || '',
        faceImage: '',
        fields,
      })
    }
    for (const c of characters) {
      if (!map.has(`CHAR-${c.id}`)) {
        const fields = []
        addField(fields, 'Role', c.role)
        addField(fields, 'Appearance', c.appearance)
        addField(fields, 'Wardrobe', c.styling)
        addField(fields, 'Description', c.personality || c.description)
        map.set(`CHAR-${c.id}`, {
          id: `CHAR-${c.id}`,
          kind: 'Character',
          name: c.name,
          image: c.image_url || c.imageUrl || '',
          faceImage: characterFaceReference(c),
          fields,
        })
      }
    }
    for (const p of shotProps) {
      if (!map.has(`PROP-${p.id}`)) {
        const fields = []
        addField(fields, 'Type', p.type)
        addField(fields, 'Description', p.description || p.prompt)
        map.set(`PROP-${p.id}`, {
          id: `PROP-${p.id}`,
          kind: 'Prop',
          name: p.name,
          image: p.image_url || p.imageUrl || '',
          faceImage: '',
          fields,
        })
      }
    }
  }
  return [...map.values()]
})

const exportFileName = computed(() => {
  const base = `${props.dramaTitle || 'Drama'}_Ep${props.episodeNumber}`.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
  if (scope.value === 'selected' && selectedShot.value) return `Keyframe_${base}_Shot_${String(selectedShotNum.value).padStart(2, '0')}`
  return `Keyframe_${base}`
})

async function copyAiText() {
  try {
    const text = keyframeBriefText({
      dramaTitle: props.dramaTitle,
      episodeNumber: props.episodeNumber,
      episodeTitle: props.episodeTitle,
      aspectRatio: props.dramaAspectRatio || '9:16',
      styleName: props.dramaStyleName,
      assets: usedAssets.value.map(a => ({
        ...a,
        summary: a.fields.map(f => `${f.label}: ${f.value}`).join(' | '),
      })),
      shotSpecs: shotSpecs.value,
    })
    await writeClipboardText(text)
    copiedText.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copiedText.value = false }, 2500)
    toast.success('Teks & prompt keyframe disalin.')
  } catch {
    toast.error('Gagal menyalin teks. Periksa izin clipboard browser.')
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
}

const extraPrintCss = `
.kf-export-doc .kf-asset-images { display: flex; flex-wrap: wrap; gap: 10pt; margin: 7pt 0; }
.kf-export-doc .kf-asset-fig { margin: 0; border: .6pt solid #cbd5df; padding: 4pt; background: #f8fafc; break-inside: avoid; }
.kf-export-doc .kf-asset-fig img { display: block; max-width: 42mm; max-height: 46mm; width: auto; height: auto; object-fit: contain; margin: 0 auto; }
.kf-export-doc .kf-asset-fig figcaption { font-size: 8pt; color: #334b62; text-align: center; margin-top: 3pt; font-weight: 700; }
.kf-export-doc .kf-shot-card { margin: 12pt 0 16pt; padding-top: 10pt; border-top: 1pt solid #cbd5df; }
.kf-export-doc .kf-filename-tag { font-size: 8.5pt; color: #254a72; background: #eef4fa; padding: 1pt 5pt; border-radius: 3pt; }
.kf-export-doc .kf-shot-meta { margin-bottom: 6pt; }
.kf-export-doc .kf-ref-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(36mm, 1fr)); gap: 6pt; margin: 6pt 0 8pt; }
.kf-export-doc .kf-ref-item { margin: 0; border: .6pt solid #cbd5df; padding: 4pt; background: #f8fafc; break-inside: avoid; }
.kf-export-doc .kf-ref-item img { display: block; width: 100%; max-height: 30mm; object-fit: contain; background: #fff; }
.kf-export-doc .kf-ref-item figcaption { font-size: 7.5pt; line-height: 1.3; color: #334b62; margin-top: 3pt; }
.kf-export-doc .kf-prompt-box { border: .8pt solid #94a9bf; border-left: 3pt solid #254a72; background: #f8fafc; padding: 7pt 9pt; break-inside: avoid; }
.kf-export-doc .kf-prompt-label { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #254a72; margin-bottom: 4pt; }
.kf-export-doc .kf-prompt-text { margin: 0; white-space: pre-wrap; font: 9pt/1.45 Consolas, "Courier New", monospace; color: #182431; }
`

function documentHtml() {
  const clone = printableAreaRef.value.cloneNode(true)
  clone.querySelectorAll('img').forEach(img => {
    img.src = new URL(img.getAttribute('src'), window.location.href).href
  })
  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(exportFileName.value)}</title><style>${documentCss}\n${extraPrintCss}\n@page { size: A4; margin: 14mm 15mm 16mm; @bottom-right { content: counter(page); font: 9pt Arial; color: #526276; } }</style></head><body>${clone.outerHTML}</body></html>`
}

async function triggerPrint() {
  if (!printableAreaRef.value || printing.value) return
  printing.value = true
  let timeout
  try {
    printFrame?.remove()
    printFrame = document.createElement('iframe')
    printFrame.id = 'keyframe-pdf-print-iframe'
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
  } catch {
    toast.error('Gagal membuka cetak. Gunakan Unduh HTML Cetak lalu cetak file tersebut.')
  } finally {
    clearTimeout(timeout)
    printing.value = false
  }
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

<style scoped>
.pdf-modal-overlay { position: fixed; inset: 0; z-index: 1200; background: rgba(15, 23, 42, .62); display: grid; place-items: center; padding: 16px; }
.pdf-dialog { width: min(1040px, 100%); max-height: 92vh; background: var(--surface, #fff); color: var(--text-1, #182431); border: 1px solid var(--surface-outline, #d5dee8); border-radius: var(--radius-lg, 12px); display: grid; grid-template-rows: auto auto minmax(0, 1fr); overflow: hidden; box-shadow: 0 24px 64px rgba(0, 0, 0, .28); }
.pdf-modal-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--surface-outline, #d5dee8); }
.pdf-modal-header h2 { margin: 0; font-size: 16px; }
.pdf-modal-header p { margin: 2px 0 0; font-size: 12px; color: var(--text-2, #526276); }
.pdf-export-controls { display: grid; gap: 10px; padding: 12px 18px; border-bottom: 1px solid var(--surface-outline, #d5dee8); background: var(--surface-raised, #f8fafc); }
.pdf-file-selectors { display: flex; flex-wrap: wrap; gap: 12px; }
.pdf-file-selectors label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; min-width: 220px; }
.pdf-file-selectors select { padding: 6px 8px; border-radius: 6px; border: 1px solid var(--surface-outline, #cbd5df); background: var(--surface, #fff); color: var(--text-1, #182431); font-size: 13px; }
.pdf-help { margin: 0; font-size: 12px; color: var(--text-2, #526276); }
.pdf-export-options { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12.5px; }
.pdf-export-options label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.pdf-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.pdf-preview { overflow: auto; padding: 18px; background: #e8eef5; }
.kf-empty-preview { padding: 40px 20px; text-align: center; color: #526276; background: #fff; border-radius: 8px; }
.kf-export-doc .kf-asset-images { display: flex; flex-wrap: wrap; gap: 10pt; margin: 7pt 0; }
.kf-export-doc .kf-asset-fig { margin: 0; border: .6pt solid #cbd5df; padding: 4pt; background: #f8fafc; }
.kf-export-doc .kf-asset-fig img { display: block; max-width: 42mm; max-height: 46mm; width: auto; height: auto; object-fit: contain; margin: 0 auto; }
.kf-export-doc .kf-asset-fig figcaption { font-size: 8pt; color: #334b62; text-align: center; margin-top: 3pt; font-weight: 700; }
.kf-export-doc .kf-shot-card { margin: 12pt 0 16pt; padding-top: 10pt; border-top: 1pt solid #cbd5df; }
.kf-export-doc .kf-filename-tag { font-size: 8.5pt; color: #254a72; background: #eef4fa; padding: 1pt 5pt; border-radius: 3pt; }
.kf-export-doc .kf-shot-meta { margin-bottom: 6pt; }
.kf-export-doc .kf-ref-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 8px; margin: 8px 0 10px; }
.kf-export-doc .kf-ref-item { margin: 0; border: 1px solid #cbd5df; padding: 5px; background: #f8fafc; border-radius: 4px; }
.kf-export-doc .kf-ref-item img { display: block; width: 100%; max-height: 110px; object-fit: contain; background: #fff; }
.kf-export-doc .kf-ref-item figcaption { font-size: 10.5px; line-height: 1.3; color: #334b62; margin-top: 4px; }
.kf-export-doc .kf-prompt-box { border: 1px solid #94a9bf; border-left: 4px solid #254a72; background: #f8fafc; padding: 10px 12px; border-radius: 4px; }
.kf-export-doc .kf-prompt-label { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #254a72; margin-bottom: 5px; }
.kf-export-doc .kf-prompt-text { margin: 0; white-space: pre-wrap; font: 12px/1.45 Consolas, "Courier New", monospace; color: #182431; }
</style>
