# Rencana Implementasi (`plan.md`) — FFmpeg Audio Muxing & Mixing, Lip-Sync / Audio-Driven Video (> 15s), & Blender Headless

> Dokumen rencana untuk menutup celah sinkronisasi audio-video, mixing audio final, dan kontrol komposisi/checkpoint berbasis Blender pada **HuoBao Drama**.  
> Disusun berdasarkan kondisi codebase saat ini (`backend/src/*`, `frontend/app/*`, `shared/video-audio.mjs`, dan referensi pipeline di [DRAMA-AI.md](DRAMA-AI.md)).

---

## 1. Tujuan & Ruang Lingkup

### Tujuan
1. **Post-Processing / FFmpeg Audio Muxing & Mixing (Per-Shot & Episode Merge)**:
   - Menggabungkan `audio_url` (dialog per shot), `sfx_audio_url` (SFX per shot), `voice_audio_url` (voiceover episode), dan `bgm_audio_url` / `bgm_tracks` (BGM episode multi-fase) secara akurat ke video final menggunakan FFmpeg.
   - Mendukung penyelarasan durasi otomatis (tidak memotong ucapan dialog), *auto-ducking* BGM saat dialog aktif (`sidechaincompress`), dan normalisasi kenyaringan (`loudnorm`).
2. **Lip-Sync / Audio-Driven Video Generation (termasuk Audio > 15 Detik)**:
   - Mengaktifkan generasi video berbasis audio asli (*audio-driven*) pada adapter **RunPod** dan **Vast.ai / ComfyUI** serta menyediakan jalur *lip-sync post-pass* untuk memperbaiki video yang sudah ada.
   - Menangani file audio **> 15 detik** (yang saat ini ditolak `prepareReferenceAudio()`) melalui pemecahan audio otomatis di titik hening (*silence-aware chunking*) + *last-frame chaining* antar-segmen.
3. **Integrasi Blender Headless (`blender -b`)**:
   - Mengotomatiskan pembuatan *blocking / still patokan 3D* langsung dari backend & UI tanpa perintah terminal manual.
   - Menyediakan mode *frame-sequence checkpoint* (RGB / Depth pass per frame dengan resume per frame yang sudah selesai) untuk kontrol animasi deterministik sebelum diproses ComfyUI/ControlNet.

### Di Luar Ruang Lingkup
- Mengubah perilaku model cloud eksternal (Volcengine Seedance 2.0, MiniMax H3, Aliyun Wan 3.0) di level API vendor (batas 15 detik pada *reference_audio* cloud tetap dipertahankan sesuai kontrak API resmi masing-masing vendor).
- Mengganggu alur *mode hemat (`native`)* yang sudah berjalan saat pengguna memilih audio dibuat langsung oleh model video.

---

## 2. Kondisi Awal & Celah yang Ditemukan

| Komponen | Kondisi Saat Ini | Celah |
|---|---|---|
| `backend/src/services/ffmpeg-merge.ts` | Hanya melakukan `concat` pada `sb.videoUrl \|\| sb.composedVideoUrl`. | Tidak membaca `sb.audioUrl`, `sb.sfxAudioUrl`, `episode.bgmAudioUrl`, `episode.bgmTracks`, atau `episode.voiceAudioUrl`. |
| `backend/src/services/generation.ts` (`handleVideoComplete`) | Mengunduh video, ekstrak poster, lalu menyimpan ke `storyboards.videoUrl`. | Tidak ada langkah post-processing FFmpeg untuk me-mux audio dialog/SFX milik shot tersebut. |
| `backend/src/services/reference-audio.ts` | Validasi ketat 1/2–15 detik untuk semua provider. | Audio dialog > 15 detik ditolak sebelum dikirim ke task video; belum ada mekanisme chunking. |
| `backend/src/services/adapters/runpod-video.ts` & `vastai-video.ts` | Mengirim graph dummy (`KSampler` + `CLIPTextEncode`) dan mengabaikan `referenceAudioUrls`. | Belum mengunggah gambar/audio ke ComfyUI (`/upload/image`, `/upload/audio`) dan belum memakai workflow audio-driven/lip-sync. |
| `DRAMA-AI.md` (`alat/denah.py`) | Berupa skrip manual CLI Blender di luar aplikasi web. | Belum ada deteksi Blender CLI, endpoint backend, maupun UI blocking 3D di `episode.vue`. |

