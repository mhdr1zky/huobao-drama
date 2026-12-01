# Panduan Penggunaan & Cara Kerja HuoBao Drama (`guide.md`)

Panduan lengkap untuk mengoperasikan **HuoBao Drama** dari penulisan cerita mentah, produksi aset & suara, generasi video AI (*lip-sync* / Vast.ai / RunPod / Cloud), hingga penggabungan episode final dengan dialog, SFX, dan BGM.

---

## 1. Cara Kerja Aplikasi (Arsitektur Alur Data)

Secara garis besar, aplikasi memisahkan **aset referensi visual**, **trek audio**, dan **render video per shot**, lalu menyatukan seluruhnya secara akurat pada tahap *post-processing* dan *merge* menggunakan FFmpeg:

```text
Cerita Mentah ─► AI Rewrite (Skenario) ─► Aset (Karakter, Scene, Properti)
                                                │
                                                ▼
                                        Storyboard (Per Shot)
                                                │
           ┌────────────────────────────────────┴────────────────────────────────────┐
           ▼                                                                         ▼
  Audio (ElevenLabs / Upload)                                            Visual (First Frame / Ref)
  • Dialog per shot (audio_url)                                          • Gambar Aset + Opsional
  • SFX per shot (sfx_audio_url)                                           Denah 3D Blender
  • BGM 1-episode / 3-fase (bgm_tracks)                                              │
           │                                                                         │
           └────────────────────────► Generate Video per Shot ◄──────────────────────┘
                                      • Vast.ai / RunPod (ComfyUI audio-driven + chunking >15s)
                                      • atau Cloud (Seedance 2.0 / MiniMax H3 / Wan 3.0)
                                                │
                                                ▼
                                      FFmpeg Post-Process & Merge
                                      • Mux dialog + SFX per shot -> composed_video_url
                                      • Concat semua shot + BGM + Auto-Ducking -> Video Final
```

---

## 2. Persiapan Awal (`Settings`)

Sebelum mulai memproduksi episode, buka halaman **Settings** (`frontend/app/pages/settings.vue`):

1. **AI Service Configs**:
   - **Text**: Konfigurasikan LLM untuk *AI Rewrite*, ekstraksi aset, pemecahan storyboard, dan generator prompt.
   - **Image**: Konfigurasikan model gambar (untuk potret karakter, latar scene, properti, dan keyframe).
   - **Video**: Konfigurasikan provider video yang dipakai:
     - **Vast.ai / RunPod (ComfyUI)**: Untuk kontrol penuh *audio-driven / lip-sync* (termasuk audio > 15 detik) dan workflow ControlNet.
     - **Seedance 2.0 / MiniMax H3 / Wan 3.0**: Untuk generasi video berbasis API cloud.
2. **ElevenLabs API Key**:
   - Simpan API key ElevenLabs (mendukung key utama + key cadangan) jika menggunakan mode **Audio Terpisah**.
3. **Blender Headless (Opsional)**:
   - Di tab **General → Blender Headless**, cek apakah Blender 4.x/5.x sudah terdeteksi otomatis atau masukkan path `blender.exe` secara manual.
4. **FFmpeg / FFprobe**:
   - Pastikan FFmpeg dan FFprobe tersedia (bawaan `ffmpeg-static`/`ffprobe-static` atau melalui `FFMPEG_BIN` / `FFPROBE_BIN`) agar proses muxing audio, chunking, dan merge episode berjalan lancar.

---

## 3. Panduan Penggunaan Langkah demi Langkah

### Langkah 1 — Buat Proyek Drama & Episode
1. Buat **Drama** baru di halaman utama.
2. Tentukan **Style Preset** (gaya visual konsisten untuk seluruh proyek) dan **Aspect Ratio** (`9:16` untuk drama pendek vertikal atau `16:9` untuk format layar lebar).
3. Buat **Episode** baru dan masuk ke halaman workbench episode.

---

### Langkah 2 — Masukkan Cerita & AI Rewrite (Tab `Script`)
1. Tempelkan teks cerita/novel mentah ke editor **Raw Content**.
2. Klik **AI Rewrite** agar naskah diubah menjadi skenario drama terformat (`## S01 | INT/EXT · Lokasi | Waktu`, narasi aksi, dan dialog per karakter).
   - *Alternatif hemat token:* Gunakan tombol **Prompt AI Chat** untuk menyalin prompt + cerita mentah ke AI Chat eksternal, lalu tempelkan hasilnya ke editor skenario.

---

### Langkah 3 — Produksi Aset Konsisten (Tab `Assets`)
1. Jalankan **Extract Assets** (atau **Impor JSON** dari hasil AI Chat) untuk mengisi daftar **Karakter**, **Scene (Lokasi)**, dan **Properti Kunci**.
2. Generate (atau unggah) gambar referensi untuk setiap karakter, lokasi, dan properti.
   - **Tips konsistensi:** Tuliskan detail fisik dan pakaian karakter secara spesifik (usia, wajah, warna kulit, gaya rambut, pakaian) agar wajah dan kostum tidak berubah-ubah antar-shot.

---

