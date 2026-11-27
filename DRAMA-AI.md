# DRAMA AI — paket satu berkas (OpikPun AI · v1.0 · November 2026)

> **Untuk kamu yang membeli:** buka agen AI-mu di laptop — Claude Code (di terminal atau di aplikasi Claude Desktop Mac/Windows — pilih **Code**, bukan Chat), Codex, Antigravity, atau agen lain yang bisa
> membaca berkas dan menjalankan perintah terminal — seret berkas ini ke jendelanya, lalu ketik:
> **"Baca berkas ini sampai habis, lalu bantu aku bikin drama pendek AI pertamaku."**
> Selebihnya agen yang memandu. Kamu cukup menjawab pertanyaannya, memasukkan kunci akunmu sendiri, dan menilai hasilnya.

Contoh hasil resep ini: drama 71 detik **"Orderan Terakhir"** (dua mantan bertemu lagi di halte saat hujan) — 9:16, 60 fps,
1152×2048, dialog ElevenLabs yang bibirnya sinkron, efek suara per lapisan, musik, grade per babak, judul, subtitle.

---

## 0. UNTUK AGEN AI — baca bagian ini dulu

Kamu sedang membantu pemilik laptop ini membuat **drama pendek berdialog dua tokoh** (FTV/micro-drama vertikal) dengan
tokoh AI buatan mereka sendiri, memakai resep yang sudah dipakai produksi sungguhan oleh OpikPun AI:
cerita → naskah per kalimat → suara (ElevenLabs, satu take) → tokoh → **still patokan posisi** → render MiniMax H3
**multishot** di pod GPU → cek bibir → FaceRefine shot jauh → pasca 60 fps → rakit → musik → finishing → subtitle.

Cara kerja dengan berkas ini:

1. **Baca seluruh berkas sampai baris terakhir sebelum melakukan apa pun.** Aturan yang penting tersebar di banyak
   bagian (terutama §8 dan §15); yang terlewat baru ketahuan sesudah GPU dibayar.
2. **Bongkar lampiran.** Bagian terakhir berisi semua skrip dan templat di antara baris `<<<BERKAS jalur>>>` dan
   `<<<AKHIR>>>`. Tanyakan pemilik di folder mana proyeknya ditaruh (usul: `~/drama-ai`), lalu jalankan pembongkar §17.
3. **Kerjakan fase demi fase (§3–§14), berurutan.** Satu fase selesai dan dinilai pemilik, baru lanjut.
4. **Kunci dan kata sandi:** minta pemilik menyimpannya sendiri (`~/.elevenlabs_key` atau variabel lingkungan).
   Jangan pernah menampilkan, mencetak, mengulang, atau menulis isi kunci ke log atau ke berkas proyek.
5. **Yang berbayar selalu minta izin dulu**, dengan perkiraan biayanya: pod GPU, suara, efek suara, gambar. Pod yang
   sudah tidak dipakai: ingatkan pemilik untuk **menghancurkannya** (bukan cuma dimatikan; disk tetap ditagih).
6. **Satu dulu, baru banyak.** Render satu klip, periksa, baru klip berikutnya. Skrip berhenti di galat pertama.
7. **Periksa hasil sendiri sebelum melapor**, dengan alat ukur (§9) — jangan menilai bibir/suara dari tebakan.
   Kalau kamu tidak bisa mendengar audio, katakan begitu dan pakai ukuran; yang menilai rasa tetap pemilik.
8. **Patuhi §1** (aturan isi dan lisensi).

## 1. Aturan isi dan lisensi (wajib)

**MiniMax H3** dipakai di bawah *MiniMax H3 Community License Agreement*
(https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/LICENSE). Ringkasan (bukan nasihat hukum; teks lisensi yang berlaku):
- Berlaku di seluruh dunia **kecuali Uni Eropa, Inggris, Korea Selatan, dan Amerika Serikat**. Kalau pemilik tinggal di
  salah satu wilayah itu, berhenti di sini.
- Komersial boleh selama omzet di bawah 20 juta dolar AS per tahun. Produk komersial menampilkan tulisan **"MiniMax H3"**.
- Hasil video milik pembuatnya; pembuat yang bertanggung jawab atas isinya. Berkas ini tidak membagikan bobot model.
  NOTICE: *"MiniMax H3 is licensed under the MiniMax H3 Community License Agreement, Copyright © 2026 MiniMax. All Rights Reserved."*

| model / node | sumber | lisensi |
|---|---|---|
| PRISM_DMAD_PDMD_int8 (UNET) | huggingface.co/OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM | gabungan Singularity (Apache-2.0) + 10Eros-Max (lisensi H3 + LTX 2.3, Wan 2.2, Krea 2). Berlapis — baca kartu modelnya |
| Realism People LoRA | huggingface.co/fal/MiniMax-H3-Realism-People-LoRA | lisensi H3 |
| Molmo2-8B H3 encoder | huggingface.co/Alissonerdx/Molmo2-8B-Minimax-H3 | Apache-2.0 |
| ComfyUI-H3-FaceRefine | github.com/Carasibana/ComfyUI-H3-FaceRefine | lihat repo |
| face_yolov8m | huggingface.co/Bingsu/adetailer | lihat kartu model |
| DLSS5 (opsional) | github.com/Konohamaru04/ComfyUI-NVIDIA-DLSS-Frame-Interpolation | build komunitas, bukan rilis resmi NVIDIA |

**Musik:** pakai musik yang **boleh kamu pakai** (ElevenLabs Music, YouTube Audio Library, lagu berlisensi, atau lagu buatanmu).
Lagu terkenal dari YouTube hanya untuk latihan pribadi yang tidak diunggah — begitu diposting, kena klaim hak cipta.

**Isi yang tidak boleh dibuat** (Acceptable Use Policy H3 dan aturan platform): wajah, nama, atau suara orang nyata tanpa
izin tertulisnya; anak di bawah umur dalam bentuk apa pun; konten seksual; hoaks, fitnah, SARA; video AI yang disamarkan
sebagai rekaman asli. **Selalu beri label AI** saat posting. Tokoh di paket ini tokoh rekaan buatan pemilik.

## 2. Yang dibutuhkan

**Di laptop:** agen AI, Python 3.10+, ffmpeg, OpenSSH, curl. Opsional: Blender 4.x/5.x (denah §6; tanpa Blender tetap
bisa), Codex CLI (gambar), dan MediaPipe untuk cek bibir:
`python3 -m venv ~/.local/share/lipsync && ~/.local/share/lipsync/bin/pip install mediapipe opencv-python-headless numpy`
lalu unduh `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`
ke `~/.local/share/lipsync/model/`. Agen: periksa satu per satu dan bantu pasang yang belum ada.

**Akun** (perkiraan November 2026, cek halaman resminya):

| akun | untuk | perkiraan |
|---|---|---|
| satu langganan agen AI | menjalankan langkah-langkah ini | ±$20/bulan |
| Codex **atau** Nano Banana (Gemini) | tokoh, plat, still patokan | ikut langganan yang ada |
| ElevenLabs Creator atau lebih | dialog eleven_v4 + Sound Effects v3 + Scribe | mulai $22/bulan (dialog + efek satu episode ±30–50 rb kredit) |
| vast.ai atau RunPod | pod RTX 5090 32 GB, RAM ≥40 GB, disk ≥150 GB | ±$0,4–1,4/jam |

**Perkiraan GPU satu episode 60–70 detik:** render ±10–15 klip × 40–100 dtk, FaceRefine ±100 dtk per shot jauh, pasca
±40 menit → **±1,5 jam GPU**.

## 3. Fase 1 — Cerita dan naskah per kalimat

1. Minta pemilik satu premis dua tokoh dengan **kail** (contoh: ojek online menjemput penumpang yang ternyata mantannya).
2. Susun **beat**: pembuka (suasana) → pemicu → kail (saling mengenali) → penahan (hujan, mogok, antre) → basa-basi canggung
   → luka lama → pengakuan → lega → penutup bercanda yang menyambung ke awal. Tulis tabel beat dan periksa: **tiap jawaban
   harus menjawab sesuatu yang memang diucapkan.** (Terbukti: "aku ninggalin kamu bukan karena kamu nganggur" baru nyambung
   setelah tokoh lain bertanya "gara-gara aku nganggur, kan?".)
3. **Logika fisik = cerita.** Kalau tokoh datang naik motor, cuacanya kering dulu; hujan turun sesudah mereka berkumpul.
   (Terbukti: tokoh "datang saat hujan tapi tidak basah" langsung dianggap AI slop.) Tulis kondisi tiap tokoh per beat
   (kering/basah, pegang apa, duduk/berdiri).
4. Tiap kalimat: siapa → ke siapa → **subteks** (sedang merasa apa). Subteks jadi tag ElevenLabs di §4.
5. **Rencana kamera per kalimat** (tabel: jam, siapa bicara, kalimat, shot, kenapa). Aturannya:
   - **yang bicara selalu MCU atau lebih dekat; shot lebar TIDAK berdialog** ("kalau jauh jangan ngomong");
   - **satu penutur per shot**; **hening = reaksi tunggal** pendengar, bukan shot berdua (wajah kecil di shot berdua pecah);
   - aksi badan (menunduk, tersenyum, melirik) di **jeda**, tidak di tengah kalimat (bibir berhenti bergerak kalau ada aksi);
   - tidak ada yang menatap kamera;
   - dua tokoh yang **duduk bersebelahan** jangan diambil dari balik bahu (badan lawan bicara jadi digambar menghadap kamera);
     ambil tunggal dari depan, kepala menoleh ke satu sama lain.

## 4. Fase 2 — Suara (dibuat DULU, sebelum GPU)

1. Pilih suara di ElevenLabs (Voice Library bahasa Indonesia / Voice Design). Satu `voice_id` per tokoh, tetap selamanya.
2. Isi `templat/dialog.json` → `suara/dialog.json`: **semua kalimat episode dalam SATU take**, tiap kalimat diberi tag
   subteks pendek bahasa Inggris (`[awkward, quiet, forcing a polite smile]`, `[cold, quick]`, `[hurt, voice breaking slightly]`).
   Tanpa tag, v4 membaca dengan nada ceria bawaannya ("lebay, gk kayak kaget ketemu mantan"). **Jangan** tag teriak/proyeksi.
   `audio_effects` jalan terbuka: `street`, distance 0,2, send 0,3. **Jangan** `background_noise_id`, **jangan** distance tinggi.
3. `python3 alat/suara.py suara/dialog.json suara/take.mp3` (satu take; minta izin dulu, berbayar).
4. **Potong per giliran di hening antar-kata** (bukan di batas segmen ElevenLabs, yang meleset sampai 1 dtk):
   `ELEVENLABS_API_KEY=… python3 alat/potong-dialog.py --take suara/take.mp3 --naskah suara/dialog.json --keluar suara/ \
     --tokoh <voice_id_A>=NADIA --tokoh <voice_id_B>=RAKA --jeda awal=9 --jeda 2=3 --jeda 4=3 --jeda akhir=7 --gain-db 9`
   `--jeda N=d` = hening sesudah giliran ke-N untuk aksi tanpa dialog (drone, motor datang, duduk, hujan turun).
   Alat ini menyelaraskan kata Scribe ke naskah, memotong di hening (diukur), membiarkan tawa/helaan napas ikut giliran
   sesudahnya, lalu memeriksa ulang tiap trek tokoh. **GAGAL = jangan dipakai**; perbaiki take-nya.
   Hasil: `suara/dialog-<tokoh>.wav`, `suara/jam-induk.json` (**jam tiap kata — semua jam di prompt diambil dari sini**).
5. Minta pemilik **mendengar** take-nya. Yang menilai rasa suara pemilik.

## 5. Fase 3 — Efek suara dan audio episode

1. Daftar bunyi per beat: suasana terus-menerus (kota, hujan), mesin, kejadian (langkah, standar motor, bangku, helm).
2. Isi `templat/efek.json` → `suara/efek.json` (jam dari `jam-induk.json` + rencana aksi).
   **Hujan sudah hilang sebelum kalimat "udah reda".** Lapisan "hujan mulai" ditaruh di shot hujan tiba-tiba.
3. `python3 alat/efek.py buat suara/efek.json` (satu panggilan per lapisan, berbayar) →
   `python3 alat/efek.py rakit suara/efek.json suara/dialog-nadia.wav suara/dialog-raka.wav`
   Hasil: `kunci-<tokoh>.wav` (dialog tokoh itu + efek: dipakai shot tunggal tokoh itu), `kunci-efek.wav` (shot tanpa
   dialog), `kunci-penuh.wav` (multishot dua penutur), `audio-episode.wav`.

## 6. Fase 4 — Tokoh, plat, dan STILL PATOKAN

1. **Tokoh**: `templat/gambar-tokoh.txt` per tokoh (satu sesi gambar per tokoh): wajah dekat, tiga perempat, badan, lembar.
   Tulis "Indonesian … Southeast Asian face … sawo matang skin" — tanpa itu model memberi wajah Eropa/India.
2. **Plat tempat** kosong dari beberapa sudut (satu sesi gambar supaya tempatnya sama): benda dan letaknya disebut satu per
   satu dan dipakai sama persis di semua prompt. Catat **apa di belakang tiap tokoh** (contoh: papan kuning hanya di
   belakang Nadia; di belakang Raka jaring + tiang). Close-up yang tidak menyebut latarnya mengarang latar sendiri.