---

## 3. Arsitektur Alur Target

```text
[1] Blender Headless (Opsional)
    └─► Still Blocking 3D / Depth / Frame-Sequence Checkpoint (frame_0001..NNNN.png)
            │
            ▼
[2] Audio Produksi (ElevenLabs / Upload)
    └─► sb.audio_url (dialog) + sb.sfx_audio_url + episode.bgm_tracks / bgm_audio_url
            │
            ├──► [3A] ComfyUI Audio-Driven / Lip-Sync (RunPod / Vast.ai)
            │         • Audio > batas model -> split di titik hening (audio-chunking.ts)
            │         • Render per segmen + last-frame checkpoint chaining
            │         • Gabung segmen video + re-mux audio asli utuh
            │
            └──► [3B] Generator Video Cloud (Seedance 2.0 / MiniMax H3 / Wan 3.0)
                      • Opsional: Two-Stage Lip-Sync Post-Pass (LatentSync / MuseTalk)
            │
            ▼
[4] FFmpeg Post-Processing & Episode Merge
    ├─► Per-Shot Mux: sb.videoUrl + sb.audioUrl + sb.sfxAudioUrl ──► sb.composedVideoUrl
    └─► Episode Merge: concat(composedVideoUrl || videoUrl) + BGM multi-fase + auto-ducking + loudnorm
```

---

## 4. Perubahan Skema Database

Tambahkan kolom **nullable** (backward-compatible untuk SQLite yang sudah ada via `ALTER TABLE` di `backend/src/db/sqlite-schema.ts` dan definisi di `backend/src/db/schema.ts`):

### Tabel `storyboards`
| Kolom | Tipe | Kegunaan |
|---|---|---|
| `blender_blocking_url` | `TEXT` | Path relatif still blocking 3D hasil render Blender (`static/blender/...png`). |
| `blender_params` | `TEXT` | JSON konfigurasi blocking (pose, jarak antar karakter, posisi/lensa kamera, seed/resolusi) agar dapat diedit ulang. |

> Catatan: Kolom `storyboards.composed_video_url`, `storyboards.audio_url`, `storyboards.sfx_audio_url`, `episodes.bgm_audio_url`, `episodes.bgm_tracks`, dan `episodes.voice_audio_url` **sudah tersedia** di `schema.ts` dan `sqlite-schema.ts`. `composed_video_url` digunakan sebagai target hasil mux/lip-sync agar `video_url` mentah tetap aman dan non-destruktif.

### Tabel `sys_task` (via field `params` JSON)
Simpan metadata checkpoint/chunking di `sys_task.params` tanpa perlu kolom baru:
- `audioDrivenMode`: `'none' | 'comfy_audio_driven' | 'lipsync_postpass'`
- `chunks`: array `{ index, startSec, endSec, audioPath, frameCount, status, videoPath, lastFramePath }` sehingga task yang gagal di tengah bisa me-resume hanya dari chunk yang belum selesai.

---

## 5. Rancangan Teknis Per Pilar

### Pilar A — Post-Processing / FFmpeg Audio Muxing & Mixing

#### A.1 Service Baru: `backend/src/services/ffmpeg-audio-mix.ts`
1. **Per-Shot Audio Mux (`muxShotAudio(storyboardId, opts)`)**:
   - Validasi dengan `checkFfmpegSuite()` dari `backend/src/utils/ffmpeg.ts`.
   - Probe durasi `videoUrl` (`V`), `audioUrl` (`A_dlg`), dan `sfxAudioUrl` (`A_sfx`).
   - **Penyelarasan Durasi**:
     - Jika `A_dlg > V`: perpanjang video dengan `tpad=stop_mode=clone:stop_duration=<selisih>` (atau opsi *stretch* ringan `setpts` bila `selisih <= 15%`), sehingga dialog tidak pernah terpotong.
     - Jika `V > A_dlg`: tambahkan silence di akhir dialog (`apad`) sepanjang `V`.
   - **Mixing Audio (`filter_complex`)**:
     - Audio bawaan video: dimatikan secara default saat `audioMode === 'separate'` (atau dicampur pelan bila `keepVideoAudio: true`, mis. `-18 dB`).
     - Trek dialog (`audioUrl`): `volume=1.0`, dinormalisasi (`loudnorm`).
     - Trek SFX (`sfxAudioUrl`): `volume=0.45` (atau dikonfigurasi) dengan opsi *sidechain ducking* terhadap dialog.
   - **Output**: simpan ke `static/composed/<uuid>.mp4`, buat poster via `extractVideoPoster()`, dan perbarui `storyboards.composedVideoUrl`.
   - **Integrasi Otomatis**: dipanggil di akhir `handleVideoComplete()` (`backend/src/services/generation.ts`) ketika `episode.audioMode === 'separate'` dan shot memiliki `audioUrl` atau `sfxAudioUrl`. Kegagalan mux dicatat sebagai warning tanpa menggagalkan `videoUrl` mentah.

