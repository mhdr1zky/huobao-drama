# Rencana Implementasi (`plan.md`) — Pipeline Produksi Video Deterministik (Tanpa AI / Non-LLM Smart Engine)

> Dokumen rencana untuk meningkatkan akurasi, efisiensi biaya GPU/kredit, dan kemampuan membuat video secara **deterministik (tanpa ketergantungan pada AI/LLM)** pada **HuoBao Drama**.  
> Disusun berdasarkan kondisi codebase aktual (`backend/src/*`, `frontend/app/*`, `shared/*`) serta adopsi pola terbaik dari alur produksi deterministik (validasi kontrak, pre-flight gate, auto-QC & auto-retake, batch pod lifecycle, sistem resep, dan finishing lokal FFmpeg).
>
> *Catatan: Rencana terdahulu pada berkas ini (FFmpeg Audio Muxing, Blender Headless, Audio Chunking >15s, dan ComfyUI Audio-Driven) telah terimplementasi pada codebase saat ini.*

---

## 1. Tujuan & Ruang Lingkup

### Tujuan
1. **Membuat Video Akurat Tanpa Bergantung pada LLM/AI Teks**:
   - Menyediakan **Recipe Engine** (`drama`, `dracin`, `ugc`, `nara`) dan **Deterministic Prompt Compiler** yang merakit prompt gambar & video terstruktur langsung dari data DB (kolom shot, referensi `<Picture 1..N>`, kondisi visual awal→akhir, dialog, dan timestamp audio terkunci) tanpa memanggil Mastra AI Agent.
   - Menyediakan **Kontrak Manifest JSON (`render-plan.json`)** yang dapat diekspor/diimpor dan divalidasi ketat dengan Zod untuk alur kerja *zero-AI* maupun automasi eksternal.
2. **Mencegah Render Gagal & Tagihan GPU Bocor (Pre-Flight & Batch Pod Lifecycle)**:
   - Menyediakan **Tahap 0 — Cek Kesiapan Sistem** terpadu (FFmpeg + filter `ass`, FFprobe, Python + MediaPipe + `face_landmarker.task`, validitas kunci API & kredit).
   - Menyediakan **Pre-Flight Render Gate** (`cek_prompt`) sebelum sewa GPU: memvalidasi kata terlarang, urutan & keberadaan file `<Picture 1..N>`, kecocokan frame `17k+5`, dan status *staleness* audio/keyframe.
   - Menyatukan **Batch Render → Auto-QC → Auto-Retake → Pasca 60fps/FaceRefine → `finally` Destroy Pod** dalam satu sesi pod GPU dengan persetujuan estimasi biaya di awal.
3. **Meningkatkan Akurasi Otomatis Pasca-Render (Auto-QC + Auto-Retake)**:
   - Menjalankan verifikasi `ffprobe` (frame count, durasi, resolusi) dan pengukuran lip-sync MediaPipe secara **otomatis** setelah klip diunduh (tanpa user mengunggah WAV manual).
   - Melakukan **1x auto-retake** dengan seed berbeda selagi pod GPU masih menyala apabila skor lip-sync di bawah ambang (`< 0.40`), lalu memilih kandidat terbaik secara otomatis.
4. **Kontrol Biaya & Finishing Lokal Deterministik**:
   - **Audisi 3 Kandidat Suara** (preview audio) + ringkasan estimasi karakter/kredit sebelum memanggil ElevenLabs.
   - **Finishing FFmpeg Lokal**: preset color grading per babak/suasana (`eq`/`curves`) dan *title card* otomatis pada tahap ekspor.

### Di Luar Ruang Lingkup
- Menghapus Mastra AI Agents yang sudah ada (`script_rewriter`, `extractor`, `storyboard_breaker`, `prompt_generator`). Jalur AI tetap dipertahankan sebagai opsi; jalur deterministik berjalan berdampingan dan dapat dipilih penuh tanpa konfigurasi LLM.
- Mengubah arsitektur database dari SQLite ke file-only. SQLite tetap menjadi *source of truth* utama, sedangkan manifest JSON menjadi lapisan kontrak ekspor/impor & validasi.

---