3. **Still patokan per POSISI** (inti resep ini): satu foto dua tokoh di posisi yang dipakai lama (duduk bersebelahan
   "dekat tapi tidak nempel", berdiri berhadapan). Opsional tapi paling rapi: denah Blender dulu untuk jarak pasti
   `blender -b -P alat/denah.py -- acuan/tata-duduk.png duduk 0.78` (berdiri: `berdiri 0.9 30`), lalu Codex/Nano Banana
   mengubahnya jadi foto memakai `templat/gambar-still.txt` (acuan: tata + plat + tokoh). Tunjukkan ke pemilik dulu.
   **Blender opsional:** tanpa Blender alurnya tetap jalan — tulis posisi dan jarak dengan kata ("duduk bersebelahan, celah sejengkal,
   Nadia di kiri layar") dan buat satu still patokan langsung dari plat + foto tokoh. Blender gratis (GPL-3.0), unduh dari blender.org.
4. **Keyframe shot lain** (motor datang, drone, insert tangan) dibuat dengan cara yang sama bila perlu frame pertama yang
   pasti. **Periksa cuaca di keyframe** (model gambar suka menambah hujan walau ditulis sudah reda).
5. **Properti penting (motor, mobil, payung) dikunci lewat keyframe/plat itu sendiri.** Jangan menambah foto acuan properti yang
   diambil dari frame klip lain: foto yang memuat tokoh dan suasana lengkap bisa dipakai model sebagai frame pertama, mengalahkan
   Picture 1. Tulis jenis propertinya dengan jelas ("underbone motorbike with a step-through frame, no fuel tank") di semua prompt.
   (Terbukti: motor bebek berubah jadi motor sport di shot berikutnya karena hanya disebut "motorbike".)
6. **Tokoh di keyframe berdiri di sisi yang menuju tujuannya.** Kalau ia akan lari ke halte, ia berdiri di antara motor dan halte;
   kalau di sisi jauh, badannya menembus jok motor saat bergerak.

## 7. Fase 5 — Sewa dan pasang pod GPU

1. **Minta izin** (biaya per jam). vast.ai: RTX 5090, disk ≥150 GB, RAM ≥40 GB, template **ComfyUI resmi vast.ai**.
2. Tambahkan pod ke `~/.ssh/config` pemilik dengan nama `pod`. Jangan tulis IP/port ke berkas proyek.
3. Uji pod: `ssh pod 'nvidia-smi --query-gpu=name,memory.total --format=csv; free -g; df -h /workspace'`.
4. `scp alat/pasang-pod.sh pod:/root/ && ssh pod 'setsid nohup bash /root/pasang-pod.sh > /root/pasang.log 2>&1 < /dev/null &'`
   → tunggu `PASANG-SELESAI` (`ssh pod 'tail -n 20 /root/pasang.log'`). DLSS opsional: `DLSS=1`.
   Pemasang ini juga memasang **FaceRefine** dan detektor wajah `face_yolov8m.pt`.
5. Terowongan: `ssh -N -L 8188:localhost:18188 pod`.

## 8. Fase 6 — Prompt dan render (MULTISHOT)

**Resep render** (di `kirim.py`, terbukti): PRISM + realism 0,5 **tanpa MysticXXX**, beta 8 langkah, SigmaShift 12/3,
audio dikunci (T8 lock). **Shot berdialog `--mp 0.6` (576×1024)**: di 1,5 MP bibir hampir diam (terukur). Shot lebar/drone
tanpa dialog boleh `--mp 1.5`.

**Bangku/dialog panjang = satu render multishot ±13–14 dtk** (maks 345 frame = 14,4 dtk; lebih panjang dibagi dua klip
yang sambungannya di hening):
- Picture 1 = still patokan, Picture 2 = foto wajah tokoh A, Picture 3 = foto wajah tokoh B, `<Audio 1>` = `kunci-penuh`
  dipotong untuk klip itu: `python3 alat/potong-kunci.py suara/kunci-penuh.wav <mulai> <frame> suara/kunci-b1.wav`.
- Isi `templat/prompt-multishot.txt` per klip, **ditulis tangan** kalimat demi kalimat. Tiap shot:
  `[Shot N] At 00:0X.XXX the shot cuts to a medium close-up of …`, satu penutur, jam kata dari `jam-induk.json`
  dikurangi jam mulai klip, dan "her lips and jaw moving on every syllable". Baris pembuka "Lip-sync: every word …".
  Potongan jatuh ±0,1–0,3 dtk dari rencana.
- Nol kata negatif, nol kata lampu, baris pertama `r34l1sm`, latar di belakang tiap tokoh disebut.

**Shot tanpa dialog** (drone, motor datang, hujan turun, insert): `templat/prompt-shot-jauh.txt`, Picture 1 = keyframe,
`kunci-efek` dipotong untuk klip itu.

```
python3 alat/kirim.py --prompt prompt/b1.txt --kunci suara/kunci-b1.wav \
  --ref acuan/still-duduk.png --ref tokoh/nadia-wajah.png --ref tokoh/raka-wajah.png --mp 0.6 --keluar mentah/b1.mp4
```
Hasil: `mentah/b1.mp4` + `mentah/b1.json`. Jalankan di latar dan tunggu `JADI`/`GAGAL`; satu klip dulu, cek (§9), baru lanjut.

## 9. Fase 7 — Cek hasil (UKUR, jangan menebak)

1. **Potongan:** `ffmpeg -i mentah/b1.mp4 -vf "select='gt(scene,0.2)',showinfo" -an -f null - 2>&1 | grep -o 'pts_time:[0-9.]*'`
   — cocokkan dengan jam `[Shot N]`.
2. **Bibir:** `~/.local/share/lipsync/bin/python alat/cek-bibir.py mentah/c06.mp4 suara/dialog-nadia.wav <mulai_klip>`
   (untuk shot tunggal satu tokoh). Patokan: korelasi ≥0,4 dan bukaan saat hening jauh lebih kecil dari saat bicara.
   Grafiknya memperlihatkan bagian kalimat yang bibirnya diam.
3. **Frame:** lembar 2 fps, cek wajah sama dengan acuan, baju, latar per tokoh, tidak menatap kamera, cuaca, basah/kering.
4. Kalau agenmu punya akses model yang bisa **mendengar video** (mis. Gemini), minta ia menilai lip-sync per kalimat,
   gerak, dan keanehan gambar dengan jam. Tetap pemilik yang menonton terakhir.
5. Gagal → ganti **satu** hal (seed ATAU satu kalimat prompt), render ulang klip itu saja, simpan dengan nama baru.

## 10. Fase 8 — FaceRefine (WAJIB untuk tiap shot jauh)

Shot yang wajahnya kecil (motor datang, lari, berdiri dari jauh) pecah karena wajah cuma 2–3 titik laten. FaceRefine melacak
wajah, merender ulang dalam ukuran besar, lalu menempel balik:
```
python3 alat/kirim-fr.py mentah/c02.json tokoh/raka-wajah.png prompt/fr-raka.txt --unduh mentah/c02-fr.mp4
```
(prompt dari `templat/fr-wajah.txt`). Dua tokoh = dua jalan berantai: jalan kedua `mentah/c10-fr.json` dengan wajah tokoh B.
**Denoise 0,40.** 0,55 terbukti membuat wajah pindah-pindah. Wajah ±100 px hanya dirapikan sedikit; yang paling tertolong
wajah ±40 px.

## 11. Fase 9 — Pasca (60 fps, lalu 2x)

`python3 alat/pasca.py mentah/b1.json pasca/b1.mp4` (FaceRefine: pakai `mentah/c02-fr.json`). RIFE 60 dulu di resolusi asli,
baru DLSS 2x, dipotong per 50+1 / 100 frame, dibaca langsung di pod. Kalau nanti ada shot yang diganti, **pasca ulang klip
itu saja**, lalu sisipkan.

## 12. Fase 10 — Rakit

Isi `templat/edl.json` → `rakit/edl.json`: `[mulai, selesai, klip, detik_sumber]` dengan jam **trek audio episode**.
Batas potongan di hening antar-kalimat (`jam-induk.json`); detik sumber = jam episode − jam mulai klip itu.
`python3 alat/rakit-episode.py rakit/edl.json suara/audio-episode-musik.wav rakit/episode.mp4`

## 13. Fase 11 — Musik

- Instrumental di bawah dialog (±15–18 dB di bawah suara orang), vokal lagu (kalau ada) **baru masuk sesudah kalimat
  terakhir**, puncak lagu jatuh di shot penutup, fade 1,4 dtk di akhir.
- Kalau pakai versi instrumental + versi vokal dari lagu yang sama, pastikan satu master (selubung keras berkorelasi tinggi)
  dan geser waktunya sama persis sebelum crossfade — perpindahannya jadi mulus.
- Campur: `ffmpeg -i suara/audio-episode.wav -i musik.wav -filter_complex "[0][1]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95" suara/audio-episode-musik.wav`
  (atur volume musik per bagian dengan `volume='...':eval=frame`).

## 14. Fase 12 — Finishing dan subtitle

1. `python3 alat/finishing.py rakit/episode.mp4 final/episode-fin.mp4 --babak 15.2,52.6 --judul 0.7,4.2 --teks "Judul Ceritamu"`
   Grade per babak (hangat → dingin pucat → hangat lembut), halation, kartu judul ala FTV (`judul-ftv.py`), vignette, grain.
   Batas babak = potongan, jadi pergantian warnanya tidak terlihat. Cek frame tiap babak (warna harus wajar, bukan ungu).
2. `python3 alat/buat-subtitle.py suara/jam-induk.json 1152 2048 final/sub.ass` → rapikan tanda baca dari naskah →
   `ffmpeg -i final/episode-fin.mp4 -vf "subtitles=final/sub.ass" -c:a copy final/episode.mp4`.
   Posisi subtitle di area dada (78% tinggi) — cek snapshot tiap baris supaya tidak menutup wajah.
3. Tonton bersama pemilik. Posting: **label konten AI**, caption menyebut AI dan "MiniMax H3".
4. Hancurkan pod sesudah semua hasil ditarik ke laptop.

## 15. Kalau gagal (semuanya pernah terjadi di produksi)

| gejala | sebab terukur | yang dilakukan |
|---|---|---|
| bibir diam di separuh dialog | MysticXXX, atau aksi badan di tengah kalimat | resep tanpa MysticXXX (bawaan), aksi di jeda, "lips and jaw moving on every syllable" |
| bibir diam di semua shot dekat | 1,5 MP | `--mp 0.6` untuk shot berdialog |
| ujung kata terpotong / kata pindah ke tokoh lain | dipotong di batas segmen ElevenLabs | `potong-dialog.py` (potong di hening antar-kata) |
| tawa/helaan napas terbelah | celah antar giliran diisi bunyi non-kata | sudah ditangani `potong-dialog.py` |
| tokoh pindah tempat / badan lawan menghadap kamera | shot balik-bahu untuk dua orang duduk bersebelahan | still patokan + shot tunggal dari depan |
| tokoh menatap kamera | prompt "menghadap hujan/jalan" padahal itu arah kamera | tulis arah ke lawan bicara: "head turned toward the right side of the frame" |
| latar close-up beda-beda | latar tidak disebut / model mengarang | sebut benda di belakang tiap tokoh; Picture 1 = still patokan |
| wajah pecah di shot lebar | wajah 2–3 titik laten | jangan bicara di shot lebar; FaceRefine 0,40 |
| FaceRefine: wajah pindah-pindah | denoise 0,55 | 0,40 |
| masih hujan sesudah "udah reda" | lapisan gerimis masih jalan / keyframe berhujan | hujan 0 sebelum kalimat itu; buat ulang keyframe tanpa hujan |
| datang saat hujan tapi kering | logika fisik tidak ditulis | §3: cuaca bagian dari cerita |
| motor/properti berubah jenis antar shot | jenisnya tidak disebut, keyframe tiap shot dibuat terpisah | §6.5: sebut jenisnya persis, keyframe dari foto shot sebelumnya |
| tokoh menembus benda saat berjalan | di keyframe ia berdiri di balik benda itu | §6.6: letakkan di sisi yang menuju tujuannya |
| frame pertama bukan keyframe-mu | foto acuan lain (properti/tokoh lengkap) mengalahkan Picture 1 | buang acuan itu; properti cukup ada di keyframe |
| hujan tiba-tiba + lari terasa patah | dipecah jadi dua shot pendek | satu shot panjang 6–7 dtk: kering → hujan → lari → bicara |
| bunyi langkah jatuh sebelum aksinya | shot disisipkan, lapisan efek tidak ikut digeser | geser SEMUA lapisan efek sesudah titik sisip, lalu `efek.py rakit` ulang |
| warna jadi ungu/magenta di finishing | blend di ruang YUV | `finishing.py` sudah memaksa RGB; kalau mengubah filter, `format=gbrp` sebelum blend |
| `DITOLAK ComfyUI (400)` | node/model belum terbaca | `PASANG-SELESAI`? restart ComfyUI sesudah memasang node |
| ComfyUI mati saat pasca | RAM pod habis | jangan perbesar potongan pasca |

## 16. Simpan resep yang berhasil

Begitu episode jadi: tulis `RESEP.md` (suara & voice_id, still patokan, seed, jam potong, prompt tiap klip, catatan gagal).
Episode berikutnya tinggal: cerita → suara → efek → still → render → cek → FaceRefine → pasca → rakit → musik → finishing.

## 17. Pembongkar lampiran

Dari folder proyek (berkas ini disalin ke folder yang sama dengan nama `DRAMA-AI.md`):
```
python3 - <<'PY'
import pathlib, re
t = pathlib.Path("DRAMA-AI.md").read_text(encoding="utf-8")
for jalur, isi in re.findall(r"^<<<BERKAS (\S+)>>>\n(.*?)^<<<AKHIR>>>$", t, flags=re.S | re.M):
    p = pathlib.Path(jalur); p.parent.mkdir(parents=True, exist_ok=True); p.write_text(isi, encoding="utf-8")
    print("tulis", p)
for d in ("tokoh", "acuan", "suara", "prompt", "mentah", "pasca", "rakit", "final", "cek"):
    pathlib.Path(d).mkdir(exist_ok=True)
PY
chmod +x alat/*.sh alat/*.py
```

---

## LAMPIRAN — semua skrip dan templat

<<<BERKAS alat/pasang-pod.sh>>>
#!/bin/bash
# pasang-pod.sh — pasang semua yang dibutuhkan resep Drama AI di pod GPU baru. Jalankan DI POD sebagai root:
#   scp alat/pasang-pod.sh pod:/root/ && ssh pod 'setsid nohup bash /root/pasang-pod.sh > /root/pasang.log 2>&1 < /dev/null &'
#   ssh pod 'tail -f /root/pasang.log'        # tunggu baris PASANG-SELESAI
# Dibuat untuk template ComfyUI resmi vast.ai (ComfyUI di /workspace/ComfyUI, python di /venv/main).
# Pod lain: COMFY=/jalur/ComfyUI PY=/jalur/python bash pasang-pod.sh
# DLSS (opsional, butuh Wine): DLSS=1 bash pasang-pod.sh   — lihat bab lisensi dan NOTICE.txt
# Yang diunduh ±55 GB. Disk minimal 120 GB.
set -u
C=${COMFY:-/workspace/ComfyUI}; PY=${PY:-/venv/main/bin/python}; M=$C/models
H=https://huggingface.co
lap() { echo "[$(date +%T)] $*"; }
GAGAL=0; gagal() { echo "GAGAL: $*"; GAGAL=1; }

# 0. matikan provisioner template vast (mengunduh model SD yang tidak dipakai dan memperlambat unduhan kita)
for p in $(ps -eo pid,args | grep "[/]provisioning.sh" | awk '{print $1}'); do kill -9 "$p"; done; rm -f /.provisioning
command -v aria2c >/dev/null || { apt-get -qq update && apt-get -qq install -y aria2 >/dev/null; }
A="aria2c -x16 -s16 -k 16M --file-allocation=none --console-log-level=warn --summary-interval=0 -c"
lap "GPU: $(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader)  disk: $(df -h $C | tail -1 | awk '{print $4}') bebas"

# 1. model (jalan di latar, bersamaan dengan node)
mkdir -p $M/ultralytics/bbox $M/diffusion_models $M/loras $M/vae $M/text_encoders/Molmo2-8B-Minimax-H3/projections $M/text_encoders/Molmo2-8B-Minimax-H3/quantization
(
$A -d $M/diffusion_models -o PRISM_DMAD_PDMD_int8.safetensors \
   $H/OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM/resolve/main/PRISM_DMAD_PDMD_int8.safetensors &
$A -d $M/loras -o h3-realism-people-t2v-i2v-r2v.safetensors \
   $H/fal/MiniMax-H3-Realism-People-LoRA/resolve/main/h3-realism-people-t2v-i2v-r2v.safetensors &
$A -d $M/vae -o minimax_h3_video_vae_int8_convrot.safetensors \
   $H/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_video_vae_int8_convrot.safetensors &
$A -d $M/ultralytics/bbox -o face_yolov8m.pt $H/Bingsu/adetailer/resolve/main/face_yolov8m.pt &
$A -d $M/vae -o minimax_h3_audio_vae_fp32.safetensors \
   $H/Comfy-Org/MiniMax-H3/resolve/main/vae/minimax_h3_audio_vae_fp32.safetensors &
MO=$M/text_encoders/Molmo2-8B-Minimax-H3
for f in molmo2_8b_int8_convrot.safetensors projections/molmo2-8b-h3-tap24-phaseb-pilot.safetensors \
         config.json configuration_molmo2.py convrot_config.json convrot_runtime.py generation_config.json \
         image_processing_molmo2.py merges.txt modeling_molmo2.py preprocessor_config.json processing_molmo2.py \
         processor_config.json special_tokens_map.json tokenizer.json tokenizer_config.json vocab.json \
         added_tokens.json chat_template.jinja video_preprocessor_config.json video_processing_molmo2.py \
         quantization/convrot_runtime.py; do
  $A -d "$MO/$(dirname $f)" -o "$(basename $f)" "$H/Alissonerdx/Molmo2-8B-Minimax-H3/resolve/main/$f" &
done
wait
) > /root/unduh-model.log 2>&1 &
PID_MODEL=$!
lap "unduhan model jalan di latar (log /root/unduh-model.log)"

# 2. custom node
cd $C/custom_nodes
for r in kijai/ComfyUI-KJNodes Kosinkadink/ComfyUI-VideoHelperSuite T8mars/comfyui-minimax-h3-audio-T8 \
         alisson-anjos/ComfyUI-Molmo2-H3; do
  d=$(basename $r); [ -d "$d" ] || git clone -q --depth 1 https://github.com/$r || gagal "clone $r"
done
for d in ComfyUI-KJNodes ComfyUI-VideoHelperSuite comfyui-minimax-h3-audio-T8; do
  [ -f "$d/requirements.txt" ] && $PY -m pip install -q --root-user-action=ignore -r "$d/requirements.txt"
done
# FaceRefine (shot jauh, wajah kecil): Carasibana + Impact Pack + NativeAudioLock. pip dikunci supaya torch/numpy tidak bergeser
$PY -m pip freeze | grep -iE "^(torch|torchvision|torchaudio|numpy|opencv-python|opencv-python-headless|pillow|scipy|onnxruntime)==" > /tmp/kunci.txt
for r in Carasibana/ComfyUI-H3-FaceRefine ltdrdata/ComfyUI-Impact-Pack ltdrdata/ComfyUI-Impact-Subpack; do
  d=$(basename $r); [ -d "$d" ] || git clone -q --depth 1 https://github.com/$r || gagal "clone $r"
done
[ -d ComfyUI-H3-NativeAudioLock ] || { git clone -q --depth 1 https://github.com/Shrek3OnVH5/MiniMax-H3-NativeAudio-MusicVideo-Workflow /tmp/nal \
  && cp -r /tmp/nal/custom_nodes/ComfyUI-H3-NativeAudioLock . || gagal "NativeAudioLock"; }
$PY -m pip install -q --root-user-action=ignore -c /tmp/kunci.txt ultralytics insightface "scenedetect>=0.7" piexif dill || gagal "pip FaceRefine"
# Molmo2: requirements aslinya mengunci transformers lama yang bentrok dengan node lain; cukup molmo_utils
$PY -m pip install -q --root-user-action=ignore --no-deps molmo_utils || gagal "molmo_utils"

# RIFE (commit yang sudah terbukti) + bobot rife47 ber-SHA
VFI=ComfyUI-Frame-Interpolation; VFI_COMMIT=26545cc2dd95bc3d27f056016300673bdeee78f5
RIFE_SHA=6a8a825ab2750558bdd20dcced386fd82b7222c7ba58c11d3b611d9c44f1be63
if [ "$(git -C $VFI rev-parse HEAD 2>/dev/null)" != "$VFI_COMMIT" ]; then
  rm -rf $VFI && git init -q $VFI && git -C $VFI fetch -q --depth 1 https://github.com/Fannovel16/ComfyUI-Frame-Interpolation $VFI_COMMIT \
    && git -C $VFI checkout -q FETCH_HEAD || gagal "node RIFE"
fi
[ -f $VFI/requirements-no-cupy.txt ] && $PY -m pip install -q --root-user-action=ignore -r $VFI/requirements-no-cupy.txt
mkdir -p $VFI/ckpts/rife
echo "$RIFE_SHA  $VFI/ckpts/rife/rife47.pth" | sha256sum -c --status 2>/dev/null || \
  curl -sfL -o $VFI/ckpts/rife/rife47.pth https://github.com/styler00dollar/VSGAN-tensorrt-docker/releases/download/models/rife47.pth || \
  curl -sfL -o $VFI/ckpts/rife/rife47.pth https://github.com/Fannovel16/ComfyUI-Frame-Interpolation/releases/download/models/rife47.pth
echo "$RIFE_SHA  $VFI/ckpts/rife/rife47.pth" | sha256sum -c --status 2>/dev/null || gagal "bobot rife47 tidak cocok SHA"

# 3. DLSS5 (opsional)
if [ "${DLSS:-0}" = "1" ]; then
  lap "pasang DLSS5 (Wine + GE-Proton) ..."
  DRV=$(nvidia-smi --query-gpu=driver_version --format=csv,noheader | head -1); W=/workspace/dlss5; mkdir -p $W && cd $W
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq xvfb cabextract winetricks unzip git-lfs >/dev/null
  [ -d fi ] || git clone -q --depth 1 https://github.com/Konohamaru04/ComfyUI-NVIDIA-DLSS-Frame-Interpolation fi
  (cd fi && git lfs pull)
  [ -d GE-Proton11-6 ] || { curl -fsSL -o ge.tar.gz https://github.com/GloriousEggroll/proton-ge-custom/releases/download/GE-Proton11-6/GE-Proton11-6-x86_64.tar.gz
    tar xzf ge.tar.gz && rm ge.tar.gz; [ -d GE-Proton11-6 ] || mv GE-Proton11-6-x86_64 GE-Proton11-6; }
  [ -d drv ] || { curl -fsSL -o drv.run https://download.nvidia.com/XFree86/Linux-x86_64/$DRV/NVIDIA-Linux-x86_64-$DRV.run
    sh drv.run --extract-only --target drv >/dev/null && rm drv.run; }
  [ -f ~/.cache/winetricks/d3dcompiler_47/d3dcompiler_47.dll ] || \
    WINEPREFIX=$W/wt-prefix WINE=$W/GE-Proton11-6/files/bin/wine xvfb-run -a winetricks -q d3dcompiler_47 >/dev/null 2>&1 || true
  (cd fi && xvfb-run -a $PY scripts/setup_linux.py --proton $W/GE-Proton11-6 --comfyui $C --python $PY --prefix $W/prefix \
    --driver-dir $W/drv --gpu "$(nvidia-smi --query-gpu=name --format=csv,noheader | head -1)" --verify) || gagal "DLSS setup_linux"
  ln -sfn $W/fi $C/custom_nodes/ComfyUI-NVIDIA-DLSS-Frame-Interpolation
  cd $C/custom_nodes && { [ -d ComfyUI-RH-DLSS5 ] || git clone -q --depth 1 https://github.com/RH-RunningHub/ComfyUI-RH-DLSS5; }
  mkdir -p $M/dlss5
  cp --update=none $W/fi/bin/runtime/host/nvngx_dlssnr.dll $W/fi/bin/runtime/dlss/nvngx_dlss.dll $W/drv/_nvngx.dll $M/dlss5/
  printf '[program:xvfb]\ncommand=/usr/bin/Xvfb :99 -screen 0 1920x1080x24 -nolisten tcp\nautostart=true\nautorestart=true\npriority=10\n' \
    > /etc/supervisor/conf.d/xvfb.conf
  CF=/etc/supervisor/conf.d/comfyui.conf
  grep -q DLSS5_WINE $CF || sed -i "s#^environment=\(.*\)#environment=\1,DISPLAY=\":99\",DLSS5_WINE=\"$W/GE-Proton11-6/files/bin/wine\",DLSS5_WINEPREFIX=\"$W/prefix\"#" $CF
  supervisorctl reread >/dev/null && supervisorctl update >/dev/null
fi

# 4. tunggu unduhan, periksa tiap .safetensors bukan halaman error HTML
lap "menunggu unduhan model ..."
wait $PID_MODEL
for f in diffusion_models/PRISM_DMAD_PDMD_int8.safetensors loras/h3-realism-people-t2v-i2v-r2v.safetensors \
         ultralytics/bbox/face_yolov8m.pt vae/minimax_h3_video_vae_int8_convrot.safetensors \
         vae/minimax_h3_audio_vae_fp32.safetensors text_encoders/Molmo2-8B-Minimax-H3/molmo2_8b_int8_convrot.safetensors \
         text_encoders/Molmo2-8B-Minimax-H3/projections/molmo2-8b-h3-tap24-phaseb-pilot.safetensors; do
  if [ ! -s "$M/$f" ]; then gagal "tidak ada: $f"
  elif [ "${f##*.}" = "safetensors" ] && [ "$(head -c 9 "$M/$f" | tail -c 1)" != "{" ]; then gagal "rusak (halaman error, bukan safetensors): $f"
  else lap "ada  $(du -h "$M/$f" | cut -f1)  $f"; fi
done

# 5. muat ulang ComfyUI supaya node baru terbaca (aman: pod ini milikmu sendiri, antrean masih kosong)
supervisorctl restart comfyui >/dev/null 2>&1 || lap "restart ComfyUI manual (bukan template vast?)"
sleep 40
N=$(curl -s localhost:18188/object_info 2>/dev/null | $PY -c "import json,sys; d=json.load(sys.stdin); \
  print(sum(k in d for k in ['MolmoH3EncoderLoader','MolmoH3ReferenceToVideo','MiniMaxH3AudioLatentControlT8','MiniMaxH3SigmaShift','ResolutionSelector','ModelAttentionBackend','VHS_VideoCombine','RIFE VFI','H3FaceTrackCrop','MiniMaxH3NativeAudioLock']))" 2>/dev/null)
lap "node resep yang terbaca: ${N:-?} dari 10 (port internal 18188; kalau '?', cek dari laptop lewat terowongan)"
[ "$GAGAL" = 0 ] && echo PASANG-SELESAI || echo "PASANG-SELESAI-DENGAN-GAGAL (baca baris GAGAL di atas)"
<<<AKHIR>>>

<<<BERKAS alat/kirim.py>>>
#!/usr/bin/env python3
"""kirim.py — render SATU klip MiniMax H3 (reference-to-video, suara dikunci) ke ComfyUI di pod GPU.

Resep Drama AI (OpikPun AI, drama "Orderan Terakhir", Nov 2026):
  UNET PRISM_DMAD_PDMD_int8 (tanpa LoRA turbo) + realism 0,5 (TANPA MysticXXX: dengan MysticXXX bibir diam di
  separuh dialog, terukur), encoder Molmo2, SigmaShift 12/3, beta 8 langkah, euler, 9:16, audio dikunci (T8 lock).
  Ukuran: --mp 0.6 (576x1024) untuk shot berdialog (bibir bergerak), --mp 1.5 untuk shot lebar/drone tanpa dialog.

Pakai:
  python3 kirim.py --prompt prompt/b1.txt --kunci suara/kunci-b1.wav \
      --ref acuan/still-duduk.png --ref tokoh/nadia-wajah.png --ref tokoh/raka-wajah.png \
      --keluar mentah/b1.mp4 [--mp 0.6] [--seed 7841] [--url http://127.0.0.1:8188]

Urutan --ref = <Picture 1..N> di prompt (1-9 gambar): Picture 1 = still patokan posisi (atau keyframe), sisanya foto tokoh.
Panjang klip diambil dari trek --kunci (harus tepat N/24 detik dengan N = 17k+5; potong-dialog/potong-kunci yang membuatnya).
Hasil: <keluar>.mp4 (24 fps mentah) + <keluar>.json (prompt_id, letak berkas di pod untuk pasca.py).
"""
import argparse, json, pathlib, subprocess, sys, time, urllib.error, urllib.request, uuid

GRAF = pathlib.Path(__file__).with_name("graf-render.json")
WAJIB_MODEL = {
    "UNETLoader": ("unet_name", ["PRISM_DMAD_PDMD_int8.safetensors"]),
    "LoraLoaderModelOnly": ("lora_name", ["h3-realism-people-t2v-i2v-r2v.safetensors"]),
    "VAELoader": ("vae_name", ["minimax_h3_video_vae_int8_convrot.safetensors", "minimax_h3_audio_vae_fp32.safetensors"]),
}
BAGIAN = ("subject_definitions:", "summary:", "retention_analysis:", "detailed_description:",
          "overall_soundscape:", "non_diegetic_music:")


def api(url, jalur, data=None, timeout=60, mentah=False):
    for coba in range(6):
        try:
            req = urllib.request.Request(url + jalur, data=None if data is None else json.dumps(data).encode(),
                                         headers={} if data is None else {"Content-Type": "application/json"})
            r = urllib.request.urlopen(req, timeout=timeout).read()
            return r if mentah else json.loads(r)
        except urllib.error.HTTPError as e:
            if e.code == 400:
                sys.exit("DITOLAK ComfyUI (400): " + e.read().decode()[:3000])
            err = e
        except Exception as e:  # terowongan putus sebentar
            err = e
        time.sleep(5 * (coba + 1))
    sys.exit(f"GAGAL menghubungi {url}{jalur}: {err}  (cek terowongan SSH ke pod)")


def unggah(url, p):
    nama = f"{uuid.uuid4().hex[:8]}-{p.name}"  # nama unik: berkas bernama sama saling menimpa di pod
    b = uuid.uuid4().hex
    badan = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{nama}\"\r\n"
             f"Content-Type: application/octet-stream\r\n\r\n").encode() + p.read_bytes() + \
            f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    r = urllib.request.urlopen(urllib.request.Request(url + "/upload/image", data=badan,
                               headers={"Content-Type": f"multipart/form-data; boundary={b}"}), timeout=600)
    return json.loads(r.read())["name"]


def durasi(p):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                                capture_output=True, text=True, check=True).stdout)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--prompt", required=True)
    a.add_argument("--ref", action="append", required=True)
    a.add_argument("--kunci", required=True, help="trek suara shot ini (wav dari potong.py)")
    a.add_argument("--keluar", required=True)
    a.add_argument("--seed", type=int, default=7841)
    a.add_argument("--mp", type=float, default=0.6, help="megapiksel 9:16: 0.6 = 576x1024 (dialog), 1.5 = shot lebar/drone")
    a.add_argument("--url", default="http://127.0.0.1:8188")
    a.add_argument("--prefix", default="")
    a.add_argument("--kering", default="", help="tulis graf ke berkas ini tanpa mengirim (untuk memeriksa)")
    o = a.parse_args()
    url = o.url.rstrip("/")

    # --- gerbang: semua dicek SEBELUM GPU dipakai ---
    teks = pathlib.Path(o.prompt).read_text().strip()
    if not teks.startswith("r34l1sm"):
        sys.exit("DITOLAK: baris pertama prompt harus 'r34l1sm' (pemicu LoRA realism; tanpa itu kulit jadi plastik)")
    for s in BAGIAN:
        if s not in teks:
            sys.exit(f"DITOLAK: prompt wajib punya bagian {s}")
    if not 1 <= len(o.ref) <= 9:
        sys.exit("DITOLAK: --ref 1 sampai 9 gambar, urut sesuai <Picture 1..N> (Picture 1 = still patokan)")
    for i in range(1, len(o.ref) + 1):
        if f"<Picture {i}>" not in teks:
            print(f"PERINGATAN: prompt tidak menyebut <Picture {i}> ({o.ref[i-1]})", flush=True)
    for p in o.ref + [o.kunci]:
        if not pathlib.Path(p).is_file():
            sys.exit(f"DITOLAK: berkas tidak ada: {p}")
    n = round(durasi(o.kunci) * 24)
    if (n - 5) % 17:
        sys.exit(f"DITOLAK: trek {o.kunci} = {n} frame; harus 17k+5 (mis. 243, 311, 362, 396). Buat ulang dengan potong.py")

    info = api(url, "/object_info")
    for node, (kolom, berkas) in WAJIB_MODEL.items():
        ada = info.get(node, {}).get("input", {}).get("required", {}).get(kolom, [[]])[0]
        for b in berkas:
            if b not in ada:
                sys.exit(f"DITOLAK: pod belum punya {b} ({node}). Jalankan pasang-pod.sh dulu")
    for node in ("MolmoH3EncoderLoader", "MolmoH3ReferenceToVideo", "MiniMaxH3AudioLatentControlT8",
                 "MiniMaxH3SigmaShift", "ResolutionSelector", "ModelAttentionBackend", "VHS_VideoCombine"):
        if node not in info:
            sys.exit(f"DITOLAK: node {node} belum terpasang di pod (lihat pasang-pod.sh; restart ComfyUI sesudah pasang)")

    # --- isi graf ---
    g = json.loads(GRAF.read_text())
    prefix = o.prefix or f"drama/{pathlib.Path(o.keluar).stem}-{uuid.uuid4().hex[:4]}"
    g["16"]["inputs"].update(prompt=teks, length=n)
    g["22"]["inputs"]["megapixels"] = o.mp
    for i in range(4):
        g.pop(str(300 + i), None); g["16"]["inputs"].pop(f"ref_images.ref_image_{i}", None)
    for i, r in enumerate(o.ref):
        g[str(300 + i)] = {"class_type": "LoadImage", "inputs": {"image": unggah(url, pathlib.Path(r))}}
        g["16"]["inputs"][f"ref_images.ref_image_{i}"] = [str(300 + i), 0]
    g["711"]["inputs"]["audio"] = unggah(url, pathlib.Path(o.kunci))
    g["37"]["inputs"]["noise_seed"] = o.seed
    g["46"]["inputs"]["filename_prefix"] = prefix
    if o.kering:
        pathlib.Path(o.kering).write_text(json.dumps(g, indent=1))
        sys.exit(f"KERING: graf ditulis ke {o.kering}, tidak dikirim")

    pid = api(url, "/prompt", {"prompt": g, "client_id": "drama-" + uuid.uuid4().hex[:8]}).get("prompt_id")
    if not pid:
        sys.exit("DITOLAK: ComfyUI tidak memberi prompt_id")
    print(f"kirim {pid}  {n} frame ({n/24:.2f} dtk)  seed {o.seed}", flush=True)

    t0 = time.time()
    while True:
        time.sleep(10)
        if time.time() - t0 > 3600:
            sys.exit(f"GAGAL: job {pid} belum selesai dalam 1 jam (ComfyUI mati? cek log pod)")
        try:
            h = api(url, f"/history/{pid}", timeout=30).get(pid)
        except SystemExit:
            continue
        if not h:
            continue
        st = h.get("status", {})
        if st.get("status_str") == "error":
            sys.exit("GAGAL render: " + json.dumps(st.get("messages", []))[-1500:])
        if not st.get("completed"):
            continue
        hasil = h.get("outputs", {}).get("46", {}).get("gifs", [])
        if not hasil:
            sys.exit("GAGAL: job selesai tanpa berkas video (cek log pod)")
        f = hasil[0]
        data = api(url, f"/view?filename={f['filename']}&subfolder={f['subfolder']}&type=output", timeout=900, mentah=True)
        k = pathlib.Path(o.keluar); k.parent.mkdir(parents=True, exist_ok=True); k.write_bytes(data)
        paket = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries",
                                "stream=nb_read_packets", "-of", "csv=p=0", str(k)], capture_output=True, text=True).stdout.strip()
        if paket != str(n):
            sys.exit(f"GAGAL: unduhan terpotong ({paket} dari {n} frame). Jalankan ulang perintah yang sama dengan --seed sama")
        ms = {m[0]: m[1].get("timestamp", 0) for m in st.get("messages", [])}
        dtk = (ms.get("execution_success", 0) - ms.get("execution_start", 0)) / 1000
        k.with_suffix(".json").write_text(json.dumps({
            "prompt_id": pid, "seed": o.seed, "frame_n": n, "ref": o.ref, "kunci": o.kunci, "prompt": o.prompt,
            "di_pod": f"output/{f['subfolder']}/{f['filename']}".replace("//", "/"), "detik_gpu": dtk}, indent=1))
        print(f"JADI {k}  {n} frame, {dtk:.0f} dtk GPU, {len(data)/1e6:.1f} MB")
        return