2. **Episode Merge Mixing (`mergeEpisodeVideos()` di `backend/src/services/ffmpeg-merge.ts`)**:
   - **Prioritas sumber klip**: `sb.composedVideoUrl || sb.videoUrl` (jika `useMixedAudio !== false`), agar video shot yang sudah ter-mux dialog & SFX otomatis dipakai saat merge.
   - **Normalisasi Klip Sebelum Concat**:
     - Setiap klip dipastikan memiliki stream video (`fps`, resolusi seragam, `yuv420p`) dan stream audio (`48kHz`, stereo). Klip hening yang tidak punya stream audio disuntikkan `anullsrc` sehingga `concat` tidak gagal atau mengalami *audio drift*.
     - Hitung peta waktu aktual per shot (`startSec`, `endSec`) dari `ffprobe` pasca-normalisasi.
   - **Layering BGM & Voiceover Episode**:
     - **`episode.bgmTracks`** (multi-fase, mis. Fase 1/2/3): petakan waktu mulai/selesai berdasarkan kelompok shot, tambahkan `afade=t=in` & `afade=t=out` (1,5 detik) agar perpindahan musik mulus.
     - **`episode.bgmAudioUrl`** (single BGM fallback): `-stream_loop -1` dipotong sepanjang durasi total episode dengan fade-out 2 detik di akhir.
     - **`episode.voiceAudioUrl`**: dipakai pada jalur dialog bila tidak bentrok dengan dialog per shot (atau opsi `preferEpisodeVoice`).
     - **Auto-Ducking (`sidechaincompress`)**: trek dialog mengompres level BGM otomatis saat karakter bicara (`threshold=-30dB`, `ratio=4`, `attack=150ms`, `release=500ms`), diakhiri `loudnorm=I=-16:TP=-1.5:LRA=11`.

#### A.2 Endpoint & UI
- `POST /api/v1/storyboards/:id/mux-audio` di `backend/src/routes/storyboards.ts` untuk re-mux manual dengan parameter `{ keep_video_audio, dialogue_volume, sfx_volume }`.
- Perluas `POST /api/v1/merge/episodes/:id/merge` di `backend/src/routes/merge.ts` dengan opsi `{ use_mixed_audio, include_bgm, bgm_volume, auto_ducking, keep_video_audio }`.
- UI di `frontend/app/views/drama/episode.vue`: panel kontrol mixing di tab **Export** serta badge status audio ter-mux & tombol *"Mux Audio"* di kartu shot.

---

### Pilar B — Integrasi Blender Headless (`blender -b`)

#### B.1 Utilitas CLI: `backend/src/utils/blender.ts`
- Mirip `backend/src/utils/ffmpeg.ts`:
  - Resolusi binary dari `process.env.BLENDER_BIN` → `PATH` (`blender`) → direktori instalasi standar (Windows `C:\Program Files\Blender Foundation\Blender *\blender.exe`, Linux/macOS).
  - `checkBlenderSuite()` menjalankan `blender --version` dengan timeout aman dan cache status sukses.

