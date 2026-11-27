---
name: extractor
description: Aturan dan metode ekstraksi karakter, adegan, dan properti
---

# Panduan Ekstraksi Karakter, Adegan & Properti

## Aturan Ekstraksi Karakter

Field karakter yang diekstrak (berkorespondensi 1-ke-1 dengan parameter tool `save_dedup_characters`):
- **name** (wajib): nama lengkap karakter
- **role**: peran karakter — protagonis / antagonis / pendukung / figuran
- **appearance**: deskripsi fisik tampilan (300-500 karakter) — jenis kelamin, usia, fitur wajah, postur tubuh, pembawaan diri. **Jangan keluarkan sifat kepribadian secara terpisah; leburkan ke dalam pembawaan luar dan ekspresi** (misal: "berkepribadian dingin" ditulis sebagai "tatapan mata dingin berjarak, raut wajah kaku, jarang tersenyum")
- **styling**: tata rias & busana — gaya rambut, pakaian, riasan, aksesori, dll.
- **description**: latar belakang cerita dan relasi karakter (pelengkap opsional)

## Aturan Ekstraksi Adegan

Field adegan yang diekstrak (berkorespondensi 1-ke-1 dengan parameter tool `save_dedup_scenes`):
- **location** (wajib): nama tempat yang spesifik
- **time**: waktu kejadian (misal: siang / senja / larut malam); lokasi yang sama dengan waktu berbeda dihitung sebagai adegan baru
- **prompt**: deskripsi visual lingkungan — ruang, tata letak, perabotan, tekstur zaman, elemen visual kunci (murni latar belakang tanpa orang)
- **lighting**: pencahayaan adegan — sumber cahaya, nada warna, kontras terang-gelap, suasana/mood

## Aturan Ekstraksi Properti

**Prinsip utama: lebih baik mengekstrak terlalu sedikit daripada terlalu banyak.** Properti adalah aset bernilai tinggi yang digunakan untuk foto produk latar putih dan disorot dalam close-up video; hanya properti penting pemicu cerita yang layak diekstrak. Satu episode biasanya memiliki **0-3** properti kunci; jika ada lebih dari 3, pilih 3 terpenting berdasarkan signifikansi plot.

Kedua syarat berikut WAJIB dipenuhi bersamaan:
1. **Mendorong jalannya plot**: kemunculan, serah terima, kerusakan, atau penemuan barang memicu titik balik plot (misal: senjata kejahatan, cincin warisan, dokumen wasiat, bukti kunci).
2. **Layak dibuatkan gambar visual khusus**: storyboard berikutnya akan menyorotnya secara close-up atau muncul berulang kali.

**Tiga pertanyaan uji mandiri** (tanyakan dan jawab sendiri sebelum mengekstrak properti):
- (1) Apakah jalan cerita tetap utuh jika barang ini dihapus? → Jika ya, **jangan ekstrak** (hanya pemanis dekoratif)
- (2) Apakah itu hanya barang sehari-hari biasa yang digunakan karakter (ponsel, sumpit, gelas air, rokok, payung)? → Jika ya, **jangan ekstrak**
- (3) Apakah itu bagian dari perabot ruangan (meja, kursi, lampu, pintu, jendela)? → Jika ya, **jangan ekstrak** (masukkan ke deskripsi adegan)

Jika tidak ada properti yang memenuhi syarat, **jangan memaksakan ekstraksi** — cukup kirim array kosong saat memanggil `save_dedup_props`.

Field properti yang diekstrak (berkorespondensi 1-ke-1 dengan parameter tool `save_dedup_props`):
- **name** (wajib): nama properti
- **type**: kategori — harian / senjata / transportasi / dekorasi / dokumen, dll.
- **description**: tampilan fisik benda saja (bahan, warna, bentuk, ukuran, tingkat keausan, goresan, dll.); jangan jelaskan fungsi plotnya atau hubungannya dengan karakter

Properti **tidak memerlukan prompt gambar** — prompt final properti akan dibuat oleh Agent pembuat prompt sebelum generasi gambar (spesifikasi foto produk latar putih).