if __name__ == "__main__":
    main()
<<<AKHIR>>>

<<<BERKAS alat/graf-render.json>>>
{
 "7": {
  "class_type": "VAELoader",
  "inputs": {
   "vae_name": "minimax_h3_video_vae_int8_convrot.safetensors"
  }
 },
 "8": {
  "class_type": "BasicScheduler",
  "inputs": {
   "model": [
    "42",
    0
   ],
   "scheduler": "beta",
   "steps": 8,
   "denoise": 1.0
  }
 },
 "11": {
  "class_type": "VAEDecode",
  "inputs": {
   "samples": [
    "26",
    0
   ],
   "vae": [
    "7",
    0
   ]
  }
 },
 "13": {
  "class_type": "VAELoader",
  "inputs": {
   "vae_name": "minimax_h3_audio_vae_fp32.safetensors"
  }
 },
 "16": {
  "class_type": "MolmoH3ReferenceToVideo",
  "inputs": {
   "clip": [
    "21",
    0
   ],
   "vae": [
    "7",
    0
   ],
   "audio_vae": [
    "13",
    0
   ],
   "prompt": "__PROMPT__",
   "width": [
    "22",
    0
   ],
   "height": [
    "22",
    1
   ],
   "length": "__FRAME_N__",
   "ref_image_size": "match",
   "ref_images.ref_image_0": [
    "300",
    0
   ],
   "ref_images.ref_image_1": [
    "301",
    0
   ],
   "ref_images.ref_image_2": [
    "302",
    0
   ],
   "ref_images.ref_image_3": [
    "303",
    0
   ]
  }
 },
 "21": {
  "class_type": "MolmoH3EncoderLoader",
  "inputs": {}
 },
 "22": {
  "class_type": "ResolutionSelector",
  "inputs": {
   "aspect_ratio": "9:16 (Portrait Widescreen)",
   "megapixels": 1.5,
   "multiple": 32
  }
 },
 "26": {
  "class_type": "SamplerCustomAdvanced",
  "inputs": {
   "noise": [
    "37",
    0
   ],
   "guider": [
    "33",
    0
   ],
   "sampler": [
    "29",
    0
   ],
   "sigmas": [
    "8",
    0
   ],
   "latent_image": [
    "710",
    0
   ]
  }
 },
 "29": {
  "class_type": "KSamplerSelect",
  "inputs": {
   "sampler_name": "euler"
  }
 },
 "33": {
  "class_type": "BasicGuider",
  "inputs": {
   "model": [
    "40",
    0
   ],
   "conditioning": [
    "16",
    0
   ]
  }
 },
 "37": {
  "class_type": "RandomNoise",
  "inputs": {
   "noise_seed": "__SEED__"
  }
 },
 "40": {
  "class_type": "ModelAttentionBackend",
  "inputs": {
   "model": [
    "42",
    0
   ],
   "attention": "comfy kitchen attention"
  }
 },
 "42": {
  "class_type": "MiniMaxH3SigmaShift",
  "inputs": {
   "model": [
    "70",
    0
   ],
   "shift_video": 12.0,
   "shift_audio": 3.0
  }
 },
 "43": {
  "class_type": "UNETLoader",
  "inputs": {
   "unet_name": "PRISM_DMAD_PDMD_int8.safetensors",
   "weight_dtype": "default"
  }
 },
 "46": {
  "class_type": "VHS_VideoCombine",
  "inputs": {
   "images": [
    "11",
    0
   ],
   "audio": [
    "710",
    1
   ],
   "frame_rate": 24.0,
   "loop_count": 0,
   "filename_prefix": "__PREFIX__",
   "format": "video/h264-mp4",
   "pix_fmt": "yuv420p",
   "crf": 12,
   "save_metadata": false,
   "trim_to_audio": false,
   "pingpong": false,
   "save_output": true
  }
 },
 "300": {
  "class_type": "LoadImage",
  "inputs": {
   "image": "__REF1__"
  }
 },
 "301": {
  "class_type": "LoadImage",
  "inputs": {
   "image": "__REF2__"
  }
 },
 "302": {
  "class_type": "LoadImage",
  "inputs": {
   "image": "__REF3__"
  }
 },
 "303": {
  "class_type": "LoadImage",
  "inputs": {
   "image": "__REF4__"
  }
 },
 "711": {
  "class_type": "LoadAudio",
  "inputs": {
   "audio": "__SUARA__"
  }
 },
 "710": {
  "class_type": "MiniMaxH3AudioLatentControlT8",
  "inputs": {
   "av_latent": [
    "16",
    1
   ],
   "source_audio": [
    "711",
    0
   ],
   "audio_vae": [
    "13",
    0
   ],
   "mode": "lock",
   "strength": 0.0
  }
 },
 "70": {
  "class_type": "LoraLoaderModelOnly",
  "inputs": {
   "model": [
    "43",
    0
   ],
   "lora_name": "h3-realism-people-t2v-i2v-r2v.safetensors",
   "strength_model": 0.5
  }
 }
}
<<<AKHIR>>>

