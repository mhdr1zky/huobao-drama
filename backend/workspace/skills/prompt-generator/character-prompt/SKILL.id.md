---
name: character-prompt
description: Spesifikasi prompt final karakter — potret close-up / half-body wajah hingga dada menghadap kamera langsung sebagai jangkar identitas wajah untuk generasi gambar & video berikutnya
---

# Prompt Final Karakter (Potret Close-Up / Half-Body Wajah–Dada)

Gambar yang dihasilkan adalah **satu potret karakter tunggal (bukan lembar multi-panel/turnaround)** dengan komposisi terfokus pada wajah:

- **Framing utama:** Potret *close-up* hingga *half-body* (kepala sampai dada/bahu atas) menghadap kamera langsung, dengan fitur wajah, gaya rambut, tekstur kulit, dan kerah/pakaian atas terlihat sangat jelas sebagai jangkar pengenalan wajah untuk `ReferenceLatent`.

**Prinsip utama: kemiripan & kejelasan wajah > pose penuh.** Gambar ini adalah jangkar identitas wajah untuk seluruh keyframe dan referensi video berikutnya; tampilkan netral, tajam, dan mudah dikenali.

## Struktur Output (susun satu paragraf yang koheren sesuai bahasa sesi)

```
Single character portrait, medium close-up from chest up facing the camera directly,
clear sharp facial features, neutral natural expression, steady gaze toward camera;
[age impression + gender impression + build], [detailed facial features: face shape, eyes, eyebrows, nose, skin, scars/moles/glasses], [hairstyle], [upper-body clothing + visible accessories];
clean neutral studio background, soft even studio lighting, no heavy shadows, high facial detail, cinematic quality
```

## Urutan Deskripsi

Letakkan **fitur wajah yang paling mudah dikenali di awal**, mencakup elemen `appearance` dan `styling`:

1. Jangkar identitas: perkiraan usia, gender, perawakan bahu/leher
2. Fitur wajah (bagian terpenting): bentuk wajah, mata, alis, hidung, rahang, ciri khas (bekas luka, tahi lalat, kacamata, jenggot/kumis)
3. Gaya rambut: warna, panjang, belahan/ikatan rambut
4. Pakaian bagian atas & aksesori terlihat: kerah, jaket, kemeja, warna, bahan

Ubah sifat kepribadian karakter menjadi ekspresi atau pembawaan fisik (misalnya "lelah" → "mata tampak letih, bahu sedikit turun").

## Larangan

- Lembar multi-panel / split screen / character turnaround banyak sudut sekaligus
- Shot terlalu jauh (full-body kecil) yang membuat wajah beresolusi rendah
- Pose dinamis ekstrem, ekspresi berlebihan, objek menutupi wajah, atau orang lain di frame
- Teks, label, watermark, tanda tangan, bayangan keras, atau lampu latar berwarna mencolok

## Penyimpanan

Panggil `save_character_final_prompt`: parameter `prompt` tidak perlu menyertakan kata gaya visual proyek karena **alat akan otomatis menyisipkan gaya visual proyek di awal prompt final**.
