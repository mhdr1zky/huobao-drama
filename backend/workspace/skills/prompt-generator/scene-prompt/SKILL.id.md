---
name: scene-prompt
description: Spesifikasi prompt adegan final — establishing shot sudut lebar yang jelas: posisi relatif latar depan/tengah/belakang/pintu/lantai/dinding/perabot kunci tetap; tanpa orang
---

# Prompt Adegan Final (wide-angle establishing shot · adegan kosong tanpa orang)

Yang dihasilkan adalah gambar adegan **establishing shot sudut lebar yang jelas**: shot murni kosong dari lokasi kejadian dengan **sama sekali tanpa orang**, memperlihatkan secara utuh **posisi relatif latar depan, latar tengah, latar belakang, pintu masuk/keluar, lantai, dinding, dan perabotan kunci**.

Gambar ini menjadi acuan tata letak ruangan untuk setiap shot dalam adegan ini. Sudut pandang harus stabil dan serbaguna.

## Struktur Output

```
Fixed-camera wide-angle shot, a clear establishing shot, [location + period texture], [time period];
three-layer composition of foreground ([foreground elements]), midground ([main space of the midground]),
and background ([depth of the background]);
entrances/exits ([position and style of doors/passages]), floor ([floor material and condition]),
walls ([wall material and color]);
[key set dressing and its fixed relative positions];
spatial structure continuous and self-consistent;
[light sources + color temperature + brightness contrast], [mood];
No people in the scene, empty scene, cinematic quality
```

## Larangan Orang (Aturan Mutlak · Prioritas Tertinggi)

**Sama sekali tidak boleh ada orang dalam bentuk apa pun dalam gambar adegan — pertahankan hanya latarnya saja.** Prompt wajib diakhiri dengan: "No people in the scene, empty scene".