<<<BERKAS alat/suara.py>>>
#!/usr/bin/env python3
"""suara.py — buat SATU take dialog lewat ElevenLabs Text-to-Dialogue (eleven_v4), semua kalimat sekali jalan.

  python3 suara.py suara/dialog.json suara/take.mp3

dialog.json (contoh di templat/dialog.json):
  {"model_id": "eleven_v4", "language_code": "id", "settings": {"stability": 0.0},
   "inputs": [{"voice_id": "<suara komika>", "text": "[curious] Mas yang itu. Kerja apa?"},
              {"voice_id": "<suara penonton>", "text": "[shouting from the back] Ojol, Mbak!"}]}

Kunci API: variabel ELEVENLABS_API_KEY, atau baris pertama ~/.elevenlabs_key. Kunci tidak pernah dicetak.
Satu take saja: dengarkan, cek kata dengan cek-take.py, kalau lolos itu yang dipakai.
"""
import json, os, pathlib, sys, urllib.error, urllib.request

if len(sys.argv) != 3:
    sys.exit(__doc__)
kunci = os.environ.get("ELEVENLABS_API_KEY") or pathlib.Path.home().joinpath(".elevenlabs_key").read_text().split()[0]
badan = json.loads(pathlib.Path(sys.argv[1]).read_text())
req = urllib.request.Request("https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128",
                             data=json.dumps(badan).encode(),
                             headers={"xi-api-key": kunci, "Content-Type": "application/json"})
try:
    data = urllib.request.urlopen(req, timeout=600).read()
except urllib.error.HTTPError as e:
    sys.exit(f"ElevenLabs menolak ({e.code}): {e.read().decode()[:800]}")
keluar = pathlib.Path(sys.argv[2]); keluar.parent.mkdir(parents=True, exist_ok=True); keluar.write_bytes(data)
print(f"JADI {keluar} ({len(data)/1e6:.2f} MB)")
<<<AKHIR>>>

<<<BERKAS alat/cek-take.py>>>
#!/usr/bin/env python3
"""cek-take.py — pastikan take suara mengucapkan SEMUA kalimat naskah, urut, tanpa kata tambahan (ElevenLabs Scribe).

  python3 cek-take.py suara/take.mp3 suara/naskah.txt [--bahasa ind]

naskah.txt: satu baris = satu kalimat yang harus terucap, berurutan, tanpa tag [ekspresi].
Mencetak jam mulai–selesai tiap kalimat (dipakai untuk menulis waktu di prompt H3 dan subtitle).
Vonis LOLOS hanya kalau semua kalimat ada, urut, dan tidak ada kata tambahan.
Kunci API: ELEVENLABS_API_KEY atau baris pertama ~/.elevenlabs_key.
"""
import argparse, json, os, pathlib, re, subprocess, sys

a = argparse.ArgumentParser()
a.add_argument("take"); a.add_argument("naskah"); a.add_argument("--bahasa", default="ind")
a.add_argument("--json", default="")
o = a.parse_args()
kunci = os.environ.get("ELEVENLABS_API_KEY") or pathlib.Path.home().joinpath(".elevenlabs_key").read_text().split()[0]
r = subprocess.run(["curl", "-s", "-X", "POST", "-H", f"xi-api-key: {kunci}", "https://api.elevenlabs.io/v1/speech-to-text",
                    "-F", "model_id=scribe_v1", "-F", f"language_code={o.bahasa}", "-F", f"file=@{o.take}",
                    "-F", "timestamps_granularity=word"], capture_output=True, text=True)
d = json.loads(r.stdout or "{}")
if "words" not in d:
    sys.exit("SCRIBE GAGAL: " + r.stdout[:400])


def bersih(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


kata = [w for w in d["words"] if w.get("type") == "word"]
kb = [bersih(w["text"]) for w in kata]
baris = [b.strip() for b in pathlib.Path(o.naskah).read_text().splitlines() if b.strip()]
print(f"TEKS TERDENGAR: {d.get('text')}\n")
masalah, jam, i = [], [], 0
for b in baris:
    target = [bersih(x) for x in b.split() if bersih(x)]
    hit, panjang = None, len(target)
    for s in range(i, len(kb) - len(target) + 1):
        if kb[s:s + len(target)] == target:
            hit = s; break
    if hit is None:  # Scribe kadang menyambung kata ("kerjaapa"): cocokkan gabungan hurufnya
        gabung = "".join(target)
        for s in range(i, len(kb)):
            acc = ""
            for e in range(s, len(kb)):
                acc += kb[e]
                if acc == gabung:
                    hit, panjang = s, e - s + 1; break
                if len(acc) >= len(gabung) or not gabung.startswith(acc):
                    break
            if hit is not None:
                break
    if hit is None:
        masalah.append(f"HILANG / BEDA: «{b}»"); jam.append((b, None, None)); continue
    if hit > i:
        masalah.append(f"KATA TAMBAHAN sebelum «{b}»: {' '.join(w['text'] for w in kata[i:hit])}")
    seg = kata[hit:hit + panjang]
    jam.append((b, seg[0]["start"], seg[-1]["end"]))
    i = hit + panjang
if i < len(kb):
    masalah.append(f"KATA TAMBAHAN di akhir: {' '.join(w['text'] for w in kata[i:])}")
for b, t0, t1 in jam:
    print(f"  {'   --   ' if t0 is None else f'{t0:6.2f}–{t1:6.2f}'}  {b}")
print("\nVONIS: " + ("GAGAL" if masalah else "LOLOS"))
for m in masalah:
    print("  - " + m)
if o.json:
    pathlib.Path(o.json).write_text(json.dumps({"jam": [{"baris": b, "mulai": t0, "selesai": t1} for b, t0, t1 in jam],
                                                "masalah": masalah}, indent=1, ensure_ascii=False))
sys.exit(1 if masalah else 0)
<<<AKHIR>>>

<<<BERKAS alat/potong-dialog.py>>>
#!/usr/bin/env python3
"""potong-dialog.py — potong SATU take dialog ElevenLabs (Text-to-Dialogue) jadi trek per giliran dan per tokoh,
dengan titik potong di hening ANTAR KATA, bukan di batas segmen ElevenLabs.

Kenapa: `voice_segments` dari ElevenLabs bisa meleset 0,1–1,1 detik dari suara sebenarnya. Kalau dipotong di sana,
kata terakhir terpotong ("orang lain" jadi "orang la") dan potongannya pindah ke giliran tokoh lain.
Alat ini:
  1. menranskripsi take dengan Scribe (jam per kata),
  2. menyelaraskan kata Scribe ke teks naskah tiap giliran (bukan menghitung jumlah kata),
  3. memotong di tengah hening antara kata terakhir giliran i dan kata pertama giliran i+1, dan MENGUKUR bahwa titik itu hening,
  4. menyisipkan jeda aksi yang diminta, lalu membuat trek induk dan satu trek per tokoh (tokoh lain dibisukan),
  5. memeriksa ulang tiap trek tokoh dengan Scribe: semua kalimatnya harus ada, dan kalimat tokoh lain tidak boleh ikut.
     Gagal = keluar dengan kode 1 dan pesan jelas. Tidak ada hasil setengah jadi yang diam-diam dipakai.

Pakai:
  ELEVENLABS_API_KEY=... python3 potong-dialog.py --take take.mp3 --naskah dialog.json --keluar suara/ \
      --tokoh <voice_id>=NADIA --tokoh <voice_id>=RAKA --jeda awal=9 --jeda 2=1.0 --jeda 4=3 --jeda akhir=7

  --naskah   : JSON permintaan Text-to-Dialogue yang dipakai membuat take (berisi "inputs": [{voice_id, text}]).
               Tag [..] di teks diabaikan saat menyelaraskan.
  --jeda N=d : hening d detik SESUDAH giliran N (0 = giliran pertama). "awal" = sebelum giliran pertama, "akhir" = sesudah terakhir.
  --gain-db  : penguatan trek dialog (bawaan 0).
Keluaran di --keluar:
  dialog-induk.wav, dialog-<tokoh>.wav, giliran/NN-<TOKOH>.wav, jam-induk.json (jam tiap giliran + tiap kata, di jam trek induk),
  scribe-take.json, laporan.txt.
Butuh: ffmpeg, python3 (tanpa paket tambahan).
"""
import argparse, json, os, re, subprocess, sys, unicodedata, difflib, pathlib, urllib.request, uuid

SR = 48000


def scribe(path, key, lang):
    b = uuid.uuid4().hex
    body = b"".join([
        f"--{b}\r\nContent-Disposition: form-data; name=\"model_id\"\r\n\r\nscribe_v1\r\n".encode(),
        f"--{b}\r\nContent-Disposition: form-data; name=\"language_code\"\r\n\r\n{lang}\r\n".encode(),
        f"--{b}\r\nContent-Disposition: form-data; name=\"timestamps_granularity\"\r\n\r\nword\r\n".encode(),
        f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{pathlib.Path(path).name}\"\r\nContent-Type: application/octet-stream\r\n\r\n".encode(),
        pathlib.Path(path).read_bytes(), f"\r\n--{b}--\r\n".encode()])
    req = urllib.request.Request("https://api.elevenlabs.io/v1/speech-to-text", data=body,
                                 headers={"xi-api-key": key, "Content-Type": f"multipart/form-data; boundary={b}"})
    return json.load(urllib.request.urlopen(req, timeout=600))


def norm(s):
    s = unicodedata.normalize("NFKD", s.lower())
    s = re.sub(r"[^a-z0-9]+", "", s)
    # ejaan lisan yang sering beda antara naskah dan Scribe
    return {"nggak": "gak", "enggak": "gak", "ngga": "gak", "tahunya": "taunya", "ee": "eh"}.get(s, s)


def token_naskah(teks):
    teks = re.sub(r"\[[^\]]*\]", " ", teks).replace("...", " ").replace("…", " ")
    return [t for t in teks.split() if norm(t)]


def ffmpeg(*a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)


def pcm(path, t0=None, t1=None):
    a = ["ffmpeg", "-v", "error"] + (["-ss", f"{t0:.3f}", "-to", f"{t1:.3f}"] if t0 is not None else []) + ["-i", str(path), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]
    import array
    x = array.array("h"); x.frombytes(subprocess.run(a, capture_output=True, check=True).stdout); return x


def db_rms(x):
    import math
    if not x: return -120.0
    return 10 * math.log10(sum(v * v for v in x) / len(x) / 32768 ** 2 + 1e-12)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--take", required=True); ap.add_argument("--naskah", required=True); ap.add_argument("--keluar", required=True)
    ap.add_argument("--tokoh", action="append", default=[], help="voice_id=NAMA")
    ap.add_argument("--jeda", action="append", default=[], help="N=detik | awal=detik | akhir=detik")
    ap.add_argument("--bahasa", default="ind"); ap.add_argument("--gain-db", type=float, default=0.0)
    ap.add_argument("--kunci-file", help="berkas berisi API key ElevenLabs (baris pertama); bawaan env ELEVENLABS_API_KEY")
    ap.add_argument("--min-hening", type=float, default=0.12, help="celah minimum (dtk) antar giliran agar boleh dipotong")
    ap.add_argument("--tanpa-cek", action="store_true", help="lewati pemeriksaan ulang Scribe per tokoh (tidak disarankan)")
    o = ap.parse_args()
    key = (open(o.kunci_file).readline().strip() if o.kunci_file else os.environ.get("ELEVENLABS_API_KEY", ""))
    if not key: sys.exit("GAGAL: tidak ada API key (ELEVENLABS_API_KEY atau --kunci-file)")
    out = pathlib.Path(o.keluar); (out / "giliran").mkdir(parents=True, exist_ok=True)
    lap = []
    def catat(s): print(s); lap.append(s)

    inputs = json.load(open(o.naskah))["inputs"]
    nama = dict(x.split("=", 1) for x in o.tokoh)
    for x in inputs: nama.setdefault(x["voice_id"], x["voice_id"][:6])
    jeda = {}
    for x in o.jeda:
        k, v = x.split("=", 1); jeda[{"awal": -1, "akhir": len(inputs) - 1}.get(k, None) if k in ("awal", "akhir") else int(k)] = float(v)

    # 1. Scribe pada take
    sc = scribe(o.take, key, o.bahasa); json.dump(sc, open(out / "scribe-take.json", "w"), indent=1, ensure_ascii=False)
    W = [w for w in sc["words"] if w.get("type") == "word" and norm(w["text"])]
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", o.take], capture_output=True, text=True).stdout)

    # 2. selaraskan kata Scribe ke token naskah (label giliran per token)
    tok, lab = [], []
    for i, x in enumerate(inputs):
        for t in token_naskah(x["text"]): tok.append(norm(t)); lab.append(i)
    sm = difflib.SequenceMatcher(a=tok, b=[norm(w["text"]) for w in W], autojunk=False)
    giliran_kata = [None] * len(W)
    for blk in sm.get_matching_blocks():
        for j in range(blk.size): giliran_kata[blk.b + j] = lab[blk.a + j]
    cocok = sum(g is not None for g in giliran_kata)
    # kata tak tercocok ikut giliran tetangga yang celah jamnya lebih rapat (kata dalam satu kalimat berdempetan)
    for j, g in enumerate(giliran_kata):
        if g is None:
            kiri = next((giliran_kata[i] for i in range(j - 1, -1, -1) if giliran_kata[i] is not None), None)
            kanan = next((giliran_kata[i] for i in range(j + 1, len(W)) if giliran_kata[i] is not None), None)
            celah_kiri = W[j]["start"] - W[j - 1]["end"] if j > 0 else 99
            celah_kanan = W[j + 1]["start"] - W[j]["end"] if j + 1 < len(W) else 99
            giliran_kata[j] = kiri if kanan is None or (kiri is not None and celah_kiri <= celah_kanan) else kanan
    # urutan giliran harus naik
    for j in range(1, len(W)):
        if giliran_kata[j] < giliran_kata[j - 1]: giliran_kata[j] = giliran_kata[j - 1]
    catat(f"kata Scribe {len(W)}, kata naskah {len(tok)}, tercocok {cocok} ({cocok / max(len(tok), 1) * 100:.0f}%)")
    if cocok / max(len(tok), 1) < 0.85: sys.exit("GAGAL: kurang dari 85% kata naskah ditemukan di take. Take tidak sesuai naskah; cek dulu.")
    per = [[w for w, g in zip(W, giliran_kata) if g == i] for i in range(len(inputs))]
    for i, ws in enumerate(per):
        if not ws: sys.exit(f"GAGAL: giliran #{i} ({inputs[i]['text'][:40]}) tidak terdengar di take.")

    # 3. titik potong di tengah celah, lalu ukur heningnya.
    # Bunyi non-kata di celah (tawa, helaan napas = tag [..] ElevenLabs di AWAL kalimat) ikut giliran SESUDAHNYA,
    # jadi celahnya dihitung sampai awal bunyi itu. Tanpa ini tawa/helaan terbelah dan separuhnya masuk trek tokoh lain.
    EV = [e for e in sc["words"] if e.get("type") == "audio_event"]
    cut = [0.0]
    for i in range(len(per) - 1):
        a, b = per[i][-1]["end"], per[i + 1][0]["start"]
        ev = [e for e in EV if a - 0.05 <= e["start"] < b]
        if ev:
            b = min(e["start"] for e in ev)
            catat(f"bunyi {', '.join(e['text'] for e in ev)} di celah #{i}|#{i + 1} -> ikut giliran #{i + 1}")
            if b - a < 0.06: a = b - 0.06
        if b - a < o.min_hening:
            catat(f"PERINGATAN: celah giliran #{i}|#{i + 1} cuma {b - a:.2f} dtk (kata bersambung)")
        cut.append(round((a + b) / 2, 3))
    cut.append(round(dur, 3))
    lantai = sorted(db_rms(pcm(o.take, w["end"], w["end"] + 0.05)) for w in W)[len(W) // 4]
    for i in range(1, len(cut) - 1):
        d = db_rms(pcm(o.take, cut[i] - 0.03, cut[i] + 0.03))
        catat(f"potong #{i - 1}|#{i} di {cut[i]:.2f} dtk: '{per[i - 1][-1]['text']}' -> '{per[i][0]['text']}', {d:.1f} dB")
        if d > max(lantai, -45) + 12: sys.exit(f"GAGAL: titik potong {cut[i]:.2f} dtk tidak hening ({d:.1f} dB). Periksa take.")

    # 4. rakit trek induk + per giliran + per tokoh
    parts, jam, bnd, t = [], [], [], 0.0
    if jeda.get(-1): parts.append(("sil", jeda[-1])); t += jeda[-1]
    for i, ws in enumerate(per):
        a, b = cut[i], cut[i + 1]; s = nama[inputs[i]["voice_id"]]
        jam.append({"giliran": i, "siapa": s, "mulai": round(t + ws[0]["start"] - a, 3), "selesai": round(t + ws[-1]["end"] - a, 3),
                    "kata": [[w["text"], round(t + w["start"] - a, 3), round(t + w["end"] - a, 3)] for w in ws], "potong_take": [a, b]})
        bnd.append((t, t + b - a, s)); parts.append(("take", a, b)); t += b - a
        ffmpeg("-i", o.take, "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-ar", str(SR), "-ac", "2", str(out / "giliran" / f"{i:02d}-{s}.wav"))
        if jeda.get(i): parts.append(("sil", jeda[i])); t += jeda[i]
    fl = [f"aevalsrc=0:d={p[1]}:s={SR}:c=stereo[s{n}]" if p[0] == "sil" else f"[0:a]atrim={p[1]}:{p[2]},asetpts=N/SR/TB,aresample={SR},aformat=channel_layouts=stereo[s{n}]" for n, p in enumerate(parts)]
    fl.append("".join(f"[s{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1,volume={o.gain_db}dB[o]")
    ffmpeg("-i", o.take, "-filter_complex", ";".join(fl), "-map", "[o]", "-ar", str(SR), str(out / "dialog-induk.wav"))
    json.dump(jam, open(out / "jam-induk.json", "w"), indent=1, ensure_ascii=False)
    tokoh = sorted(set(nama[x["voice_id"]] for x in inputs))
    for s in tokoh:
        cond = "+".join(f"between(t,{x0:.3f},{x1:.3f})" for x0, x1, q in bnd if q != s) or "0"
        ffmpeg("-i", str(out / "dialog-induk.wav"), "-af", f"volume=enable='{cond}':volume=0", str(out / f"dialog-{s.lower()}.wav"))
    catat(f"trek induk {t:.2f} dtk, {len(per)} giliran, tokoh: {', '.join(tokoh)}")
    for j in jam: catat(f"  {j['mulai']:7.2f}-{j['selesai']:7.2f}  {j['siapa']:8} " + " ".join(k[0] for k in j["kata"]))

    # 5. periksa ulang tiap trek tokoh dengan Scribe
    ok = True
    if not o.tanpa_cek:
        for s in tokoh:
            dengar = [norm(w["text"]) for w in scribe(out / f"dialog-{s.lower()}.wav", key, o.bahasa)["words"] if w.get("type") == "word" and norm(w["text"])]
            harap = [norm(w[0]) for j in jam if j["siapa"] == s for w in j["kata"]]
            lain = [norm(w[0]) for j in jam if j["siapa"] != s for w in j["kata"]]
            m = difflib.SequenceMatcher(a=harap, b=dengar, autojunk=False); r = sum(b.size for b in m.get_matching_blocks()) / max(len(harap), 1)
            sisa = [w for w in dengar if w not in harap and w in lain]
            catat(f"cek {s}: {r * 100:.0f}% kata sendiri terdengar" + (f", kata tokoh lain ikut: {sisa}" if sisa else ", bersih"))
            if r < 0.9 or len(sisa) > 1: ok = False
    open(out / "laporan.txt", "w").write("\n".join(lap) + "\n")
    if not ok: sys.exit("GAGAL: trek tokoh tidak lengkap atau tercampur. Lihat laporan.txt.")
    print("SELESAI")


if __name__ == "__main__":
    main()
<<<AKHIR>>>

<<<BERKAS alat/potong-kunci.py>>>
#!/usr/bin/env python3
"""potong-kunci.py — potong trek suara episode jadi trek kunci SATU klip (dipakai kirim.py --kunci).

  python3 potong-kunci.py suara/kunci-penuh.wav <mulai_detik> <frame> suara/kunci-b1.wav

<frame> harus 17k+5 (124, 141, 175, 192, 243, 328, 345 ...). Panjang trek = frame/24 detik tepat (diberi hening kalau
melewati ujung). <mulai_detik> = jam di trek episode tempat klip ini dimulai (ambil dari jam-induk.json, beri pegangan
±0,3 dtk sebelum kata pertama).
"""
import subprocess, sys

if len(sys.argv) != 5:
    sys.exit(__doc__)
src, mulai, n, out = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
if (n - 5) % 17:
    sys.exit(f"DITOLAK: {n} frame bukan 17k+5 (contoh: 124, 141, 175, 192, 243, 328, 345)")
d = n / 24
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{mulai:.3f}", "-t", f"{d:.4f}", "-i", src, "-af", f"apad=whole_dur={d:.4f}",
                "-ar", "48000", "-ac", "2", out], check=True)
print(f"JADI {out}  {n} frame = {d:.3f} dtk dari detik {mulai:.2f}")
<<<AKHIR>>>

<<<BERKAS alat/efek.py>>>
#!/usr/bin/env python3
"""efek.py — efek suara episode: buat tiap lapisan lewat ElevenLabs Sound Effects, lalu rakit di jamnya.

  python3 efek.py buat  suara/efek.json            # SATU panggilan per lapisan yang belum punya berkas (berbayar)
  python3 efek.py rakit suara/efek.json suara/dialog-<tokoh>.wav ...   # tulis suara/efek-saja.wav + kunci-*.wav + audio-episode.wav

efek.json (contoh templat/efek.json):
  {"panjang": 64.6, "dialog_gain_db": 0,
   "lapisan": [{"nama": "hujan-deras", "teks": "Steady heavy rain on a tin roof ...", "dtk": 30, "loop": true,
                "mulai": 15.5, "target_db": -34, "fade_in": 1.0, "fade_out_mulai": 51.1, "fade_out": 2.0}, ...]}
Aturan yang terbukti (drama "Orderan Terakhir"):
- satu lapisan per jenis bunyi: suasana terus-menerus (hujan, kota) pakai loop:true; mesin; kejadian (langkah, standar motor,
  bangku berderit, helm diklik) satu-satu di jam aksinya;
- rakit cuma menaruh dan mengatur volume (tanpa filter tambahan); suara orang ±10 dB di atas suasana;
- hujan harus SUDAH HILANG sebelum tokoh bilang "hujannya udah reda".
Kunci: ELEVENLABS_API_KEY atau baris pertama ~/.elevenlabs_key.
"""
import json, os, pathlib, re, subprocess, sys, urllib.error, urllib.request


def run(*a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)


def mean_db(f):
    out = subprocess.run(["ffmpeg", "-i", f, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(re.search(r"mean_volume: (-?[\d.]+)", out).group(1))


def buat(cfg, folder):
    kunci = os.environ.get("ELEVENLABS_API_KEY") or pathlib.Path.home().joinpath(".elevenlabs_key").read_text().split()[0]
    for l in cfg["lapisan"]:
        f = folder / f"{l['nama']}.mp3"
        if f.exists():
            print("ada  ", f); continue
        badan = {"text": l["teks"], "duration_seconds": l["dtk"], "prompt_influence": 0.5, "model_id": "eleven_text_to_sound_v3", "loop": bool(l.get("loop"))}
        req = urllib.request.Request("https://api.elevenlabs.io/v1/sound-generation", data=json.dumps(badan).encode(),
                                     headers={"xi-api-key": kunci, "Content-Type": "application/json"})
        try:
            f.write_bytes(urllib.request.urlopen(req, timeout=300).read())
        except urllib.error.HTTPError as e:
            sys.exit(f"ElevenLabs menolak {l['nama']} ({e.code}): {e.read().decode()[:400]}")
        print("JADI ", f)


def rakit(cfg, folder, dialog):
    T = cfg["panjang"]; inp, fl = [], []
    for n, l in enumerate(cfg["lapisan"]):
        f = str(folder / f"{l['nama']}.mp3"); g = l["target_db"] - mean_db(f)
        inp += (["-stream_loop", "-1"] if l.get("loop") else []) + ["-i", f]
        c = f"[{n}:a]aresample=48000,aformat=channel_layouts=stereo" + (f",atrim=0:{T - l['mulai']:.3f},asetpts=N/SR/TB" if l.get("loop") else "") + f",volume={g:.1f}dB"
        if l.get("fade_in"): c += f",afade=t=in:st=0:d={l['fade_in']}"
        if l.get("fade_out_mulai") is not None: c += f",afade=t=out:st={l['fade_out_mulai'] - l['mulai']:.3f}:d={l.get('fade_out', 1.0)}"
        fl.append(c + f",adelay={int(l['mulai'] * 1000)}:all=1[e{n}]")
    fl.append("".join(f"[e{n}]" for n in range(len(cfg["lapisan"]))) + f"amix=inputs={len(cfg['lapisan'])}:normalize=0:duration=longest,atrim=0:{T}[o]")
    efek = folder.parent / "efek-saja.wav"
    run(*inp, "-filter_complex", ";".join(fl), "-map", "[o]", "-ar", "48000", str(efek))
    def mix(srcs, out):
        run(*sum((["-i", s] for s in srcs), []), "-filter_complex", "".join(f"[{i}:a]" for i in range(len(srcs))) +
            f"amix=inputs={len(srcs)}:normalize=0:duration=longest,alimiter=limit=0.95[o]", "-map", "[o]", "-ar", "48000", out)
    for d in dialog:   # trek kunci per tokoh = dialog tokoh itu saja + efek (bibir tokoh lain tidak ikut bergerak)
        mix([d, str(efek)], str(folder.parent / ("kunci-" + pathlib.Path(d).stem.replace("dialog-", "") + ".wav")))
    mix([str(efek)], str(folder.parent / "kunci-efek.wav"))
    mix(dialog + [str(efek)], str(folder.parent / "kunci-penuh.wav"))
    run("-i", str(folder.parent / "kunci-penuh.wav"), "-c", "copy", str(folder.parent / "audio-episode.wav"))
    print("JADI efek-saja.wav, kunci-<tokoh>.wav, kunci-efek.wav, kunci-penuh.wav, audio-episode.wav di", folder.parent)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("buat", "rakit"):
        sys.exit(__doc__)
    cfg = json.load(open(sys.argv[2])); folder = pathlib.Path(sys.argv[2]).parent / "efek"; folder.mkdir(exist_ok=True)
    buat(cfg, folder) if sys.argv[1] == "buat" else rakit(cfg, folder, sys.argv[3:])
<<<AKHIR>>>

<<<BERKAS alat/cek-bibir.py>>>
"""cek-bibir.py <video.mp4> <suara-tokoh.wav> [mulai_dtk] [keluar.png]

Mengukur sinkron bibir tanpa mendengar: bukaan mulut tiap frame (MediaPipe FaceLandmarker, wajah terbesar)
dibandingkan dengan selubung keras suara TOKOH YANG TAMPIL (trek dialog dia saja, bukan trek kunci berisi hujan).
Keluaran: angka per bagian bicara/hening, korelasi, geser terbaik (frame), dan grafik PNG.
Jalankan dengan ~/.local/share/lipsync/bin/python.
"""
import sys, subprocess, json, numpy as np, cv2, pathlib
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions

vid, wav = sys.argv[1], sys.argv[2]
mulai = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
keluar = sys.argv[4] if len(sys.argv) > 4 else str(pathlib.Path(vid).with_suffix("")) + "-bibir.png"
MODEL = str(pathlib.Path.home() / ".local/share/lipsync/model/face_landmarker.task")

cap = cv2.VideoCapture(vid); fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=MODEL), num_faces=3, running_mode=vision.RunningMode.IMAGE))
buka, i = [], 0
while True:
    ok, fr = cap.read()
    if not ok: break
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks:
        buka.append(np.nan); continue
    def tinggi(l): return abs(l[152].y - l[10].y)
    l = max(r.face_landmarks, key=tinggi)            # wajah terbesar = tokoh yang tajam
    buka.append(abs(l[14].y - l[13].y) / max(tinggi(l), 1e-6))   # bibir dalam atas-bawah / tinggi wajah