#### B.2 Skrip Python Blender (`backend/scripts/blender/`)
1. **`blocking_still.py`** (evolusi dari `alat/denah.py` di `DRAMA-AI.md`):
   - Membaca file JSON konfigurasi shot berisi: resolusi, rasio aspek, panjang lensa (dipetakan dari `shotType`: ECU=85mm, MCU=50mm, MS=35mm, WS=24mm), sudut kamera (`angle`), daftar karakter (posisi XYZ, arah hadap, pose `standing`/`sitting`, warna proxy), daftar properti kotak proxy, dan daftar pass (`rgb`, `depth`).
   - Merender dengan Cycles headless (16 samples + denoiser) ke file PNG (`blocking.png` dan opsional `blocking_depth.png`).
2. **`blocking_sequence.py`** (Checkpoint Per Frame):
   - Menerima `keyframes` (keadaan `t=0` → `t=duration` untuk kamera dan karakter).
   - Mengatur `scene.render.use_overwrite = False` agar Blender melewati frame yang sudah valid di disk dan otomatis melanjutkan dari frame terakhir jika proses sempat terhenti.
   - Menghasilkan `frame_0001.png .. frame_NNNN.png` (dan pass depth jika diminta) sebagai input ControlNet / video-to-video di ComfyUI.

#### B.3 Service, Routes, & UI
- **Service baru:** `backend/src/services/blender-render.ts` dengan concurrency queue (maks 1 proses aktif agar CPU/GPU lokal tidak tercekik).
- **Routes baru:** `backend/src/routes/blender.ts` (didaftarkan di `backend/src/index.ts`):
  - `POST /api/v1/storyboards/:id/blender-blocking` → render still 3D, simpan ke `static/blender/`, update `blenderBlockingUrl` + `blenderParams`, dan opsional set sebagai `firstFrameImage`.
  - `POST /api/v1/storyboards/:id/blender-sequence` → render frame sequence dengan checkpoint per frame.
- **Settings:** Tambah `GET/PUT /api/v1/settings/blender` di `backend/src/routes/settings.ts` + kartu status di `frontend/app/pages/settings.vue`.
- **UI Workbench (`episode.vue`):** Modal/drawer **"Denah 3D (Blender)"** pada panel referensi shot (atur pose, jarak meter, rotasi tokoh, lensa, sudut kamera) dengan tombol cepat *"Jadikan Keyframe Realistis"* (memanggil `generateImage` menggunakan hasil denah + foto karakter/scene).

---

### Pilar C — Lip-Sync & Audio-Driven Video Generation (> 15 Detik)

#### C.1 Pemecahan Audio > 15 Detik: `backend/src/services/audio-chunking.ts`
- Gunakan FFmpeg `silencedetect` (`noise=-35dB:d=0.25`) untuk mencari jeda alami sebelum batas durasi segmen (mis. `maxChunkSeconds = 14.0` untuk H3 24fps dengan `17k + 5` frame, atau sesuai batas preset model).
- Jika tidak ada jeda hening yang cukup dekat, cari titik energi terendah di jendela ±1,5 detik sebelum batas maksimal, lalu potong dengan fade mikro 10ms agar bebas *click*.
- Hasilkan manifest chunk untuk `sys_task.params`.

#### C.2 Klien & Workflow ComfyUI: `backend/src/services/comfyui-client.ts` + `backend/workspace/workflows/`
- Fungsi helper untuk Pod RunPod/Vast.ai:
  - `uploadImageToComfyUI(baseUrl, apiKey, localPath)` → `POST /upload/image`
  - `uploadAudioToComfyUI(baseUrl, apiKey, localPath)` → `POST /upload/image` / `/upload/audio` (mengembalikan nama file di direktori input ComfyUI)
  - `inspectComfyNodes(baseUrl, apiKey)` → cek ketersediaan node wajib di `/object_info` sebelum menjalankan task berbayar (fail-fast dengan pesan yang jelas).
- Preset workflow JSON yang dapat dipilih pada konfigurasi provider `runpod` / `vastai`:
  1. **`h3_audio_driven.json`**: `MolmoH3ReferenceToVideo` + `MiniMaxH3AudioLatentControlT8` (mengikuti resep terbukti di `DRAMA-AI.md`), menerima `<Picture 1..N>` + audio chunk (`17k + 5` frame).
  2. **`wan_s2v.json` / `infinitetalk.json`**: alternatif speech-to-video open-weights.
  3. **`lipsync_postpass.json`** (LatentSync / MuseTalk): menerima video yang sudah jadi + audio dialog untuk sinkronisasi ulang area bibir saja.

