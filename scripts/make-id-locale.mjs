import fs from 'node:fs'
import path from 'node:path'

const enPath = path.resolve('frontend/app/locales/en.json')
const idPath = path.resolve('frontend/app/locales/id.json')

const idLocale = {
  "app": {
    "title": "Huobao Shorts",
    "updateAvailable": "Versi baru v{version} telah tersedia. Perbarui di Pengaturan → Tentang."
  },
  "characterVoice": {
    "title": "Suara karakter",
    "forCharacter": "Suara untuk {name}",
    "upload": "Unggah suara",
    "replace": "Ganti suara",
    "remove": "Hapus",
    "saving": "Menyimpan…",
    "empty": "Unggah rekaman suara yang jernih sebagai sampel suara karakter ini.",
    "formats": "MP3 / WAV / M4A / AAC · Hingga 20MB",
    "sample": "Sampel suara",
    "preview": "Putar sampel suara {name}",
    "saved": "Suara karakter berhasil disimpan",
    "removed": "Suara karakter berhasil dihapus",
    "invalidFormat": "Pilih file audio MP3, WAV, M4A, atau AAC",
    "tooLarge": "Ukuran audio tidak boleh lebih dari 20MB",
    "emptyFile": "File audio kosong",
    "playbackError": "Gagal memutar audio ini. Periksa file atau unggah kembali.",
    "referenceHint": "Gunakan {'@'}Nama untuk tampilan visual dan #Nama pada dialog ucapan, misal: {'@'}Rangga menoleh; #Rangga berbisik pelan. Gunakan sampel 2–5 detik, maksimal total 15 detik.",
    "noMatch": "Tidak ada suara yang cocok. Unggah suara karakter di Aset dan tambahkan karakter ke shot ini."
  },
  "common": {
    "confirm": "Konfirmasi",
    "cancel": "Batal",
    "back": "Kembali",
    "saved": "Tersimpan",
    "delete": "Hapus",
    "deleteLoading": "Menghapus...",
    "deleteFailed": "Gagal menghapus",
    "save": "Simpan",
    "close": "Tutup",
    "refresh": "Segarkan",
    "add": "Tambah",
    "copy": "Salin",
    "download": "Unduh",
    "default": "Bawaan",
    "more": "Lainnya",
    "loading": "Memuat…",
    "listJoin": ", ",
    "role": "Karakter",
    "scene": "Adegan",
    "prop": "Properti",
    "reference": "Referensi",
    "serviceType": {
      "text": "Teks",
      "image": "Gambar",
      "video": "Video"
    }
  },
  "layout": {
    "nav": {
      "projects": "Proyek",
      "settings": "Pengaturan"
    },
    "banner": {
      "missing": "Model {types} belum dikonfigurasi. Fitur AI belum dapat digunakan.",
      "goSettings": "Buka Pengaturan"
    },
    "theme": {
      "label": "Ganti tema",
      "light": "Mode Terang",
      "dark": "Mode Gelap",
      "system": "Ikuti Sistem"
    }
  },
  "migrate": {
    "title": "Memindahkan Lokasi Penyimpanan",
    "hint": "Jangan menutup aplikasi selama proses migrasi berlangsung",
    "phases": {
      "validating": "Memvalidasi direktori tujuan…",
      "stopping": "Menghentikan layanan latar belakang…",
      "moving": "Memindahkan file data…",
      "movingProgress": "Memindahkan file data… {copied} / {total}",
      "config": "Memperbarui konfigurasi penyimpanan…",
      "restarting": "Memulai ulang layanan latar belakang…",
      "done": "Migrasi selesai",
      "error": "Migrasi gagal"
    }
  },
  "components": {
    "mention": {
      "noMatch": "Tidak ada referensi yang cocok",
      "fallbackGroup": "Referensi"
    },
    "baseSelect": {
      "placeholder": "Silakan pilih...",
      "search": "Cari...",
      "noMatch": "Tidak ada hasil"
    },
    "confirmDialog": {
      "title": "Konfirmasi Hapus"
    },
    "vastConfirm": {
      "title": "Konfirmasi Sewa GPU Vast.ai",
      "subtitle": "Tinjau spesifikasi mesin dan perkiraan harga sebelum menyalakan GPU:",
      "gpu": "Model GPU",
      "price": "Biaya Sewa",
      "perHour": "/ jam",
      "bandwidth": "Bandwidth Host",
      "reliability": "Keandalan",
      "location": "Lokasi Host",
      "balance": "Saldo Anda",
      "warmup": "Pemanasan Awal",
      "warmupVal": "~3 - 5 mnt (pertama kali saja)",
      "warmupNotice": "Catatan Pemanasan: Startup awal butuh ~3-5 menit untuk menarik kontainer & memuat model video (~20GB). Shot berikutnya instan (0 detik) selama pod tetap aktif.",
      "autoDestroyNotice": "Perlindungan Saldo: Pod GPU akan otomatis dimatikan setelah 15 menit idle jika tidak ada tugas render baru.",
      "confirmBtn": "Lanjutkan & Sewa GPU",
      "reusingActive": "Menggunakan kembali pod Vast.ai #{id} yang aktif ({gpu})"
    },
    "localeSwitcher": {
      "label": "Ganti bahasa antarmuka"
    },
    "langSwitch": {
      "title": "Ganti bahasa ke {lang}?",
      "message": "Bahasa antarmuka (UI) dan bahasa konten AI akan diganti bersamaan.",
      "effectUi": "Semua teks antarmuka akan beralih ke bahasa ini",
      "effectAi": "Output AI (tulis ulang naskah, ekstraksi aset, storyboard, prompt) menggunakan bahasa ini dengan prompt/skill yang sesuai",
      "effectRefresh": "Halaman akan otomatis dimuat ulang setelah dikonfirmasi",
      "confirm": "Ganti & Muat Ulang",
      "refreshing": "Bahasa diganti, memuat ulang…"
    }
  },
  "composables": {
    "agent": {
      "busy": "Operasi sedang berlangsung",
      "done": "Selesai"
    }
  },
  "index": {
    "hero": {
      "title": "Peluncur Proyek",
      "sub": "Dari ide mentah menjadi drama pendek utuh — AI menangani seluruh alur produksi untuk Anda",
      "projectCount": "{n} proyek",
      "activeCount": "{n} aktif",
      "styleCount": "{n} gaya visual"
    },
    "create": "Proyek Baru",
    "searchPlaceholder": "Cari proyek",
    "sortAria": "Urutkan proyek",
    "sortUpdated": "Baru diperbarui",
    "sortTitle": "Nama proyek",
    "statusBadgeTitle": "Klik untuk mengatur status proyek",
    "openProjectAria": "Buka proyek {title}",
    "openProject": "Buka proyek",
    "deleteProject": "Hapus proyek",
    "projectMeta": "{chars} karakter · {scenes} adegan · {eps} episode",
    "emptyFilteredTitle": "Tidak ada proyek yang cocok",
    "emptyFilteredDesc": "Ubah kata kunci pencarian atau filter Anda.",
    "emptyTitle": "Buat proyek drama pertama Anda",
    "emptyDesc": "Pilih episode untuk memulai produksi setelah proyek dibuat.",
    "deleted": "Dihapus",
    "noEpisodes": "Belum ada episode",
    "episodeN": "Episode {n}",
    "ratio": {
      "landscape": "16:9 · Horizontal (Landscape)",
      "portrait": "9:16 · Vertikal (Portrait)",
      "square": "1:1 · Kotak (Square)",
      "adaptive": "Adaptif"
    },
    "status": {
      "all": "Semua",
      "draft": "Belum dimulai",
      "active": "Sedang berlangsung",
      "completed": "Selesai"
    },
    "createDialog": {
      "title": "Proyek Baru",
      "desc": "Pilih episode di halaman proyek setelah pembuatan",
      "name": "Nama proyek",
      "namePlaceholder": "misal: Drama romansa perkotaan “Kantor Pos Waktu”",
      "style": "Gaya visual",
      "stylePlaceholder": "Pilih gaya visual",
      "aspectRatio": "Rasio aspek",
      "aspectRatioPlaceholder": "Pilih rasio aspek",
      "aspectRatioHint": "Tetap setelah dibuat; semua video akan menggunakan rasio aspek ini",
      "submit": "Buat proyek"
    },
    "deleteDialog": {
      "title": "Hapus proyek",
      "message": "Hapus “{title}”? Episode, storyboard, dan riwayat generasi akan dihapus permanen. Tindakan ini tidak dapat dibatalkan."
    },
    "time": {
      "justNow": "Baru saja",
      "minutesAgo": "{n} mnt lalu",
      "hoursAgo": "{n} jam lalu",
      "daysAgo": "{n} hari lalu"
    }
  },
  "detail": {
    "head": {
      "charCount": "{n} karakter",
      "sceneCount": "{n} adegan",
      "epCount": "{n} episode",
      "addEpisode": "Tambah Episode"
    },
    "tabs": {
      "episodes": "Episode",
      "assets": "Pustaka Aset"
    },
    "ep": {
      "statusTitle": "Klik untuk mengatur status episode",
      "resTitle": "Klik untuk mengubah resolusi video",
      "deleteTitle": "Hapus episode ini",
      "enter": "Buka Studio",
      "scriptReady": "Naskah siap",
      "merged": "Tergabung",
      "emptyCreateTitle": "Klik untuk membuat episode pertama",
      "emptyCreateText": "Klik untuk membuat episode pertama",
      "addNextTitle": "Tambah Episode {n}",
      "addNextText": "Tambah Episode {n}",
      "episodeN": "Episode {n}",
      "res720": "720p · HD",
      "res480": "480p · Lancar",
      "resSwitched": "Resolusi video diubah ke {res}"
    },
    "epCreate": {
      "title": "Buat Episode",
      "titleField": "Judul",
      "titlePlaceholder": "Diberi nama otomatis berdasarkan nomor episode",
      "titleHint": "Jika dikosongkan, akan diberi nama otomatis, misal “{example}”.",
      "example": "Episode {n}",
      "resolution": "Resolusi video",
      "resolutionPlaceholder": "Pilih resolusi",
      "resolutionHint": "Video episode ini akan dihasilkan dalam resolusi ini; Anda tetap dapat mengubahnya nanti pada kartu episode.",
      "lockCopy": "Kemampuan generasi gambar dan video yang aktif saat ini akan dikunci saat pembuatan.",
      "creating": "Membuat...",
      "create": "Buat",
      "added": "Episode ditambahkan"
    },
    "epDelete": {
      "message": "Hapus “{title}”? Episode akan disembunyikan dari daftar serta storyboard dan riwayat generasinya tidak dapat diakses lagi."
    },
    "assets": {
      "emptyTitle": "Belum ada aset",
      "emptyDesc": "Karakter, adegan, dan properti yang diekstrak di meja kerja produksi akan muncul di sini, dan Anda dapat langsung membuat gambar untuk mereka.",
      "emptyKindTitle": "Belum ada aset {kind}",
      "emptyKindDesc": "Aset akan muncul di sini setelah diekstrak dan dibuat di meja kerja produksi.",
      "todoShort": "Menunggu"
    },
    "mat": {
      "dialogAria": "Detail aset",
      "unnamed": "Tanpa nama",
      "propTypePlaceholder": "misal: senjata / tanda mata",
      "personaField": "Kepribadian karakter",
      "personaPlaceholder": "Karakter, latar belakang, motivasi…",
      "locationPlaceholder": "misal: Aula Utama Istana",
      "timePlaceholder": "misal: senja / tengah malam",
      "finalPromptLabel": "Prompt final",
      "finalPromptSub": "Dihasilkan oleh AI dari info; dapat diedit sebelum disimpan",
      "genPromptTitle": "Hasilkan prompt final dengan AI",
      "needEpisodeFirst": "Buat minimal satu episode di tab “Episode” terlebih dahulu",
      "promptPlaceholder": "Klik “Hasilkan prompt” agar AI membuat dari info, atau ketik manual. Setelah disimpan manual, generasi gambar berikutnya akan memakai prompt ini.",
      "genImage": "Hasilkan gambar",
      "saving": "Menyimpan…",
      "generating": "Sedang menghasilkan gambar {kind} “{name}”",
      "genTimeout": "Generasi gambar {kind} “{name}” waktu habis; segarkan nanti untuk memeriksa",
      "uploaded": "Gambar {kind} “{name}” berhasil diunggah",
      "needEpisodeForImage": "Buat minimal satu episode di “Episode” sebelum menghasilkan gambar aset",
      "needEpisodeForPrompt": "Buat minimal satu episode di “Episode” sebelum menghasilkan prompt final",
      "locationRequired": "Harap masukkan nama lokasi"
    }
  },
  "settings": {
    "groupBase": "Dasar",
    "tabs": {
      "general": "Umum",
      "ai": "Layanan AI",
      "styles": "Preset Gaya",
      "storage": "Penyimpanan",
      "about": "Tentang & Pembaruan",
      "agents": "Konfigurasi Agent"
    },
    "common": {
      "disabled": "Dinonaktifkan",
      "custom": "Kustom",
      "empty": "Belum ada konfigurasi"
    },
    "network": {
      "title": "Diagnostik Jaringan & Status Vast.ai",
      "desc": "Uji kualitas koneksi lokal dan verifikasi kesiapan GPU cloud",
      "testBtn": "Uji Koneksi & GPU",
      "testing": "Menguji...",
      "localPing": "Latensi Lokal",
      "gateway": "Gateway US Vast.ai"
    },
    "general": {
      "title": "Umum",
      "desc": "Pengaturan tingkat aplikasi. Pergantian bahasa berlaku untuk antarmuka pengguna dan konten yang dihasilkan AI.",
      "contentLanguage": "Bahasa Konten AI",
      "contentLanguageSub": "Bahasa yang digunakan oleh antarmuka dan output AI (naskah/aset/storyboard/prompt)",
      "languageLabel": "Bahasa",
      "languageNote": "Pergantian bahasa memperbarui antarmuka dan konten AI secara bersamaan, disertai muat ulang otomatis",
      "languageHint": "Kedua pintu masuk (tombol bilah atas / di sini) adalah setara dan berlaku secara global.",
      "languageSaved": "Bahasa konten berhasil disimpan",
      "appearance": "Tampilan",
      "appearanceSub": "Tema warna antarmuka, diterapkan secara instan",
      "appearanceLabel": "Mode tema",
      "appearanceNote": "Pada mode Sistem, mengikuti tema sistem operasi Anda secara otomatis",
      "appearanceLight": "Terang",
      "appearanceDark": "Gelap",
      "appearanceSystem": "Sistem",
      "languageSavedWith": "Bahasa konten AI beralih ke {lang} — generasi berikutnya (naskah/aset/storyboard/prompt) akan menggunakannya",
      "langNameZh": "Mandarin",
      "langNameEn": "Inggris",
      "langNameJa": "Jepang",
      "langNameKo": "Korea",
      "langNameId": "Bahasa Indonesia",
      "unifiedSwitchWarning": "Beralih ke {lang} — antarmuka dan bahasa konten AI diperbarui bersamaan. Memuat ulang…"
    },
    "ai": {
      "title": "Konfigurasi Layanan AI",
      "desc": "Mulai dengan template yang direkomendasikan, lalu sesuaikan per jenis layanan. Meja kerja mengunci kemampuan gambar dan video yang dipilih saat membuat episode.",
      "quickTitle": "Konfigurasi Cepat Huobao",
      "recommended": "Direkomendasikan",
      "quickDesc": "Masukkan Huobao API Key untuk mengisi tiga konfigurasi rekomendasi (teks, gambar, video) sekaligus.",
      "getKey": "Dapatkan Huobao API Key",
      "regionCn": "China",
      "regionCom": "Global",
      "applyQuick": "Terapkan Konfigurasi Huobao",
      "manualTitle": "Template Manual",
      "manualDesc": "Pilih jenis layanan, lalu isi `provider / base URL / model` yang disarankan dari template.",
      "activeCount": "{n} aktif",
      "hasKey": "Terkonfigurasi",
      "noKey": "Tanpa kunci",
      "currentDefault": "Model bawaan saat ini",
      "setDefault": "Jadikan model bawaan untuk jenis ini",
      "noBaseUrl": "Base URL belum diatur",
      "test": "Uji",
      "apiKeyRequired": "Harap masukkan Huobao API Key",
      "quickApplied": "Konfigurasi cepat Huobao berhasil disimpan",
      "defaultModelSwitched": "Model {type} bawaan diganti ke {model}",
      "meta": {
        "text": "Kemampuan teks: penulisan ulang naskah, ekstraksi aset, pemecahan storyboard",
        "image": "Generasi gambar statis: karakter, adegan, dan shot",
        "video": "Generasi video langsung, bawaan Seedance 2.0"
      }
    },
    "styles": {
      "title": "Preset Gaya Visual",
      "desc": "Gaya visual yang dipilih saat pembuatan proyek. Fragmen prompt bahasa Inggrisnya disisipkan ke dalam pembuatan gambar karakter dan adegan. Gaya yang dinonaktifkan disembunyikan dari opsi pembuatan.",
      "allTitle": "Semua Gaya",
      "count": "{active} aktif · {total} total",
      "empty": "Tidak ada preset gaya"
    },
    "storage": {
      "title": "Lokasi Penyimpanan",
      "desc": "Direktori tempat menyimpan database dan file hasil generasi (gambar/video/hasil gabungan/unggahan). Mengubahnya akan menghentikan layanan latar belakang sejenak dan memindahkan data.",
      "currentDir": "Direktori Data Saat Ini",
      "computedAt": "Dihitung pada {time}",
      "changeLocation": "Ubah Lokasi",
      "dataDir": "Direktori data",
      "desktopMode": "Desktop",
      "serverMode": "Server",
      "totalUsage": "Total penggunaan {size}",
      "counting": "Menghitung…",
      "breakdown": {
        "db": "Database",
        "images": "Gambar",
        "videos": "Video",
        "merged": "Tergabung",
        "uploads": "Unggahan",
        "temp": "Sementara",
        "other": "Lainnya"
      },
      "diskFree": "Ruang kosong disk {size}",
      "note": "Direktori data menyimpan database SQLite dan semua media yang dihasilkan; skill Agent (workspace) tidak disertakan dan tidak dipindahkan.",
      "serverNote": "Untuk penyebaran server, konfigurasikan penyimpanan melalui variabel lingkungan STORAGE_PATH / SQLITE_PATH; restart untuk menerapkan.",
      "loadFailed": "Gagal memuat info penyimpanan"
    },
    "about": {
      "title": "Tentang & Pembaruan",
      "desc": "Mengambil versi baru dari manifes rilis, memverifikasi sha256 secara lokal, lalu menukar paket dan memulai ulang. Data pengguna dan konfigurasi berada di direktori data sistem dan tidak terpengaruh oleh pembaruan.",
      "currentVersion": "Versi saat ini v{v}",
      "latestVersion": "Versi terbaru v{v}",
      "check": "Periksa Pembaruan",
      "webMode": "Anda berada dalam mode browser/server; pembaruan dalam aplikasi hanya tersedia di desktop.",
      "upToDate": "Versi Anda sudah yang terbaru",
      "found": "Versi baru v{v} tersedia",
      "downloading": "Mengunduh {p}%",
      "download": "Unduh Pembaruan",
      "ready": "Paket pembaruan siap",
      "readyDesc": "Aplikasi akan keluar, menginstal secara otomatis, lalu membuka kembali.",
      "restartInstall": "Mulai Ulang & Instal",
      "checkFailed": "Pemeriksaan gagal",
      "retry": "Coba lagi",
      "empty": "Klik “Periksa Pembaruan” untuk mengambil versi terbaru.",
      "note": "Catatan: di macOS pembaruan diterapkan melalui pertukaran direktori (pendekatan yang sama seperti Tauri), tidak memerlukan penandatanganan Apple; di Windows penginstal berjalan senyap.",
      "checkFailedToast": "Pemeriksaan pembaruan gagal",
      "downloadDone": "Paket pembaruan selesai diunduh, siap diinstal",
      "downloadFailed": "Pengunduhan gagal",
      "installFailed": "Instalasi gagal",
      "serverApply": "Perbarui sekarang",
      "serverApplyStarted": "Pembaruan dipicu: Watchtower akan menarik image baru dan membuat ulang kontainer. Segarkan dalam beberapa menit.",
      "serverApplyFailed": "Gagal memicu pembaruan",
      "serverManualHint": "Penyebaran server: jalankan ini di direktori deploy:",
      "serverNote": "Catatan: dengan konfigurasi Watchtower, deploy Docker dapat diperbarui dalam satu klik (menarik image baru dan membuat ulang kontainer); jika tidak, jalankan perintah di atas secara manual."
    },
    "agents": {
      "promptHint": "disimpan sebagai {file}",
      "promptPlaceholder": "Prompt sistem Agent...",
      "reset": "Atur ulang ke bawaan",
      "promptReset": "Prompt bawaan dipulihkan (file prompt dihapus)",
      "saved": "Konfigurasi {agent} disimpan",
      "scriptRewriter": "Penulis Ulang Naskah",
      "extractor": "Pengekstrak Aset",
      "storyboardBreaker": "Pemecah Storyboard",
      "promptGenerator": "Pembuat Prompt",
      "langFallback": "Kembali ke bahasa Mandarin",
      "followContentLang": "Bahasa pengeditan: {lang} (ubah di Umum → Bahasa Konten AI)"
    },
    "skills": {
      "agentList": "Daftar Agent",
      "desc": "Skill berfungsi sebagai lapisan prompt tingkat lanjut untuk Agent dan tidak memengaruhi alur reguler di meja kerja.",
      "add": "Tambah Skill",
      "emptyTitle": "Belum ada skill",
      "emptyDesc": "Klik “Tambah Skill” di kanan atas untuk membuat file prompt pertama",
      "contentPlaceholder": "Tulis konten SKILL.md...",
      "addTitle": "Tambah Skill — {agent}",
      "dirName": "Nama direktori skill",
      "dirNameHint": "Bahasa Inggris, unik",
      "dirNamePlaceholder": "misal: custom-extraction",
      "name": "Nama",
      "namePlaceholder": "misal: Aturan ekstraksi khusus",
      "description": "Deskripsi",
      "descPlaceholder": "Deskripsi singkat tentang skill ini",
      "create": "Buat",
      "created": "Skill berhasil dibuat"
    },
    "cfg": {
      "editTitle": "Edit Konfigurasi Layanan",
      "addTitle": "Tambah Layanan {type}",
      "sub": "Pilih template terlebih dahulu — `Base URL` yang sesuai dan model bawaan akan terisi otomatis.",
      "name": "Nama konfigurasi",
      "namePlaceholder": "misal: Layanan gambar bawaan Huobao",
      "provider": "Penyedia (Provider)",
      "providerPlaceholder": "Pilih penyedia",
      "priority": "Prioritas",
      "priorityHint": "Nilai lebih tinggi menang. Meja kerja memprioritaskan konfigurasi aktif dengan prioritas tertinggi pada jenis yang sama.",
      "models": "Daftar Model",
      "modelsHint": "Entri pertama adalah model bawaan; klik tag untuk menyematkannya ke atas. Tempel nama yang dipisahkan koma/baris baru untuk menambah massal",
      "modelPlaceholder": "Ketik nama model, tekan Enter untuk menambah",
      "modelChipHint": "Klik untuk menetapkan sebagai bawaan (sematkan ke atas)",
      "tempHint": "kosong = bawaan penyedia",
      "tempPlaceholder": "misal: 0.6",
      "tempNote": "Beberapa model mewajibkan suhu tetap (misal: kimi-k2 hanya mengizinkan 0.6). Jika Anda mendapatkan kesalahan suhu tidak valid, tetapkan nilainya di sini.",
      "test": "Uji Konfigurasi",
      "reachable": "Endpoint merespons dengan baik",
      "unreachable": "Endpoint gagal dalam pengujian",
      "providerRequired": "Pilih penyedia",
      "tempInvalid": "Suhu harus berupa angka antara 0 dan 2"
    },
    "styleDialog": {
      "editTitle": "Edit Preset Gaya",
      "addTitle": "Tambah Preset Gaya",
      "sub": "Fragmen prompt ditulis dalam bahasa Inggris dan otomatis ditambahkan di awal prompt gambar karakter dan adegan.",
      "tag": "Gaya",
      "name": "Nama gaya",
      "namePlaceholder": "misal: 3D, anime, fotorealistis",
      "key": "Kunci gaya",
      "keyPlaceholder": "misal: 3d, anime (huruf kecil/angka/tanda minus)",
      "keyHint": "Pengenal gaya yang disimpan dalam proyek; tidak dapat diubah setelah dibuat.",
      "prompt": "Fragmen prompt (Bahasa Inggris)",
      "promptPlaceholder": "misal: anime style, cel shading, vibrant colors, clean line art",
      "description": "Deskripsi",
      "descPlaceholder": "Satu baris tentang kapan harus menggunakan gaya ini",
      "sort": "Urutan sortir",
      "required": "Nama, kunci, dan fragmen prompt wajib diisi"
    },
    "migrate": {
      "title": "Ubah Lokasi Penyimpanan",
      "newDir": "Direktori baru",
      "dataToMove": "Data yang akan dipindahkan",
      "sizeNote": "Sekitar {size}",
      "freeNote": " · {size} ruang kosong di tujuan",
      "moveFiles": "Pindahkan data yang ada (database dan semua file yang dihasilkan)",
      "emptyWarn": "Peringatan: aplikasi akan dimulai dengan database kosong baru. Data di direktori lama tetap tersimpan tetapi tidak akan digunakan lagi.",
      "note": "Layanan latar belakang akan berhenti sejenak selama migrasi; tugas pembuatan yang sedang berlangsung akan terputus. Halaman dimuat ulang setelah selesai.",
      "start": "Mulai Migrasi",
      "pickFailed": "Gagal memilih direktori",
      "failed": "Migrasi gagal; lokasi penyimpanan semula telah dipulihkan"
    },
    "styleDelete": {
      "title": "Hapus Preset Gaya",
      "message": "Hapus gaya “{name}”? Proyek yang sudah menggunakannya tidak terpengaruh, tetapi gaya bawaan yang dihapus mungkin dipulihkan saat mulai ulang — pertimbangkan untuk menonaktifkannya saja."
    },
    "skillDelete": {
      "title": "Hapus Skill",
      "message": "Hapus skill “{id}”? Agent yang bersangkutan akan kembali menggunakan prompt bawaannya."
    },
    "banned": {
      "title": "Kata terlarang penulisan AI",
      "sub": "Kata-kata yang tidak boleh muncul dalam naskah (misal: pemicu sensor gambar/video). AI akan diberitahu saat menulis ulang dan naskah diperiksa saat disimpan: kata yang memiliki pengganti akan diganti otomatis, yang lain meminta AI menyusun ulang",
      "placeholder": "Satu per baris, misal:\nbaccarat => permainan kartu\nkasino => kelab\nselingkuh",
      "hint": "{n} kata; format \"kata => pengganti\", atau hanya kata untuk membiarkan AI menyusun ulang",
      "saved": "Berhasil menyimpan {n} kata terlarang"
    }
  },
  "episode": {
    "topbar": {
      "back": "Kembali ke Proyek",
      "episodeN": "Episode {n}",
      "meta": "{roles} karakter · {shots} segmen",
      "tasks": "Tugas",
      "viewFilm": "Tonton Film",
      "continue": "Lanjutkan",
      "start": "Mulai Produksi",
      "resolution": "Resolusi"
    },
    "model": {
      "defaultWith": "Bawaan · {model}",
      "notConfigured": "Belum dikonfigurasi"
    },
    "sidebar": {
      "inProgress": "Sedang berjalan",
      "refreshData": "Segarkan Data",
      "collapse": "Ciutkan bilah samping",
      "expand": "Bentangkan bilah samping"
    },
    "nav": {
      "prev": "Sebelumnya",
      "next": "Berikutnya",
      "toExport": "Buka Ekspor"
    },
    "stage": {
      "script": "Naskah",
      "scriptDesc": "Tulis ulang dan tata isi konten",
      "production": "Produksi",
      "assets": "Aset",
      "assetsDesc": "Karakter / adegan / properti",
      "videos": "Produksi Video",
      "videosDesc": "Pemecahan storyboard dan pembuatan video",
      "export": "Ekspor",
      "exportDesc": "Gabungkan dan hasilkan film utuh",
      "mergeExport": "Gabung & Ekspor",
      "scriptStage": "Naskah · {step}",
      "prodStage": "Produksi · {step}",
      "exportDone": "Ekspor · selesai",
      "exportWaiting": "Ekspor · menunggu penggabungan",
      "workbench": "Meja Kerja"
    },
    "script": {
      "raw": "Konten Mentah",
      "rewrite": "Tulis Ulang AI",
      "charCount": "{n} karakter",
      "saved": "Tersimpan",
      "rawPlaceholder": "Tempelkan teks novel, garis besar cerita, atau deskripsi adegan...",
      "skipRewrite": "Lewati Penulisan Ulang",
      "rewriteAgain": "Tulis Ulang Lagi",
      "emptyTitle": "Tulis ulang dengan AI menjadi naskah terformat",
      "emptyDesc": "Gunakan AI untuk menyusun konten mentah menjadi naskah drama terformat, atau lewati langkah ini dan langsung masuk ke produksi aset.",
      "startRewrite": "Mulai Tulis Ulang",
      "rewriting": "Menulis ulang naskah...",
      "scriptPlaceholder": "Konten naskah terformat...",
      "rawRequired": "Harap isi konten mentah terlebih dahulu",
      "skipDone": "Penulisan ulang AI dilewati; konten mentah akan langsung digunakan"
    },
    "prod": {
      "assets": "Produksi Aset",
      "videos": "Produksi Video",
      "notReady": "Belum siap",
      "readyCount": "{ready}/{total} siap",
      "extract": "Ekstrak {type}",
      "reextract": "Ekstrak Ulang {type}",
      "batchChar": "Karakter Massal",
      "batchScene": "Adegan Massal",
      "batchProp": "Properti Massal",
      "extractingTypes": "Mengekstrak {types}...",
      "extractingTypesDots": "Mengekstrak {types}…",
      "emptyTitle": "Mulai Ekstraksi Aset",
      "emptyDesc": "Karakter, adegan, dan properti akan muncul di sini setelah diekstrak. Ekstrak tiap tipe secara terpisah atau sekaligus secara paralel.",
      "startExtract": "Mulai Ekstraksi",
      "scriptFirst": "Harap selesaikan naskah terlebih dahulu",
      "goBack": "Kembali"
    },
    "asset": {
      "fallbackType": "Aset",
      "typeChar": "Aset karakter",
      "typeScene": "Aset adegan",
      "typeProp": "Aset properti",
      "detailTitle": "Detail {type}",
      "delChar": "Hapus karakter",
      "delScene": "Hapus adegan",
      "delProp": "Hapus properti",
      "charImageTitle": "Potret karakter {name}",
      "sceneImageTitle": "Gambar adegan {name}",
      "propImageTitle": "Gambar properti {name}",
      "portraitReady": "Potret siap",
      "portraitPending": "Potret sedang dibuat",
      "portraitTodo": "Potret menunggu",
      "ready": "Siap",
      "generating": "Sedang dibuat",
      "todo": "Menunggu",
      "regen": "Hasilkan Ulang",
      "generate": "Hasilkan",
      "upload": "Unggah",
      "uploadCharImage": "Unggah potret karakter",
      "uploadSceneImage": "Unggah gambar adegan",
      "uploadPropImage": "Unggah gambar properti",
      "uploadImage": "Unggah gambar",
      "appearance": "Tampilan: ",
      "styling": "Riasan: ",
      "lighting": "Pencahayaan · ",
      "appearanceTodo": "Tampilan belum ditentukan",
      "stylingTodo": "Riasan belum ditentukan",
      "sceneDescTodo": "Deskripsi adegan belum ditentukan",
      "sceneLightTodo": "Pencahayaan adegan belum ditentukan",
      "noDescription": "Tidak ada deskripsi",
      "noTime": "Waktu belum diatur",
      "finalPromptTurnaround": "Prompt final · Tiga sisi (Turnaround)",
      "finalPromptFixed": "Prompt final · Sudut pandang tetap",
      "finalPromptWhiteBg": "Prompt final · Produk latar putih",
      "finalPromptAutoTurnaround": "Dihasilkan otomatis oleh Agent prompt saat pembuatan potret pertama kali",
      "finalPromptAutoFixed": "Dihasilkan otomatis oleh Agent prompt saat pembuatan gambar pertama kali (latar depan/tengah/belakang)",
      "finalPromptAutoWhiteBg": "Dihasilkan otomatis oleh Agent prompt saat pembuatan gambar pertama kali (foto produk latar putih)",
      "propsEmpty": "Tidak ada properti kunci cerita dalam episode ini",
      "visualPreview": "Pratinjau Visual",
      "kindLabel": "Jenis",
      "charPortrait": "Potret karakter",
      "sceneImage": "Gambar adegan",
      "roleLabel": "Peran",
      "propTypeLabel": "Jenis properti",
      "timeLabel": "Waktu",
      "editInfo": "Edit Info",
      "editHintChar": "Tampilan fisik dan riasan memengaruhi potret karakter",
      "editHintProp": "Bentuk fisik memengaruhi gambar properti",
      "editHintScene": "Ruang dan pencahayaan memengaruhi gambar adegan",
      "appearanceOfObject": "Tampilan fisik benda",
      "appearancePlaceholder": "Bahan, warna, bentuk, ukuran, tanda aus, goresan…",
      "appearanceField": "Tampilan fisik",
      "appearanceFieldPlaceholder": "Kesan usia, ciri wajah, postur tubuh, watak/pembawaan…",
      "stylingField": "Riasan & Busana",
      "stylingFieldPlaceholder": "Gaya rambut, pakaian, tata rias, aksesori…",
      "sceneDescField": "Deskripsi adegan",
      "sceneDescPlaceholder": "Ruang, perabotan, nuansa zaman, elemen visual kunci…",
      "sceneLightField": "Pencahayaan adegan",
      "sceneLightPlaceholder": "Sumber cahaya, warna nuansa, kecerahan, atmosfer…",
      "genPrompt": "Hasilkan Prompt",
      "regenPrompt": "Hasilkan Ulang",
      "genPortrait": "Hasilkan Potret",
      "regenPortrait": "Hasilkan Ulang Potret",
      "genScene": "Hasilkan Adegan",
      "regenScene": "Hasilkan Ulang Adegan",
      "genProp": "Hasilkan Gambar Properti",
      "regenProp": "Hasilkan Ulang Gambar Properti",
      "promptPlaceholderChar": "Tulis prompt final tiga sisi secara manual, atau klik “Hasilkan Prompt” untuk Agent",
      "promptPlaceholderScene": "Tulis prompt final sudut tetap secara manual, atau klik “Hasilkan Prompt” untuk Agent",
      "promptPlaceholderProp": "Tulis prompt final latar putih secara manual, atau klik “Hasilkan Prompt” untuk Agent",
      "promptHintChar": "Prompt dapat diedit dan berlaku setelah disimpan. Setelah mengubah tampilan atau riasan dan menyimpannya, prompt final akan dikosongkan dan dibuat ulang oleh Agent pada generasi potret berikutnya.",
      "promptHintScene": "Prompt dapat diedit dan berlaku setelah disimpan. Setelah mengubah deskripsi atau pencahayaan dan menyimpannya, prompt final akan dikosongkan dan dibuat ulang oleh Agent pada generasi gambar berikutnya.",
      "promptHintProp": "Prompt dapat diedit dan berlaku setelah disimpan. Setelah mengubah tampilan benda dan menyimpannya, prompt final akan dikosongkan dan dibuat ulang oleh Agent pada generasi gambar properti berikutnya.",
      "generatingPrompt": "Menghasilkan prompt final…",
      "promptGenerated": "Prompt final berhasil dibuat",
      "promptRegenerated": "Prompt final dibuat ulang",
      "promptGenFailedRetry": "Gagal menghasilkan prompt final, silakan coba lagi",
      "promptGenFailed": "Gagal menghasilkan prompt final",
      "promptCopied": "Prompt final disalin",
      "copyFailed": "Gagal menyalin; silakan pilih dan salin teks secara manual",
      "noChanges": "Tidak ada perubahan untuk disimpan",
      "saved": "Perubahan disimpan",
      "saveFailed": "Gagal menyimpan",
      "saveChanges": "Simpan Perubahan",
      "unnamedChar": "Karakter tanpa nama",
      "unnamedProp": "Properti tanpa nama",
      "unnamedScene": "Adegan tanpa nama",
      "propSingleImage": "Foto produk properti",
      "propImage": "Gambar properti"
    },
    "create": {
      "title": "Tambah {type}",
      "name": "Nama",
      "namePlaceholderChar": "Nama karakter",
      "namePlaceholderProp": "Nama properti",
      "roleField": "Peran karakter",
      "rolePlaceholder": "misal: protagonis / antagonis / pendukung",
      "appearancePlaceholder": "Ciri fisik tampilan (kepribadian dapat disatukan)",
      "stylingPlaceholder": "Pakaian, tata rias, aksesori",
      "location": "Lokasi",
      "locationPlaceholder": "Lokasi adegan",
      "time": "Waktu",
      "timePlaceholder": "misal: siang / malam",
      "sceneDescPlaceholder": "Lingkungan, perabotan, atmosfer",
      "lightPlaceholder": "misal: cahaya senja hangat, lampu neon dingin",
      "typeField": "Jenis",
      "typePlaceholder": "misal: senjata / tanda mata / dokumen",
      "appearanceOnlyPlaceholder": "Hanya jelaskan tampilan fisik benda saja",
      "locationRequired": "Harap masukkan lokasi adegan",
      "nameRequired": "Harap masukkan nama",
      "created": "{type} berhasil ditambahkan"
    },
    "delete": {
      "title": "Hapus {type}",
      "message": "Hapus {type} “{name}”? Aset akan dihapus dari seluruh episode drama ini.",
      "deleted": "{type} berhasil dihapus"
    },
    "sb": {
      "title": "Pemecahan Storyboard",
      "segmentStat": "{n} segmen · {dur} dtk",
      "rebreak": "Pecah Ulang",
      "startBreak": "Pecah & hasilkan prompt",
      "promptProgress": "Prompt {done}/{total}",
      "promptSelected": "Hasilkan prompt terpilih ({n})",
      "batchPrompts": "Lengkapi Prompt Massal",
      "listTitle": "Daftar Shot",
      "listSub": "Periksa deskripsi pecahan shot serta karakter/adegan yang terikat",
      "select": "Pilih",
      "selectAll": "Pilih Semua",
      "selectMissing": "Hanya yang Belum",
      "clear": "Bersihkan",
      "selectedCount": "{n} dipilih",
      "generatingProgress": "Menghasilkan {done}/{total}",
      "generateSelected": "Hasilkan prompt video ({n})",
      "shotN": "Shot #{n}",
      "totalCount": "Total {n}",
      "duration": "Durasi",
      "descSection": "Deskripsi Shot",
      "descLabel": "Deskripsi visual",
      "descHint": "Deskripsikan setiap sub-shot sebagai 【Shot 1】【Shot 2】…; dialog sebagai “Nama berkata: 「dialog」”, narasi sebagai “Narator: …”",
      "descPlaceholder": "Deskripsi visual shot",
      "atmosphere": "Atmosfer",
      "atmospherePlaceholder": "Pencahayaan, nada warna, nuansa udara, suasana",
      "videoPromptSection": "Prompt Video",
      "regenPrompt": "Hasilkan Ulang",
      "aiGenerate": "Hasilkan AI",
      "videoPromptCopy": "Dihasilkan dari deskripsi visual shot ini (termasuk dialog/narasi) dan atmosfer",
      "videoPromptPlaceholder": "Gunakan {'@'}Nama untuk gambar dan #Nama untuk suara; jelaskan dialog, pembicara, dan gerakan kamera…",
      "breaking": "Memecah storyboard...",
      "emptyTitle": "Mulai Pemecahan Storyboard",
      "emptyDesc": "Pecah naskah menjadi shot-shot berdasarkan naskah, karakter, dan adegan, menghasilkan deskripsi shot dan pengikatan aset.",
      "hasVideo": "Video dihasilkan",
      "noVideo": "Belum ada video",
      "hasVideoShort": "Ada video",
      "videoFlag": "V",
      "noDescription": "Tidak ada deskripsi visual",
      "zeroChars": "0 karakter",
      "unboundScene": "Tidak ada adegan terikat",
      "breakFirst": "Pecah storyboard terlebih dahulu",
      "selectedMissing": "Shot yang dipilih tidak ditemukan",
      "allHavePrompts": "Semua shot sudah memiliki prompt video",
      "batchStarted": "Menghasilkan prompt video untuk {n} shot…",
      "batchDone": "Generasi prompt video massal selesai",
      "batchDoneFailed": "Generasi prompt video massal selesai, {n} gagal",
      "batchFailed": "Generasi prompt video massal gagal",
      "promptGenerated": "Prompt video untuk shot #{n} berhasil dihasilkan"
    },
    "ref": {
      "title": "Aset Referensi",
      "copy": "Ikatkan karakter / adegan / properti sebagai referensi video",
      "boundCount": "{bound}/{total} terikat",
      "clickAdd": "Klik untuk menambahkan sebagai referensi",
      "clickRemove": "Klik untuk menghapus dari referensi",
      "shortChar": "K",
      "shortScene": "A",
      "shortProp": "P",
      "usable": "Dapat digunakan",
      "notReady": "Belum dibuat",
      "unbound": "Tidak terikat",
      "gotoGenerate": "Buat sekarang →",
      "empty": "Belum ada adegan, karakter, atau properti di episode ini. Ekstrak aset di “Aset” terlebih dahulu, lalu ikatkan di sini."
    },
    "vid": {
      "renderTimingLast": "Render terakhir {duration}",
      "renderTimingEstimate": "Perkiraan {duration} ({count} render)",
      "renderTimingEmpty": "Durasi render belum tercatat",
      "shotCount": "{n} shot",
      "doneCount": "{done}/{total} dihasilkan",
      "batchVideos": "Video Massal",
      "emptyTitle": "Pecah storyboard terlebih dahulu",
      "emptyDesc": "Tugas video berasal dari pemecahan storyboard. Hasilkan deskripsi shot dan prompt video terlebih dahulu, lalu buat video secara massal.",
      "lockedModel": "Model video untuk episode ini: ",
      "listTitle": "Daftar Tugas Video",
      "listMeta": "Sesuai urutan shot · {n} tugas",
      "metricPending": "{n} sedang dibuat",
      "metricDone": "{n} selesai",
      "metricFailed": "{n} gagal",
      "references": "{n} ref",
      "refCountMeta": "{n} aset referensi",
      "shotN": "Shot #{n}",
      "playerTitle": "Shot {n}",
      "setMain": "Jadikan Video Utama",
      "setMainDone": "Ditetapkan sebagai video utama",
      "setMainFailed": "Gagal menetapkan",
      "download": "Unduh",
      "emptyGenerating": "Video sedang dibuat…",
      "emptyNoVideo": "Belum ada video yang dibuat",
      "emptyGeneratingDesc": "Setelah dibuat, pratinjau dapat dilihat di sini",
      "emptyNoVideoDesc": "Klik tombol di bawah untuk membuat video untuk shot ini",
      "generateVideo": "Hasilkan Video",
      "history": "Riwayat Video",
      "current": "Saat Ini",
      "deleteRecord": "Hapus catatan ini",
      "historyDeleted": "Catatan riwayat berhasil dihapus",
      "needRefOrPrompt": "Dibutuhkan minimal satu aset referensi atau satu prompt video",
      "generating": "Video sedang dibuat",
      "genDone": "Generasi video selesai",
      "genFailed": "Generasi video gagal",
      "genTimeout": "Generasi video waktu habis",
      "allDone": "Semua video shot berhasil dihasilkan",
      "moderationHint": "Tampaknya ditolak oleh moderasi orang nyata/konten sensitif — ganti model video di bilah atas dan coba lagi",
      "resolutionSwitched": "Resolusi video episode diubah ke {label}",
      "noneToGenerate": "Tidak ada shot untuk dibuat",
      "batchStarted": "Memulai {n} tugas pembuatan video",
      "retryFailed": "Coba lagi yang gagal ({n})",
      "select": "Pilih",
      "selectDone": "{n} dipilih · Selesai",
      "batchSelected": "Hasilkan yang dipilih ({n})",
      "listMetaFiltered": "Difilter · {n}/{total} tugas",
      "defaultModel": "Model bawaan",
      "confirmTitle": "Hasilkan video massal",
      "confirmShots": "Daftar Shot",
      "confirmShotsValue": "{n}",
      "confirmTotal": "Total durasi",
      "confirmApprox": "~{n} dtk",
      "confirmModel": "Model video",
      "confirmResolution": "Resolusi",
      "confirmNote": "Pembuatan akan dimulai shot demi shot dengan konfigurasi di atas; tugas yang gagal dapat dicoba kembali nanti via \"Coba lagi yang gagal\".",
      "confirmStart": "Mulai ({n})",
      "selectMissing": "Pilih yang belum ada video",
      "aspectRatio": "Rasio Aspek"
    },
    "inspector": {
      "videoPromptPlaceholder": "Gunakan {'@'}Nama untuk gambar dan #Nama untuk suara; jelaskan dialog, pembicara, dan gerakan kamera…",
      "noRefs": "Tidak ada aset referensi yang terikat pada shot ini",
      "refMedia": "Referensi gambar / video / audio",
      "imageN": "Gambar {n}",
      "videoN": "Video {n}",
      "audioN": "Audio {n}",
      "uploadRefImage": "Unggah gambar referensi ({used}/{limit})",
      "uploadRefVideo": "Unggah video referensi ({used}/{limit})",
      "uploadRefAudio": "Unggah audio referensi ({used}/{limit})",
      "refAudioHint": "Audio referensi membutuhkan minimal 1 gambar atau video referensi",
      "params": "Parameter Generasi",
      "duration": "Durasi shot",
      "durationUnit": "dtk (2-30)",
      "durationHint": "Perubahan disimpan ke storyboard seketika dan berlaku untuk daftar dan pembuatan massal",
      "effective": "{model} · {res} · {dur} dtk",
      "boundRefs": "Referensi Terikat",
      "noBoundRefs": "Tidak ada aset terikat (ikatkan di panel tengah \"Referensi\")"
    },
    "tasks": {
      "title": "Tugas Generasi",
      "meta": "Terbaru lebih dulu · {n} tugas",
      "emptyTitle": "Tidak ada tugas generasi",
      "emptyDesc": "Tugas akan muncul di sini secara otomatis setelah Anda memicu pembuatan gambar/video pada langkah aset, storyboard, atau video.",
      "duration": "memakan waktu {dur}",
      "sbN": "Shot #{n}",
      "generic": "Umum",
      "fullMerge": "Penggabungan episode penuh",
      "mergeKind": "Penggabungan"
    },
    "export": {
      "notReadyDesc": "Harap selesaikan langkah storyboard dan produksi terlebih dahulu",
      "gotoScript": "Buka Naskah",
      "filmList": "Daftar Film",
      "countN": "{n} item",
      "empty": "Belum ada film. Pilih shot di bawah ini dan klik “Gabungkan yang Dipilih”.",
      "shotAssets": "Aset Shot",
      "shotStat": "{done}/{total} dihasilkan · {selected} dipilih",
      "clearSelection": "Bersihkan Pilihan",
      "selectAllReady": "Pilih Semua yang Sudah Dihasilkan",
      "mergeSelected": "Gabungkan yang Dipilih ({n})",
      "selectFirst": "Pilih minimal satu shot yang sudah memiliki video terlebih dahulu",
      "merging": "Menggabungkan…",
      "mergingToast": "Sedang menggabungkan...",
      "mergeDone": "Penggabungan selesai",
      "mergeFailed": "Penggabungan gagal",
      "previewShot": "Putar shot ini",
      "shotPreview": "Pratinjau Shot #{n}",
      "markDone": "Tandai selesai",
      "markedDone": "Selesai",
      "markDoneTitle": "Tandai ekspor episode ini selesai secara manual (klik lagi untuk membatalkan)",
      "markedDoneToast": "Ditandai sebagai selesai",
      "unmarkDoneToast": "Tanda selesai dihapus"
    },
    "image": {
      "generatingChar": "Gambar karakter sedang dibuat",
      "generatingScene": "Gambar adegan sedang dibuat",
      "generatingProp": "Gambar properti sedang dibuat",
      "batchGeneratingChar": "Gambar karakter massal sedang dibuat",
      "batchGeneratingScene": "Gambar adegan massal sedang dibuat",
      "batchGeneratingProp": "Gambar properti massal sedang dibuat",
      "allCharsDone": "Semua gambar karakter selesai dibuat",
      "allScenesDone": "Semua gambar adegan selesai dibuat",
      "allPropsDone": "Semua gambar properti selesai dibuat"
    },
    "extract": {
      "done": "Ekstraksi {type} selesai",
      "failed": "Ekstraksi {type} gagal"
    },
    "upload": {
      "assetDone": "{type} berhasil diunggah",
      "refImageFull": "Batas gambar referensi tercapai (termasuk aset adegan/karakter)",
      "refImageDone": "Gambar referensi berhasil diunggah",
      "refMax3": "Maksimal 3 referensi {type}",
      "refDone": "Referensi {type} berhasil diunggah",
      "refAudioNeed": "Audio referensi membutuhkan minimal 1 gambar atau video referensi",
      "audio": "audio",
      "refMax": "Maksimal {n} referensi {type}"
    },
    "viewer": {
      "imagePreview": "Pratinjau Gambar",
      "filmPreview": "Pratinjau Film",
      "downloadFilm": "Unduh Film"
    },
    "status": {
      "done": "Selesai",
      "generating": "Sedang dibuat",
      "failed": "Gagal",
      "todo": "Menunggu"
    },
    "resolution": {
      "smooth": "Lancar",
      "fastPreview": "Pratinjau cepat",
      "hd": "HD",
      "uhd": "UHD"
    },
    "recovery": {
      "remotePreview": "Video dihasilkan, tetapi belum disimpan ke lokal. Putar secara online atau buka tautan di bawah. Pemutaran beralih ke file lokal setelah diunduh.",
      "remoteUnavailable": "Pratinjau online tidak dapat dimuat. Coba buka tautan atau lanjutkan pengunduhan; tautan mungkin sudah kedaluwarsa.",
      "restoreDownload": "Lanjutkan unduhan",
      "localDownloadFailed": "Dihasilkan · Unduhan gagal",
      "restore": "Pulihkan video",
      "newGeneration": "Buat Ulang Video",
      "downloadFailed": "Video berhasil dibuat; pengiriman atau penyimpanan gagal. Pulihkan video.",
      "unknownSubmission": "Pengiriman tidak pasti. Periksa tugas hulu sebelum membuat ulang.",
      "downloading": "Video berhasil dibuat; sedang mengunduh",
      "diagnostics": "Salin diagnostik",
      "copied": "Diagnostik disalin",
      "confirmNew": "Tindakan ini mengirimkan tugas pembuatan baru dan mungkin memakan biaya/saldo lagi. Lanjutkan?",
      "restoreFailed": "Pulihkan video ({n})",
      "transferring": "Video berhasil dibuat; sedang mentransfer",
      "awaitingDelivery": "Video berhasil dibuat; menunggu pengiriman",
      "restoreHint": "Pulihkan video untuk melanjutkan tugas render yang sudah ada."
    }
  },
  "errors": {
    "network": "Tidak dapat menjangkau server. Periksa jaringan Anda atau pastikan layanan sedang berjalan.",
    "server": "Server mengembalikan respons yang tidak diharapkan. Silakan coba lagi nanti.",
    "unavailable": "Layanan sementara tidak tersedia. Silakan coba lagi nanti.",
    "auth": "Autentikasi gagal. Periksa pengaturan API key Anda.",
    "rateLimit": "Terlalu banyak permintaan atau kuota tidak mencukupi. Silakan coba lagi nanti.",
    "timeout": "Permintaan atau pembuatan waktu habis. Silakan coba lagi.",
    "moderation": "Konten diblokir oleh moderasi. Sesuaikan prompt atau ganti model dan coba lagi.",
    "badRequest": "Parameter permintaan tidak valid. Periksa input Anda dan coba lagi.",
    "notFound": "Sumber daya yang diminta tidak ditemukan atau telah dihapus.",
    "noTextModel": "Belum ada model teks yang dikonfigurasi. Tambahkan dan aktifkan di Pengaturan terlebih dahulu.",
    "noImageModel": "Belum ada model gambar yang dikonfigurasi. Tambahkan dan aktifkan di Pengaturan terlebih dahulu.",
    "noVideoModel": "Belum ada model video yang dikonfigurasi. Tambahkan dan aktifkan di Pengaturan terlebih dahulu.",
    "duplicateSubmit": "Pengiriman tugas sedang diproses. Mohon jangan mengklik berulang kali.",
    "agentFailed": "Eksekusi Agent AI gagal. Silakan coba lagi nanti.",
    "promptFailed": "Pembuatan prompt gagal. Silakan coba lagi.",
    "uploadTooLarge": "Ukuran file melebihi batas yang diizinkan.",
    "unsupportedType": "Jenis file atau parameter tidak didukung.",
    "requestFailed": "Permintaan gagal ({status})",
    "unknown": "Operasi gagal. Silakan coba lagi."
  },
  "tour": {
    "next": "Lanjut",
    "prev": "Kembali",
    "done": "Selesai",
    "helpTitle": "Panduan",
    "index": {
      "welcome": {
        "title": "👋 Selamat datang di Huobao Drama",
        "desc": "Novel → naskah → aset → storyboard → video → hasil akhir, semua di satu tempat. Konfigurasikan layanan AI terlebih dahulu, lalu buat proyek pertama Anda."
      },
      "create": {
        "title": "Langkah 2 · Buat proyek",
        "desc": "Klik \"Proyek Baru\": beri nama, pilih rasio aspek (horizontal/vertikal) dan gaya visual."
      },
      "settings": {
        "title": "Langkah 1 · Konfigurasikan layanan AI",
        "desc": "Semua fitur AI membutuhkan konfigurasi ini terlebih dahulu. Buka Pengaturan dan tempel Huobao API Key untuk mengatur teks/gambar/video dalam satu klik."
      }
    },
    "settings": {
      "quick": {
        "title": "Penyiapan Tercepat: Konfigurasi Cepat",
        "desc": "Tempel Huobao API Key untuk mengisi tiga konfigurasi rekomendasi (teks/gambar/video) sekaligus, lengkap dengan pengujian koneksi."
      },
      "nav": {
        "title": "Semua pengaturan ada di sini",
        "desc": "Pilih bagian di sebelah kiri: layanan AI, umum (bahasa antarmuka & konten), preset gaya, prompt & skill agent, penyimpanan, tentang."
      }
    },
    "episode": {
      "topbar": {
        "title": "Bilah atas: model & status",
        "desc": "Ubah model teks/gambar/video untuk sesi ini kapan saja; resolusi dan durasi mengikuti model yang aktif."
      },
      "script": {
        "title": "Langkah 1 · Naskah",
        "desc": "(Prasyarat: Layanan AI dikonfigurasi di Pengaturan.) Tempel novel sumber dan jalankan \"Tulis Ulang AI\" untuk mendapatkan naskah syuting."
      },
      "assets": {
        "title": "Langkah 2 · Aset",
        "desc": "Ekstrak karakter/adegan/properti dan hasilkan gambar referensi yang konsisten, disuntikkan sebagai bahan acuan untuk video."
      },
      "videos": {
        "title": "Langkah 3 · Produksi video",
        "desc": "Pecah storyboard → tinjau prompt → buat video secara massal; ulangi yang gagal dengan satu klik. Lalu gabungkan & ekspor."
      },
      "help": {
        "title": "Putar panduan kapan saja",
        "desc": "Klik tombol \"?\" ini untuk memutar ulang panduan halaman ini. Selamat berkarya!"
      }
    }
  }
}

// Bandingkan dengan en.json untuk memastikan semua key terpenuhi
const en = JSON.parse(fs.readFileSync(enPath, 'utf8'))

function findMissingKeys(source, target, prefix = '') {
  const missing = []
  for (const key of Object.keys(source)) {
    const fullPath = prefix ? `${prefix}.${key}` : key
    if (!(key in target)) {
      missing.push(fullPath)
    } else if (typeof source[key] === 'object' && source[key] !== null && !Array.isArray(source[key])) {
      missing.push(...findMissingKeys(source[key], target[key], fullPath))
    }
  }
  return missing
}

const missing = findMissingKeys(en, idLocale)
if (missing.length > 0) {
  console.error('Kunci terjemahan yang hilang di idLocale:', missing)
  process.exit(1)
}

fs.writeFileSync(idPath, JSON.stringify(idLocale, null, 2) + '\n', 'utf8')
console.log('Berhasil membuat frontend/app/locales/id.json dengan 100% paritas key!')