buka = np.array(buka); n = len(buka); dur = n / fps

pcm = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(mulai), "-t", f"{dur:.4f}", "-i", wav, "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                     capture_output=True).stdout
a = np.frombuffer(pcm, dtype=np.int16).astype(float)
hop = 16000 / fps
env = np.array([np.sqrt(np.mean(a[int(k * hop):int((k + 1) * hop)] ** 2) + 1) for k in range(n)])
db = 20 * np.log10(env)
bicara = db > db.max() - 25                          # frame yang ada suara tokoh ini

v = ~np.isnan(buka)
def kor(lag):
    x = buka[max(0, lag):n + min(0, lag)]; y = db[max(0, -lag):n - max(0, lag)]; m = ~np.isnan(x)
    return np.corrcoef(x[m], y[m])[0, 1] if m.sum() > 10 else np.nan
lags = list(range(-12, 13)); ks = [kor(l) for l in lags]
best = lags[int(np.nanargmax(ks))]
# gerak bibir: rata-rata perubahan bukaan antar-frame di bagian bicara (bibir yang "mengucap" berubah terus)
d = np.abs(np.diff(buka))
gerak_bicara = np.nanmean(d[bicara[1:]]) if bicara[1:].any() else np.nan
gerak_hening = np.nanmean(d[~bicara[1:]]) if (~bicara[1:]).any() else np.nan
hasil = {
    "frame": n, "wajah_terdeteksi": f"{v.mean() * 100:.0f}%",
    "bukaan_rata_bicara": round(float(np.nanmean(buka[bicara])), 4) if bicara.any() else None,
    "bukaan_rata_hening": round(float(np.nanmean(buka[~bicara])), 4) if (~bicara).any() else None,
    "gerak_bibir_bicara": round(float(gerak_bicara), 4), "gerak_bibir_hening": round(float(gerak_hening), 4),
    "korelasi_0": round(float(kor(0)), 3), "korelasi_terbaik": round(float(np.nanmax(ks)), 3), "geser_terbaik_frame": best,
}
print(json.dumps(hasil, indent=1))

# grafik: bukaan mulut (atas) dan keras suara (bawah), sumbu detik
W, H = 1200, 360; img = np.full((H, W, 3), 255, np.uint8)
t = lambda k: int(k / max(n - 1, 1) * (W - 20) + 10)
for k in range(n):
    if bicara[k]: cv2.line(img, (t(k), 0), (t(k), H), (235, 225, 250), 1)
bm = np.nanmax(buka) or 1
for k in range(1, n):
    if v[k] and v[k - 1]:
        cv2.line(img, (t(k - 1), int(170 - buka[k - 1] / bm * 150)), (t(k), int(170 - buka[k] / bm * 150)), (200, 80, 40), 2)
dn = (db - db.min()) / max(db.max() - db.min(), 1)
for k in range(1, n):
    cv2.line(img, (t(k - 1), int(350 - dn[k - 1] * 150)), (t(k), int(350 - dn[k] * 150)), (60, 140, 60), 2)