## 2. Kondisi Awal Codebase & Celah yang Ditemukan

| Komponen | Kondisi Saat Ini | Celah yang Akan Ditutup |
|---|---|---|
| **Validasi Awal / Persiapan** (`backend/src/routes/settings.ts`) | Pengecekan FFmpeg, Blender, Vast.ai, ElevenLabs terpisah; MediaPipe baru dicek saat tombol lip-sync diklik. | Belum ada satu endpoint & panel "Cek Kesiapan Sistem" (termasuk cek dukungan filter `ass`, venv Python, `face_landmarker.task`, dan ruang disk). |
| **Validasi Prompt & Aset Sebelum GPU** (`app-settings.ts`, `storyboard-draft.ts`, `render-input-review.ts`) | `getBannedWords()` sudah ada tetapi belum menjadi gate render; cek `<Picture 1..N>` dan fisik file referensi belum terpadu sebelum sewa pod. | Render berbayar masih bisa jalan dengan referensi hilang, nomor `<Picture>` salah, atau kata pemicu artefak. |
| **QC Pasca-Render & Retake** (`generation.ts`, `shot-lipsync-review.ts`) | `measureShotLipSync()` sudah ada tetapi manual (user harus upload WAV bersih per shot); tidak ada cek `nb_frames` otomatis maupun auto-retake. | Klip yang lip-sync-nya meleset baru ketahuan setelah pod GPU mati sehingga harus sewa & download model ulang. |
| **Orkestrasi Sesi Pod GPU** (`vastai.ts`, `h3-postprocess.ts`) | `completionAction: 'destroy'` dan RIFE/FaceRefine sudah ada, namun render video dan pasca 60fps dijalankan terpisah. | Belum ada satu pipeline batch dengan `try ... finally` destroy yang mengeksekusi render → QC/retake → pasca 60fps pada pod yang sama. |
| **Pembuatan Prompt Tanpa AI** (`final-prompt.ts`, `video-prompts.ts`) | Bergantung pada Mastra AI Agent (`prompt_generator`) untuk menyusun prompt aset dan video. | Belum ada **Recipe Engine** (`drama`, `dracin`, `ugc`, `nara`) dan **Deterministic Prompt Compiler** yang bekerja 100% tanpa LLM. |
| **Audisi Suara & Estimasi Biaya** (`automatic-voices.ts`, `shot-audio.ts`) | Memilih 1 suara otomatis dan cek batas 2.000 karakter per shot. | Belum ada audisi 3 kandidat suara dengan preview dan persetujuan estimasi total karakter episode sebelum generate berbayar. |
| **Manifest & Finishing Ekspor** (`ffmpeg-merge.ts`, `episode-subtitles.ts`) | Merge + auto-ducking + subtitle `.ass` sudah berjalan baik. | Belum ada ekspor/impor manifest episode tervalidasi (`render-plan.json`), preset color grading per suasana, maupun title card otomatis. |

---

## 3. Arsitektur Alur Target (Mode Deterministik / Zero-AI)

```text
[Tahap 0] Cek Kesiapan Sistem (/api/v1/settings/preflight)
    └─► FFmpeg (+ass) · FFprobe · Python/MediaPipe · API Keys · Disk
            │
            ▼
[Tahap 1] Pilih Resep (drama | dracin | ugc | nara) / Impor Manifest JSON
    └─► Aturan tetap: rasio, fps target, pasca 60fps, framing, templat prompt
            │
            ▼
[Tahap 2] Audisi 3 Suara + Persetujuan Estimasi Karakter → Kunci Audio Induk
    └─► Audio per shot + jam-induk (word timestamps) + estimasi kredit
            │
            ▼
[Tahap 3] Deterministic Prompt Compiler (Tanpa LLM) + Pre-Flight Render Gate
    └─► Rakit prompt (<Picture 1..N>, timing aksi/dialog, visual continuity)
    └─► Validasi: banned words · file referensi · 17k+5 frame · staleness · normalisasi JPEG
            │
            ▼
[Tahap 4] Episode Batch GPU Pipeline (try ... finally destroy pod)
    ├─► Persetujuan estimasi biaya GPU → Sewa / pakai pod Vast.ai
    ├─► Unggah media paralel → Antrekan semua shot ke ComfyUI
    ├─► Unduh → Auto-QC (ffprobe frame count + auto MediaPipe lip-sync)
    ├─► Skor bibir < 0.40? → Auto-Retake 1x (seed baru) → Pilih skor tertinggi
    ├─► Resep pasca=true? → FaceRefine / RIFE 60fps di pod yang sama
    └─► finally: Hapus/hentikan pod sesuai kebijakan (anti-tagihan bocor)
            │
            ▼
[Tahap 5] Finishing Lokal FFmpeg & Ekspor Final
    └─► Concat + EDL audio bersih + auto-ducking + color grade preset + title card + subtitle .ass
```

