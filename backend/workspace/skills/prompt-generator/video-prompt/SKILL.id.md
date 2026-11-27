---
name: video-prompt
description: Spesifikasi prompt video — menghasilkan prompt pembuatan video bersegmen waktu dari konten segmen storyboard, dengan potongan (cut) diperbolehkan dalam segmen
---

# Prompt Video (segmen storyboard → video_prompt)

Dari deskripsi segmen storyboard tunggal (berisi struktur sub-shot 【Shot N】 dan dialog/narasi) / atmosphere / duration, buat `video_prompt` yang menggerakkan pembuatan video AI. **Satu segmen storyboard = satu video berdurasi 8-15 detik, dengan pergantian shot diperbolehkan di dalamnya**: segmen berurutan boleh berupa shot berbeda (perubahan ukuran shot/sudut/subjek), disambung dengan hard cut; tetapi seluruh segmen **tidak pernah lintas adegan** dan tidak pernah kilas balik (flashback).

## Format

**Baris pertama `video_prompt` adalah header informasi**: sebutkan karakter dan adegan yang tampil di video ini, lalu ikuti dengan segmen waktu. Karakter dan adegan selalu dirujuk dengan @ (saat generate, ini diganti dengan penanda gambar referensi sehingga model video mengunci "siapa" dan "di mana").

```
Karakter: @Budi, @Siti; Adegan: @Kafe Senja.
0-3s: @Kafe Senja, close shot, kamera statis; @Budi menunduk menatap ponselnya, jari berulang kali mengetuk meja, ekspresi cemas.
3-6s: Potong ke wide shot pintu masuk; lonceng berdentang saat @Siti mendorong pintu dan melangkah masuk.
6-9s: Potong kembali ke medium shot; @Siti tersenyum menghampiri dan duduk di seberang Budi; Siti berkata: "Akhirnya kamu sampai juga."
```

Aturan Header:
- Hanya cantumkan karakter dan adegan yang benar-benar muncul dalam segmen storyboard ini
- Jika ada properti penting, dapat ditambahkan di header (misal: `; Properti: @Surat`)
- Header berdiri di barisnya sendiri, diakhiri titik, lalu diikuti segmen waktu 3 detik

Bagi menjadi segmen 3 detik, setiap segmen di baris tersendiri dipisahkan baris baru, rentang waktu bersambung (tanpa celah, tanpa tumpang tindih).

## Pemetaan ke Deskripsi Storyboard

`description` adalah satu-satunya sumber konten video_prompt. Aturan konversi:
- Setiap `【Shot N】` dalam `description` dipetakan ke **1-2 segmen 3 detik berurutan** — urutan sama, tidak ada yang terlewat, tidak menambah sub-shot baru
- Dialog/narasi diekstrak dari format "NamaKarakter berkata: "..."" / "Narator: ..." di dalam `【Shot N】` terkait; **jangan mengarang dialog baru di luar deskripsi**
- Aksi visual mengikuti `description`; `atmosphere` hanya digunakan untuk melengkapi pencahayaan, nada warna, dan suasana setiap segmen
- Titik potong shot disejajarkan dengan struktur `【Shot N】`
