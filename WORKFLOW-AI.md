# Workflow AI Huobao Drama

**Cara menjalankan.** Berikan instruksi berikut kepada agen AI yang memiliki akses terminal dan repositori Huobao Drama.

> Baca WORKFLOW-AI.md dan jalankan alurnya langsung pada aplikasi. Gunakan brief berikut: [tempel cerita atau lokasi berkas, judul proyek/episode, serta hasil yang diminta]. Jika memakai proyek atau episode yang sudah ada, gunakan ID atau nama berikut: [isi jika ada]. Pengaturan produksi dan batas biaya: [isi jika ada].

## 1. Tentukan target dan cek progres

1. Ambil cerita, proyek/episode tujuan, hasil yang diminta, rasio, gaya visual, bahasa dialog, serta provider dan batas biaya dari brief atau pengaturan yang sudah disimpan. Jika hasil tidak disebutkan, targetkan satu video episode final. Untuk proyek baru, gunakan bahasa cerita dan gunakan rasio 9:16 bila brief menyebut drama vertikal.
2. Baca status proyek dan episode sebelum membuat apa pun. Gunakan ID yang diberikan atau cocokkan judul secara unik. Lanjutkan dari tahap pertama yang belum selesai. Pertahankan naskah, aset, shot, dan video yang masih sesuai dengan brief.
3. Jalankan tahap yang dapat dikerjakan dengan data dan izin yang tersedia. Minta satu klarifikasi terfokus jika cerita belum tersedia atau target operasi tulis ambigu. Jika konfigurasi provider atau izin biaya belum tersedia, selesaikan tahap tanpa biaya yang masih bisa dikerjakan, lalu laporkan kebutuhan spesifiknya. Gunakan pengaturan aplikasi untuk kredensial dan hilangkan token dari keluaran serta log yang dibagikan.

## 2. Siapkan aplikasi lokal

Jalankan dari direktori root. Cek health terlebih dulu. Jika backend dan frontend sudah tersedia, lanjutkan dengan layanan tersebut.

```powershell
Invoke-RestMethod -Uri 'http://localhost:5679/api/v1/health' -TimeoutSec 5
```

Jika layanan perlu dijalankan di Windows, cek Node.js dan npm. Pasang dependensi yang belum tersedia dengan `npm --prefix backend ci` dan `npm --prefix frontend install` pada direktori terkait. Jalankan launcher berikut tanpa membuka browser atau dialog.

```powershell
powershell.exe -NoProfile -File .\scripts\start-app.ps1 -Action Start -NoBrowser -NoDialogs -NoProgress
Invoke-RestMethod -Uri 'http://localhost:5679/api/v1/health' -TimeoutSec 5
```

Backend siap saat health mengembalikan `status: ok`. Jika menggunakan UI, cek juga `http://localhost:3013`. Alternatif jika launcher gagal adalah menjalankan `npm run dev:backend` dan `npm run dev:frontend` di dua sesi terminal. Jika port bentrok, identifikasi layanannya sebelum mengambil tindakan. Periksa model Text, Image, Video, dan konfigurasi audio yang diperlukan di **Settings**. Cek FFmpeg/FFprobe untuk tahap audio, mux, dan ekspor.

## 3. Jalankan produksi episode

Gunakan API lokal atau UI workbench. Untuk API, tambahkan awalan `http://localhost:5679/api/v1` ke rute di bawah. Periksa kontrak payload di [useApi.ts](frontend/app/composables/useApi.ts) dan handler terkait di [backend/src/routes](backend/src/routes) sebelum mengirim permintaan tulis. Respons API reguler membungkus hasil dalam `data`, sedangkan health mengembalikan objek langsung.

