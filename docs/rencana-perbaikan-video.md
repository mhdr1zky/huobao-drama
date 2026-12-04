# Rencana Perbaikan Video HuoBao Drama

Gunakan **audio kunci dan timeline episode sebagai dasar render, pemilihan klip, dan ekspor**. Tujuannya agar gerak bibir mengikuti dialog yang disetujui, potongan adegan jatuh di waktu yang direncanakan, dan karakter tetap konsisten. Mulai dengan satu klip uji sebelum membuka render satu episode.

HuoBao sudah punya audio per shot, editor waktu dialog, pi-H3 dengan T8 `lock`, jangkar adegan, dan panel review. Resep Drama Create menyatukan persiapan itu pada satu take dialog episode. Dari take tersebut, resep membuat `jam-induk.json` dan beberapa versi WAV. Klip satu penutur memakai trek tokoh dan efek, klip dua penutur memakai campuran penuh, dan klip aksi tanpa ucapan memakai trek efek. Setiap WAV dipotong dari timeline yang sama dengan waktu dalam prompt. Acuan utama adalah **DRAMA-AI v1.1, Drama Create, versi cepat pi-H3**, §4–§6, §8–§9, dan §12.

## 1. Siapkan take dan kunci timeline

- Tambahkan alur **Audio Induk** pada editor episode. Untuk tahap pertama, unggah WAV dialog, impor `jam-induk.json` jika tersedia, atau tandai awal dan akhir tiap giliran secara manual. Gunakan kembali pemutar dan editor waktu dialog. Simpan tokoh, teks, waktu mulai dan selesai, serta jeda yang disengaja. Simpan waktu per kata jika hasil penyelarasan tersedia.
- Setelah pengguna mendengar dan menyetujui take, simpan revisi audio, dialog, dan timeline sebagai satu kesatuan. Siapkan potongan WAV untuk setiap klip dari revisi itu. Gunakan jeda antarucapan untuk batas klip dan pertahankan napas serta jeda yang dibutuhkan adegan. Catat waktu mulai dan selesai klip di episode, lalu turunkan waktu lokal untuk prompt.
- Tambahkan pembuatan satu take dengan ElevenLabs, penyelarasan Scribe, dan pembuatan stem tokoh serta efek setelah jalur impor lulus. Sediakan koreksi manual untuk batas giliran atau kata yang meragukan.

**Lulus ketika** satu take yang sama menghasilkan potongan WAV dan waktu prompt yang dapat dibuat ulang, setiap giliran punya penutur yang jelas, dan kata di sekitar batas klip tetap utuh. Gunakan jalur audio episode dan [editor waktu dialog](../frontend/app/components/ShotDialogueTiming.vue) sebagai titik awal.

## 2. Render klip dari audio dan acuan yang disetujui

- Susun satu klip dari satu atau beberapa shot storyboard. Untuk dialog bergantian, gunakan satu penutur aktif per shot dan framing yang memperlihatkan mulut. Letakkan perpindahan badan dan reaksi besar di jeda. Buat prompt dengan waktu lokal untuk setiap ucapan dan pergantian kamera.
- Tetapkan jenis sambungan pada storyboard. **Lanjut gerak** memakai frame akhir dari klip sebelumnya yang sudah disetujui. **Ganti sudut** memakai still dengan komposisi baru dan posisi, arah pandang, kostum, serta properti yang sesuai. **Mulai adegan baru** memakai keyframe pembukanya sendiri. Susun still sebagai `<Picture 1>`, diikuti referensi wajah tokoh yang tampil. Tampilkan urutan ini sebelum render.
- Pakai kembali preset pi-H3 dua langkah dan kirim potongan WAV sebagai input **T8 `lock`**. Mulai dengan profil dialog vertikal sekitar **576 × 1024 pada 24 fps** seperti resep. Validasi durasi dan jumlah frame `17k + 5`, lalu rencanakan potongan di jeda jika klip melampaui batas profil. Simpan revisi WAV dan acuan, rentang waktu, prompt, profil, dan seed bersama tugas agar hasil bisa dibandingkan.

