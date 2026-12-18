<template>
  <Teleport to="body">
    <div v-if="open" class="overlay prompt-modal-overlay" @click.self="emit('close')">
      <div class="dialog prompt-dialog" role="dialog" aria-modal="true" aria-label="Prompt AI Chat">
        <div class="prompt-header">
          <div class="prompt-title-group">
            <div class="prompt-icon">
              <Sparkles :size="20" :stroke-width="1.8" />
            </div>
            <div>
              <h2 class="prompt-title">Prompt Siap Pakai untuk AI Chat Gratisan</h2>
              <p class="prompt-subtitle">{{ currentTab === 'images' ? 'Gunakan AI Chat yang mendukung pembuatan gambar.' : 'Jalankan di ChatGPT, Claude, Gemini, atau DeepSeek tanpa perlu token API' }}</p>
            </div>
          </div>
          <button type="button" class="btn-icon" @click="emit('close')" aria-label="Tutup">
            <X :size="18" />
          </button>
        </div>

        <div class="prompt-nav">
          <button
            v-for="tab in availableTabs"
            :key="tab.key"
            type="button"
            :class="['prompt-tab-btn', { active: currentTab === tab.key }]"
            @click="currentTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>

        <div v-if="currentTab === 'images'" class="image-options">
          <select v-model="imageScope" aria-label="Pilih aset gambar">
            <option value="missing">Belum ada gambar ({{ missingImages.length }})</option>
            <option value="all">Semua aset ({{ imageBriefs.length }})</option>
            <option v-for="entry in imageBriefs" :key="imageKey(entry)" :value="imageKey(entry)">
              {{ imageLabel(entry) }} {{ hasImage(entry) ? '✓' : '' }}
            </option>
          </select>
          <span>Tempel di AI Chat, lalu unggah setiap gambar ke aset yang sesuai. Jika chat hanya membuat satu gambar, pilih aset satu per satu.</span>
        </div>
        <div v-else class="prompt-instructions">
          <div class="instruction-step">
            <span class="step-num">1</span>
            <span>Salin prompt lengkap di bawah ini</span>
          </div>
          <div class="instruction-step">
            <span class="step-num">2</span>
            <span>Tempel di ChatGPT / Claude / Gemini / DeepSeek</span>
          </div>
          <div class="instruction-step">
            <span class="step-num">3</span>
            <span>Salin hasilnya lalu gunakan tombol <strong>Impor</strong> di aplikasi</span>
          </div>
        </div>

        <div class="prompt-body">
          <div class="prompt-preview-wrap">
            <textarea
              class="prompt-textarea"
              readonly
              :value="fullPromptText"
              :placeholder="imageBriefs.length ? 'Semua gambar tersedia. Pilih Semua aset untuk melihat prompt.' : 'Tambahkan data aset terlebih dahulu.'"
              ref="textareaRef"
            ></textarea>
          </div>
        </div>

        <div class="prompt-footer">
          <div class="footer-meta">
            <span v-if="currentTab === 'images'">{{ selectedImages.length }} gambar · {{ fullPromptText.length }} karakter</span>
            <span v-else>Panjang teks sumber: <strong>{{ sourceTextLength }}</strong> karakter</span>
          </div>
          <div class="footer-actions">
            <button type="button" class="btn" @click="emit('close')">Tutup</button>
            <button type="button" class="btn btn-primary" :disabled="!fullPromptText" @click="copyPrompt">
              <Copy v-if="!copied" :size="15" />
              <Check v-else :size="15" />
              {{ copied ? 'Berhasil Disalin!' : 'Salin Prompt Lengkap' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { Sparkles, X, Copy, Check } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import { writerBrief } from '../../../shared/writer-id.mjs'
import { writeClipboardText } from '~/utils/clipboard'

const props = defineProps({
  videoLanguage: { type: String, default: 'Bahasa Indonesia' },
  open: { type: Boolean, default: false },
  audioMode: { type: String, default: 'separate' },
  defaultType: { type: String, default: 'rewrite' }, // 'rewrite' | 'characters' | 'scenes' | 'props' | 'all' | 'storyboards'
  rawContent: { type: String, default: '' },
  scriptContent: { type: String, default: '' },
  characters: { type: Array, default: () => [] },
  scenes: { type: Array, default: () => [] },
  propsList: { type: Array, default: () => [] },
  imageBriefs: { type: Array, default: () => [] },
  imageStyle: String,
  imageRatio: String,
})

const emit = defineEmits(['close'])

const currentTab = ref(props.defaultType || 'rewrite')
const copied = ref(false)
const textareaRef = ref(null)
const imageScope = ref('missing')
const imageKey = ({ kind, item }) => kind + '-' + item.id
const imageLabel = ({ kind, item }) => kind + ' #' + item.id + ' — ' + (item.location || item.name)
const hasImage = ({ item }) => Boolean(item.image_url || item.imageUrl)
const missingImages = computed(() => props.imageBriefs.filter(entry => !hasImage(entry)))
const selectedImages = computed(() => {
  if (imageScope.value === 'missing') return missingImages.value
  if (imageScope.value === 'all') return props.imageBriefs
  return props.imageBriefs.filter(entry => imageKey(entry) === imageScope.value)
})
watch([currentTab, imageScope], () => { copied.value = false })

watch(() => props.open, (val) => {
  if (val && props.defaultType) {
    imageScope.value = 'missing'
    currentTab.value = props.defaultType
  }
  copied.value = false
})

const availableTabs = [
  { key: 'rewrite', label: '1. Tulis Ulang Naskah' },
  { key: 'all', label: 'All-in-One (Semua Aset)' },
  { key: 'images', label: 'Gambar Aset' },
  { key: 'characters', label: 'Karakter Saja' },
  { key: 'scenes', label: 'Adegan Saja' },
  { key: 'props', label: 'Properti Kunci' },
  { key: 'storyboards', label: '🎬 Pemecahan Storyboard (Shots)' },
]

const sourceTextLength = computed(() => {
  if (currentTab.value === 'rewrite') {
    return (props.rawContent || props.scriptContent || '').trim().length
  }
  return (props.scriptContent || props.rawContent || '').trim().length
})

const fullPromptText = computed(() => {
  if (currentTab.value === 'images') {
    if (!selectedImages.value.length) return ''
    const direction = {
      Karakter: 'Tampilkan seluruh tubuh dengan siluet jelas dan latar studio netral. Pertahankan ciri wajah, kostum, dan aksesori. Untuk kelompok, tampilkan variasi anggota dalam satu komposisi.',
      Lokasi: 'Buat establishing shot tanpa tokoh. Perjelas tata ruang, kedalaman, arah cahaya dan posisi benda untuk kontinuitas adegan.',
      Properti: 'Tampilkan objek utuh dari sudut tiga perempat dengan detail bahan dan jejak pemakaian. Pertahankan jumlah benda dalam set. Gunakan latar sederhana tanpa orang.',
    }
    const blocks = selectedImages.value.map(entry => {
      const { kind, item } = entry
      const final = item.final_prompt || item.finalPrompt
      const details = [item.appearance, item.styling, item.time, item.lighting, item.description, item.prompt]
      return [imageLabel(entry), final || direction[kind], ...new Set(details.filter(Boolean))].join('\n')
    })
    return [
      'Buat ' + blocks.length + ' gambar referensi produksi. Hasilkan satu file gambar terpisah untuk setiap entri. Jangan gabungkan aset berbeda dalam kolase. Jangan cetak judul, ID, atau watermark pada gambar.',
      'Gaya visual: ' + props.imageStyle + '. Rasio: ' + props.imageRatio + '. Jaga konsistensi palet, bahan dan desain benda yang muncul di beberapa gambar. Utamakan instruksi prompt final jika tersedia.',
      'Jika ada batas jumlah gambar, kerjakan berurutan dan beri tahu ID terakhir yang selesai agar saya bisa meminta lanjut.',
      ...blocks,
    ].join('\n\n')
  }
  const raw = (props.rawContent || props.scriptContent || '').trim() || '[TEMPELKAN TEKS MENTAH DI SINI]'
  const script = (props.scriptContent || props.rawContent || '').trim() || '[TEMPELKAN NASKAH SKENARIO DI SINI]'

  if (currentTab.value === 'rewrite') {
    return `[SISTEM]
Anda adalah penulis skenario (screenwriter) profesional spesialis drama pendek. Tugas Anda adalah mengadaptasi dan menulis ulang teks novel/mentah berikut menjadi naskah drama (screenplay) terformat dalam ${props.videoLanguage}.

${props.videoLanguage === 'Bahasa Indonesia' ? writerBrief(props.audioMode) : ''}

[ATURAN PENULISAN SKENARIO]
1. Format Adegan WAJIB mengikuti struktur ini:
   ## S01 | INT/EXT · Lokasi | Waktu
   (Contoh: ## S01 | INT · Ruang Tamu Mewah | Malam atau ## S02 | EXT · Taman Kota | Pagi)
2. Deskripsi Aksi: Ditulis dalam paragraf alami tanpa istilah teknis kamera (jangan tulis 'Close-up', 'Pan', 'Tilt'). Fokus pada tindakan karakter, ekspresi, dan suasana visual.
3. Dialog Karakter WAJIB mengikuti format:
   Nama Karakter: "Ucapan"
   Letakkan ekspresi, intonasi, dan gerak dalam paragraf aksi tersendiri. Gunakan nama yang konsisten dan satu penutur per baris. Contoh:
   Rangga menahan amarah. Suaranya merendah.
   Rangga: "Bukankah sudah kubilang jangan pernah temui dia lagi?"
   Rangga (O.S.): "Tunggu."
4. Sesuaikan durasi dengan dialog, aksi, reaksi, dan jeda. Perjelas posisi awal tokoh, urutan gerak atau interaksi, serta keadaan akhir yang dibawa ke adegan berikutnya.
5. Pertahankan rangkaian peristiwa sampai akhir, identitas pembicara, urutan dialog, hubungan, dan waktu pengungkapan informasi. Tambah detail yang sesuai dengan kejadian dan latar sumber.
6. Hindari kata-kata vulgar, kekerasan ekstrem, atau istilah sensitif yang memicu sensor.
7. Seluruh output teks (deskripsi dan dialog) WAJIB menggunakan ${props.videoLanguage} yang natural dan ekspresif.
8. Jaga kontinuitas keadaan fisik selama cerita berlangsung, termasuk ikatan, posisi tubuh, luka, kostum, dan siapa yang memegang properti penting. Pertahankan keadaan terakhir selama dialog dan jeda. Tulis tindakan penyebab perubahan tepat saat terjadi sesuai urutan cerita sumber.
9. Tulis [SFX] pada baris tersendiri saat bunyi mulai, berubah, atau berhenti. Sebutkan sumber, pemicu, dan karakter bunyi. Pertahankan ambience ringan di bawah dialog dan hening yang disengaja. Simpan ucapan, narasi, dan musik di luar cue.
   Contoh: [SFX] Gerendel kuningan berdecit singkat saat gagang ditekan, lalu terdengar hujan tipis dari luar.
10. Pakai [BGM] saat motif instrumental masuk, berlanjut, atau berhenti pada perubahan alur. Tentukan warna instrumen dan intensitas jika membantu. Pertahankan musik pelan di bawah dialog dan sisakan ruang untuk momen yang sengaja tanpa musik.

[OUTPUT]
Keluarkan LANGSUNG naskah skenario lengkap dari awal sampai akhir tanpa teks pengantar, basa-basi, atau penutup.

[TEKS MENTAH / RAW NOVEL]
---
${raw}
---`
  }

  if (currentTab.value === 'characters') {
    return `[SISTEM]
Anda adalah asisten produksi drama. Analisis naskah skenario drama berikut, lalu ekstrak SEMUA karakter yang muncul atau berbicara dalam episode ini.

[PERSYARATAN FIELD]
Untuk setiap karakter, isi field berikut dalam ${props.videoLanguage}:
- name: Nama lengkap karakter (konsisten, tanpa gelar berlebihan).
- role: Peran karakter (misal: Protagonis, Antagonis, Sahabat, Ibu Kandung, Asisten).
- appearance: Deskripsi fisik terperinci (perkiraan usia, bentuk wajah, postur tubuh, aura, pembawaan diri yang mencerminkan kepribadian).
- styling: Gaya busana, riasan wajah, tatanan/warna rambut, dan aksesori khas.

[FORMAT OUTPUT]
Keluarkan HANYA JSON murni (Strict JSON) tanpa komentar, tanpa markdown tambahan di luar blok \`\`\`json. Format JSON:
{
  "characters": [
    {
      "name": "Nama Karakter",
      "role": "Peran",
      "appearance": "Deskripsi fisik visual mendalam",
      "styling": "Pakaian, tata rias, dan tatanan rambut"
    }
  ]
}

[NASKAH SKENARIO]
---
${script}
---`
  }

  if (currentTab.value === 'scenes') {
    return `[SISTEM]
Anda adalah penata artistik & asisten produksi visual. Analisis naskah skenario drama berikut, lalu ekstrak SEMUA lokasi/adegan (scenes) yang ada dalam episode ini.

[PERSYARATAN FIELD]
Untuk setiap adegan, isi field berikut dalam ${props.videoLanguage}:
- location: Nama lokasi yang jelas dan spesifik (misal: "Kafe Sudut Jalan", "Kamar Tidur Utama", "Lorong Rumah Sakit").
- time: Waktu/suasana kejadian (misal: "Pagi Cerah", "Malam Hujan", "Senja", "Siang Terik").
- prompt: Deskripsi visual mendalam untuk AI image generator (tata letak ruang, perabotan, palet warna, tekstur, atmosfer visual, arsitektur).
- lighting: Tata pencahayaan (misal: "Cahaya lembut matahari sore menembus jendela", "Lampu neon redup dramatis", "Pencahayaan terang ruangan bersih").

[FORMAT OUTPUT]
Keluarkan HANYA JSON murni (Strict JSON). Format JSON:
{
  "scenes": [
    {
      "location": "Nama Lokasi",
      "time": "Waktu",
      "prompt": "Deskripsi visual lingkungan untuk generator gambar",
      "lighting": "Tata cahaya dan atmosfer"
    }
  ]
}

[NASKAH SKENARIO]
---
${script}
---`
  }

  if (currentTab.value === 'props') {
    return `[SISTEM]
Anda adalah manajer properti produksi film. Analisis naskah skenario drama berikut, lalu ekstrak HANYA properti kunci (key props).

[KRITERIA SELEKSI PROPERTI - KETAT]
Sebuah benda HANYA boleh diekstrak jika memenuhi DUA syarat mutlak ini:
1. Mendorong kelanjutan cerita: Benda tersebut menjadi pusat konflik, barang bukti, surat rahasia, senjata, pusaka keluarga, atau hadiah penentu.
2. Layak dibuatkan gambar aset tersendiri: Benda tersebut akan disorot kamera (close-up) atau muncul berulang kali.
* PENTING: Jangan ekstrak barang harian biasa (sendok, gelas, rokok, hp biasa jika sekadar dipegang) dan jangan ekstrak furnitur latar (kursi, meja, pintu). Umumnya hanya ada 0 sampai 3 properti kunci per episode. Jika tidak ada properti penting, kembalikan array kosong.

[PERSYARATAN FIELD]
- name: Nama properti (misal: "Cincin Zamrud Warisan", "Pisau Lipat Berukir", "Surat Wasiat Bernoda Darah").
- type: Tipe properti (misal: "Perhiasan", "Senjata", "Dokumen", "Elektronik Khusus").
- description: Deskripsi fisik visual murni (material/bahan, warna, dimensi/ukuran, detail ornamen, tanda aus atau retakan). JANGAN sebutkan fungsi cerita.

[FORMAT OUTPUT]
Keluarkan HANYA JSON murni (Strict JSON). Format JSON:
{
  "props": [
    {
      "name": "Nama Properti",
      "type": "Tipe",
      "description": "Deskripsi tampilan fisik benda secara detail"
    }
  ]
}

[NASKAH SKENARIO]
---
${script}
---`
  }

  if (currentTab.value === 'storyboards') {
    const charsList = (props.characters && props.characters.length)
      ? props.characters.map(c => `- ${c.name} (${c.role || 'Karakter'}): ${c.appearance || ''}; ${c.styling || ''}`).join('\n')
      : '(Belum ada karakter terdaftar — Anda dapat mengidentifikasi karakter dari naskah)'

    const scenesList = (props.scenes && props.scenes.length)
      ? props.scenes.map(s => `- ${s.location} (${s.time || 'Waktu'}): ${s.prompt || ''}`).join('\n')
      : '(Belum ada adegan terdaftar — Anda dapat mengidentifikasi lokasi dari header ## S01)'

    return `[SISTEM]
Anda adalah sutradara visual (Visual Director) dan pembuat Storyboard profesional untuk produksi drama pendek AI.
Tugas Anda adalah memecah naskah skenario drama berikut menjadi urutan SHOT / SEGMEN STORYBOARD yang siap diproduksi menjadi video visual.

[DAFTAR KARAKTER RESMI PROYEK]
${charsList}

[DAFTAR ADEGAN/LOKASI RESMI PROYEK]
${scenesList}

${props.audioMode === 'native' ? 'Video dengan audio bawaan. Beri waktu untuk pengucapan ' + props.videoLanguage + ' dan jeda. Jangan menambahkan ucapan pada shot hening.' : 'Audio terpisah. Pertahankan waktu Audio Induk jika tersedia. Jangan mengarang timestamp audio.'}

[ATURAN PEMECAHAN STORYBOARD - KETAT]
1. Pecah naskah mengikuti perubahan aksi dan reaksi dalam satu lokasi per shot. Sediakan waktu yang cukup untuk ucapan dan jeda.
2. Satu potongan kamera per shot. Pisahkan pergantian penutur. Jika pengguna meminta kamera khusus, samakan shot_type dan image_prompt lalu tambahkan baris "Kamera: ukuran shot dan arahan" di video_prompt. Arahan khusus mengalahkan aturan kamera bawaan berikut.
   Utamakan Medium Close-up setinggi mata dari dada ke atas, wajah penutur sekitar 35–45% tinggi gambar. Jaga mata dan bibir tajam, kamera stabil, dan latar lembut. Gunakan Close-up untuk emosi dan reaksi. Saat penutur berganti, gunakan sudut balik yang menjaga arah pandang.
3. Tentukan Sudut Kamera (angle): Eye-level, Low angle, High angle, Dutch angle.
4. Tentukan Pergerakan Kamera (movement): Static, Slow zoom in, Pan left, Pan right, Tracking shot, Tilt up, Tilt down.
5. Sebutkan karakter (characters) yang tampak dalam frame untuk setiap shot (cocokkan dengan nama karakter resmi).
6. Deskripsi (description): Jelaskan dalam ${props.videoLanguage} keadaan fisik saat shot dibuka, lalu aksi dan dialog sesuai urutan naskah. Nyatakan keadaan yang bertahan jika terlihat dan penting bagi cerita.
7. Suasana (atmosphere): Deskripsikan mood visual dan pencahayaan (misal: "Tegang, remang dengan sorotan lampu jalan", "Hangat bernuansa emas matahari sore").
8. Prompt Gambar (image_prompt): Tulis dalam ${props.videoLanguage} dan gambarkan keadaan pada frame pembuka.
9. Prompt Video (video_prompt): Tulis dalam ${props.videoLanguage}. Nyatakan keadaan awal, urutan aksi, dan keadaan akhir. Pertahankan nama aset, ID, dan penanda teknis.
10. Durasi (duration): Angka bulat detik yang memuat seluruh aksi, dialog, dan jeda shot.
11. Hasil visual (result): Catat keadaan fisik yang penting pada frame akhir. Cek setiap sambungan dalam aksi yang berlanjut. Pertahankan keadaan terakhir saat karakter atau properti muncul kembali setelah potongan ke subjek lain. Jika tali baru dipotong di shot berikutnya, simpul tetap utuh sepanjang shot sekarang.
12. Dialog (dialogue): Salin persis ucapan dari naskah tanpa arahan akting. Pertahankan (O.S.) dan label narator. Tulis satu giliran per baris dengan format Nama: "Ucapan". Isi string kosong untuk shot tanpa ucapan.
13. Efek suara (sound_effect): Pindahkan cue [SFX] ke detik terjadinya di shot. Jaga kesinambungan ambience antar-shot selama sumbernya masih terdengar. Untuk naskah tanpa cue, ambil bunyi dari aksi atau latar yang sudah jelas. Pisahkan dialog, narasi, dan musik. Gunakan SILENCE jika seluruh shot sengaja tanpa efek dan suara latar.
14. Musik (bgm_prompt): Pindahkan cue [BGM] sesuai alur dan waktu shot. Nyatakan bila motif masuk, berlanjut, atau memudar. Jaga musik di bawah dialog. Gunakan NO_MUSIC untuk shot yang sengaja tanpa musik.
15. Ikuti wajah, proporsi, gaya rambut, dan kostum terakhir yang ditetapkan untuk tokoh. Pakaian atau ekspresi bisa berubah sesuai naskah dengan nama dan identitas yang sama. Jaga bibir pendengar diam. Untuk ucapan tokoh di luar frame, gunakan Nama (O.S.): "Ucapan".
16. Sambungkan keadaan akhir ke awal shot berikutnya. Jaga arah layar, garis pandang, posisi properti, cahaya, dan bunyi latar. Saat ganti sudut, potong pada aksi atau reaksi yang sama dan mulai dari tahap gerakan terakhir. Jika sumber membuka episode dengan kelanjutan, sambung dari kondisi akhir yang diberikan.

[FORMAT OUTPUT]
Keluarkan HANYA JSON murni (Strict JSON) tanpa teks pendahuluan, tanpa penjelasan di luar blok json:
\`\`\`json
{
  "storyboards": [
    {
      "shot_number": 1,
      "title": "Judul Shot Singkat",
      "location": "Nama Lokasi",
      "time": "Waktu (misal: Malam)",
      "shot_type": "Medium Shot",
      "angle": "Eye-level",
      "movement": "Slow zoom in",
      "characters": ["Nama Karakter 1"],
      "description": "Deskripsi aksi visual shot dalam ${props.videoLanguage}",
      "dialogue": "",
      "sound_effect": "0–4 dtk: hujan tipis di luar; 1 dtk: gerendel berdecit saat gagang ditekan",
      "bgm_prompt": "NO_MUSIC",
      "result": "Keadaan fisik yang terlihat pada frame akhir",
      "atmosphere": "Suasana dan pencahayaan",
      "image_prompt": "Bingkai pembuka memperlihatkan ruang arsip yang remang.",
      "video_prompt": "Kamera perlahan mendekati laci yang terbuka.",
      "duration": 4
    }
  ]
}
\`\`\`

[NASKAH SKENARIO EPISODE]
---
${script}
---`
  }

  // 'all'
  return `[SISTEM]
Anda adalah asisten produksi drama AI. Analisis naskah skenario drama berikut, lalu ekstrak seluruh aset produksi: Karakter, Adegan, dan Properti Kunci sekaligus dalam SATU output JSON terstruktur.

[PANDUAN EKSTRAKSI]
1. Karakter (characters): Ekstrak semua tokoh yang berdialog atau bertindak nyata (name, role, appearance, styling).
2. Adegan (scenes): Ekstrak seluruh lokasi latar peristiwa (location, time, prompt visual ruangan/alam, lighting pencahayaan).
3. Properti Kunci (props): Ekstrak hanya benda penting pemicu cerita (0-3 benda) dengan kriteria ketat (name, type, description fisik). Jika tidak ada, biarkan array props kosong [].
4. Seluruh isi deskripsi ditulis dalam ${props.videoLanguage}.

[FORMAT OUTPUT]
Keluarkan HANYA JSON murni (Strict JSON) tanpa teks pendahuluan atau penutup:
{
  "characters": [
    {
      "name": "Nama Tokoh",
      "role": "Peran",
      "appearance": "Deskripsi fisik visual",
      "styling": "Pakaian, tata rias, rambut"
    }
  ],
  "scenes": [
    {
      "location": "Nama Tempat",
      "time": "Waktu",
      "prompt": "Deskripsi visual ruang dan suasana",
      "lighting": "Tata cahaya"
    }
  ],
  "props": [
    {
      "name": "Nama Benda",
      "type": "Tipe",
      "description": "Deskripsi fisik benda"
    }
  ]
}

[NASKAH SKENARIO]
---
${script}
---`
})

async function copyPrompt() {
  try {
    await writeClipboardText(fullPromptText.value)
    copied.value = true
    toast.success('Prompt berhasil disalin ke clipboard! Siap ditempel di AI Chat.')
    setTimeout(() => { copied.value = false }, 2500)
  } catch {
    if (textareaRef.value) {
      textareaRef.value.select()
      document.execCommand('copy')
      copied.value = true
      toast.success('Prompt berhasil disalin!')
      setTimeout(() => { copied.value = false }, 2500)
    } else {
      toast.error('Gagal menyalin, silakan blok dan salin manual.')
    }
  }
}
</script>

<style scoped>
.prompt-modal-overlay {
  z-index: 9999;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  position: fixed;
  inset: 0;
  backdrop-filter: blur(4px);
}
.prompt-dialog {
  width: 760px;
  max-width: calc(100vw - 32px);
  max-height: calc(100dvh - 24px);
  background: var(--bg-1, #1e1e24);
  border: 1px solid var(--border-color, #2e2e38);
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
}
.prompt-header {
  padding: 12px;
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-color, #2e2e38);
}
.prompt-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}
.prompt-icon {
  flex: 0 0 38px;
  height: 38px;
  border-radius: 8px;
  background: var(--accent-bg, rgba(99, 102, 241, 0.15));
  color: var(--accent, #6366f1);
  display: flex;
  align-items: center;
  justify-content: center;
}
.prompt-title {
  font-size: 15px;
  font-weight: 700;
  margin: 0;
  color: var(--text-0, #fff);
}
.prompt-subtitle {
  font-size: 12px;
  color: var(--text-2, #999);
  margin: 2px 0 0;
}
.image-options { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 20px; font-size: 12px; }
.image-options span { flex: 1 1 220px; }
.image-options select { max-width: 100%; padding: 8px; background: var(--bg-0, #141418); color: var(--text-1, white); border-radius: 6px; }
.prompt-nav {
  display: flex;
  gap: 6px;
  padding: 10px 20px;
  background: var(--bg-0, #141418);
  border-bottom: 1px solid var(--border-color, #2e2e38);
  overflow-x: auto;
}
.prompt-tab-btn {
  padding: 6px 14px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-2, #888);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;
}
.prompt-tab-btn:hover {
  color: var(--text-0, #fff);
  background: var(--bg-2, #25252d);
}
.prompt-tab-btn.active {
  color: var(--accent, #6366f1);
  background: var(--accent-bg, rgba(99, 102, 241, 0.15));
  border-color: var(--accent, #6366f1);
}
.prompt-instructions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
  gap: 6px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.02);
  border-bottom: 1px solid var(--border-color, #2e2e38);
}
.instruction-step {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--text-2, #aaa);
}
.step-num {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--bg-3, #333);
  color: var(--text-0, #fff);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  flex-shrink: 0;
}
.prompt-body {
  padding: 12px;
  flex: 1;
  min-height: 0;
  max-height: 400px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.prompt-preview-wrap {
  flex: 1;
  display: flex;
}
.prompt-textarea {
  width: 100%;
  height: 100%;
  min-height: 240px;
  resize: none;
  background: var(--bg-0, #121216);
  border: 1px solid var(--border-color, #2a2a34);
  border-radius: 8px;
  padding: 12px;
  color: var(--text-1, #ddd);
  font-family: monospace;
  font-size: 12px;
  line-height: 1.6;
}
.prompt-footer {
  padding: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--border-color, #2e2e38);
  background: var(--bg-0, #141418);
}
.footer-meta {
  font-size: 12px;
  color: var(--text-2, #888);
}
.footer-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

@media (min-width: 48rem) {
  .prompt-header, .prompt-body { padding: 16px 20px; }
  .prompt-instructions, .prompt-footer { padding: 12px 20px; }
}
</style>