#### C.3 Chained Generation & Recovery
- Di `backend/src/services/generation.ts` dan `backend/src/services/adapters/runpod-video.ts` + `vastai-video.ts`:
  - Jika `drivenAudioUrl` terdiri dari `N > 1` chunk:
    1. Render chunk `0` dengan `firstFrameImage` / `referenceImageUrls`.
    2. Download hasil chunk `0`, ekstrak frame terakhir via FFmpeg ke `lastFramePath` (checkpoint di disk).
    3. Render chunk `1` menggunakan `lastFramePath` sebagai `firstFrameImage` + `chunk_1.wav`, dan seterusnya.
    4. Setelah semua chunk selesai, gabungkan video chunk via FFmpeg dan **re-mux dengan `sb.audioUrl` utuh** agar audio tidak memiliki sambungan.
  - Jika task gagal di chunk ke-`m`, `recoverVideoTask()` melanjutkan dari chunk ke-`m` tanpa mengulang chunk `0..m-1`.
- Tambah endpoint `POST /api/v1/storyboards/:id/lipsync` di `backend/src/routes/storyboards.ts` untuk memicu two-stage lip-sync pada shot yang sudah memiliki video.

---

## 6. Daftar File yang Akan Dibuat / Diubah

| File | Aksi | Ringkasan Perubahan |
|---|---|---|
| `backend/src/db/schema.ts` | Ubah | Tambah `blenderBlockingUrl`, `blenderParams` di `storyboards` |
| `backend/src/db/sqlite-schema.ts` | Ubah | Migrasi idempoten `ALTER TABLE storyboards ADD COLUMN ...` |
| `backend/src/services/ffmpeg-audio-mix.ts` | Buat | `muxShotAudio()` dan helper normalisasi + mixing multi-track `filter_complex` |
| `backend/src/services/ffmpeg-merge.ts` | Ubah | Prioritaskan `composedVideoUrl`, normalisasi stream, mix `bgmTracks`/`bgmAudioUrl` + auto-ducking |
| `backend/src/routes/merge.ts` | Ubah | Terima parameter opsi mixing audio di `POST /episodes/:id/merge` |
| `backend/src/routes/storyboards.ts` | Ubah | Tambah `POST /:id/mux-audio` dan `POST /:id/lipsync` |
| `backend/src/services/generation.ts` | Ubah | Auto-mux pasca-video selesai, orkestrasi chunking > 15s & recovery per chunk |
| `backend/src/services/reference-audio.ts` | Ubah | Pisahkan jalur validasi *cloud timbre reference* (≤15s) vs *driven audio* |
| `backend/src/routes/tasks.ts` | Ubah | Teruskan `driven_audio_url` dan `audio_driven_mode` pada payload `POST /tasks` |
| `backend/src/services/audio-chunking.ts` | Buat | Pemecahan audio > 15s di titik hening + validasi panjang frame (`17k+5` / preset) |
| `backend/src/services/comfyui-client.ts` | Buat | Upload image/audio ke ComfyUI pod, preflight `/object_info`, builder graph JSON |
| `backend/workspace/workflows/*.json` | Buat | Template workflow `h3_audio_driven.json`, `wan_s2v.json`, `lipsync_postpass.json` |
| `backend/src/services/adapters/types.ts` | Ubah | Tambah field `drivenAudioUrl`, `audioDrivenMode`, `workflowPreset` di `VideoGenerationRecord` |
| `backend/src/services/adapters/runpod-video.ts` | Ubah | Gunakan workflow ComfyUI nyata + aset terunggah (bukan graph dummy) |
| `backend/src/services/adapters/vastai-video.ts` | Ubah | Gunakan workflow ComfyUI nyata + aset terunggah (bukan graph dummy) |
| `backend/src/utils/blender.ts` | Buat | Deteksi `BLENDER_BIN` & `checkBlenderSuite()` |
| `backend/scripts/blender/blocking_still.py` | Buat | Render still blocking 3D + depth pass via `bpy` |
| `backend/scripts/blender/blocking_sequence.py` | Buat | Render frame sequence dengan checkpoint (`use_overwrite = False`) |
| `backend/src/services/blender-render.ts` | Buat | Queue & runner Blender headless + penyimpan hasil ke `storage/blender/` |
| `backend/src/routes/blender.ts` | Buat | Endpoint `/blender-blocking` dan `/blender-sequence` |
| `backend/src/routes/settings.ts` | Ubah | Tambah `GET/PUT /settings/blender` |
| `backend/src/index.ts` | Ubah | Daftarkan route `/blender` |
| `frontend/app/composables/useApi.ts` | Ubah | Tambah wrapper API untuk `muxAudio`, `lipsync`, `blender`, dan parameter `merge` |
| `frontend/app/pages/settings.vue` | Ubah | Tambah bagian status/konfigurasi Blender CLI & preset workflow ComfyUI |
| `frontend/app/views/drama/episode.vue` | Ubah | Tambah UI opsi mixing di Export, tombol Mux/Lip-Sync di shot, dan modal Denah 3D Blender |
| `frontend/app/locales/*.json` | Ubah | Tambah terjemahan key baru (minimal `id.json`, `en.json`, dan locale aktif lainnya) |
| `backend/tests/*.test.ts` | Buat | Unit & integration test untuk FFmpeg mixing, audio chunking, Blender wrapper, dan adapter |