for s in range(int(dur) + 1):
    cv2.putText(img, f"{s}s", (t(s * fps), H - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (90, 90, 90), 1)
cv2.putText(img, "bukaan mulut", (12, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (200, 80, 40), 1)
cv2.putText(img, "suara tokoh (ungu = bagian bicara)", (12, 200), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (60, 140, 60), 1)
cv2.putText(img, f"korelasi {hasil['korelasi_0']}  geser terbaik {best} fr", (W - 330, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
cv2.imwrite(keluar, img); print("grafik", keluar)
<<<AKHIR>>>

<<<BERKAS alat/kirim-fr.py>>>
#!/usr/bin/env python3
"""kirim-fr.py — FaceRefine (ComfyUI-H3-FaceRefine, Carasibana) untuk wajah KECIL di shot jauh. WAJIB untuk tiap shot jauh.

Graf dasar = graf-facerefine.json (template Auto Select). Model ditukar ke tumpukan render resep ini: PRISM_DMAD_PDMD_int8 + h3-realism 0.5 (TANPA LoRA turbo: haram di PRISM) + SigmaShift 12/3,
beta 8 langkah euler, encoder Molmo (MolmoH3ReferenceToVideo), VAE video int8. Video dibaca dari output pod (VHS_LoadVideoPath),
tidak diunggah ulang. Klip multishot -> cut_detection pyscenedetect. Wajah dipilih lewat identitas (acuan wajah tokoh).

    python3 kirim-fr.py mentah/c02.json tokoh/raka-wajah.png templat-isi/fr-raka.txt --unduh mentah/c02-fr.mp4 [--denoise 0.4]
    # dua tokoh di satu shot = dua jalan berantai: jalan kedua memakai --video-pod dari baris "POD ..." jalan pertama
Klip dibaca dari output pod (letaknya dari mentah/<klip>.json tulisan kirim.py). Denoise 0,40 = aman; 0,55 terbukti membuat wajah
pindah-pindah. Keluaran: baris "POD <path>" (untuk dirantai), mentah/<klip>-fr.json, dan --unduh.
"""
import argparse, json, pathlib, sys, time, urllib.parse, urllib.request, uuid


p = argparse.ArgumentParser()
p.add_argument("mentah_json"); p.add_argument("wajah"); p.add_argument("prompt")
p.add_argument("--url", default="http://127.0.0.1:8188"); p.add_argument("--comfy", default="/workspace/ComfyUI")
p.add_argument("--video-pod", default="", help="path klip di pod (rantai tokoh kedua); bawaan dari mentah_json")
p.add_argument("--denoise", type=float, default=0.40); p.add_argument("--langkah", type=int, default=8)
p.add_argument("--seed", type=int, default=3301); p.add_argument("--unduh", default="")
a = p.parse_args()
U = a.url.rstrip("/"); POD_OUT = a.comfy.rstrip("/") + "/output/"
info = json.load(open(a.mentah_json))
VIDEO = a.video_pod or POD_OUT + info["di_pod"].replace("output/", "", 1)
PREFIX = "drama/" + pathlib.Path(a.mentah_json).stem + "-fr-" + uuid.uuid4().hex[:4]


def unggah(fp):
    b = uuid.uuid4().hex; nm = "fr-" + uuid.uuid4().hex[:8] + "-" + fp.name
    body = (f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{nm}"\r\nContent-Type: application/octet-stream\r\n\r\n').encode() + fp.read_bytes() + \
           (f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n').encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(U + "/upload/image", data=body, headers={"Content-Type": "multipart/form-data; boundary=" + b}), timeout=600))["name"]

g = json.load(open(pathlib.Path(__file__).with_name("graf-facerefine.json")))
g["1"] = {"class_type": "VHS_LoadVideoPath", "inputs": {"video": VIDEO, "force_rate": 0, "custom_width": 0, "custom_height": 0,
          "frame_load_cap": 0, "skip_first_frames": 0, "select_every_nth": 1}}
g["2"]["inputs"].update({"detector": "face_yolov8m.pt", "fallback_detector": "none", "cut_detection": "auto (pyscenedetect)", "select": "largest_face", "select_index": 0,
                         "identity_track": True, "identity_model": "insightface", "identity_reference": ["6", 0]})
g["4"]["inputs"]["vae_name"] = "minimax_h3_video_vae_int8_convrot.safetensors"
g["6"]["inputs"]["image"] = unggah(pathlib.Path(a.wajah))
g["108"]["inputs"]["unet_name"] = "PRISM_DMAD_PDMD_int8.safetensors"
g["12"]["inputs"].update({"lora_name": "h3-realism-people-t2v-i2v-r2v.safetensors", "strength_model": 0.5})
g["120"] = {"class_type": "MiniMaxH3SigmaShift", "inputs": {"model": ["12", 0], "shift_video": 12.0, "shift_audio": 3.0}}
g["13"]["inputs"]["model"] = ["120", 0]
g.pop("109", None)
g["109"] = {"class_type": "MolmoH3EncoderLoader", "inputs": {}}
r2v = g["9"]["inputs"]
g["9"] = {"class_type": "MolmoH3ReferenceToVideo", "inputs": {"clip": ["109", 0], "vae": ["4", 0], "audio_vae": ["5", 0],
          "prompt": pathlib.Path(a.prompt).read_text(), "width": r2v["width"], "height": r2v["height"], "length": r2v["length"],
          "ref_image_size": "match", "ref_images.ref_image_1": ["6", 0], "ref_audios.ref_audio_1": ["1", 2]}}
g["15"]["inputs"]["sampler_name"] = "euler"
g["16"]["inputs"].update({"scheduler": "beta", "steps": a.langkah, "denoise": a.denoise})
g["17"]["inputs"]["noise_seed"] = a.seed
g["23"]["inputs"]["filename_prefix"] = PREFIX
g["40"] = {"class_type": "H3FaceTransformInfo", "inputs": {"transform": ["2", 1], "max_rows": 60}}   # laporan kotak wajah per frame



def get(path, t=60):
    return json.load(urllib.request.urlopen(U + path, timeout=t))


try:
    pid = json.load(urllib.request.urlopen(urllib.request.Request(U + "/prompt", data=json.dumps({"prompt": g, "client_id": "drama-fr-" + uuid.uuid4().hex[:6]}).encode(),
                    headers={"Content-Type": "application/json"}), timeout=120))["prompt_id"]
except urllib.error.HTTPError as e:
    sys.exit("DITOLAK " + e.read().decode()[:3000])
print("kirim", pid, PREFIX, flush=True)
hilang = 0
while True:
    time.sleep(15)
    try:
        h = get(f"/history/{pid}").get(pid)
        if not h:
            q = get("/queue"); ada = any(x[1] == pid for x in q["queue_running"] + q["queue_pending"])
            hilang = 0 if ada else hilang + 1
            if hilang >= 2: sys.exit(f"HILANG {pid}")
            continue
    except Exception:
        continue
    st = h["status"]
    if st.get("status_str") != "success":
        sys.exit("GAGAL " + json.dumps([m for m in st.get("messages", []) if m[0] == "execution_error"])[:2500])
    m = {x[0]: x[1].get("timestamp") for x in st["messages"]}
    for o in h["outputs"].values():
        for x in o.get("gifs", []):
            if x["filename"].endswith("-audio.mp4"):
                rel = (x["subfolder"] + "/" if x["subfolder"] else "") + x["filename"]
                print("POD", POD_OUT + rel)
                j = pathlib.Path(a.mentah_json); fj = j.with_name(j.stem + "-fr.json")
                fj.write_text(json.dumps(dict(info, di_pod="output/" + rel, facerefine_dari=info["di_pod"]), indent=1)); print("JSON", fj)
                if a.unduh:
                    q = urllib.parse.urlencode({"filename": x["filename"], "subfolder": x["subfolder"], "type": "output"})
                    urllib.request.urlretrieve(f"{U}/view?{q}", a.unduh)
    for nid, o in h["outputs"].items():
        for kk, vv in o.items():
            if kk not in ("gifs", "images"): print("LAPORAN", nid, kk, str(vv)[:4000])
    print("JADI", PREFIX, "GPU", round((m["execution_success"] - m["execution_start"]) / 1000), "dtk", flush=True)
    break
<<<AKHIR>>>

<<<BERKAS alat/graf-facerefine.json>>>
{
 "15": {
  "inputs": {
   "sampler_name": "er_sde"
  },
  "class_type": "KSamplerSelect",
  "_meta": {
   "title": "Sampler"
  }
 },
 "16": {
  "inputs": {
   "scheduler": "simple",
   "steps": 4,
   "denoise": 0.4,
   "model": [
    "31",
    2
   ]
  },
  "class_type": "BasicScheduler",
  "_meta": {
   "title": "6. DENOISE - the key dial"
  }
 },
 "17": {
  "inputs": {
   "noise_seed": 42
  },
  "class_type": "RandomNoise",
  "_meta": {
   "title": "Noise (fix while testing)"
  }
 },
 "18": {
  "inputs": {
   "noise": [
    "17",
    0
   ],
   "guider": [
    "14",
    0
   ],
   "sampler": [
    "15",
    0
   ],
   "sigmas": [
    "16",
    0
   ],
   "latent_image": [
    "31",
    0
   ]
  },
  "class_type": "SamplerCustomAdvanced",
  "_meta": {
   "title": "7. Sample"
  }
 },
 "22": {
  "inputs": {
   "paste_region": "face_only",
   "mask_dilation": 24,
   "feather": 24,
   "colour_match": 1,
   "blend": 1,
   "undetected_frames": "fade_out",
   "feather_scales_with_crop": false,
   "base_images": [
    "1",
    0
   ],
   "refined_crops": [
    "19",
    0
   ],
   "transform": [
    "2",
    1
   ]
  },
  "class_type": "H3FaceStitch",
  "_meta": {
   "title": "H3 Face Stitch Back"
  }
 },
 "4": {
  "inputs": {
   "vae_name": "Minimax/minimax_h3_video_vae_fp16.safetensors"
  },
  "class_type": "VAELoader",
  "_meta": {
   "title": "Load VAE \u2014 video"
  }
 },
 "5": {
  "inputs": {
   "vae_name": "minimax_h3_audio_vae_fp32.safetensors"
  },
  "class_type": "VAELoader",
  "_meta": {
   "title": "Load VAE \u2014 audio"
  }
 },
 "9": {
  "inputs": {
   "prompt": "ISI",
   "ref_image_size": "match",
   "clip": [
    "109",
    0
   ],
   "width": [
    "2",
    4
   ],
   "height": [
    "2",
    5
   ],
   "length": [
    "2",
    6
   ],
   "vae": [
    "4",
    0
   ],
   "audio_vae": [
    "5",
    0
   ],
   "ref_images.ref_image_0": [
    "6",
    0
   ],
   "ref_audios.ref_audio_0": [
    "1",
    2
   ]
  },
  "class_type": "MiniMaxH3ReferenceToVideo",
  "_meta": {
   "title": "3. Conditioning + EMPTY AV latent"
  }
 },
 "10": {
  "inputs": {
   "av_latent": [
    "9",
    1
   ],
   "images": [
    "2",
    0
   ],
   "vae": [
    "4",
    0
   ]
  },
  "class_type": "H3InjectVideoLatent",
  "_meta": {
   "title": "H3 Inject Video Latent (img2img)"
  }
 },
 "13": {
  "inputs": {
   "model": [
    "12",
    0
   ],
   "av_latent": [
    "10",
    0
   ],
   "audio_vae": [
    "5",
    0
   ],
   "audio": [
    "1",
    2
   ]
  },
  "class_type": "MiniMaxH3NativeAudioLock",
  "_meta": {
   "title": "5. Lock audio -> LIPSYNC"
  }
 },
 "31": {
  "inputs": {
   "denoise_multiplier_small_face": 1.0,
   "denoise_multiplier_large_face": 0.35,
   "scale_mode": "absolute_px",
   "face_px_small": 30,
   "face_px_large": 120,
   "gamma": 1,
   "smooth_frames": 9,
   "model": [
    "13",
    0
   ],
   "av_latent": [
    "13",
    1
   ],
   "transform": [
    "2",
    1
   ]
  },
  "class_type": "H3PerFrameDenoise",
  "_meta": {
   "title": "H3 Per-Frame Denoise"
  }
 },
 "14": {
  "inputs": {
   "model": [
    "31",
    2
   ],
   "conditioning": [
    "9",
    0
   ]
  },
  "class_type": "BasicGuider",
  "_meta": {
   "title": "Guider"
  }
 },
 "19": {
  "inputs": {
   "samples": [
    "18",
    0
   ],
   "vae": [
    "4",
    0
   ]
  },
  "class_type": "VAEDecode",
  "_meta": {
   "title": "8. Decode refined crops"
  }
 },
 "23": {
  "inputs": {
   "frame_rate": 24,
   "loop_count": 0,
   "filename_prefix": "uji/fr1-sungai",
   "format": "video/h264-mp4",
   "pingpong": false,
   "save_output": true,
   "images": [
    "22",
    0
   ],
   "audio": [
    "1",
    2
   ],
   "pix_fmt": "yuv420p",
   "crf": 16,
   "save_metadata": false,
   "trim_to_audio": false
  },
  "class_type": "VHS_VideoCombine",
  "_meta": {
   "title": "10. Save (ORIGINAL audio)"
  }
 },
 "12": {
  "inputs": {
   "lora_name": "minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
   "strength_model": 1.0,
   "model": [
    "108",
    0
   ]
  },
  "class_type": "LoraLoaderModelOnly",
  "_meta": {
   "title": "Turbo LoRA \u2014 steps must match"
  }
 },
 "6": {
  "inputs": {
   "image": "ISI.png"
  },
  "class_type": "LoadImage",
  "_meta": {
   "title": "Load Image \u2014 Ref 1, character identity"
  }
 },
 "1": {
  "class_type": "VHS_LoadVideo",
  "inputs": {
   "video": "ISI.mp4",
   "force_rate": 0,
   "custom_width": 0,
   "custom_height": 0,
   "frame_load_cap": 0,
   "skip_first_frames": 0,
   "select_every_nth": 1
  }
 },
 "2": {
  "inputs": {
   "detector": "bbox/face_yolov8m.pt",
   "confidence": 0.35,
   "crop_factor": 3,
   "canvas_width": 768,
   "canvas_height": 768,
   "canvas_mode": "auto_capped_768",
   "smooth_window": 21,
   "size_smooth_window": 51,
   "smooth_method": "gaussian",
   "size_mode": "per_frame",
   "identity_track": false,
   "identity_threshold": 0.28,
   "select": "largest_face",
   "fallback_detector": "segm/person_yolov8m-seg.pt",
   "fallback_head_frac": 0.5,
   "select_index": 0,
   "identity_model": "insightface",
   "cut_detection": "none",
   "cut_threshold": 3,
   "absent_shots": "off",
   "X": 0,
   "Y": 0,
   "frame_index": 0,
   "images": [
    "1",
    0
   ]
  },
  "class_type": "H3FaceTrackCrop",
  "_meta": {
   "title": "H3 Face Track + Crop"
  }
 },
 "108": {
  "inputs": {
   "unet_name": "Minimax-h3_Singularity_ref2va_v1.3_int8.safetensors",
   "weight_dtype": "default"
  },
  "class_type": "UNETLoader",
  "_meta": {
   "title": "H3 model"
  }
 },
 "109": {
  "inputs": {
   "clip_name": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
   "type": "minimax",
   "device": "default"
  },
  "class_type": "CLIPLoader",
  "_meta": {
   "title": "Text encoder"
  }
 }
}
<<<AKHIR>>>

<<<BERKAS alat/pasca.py>>>
#!/usr/bin/env python3
"""pasca.py — haluskan klip H3 mentah jadi 60 fps (RIFE), lalu tajamkan 2x (DLSS5), semuanya DI POD.

Urutan wajib: RIFE dulu di resolusi asli, BARU DLSS. Kebalikannya (DLSS dulu lalu RIFE di 2x) menghabiskan RAM pod.
Dipotong kecil supaya RAM tidak meledak: RIFE per 50+1 frame, DLSS per 100 frame, satu job sekali.
Klip mentah dibaca langsung dari folder output pod (tidak diunggah ulang).

  python3 pasca.py mentah/shot-a.json pasca/shot-a.mp4 [--ssh pod] [--url http://127.0.0.1:8188] [--tanpa-dlss]

mentah/shot-a.json = berkas pendamping yang ditulis kirim.py (berisi letak klip di pod).
--ssh = nama host pod di ~/.ssh/config (bawaan "pod"). --comfy = folder ComfyUI di pod (bawaan /workspace/ComfyUI).
--tanpa-dlss: berhenti sesudah 60 fps (pakai ini kalau DLSS belum terpasang).
"""
import argparse, json, pathlib, subprocess, sys, time, urllib.error, urllib.request, uuid

p = argparse.ArgumentParser()
p.add_argument("mentah_json"); p.add_argument("keluar")
p.add_argument("--ssh", default="pod"); p.add_argument("--url", default="http://127.0.0.1:8188")
p.add_argument("--comfy", default="/workspace/ComfyUI")
p.add_argument("--rife-potong", type=int, default=50); p.add_argument("--dlss-potong", type=int, default=100)
p.add_argument("--tanpa-dlss", action="store_true")
a = p.parse_args()
API = a.url.rstrip("/"); C = a.comfy.rstrip("/")
info = json.loads(pathlib.Path(a.mentah_json).read_text())
MASUK = f"{C}/{info['di_pod']}"; n = int(info["frame_n"])
TAG = "pasca-" + uuid.uuid4().hex[:6]; ANT = f"{C}/output/drama"
KERJA = pathlib.Path(a.keluar).parent / (pathlib.Path(a.keluar).stem + "-kerja"); KERJA.mkdir(parents=True, exist_ok=True)


def sh(cmd):
    return subprocess.run(["ssh", "-o", "BatchMode=yes", a.ssh, cmd], check=True, stdin=subprocess.DEVNULL,
                          capture_output=True, text=True).stdout


def frame_pod(f):
    return int(sh(f"ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 '{f}'").split()[0])


def frame_lokal(f):
    return int(subprocess.check_output(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v", "-show_entries",
                                        "stream=nb_read_frames", "-of", "csv=p=0", str(f)]).decode().split()[0])


def simpan(prefix, gambar):
    return {"class_type": "VHS_VideoCombine", "inputs": {"images": gambar, "frame_rate": 60, "loop_count": 0,
            "filename_prefix": prefix, "format": "video/h264-mp4", "pix_fmt": "yuv420p", "crf": 14,
            "save_metadata": False, "trim_to_audio": False, "pingpong": False, "save_output": True}}


def muat(video, mulai, jumlah):
    return {"class_type": "VHS_LoadVideoPath", "inputs": {"video": video, "force_rate": 0, "custom_width": 0,
            "custom_height": 0, "frame_load_cap": jumlah, "skip_first_frames": mulai, "select_every_nth": 1}}


def jalan(g, batas=1800):
    try:
        pid = json.load(urllib.request.urlopen(urllib.request.Request(
            API + "/prompt", data=json.dumps({"prompt": g, "client_id": TAG}).encode(),
            headers={"Content-Type": "application/json"}), timeout=60))["prompt_id"]
    except urllib.error.HTTPError as e:
        sys.exit("DITOLAK: " + e.read().decode()[:1500])
    t0 = time.time()
    while True:
        time.sleep(5)
        if time.time() - t0 > batas:
            sys.exit(f"GAGAL: job {pid} tidak selesai dalam {batas} dtk")
        try:
            h = json.load(urllib.request.urlopen(API + f"/history/{pid}", timeout=30)).get(pid)
        except Exception as e:
            print("  cek riwayat gagal, coba lagi:", e, flush=True); continue
        if not h:
            continue
        st = h["status"]
        if st.get("status_str") == "error":
            sys.exit("GAGAL: " + json.dumps(st.get("messages", []))[-1500:])
        if st.get("completed"):
            v = [x for x in h["outputs"].get("6", {}).get("gifs", []) if x["filename"].endswith(".mp4")][-1]
            return f'{C}/output/{v.get("subfolder", "")}/{v["filename"]}', time.time() - t0


sh(f"mkdir -p '{ANT}'")
print(f"masuk {MASUK}: {n} frame", flush=True)

# 1. RIFE x5 lalu ambil tiap frame ke-2 = 24 -> 60 fps, per potongan, dipangkas + disambung di pod
per = a.rife_potong * 5 // 2
potong = []
for i, s in enumerate(range(0, n - 1, a.rife_potong)):
    cap = min(a.rife_potong + 1, n - s)
    g = {"1": muat(MASUK, s, cap),
         "2": {"class_type": "RIFE VFI", "inputs": {"frames": ["1", 0], "ckpt_name": "rife47.pth", "clear_cache_after_n_frames": 10,
               "multiplier": 5, "fast_mode": True, "ensemble": False, "scale_factor": 1.0, "dtype": "float16",
               "torch_compile": False, "batch_size": 4}},
         "3": {"class_type": "VHS_SelectEveryNthImage", "inputs": {"images": ["2", 0], "select_every_nth": 2, "skip_first_images": 0}},
         "6": simpan(f"komika/{TAG}-r{i:02d}", ["3", 0])}
    f, d = jalan(g)
    akhir = s + cap >= n
    t = f"{ANT}/{TAG}-t{i:02d}.mp4"
    sh(f"ffmpeg -v error -y -i '{f}' " + ("" if akhir else f"-frames:v {per} ") +
       f"-c:v libx264 -crf 12 -pix_fmt yuv420p -r 60 '{t}' && rm -f '{f}'")
    potong.append(t)
    print(f"RIFE {i:02d} ({s}-{s + cap}) {d:.0f} dtk", flush=True)
r60 = f"{ANT}/{TAG}-60fps.mp4"
sh(f"printf \"file '%s'\\n\" {' '.join(potong)} > /tmp/{TAG}.txt && ffmpeg -v error -y -f concat -safe 0 -i /tmp/{TAG}.txt "
   f"-c copy '{r60}' && rm -f /tmp/{TAG}.txt " + " ".join(f"'{x}'" for x in potong))
m = frame_pod(r60); target = round(n * 2.5)
print(f"60 fps: {m} frame (target {target})", flush=True)
if abs(m - target) > 3:
    sys.exit(f"GAGAL: hasil RIFE {m} frame, seharusnya {target}")

if a.tanpa_dlss:
    subprocess.run(["scp", "-q", "-o", "BatchMode=yes", f"{a.ssh}:{r60}", a.keluar], check=True)
    sh(f"rm -f '{r60}'")
    print(f"JADI {a.keluar} {frame_lokal(a.keluar)} frame (60 fps, tanpa DLSS)")
    sys.exit(0)

# 2. DLSS5 2x per potongan dari berkas 60 fps, tiap potongan ditarik ke laptop
daftar = KERJA / "daftar.txt"; daftar.write_text("")
for i, s in enumerate(range(0, m, a.dlss_potong)):
    c = min(a.dlss_potong, m - s)
    g = {"1": muat(r60, s, c),
         "8": {"class_type": "CreateVideo", "inputs": {"images": ["1", 0], "fps": 60.0}},
         "5": {"class_type": "RH_DLSS5Enhance", "inputs": {"video": ["8", 0], "upscaling_mode": "2x (Performance)", "style": "default",
               "preset": 0, "intensity": 1.0, "tone": 1.0, "structure": 0.5, "skin": 0.25, "auto_mask": "on", "motion": "auto",
               "scene_change_threshold": 0.24, "batch_mode": "temporal sequence", "warmup_frames": 1, "keep_audio": "on",
               "backend": "auto", "channel_order": "auto", "hdr": "off", "global_tone": -1.0, "detail": 1.0, "color": 1.0,
               "runtime_dir": "", "wine_prefix": "/workspace/dlss5/prefix"}},
         "7": {"class_type": "GetVideoComponents", "inputs": {"video": ["5", 1]}},
         "6": simpan(f"komika/{TAG}-d{i:02d}", ["7", 0])}
    f, d = jalan(g)
    lok = KERJA / f"d{i:02d}.mp4"
    subprocess.run(["scp", "-q", "-o", "BatchMode=yes", f"{a.ssh}:{f}", str(lok)], check=True)
    sh(f"rm -f '{f}'")
    if frame_lokal(lok) != c:
        sys.exit(f"GAGAL: potongan DLSS {i:02d} {frame_lokal(lok)} frame, seharusnya {c}")
    with daftar.open("a") as h:
        h.write(f"file '{lok.resolve()}'\n")
    print(f"DLSS {i:02d} ({s}-{s + c}) {d:.0f} dtk", flush=True)
sh(f"rm -f '{r60}'")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(daftar), "-c", "copy", a.keluar], check=True)
print(f"JADI {a.keluar} {frame_lokal(a.keluar)} frame (target {target})")
<<<AKHIR>>>

<<<BERKAS alat/rakit-episode.py>>>
#!/usr/bin/env python3
"""rakit-episode.py — rakit episode dari EDL: potongan gambar per klip + audio episode utuh di bawahnya.

  python3 rakit-episode.py rakit/edl.json suara/audio-episode-musik.wav final/episode.mp4 [--lebar 1152 --tinggi 2048 --fps 60]

edl.json = [[mulai, selesai, "pasca/b1.mp4", detik_sumber], ...]  (jam = jam trek audio episode)
- Batas potongan diambil dari jam KATA (jam-induk.json), di hening antar-kalimat, bukan dari jam klip.
- Tiap potongan di-encode sendiri lalu disambung concat demuxer (hemat RAM, aman untuk laptop).
- Audio = trek episode utuh apa adanya (suara + efek + musik), tidak dipotong per klip.
Encoder: h264_nvenc kalau ada GPU NVIDIA, selain itu libx264.
"""
import argparse, json, pathlib, subprocess

p = argparse.ArgumentParser()
p.add_argument("edl"); p.add_argument("audio"); p.add_argument("keluar")
p.add_argument("--lebar", type=int, default=1152); p.add_argument("--tinggi", type=int, default=2048); p.add_argument("--fps", type=int, default=60)
a = p.parse_args()
nv = "h264_nvenc" in subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
enc = ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "17"] if nv else ["-c:v", "libx264", "-preset", "medium", "-crf", "17"]
edl = json.load(open(a.edl)); out = pathlib.Path(a.keluar).resolve(); kerja = out.parent / (out.stem + "-potongan"); kerja.mkdir(parents=True, exist_ok=True)
daftar = []
for i, (m, s, klip, src) in enumerate(edl):
    n = round((s - m) * a.fps); o = kerja / f"{i:02d}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-nostdin", "-ss", f"{src:.3f}", "-i", klip, "-frames:v", str(n), "-an",
                    "-vf", f"scale={a.lebar}:{a.tinggi}:flags=lanczos,fps={a.fps},setsar=1", *enc, "-pix_fmt", "yuv420p", str(o)], check=True)
    daftar.append(f"file '{o}'"); print(f"{m:6.2f}-{s:6.2f} {klip} dari {src:.2f}")
