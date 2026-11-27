# Rencana Modifikasi (`plan.md`) — Dukungan Bahasa Indonesia, AI Rewrite Multi-Bahasa, & Impor JSON Eksternal (Token Fallback)

> Dokumen ini disusun berdasarkan [aturanmodifproyeku.md](file:///c:/Users/Hades/Documents/lab/aturanmodifproyeku.md), arsitektur [context.md](file:///c:/Users/Hades/Documents/lab/huobao-drama/context.md), serta kebutuhan penanganan kehabisan token AI pada alur produksi drama.

---

## 1. Tujuan dan Ruang Lingkup

### Tujuan
1. **Dukungan Penuh Bahasa Indonesia (`id`)**: Menambahkan Bahasa Indonesia ke seluruh lapisan aplikasi (antarmuka UI, selector bahasa terpadu, pengaturan bahasa konten backend, instruksi sistem Agent, dan file skill/prompt).
2. **AI Rewrite Sesuai Bahasa yang Dipilih**: Memastikan proses AI Rewrite (penulisan ulang dari teks mentah/novel ke skenario drama) secara otomatis menghasilkan skenario dalam bahasa yang sedang dipilih oleh pengguna (misalnya Bahasa Indonesia, Inggris, Jepang, Korea, atau Mandarin), tanpa tercampur bahasa Mandarin bawaan.
3. **Mekanisme Fallback Saat Kehabisan Token (AI Chat Gratisan & Impor JSON)**:
   - Menyediakan fitur salin **Prompt Final** yang dirancang khusus untuk dijalankan bersama teks mentah/naskah di platform AI Chat gratis (seperti ChatGPT Free, Claude, Gemini Web, DeepSeek, dll.).
   - Menyediakan fitur **Impor JSON / Teks** pada tahap **AI Rewrite** dan **Asset Production** (Karakter, Adegan/Scene, dan Properti) sehingga pengguna dapat langsung menempelkan output dari AI Chat gratisan ke dalam aplikasi tanpa memerlukan token API berbayar.
   - Menjalankan logika validasi dan deduplikasi cerdas pada data yang diimpor (update/merge jika aset sudah ada di proyek, buat baru jika belum, dan hubungkan otomatis ke episode saat ini).

### Termasuk dalam Ruang Lingkup
- File locale Bahasa Indonesia lengkap (`frontend/app/locales/id.json`) mencakup semua string navigasi, studio, setting, error, dan toast.
- Penambahan opsi `'id'` ke dalam sistem i18n frontend (`i18n.ts`, `useUnifiedLanguage.ts`, `settings.vue`, `LocaleSwitcher.vue`).
- Penambahan `'id'` ke backend `CONTENT_LANGUAGES` (`app-settings.ts`) dan `LANGUAGE_NATIVE_NAMES` (`language.ts`).
- Pembuatan prompt dan skill Bahasa Indonesia di `backend/workspace/prompts/*.id.md` dan `backend/workspace/skills/**/*.id.md`.
- Perbaikan alur `doRewrite` di `episode.vue` dan handler `agent.ts` agar parameter bahasa dikirimkan secara eksplisit dan ditaati oleh LLM.
- Formulasi **Prompt Final** (AI Rewrite, Ekstraksi Karakter, Ekstraksi Adegan, Ekstraksi Properti, dan All-in-One).
- Modul backend service `asset-import.ts` dan endpoint `POST /api/v1/episodes/:id/import-assets`.
- Komponen UI: Modal Salin Prompt AI Chat (`AiChatPromptModal.vue`) dan Modal Impor JSON (`AssetImportModal.vue`).
- Integrasi tombol aksi di UI `episode.vue` pada tahap Rewrite dan tab Asset Production (Characters, Scenes, Props).
- Unit test otomatis untuk memastikan ketersediaan locale, integritas prompt, dan validitas impor JSON.

### Tidak Termasuk dalam Ruang Lingkup
- Mengubah skema database SQLite yang dapat merusak data lama (struktur tabel `characters`, `scenes`, `props`, `episodes` tetap dipertahankan).
- Menghapus atau merusak dukungan 4 bahasa yang sudah ada (`zh`, `en`, `ja`, `ko`).
- Mengubah alur video generation atau adapter vendor yang sudah berjalan.

---

## 2. Formulasi Prompt Final (Untuk Dijalankan Berbarengan Raw di AI Chat Gratisan)

Berikut adalah prompt final baku yang siap digunakan bersama teks mentah (*raw*) di AI Chat gratisan (ChatGPT, Claude, Gemini, DeepSeek):

### A. Prompt Final: AI Rewrite (Novel / Raw Text → Skenario Terformat)

```text
[SISTEM]
Anda adalah penulis skenario (screenwriter) profesional spesialis drama pendek. Tugas Anda adalah mengadaptasi dan menulis ulang teks novel/mentah berikut menjadi naskah drama (screenplay) terformat dalam BAHASA INDONESIA.

[ATURAN PENULISAN SKENARIO]
1. Format Adegan WAJIB mengikuti struktur ini:
   ## S编号 | 内景/外景 · Lokasi | Waktu
   (Contoh: ## S01 | INT · Ruang Tamu Mewah | Malam atau ## S02 | EXT · Taman Kota | Pagi)
2. Deskripsi Aksi: Ditulis dalam paragraf alami tanpa istilah teknis kamera (jangan tulis 'Close-up', 'Pan', 'Tilt'). Fokus pada tindakan karakter, ekspresi, dan suasana visual.
3. Dialog Karakter WAJIB mengikuti format:
   Nama Karakter: (kondisi emosi/ekspresi) Dialog yang diucapkan
   (Contoh: Rangga: (menatap tajam, menahan amarah) Bukankah sudah kubilang jangan pernah temui dia lagi?!)
4. Durasi per scene dirancang untuk 30-60 detik.
5. Pertahankan plot utama dan hubungan antar karakter, tetapi tingkatkan intensitas dramatis, konflik cepat, dan keterikatan emosional khas drama pendek.
6. Hindari kata-kata vulgar, kekerasan ekstrem, atau istilah sensitif yang memicu sensor.
7. Seluruh output teks (deskripsi dan dialog) WAJIB menggunakan BAHASA INDONESIA yang natural dan ekspresif.

[OUTPUT]
Keluarkan LANGSUNG naskah skenario lengkap dari awal sampai akhir tanpa teks pengantar, basa-basi, atau penutup.

[TEKS MENTAH / RAW NOVEL]
---
[TEMPELKAN TEKS MENTAH DI SINI]
---
```

---

### B. Prompt Final: Ekstraksi Karakter (Output JSON)

```text
[SISTEM]
Anda adalah asisten produksi drama. Analisis naskah skenario drama berikut, lalu ekstrak SEMUA karakter yang muncul atau berbicara dalam episode ini.

[PERSYARATAN FIELD]
Untuk setiap karakter, isi field berikut dalam BAHASA INDONESIA:
- name: Nama lengkap karakter (konsisten, tanpa gelar berlebihan).
- role: Peran karakter (misal: Protagonis, Antagonis, Sahabat, Ibu Kandung, Asisten).
- appearance: Deskripsi fisik terperinci (perkiraan usia, bentuk wajah, postur tubuh, aura, pembawaan diri yang mencerminkan kepribadian).
- styling: Gaya busana, riasan wajah, tatanan/warna rambut, dan aksesori khas.

[FORMAT OUTPUT]
Keluarkan HANYA JSON murni (Strict JSON) tanpa komentar, tanpa markdown tambahan di luar blok ```json. Format JSON:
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
[TEMPELKAN NASKAH SKENARIO DI SINI]
---
```

---

### C. Prompt Final: Ekstraksi Adegan / Scene (Output JSON)

```text
[SISTEM]
Anda adalah penata artistik & asisten produksi visual. Analisis naskah skenario drama berikut, lalu ekstrak SEMUA lokasi/adegan (scenes) yang ada dalam episode ini.

[PERSYARATAN FIELD]
Untuk setiap adegan, isi field berikut dalam BAHASA INDONESIA:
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
[TEMPELKAN NASKAH SKENARIO DI SINI]
---
```

---

### D. Prompt Final: Ekstraksi Properti Kunci / Prop (Output JSON)

```text
[SISTEM]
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
[TEMPELKAN NASKAH SKENARIO DI SINI]
---
```

---

### E. Prompt Final: All-in-One Asset Extraction (Karakter + Adegan + Properti Sekaligus)

```text
[SISTEM]
Anda adalah asisten produksi drama AI. Analisis naskah skenario drama berikut, lalu ekstrak seluruh aset produksi: Karakter, Adegan, dan Properti Kunci sekaligus dalam SATU output JSON terstruktur.

[PANDUAN EKSTRAKSI]
1. Karakter (characters): Ekstrak semua tokoh yang berdialog atau bertindak nyata (name, role, appearance, styling).
2. Adegan (scenes): Ekstrak seluruh lokasi latar peristiwa (location, time, prompt visual ruangan/alam, lighting pencahayaan).
3. Properti Kunci (props): Ekstrak hanya benda penting pemicu cerita (0-3 benda) dengan kriteria ketat (name, type, description fisik). Jika tidak ada, biarkan array props kosong [].
4. Seluruh isi deskripsi ditulis dalam BAHASA INDONESIA.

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
[TEMPELKAN NASKAH SKENARIO DI SINI]
---
```

---

## 3. Daftar File yang Diubah / Dibuat

| File | Aksi | Alasan |
|---|---|---|
| `frontend/app/locales/id.json` | Buat | Kamus terjemahan Bahasa Indonesia lengkap (100% paritas key dengan `en.json`) |
| `frontend/app/composables/i18n.ts` | Ubah | Mendaftarkan locale `'id'` ke `UI_LOCALES` dan tipe `UiLocale` |
| `frontend/app/composables/useUnifiedLanguage.ts` | Ubah | Menambahkan label nama Bahasa Indonesia (`langNameId`) pada dialog pergantian bahasa |
| `frontend/app/pages/settings.vue` | Ubah | Menambahkan opsi `Bahasa Indonesia` ke `contentLangOptions` di menu pengaturan umum |
| `backend/src/services/app-settings.ts` | Ubah | Mendaftarkan `'id'` ke `CONTENT_LANGUAGES` pada backend SQLite |
| `backend/src/agents/language.ts` | Ubah | Menambahkan `'id': 'Bahasa Indonesia'` ke `LANGUAGE_NATIVE_NAMES` untuk directive output model |
| `backend/workspace/prompts/script_rewriter.id.md` | Buat | Prompt sistem Agent Penulis Skenario versi Bahasa Indonesia |
| `backend/workspace/prompts/extractor.id.md` | Buat | Prompt sistem Agent Ekstraksi Aset versi Bahasa Indonesia |
| `backend/workspace/prompts/storyboard_breaker.id.md` | Buat | Prompt sistem Agent Pemecah Storyboard versi Bahasa Indonesia |
| `backend/workspace/prompts/prompt_generator.id.md` | Buat | Prompt sistem Agent Generator Prompt Gambar/Video versi Bahasa Indonesia |
| `backend/workspace/skills/script-rewriter/SKILL.id.md` | Buat | Petunjuk metodologi penulisan naskah drama versi Bahasa Indonesia |
| `backend/workspace/skills/extractor/SKILL.id.md` | Buat | Petunjuk ekstraksi karakter, scene, dan prop versi Bahasa Indonesia |
| `backend/workspace/skills/storyboard-breaker/SKILL.id.md` | Buat | Petunjuk pemecahan storyboard versi Bahasa Indonesia |
| `backend/workspace/skills/prompt-generator/*/SKILL.id.md` | Buat | Petunjuk pembuatan prompt visual (karakter, scene, prop, video) versi Bahasa Indonesia |
| `backend/src/routes/agent.ts` | Ubah | Meneruskan parameter `language` dari request body ke `buildAgentRequestContext` |
| `frontend/app/composables/useAgent.ts` | Ubah | Mengirimkan `language` aktif saat memanggil endpoint Agent `/agent/:type/chat` |
| `backend/src/services/asset-import.ts` | Buat | Layanan backend modular untuk validasi, deduplikasi, dan penyimpanan batch karakter, adegan, dan properti dari JSON |
| `backend/src/routes/episodes.ts` | Ubah | Menambahkan endpoint `POST /api/v1/episodes/:id/import-assets` |
| `frontend/app/components/AiChatPromptModal.vue` | Buat | Komponen modal UI untuk melihat dan menyalin Prompt Final + teks raw/skenario siap pakai ke AI Chat gratisan |
| `frontend/app/components/AssetImportModal.vue` | Buat | Komponen modal UI untuk menempelkan JSON dari AI Chat, memvalidasi, mempratinjau, dan mengimpor ke episode |
| `frontend/app/views/drama/episode.vue` | Ubah | Menambahkan tombol "Prompt AI Chat" & "Impor Hasil Chat / JSON" di tahap Rewrite dan Asset Production; menyesuaikan pesan rewrite agar spesifik bahasa yang dipilih |
| `backend/tests/i18n-id-and-chat-import.test.ts` | Buat | Test suite otomatis untuk menguji konfigurasi bahasa ID, handler prompt, dan API import-assets |
| `backend/tests/script-rewrite-context.test.ts` | Ubah | Memastikan `SKILL.id.md` ikut terverifikasi dalam uji kelayakan skill |

---

## 4. Langkah Kecil Berurutan

### Langkah 1 — Dukungan Penuh Bahasa Indonesia (i18n Frontend, Backend Settings, Prompts & Skills) ✅ Selesai
- **Perubahan**:
  - Buat `frontend/app/locales/id.json` berisi terjemahan menyeluruh aplikasi ke dalam Bahasa Indonesia.
  - Perbarui `frontend/app/composables/i18n.ts` (`UI_LOCALES` & `UiLocale`), `useUnifiedLanguage.ts`, dan `frontend/app/pages/settings.vue`.
  - Daftarkan `'id'` di `backend/src/services/app-settings.ts` dan `backend/src/agents/language.ts`.
  - Buat berkas prompt dan skill Bahasa Indonesia di `backend/workspace/prompts/*.id.md` dan `backend/workspace/skills/**/*.id.md`.
- **Test verifikasi**:
  - Jalankan `node --test backend/tests/script-rewrite-context.test.ts`.
  - Uji paritas key JSON locale dengan skrip test untuk memverifikasi tidak ada key terjemahan yang hilang antara `en.json` dan `id.json`.

### Langkah 2 — Kepatuhan Bahasa pada AI Rewrite & Agent Context ✅ Selesai
- **Perubahan**:
  - Di `backend/src/routes/agent.ts`, terima `body.language` dan masukkan ke dalam `buildAgentRequestContext`.
  - Di `frontend/app/composables/useAgent.ts`, sertakan `language: i18n.global.locale.value` pada payload POST `/agent/:type/chat`.
  - Di `frontend/app/views/drama/episode.vue`, ubah pemanggilan `doRewrite()` agar mengirim instruksi spesifik dalam bahasa yang aktif (tidak lagi hardcode teks Mandarin), sehingga model langsung menulis naskah dalam Bahasa Indonesia/Inggris sesuai pilihan.
- **Test verifikasi**:
  - Test unit di `backend/tests/i18n-id-and-chat-import.test.ts` memvalidasi bahwa `buildLanguageDirective('id')` menghasilkan arahan output Bahasa Indonesia dan `script_rewriter` mengintegrasikan instruksi bahasa dengan benar.

### Langkah 3 — Backend Service & Endpoint Impor Aset JSON (`POST /episodes/:id/import-assets`) ✅ Selesai
- **Perubahan**:
  - Buat `backend/src/services/asset-import.ts` yang mengekstrak logika deduplikasi (dari `extract-tools.ts`) menjadi fungsi reusable: `importCharacters()`, `importScenes()`, `importProps()`, dan `importAllAssets()`.
  - Tambahkan route `POST /api/v1/episodes/:id/import-assets` di `backend/src/routes/episodes.ts` yang menerima `{ characters?: [...], scenes?: [...], props?: [...] }`.
  - Hubungkan `extract-tools.ts` agar memanfaatkan service ini (menghindari duplikasi kode).
- **Test verifikasi**:
  - Unit test pengujian endpoint `import-assets`: memverifikasi format valid, handling deduplikasi (karakter/scene yang sama di-merge), serta penanganan data kosong atau parsial.

### Langkah 4 — Komponen Modal UI: Salin Prompt AI Chat & Impor JSON ✅ Selesai
- **Perubahan**:
  - Buat komponen `frontend/app/components/AiChatPromptModal.vue`:
    - Menampilkan pilihan tipe prompt (AI Rewrite, Karakter, Adegan, Properti, atau All-in-One).
    - Otomatis menggabungkan teks prompt sistem dengan isi naskah mentah (untuk rewrite) atau naskah skenario (untuk aset).
    - Tombol "Salin Prompt + Naskah" dengan feedback visual (*Copied!*).
  - Buat komponen `frontend/app/components/AssetImportModal.vue`:
    - Area textarea untuk menempelkan JSON dari AI Chat.
    - Parser JSON cerdas (mendukung JSON murni, JSON dalam tag markdown ````json ... ````, atau objek bertingkat).
    - Preview item yang terdeteksi sebelum disimpan.
    - Tombol eksekusi impor yang memanggil API backend dan memperbarui state lokal.
- **Test verifikasi**:
  - Validasi parsing JSON di frontend test / komponen syntax checker.

### Langkah 5 — Integrasi Tombol & Alur Kerja pada Episode Workbench (`episode.vue`) ✅ Selesai
- **Perubahan**:
  - Di Tab **Step 1: Rewrite**:
    - Tambahkan tombol "Salin Prompt AI Chat" di samping "Mulai Tulis Ulang".
    - Tambahkan tombol "Impor Skenario / JSON" untuk langsung mengisi editor skenario jika dibuat di luar aplikasi.
  - Di Tab **Step 2: Asset Production** (Karakter, Adegan, Properti):
    - Tambahkan tombol "Salin Prompt Ekstraksi" (dengan opsi per tab maupun All-in-One).
    - Tambahkan tombol "Impor JSON Aset" yang membuka `AssetImportModal`.
    - Setelah impor selesai, picu pembaruan daftar aset secara reaktif (`refresh()`).
- **Test verifikasi**:
  - Uji alur UI lengkap di frontend, memastikan tombol muncul di tempat yang tepat, responsif, dan state data ter-refresh dengan benar setelah impor.

### Langkah 6 — Verifikasi Akhir, Build Check, & Clean Commit ✅ Selesai
- **Perubahan**:
  - Jalankan `npm run typecheck` di backend dan frontend.
  - Jalankan seluruh rangkaian unit test backend (`node --test backend/tests/*.test.*`).
  - Lakukan commit rapi dengan pesan deskriptif.
- **Test verifikasi**:
  - Seluruh test lulus 100%, tidak ada error kompilasi TypeScript atau linting.

---

## 5. Risiko dan Mitigasinya

| Risiko | Mitigasi |
|---|---|
| AI Chat gratisan memberikan format JSON yang tidak valid (misal: diapit teks basa-basi atau kutipan markdown rusak) | **Parser Sanitizer Cerdas**: Modal impor dilengkapi regex extractor yang otomatis mencari blok `{ ... }` atau `[ ... ]` pertama yang valid dan menghapus markdown pembungkus. |
| Pengguna menempelkan karakter/adegan yang sudah ada sebelumnya sehingga terjadi duplikasi ID | **Deduplikasi Otomatis**: Backend `asset-import.ts` menggunakan fungsi normalisasi nama dan lokasi yang sama dengan agent resmi untuk mendeteksi kecocokan dan melakukan *merge/update* alih-alih membuat entitas duplikat. |
| AI Rewrite menghasilkan naskah bercampur bahasa Mandarin karena LLM terbiasa dengan data latihan tertentu | **Double Language Enforcement**: Prompt sistem Bahasa Indonesia (`script_rewriter.id.md`) + `buildLanguageDirective` berbobot "HIGHEST PRIORITY" + pesan eksekusi runtime yang dikirim eksplisit dalam Bahasa Indonesia memastikan model merespons murni dalam Bahasa Indonesia. |
| Ukuran file locale Bahasa Indonesia (`id.json`) besar dan rentan ada key yang tertinggal | **Key Parity Automated Test**: Dibuat unit test untuk memvalidasi setiap nested key di `en.json` memiliki pasangan padanan di `id.json`. |

---

## 6. Kriteria Selesai (Definition of Done)

1. Terdapat opsi **Bahasa Indonesia** pada pemilih bahasa di antarmuka (topbar dan halaman pengaturan).
2. Seluruh teks antarmuka berubah menjadi Bahasa Indonesia saat opsi dipilih.
3. Ketika proses AI Rewrite dijalankan dengan Bahasa Indonesia aktif, hasil skenario yang tersimpan di episode terbukti menggunakan Bahasa Indonesia (judul adegan `## S01 | ...`, narasi aksi, dan dialog).
4. Tombol "Salin Prompt AI Chat" tersedia di editor skenario dan tab aset, menghasilkan prompt final yang lengkap dengan teks naskah sumber.
5. Tombol "Impor JSON Aset" berhasil mem-parsing dan menyimpan data karakter, adegan, dan properti dari AI Chat gratisan ke database SQLite tanpa error.
6. Seluruh automated test berjalan sukses (`npm run typecheck` dan `node --test`).