---

## 7. Langkah Implementasi Berurutan (Fase)

### Fase 1 — FFmpeg Audio Muxing & Mixing (Prioritas Pertama)
1. Implementasikan `backend/src/services/ffmpeg-audio-mix.ts` (`muxShotAudio` + helper `buildEpisodeAudioFilter`).
2. Perbarui `backend/src/services/ffmpeg-merge.ts` dan `backend/src/routes/merge.ts` agar:
   - memakai `sb.composedVideoUrl || sb.videoUrl`,
   - menormalisasi klip hening/non-audio sebelum concat,
   - menggabungkan `bgmTracks` / `bgmAudioUrl` / `voiceAudioUrl` dengan `sidechaincompress` + `loudnorm`.
3. Hubungkan auto-mux di `handleVideoComplete()` (`generation.ts`) dan route `POST /storyboards/:id/mux-audio`.
4. Tambah kontrol mixing di tab Export & kartu shot di `episode.vue` + `useApi.ts`.
5. **Verifikasi Fase 1:**
   - Buat test `backend/tests/ffmpeg-audio-mix.test.ts` (menguji pembuatan argumen FFmpeg, kasus audio > durasi video, klip tanpa stream audio, dan integrasi merge end-to-end dengan klip sample mini).
   - Jalankan `npm run typecheck` di `backend/` dan `node --test backend/tests/ffmpeg-audio-mix.test.ts`.

### Fase 2 — Integrasi Blender Headless
1. Implementasikan `backend/src/utils/blender.ts` dan route `GET/PUT /settings/blender`.
2. Tulis `backend/scripts/blender/blocking_still.py` dan `blocking_sequence.py`.
3. Tambah kolom `blenderBlockingUrl`, `blenderParams` di `schema.ts` & `sqlite-schema.ts`.
4. Buat `backend/src/services/blender-render.ts` dan `backend/src/routes/blender.ts`.
5. Tambah UI deteksi Blender di `settings.vue` dan modal **Denah 3D (Blender)** di `episode.vue`.
6. **Verifikasi Fase 2:**
   - Buat test `backend/tests/blender-integration.test.ts` (uji parsing JSON konfigurasi, degradasi elegan saat Blender tidak terpasang, dan eksekusi nyata bila `BLENDER_BIN` tersedia).

### Fase 3 — Audio Chunking (> 15s) & ComfyUI Audio-Driven / Lip-Sync
1. Buat `backend/src/services/audio-chunking.ts` dengan FFmpeg `silencedetect` + pemotongan frame-aligned.
2. Buat `backend/src/services/comfyui-client.ts` dan template workflow JSON (`h3_audio_driven.json`, `wan_s2v.json`, `lipsync_postpass.json`).
3. Perbarui `reference-audio.ts`, `tasks.ts`, `types.ts`, `runpod-video.ts`, `vastai-video.ts`, dan `generation.ts` untuk:
   - upload media ke ComfyUI,
   - eksekusi multi-chunk berantai (*last-frame chaining*),
   - recovery per chunk di `recoverVideoTask()`,
   - endpoint `POST /storyboards/:id/lipsync`.