| Tahap | Tindakan agen dan hasil yang harus diperiksa |
| --- | --- |
| Proyek dan episode | Gunakan `GET /dramas` dan `GET /dramas/{dramaId}` untuk menemukan target. Buat lewat `POST /dramas` dan `POST /episodes` bila belum ada. Catat kedua ID dan simpan cerita, gaya visual, serta pengaturan produksi yang disepakati. |
| Naskah | Di **Script**, simpan cerita di **Raw Content**, lalu jalankan **AI Rewrite**. Jalur API menggunakan `POST /agent/script_rewriter/chat` dengan `message`, `drama_id`, dan `episode_id`. Minta agen internal menyimpan skenario dan cek hasil tersimpan, termasuk urutan adegan dan konsistensi dialog. |
| Aset | Di **Assets**, jalankan **Extract Assets** atau gunakan `POST /episodes/{episodeId}/extract` dan pantau `GET /episodes/{episodeId}/extract-status`. Gunakan gambar yang sudah ada, unggah aset milik pengguna, atau jalankan generasi gambar sesuai brief. Pastikan karakter, lokasi, dan properti yang akan dirujuk punya referensi yang bisa diakses. |
| Storyboard | Di **Videos**, jalankan pemecahan storyboard atau gunakan alur impor aplikasi. Cek `GET /episodes/{episodeId}/storyboards` untuk urutan, durasi, dialog, serta relasi karakter, lokasi, dan properti. Isi prompt lewat UI atau `POST /episodes/{episodeId}/generate-video-prompts`, lalu pantau `GET /episodes/{episodeId}/video-prompts-status`. Cek referensi dan first frame yang diwajibkan provider. |
| Audio | Jika episode memakai `separate`, buat atau unggah dialog sebelum render audio-driven. Untuk TTS, gunakan **Generate Audio** atau `POST /storyboards/{shotId}/generate-audio`. Cek konsistensi suara dan pastikan audio bisa diputar. Tambahkan SFX dan BGM bila diminta. Jika episode memakai `native`, pilih model yang mendukung audio native dan cantumkan dialog serta arahan suara dalam prompt video. |
| Video | Render satu shot representatif terlebih dahulu melalui **Generate Video** atau `POST /tasks` dengan `type: video`. Cek framing, identitas tokoh, gerak, durasi, dan sinkronisasi bibir jika relevan. Teruskan ke shot yang masih kurang setelah sampel lolos. Pada mode audio terpisah, cek hasil mux dan gunakan `POST /storyboards/{shotId}/mux-audio` jika dialog atau SFX perlu digabung ke video. |
| Ekspor | Dari **Export**, pilih shot yang sudah lolos pemeriksaan. Via API, panggil `POST /merge/episodes/{episodeId}/merge` dengan `storyboard_ids` yang dimaksud. Sesuaikan `use_mixed_audio`, `keep_video_audio`, `include_bgm`, dan `auto_ducking` dengan mode audio serta brief. Simpan `merge_id`, lalu cari hasil dengan ID tersebut di `GET /merge/episodes/{episodeId}/merges`. |

## 4. Pantau dan verifikasi

- Catat ID task dan shot setiap kali generasi dikirim. Gunakan `GET /tasks/{taskId}` untuk status dan `GET /episodes/{episodeId}/generation-tasks` jika perlu menemukan task dari sesi sebelumnya. Tunggu beberapa detik antarpoll dan perlambat saat render panjang. Lanjutkan saat status `completed` dan media dapat diakses.
- Saat timeout atau koneksi putus setelah permintaan dikirim, baca ulang status episode atau task sebelum mengirim permintaan baru. Untuk video yang gagal, cek `GET /tasks/{taskId}/diagnostics` dan gunakan `POST /tasks/{taskId}/recover` bila task masih bisa dipulihkan dan tindakan sesuai izin. Gunakan render baru yang berpotensi ditagih ulang hanya jika biaya tersebut diizinkan. Untuk retry request video yang pengirimannya belum pasti, pertahankan `request_id` yang sama jika sudah dikirim.
- Jalankan pekerjaan provider berbayar dan pengelolaan pod sesuai izin serta batas biaya yang sudah diberikan. Jika otorisasi hanya mencakup penggunaan pod yang sudah ada, lanjutkan dengan pod tersebut.
- Untuk video final, pastikan status merge `completed`, buka media dari `merged_url`, lalu periksa durasi, rasio, urutan shot, dan trek audio. Gunakan FFprobe bila tersedia. Jika target hanya naskah, aset, atau storyboard, periksa hasil tersebut dan akhiri pada tahap yang diminta.
- Laporkan nama proyek dan episode, hasil yang selesai berikut tautan atau lokasi berkas, serta tahap yang masih terblokir jika ada. Cantumkan asumsi produksi yang memengaruhi hasil.