---

## 4. Perubahan Skema Database (Minimal & Backward-Compatible)

Semua penambahan bersifat **nullable** dan ditambahkan secara sinkron di `backend/src/db/schema.ts` serta migrasi idempoten `ALTER TABLE` di `backend/src/db/sqlite-schema.ts`:

### Tabel `dramas`
| Kolom | Tipe | Kegunaan |
|---|---|---|
| `recipe_id` | `TEXT` | ID resep produksi (`drama`, `dracin`, `ugc`, `nara`, atau `null` untuk mode kustom). |

### Tabel `storyboards`
| Kolom | Tipe | Kegunaan |
|---|---|---|
| `qc_report` | `TEXT` | JSON hasil auto-QC terakhir (`framesExpected`, `framesActual`, `durationSec`, `lipSyncScore`, `retakeAttempted`, `retakeCandidates`, `checkedAt`). |
| `color_grade_preset` | `TEXT` | Preset color grading per shot/babak (`neutral`, `warm_drama`, `rain_cool`, `cinematic_teal`, `ugc_clean`). |

> Catatan: State eksekusi **Batch Pod Orchestrator** disimpan pada tabel `sys_task` (`type = 'episode_batch_render'`) dan `params` JSON agar mendukung *polling* UI dan pemulihan status tanpa menambah tabel baru.

---

## 5. Rancangan Teknis Per Pilar

### Pilar 1 — Tahap 0 (Cek Kesiapan Sistem) & Pre-Flight Render Gate

#### 1.1 Service: `backend/src/services/system-preflight.ts`
Menjalankan pemeriksaan non-destruktif dan mengembalikan status terstruktur (`ok | warn | fail` + instruksi perbaikan):
- **FFmpeg & FFprobe**: memanggil `checkFfmpegSuite()` + verifikasi dukungan filter `ass` / `subtitles` (`ffmpeg -filters`).
- **Lingkungan Lip-Sync**: cek binary Python (`HUOBAO_LIPSYNC_PYTHON` / `python` / `python3`), import `mediapipe`, `cv2`, `numpy`, serta keberadaan file `face_landmarker.task` (`HUOBAO_LIPSYNC_MODEL` / `~/.local/share/lipsync/model/face_landmarker.task`).
- **Blender** (opsional): memakai `checkBlenderSuite()`.
- **Kredensial & Konektivitas**: status konfigurasi kunci ElevenLabs, Vast.ai, RunPod (hanya status boolean/saldo ringkas; **dilarang** mengembalikan atau mencetak isi kunci).
- **Penyimpanan**: verifikasi direktori `STORAGE_ROOT` dapat ditulis dan sisa kapasitas disk mencukupi.

Endpoint: `GET /api/v1/settings/preflight` di `backend/src/routes/settings.ts`.

#### 1.2 Service: `backend/src/services/render-preflight.ts` (`cek_prompt`)
Dipanggil sebelum memulai render tunggal maupun batch episode (`POST /api/v1/episodes/:id/preflight-render`):
1. **Validasi Banned Words & Konflik Prompt**:
   - Memakai `getBannedWords()` / `applyBannedWords()` dari `app-settings.ts` plus daftar aturan negatif spesifik resep/model (misal: karakter Cina tersisa saat bahasa konten `id`/`en`, kata konflik cuaca seperti `"rain"`/`"wet"` saat `visualContinuity.start` menyatakan kering, atau properti ambigu).