4. Perbarui UI `episode.vue` & `settings.vue` untuk memilih workflow audio-driven dan tombol *Lip-Sync*.
5. **Verifikasi Fase 3:**
   - Buat test `backend/tests/audio-chunking-and-comfy.test.ts` (mock server ComfyUI untuk menguji upload media, pembagian chunk > 15s, chaining `last_frame`, dan recovery chunk yang gagal).

### Fase 4 — Blender Frame-Sequence Checkpoint + ComfyUI ControlNet
1. Hubungkan output `blocking_sequence.py` (`frame_0001..NNNN.png` + depth/pose pass) ke `comfyui-client.ts` (`VHS_LoadImagesPath` / `ControlNetApply`).
2. Pastikan checkpoint per frame di Blender dan checkpoint per chunk di `sys_task` bekerja bersama sehingga kegagalan render hanya mengulang segmen yang belum selesai.
3. **Verifikasi Fase 4:**
   - Uji resume `blocking_sequence.py` saat sebagian frame sudah ada di disk, serta validasi payload workflow ControlNet ke mock ComfyUI.

---

## 8. Risiko & Mitigasi

| Risiko | Mitigasi |
|---|---|
| Durasi audio dialog melebihi durasi video hasil AI, menyebabkan dialog terpotong | `muxShotAudio()` otomatis mendeteksi `durasiAudio > durasiVideo` via `ffprobe` dan memperpanjang frame akhir (`tpad=stop_mode=clone`) agar dialog utuh. |
| Beberapa klip di episode tidak memiliki audio stream sehingga FFmpeg `concat` gagal | Lakukan normalisasi stream sebelum concat dengan menyuntikkan `anullsrc` (`48kHz stereo`) pada klip tanpa stream audio. |
| Audio > 15 detik dipotong paksa di tengah kata sehingga lip-sync dan intonasi rusak | `audio-chunking.ts` memprioritaskan pemotongan di titik hening (`silencedetect`), dan setelah video chunk digabung, audio asli utuh di-mux ulang menimpa sambungan. |
| Pod ComfyUI (RunPod/Vast.ai) tidak memiliki custom node/model yang dibutuhkan | `comfyui-client.ts` mengecek `/object_info` sebelum submit job dan langsung memberi pesan error spesifik node/model apa yang kurang. |
| Pengguna belum menginstal Blender di mesin lokal/server | `checkBlenderSuite()` melakukan pengecekan aman tanpa crash; fitur Blender berstatus opsional dengan panduan path/instalasi di `settings.vue`, sementara alur utama tetap berjalan normal. |
| Proses Blender CPU/GPU berat berjalan bersamaan dan membuat sistem hang | `blender-render.ts` menerapkan antrean internal (concurrency = 1) dan batas timeout per render. |

---

## 9. Kriteria Selesai (Definition of Done)

1. **FFmpeg Muxing & Mixing:**
   - Shot dengan `videoUrl` + `audioUrl` (+ `sfxAudioUrl`) otomatis menghasilkan `composedVideoUrl` dengan dialog dan SFX sinkron tanpa memotong ucapan.
   - Merge episode menghasilkan video final dengan trek dialog + SFX + BGM (`bgmAudioUrl` atau `bgmTracks` multi-fase) yang memiliki transisi fade dan *auto-ducking*.
2. **Lip-Sync & Audio > 15 Detik:**
   - Audio berdurasi > 15 detik dapat diproses di pipeline ComfyUI (`runpod` / `vastai`) melalui pemecahan chunk otomatis + *last-frame chaining*, serta dapat di-recover per chunk.
   - Tersedia aksi *Lip-Sync Post-Pass* untuk video yang sudah ada.
3. **Blender Headless:**
   - Aplikasi mendeteksi instalasi Blender melalui `settings.vue` dan mampu merender still blocking 3D serta frame sequence ber-checkpoint langsung dari workbench `episode.vue`.
4. **Kualitas & Pengujian:**
   - `npm run typecheck` di `backend/` lulus tanpa error.
   - Seluruh unit/integration test baru maupun lama di `backend/tests/` dan `frontend/tests/` lulus 100%.