**Lulus ketika** satu klip uji dengan dua penutur memakai WAV dan acuan yang benar, pergantian kamera jatuh di sekitar jeda yang direncanakan, serta wajah dan kostum cocok dengan referensi. Gunakan kembali [preset pi-H3](../backend/workspace/workflows/pi_h3_2step.json), [layanan render](../backend/src/services/generation.ts), dan [jangkar adegan](../backend/src/services/scene-anchor.ts).

## 3. Tinjau klip dan jaga hasilnya sampai ekspor

- Perluas panel review dengan pemutaran pada kecepatan normal dan 0,5×, penanda waktu penutur, dan pratinjau frame di kedua sisi sambungan. Periksa bibir pada awal serta akhir kalimat, mulut pendengar saat hening, waktu pergantian kamera, dan identitas di awal, tengah, dan akhir klip. Perbaiki klip yang bermasalah dan simpan percobaannya untuk perbandingan.
- Catat persetujuan pada versi klip yang ditinjau. Perubahan pada potongan WAV, jadwal potongan kamera, atau frame acuan menandai klip yang terdampak untuk ditinjau kembali. Simpan video mentah, hasil koreksi **Lip-Sync (ComfyUI)**, dan hasil mixing sebagai versi terpisah. Mixing harus membaca versi visual yang dipilih.
- Rakit gambar berdasarkan batas timeline dan versi klip terpilih. Pakai master audio dari revisi yang sama untuk ekspor dan tambahkan BGM pada tahap mixing. Tampilkan klip bermasalah sebelum ekspor final jika ada celah, tumpang tindih, atau rentang yang melampaui video sumber.

**Lulus ketika** klip yang diputar saat review sama dengan gambar yang masuk ekspor, kata awal hingga akhir tetap terdengar, dan dialog tetap selaras setelah mixing. Perluas [pemeriksaan input render](../backend/src/services/render-input-review.ts), [mux audio](../backend/src/services/ffmpeg-audio-mix.ts), dan [ekspor episode](../backend/src/services/ffmpeg-merge.ts).

## Uji penerimaan dan urutan penerapan

**Produksi Audio → Audio Induk** sudah menyiapkan WAV terkunci per shot. **Produksi Video → Multishot** sudah menggabungkan shot berurutan dalam satu render pi-H3, memberi pratinjau audio dan acuan, serta menyimpan klip utuh untuk ditinjau pada 1× atau 0,5×. Setelah pengguna menyetujui klip, potongan hasilnya masuk ke storyboard dan dapat dipakai dalam ekspor yang tersedia.

Ekspor HuoBao memakai durasi video per shot, atau durasi timeline saat Audio Induk terkunci. Trek audio yang pendek diisi hening hingga batas shot dan jeda awal audio dipertahankan. Jika audio render berbeda dari WAV terkunci, aplikasi meminta render yang sesuai sebelum ekspor. Ekspor uji shot 7–8 mempertahankan **2.100 frame** dengan audio sepanjang **87,500 detik**.

Pilot menggunakan media **Episode 1 HuoBao Drama**. Shot 7–8 tersedia untuk memeriksa dialog panjang dan sambungan. Pada shot 10, audio render berdurasi 3,2 detik dan WAV aktif berdurasi 8 detik. Uji waveform pada bagian ucapan menunjukkan waktu yang sama, sementara WAV aktif mempunyai sekitar lima detik hening di akhir.

1. **Uji lokal.** Gunakan WAV dan rentang waktu tetap untuk menguji pemotongan di jeda, penggantian revisi audio, dan alur *lip-sync → mixing → ekspor*. Gunakan kasus shot 10 Episode 1 sebagai regresi untuk mendeteksi perbedaan audio yang sedang aktif dengan audio yang dipakai saat render. Uji juga ekspor episode lama dan mode audio native.
2. **Uji render.** Pilih satu rangkaian dialog pendek dari Episode 1 HuoBao. Pakai audio dan acuan karakter dari proyek tersebut. Setelah klip lolos review, uji sambungan shot 7–8 untuk memeriksa arah gerak, pergantian sudut, serta konsistensi wajah dan kostum.
3. **Uji episode pilot.** Bandingkan hasil dari klip yang sudah disetujui dengan hasil ekspor. Catat berapa klip yang lolos pada percobaan pertama dan alasan render ulang. Terapkan ke proyek lain setelah bibir, sambungan, dan identitas karakter lolos pemeriksaan pada satu episode.