2. **Validasi Referensi `<Picture 1..N>` & Fisik File**:
   - Memparsing seluruh penyebutan `<Picture N>` di `videoPrompt` dan memverifikasi `1 <= N <= totalReferences`.
   - Memastikan setiap file gambar (`firstFrameImage`, karakter, scene, prop) dan audio terkunci benar-benar ada di disk (`STORAGE_ROOT`) dengan ukuran > 0 byte.
3. **Validasi Framing, Timing Aksi & Frame `17k+5`**:
   - Menjalankan ulang `validateDialogueFraming()`, `checkShotActionTiming()`, dan verifikasi `alignFrameCount17kPlus5()` agar tidak melebihi `MULTISHOT_MAX_FRAMES` (atau batas preset model).
   - Memverifikasi `episodeKeyframeReviews()` dan `reviewRenderInputs()` tidak *stale*.
4. **Normalisasi Media Sebelum Upload**:
   - Helper `prepareReferenceJpeg()` memakai `sharp` untuk menormalkan gambar referensi (RGB, sRGB, orientasi EXIF, JPEG kualitas tinggi) agar kompatibel 100% dengan ComfyUI dan hemat bandwidth unggah.

---

### Pilar 2 — Auto-QC Video, Auto-Retake Lip-Sync, & Batch Pod Orchestrator

#### 2.1 Refactor Auto Lip-Sync: `backend/src/services/shot-lipsync-review.ts`
- Pisahkan inti pemrosesan menjadi `measureShotLipSyncFromPaths(videoAbsPath, cleanAudioAbsPath, offsetSec)` sehingga dapat dipanggil oleh:
  1. Endpoint upload manual yang sudah ada (`measureShotLipSync(shot, file, offsetSec)`), **dan**
  2. Pipeline otomatis tanpa upload manual menggunakan audio dialog terkunci (`lockedShotAudio` / `shot.audioUrl`).

#### 2.2 Service Baru: `backend/src/services/video-qc.ts`
Menjalankan `runShotVideoQc(shot, videoLocalPath, expectedFrames)` secara deterministik:
1. **Probe Video (`ffprobe`)**: baca `nb_frames`, `fps`, `width`, `height`, `duration`.
   - Gagal/warning jika `nb_frames` menyimpang jauh dari target `17k+5` (> toleransi ±4 frame) atau file korup/0 detik.
2. **Auto Lip-Sync (khusus shot berdialog 1 penutur terlihat)**:
   - Jika lingkungan MediaPipe tersedia dan trek dialog lokal tersedia, ukur skor korelasi bibir (`0.0 – 1.0`).
   - Ambang default: `LIPSYNC_MIN_SCORE = 0.40` (dapat dikonfigurasi via `app_settings`).
3. Simpan hasil ringkas ke `storyboards.qcReport`.

#### 2.3 Service Baru: `backend/src/services/episode-batch-render.ts`
Satu orchestrator terpadu untuk **Batch Render Episode** (`POST /api/v1/episodes/:id/batch-render`):
1. **Estimasi & Persetujuan (`GET /api/v1/episodes/:id/batch-render/estimate`)**:
   - Menghitung jumlah shot yang perlu dirender, total frame, estimasi durasi GPU (render + pasca 60fps jika aktif), serta penawaran pod Vast.ai termurah yang memenuhi syarat beserta estimasi biaya total dalam USD.
2. **Eksekusi dengan `try ... finally` (`runEpisodeBatchRender`)**:
   - Jalankan `preflightEpisodeRender()`; batalkan sebelum menyewa GPU bila ada error blokir.
   - Tandai `beginVastBatch()` → sewa/siapkan pod Vast.ai → unggah media referensi & audio secara **paralel** (dengan batas konkurensi aman, mis. 4) ke ComfyUI.
   - Kirim antrean render semua shot (atau per grup multishot) ke ComfyUI, pantau progres via `sys_task`.
   - Setelah tiap shot selesai diunduh:
     - Jalankan `runShotVideoQc()`.
     - **Auto-Retake 1x**: jika skor lip-sync `< 0.40` (atau frame count gagal) dan `retakeCount < 1` selagi pod masih hidup, antrekan 1x render ulang dengan **seed baru** dan simpan kedua kandidat. Pilih klip dengan skor lebih tinggi sebagai `storyboards.videoUrl` aktif.
   - **Pasca-Proses di Pod yang Sama**: jika resep atau opsi batch mengaktifkan `postprocess60fps` (RIFE/DLSS) dan/atau `faceRefine` (untuk shot jauh/MS/WS), langsung jalankan `h3-postprocess.ts` sebelum pod dimatikan.
   - **Blok `finally`**: selalu panggil `endVastBatch()` dan jalankan kebijakan penghentian/penghancuran pod (`destroy` secara default untuk mode batch) meskipun terjadi error atau pembatalan oleh user.

