---
name: video-prompt
description: Spesifikasi prompt video — menghasilkan prompt pembuatan video terbagi waktu dari konten segmen storyboard, dengan potongan kamera (cut) diperbolehkan dalam satu segmen
---

# Prompt Video (segmen storyboard → video_prompt)

Dari deskripsi segmen storyboard tunggal (berisi struktur sub-shot 【Shot N】 dan dialog/narasi) / suasana (atmosphere) / durasi, hasilkan `video_prompt` yang menggerakkan model video AI. **Satu segmen storyboard = satu video berdurasi 8-15 detik, dengan potongan kamera diperbolehkan di dalamnya**: segmen berurutan dapat berupa shot berbeda, tetapi segmen secara keseluruhan **tidak pernah berpindah adegan**.

## Format

**Baris pertama `video_prompt` adalah header**: sebutkan karakter dan adegan yang muncul di video ini dengan awalan @, kemudian ikuti dengan pembagian waktu per 3 detik.

```
Characters: @Rangga, @Cinta; Scene: @Kedai Kopi.
0-3s: @Kedai Kopi, close shot, kamera statis; @Rangga menunduk menatap ponselnya, jari mengetuk meja berulang kali, ekspresi cemas.
3-6s: Cut ke wide shot pintu masuk; lonceng berbunyi saat @Cinta mendorong pintu dan melangkah masuk membawa hembusan udara sejuk.
6-9s: Cut kembali ke medium shot; @Cinta berjalan mendekat sambil tersenyum lalu duduk di hadapan Rangga; Rangga berkata: "Akhirnya kau datang juga."
```

Bagi menjadi segmen 3 detik, setiap rentang waktu kontinu tanpa tumpang tindih dan tanpa celah kosong.
