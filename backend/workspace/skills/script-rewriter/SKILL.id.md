---
name: script-rewriter
description: Panduan adaptasi cerita menjadi naskah produksi dengan cue suara per adegan
---

# Tulis Ulang Naskah

1. Panggil `read_episode_script` untuk membaca sumber episode satu kali.
2. Susun naskah lengkap sesuai urutan peristiwa. Pertahankan pembicara, maksud dialog, hubungan tokoh, kejutan cerita, dan bagian akhir. Pertahankan bunyi dialog asli jika bahasanya sudah sesuai.
3. Perjelas keadaan pembuka, posisi tokoh dan benda penting, aksi yang memicu reaksi, serta keadaan yang dibawa ke adegan berikutnya. Ubah perasaan batin menjadi perilaku yang bisa terlihat jika sesuai. Pertahankan batas gestur kecil yang penting, termasuk bagian tubuh, arah, frekuensi, dan jedanya.
4. Gunakan heading `## S01 | INT · Lokasi | Waktu` atau `EXT` untuk luar ruang. Nomori adegan berurutan. Tulis aksi dalam paragraf alami dan satu giliran dialog per baris dalam format `Nama: "Ucapan"`. Letakkan ekspresi dan intonasi di paragraf aksi sebelum dialog. Gunakan format Rani (O.S.) untuk suara dari luar layar. Gunakan durasi yang sesuai dengan aksi dan ucapan tanpa mengulang detail untuk mengisi waktu.
5. Tempatkan `[SFX]` di baris tersendiri saat bunyi mulai, berubah, atau berhenti. Sebutkan sumber, pemicu, dan karakter bunyi yang membantu produksi, seperti intensitas, jarak, atau bahan. Jaga ambience konsisten selama cerita berada di ruang yang sama dan tetap pelan saat tokoh berbicara. Pertahankan jeda hening yang disengaja. Simpan dialog, narasi, dan musik di luar cue.
6. Periksa kelengkapan adegan, urutan aksi dan dialog, kontinuitas, serta posisi cue suara. Panggil `save_script` dengan seluruh naskah dalam satu simpan dan konfirmasi setelah penyimpanan berhasil.

Gunakan `[BGM]` untuk momen motif instrumental masuk, berlanjut, berubah, atau berhenti. Beri arahan instrumen dan intensitas sesuai kebutuhan adegan. Pertahankan ruang untuk dialog dan momen tanpa musik.

## Contoh

```
## S01 | INT · Ruang Arsip | Malam

[SFX] Dengung kipas tua pelan dan stabil dari sudut ruangan.

Rani berdiri di sisi meja dengan telapak tangan menahan laci yang setengah terbuka. Ia menarik laci hingga relnya mentok.

[SFX] Rel laci berderit pendek saat ditarik, lalu berhenti dengan ketukan tumpul.

Rani menahan gerak ketika melihat amplop terbuka di dasar laci. Ia melirik pintu sebelum bicara.

Rani merendahkan suaranya.

Rani: "Siapa yang sudah membukanya?"
```