---

### Pilar 3 — Recipe Engine & Deterministic Prompt Compiler (Tanpa LLM)

#### 3.1 Konfigurasi Resep: `shared/production-recipes.mjs`
Definisi resep produksi deterministik yang bisa dipakai bersama oleh backend dan frontend:
| Resep (`recipe_id`) | Rasio Default | Dialog & Audisi | Pasca 60fps | Aturan Utama |
|---|---|---|---|---|
| `drama` | `9:16` | Ya (dialog 2+ tokoh, audisi 3 suara) | Opsional (default `false`) | Yang bicara selalu `MCU`/`CU`; hening = reaksi tunggal; tidak menatap kamera; jeda aksi di luar dialog. |
| `dracin` | `9:16` | Ya (pacing cepat, multishot agresif, audisi) | Ya (`true`) | Kontras emosi tajam, transisi reaksi rapat, grade sinematik dingin/hangat per babak. |
| `ugc` | `9:16` | Ya (1 narator/host, audisi, produk wajib) | Ya (`true`) | Host boleh menatap kamera, wajib menyertakan referensi foto produk sebagai `<Picture N>`, durasi klip padat. |
| `nara` | `9:16` | Tidak (BGM + SFX saja) | Ya (`true`) | Tanpa lip-sync/dialog, fokus transisi visual/produk/busana halus ke 60fps. |

#### 3.2 Service Baru: `backend/src/services/deterministic-prompt-compiler.ts`
Alternatif **0-LLM** untuk `final-prompt.ts` dan `video-prompts.ts`:
- **Compiler Prompt Aset (`compileAssetPrompt`)**:
  - Karakter → merakit templat deskripsi fisik, usia, pakaian, pencahayaan netral, dan instruksi framing potret/turnaround sesuai bahasa target + resep (tanpa memanggil `prompt_generator`).
  - Scene → merakit templat *empty establishing shot* (fore/mid/background + aturan tanpa manusia).
  - Prop → merakit templat *clean product reference* + deskripsi bentuk spesifik (mencegah properti berubah wujud antar shot).
- **Compiler Prompt Video (`compileShotVideoPrompt`)**:
  - Merakit prompt deterministik secara berurutan dari data DB:
    1. Peta referensi eksplisit `<Picture 1>` (keyframe/still patokan), `<Picture 2..N>` (wajah karakter/scene/prop) dari `selectShotReferences()`.
    2. Framing, sudut kamera, gerak kamera (`shotType`, `angle`, `movement`), serta aturan resep (mis. *do not look at camera* untuk `drama`/`dracin`).
    3. Kondisi fisik & kontinuitas visual dari `shotVisualContinuityPrompt()` (`start` → `change` → `end`).
    4. Timing aksi dari `offsetShotActionTimings()` dan arahan lip-sync/kata dari `shotLipSyncPrompt()` yang ditarik langsung dari timestamp audio terkunci.
    5. Pembersihan otomatis melalui `applyBannedWords()`.
- Endpoint baru:
  - `POST /api/v1/episodes/:id/compile-prompts` (opsi `mode: 'deterministic' | 'ai'`, default `'deterministic'` saat tidak ada LLM aktif).
  - `GET /api/v1/recipes` untuk daftar resep di UI.

---

### Pilar 4 — Audisi 3 Kandidat Suara & Persetujuan Estimasi Kredit