(kerja / "daftar.txt").write_text("\n".join(daftar) + "\n")
gambar = kerja / "gambar.mp4"; akhir = edl[-1][1]
subprocess.run(["ffmpeg", "-v", "error", "-y", "-nostdin", "-f", "concat", "-safe", "0", "-i", str(kerja / "daftar.txt"), "-c", "copy", str(gambar)], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-nostdin", "-i", str(gambar), "-i", a.audio, "-af", f"atrim=0:{akhir},afade=t=out:st={akhir - 1.2}:d=1.2",
                "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", str(out)], check=True)
print("JADI", out)
<<<AKHIR>>>

<<<BERKAS alat/finishing.py>>>
#!/usr/bin/env python3
"""finishing.py — finishing ala film/FTV: grade per babak, halation, kartu judul, vignette, grain (dari drama "Orderan Terakhir").

Turunan dracin/alat/finishing-pro.py (ffmpeg di PC, encode HEVC NVENC), disesuaikan untuk drama tanpa jurus:
  grade per babak : hangat (malam kering) -> dingin pucat (hujan, bangku) -> hangat lembut (reda, pulang)   [ganti Lumetri per babak]
  halation        : highlight lampu diburamkan, diwarnai oranye, screen 35%
  kartu judul     : "HALTE" di sepertiga atas drone pembuka, fade + kilau menyapu
  vignette + grain film halus
Ukuran diambil dari video masuk (final pasca 1152x2048 60 fps). Audio disalin.

    python3 finishing.py masuk.mp4 keluar.mp4 --babak 15.2,52.6 --judul 0.7,4.2 --teks "Judul Ceritamu" [--mulai S --durasi D]
"""
import argparse, json, pathlib, subprocess, sys
import numpy as np, cv2

p = argparse.ArgumentParser()
p.add_argument("masuk"); p.add_argument("keluar")
p.add_argument("--mulai", type=float, default=0.0); p.add_argument("--durasi", type=float, default=0.0)
p.add_argument("--babak", default="15.3,46.0", help="batas babak 1|2 dan 2|3 (detik)")
p.add_argument("--judul", default="0.7,4.2", help="awal,akhir kartu judul; 'none' = tanpa")
p.add_argument("--teks", default="Judul Cerita")
a = p.parse_args()
T0 = a.mulai
B1, B2 = (float(x) - T0 for x in a.babak.split(","))
JUDUL = None if a.judul == "none" else tuple(float(x) - T0 for x in a.judul.split(","))
info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", a.masuk]))["streams"][0]
W, H = info["width"], info["height"]; FR = eval(info["r_frame_rate"])

# kilau menyapu untuk judul (RGBA, 1/2 resolusi area judul)
kerja = pathlib.Path(a.keluar).with_suffix("").as_posix() + "-kilau"; pathlib.Path(kerja).mkdir(exist_ok=True)
kw, kh, n = W, int(H * 0.16), int(1.3 * FR)
yy, xx = np.mgrid[0:kh, 0:kw].astype(np.float32)
for i in range(n):
    pos = -0.3 * kw + 1.6 * kw * i / (n - 1)
    band = np.exp(-(((xx + (yy - kh / 2) * 0.5) - pos) / (kw * 0.05)) ** 2)
    al = (band * 0.45 * 255).clip(0, 255).astype(np.uint8)
    cv2.imwrite(f"{kerja}/{i:04d}.png", np.dstack([np.full_like(al, 200), np.full_like(al, 230), np.full_like(al, 255), al]))

# grade per babak: tiga versi warna, dipilih per waktu (batas babak = potongan, jadi pergantian keras tidak terlihat)
G1 = "colorbalance=rs=0.02:bs=-0.03:rm=0.04:bm=-0.03:rh=0.03:bh=-0.04,eq=saturation=1.05:contrast=1.03"     # malam kering, lampu oranye
G2 = "colorbalance=rs=-0.02:bs=0.05:rm=-0.03:bm=0.04:rh=-0.01:bh=0.02,eq=saturation=0.86:contrast=1.05:gamma=0.97"  # hujan, sendu
G3 = "colorbalance=rs=0.01:bs=-0.01:rm=0.03:bm=-0.01:rh=0.02:bh=-0.02,eq=saturation=1.0:brightness=0.015:contrast=1.02"  # reda, hangat lembut
judul = ""
if JUDUL:
    j0, j1 = JUDUL
    kartu = f"{kerja}/kartu.png"
    subprocess.run([sys.executable, str(pathlib.Path(__file__).parent / "judul-ftv.py"), a.teks, str(W), str(H), kartu], check=True)
fc = (
    f"[0:v]format=gbrp,split=4[g1][g2][g3][h1];"
    f"[g1]{G1},format=gbrp[c1];[g2]{G2},format=gbrp[c2];[g3]{G3},format=gbrp[c3];"   # eq mengubah ke YUV; blend harus di RGB (kalau tidak: magenta)
    f"[c1][c2]blend=all_expr='if(lt(T,{B1}),A,B)'[c12];[c12][c3]blend=all_expr='if(lt(T,{B2}),A,B)'[gr];"
    f"[h1]scale={W//4}:{H//4},curves=all='0/0 0.72/0 1/1',gblur=sigma=9,colorchannelmixer=rr=1:gg=0.5:bb=0.2,scale={W}:{H}[hal];"
    f"[gr][hal]blend=all_mode=screen:all_opacity=0.35,format=yuv420p[b0];"
    + (f"[2:v]format=rgba,fade=t=in:st={JUDUL[0]}:d=0.7:alpha=1,fade=t=out:st={JUDUL[1]-0.7}:d=0.7:alpha=1[kt];[b0][kt]overlay=0:0:enable='between(t,{JUDUL[0]},{JUDUL[1]})'[b1];" if JUDUL else "[b0]null[b1];")
    + (f"[1:v]format=rgba,setpts=PTS-STARTPTS+{JUDUL[0]+0.5:.3f}/TB[kil];[b1][kil]overlay=x=0:y=H*0.27-{kh//8}:eof_action=pass:"
       f"enable='between(t,{JUDUL[0]+0.5:.3f},{JUDUL[1]:.3f})'[b2];" if JUDUL else "[b1]null[b2];")
    + "[b2]vignette=angle=PI/4.6,noise=alls=6:allf=t,format=yuv420p[v]"
)
cmd = ["ffmpeg", "-nostdin", "-v", "error", "-y"] + (["-ss", str(a.mulai)] if a.mulai else []) + (["-t", str(a.durasi)] if a.durasi else [])
cmd += ["-i", a.masuk] + (["-framerate", str(FR), "-i", f"{kerja}/%04d.png", "-loop", "1", "-framerate", str(FR), "-t", str(JUDUL[1] + 0.5), "-i", f"{kerja}/kartu.png"] if JUDUL else [])
cmd += ["-filter_complex", fc, "-map", "[v]", "-map", "0:a?", "-c:v", "hevc_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "20", "-b:v", "0", "-tag:v", "hvc1",
        "-c:a", "copy", "-movflags", "+faststart", a.keluar]
sys.exit(subprocess.run(cmd).returncode)
<<<AKHIR>>>

<<<BERKAS alat/judul-ftv.py>>>
#!/usr/bin/env python3
"""judul-ftv.py <teks> <lebar> <tinggi> <keluar.png> — kartu judul ala FTV: serif miring krem-emas, glow hangat, garis tipis + "sebuah cerita pendek".
Font Noto Serif Display Italic (OFL, sudah terpasang di PC). Hasil RGBA transparan selebar video.
"""
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

