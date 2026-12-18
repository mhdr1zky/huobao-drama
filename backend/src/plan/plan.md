# Rencana Modifikasi: Huobao Drama menjadi Versi HEMAT untuk RTX 3050 6GB + Minimax H3 + Episode 5 Menit + Keyframe

## Ringkasan Tujuan
Mengubah aplikasi Huobao Drama menjadi versi HEMAT yang dioptimalkan khusus untuk:
- GPU: RTX 3050 dengan kapasitas RAM 6GB
- Perangkat keras: Minimax H3 (di lokasi lokal)
- Durasi episode: 5 menit (300 detik)
- Penggunaan keyframe: 25 shot, masing-masing 12 detik

Aplikasi akan diubah dengan pendekatan berkelanjutan yang mempertahankan data lama dan mengoptimalkan penggunaan sumber daya GPU.

## Fase Implementasi (Satu per Satu)

### Fase 1: Modifikasi Database (backend/src/db)

**Tujuan**: Membuat struktur database untuk mendukung fitur HEMAT dengan keyframe dan durasi episode yang teratur.

#### Perubahan:
- Tambahkan tabel baru `keyframes` dengan kolom:
  - `id`: primary key
  - `shot_id`: menghubungkan ke shot
  - `position`: 'start', 'middle', atau 'end' (dengan check constraint)
  - `image_path`: path file gambar
  - `prompt`: prompt untuk setiap keyframe
  - `created_at`: waktu pembuatan
- Tambahkan kolom ke tabel `shots`:
  - `duration`: default 12 detik (untuk 300 detik episode, ada 25 shot)
  - `keyframe_mode`: default '3-keyframe'
  - `cost_estimate`: estimasi biaya
- Tambahkan kolom ke tabel `projects`:
  - `episode_duration`: default 300 detik (untuk episode 5 menit)
  - `total_cost`: total biaya proyek

#### Implementasi:
- Gunakan pernyataan ALTER TABLE untuk menghindari penghapusan data lama.
- Semua perubahan dilakukan dalam migrasi berurutan dengan file migration yang terstruktur.
- File migrasi dibuat di `backend/src/db/migrations/01_add_keyframes_and_columns` dengan format TypeScript yang sesuai dengan better-sqlite3.

#### Keamanan:
- Setiap perubahan menggunakan klaim "IF NOT EXISTS" untuk menghindari error jika kolom sudah ada.
- Tidak ada penghapusan data lama atau penyesuaian otomatis terhadap nilai sebelumnya.
- Dalam kasus kegagalan, semua migrasi dapat dibatalkan dengan menjalankan pernyataan down pada setiap file migration.


### Fase 2: Modifikasi Agent Storyboarding (script_rewriter & storyboard)

**Tujuan**: Mengubah alur penghasilan naskah agar sesuai dengan durasi episode 5 menit dan penggunaan keyframe yang teratur.

#### Perubahan:
- Ubah prompt agent storyboard untuk:
  - Membagi 1 episode 300 detik menjadi **25 shot**, masing-masing **12 detik**.
  - Larang membuat satu shot lebih dari 15 detik. Jika terjadi, otomatis pecah menjadi 3 shot (10 detik) dengan koneksi berkelanjutan.
- Untuk setiap shot:
  - Agent harus menghasilkan **3 prompt keyframe**:
    1. Prompt Keyframe Awal: [pose awal + lokasi + ekspresi]
    2. Prompt Keyframe Tengah: [pose puncak emosi / aksi]
    3. Prompt Keyframe Akhir: [pose penutup, HARUS SAMA dengan Keyframe Awal shot berikutnya agar nyambung]
- Format prompt video final:
  "Animate from first frame to last frame, using middle frame as peak action: [deskripsi gerakan singkat]"

#### Implementasi:
- Pengaturan ini diterapkan di file agent storyboarding dan script rewriter.
- Prompt akan disesuaikan dengan struktur data baru yang ditambahkan oleh database modifikasi (tabel keyframes).
- Untuk setiap shot, tiga prompt keyframe harus dikirim ke MiniMax H3 untuk generasi gambar.

#### Keamanan:
- Jika naskah menghasilkan shot lebih dari 15 detik, sistem akan secara otomatis memecahnya menjadi beberapa shot yang lebih pendek dengan koneksi berkelanjutan.
- Tidak ada penyesuaian terhadap nilai sebelumnya; hanya perubahan struktur dalam alur pengolahan naskah.


### Fase 3: Modifikasi Karakter Management (Character Management)

**Tujuan**: Menjadikan karakter sebagai Single Source of Truth dengan referensi gambar master yang stabil.

#### Perubahan:
- Saat user pertama kali menghasilkan foto karakter via Gemini, simpan sebagai `master_image` dan KUNCI.
- Semua keyframe setelahnya WAJIB menggunakan `master_image` sebagai referensi (dikirim sebagai input ke Gemini/model gambar).
- Tambahkan dua tombol di UI:
  - [Lock Karakter]: untuk membatasi penghasilan foto master baru
  - [Ganti Foto Master]: untuk menggantikan gambar master saat diperlukan.