#### 4.1 Perluasan `backend/src/services/automatic-voices.ts`
- Tambah fungsi `rankVoiceCandidates(character, voices, language, limit = 3)` yang mengembalikan **3 kandidat suara teratas** per tokoh beserta:
  - `voice_id`, `name`, `preview_url`, `labels` (gender, age, accent, language), dan alasan kecocokan skor.
- Tambah `estimateEpisodeAudioCost(episodeId)`:
  - Menghitung jumlah shot berdialog, total giliran, total karakter teks (setelah menghapus tag subteks `[...]`), perkiraan kredit ElevenLabs, dan peringatan jika ada shot mendekati batas 2.000 karakter.

#### 4.2 Endpoint & UI
- `GET /api/v1/episodes/:id/audio-audition` → mengembalikan 3 kandidat suara per tokoh + estimasi total karakter/kredit.
- `PUT /api/v1/episodes/:id/audio-audition` → menyimpan `voice_id` pilihan user untuk semua tokoh sekaligus.
- Di tab **Audio** (`episode.vue`), tampilkan kartu audisi (tombol Play preview 3 kandidat) dan dialog konfirmasi estimasi karakter sebelum memanggil generate audio episode.

---

### Pilar 5 — Kontrak Manifest JSON & Finishing FFmpeg Lokal

#### 5.1 Service Baru: `backend/src/services/episode-manifest.ts`
- Skema Zod ketat (`episodeManifestSchema`) yang merepresentasikan kontrak produksi lengkap (setara `rencana.json` + `suara.json` + `gambar.json` + `render.json`):
  - Metadata proyek & `recipe_id`
  - Daftar karakter, scene, prop (beserta path/URL referensi & `voice_id`)
  - Daftar shot (`shot_number`, `shot_type`, `angle`, `movement`, `dialogue`, `visual_continuity`, `color_grade_preset`, `video_prompt`, `seed`, `frames_17k_plus_5`)
- Endpoint:
  - `GET /api/v1/episodes/:id/manifest` → ekspor manifest JSON terstruktur.
  - `POST /api/v1/episodes/:id/manifest/import` → validasi skema Zod + impor transaksional (SQLite transaction) untuk mengisi aset & storyboard tanpa AI agent.

#### 5.2 Finishing Lokal di `backend/src/services/ffmpeg-merge.ts`
Perluas `MergeAudioOptions` dengan opsi deterministik baru (100% FFmpeg lokal):
- `colorGradePreset` (global atau per shot via `storyboards.colorGradePreset`): peta preset FFmpeg `eq` + `colorbalance` (`neutral`, `warm_drama`, `rain_cool`, `cinematic_teal`, `ugc_clean`).
- `titleCard`: opsi `{ enabled, text, subtitle, durationSec }` yang merender pembuka/penutup teks bersih via filter `drawtext`/`color` (atau kartu PNG hasil `sharp` jika font sistem terbatas) dengan `fade=t=in/out`.
- `exportName`: menyalin/menamai file hasil akhir sesuai judul proyek & episode di folder ekspor.

---

## 6. Daftar File yang Akan Dibuat / Diubah

