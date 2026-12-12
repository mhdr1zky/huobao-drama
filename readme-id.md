# 🎬 Huobao Drama — Platform Pembuatan Drama Pendek Berbasis AI

<div align="center">

**Platform Full-Stack TypeScript untuk Otomatisasi Produksi Drama Pendek AI**

[![Node Version](https://img.shields.io/badge/Node.js-20+-339933?style=flat&logo=node.js)](https://nodejs.org)
[![Vue Version](https://img.shields.io/badge/Vue-3.x-4FC08D?style=flat&logo=vue.js)](https://vuejs.org)
[![License](https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)
[![Download](https://img.shields.io/github/v/release/mhdr1zky/huobao-drama?style=flat&logo=github&label=Download)](https://github.com/mhdr1zky/huobao-drama/releases/latest)

[English](README.md) | **Bahasa Indonesia** | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

[Fitur](#-fitur) • [Mulai Cepat](#-mulai-cepat) • [Panduan Visual](#-panduan-visual) • [Aplikasi Desktop](#-aplikasi-desktop-direkomendasikan) • [Deployment](#-deployment)

<p>
  <a href="https://api.firemux.com">
    <img src="docs/images/api-key-cta-en.svg" width="380" alt="Dapatkan API Key FireMux" />
  </a>
</p>

<p>
  <a href="https://firemux.cn/#opensource">
    <img src="docs/images/open-source-download-cta-en.svg" width="380" alt="Open Source &amp; Unduhan" />
  </a>
</p>

</div>

---

## 📖 Ringkasan Proyek

Huobao Drama adalah platform produksi drama pendek berbasis kecerdasan buatan (AI) yang mengotomatisasi seluruh alur produksi: dari naskah, desain karakter, pemecahan storyboard, hingga perakitan video akhir.

### 🎯 Nilai Utama

- **🤖 Berbasis AI**: LLM mengurai naskah dan mengekstrak tokoh, adegan/lokasi, dan storyboard.
- **🎨 Kreasi Cerdas**: Generasi gambar AI untuk desain konsisten tokoh dan latar adegan.
- **📹 Generasi Video**: Model Text-to-Video dan Image-to-Video otomatis menghasilkan klip per adegan.
- **🔄 Alur Kerja Lengkap**: Dari ide novel/naskah kasar hingga menjadi video episode utuh siap tonton.

### 🛠️ Struktur Arsitektur

```text
frontend/   — Nuxt 3 + Vue 3 + TypeScript (CSS murni tanpa framework UI)
backend/    — Hono + Drizzle ORM + Mastra AI Agents + better-sqlite3
backend/workspace/skills/ — Definisi Skill Agent (SKILL.md, dapat diedit di web)
desktop/    — Aplikasi Desktop Electron (main process + esbuild + electron-builder dmg/exe)
data/       — Aset media yang dihasilkan dan database SQLite lokal
```

---

## ✨ Fitur

### 🎭 Manajemen Karakter
- ✅ Generasi penampilan karakter dengan AI
- ✅ Batch generasi karakter sekaligus
- ✅ Unggah dan kelola foto referensi karakter

### 🎬 Tugas Video
- ✅ Pembuatan tugas video otomatis berbasis AI
- ✅ Prompt visual adegan & prompt gerak kamera otomatis
- ✅ Generasi video massal (batch) per tugas episode

### 🎥 Generasi Video
- ✅ Text-to-video & Image-to-video
- ✅ FFmpeg untuk penggabungan per adegan dan pemrosesan subtitle
- ✅ Penggabungan satu episode penuh dan ekspor MP4

### 📦 Manajemen Aset
- ✅ Pustaka aset terpadu (Karakter, Adegan, Properti)
- ✅ Penyimpanan data lokal tanpa ketergantungan server cloud eksternal
- ✅ Pelacakan progres generasi tugas

### 🤖 AI Agents
Dilengkapi 4 Agent bawaan berbasis Mastra framework:

| Agent | Peran / Tugas |
|---|---|
| `script_rewriter` | Mengubah novel/teks kasar → naskah terformat dengan adegan & dialog |
| `extractor` | Ekstraksi otomatis tokoh, adegan, dan properti beserta deduplikasi |
| `storyboard_breaker` | Pemecahan naskah menjadi adegan storyboard terukur |
| `prompt_generator` | Pembuatan prompt gambar konsisten dan prompt video gerak |

### 🌐 Antarmuka Multi-Bahasa
Tersedia dalam **English / Bahasa Indonesia / 中文 / 日本語 / 한국어**, dengan pengaturan global untuk bahasa konten yang dihasilkan oleh AI.

### 🔌 Dukungan Provider Luas (Termasuk Custom API & GPU Pod)

| Tipe | Provider yang Didukung |
|---|---|
| **Teks** | OpenAI (dan gateway kompatibel seperti OpenRouter/DeepSeek/SiliconFlow/Ollama), Gemini, Volcengine, Custom API |
| **Gambar** | OpenAI (DALL-E / Flux via OpenAI-compatible), Gemini, Volcengine, Custom API |
| **Video** | Volcengine Seedance 2.0 (Standard / Fast / Mini), MiniMax H3, Alibaba Wan 3.0, **Vast.ai GPU Pod Auto-Rental (ComfyUI)**, Custom Video API |

---

## 🚀 Mulai Cepat

### 📋 Kebutuhan Sistem

| Perangkat Lunak | Versi Minimal | Keterangan |
|---|---|---|
| **Node.js** | 20+ | Runtime backend & frontend |
| **npm** | 9+ | Package manager |

> **Tanpa Instalasi Database**: Menggunakan SQLite bawaan (`better-sqlite3` + WAL mode) dalam satu file di folder data lokal.  
> **Tanpa Instalasi FFmpeg**: Binary FFmpeg dan FFprobe sudah terpaket otomatis melalui dependensi npm.

### ⚙️ Variabel Lingkungan

Konfigurasi bersifat opsional dengan nilai bawaan siap pakai:

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `SQLITE_PATH` | `<repo>/data/huobao.sqlite3` | Lokasi file database SQLite |
| `PORT` | `5679` | Port layanan backend |
| `STORAGE_PATH` | `<repo>/data/static` | Direktori file media hasil render |
| `WORKSPACE_PATH` | `backend/workspace` | Direktori prompt & skill agent |
| `FRONTEND_DIST` | `frontend/dist` | Direktori hasil build statis frontend |

> **Catatan**: Untuk teks dan gambar, aktifkan **Mode Agent AI** agar agent menyimpan hasil ke Huobao melalui MCP tanpa API key di Huobao. Mode API tetap tersedia di Pengaturan. [Panduan Mode Agent AI](docs/mode-agent-ai.md).

### 📥 Pemasangan Dependensi

```bash
# Clone repositori
git clone https://github.com/mhdr1zky/huobao-drama.git
cd huobao-drama

# Pasang dependensi launcher LAN
npm ci

# Pasang dependensi backend
cd backend && npm install

# Pasang dependensi frontend
cd ../frontend && npm install
```

### 🎯 Menjalankan Aplikasi

#### Linux Mint dan desktop Linux

Klik dua kali **Huobao Drama.desktop** di folder proyek. Jika peluncur belum ada atau folder proyek dipindahkan, buat ulang dengan menjalankan `bash start-linux.sh --install-shortcut` dari folder utama proyek. Jika Thunar menampilkan peringatan peluncur, pilih **Mark Executable** atau **Tandai sebagai dapat dieksekusi**. Peluncur memasang dependensi npm pada penggunaan pertama dan membuka browser di `http://127.0.0.1:3013` setelah UI dan API siap.

Gunakan Node.js 22.12 atau lebih baru. Jika Node.js sistem lebih lama, jalankan perintah berikut sekali dari folder utama proyek untuk memasang Node.js 24 khusus proyek.

```bash
npm install --prefix tmp/linux-node --no-save --no-package-lock node@24
```

Biarkan jendela peluncur terbuka selama memakai aplikasi. Tekan **Ctrl+C** untuk menghentikannya. Peluncur juga bisa dijalankan dengan `./start-linux.sh`. Log startup tersedia di `tmp/linux-launcher/`. Aplikasi mendengarkan di komputer ini pada port 3013 dan 5679.

#### Cara 1: Menggunakan Skrip Cepat Windows (Rekomendasi)
Klik ganda file `start.bat` di folder utama proyek, atau jalankan via terminal:
```cmd
.\start.bat
```
Skrip ini menyalakan layanan secara tersembunyi dan membuka `http://127.0.0.1:3013` setelah backend, frontend, serta koneksi API melalui frontend siap.

Akses LAN aktif secara default. Dari perangkat yang terhubung ke jaringan yang sama, buka [http://aivideo.local](http://aivideo.local). Nama ini diumumkan lewat multicast DNS (mDNS). Jika perangkat tidak bisa menerjemahkan nama tersebut, buka `http://<IPv4-PC>` menggunakan alamat Wi-Fi atau Ethernet PC yang menjalankan aplikasi. Jika keduanya tidak bisa dibuka, periksa bahwa jaringan mengizinkan komunikasi antarperangkat dan Windows Firewall mengizinkan Node.js pada TCP 80 serta UDP 5353.

Gunakan akses ini di jaringan tepercaya. Perangkat yang dapat membuka aplikasi berbagi proyek dan pengaturan di PC tersebut. Untuk memulai dengan akses LAN nonaktif, set `HUOBAO_LAN=0` sebelum menjalankan `start.bat restart`. Log akses LAN tersedia di `lan.runtime.log` dan `lan.error.log`.

Saat launcher bekerja, jendela progres menampilkan pemeriksaan awal, status backend dan frontend, validasi koneksi API, serta waktu berjalan. Indikator bergerak selama menunggu layanan siap. Setelah berhasil, jendela menampilkan status siap lalu menutup otomatis; bila gagal, rincian masalah dan tombol **Buka log** tetap tersedia. Tombol **Sembunyikan** menyembunyikan progres sementara startup tetap berjalan. Untuk menjalankan launcher tanpa antarmuka progres, gunakan opsi PowerShell `-NoProgress`; `-NoDialogs` juga menonaktifkan antarmuka ini untuk pengujian otomatis.

- Klik ganda: mulai aplikasi atau pulihkan layanan yang mati. Jika layanan yang diaktifkan sudah sehat, muncul konfirmasi untuk menghentikannya.
- `start.bat start`: pastikan aplikasi berjalan dan mulai akses LAN jika diaktifkan.
- `start.bat stop`: hentikan proses aplikasi dari folder proyek ini.
- `start.bat restart`: mulai ulang aplikasi beserta akses LAN.
- `start.bat status`: tampilkan status kesiapan dan PID setiap layanan di terminal.

Launcher memeriksa Node.js, berkas dependensi, dan modul SQLite sebelum menjalankan backend. Jika port digunakan aplikasi lain, launcher menampilkan PID pemilik port dan tidak menghentikannya. Kegagalan startup ditampilkan dengan lokasi log; browser tidak dibuka jika salah satu layanan belum siap.

Log tersedia di folder utama: `backend.runtime.log`, `backend.error.log`, `frontend.runtime.log`, dan `frontend.error.log`. Satu generasi log sebelumnya disimpan dengan akhiran `.previous.log`. Pemeriksaan launcher terisolasi dapat dijalankan melalui `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-start-app.ps1`.

#### Cara 2: Manual Development Mode
Jalankan di dua jendela terminal:

```bash
# Terminal 1: Backend (port 5679)
cd backend
npm run dev

# Terminal 2: Frontend (port 3013)
cd frontend
npm run dev
```

Buka browser di: `http://localhost:3013`.

---

## 📖 Panduan Visual

Ekspor PDF episode memisahkan **Referensi Aset** (karakter, lokasi, properti, dan arahan suara) dari **Storyboard per Bagian**. Di dialog ekspor, pilih batas durasi 5, 10, 15, atau 30 detik (default 30), pilih file referensi atau bagian storyboard, lalu klik **Cetak / Simpan PDF Terpilih** untuk menyimpan masing-masing file. **Unduh HTML Cetak** dan **Salin Teks AI** juga mengikuti file yang dipilih.

Tombol **Generate Video** di aplikasi tetap bekerja per shot. Untuk Alibaba atau generator yang menerima satu video berisi beberapa shot, pilih bagian lalu gunakan **Salin Prompt Bagian**: prompt gabungan tersebut merupakan satu permintaan video maksimal 30 detik, dengan timeline tiap shot di dalamnya. Prompt yang sama juga tercantum di PDF bagian tersebut. Unggah gambar referensi melalui input referensi generator.

PDF storyboard memakai format ringkas **Video Generation Brief**: pengaturan keluaran, aturan generasi, ID referensi aset, timeline shot lokal, dan kontinuitas. Instruksi, visual, dan dialog hanya dicantumkan sekali; teks yang disalin memakai data yang sama. Prompt keyframe dan detail audio tambahan bersifat opsional. Jika dialog berada pada shot yang melewati batas file, teksnya diberi label **Unassigned source dialogue** dan perlu dialokasikan waktunya sebelum generasi agar AI tidak mengulang seluruh dialog di setiap fragmen.

Pembagian menggunakan rentang waktu tetap: dengan batas 30 detik, Bagian 1 mencakup 0-30 detik (30 detik pertama), Bagian 2 mencakup 30-60 detik, lalu 60-90 detik, dan seterusnya. Bagian terakhir dapat lebih pendek. Shot yang melewati batas waktu dipecah menjadi fragmen dengan nomor shot asli, rentang waktu sumber, dan petunjuk kelanjutan. Setiap storyboard menunjuk ke file referensi aset terpisah dan frame akhir bagian sebelumnya. Untuk shot terpecah, tinjau alokasi aksi/dialog sebelum generasi agar naskah sumber tidak diulang di tiap fragmen. Pilih batas sesuai kemampuan model video yang digunakan.

Alur lengkap pembuatan drama dari novel hingga video selesai:

1. **Langkah 1 · Buat Proyek**: Pilih rasio layar (16:9 horizontal atau 9:16 vertikal) dan gaya visual seni.
2. **Langkah 2 · Atur Layanan AI**: Buka Pengaturan untuk mengaktifkan [Mode Agent AI](docs/mode-agent-ai.md) atau mengatur provider API langsung.
3. **Langkah 3 · Tahap Naskah**: Tempel novel/teks sumber dan klik **AI Rewrite** untuk memecahnya ke format naskah drama.
4. **Langkah 4 · Ekstraksi Aset**: Klik ekstraksi karakter & adegan, lalu hasilkan gambar referensi konsisten.
5. **Langkah 5 · Storyboard & Video**: Jalankan pemecahan storyboard, tinjau prompt video tiap adegan, dan klik **Generate Video**.
6. **Langkah 6 · Penggabungan (Merge) & Ekspor**: Pilih adegan yang sudah selesai dirender dan klik gabung untuk mengekspor episode utuh.

---

## 🖥️ Aplikasi Desktop (Direkomendasikan)

Installer mandiri tersedia di [GitHub Releases](https://github.com/mhdr1zky/huobao-drama/releases/latest) untuk **Windows x64** dan **macOS (Apple Silicon & Intel)**.

Untuk mem-package sendiri dari source code:
```bash
npm run dist        # Menghasilkan macOS dmg
npm run dist:win    # Menghasilkan Windows Setup.exe
```

---

## Pascaproduksi H3 dan pengukuran lip-sync

- Dari tab **Video**, buka **Pascaproduksi H3** pada shot yang sudah mempunyai video. Pilih wajah untuk FaceRefine bila diperlukan, lalu aktifkan **DLSS 2×** bila worker mendukungnya. RIFE dijalankan pada sumber 24 fps. Setelah hasil dapat diputar, pilih **Pakai versi ini** agar dipakai pada ekspor. Aplikasi memakai pod aktif atau endpoint ComfyUI yang sudah dikonfigurasi. Kebutuhan node dan model dijelaskan dalam [DRAMA-AI.md](DRAMA-AI.md#7-fase-5--sewa-dan-pasang-pod-gpu).
- Untuk **Pengukuran lip-sync**, siapkan Python dengan MediaPipe, OpenCV, dan NumPy serta `face_landmarker.task`. Atur `HUOBAO_LIPSYNC_PYTHON` ke executable Python dan `HUOBAO_LIPSYNC_MODEL` ke model pada lingkungan backend. Unggah WAV bersih penutur dan isi waktu mulai shot di WAV. Bandingkan korelasi, cakupan wajah, dan bukaan mulut saat bicara dan hening. Periksa hasil bersama pemutaran video.

## 🎨 Tech Stack

- **Backend**: Node.js 20+, Hono, Drizzle ORM, SQLite (`better-sqlite3`), Mastra AI Framework, Fluent-FFmpeg, Sharp.
- **Frontend**: Nuxt 3 (SPA mode), Vue 3, TypeScript, Pure CSS, Lucide Icons, vue-i18n.
- **Desktop**: Electron, esbuild, electron-builder.

---

## 📄 Lisensi

Proyek ini dilisensikan di bawah **[CC BY-NC-SA 4.0](LICENSE)** (Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International).

- ✅ Penggunaan pribadi, edukasi, dan proyek non-komersial dipersilakan.
- ✅ Modifikasi dan distribusi ulang diperbolehkan dengan atribusi yang sesuai dan lisensi yang sama.
- ❌ **Penggunaan komersial dilarang** tanpa izin tertulis dari pembuat asli.
