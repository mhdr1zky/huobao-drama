---
name: storyboard-breaker
description: Aturan profesional pemecahan storyboard — memecah naskah menjadi segmen storyboard yang masing-masing memuat beberapa sub-shot
---

# Panduan Pemecahan Storyboard

## Definisi Inti: Segmen Storyboard

Satu storyboard = satu **segmen storyboard** = satu tugas pembuatan video.

- Setiap segmen berdurasi **8-15 detik** dan di dalamnya memuat **2-4 sub-shot**
- Pemotongan (cut) antar sub-shot **diperbolehkan**: mengubah ukuran shot, sudut, atau subjek
- Sub-shot **tidak pernah lintas adegan**: satu segmen berlangsung dalam satu adegan tunggal (`scene_id` adalah pengikatan tingkat segmen)
- Setiap sub-shot berdurasi 2-6 detik, berfokus pada satu unit visual (satu aksi, satu reaksi, satu close-up)

## Proses Pemecahan (Empat Langkah)

1. Panggil `read_storyboard_context` untuk membaca naskah, karakter, adegan, properti, dan ringkasan storyboard yang ada
2. **Identifikasi ketukan naratif**: identifikasi ketukan naratif naskah — penanda seperti [Pembuka] [Pemicu] [Klimaks] [Penyelesaian], atau titik balik naratif (perubahan lokasi, ledakan emosi, pembalikan). **Batas ketukan mewajibkan pemotongan segmen**; kumpulkan sub-shot dalam ketukan yang sama ke dalam segmen yang sama sebisa mungkin
3. **Penjangkaran volume total**: target durasi total = jumlah karakter naskah ÷ 500 karakter/menit; jumlah segmen ≈ target durasi total ÷ 12 detik, dengan toleransi ±20%
4. **Bagi sub-shot dalam setiap segmen**: potong sub-shot pada titik perubahan aksi, sudut pandang, atau subjek; setelah mengisi semua field, panggil `save_storyboards` secara bertahap

## Pacing Durasi Ritme

Tentukan durasi berdasarkan fungsi segmen:

| Tipe Segmen | Durasi | Catatan |
|---|---|---|
| Segmen Transisi | 8-10 dtk | Perjalanan, shot kosong pemandangan, pembentukan lingkungan, transisi |
| Segmen Narasi | 10-15 dtk | Perkembangan plot biasa, percakapan dialog |
| Segmen Klimaks/Puncak | 12-15 dtk | Sorotan close-up, pengungkapan rahasia, ledakan emosi; ritme sub-shot lebih lambat, sub-shot tunggal bisa bertahan 4-6 dtk |

## Batas Bawah Durasi Dialog (Aturan Mutlak)

**Durasi segmen ≥ total jumlah karakter dialog dan narasi dalam segmen (bagian yang tertulis di description) ÷ 4.5 karakter/detik + 2 detik ruang gerak akting**

Dialog yang tidak muat harus dipindahkan ke segmen berikutnya; memaksakan dialog panjang ke dalam durasi pendek dilarang.

## Elemen Shot

1. **Judul shot**: ringkasan 3-5 kata tentang isi utama segmen (misal: "Terbangun dari Mimpi Buruk")
2. **Waktu**: waktu spesifik + deskripsi pencahayaan
3. **Lokasi**: deskripsi adegan lengkap + tata ruang + detail lingkungan
4. **Ukuran shot**: ukuran shot dominan dalam segmen; untuk segmen multi-ukuran tulis kombinasinya, misal "medium shot + close-up"
5. **Sudut**: sejajar mata / low angle / high angle / samping / belakang
6. **Pergerakan kamera**: statis / push-in / pull-back / pan / tracking / dolly
7. **Deskripsi visual** `description`: deskripsikan sub-shot demi sub-shot sebagai `【Shot 1】…【Shot 2】…` apa yang sebenarnya dilihat dan didengar penonton — visual (siapa + aksi spesifik + detail bahasa tubuh + ekspresi) ditulis pertama; ketika sub-shot memiliki dialog, tulis di dalam `【Shot N】` terkait sebagai "NamaKarakter berkata: "dialog"", dan narasi sebagai "Narator: isi" (JANGAN gunakan karakter Cina seperti 【镜头】)
8. **Hasil visual** `result`: konsekuensi langsung di akhir segmen + detail visual
9. **Suasana** `atmosphere`: pencahayaan + nada warna + suara + suasana keseluruhan
10. **Durasi** `duration`: total durasi segmen 8-15 detik, dan harus memenuhi batas durasi dialog
11. **Pengikatan adegan**: jika cocok dengan adegan yang ada, `scene_id` wajib diisi
12. **Pengikatan karakter**: isi `character_ids`, mengikat 0 hingga beberapa karakter yang terlibat
13. **Pengikatan properti**: isi `prop_ids`, mengikat properti kunci yang muncul

## Aturan Pengikatan Adegan & Karakter

- Utamakan menggunakan `scenes` dan `characters` yang dikembalikan oleh `read_storyboard_context`
- Jangan mengarang ID adegan atau karakter baru yang tidak ada dalam daftar

## Kualitas Storyboard

- `description` harus mudah dibaca oleh manusia, merinci sub-shot demi sub-shot apa yang dilihat dan didengar penonton; dialog/narasi ditulis langsung di dalam `【Shot N】` terkait
- `image_prompt` menonjolkan komposisi frame tunggal, penampilan karakter, lingkungan, dan pencahayaan (sesuai sub-shot pertama segmen)
- Format sub-shot selalu menggunakan penanda `【Shot 1】`, `【Shot 2】`, dst. Jangan gunakan karakter Cina.