| File | Aksi | Ringkasan Perubahan |
|---|---|---|
| `backend/src/db/schema.ts` | Ubah | Tambah `dramas.recipeId`, `storyboards.qcReport`, `storyboards.colorGradePreset` |
| `backend/src/db/sqlite-schema.ts` | Ubah | Migrasi idempoten `ALTER TABLE` untuk 3 kolom baru di atas |
| `shared/production-recipes.mjs` | Buat | Definisi resep `drama`, `dracin`, `ugc`, `nara` + helper validasi aturan resep |
| `backend/src/services/system-preflight.ts` | Buat | Cek kesiapan Tahap 0 (FFmpeg+ass, FFprobe, Python/MediaPipe, Blender, API keys, disk) |
| `backend/src/services/render-preflight.ts` | Buat | Pre-flight gate `cek_prompt` (banned words, `<Picture 1..N>`, fisik file, `17k+5`, JPEG normalizer) |
| `backend/src/services/deterministic-prompt-compiler.ts` | Buat | Compiler prompt aset & video 100% deterministik tanpa LLM |
| `backend/src/services/shot-lipsync-review.ts` | Ubah | Ekstrak `measureShotLipSyncFromPaths()` agar dapat dipanggil otomatis oleh QC |
| `backend/src/services/video-qc.ts` | Buat | Verifikasi `ffprobe` (frame count/durasi/resolusi) + auto lip-sync + simpan `qcReport` |
| `backend/src/services/episode-batch-render.ts` | Buat | Batch GPU orchestrator: estimate → upload paralel → queue → QC + 1x auto-retake → RIFE/FaceRefine → `finally` destroy |
| `backend/src/services/automatic-voices.ts` | Ubah | Tambah `rankVoiceCandidates()` (3 kandidat/tokoh) & `estimateEpisodeAudioCost()` |
| `backend/src/services/episode-manifest.ts` | Buat | Skema Zod + ekspor/impor transaksional `render-plan.json` |
| `backend/src/services/ffmpeg-merge.ts` | Ubah | Tambah preset color grading per shot/episode & title card pembuka/penutup lokal |
| `backend/src/routes/settings.ts` | Ubah | Tambah `GET /settings/preflight` |
| `backend/src/routes/episodes.ts` | Ubah | Tambah endpoint `/preflight-render`, `/compile-prompts`, `/audio-audition`, `/batch-render`, `/batch-render/estimate`, `/manifest` |
| `backend/src/routes/dramas.ts` | Ubah | Terima `recipe_id` dan tambahkan `GET /recipes` |
| `backend/src/routes/merge.ts` | Ubah | Terima parameter `color_grade_preset` dan `title_card` |
| `frontend/app/composables/useApi.ts` | Ubah | Wrapper API untuk preflight, recipes, compile-prompts, audition, batch-render, manifest |
| `frontend/app/pages/settings.vue` | Ubah | Tambah panel **"Cek Kesiapan Sistem"** (Tahap 0) |
| `frontend/app/components/` | Buat | Ekstrak komponen terpisah (mis. `PreflightGateModal.vue`, `VoiceAuditionPanel.vue`, `BatchRenderModal.vue`) agar tidak membengkakkan `episode.vue` |
| `frontend/app/views/drama/episode.vue` | Ubah | Integrasikan pemilih resep, tombol Compile Tanpa AI, Pre-Flight Gate, Batch Render, Audisi 3 Suara, badge skor QC, dan opsi Finishing Export |
| `frontend/app/locales/*.json` | Ubah | Tambah key i18n baru (`id.json`, `en.json`, `zh.json`, `ja.json`, `ko.json`) |
| `backend/tests/*.test.ts` | Buat | Unit & integration tests untuk setiap pilar |

---

## 7. Urutan Fase Implementasi & Verifikasi

### Fase 1 — Fondasi Kesiapan & Pre-Flight Gate (Risiko Rendah, Dampak Langsung)
1. Tambah `system-preflight.ts` + route `GET /api/v1/settings/preflight` + kartu status di `settings.vue`.
2. Tambah `render-preflight.ts` (`preflightEpisodeRender`, normalisasi JPEG, validasi banned words, `<Picture 1..N>`, keberadaan file, `17k+5`, dan staleness) + route `POST /api/v1/episodes/:id/preflight-render`.
3. Buat komponen UI `PreflightGateModal.vue` dan pasang sebelum aksi render di `episode.vue`.
4. **Verifikasi Fase 1:**
   - Unit test `backend/tests/preflight.test.ts` (uji `<Picture>` out-of-range, file hilang, banned words, konflik cuaca, dan hasil `system-preflight`).
   - Jalankan `npm --prefix backend run typecheck` dan `node --test backend/tests/preflight.test.ts`.