#### Implementasi:
- Pengaturan ini diterapkan di file karakter management dan layanan generatif.
- Ketika karakter di-lock, sistem akan mempertahankan `master_image` yang sudah ada dan tidak menghasilkan versi baru.
- Jika karakter di-ganti, sistem akan menggantikan gambar master secara otomatis.

#### Keamanan:
- Sistem akan tetap mempertahankan data lama saat melakukan perubahan.
- Tidak ada penghapusan data lama atau penyesuaian terhadap nilai sebelumnya;
- Dalam kasus kegagalan, semua pengaturan dapat dibatalkan dengan mengembalikan status karakter ke default.


### Fase 3: Modifikasi Generate Video - GANTI DARI TEXT-TO-VIDEO KE IMAGE-TO-VIDEO

**Tujuan**: Mengubah mode generasi video dari text-to-video menjadi image-to-video untuk memenuhi kapasitas RTX 3050 6GB.

#### Perubahan:
- Di file service video generation (yang memanggil MiniMax H3 / Seedance / Wan):
  - Ubah mode default dari `text-to-video` menjadi `image-to-video` atau `first-last-frame`.
  - Input video generation harus:
    - `first_frame_image`: Keyframe Awal
    - `last_frame_image`: Keyframe Akhir
    - `middle_frame_image`: (opsional)
    - `prompt`: deskripsi gerakan singkat
- JANGAN kirim prompt teks saja tanpa gambar. Jika keyframe belum ada, tolak generate dan tampilkan error "Buat Keyframe dulu".
- Tambahkan setting:
  - Draft = 768p (default)
  - Final = 2K

#### Implementasi:
- Pengaturan ini diterapkan di file-service video generation yang terkait dengan MiniMax H3 dan layanan rendering.
- Sistem akan mengirimkan gambar keyframe sebagai input, bukan hanya prompt teks.
- Jika semua keyframe belum ada, sistem akan menolak proses generasi dan memberikan pesan error yang jelas.

#### Keamanan:
- Tidak ada penghapusan data lama atau penyesuaian terhadap nilai sebelumnya;
- Dalam kasus kegagalan, semua pengaturan dapat dibatalkan dengan mengembalikan mode default ke text-to-video.


## Alur Implementasi (Rinci)

1. **Pertama**, jalankan modifikasi database:
   - Jalankan semua migrasi di `backend/src/db/migrations/01_add_keyframes_and_columns` secara berurutan.
   - Pastikan tidak ada data yang hilang atau terpengaruh.

2. **Kedua**, implementasikan perubahan pada agent storyboarding:
   - Edit file script_rewriter dan storyboard untuk mengintegrasikan prompt baru.
   - Pastikan sistem memahami aturan pembagian 25 shot dengan durasi 12 detik.

3. **Ketiga**, implementasikan perubahan pada karakter management:
   - Edit file character management dan UI.
   - Tambahkan logika untuk mengelola `master_image` dan tombol di UI.

4. **Keempat**, implementasikan perubahan pada service video generation:
   - Ubah mode default di file-file yang memanggil MiniMax H3 atau layanan rendering.
   - Pastikan sistem mengirimkan gambar keyframe sebagai input, bukan hanya prompt teks.

5. **Terakhir**, lakukan pengujian komprehensif untuk memastikan semua fitur berfungsi secara konsisten:
   - Uji dengan episode 300 detik yang dibagi menjadi 25 shot.
   - Verifikasi bahwa setiap shot memiliki 3 keyframe sesuai format.
   - Pastikan sistem menolak generasi jika keyframe belum ada.

## Tantangan dan Pertimbangan

- **Kapasitas RTX 3050 6GB**: Perlu memastikan bahwa semua video generation tidak melebihi kapasitas RAM (6GB). Pengaturan resolusi default (768p untuk draft) akan membantu.
- **Kompatibilitas dengan Minimax H3**: Harus memastikan bahwa format input dan output dari MiniMax H3 sesuai dengan ekspektasi sistem.
- **Pengelolaan data lama**: Semua perubahan harus dilakukan secara aman untuk tidak mengganggu data historis yang sudah ada.

## Rekomendasi Pemantauan

- Setelah setiap fase, jalankan uji coba dengan episode standar (300 detik).
- Periksa bahwa semua keyframe dibuat sesuai format dan durasi.
- Pastikan sistem menolak generasi jika keyframe belum ada.
- Verifikasi bahwa karakter master tetap stabil saat di-lock atau diganti.

## Catatan Akhir
Ini adalah rencana yang terstruktur untuk memungkinkan QWEncoder menjalankan semua modifikasi secara tepat. Setiap perubahan telah direncanakan dengan alur yang jelas dan aman, serta menyertakan pertimbangan terhadap kapasitas RTX 3050 6GB.