### Langkah 4 — Pecah Storyboard & Buat Video Prompt (Tab `Videos`)
1. Pecah skenario menjadi daftar **Storyboard (Shot)** berdurasi pendek (idealnya **4–12 detik** per shot).
2. Di setiap shot, pastikan **Karakter**, **Scene**, dan **Properti** yang tampil sudah ter-binding (*bound*).
3. Generate **Video Prompt** sehingga prompt otomatis memakai token referensi `@NamaKarakter`, `@Lokasi`, dan `@Properti`.
4. **Opsional — Kunci Komposisi dengan Denah 3D (Blender):**
   - Pada inspektor shot, klik **Denah 3D (Blender)** untuk merender posisi karakter & sudut kamera secara presisi dan memasangnya otomatis sebagai `First Frame`.
   - Klik **Frame Sequence (Checkpoint)** bila ingin menghasilkan rangkaian frame deterministik (`frame_0001..NNNN.png`) yang mendukung *resume* per frame.

---

### Langkah 5 — Produksi Audio (Tab `Audio`)
Pilih **Mode Produksi Audio** per episode:

- **Mode A — Audio Terpisah / ElevenLabs (`separate`, direkomendasikan untuk lip-sync & kontrol penuh):**
  1. Ekstrak/isi teks dialog per shot (`dialogue`).
  2. Klik **Generate Audio** (per shot atau batch untuk semua shot yang belum punya audio). Sistem otomatis memilih dan mengunci `voice_id` per karakter agar suara konsisten lintas-shot.
  3. Unggah **SFX** per shot (`sfx_audio_url`) sesuai momen adegan.
  4. Unggah **BGM** episode (`bgm_audio_url` tunggal atau `bgm_tracks` 3-fase mengikuti alur ketegangan cerita).
  5. Dengarkan dan verifikasi seluruh audio sebelum masuk ke tahap render video.

- **Mode B — Hemat: Suara Bersama Video (`native`):**
  - Berlaku untuk model video cloud bersuara (Seedance 2.0, MiniMax H3, Wan 3.0). Model video akan membuat gambar, dialog, SFX, dan musik sekaligus dari teks prompt tanpa memanggil ElevenLabs.

---

### Langkah 6 — Generate Video per Shot & Lip-Sync
1. **Menggunakan Vast.ai / RunPod (ComfyUI) pada mode `separate`:**
   - Klik **Generate Video** pada shot. Aplikasi otomatis mengirim `driven_audio_url` (trek dialog shot), `first_frame_url`, dan `reference_image_urls` dengan preset `h3_audio_driven`.
   - **Dukungan audio > 15 detik:** Jika dialog shot lebih panjang dari batas model (mis. > 14 detik), backend otomatis memecah audio di titik hening, me-render segmen berantai (*last-frame chaining*), lalu menggabungkan klip dan menempelkan audio asli penuh tanpa sambungan patah.
   - **Auto-Mux Dialog & SFX:** Setelah video selesai diunduh, backend otomatis menjalankan FFmpeg muxing untuk menggabungkan dialog (`audio_url`) + SFX (`sfx_audio_url`) ke `composed_video_url` secara non-destruktif. Jika audio lebih panjang dari video, frame akhir video diperpanjang otomatis (`tpad`) agar dialog tidak terpotong.
2. **Menggunakan Model Cloud atau Memperbaiki Video yang Sudah Ada:**
   - Gunakan tombol **Mux Audio ke Video** di inspektor shot untuk menggabungkan atau me-remix dialog + SFX ke video shot.
   - Gunakan tombol **Lip-Sync (ComfyUI)** bila bibir pada video yang sudah jadi perlu disinkronkan ulang terhadap file audio dialog.
3. **Kontinuitas Antar-Episode:**
   - Gunakan fitur **Jangkar Adegan** untuk mengambil frame akhir shot/episode sebagai acuan pembuka episode berikutnya.

---

### Langkah 7 — Gabung Lengkap 1 Episode (Tab `Export`)
1. Pilih semua shot yang sudah selesai dirender.
2. Sesuaikan opsi audio sebelum merge:
   - **Audio Shot**: aktifkan agar merge memakai `composed_video_url` (yang sudah berisi dialog + SFX).
   - **BGM**: aktifkan agar BGM (single atau 3-fase dengan *crossfade*) dilayer ke seluruh episode.
   - **Auto-Ducking**: aktifkan agar volume BGM otomatis mengecil saat ada suara dialog (*sidechain compression*) dan kembali normal saat hening.
3. Klik **Merge**. FFmpeg akan menormalisasi seluruh klip (termasuk klip hening tanpa audio stream), menyambung video, melapisi BGM, menormalkan kenyaringan (`loudnorm`), dan menghasilkan video final episode siap unduh.

---

## 4. Tips Praktis Agar Hasil Video AI Maksimal

1. **Satu penutur per shot dialog** dan gunakan framing *Medium Close-Up (MCU)* atau *Close-Up* saat tokoh berbicara agar gerakan bibir jelas dan tidak pecah.
2. **Finalisasi audio sebelum render GPU:** Pastikan intonasi, jeda, dan durasi suara ElevenLabs sudah tepat sebelum merender video di Vast.ai agar tidak membuang biaya GPU untuk render ulang.
3. **Pastikan node ComfyUI di pod Vast.ai lengkap:** Untuk `h3_audio_driven`, pastikan pod memiliki `MolmoH3ReferenceToVideo`, `MiniMaxH3AudioLatentControlT8`, `VHS_LoadAudio`, dan `VHS_VideoCombine` (atau node `WanSoundImageToVideo` / `LatentSyncNode` sesuai preset yang dipakai).
4. **Manfaatkan fitur Recovery:** Jika render terhenti atau koneksi terputus di tengah chunk pada Vast.ai/RunPod, gunakan aksi pemulihan tugas (*Recover*) agar proses melanjutkan dari chunk yang belum selesai tanpa mengulang dari awal.