### Fase 2 — Auto-QC (`ffprobe` + Auto Lip-Sync) & Batch GPU Orchestrator (`finally` Destroy)
1. Tambah kolom `qc_report` di `schema.ts` & `sqlite-schema.ts`.
2. Refactor `shot-lipsync-review.ts` (`measureShotLipSyncFromPaths`) dan buat `video-qc.ts`.
3. Buat `episode-batch-render.ts` lengkap dengan estimasi biaya, upload paralel, queue batch, auto-QC, **1x auto-retake** saat skor bibir `< 0.40`, opsi pasca FaceRefine/RIFE 60fps di pod yang sama, dan blok `finally` destroy pod.
4. Tambah endpoint `/batch-render/estimate`, `/batch-render`, serta komponen UI `BatchRenderModal.vue` & badge skor QC pada kartu shot.
5. **Verifikasi Fase 2:**
   - Unit & mock test `backend/tests/video-qc-and-batch.test.ts` (mock ComfyUI + mock lip-sync score `< 0.40` → pastikan retake terpicu maks 1x, kandidat terbaik terpilih, dan pod **selalu** di-destroy pada skenario sukses maupun error di blok `finally`).

### Fase 3 — Recipe Engine & Deterministic Prompt Compiler (Mode Tanpa AI)
1. Buat `shared/production-recipes.mjs` (`drama`, `dracin`, `ugc`, `nara`) dan tambah kolom `recipe_id` di `dramas`.
2. Buat `deterministic-prompt-compiler.ts` untuk merakit prompt karakter/scene/prop dan prompt video shot tanpa memanggil LLM.
3. Hubungkan endpoint `POST /api/v1/episodes/:id/compile-prompts` dan tambahkan pemilih Resep + tombol **"Rakit Prompt Otomatis (Tanpa AI)"** di UI.
4. **Verifikasi Fase 3:**
   - Unit test `backend/tests/deterministic-prompt-compiler.test.ts` (uji output deterministik tiap resep, urutan `<Picture 1..N>`, injeksi timing aksi/dialog, serta verifikasi nol panggilan ke LLM/Mastra).

### Fase 4 — Audisi 3 Suara, Manifest JSON, & Finishing FFmpeg Lokal
1. Perluas `automatic-voices.ts` dengan `rankVoiceCandidates()` (3 kandidat) dan `estimateEpisodeAudioCost()` + UI `VoiceAuditionPanel.vue`.
2. Buat `episode-manifest.ts` (skema Zod + ekspor/impor transaksional) agar proyek dapat dijalankan penuh dari JSON tanpa AI.
3. Tambah kolom `color_grade_preset` di `storyboards` dan implementasikan filter color grading + title card di `ffmpeg-merge.ts`.
4. **Verifikasi Fase 4:**
   - Unit test `backend/tests/manifest-and-finishing.test.ts` (uji round-trip ekspor/impor manifest, ranking 3 kandidat suara, estimasi karakter, serta build argumen FFmpeg color grade + title card).
   - Jalankan penuh `npm --prefix backend run typecheck` dan seluruh test suite di `backend/tests/`.

---

## 8. Catatan Risiko & Mitigasi

1. **Kompleksitas `frontend/app/views/drama/episode.vue` (~6.200+ baris)**:
   - *Mitigasi*: Semua UI baru (Pre-Flight Gate, Batch Render, Audisi Suara, Manifest Import/Export) **wajib dibuat sebagai komponen Vue terpisah** di `frontend/app/components/` sehingga sentuhan ke `episode.vue` hanya berupa binding props/event seminimal mungkin.
2. **Sinkronisasi Skema Drizzle vs DDL Startup**:
   - *Mitigasi*: Setiap kolom baru (`recipe_id`, `qc_report`, `color_grade_preset`) harus ditulis sekaligus di `backend/src/db/schema.ts` dan `backend/src/db/sqlite-schema.ts` dengan pola migrasi `ALTER TABLE` yang aman terhadap database eksisting.
3. **Ketersediaan MediaPipe pada Desktop/Windows**:
   - *Mitigasi*: Jika Python/MediaPipe belum terpasang, Auto-QC tetap menjalankan validasi `ffprobe` (frame count & durasi) dan menandai lip-sync sebagai `skipped` (bukan crash), sambil menampilkan petunjuk instalasi di panel Tahap 0.
4. **Keamanan Kredensial & Biaya Pod**:
   - *Mitigasi*: Estimasi biaya wajib ditampilkan sebelum aksi berbayar dimulai, blok `finally` pada batch orchestrator dijamin memanggil `destroy` sesuai konfigurasi, dan nilai API key tidak pernah masuk ke respons API maupun log.