teks, W, H, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
F = "/usr/share/fonts/truetype/noto/NotoSerifDisplay-Italic.ttf"
fs = int(W * 0.088); f = ImageFont.truetype(F, fs); fk = ImageFont.truetype("/usr/share/fonts/truetype/noto/NotoSerifDisplay-Regular.ttf", int(W * 0.032))
kanvas = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(kanvas)
bb = d.textbbox((0, 0), teks, font=f); tw, th = bb[2] - bb[0], bb[3] - bb[1]
x, y = (W - tw) // 2 - bb[0], int(H * 0.27)
# glow hangat
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ImageDraw.Draw(glow).text((x, y), teks, font=f, fill=(255, 170, 80, 210))
glow = glow.filter(ImageFilter.GaussianBlur(fs * 0.18))
kanvas = Image.alpha_composite(kanvas, glow); d = ImageDraw.Draw(kanvas)
d.text((x + 3, y + 4), teks, font=f, fill=(0, 0, 0, 120))          # bayangan
d.text((x, y), teks, font=f, fill=(246, 226, 190, 255))           # krem-emas
# garis tipis + keterangan kecil di bawah judul
gy = y + bb[3] + int(fs * 0.35); gw = int(tw * 0.42)
d.line([(W // 2 - gw // 2, gy), (W // 2 + gw // 2, gy)], fill=(246, 226, 190, 200), width=max(2, W // 500))
sub = "sebuah cerita pendek"; sb = d.textbbox((0, 0), sub, font=fk)
d.text(((W - (sb[2] - sb[0])) // 2 - sb[0], gy + int(fs * 0.18)), sub, font=fk, fill=(246, 226, 190, 220))
kanvas.save(out)
print("JADI", out, tw, th)
<<<AKHIR>>>

<<<BERKAS alat/buat-subtitle.py>>>
#!/usr/bin/env python3
"""buat-subtitle.py <jam-induk.json> <lebar> <tinggi> <keluar.ass> [posisi_y 0..1]

Subtitle dari jam kata Scribe (jam-induk.json potong-dialog.py): tiap kalimat (dipecah di . ? !) jadi satu baris tampil,
mulai 0,1 dtk sebelum kata pertama, selesai 0,35 dtk sesudah kata terakhir (tidak menimpa baris berikutnya).
Ejaan lisan Scribe dikembalikan ke ejaan naskah (gak -> nggak, taunya -> tahunya). Posisi bawah di area dada (bawaan 0,78 tinggi),
supaya tidak menutup wajah di close-up vertikal (aturan bersama 9 Nov 2026).
"""
import json, re, sys

jam, W, H, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
Y = float(sys.argv[5]) if len(sys.argv) > 5 else 0.78
EJA = {"gak": "nggak", "Gak": "Nggak", "taunya": "tahunya", "Ee": "Eh"}
baris = []
for g in json.load(open(jam)):
    cur = []
    for w, a, b in g["kata"]:
        cur.append((EJA.get(w.rstrip(".,?!"), w.rstrip(".,?!")) + w[len(w.rstrip(".,?!")):], a, b))
        if re.search(r"[.?!]$", w):
            baris.append(cur); cur = []
    if cur: baris.append(cur)
def ts(t):
    t = max(t, 0); return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"
ev = []
for i, b in enumerate(baris):
    s, e = b[0][1] - 0.10, b[-1][2] + 0.35
    if i + 1 < len(baris): e = min(e, baris[i + 1][0][1] - 0.12)
    teks = " ".join(x[0] for x in b)
    teks = teks[0].upper() + teks[1:]
    ev.append(f"Dialogue: 0,{ts(s)},{ts(e)},Drama,,0,0,0,,{{\\fad(120,160)}}{teks}")
fs = int(W * 0.046); mv = int(H * (1 - Y))
hdr = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Drama,Lato Semibold,{fs},&H00F5F5F5,&H000000FF,&H00101010,&H8C000000,0,0,0,0,100,100,0.5,0,1,{max(2, fs // 18)},{max(1, fs // 22)},2,{int(W * 0.09)},{int(W * 0.09)},{mv},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
open(out, "w").write(hdr + "\n".join(ev) + "\n")
print(len(ev), "baris subtitle ->", out)
for x in ev: print(" ", x.split(",,", 1)[0].split(",")[1], x.rsplit("}", 1)[1])
<<<AKHIR>>>

<<<BERKAS alat/denah.py>>>
# denah.py — denah Blender sederhana untuk STILL PATOKAN dua tokoh (jarak & arah hadap pasti), dipakai sebagai acuan-tata.png.
# Kenapa: gambar AI per sudut mengarang jarak sendiri (di shot lebar 1,5 m, di close-up seperti menempel). Denah = satu ukuran nyata.
#   blender -b -P alat/denah.py -- <keluar.png> <pose> <jarak_m> [lensa_mm] [warna_A] [warna_B]
#   pose: duduk   = dua boneka duduk bersebelahan di bangku, menghadap kamera, kepala sedikit menoleh ke satu sama lain
#         berdiri = dua boneka berdiri berhadapan dari samping (profil), kamera tegak lurus
#   jarak_m: jarak antar-pusat badan (duduk 0,78 = celah ±20 cm "dekat tapi tidak nempel"; berdiri 0,8–1,0)
# Boneka A (kiri layar) dan B (kanan layar). Warna = warna baju (R,G,B 0..1), mis. 0.6,0.42,0.25 (camel) dan 0.2,0.25,0.16 (zaitun).
# Butuh Blender 4.x/5.x resmi (blender.org). Render Cycles 16 sampel ±10 dtk di CPU.
import bpy, math, os, sys
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT, POSE, JARAK = os.path.abspath(a[0]), a[1], float(a[2]); LENSA = float(a[3]) if len(a) > 3 else 27
WA = tuple(float(x) for x in (a[4] if len(a) > 4 else "0.60,0.42,0.25").split(","))
WB = tuple(float(x) for x in (a[5] if len(a) > 5 else "0.20,0.25,0.16").split(","))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene


def bahan(rgb, kasar=0.6):
    m = bpy.data.materials.new("m"); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = kasar
    return m


def kotak(x0, y0, z0, x1, y1, z1, m):
    bpy.ops.mesh.primitive_cube_add(location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object
    o.scale = ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2); o.data.materials.append(m); return o


def bola(x, y, z, r, m, s=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z)); o = bpy.context.object; o.scale = s; o.data.materials.append(m); return o


kulit, rambut, gelap = bahan((0.55, 0.36, 0.24)), bahan((0.02, 0.02, 0.02)), bahan((0.05, 0.05, 0.06))
kotak(-3, -0.6, -0.02, 3, 3, 0, bahan((0.35, 0.33, 0.30), 0.2))           # lantai
kotak(-3, -0.47, 0, 3, -0.45, 2.3, bahan((0.85, 0.85, 0.82)))              # dinding belakang


def orang(x, y, arah, baju, duduk):
    """arah: derajat putar di sumbu z (0 = menghadap kamera/+y). Duduk di bangku z 0,47, berdiri di lantai."""
    bpy.ops.object.empty_add(location=(0, 0, 0)); induk = bpy.context.object; sebelum = set(bpy.data.objects)
    if duduk:
        for dx in (-0.12, 0.12): kotak(dx - 0.08, -0.15, 0.47, dx + 0.08, 0.32, 0.62, gelap); kotak(dx - 0.07, 0.24, 0, dx + 0.07, 0.36, 0.55, gelap)
        kotak(-0.21, -0.22, 0.55, 0.21, 0.02, 1.12, baju); kz, ky = 1.31, -0.08
    else:
        for dx in (-0.1, 0.1): kotak(dx - 0.07, -0.08, 0, dx + 0.07, 0.08, 0.9, gelap)
        kotak(-0.21, -0.12, 0.9, 0.21, 0.12, 1.48, baju); kz, ky = 1.67, 0.0
    bola(0, ky, kz, 0.115, kulit, (0.9, 1, 1.15)); bola(0, ky + 0.12, kz - 0.01, 0.025, kulit); bola(0, ky - 0.03, kz + 0.07, 0.12, rambut, (0.95, 0.95, 0.6))
    for o in set(bpy.data.objects) - sebelum - {induk}: o.parent = induk
    induk.rotation_euler = (0, 0, math.radians(arah)); induk.location = (x, y, 0)


if POSE == "duduk":
    kotak(-1.6, -0.35, 0.42, 1.6, 0.05, 0.47, bahan((0.12, 0.12, 0.12), 0.35))   # bangku
    orang(JARAK / 2, 0, 15, bahan(WA, 0.8), True); orang(-JARAK / 2, 0, -15, bahan(WB, 0.8), True)   # kamera menghadap -y: x besar = kiri layar
    cam, lihat = (0.0, 2.6, 1.2), (0.0, -0.1, 0.85)
else:
    orang(JARAK / 2, 0.7, 90, bahan(WA, 0.8), False); orang(-JARAK / 2, 0.7, -90, bahan(WB, 0.8), False)
    cam, lihat = (0.0, 3.2, 1.45), (0.0, 0.7, 1.15)
bpy.ops.object.light_add(type="AREA", location=(0, 1.5, 2.6)); bpy.context.object.data.energy = 300; bpy.context.object.data.size = 3
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True; sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.3
bpy.ops.object.camera_add(location=cam); c = bpy.context.object
c.rotation_euler = (Vector(lihat) - Vector(cam)).to_track_quat("-Z", "Y").to_euler(); c.data.lens = LENSA; c.data.sensor_fit = "VERTICAL"; c.data.sensor_height = 36
sc.camera = c; sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 576, 1024; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)
print("JADI", OUT)
<<<AKHIR>>>

<<<BERKAS templat/dialog.json>>>
{
 "_catatan": "SATU take untuk SEMUA kalimat episode. Tag [..] = SUBTEKS (siapa ke siapa, sedang merasa apa), dalam bahasa Inggris, pendek. Jangan pakai tag teriak/proyeksi ([shouting], [voice raised]). Teks kalimat ditulis persis naskah. audio_effects = jarak & ruang (jalan terbuka); jangan background_noise_id (latarnya ikut berhenti saat orang diam).",
 "model_id": "eleven_v4",
 "language_code": "id",
 "settings": {"stability": 0.5},
 "audio_effects": {"environment_id": "street", "distance": 0.2, "send_level": 0.3},
 "inputs": [
  {"voice_id": "{{VOICE_ID_TOKOH_B}}", "text": "[reading from his phone, not looking up yet] Atas nama... {{NAMA_A}}?"},
  {"voice_id": "{{VOICE_ID_TOKOH_A}}", "text": "[stunned, quiet] {{NAMA_B}}?"},
  {"voice_id": "{{VOICE_ID_TOKOH_B}}", "text": "[caught off guard, awkward small laugh] Eh... iya. Aku."},
  {"voice_id": "{{VOICE_ID_TOKOH_A}}", "text": "[flat, not looking at him] {{KALIMAT}}"},
  {"voice_id": "{{VOICE_ID_TOKOH_B}}", "text": "[small exhale, warm and honest, quiet] {{KALIMAT}}"}
 ]
}
<<<AKHIR>>>

<<<BERKAS templat/efek.json>>>
{
 "_catatan": "Jam = jam trek dialog-induk (dari potong-dialog.py). target_db = keras rata-rata lapisan (suasana -30..-46, kejadian -28..-34). Suara orang sekitar 10 dB di atas suasana. Tiap teks diakhiri 'No voices, no music.'",
 "panjang": 64.6,
 "lapisan": [
  {"nama": "kota", "teks": "Distant city traffic at night on a road, far away soft hum and an occasional car passing, very quiet. No voices, no music, no horns.", "dtk": 30, "loop": true, "mulai": 0.0, "target_db": -46},
  {"nama": "motor-datang", "teks": "A small underbone motorbike approaching from far down a road, getting closer, slowing down, light brake squeak, stopping, then the engine idling. No voices, no music.", "dtk": 8, "mulai": 0.8, "target_db": -34, "fade_in": 0.5},
  {"nama": "hujan-mulai", "teks": "A sudden tropical downpour starting abruptly at night on a corrugated tin roof: first a few heavy single drops, then within two seconds full heavy rain drumming on the roof and hissing on the asphalt. No thunder, no voices, no music.", "dtk": 8, "mulai": 15.5, "target_db": -34, "fade_in": 1.5, "fade_out_mulai": 23.6, "fade_out": 1.0},
  {"nama": "hujan-deras", "teks": "Steady heavy rain at night drumming on a corrugated tin roof right above, water pouring off the roof edge onto wet pavement. Even and continuous, no thunder, no voices, no music.", "dtk": 30, "loop": true, "mulai": 23.6, "target_db": -34, "fade_in": 1.0, "fade_out_mulai": 51.1, "fade_out": 2.0},
  {"nama": "langkah", "teks": "Three footsteps of wet sneakers walking through shallow rain puddles on pavement, each step a clear water splash, then he stops. No voices, no music, no rain.", "dtk": 2, "mulai": 17.2, "target_db": -28},
  {"nama": "duduk", "teks": "A person sitting down on a perforated metal bench at a bus stop, the metal bench creaks softly. No voices, no music.", "dtk": 2, "mulai": 22.9, "target_db": -36},
  {"nama": "tetes", "teks": "Only slow single water drips falling from the edge of a tin roof into small puddles after the rain has stopped, quiet wet night street. No rain, no voices, no music.", "dtk": 12, "mulai": 53.1, "target_db": -40, "fade_in": 1.0}
 ]
}
<<<AKHIR>>>

<<<BERKAS templat/gambar-tokoh.txt>>>
Make FOUR images of the SAME person in this one session, saved in the current folder as 1-wajah.png, 2-wajah-samping.png, 3-badan.png and 4-sheet.png. The face, hair or head covering, outfit and lighting must stay identical across all four.

The person: {{NAMA}}, a {{PEREMPUAN_ATAU_LAKI}} Indonesian {{UMUR}} with warm brown skin, {{BENTUK_WAJAH}}, {{MATA_DAN_ALIS}}, {{HIDUNG_DAN_BIBIR}}, {{SATU_TANDA_KHAS}}. {{RAMBUT_ATAU_KERUDUNG}}. Real skin with visible fine pores and a soft matte finish, no shine, no plastic smoothing. A confident, slightly playful expression. This is an invented person, not any real or famous person.
Outfit: {{BUSANA_LENGKAP}}.

1-wajah.png: vertical 9:16, a close-up portrait from the chest up, looking straight into the camera, slight smile.
2-wajah-samping.png: vertical 9:16, the same close-up framing, head turned three-quarters to the left, neutral face.
3-badan.png: vertical 9:16, full body standing, head to feet, relaxed pose with one hand on the hip.
4-sheet.png: a landscape 16:9 character reference sheet on a plain light grey background with no text or labels. Top row: full body front view, full body side view, full body back view. Bottom row: four head-and-shoulder close-ups with different expressions: a soft smile, a flat deadpan face, laughing, and one raised eyebrow.

All images: an ordinary smartphone photo against a plain light grey wall, soft even daylight from a window, natural true colours, mild phone sharpening. No text, no watermark, no brand logos.
<<<AKHIR>>>

<<<BERKAS templat/gambar-still.txt>>>
Open and look at all the reference images in this folder first.

{{ACUAN_TEMPAT}} are photographs of the place: {{DESKRIPSI_TEMPAT_DENGAN_BENDA_DAN_LETAKNYA}}. Keep exactly that place, that time of day and that light.
{{ACUAN_TOKOH_A}} shows {{NAMA_A}}: {{DESKRIPSI_A_SINGKAT}}. {{KERING_ATAU_BASAH_A}}.
{{ACUAN_TOKOH_B}} shows {{NAMA_B}}: {{DESKRIPSI_B_SINGKAT}}. {{KERING_ATAU_BASAH_B}}.

acuan-tata.png is a simple 3D layout (from denah.py). It sets the exact camera position, lens and framing, and exactly where the two dummies are and how they are turned: the dummy in the {{WARNA_BAJU_A}} jacket is {{NAMA_A}} on the LEFT, the dummy in the {{WARNA_BAJU_B}} jacket is {{NAMA_B}} on the RIGHT.

Make one photograph named still-{{POSISI}}.png, vertical 9:16 portrait, with exactly the same camera position, angle, lens and framing as acuan-tata.png, both people exactly where the dummies are and the same size in the frame: {{AKSI_DIAM}}. {{JARAK: e.g. "close to each other but not touching, a small gap of about a hand's width between them"}}. Neither of them looks into the camera.

An ordinary unedited smartphone photo: real noise, real skin with pores, uneven real light. No text, no watermark, no brand logos.
<<<AKHIR>>>

<<<BERKAS templat/prompt-multishot.txt>>>
r34l1sm

subject_definitions:
<Subject 1> is {{NAMA_A}}, the {{DESKRIPSI_A: e.g. very pretty young Indonesian woman with light-tan sawo matang skin}} of <Picture 2>: {{WAJAH_A_SATU_TANDA_KHAS}}; {{BAJU_A}}. She sits on the LEFT, exactly as in <Picture 1>.
<Subject 2> is {{NAMA_B}}, the {{DESKRIPSI_B}} of <Picture 3>: {{WAJAH_B}}; {{BAJU_B}}. He sits on the RIGHT, exactly as in <Picture 1>.
<Subject 3> is {{TEMPAT}} of <Picture 1>, {{WAKTU_CUACA}}: {{BENDA_LATAR_BELAKANG_A}} behind her, {{BENDA_LATAR_BELAKANG_B}} behind him.
<Audio 1> is the complete finished soundtrack of this video: {{SUASANA}}, her voice and his voice taking turns. Use <Audio 1> exactly as it is. Speaker S1 is the voice of <Subject 1>. Speaker S2 is the voice of <Subject 2>.

summary:
[reference generation + audio reference] The target video is a {{DETIK}}-second dialogue scene in {{JUMLAH}} shots at {{TEMPAT_SINGKAT}}, every shot a close single of one person, the two sitting side by side as in <Picture 1>: {{RINGKAS_ISI_DIALOG}}.

retention_analysis:
<Subject 1> (appears in [Shot 1], [Shot 3]): fully_preserved - her face from <Picture 2> with {{TANDA_KHAS_A}}, {{RAMBUT_A}}, {{BAJU_A_SINGKAT}}; seated on the left as in <Picture 1>.
<Subject 2> (appears in [Shot 2]): fully_preserved - his face from <Picture 3>, {{RAMBUT_B}}, {{BAJU_B_SINGKAT}}; seated on the right as in <Picture 1>.
<Subject 3> (appears in every shot): fully_preserved - {{BENDA_TEMPAT}} of <Picture 1>.
<Audio 1>: fully_copy - the whole soundtrack is kept exactly as recorded; each person's lips move only with their own words heard in it.

detailed_description:
Lip-sync: every word in <Audio 1> comes from the lips of the person whose voice it is, at that exact moment, with clear articulation, the jaw and lips moving on every syllable; when a voice stops, those lips close. Everyone who is listening keeps their lips closed.
The target video is ordinary vertical 9:16 phone footage at {{TEMPAT_SINGKAT}} of <Picture 1>, the phone held still in each shot, natural colours, real everyday skin with fine pores. Everything moves naturally at real-life speed. Each shot is a clean hard cut to a medium close-up of one person, seen from the front, from the chest up. The two of them sit side by side exactly as in <Picture 1>, {{NAMA_A}} on the left and {{NAMA_B}} on the right, bodies facing forward; she turns her head toward the right side of the frame to look at him, he turns his head toward the left side of the frame to look at her; both look away from the camera.
[Shot 1] A medium close-up of <Subject 1>, {{LATAR_A}} soft behind her, her head turned toward the right side of the frame. From {{A1}} to {{B1}} seconds <Subject 1> (S1), {{SUBTEKS_1}}, says the words heard in <Audio 1>, her lips and jaw moving on every syllable: <d>[Indonesian] {{KALIMAT_1}}</d> Then her lips close.
[Shot 2] At 00:0{{CUT_2}} the shot cuts to a medium close-up of <Subject 2>, {{LATAR_B}} soft behind him, his head turned toward the left side of the frame. {{AKSI_DI_JEDA_SEBELUM_BICARA}}. From {{A2}} to {{B2}} seconds <Subject 2> (S2), {{SUBTEKS_2}}, says the words heard in <Audio 1>, his lips and jaw moving on every syllable: <d>[Indonesian] {{KALIMAT_2}}</d> Then his lips close.
[Shot 3] At 00:{{CUT_3}} the shot cuts back to the medium close-up of <Subject 1>. {{REAKSI_DIAM: e.g. Her lips stay closed; a small smile starts at the corners of her mouth.}}

overall_soundscape:
Exactly the sound of <Audio 1>: {{SUASANA}}, her voice and his voice.

non_diegetic_music:
N/A
<<<AKHIR>>>

<<<BERKAS templat/prompt-shot-jauh.txt>>>
r34l1sm

subject_definitions:
<Subject 1> is {{NAMA}}, the {{DESKRIPSI}} of <Picture 2>: {{WAJAH}}; {{BAJU}}.
<Subject 2> is {{TEMPAT}} of <Picture 1>, {{WAKTU_CUACA}}: {{BENDA_DAN_LETAKNYA}}.
<Audio 1> is the complete finished soundtrack of this video: {{BUNYI_URUT_DENGAN_JAMNYA}}. Use <Audio 1> exactly as it is; every action happens exactly when it is heard.

summary:
[reference generation + audio reference] The target video is one {{DETIK}}-second wide shot of {{TEMPAT_SINGKAT}}: {{AKSI_TANPA_DIALOG}}.

retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - the identity and the outfit of <Picture 2>.
<Subject 2> (appears in [Shot 1]): fully_preserved - {{BENDA_TEMPAT}} of <Picture 1>, all staying where they are.
<Audio 1>: fully_copy - the whole soundtrack is kept exactly as recorded.

detailed_description:
The target video is an ordinary vertical 9:16 phone video recorded from {{POSISI_KAMERA}}, whose first frame is exactly the photograph <Picture 1>, with {{SIAPA_DAN_BENDA}} exactly where they are in it. The phone is held still, so the frame stays exactly the same from the first frame to the last frame. Everything moves naturally at real-life speed. {{NADA_WARNA_DAN_CUACA_DITULIS_SEBAGAI_BENDA}}.
[Shot 1] (0 to {{DETIK}} seconds) {{AKSI_PER_DETIK: e.g. At 0.6 seconds ...; From 1.0 seconds ...}}. {{TOKOH}} looks {{ARAH}}, away from the camera, until the last frame.

overall_soundscape:
Exactly the sound of <Audio 1>: {{BUNYI_RINGKAS}}.

non_diegetic_music:
N/A
<<<AKHIR>>>

<<<BERKAS templat/fr-wajah.txt>>>
subject_definitions:
<Picture 1> is the face of {{NAMA}}, a {{DESKRIPSI: e.g. young Indonesian man with brown skin, a lean Southeast Asian face, dark brown eyes, a thin moustache and short stubble, short messy black hair}}. {{BAJU_SINGKAT}}.
<Subject 1> is {{NAMA}}: face <Picture 1>.

summary:
[reference generation] A tight live-action shot of {{NAMA}}'s head and shoulders at {{TEMPAT}}.

retention_analysis:
<Subject 1>: fully_preserved - the exact face of <Picture 1>, real human proportions, a real person.

detailed_description:
Real live-action footage on a phone camera, {{CAHAYA_TEMPAT}}, true natural colours, fine sensor grain. The face is sharp and clearly defined in every frame: clear eyes, defined eyebrows, nose and lips, real skin with fine pores; the face always keeps the exact features of <Picture 1>, and the expression and mouth follow the original video.

overall_soundscape:
The original sound of the video.

non_diegetic_music:
None.
<<<AKHIR>>>

<<<BERKAS templat/edl.json>>>
[
 [0.00, 4.70, "pasca/c01-drone.mp4", 0.00],
 [4.70, 11.70, "pasca/c02-motor-fr.mp4", 0.10],
 [11.70, 15.20, "pasca/c03-nadia.mp4", 0.40],
 [15.20, 29.30, "pasca/b1-bangku.mp4", 0.00],
 [29.30, 43.00, "pasca/b2-bangku.mp4", 0.10],
 [43.00, 49.50, "pasca/c10-berdiri-fr.mp4", 0.20],
 [49.50, 55.40, "pasca/c11-helm.mp4", 0.20],
 [55.40, 60.20, "pasca/c12-drone.mp4", 2.50]
]
<<<AKHIR>>>

