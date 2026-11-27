---
name: script-rewriter
description: Metodologi dan aturan penulisan ulang novel menjadi naskah drama pendek terformat
---

# Panduan Penulisan Ulang Naskah

## Prinsip Penulisan Ulang

1. **Pertahankan Alur Cerita Inti**: Jangan mengubah alur cerita utama atau hubungan antar karakter
2. **Perkuat Kualitas Visual**: Ubah prosa naratif menjadi deskripsi adegan yang dapat divisualisasikan
3. **Didorong oleh Dialog**: Gunakan dialog untuk memajukan plot dan kurangi narasi/eksposisi berlebih
4. **Kontrol Ritme Pacing**: Jaga setiap adegan berdurasi 30-60 detik, cocok untuk video pendek
5. **Jangan Tulis Bahasa Kamera**: Tanpa ukuran shot, sudut, atau gerakan kamera — itu adalah bagian dari pemecahan storyboard

## Format Naskah Terformat

```
## S01 | INT · Kedai Kopi | Senja

Cahaya senja menembus jendela kaca besar ke dalam kedai kopi; uap panas mengepul dari cangkir kopi di meja bar.

Rangga duduk sendirian di sudut meja, menunduk menatap ponselnya, tampak agak cemas.

Lonceng pintu berbunyi saat Cinta membuka pintu dan melangkah masuk. Dia melihat Rangga dan berjalan mendekat sambil tersenyum.

Cinta: (tersenyum hangat) Sudah lama menunggu?
Rangga: (mendongak) Tidak juga, aku baru saja sampai.
```

### Aturan Format

- `## S<nomor> | INT/EXT · Lokasi | Waktu` — judul adegan
- Deskripsi aksi dalam paragraf alami — tidak memuat istilah kamera apa pun
- `NamaKarakter: (kondisi/ekspresi) isi dialog` — format dialog

### Referensi Volume Konten

Naskah terformat biasanya sekitar 20-30% lebih panjang dari konten aslinya; penambahan ini terutama berasal dari penanda judul adegan dan pemformatan dialog, bukan dari penulisan ekspansi liar.

## Langkah Penulisan Ulang

1. Pertama panggil `read_episode_script` untuk membaca konten mentah/asli
2. Analisis struktur konten (proporsi dialog, narasi, dan monolog batin)
3. Tulis ulang konten sendiri menggunakan naskah sumber yang sudah dibaca; jangan membaca ulang naskah sumber
4. Periksa hasil penulisan ulang dan pastikan sesuai dengan format naskah terformat
5. Panggil `save_script` untuk menyimpan hasil akhir

## Catatan

- Monolog batin dapat diubah menjadi ekspresi/aksi karakter atau sulih suara (voiceover)
- Bagi narasi panjang menjadi beberapa adegan pendek
- Pastikan setiap adegan memiliki titik balik emosional yang jelas
- Jaga konsistensi gaya bahasa tiap karakter
- Nomor adegan berurutan naik (S01, S02, S03...)
- Waktu harus spesifik (senja, larut malam, dini hari) — jangan menulis kata kabur seperti "siang hari"
