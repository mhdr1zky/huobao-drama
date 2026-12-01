# Status implementasi — 29 November 2026

Integrasi kini tersedia pada alur **Naskah → Aset → Audio → Video** dengan dua pilihan per episode:

- **Hemat: suara bersama video**: pilih gaya suara karakter (alami, hangat, berat, cerah, tenang, tegas) atau tulis arahan sendiri. Dialog, arahan suara, SFX, dan musik ikut dikirim pada permintaan video. Tidak memanggil ElevenLabs. Panggilan API di aplikasi dibatasi ke model bersuara yang sudah didukung adapter: Seedance 2.0, MiniMax H3, dan Wan 3.0. RunPod/ComfyUI tetap memakai mode terpisah; untuk generator eksternal gunakan PDF.
- **Audio terpisah / ElevenLabs**: simpan API key, lalu generate per shot atau antrekan shot yang belum memiliki audio. Voice ID dipilih otomatis dari suara akun saat menyiapkan audio dan disimpan per karakter agar konsisten antar-shot. Pemilihan mempertimbangkan label gender, bahasa, dan usia bila deskripsi karakter dan metadata suara tersedia. Pemetaan yang sudah tersimpan tetap digunakan. Unggah manual tetap tersedia. Shot hening dilewati; audio lama tidak diganti tanpa tindakan Buat Ulang. Penghentian antrekan berlaku setelah shot aktif selesai.

**PDF Produksi Video, HTML cetak, dan salinan teks AI** menyertakan mode audio dan daftar arahan suara karakter. Dalam mode hemat, prompt setiap shot berisi instruksi audio yang sama dengan permintaan API. Jangkar episode terakhir tetap disertakan.

Model ElevenLabs yang digunakan adalah **`eleven_v3`** melalui `POST /v1/text-to-dialogue`, sesuai [dokumentasi resmi](https://elevenlabs.io/docs/api-reference/text-to-dialogue/convert). Batas 2.000 karakter dan 10 suara per shot diperiksa sebelum generate. Penyebutan `eleven_v4` pada proposal awal di bawah merupakan asumsi lama, bukan konfigurasi implementasi.

API key hanya dikembalikan sebagai status `configured`; nilainya tidak dicetak dalam log request. `voice_id` dan `voice_direction` disimpan pada karakter agar dapat dipakai lintas episode proyek. Durasi audio dibaca dengan FFprobe; durasi shot diperpanjang bila perlu, tanpa memangkas ucapan. Video yang sudah ada perlu dirender ulang setelah audio berubah. Referensi audio dan arahan suara tidak menjamin lip-sync sempurna; hasil mengikuti kemampuan model video.

Endpoint baru:

- `GET/PUT /api/v1/settings/elevenlabs` — status dan penyimpanan key.
- `GET /api/v1/settings/elevenlabs/voices` — daftar suara akun dengan pagination.
- `PUT /api/v1/characters/:id/elevenlabs-voice` — Voice ID dan arahan suara karakter.
- `GET /api/v1/storyboards/:id/audio-plan` — validasi dialog sebelum generate.
- `POST /api/v1/storyboards/:id/generate-audio` — membuat audio, menyimpan ke shot dan memperbarui durasi.
- `PUT /api/v1/episodes/:id` menerima `audio_mode: native | separate`.

Pembuatan satu take episode lalu pemotongan otomatis dengan Scribe, serta pipeline SFX ElevenLabs terpisah, masih berupa usulan lanjutan. Versi ini memakai generate per shot atau antrekan per shot, sehingga pemetaan audio ke storyboard tidak memerlukan pemotongan otomatis.

---


# Plan Integrasi ElevenLabs — HuoBao Drama App

> Referensi utama: **DRAMA-AI.md** (OpikPun AI, v1.0, November 2026)
> Dibuat: 27 November 2026

---

## Gambaran Besar Alur Produksi Audio

```
script_content (episode)
       │
       ▼
[1] Prompt Ekstrak Dialog  ──► kirim ke AI Chat ──► JSON hasil
                                                           │
       ┌───────────────────────────────────────────────────┘
       ▼
[2] Import Hasil AI  ──► parse → simpan ke storyboard.dialogue per shot
       │
       ▼
[3] Generate Voice (ElevenLabs)
       ├─► (Opsi A) Per Shot — TTS satu kalimat → audio_url tiap shot
       └─► (Opsi B) Satu Take Episode → potong per shot via Scribe timestamps
                                                           │
       ┌───────────────────────────────────────────────────┘
       ▼
[4] Produksi Video  ──► shot audio + BGM + SFX → render MiniMax H3
```

---

## Fase 1 — Yang Sudah Ada (✅ Selesai)

| Fitur | Status | Lokasi |
|-------|--------|--------|
| Tab Produksi Audio | ✅ | `episode.vue` |
| Prompt Ekstrak Dialog dari `script_content` | ✅ | `copyExtractDialoguePrompt()` |
| Import Hasil AI (parser robust) | ✅ | `applyImportedDialogue()` |
| Reset Audio | ✅ | `resetAllAudio()` |
| Salin Prompt Final per shot | ✅ | `copyShotPromptFinal()` |
| Backend fieldMap untuk `dialogue` | ✅ | `storyboards.ts` PUT route |

---

## Fase 2 — Integrasi ElevenLabs (Rencana Implementasi)

### 2.1 Pengaturan API Key & Voice ID

**Prioritas: TINGGI** — prasyarat semua fitur generate audio

**Frontend — Settings Tab:**
- Tambah field `elevenlabs_api_key` di halaman pengaturan aplikasi
- Tambah `voice_id` per karakter di tab Karakter (atau di sidebar Produksi Audio)

**Backend:**
```
backend/src/routes/settings.ts   ← baru: GET/PUT /settings
backend/src/db/settings.ts       ← baru: tabel key-value settings
```

**Skema DB:**
```sql
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
-- Contoh rows:
-- ('elevenlabs_api_key', 'sk-...')
-- ('default_language',   'id')
```

**Skema Karakter (tambah kolom):**
```sql
ALTER TABLE characters ADD COLUMN voice_id TEXT;
ALTER TABLE characters ADD COLUMN voice_name TEXT;
```

> [!CAUTION]
> API key **tidak boleh** pernah dicetak ke log, dikirim ke frontend sebagai teks biasa, atau masuk ke version control.

---

### 2.2 Opsi A — Generate Audio Per Shot (Sederhana)

Cocok untuk testing satu kalimat atau shot tertentu saja.

**Alur:**
1. User klik tombol "🎙 Generate" di card shot
2. Frontend `POST /storyboards/:id/generate-audio`
3. Backend panggil ElevenLabs TTS (eleven_v4) dengan dialogue + emotion tags
4. Simpan audio ke storage lokal → update `storyboard.audio_url`

**Backend route baru:**
```typescript
// backend/src/routes/storyboards.ts
router.post('/:id/generate-audio', async (req, res) => {
  const { id } = req.params;
  const sb = await db.get('SELECT * FROM storyboards WHERE id = ?', id);

  // Ambil voice_id dari karakter
  const characters = await db.all(
    'SELECT * FROM characters WHERE episode_id = ?', sb.episode_id
  );

  // Format dialogue dengan emotion tags
  const inputs = parseDialogueToInputs(sb.dialogue, characters);

  // Panggil ElevenLabs TTS
  const audioBuffer = await callElevenLabsTTS({
    model_id: 'eleven_v4',
    language_code: 'id',
    settings: { stability: 0.0 },
    inputs
  });

  // Simpan audio
  const filename = `shot-${id}-${Date.now()}.mp3`;
  const audioPath = path.join('uploads', 'audio', filename);
  fs.writeFileSync(audioPath, audioBuffer);

  // Update DB
  await db.run(
    'UPDATE storyboards SET audio_url = ?, audio_name = ? WHERE id = ?',
    [`/uploads/audio/${filename}`, filename, id]
  );

  res.json({ success: true, audio_url: `/uploads/audio/${filename}` });
});
```

**Format `dialogue` → `inputs` (helper function):**
```javascript
// Contoh input dialogue:
// "Sun Jiao: [cold, quick] Nama?\nJiang Chen: [awkward] Jiang Chen..."

function parseDialogueToInputs(dialogue, characters) {
  return dialogue.split('\n')
    .filter(line => line.trim())
    .map(line => {
      const match = line.match(/^(.+?):\s*(\[.+?\])?\s*(.+)$/);
      if (!match) return null;
      const [, charName, tagStr, text] = match;
      const char = characters.find(c =>
        c.name.toLowerCase().includes(charName.toLowerCase().trim())
      );
      return {
        voice_id: char?.voice_id || 'default_voice_id',
        text: tagStr ? `${tagStr} ${text}` : text
      };
    })
    .filter(Boolean);
}
```

---

### 2.3 Opsi B — Generate Audio Satu Episode (Rekomendasi DRAMA-AI.md)

Ini pendekatan resmi dari DRAMA-AI.md: **satu take, semua dialog sekaligus**, lalu dipotong per shot menggunakan timestamp Scribe.

**Mengapa ini lebih baik:**
- ElevenLabs eleven_v4 (Text-to-Dialogue) menghasilkan dialog yang lebih natural ketika semua kalimat dibuat sekaligus
- Potongan dilakukan di titik hening antar-kata (bukan di batas segmen ElevenLabs yang bisa meleset ±1 detik)
- Menghasilkan `jam-induk.json` yang bisa dipakai untuk sync subtitle dan prompt render video

**Alur detail:**

```
[Klik "Generate Episode Audio"]
       │
       ▼
POST /episodes/:id/generate-voiceover
       │
       ├─ [1] Ambil semua storyboard.dialogue yang terisi
       ├─ [2] Build dialog.json (format eleven_v4 Text-to-Dialogue)
       ├─ [3] Panggil ElevenLabs TTS → take.mp3 (satu file semua dialog)
       ├─ [4] Panggil ElevenLabs Scribe → timestamps per kata
       ├─ [5] Potong take.mp3 per shot di titik hening antar-kata
       ├─ [6] Simpan tiap potongan → update storyboard.audio_url
       └─ [7] Simpan jam-induk.json → update episode.voice_audio_url
```

**Backend route baru:**
```typescript
// backend/src/routes/episodes.ts
router.post('/:id/generate-voiceover', async (req, res) => {
  const { id } = req.params;

  // 1. Ambil episode + storyboards + characters
  const episode = await db.get('SELECT * FROM episodes WHERE id = ?', id);
  const storyboards = await db.all(
    'SELECT * FROM storyboards WHERE episode_id = ? ORDER BY storyboard_number',
    id
  );
  const characters = await db.all(
    'SELECT * FROM characters WHERE episode_id = ?', id
  );

  // 2. Build dialog.json (hanya shot yang ada dialogue-nya)
  const shotsWithDialogue = storyboards.filter(sb => sb.dialogue?.trim());
  const dialogJson = buildDialogJson(shotsWithDialogue, characters);

  // 3. Panggil ElevenLabs eleven_v4 Text-to-Dialogue
  const takeBuffer = await callTextToDialogue(dialogJson);
  const takePath = path.join('uploads', 'audio', `ep${id}-take.mp3`);
  fs.writeFileSync(takePath, takeBuffer);

  // 4. Panggil Scribe untuk timestamps
  const scribeResult = await callScribe(takePath);

  // 5. Potong per shot di titik hening
  const cuts = findSilenceCuts(scribeResult, shotsWithDialogue, dialogJson);

  // 6. Update audio_url tiap storyboard
  for (const [shotId, audioPath] of cuts) {
    await db.run(
      'UPDATE storyboards SET audio_url = ?, audio_name = ? WHERE id = ?',
      [audioPath, path.basename(audioPath), shotId]
    );
  }

  // 7. Simpan jam-induk.json + update episode
  const jamIndukPath = path.join('uploads', 'audio', `ep${id}-jam-induk.json`);
  fs.writeFileSync(jamIndukPath, JSON.stringify(cuts.jamInduk, null, 1));
  await db.run(
    'UPDATE episodes SET voice_audio_url = ?, voice_audio_name = ? WHERE id = ?',
    [takePath, path.basename(takePath), id]
  );

  res.json({ success: true, cuts: cuts.length });
});
```

---

### 2.4 Format `dialog.json` (Standard DRAMA-AI.md)

```json
{
  "model_id": "eleven_v4",
  "language_code": "id",
  "settings": {
    "stability": 0.0
  },
  "audio_effects": {
    "environment": "street",
    "distance": 0.2,
    "send": 0.3
  },
  "inputs": [
    {
      "voice_id": "<voice_id_sun_jiao>",
      "text": "[cold, quick] Nama?"
    },
    {
      "voice_id": "<voice_id_jiang_chen>",
      "text": "[nervous, swallowing] Jiang Chen..."
    },
    {
      "voice_id": "<voice_id_sun_jiao>",
      "text": "[dismissive] Kenapa namamu terdengar sangat feminin?"
    }
  ]
}
```

**Aturan emotion tags (dari DRAMA-AI.md):**
- Gunakan tag bahasa Inggris, pendek: `[cold, quick]`, `[awkward, quiet]`, `[hurt, voice breaking slightly]`
- **Jangan** pakai tag teriak/proyeksi
- Tanpa tag → v4 membaca dengan nada ceria bawaannya (tidak cocok untuk drama)
- Tags harus diketik langsung di field `dialogue` storyboard, format: `Sun Jiao: [cold, quick] Nama?`

---

### 2.5 Potongan Audio Per Shot — Logika Utama

> [!IMPORTANT]
> Ini adalah bagian paling kritis. ElevenLabs `voice_segments` bisa meleset **0.1–1.1 detik** dari suara sebenarnya. Harus dipotong di **titik hening antar-kata**, bukan di batas segmen ElevenLabs.

**Referensi implementasi:** `alat/potong-dialog.py` dari DRAMA-AI.md

**Langkah logika:**
1. Jalankan Scribe (ElevenLabs speech-to-text) pada take.mp3 → dapat timestamps per kata
2. Selaraskan kata Scribe ke teks naskah per giliran (menggunakan SequenceMatcher)
3. Temukan titik potong di **tengah celah hening** antara kata terakhir giliran-i dan kata pertama giliran-i+1
4. Ukur level dB di titik potong → jika tidak hening (> -45 dB), GAGAL (jangan diam-diam pakai)
5. Potong file audio menggunakan ffmpeg

**Implementasi Node.js (backend):**
```typescript
// Gunakan child_process untuk memanggil ffmpeg
import { execSync } from 'child_process';

function cutAudioAtSilence(takePath: string, startSec: number, endSec: number, outputPath: string) {
  execSync(
    `ffmpeg -v error -y -ss ${startSec.toFixed(3)} -to ${endSec.toFixed(3)} ` +
    `-i "${takePath}" -ar 48000 -ac 2 "${outputPath}"`
  );
}
```

---

### 2.6 Ekspor `dialog.json` dari App (Tanpa Generate Langsung)

Sebagai **jembatan** sebelum fitur generate otomatis selesai diimplementasi, tambahkan tombol **"Ekspor dialog.json"** yang:

1. Mengambil semua `storyboard.dialogue` yang terisi
2. Matching ke karakter → `voice_id`
3. Menghasilkan file `dialog.json` siap kirim ke ElevenLabs (format DRAMA-AI.md)
4. User menjalankan `python3 alat/suara.py suara/dialog.json suara/take.mp3` sendiri
5. Hasil bisa di-import kembali via fitur "Import Take Audio"

**Ini memungkinkan workflow hybrid** — generate audio via script, lalu hasilnya dibawa masuk ke app.

---

## Fase 3 — Integrasi Penuh (Jangka Panjang)

### 3.1 Efek Suara (SFX) — Otomatis Saat Produksi Video

Sesuai keputusan sebelumnya, BGM & SFX dibuat **bersama dengan pembuatan video baru**, bukan di Produksi Audio.

**Route baru:** `POST /episodes/:id/generate-sfx`

```json
// efek.json format (DRAMA-AI.md §5)
{
  "panjang": 64.6,
  "dialog_gain_db": 0,
  "lapisan": [
    {
      "nama": "suasana-kota",
      "teks": "Busy city street ambiance, distant traffic, urban background noise",
      "dtk": 65,
      "loop": true,
      "mulai": 0,
      "target_db": -34,
      "fade_in": 1.0
    }
  ]
}
```

Panggil ElevenLabs Sound Effects v3 (`eleven_text_to_sound_v3`) per lapisan.

### 3.2 Perakitan Audio Episode Final

Setelah voiceover + SFX tersedia:
```
dialog-induk.wav + efek-saja.wav
       │
       ▼
kunci-<tokoh>.wav   → dipakai untuk render shot berdialog
kunci-efek.wav      → dipakai untuk render shot tanpa dialog
kunci-penuh.wav     → dipakai untuk render shot multishot
audio-episode.wav   → audio final episode
```

---

## Rencana Implementasi (Urutan)

```mermaid
flowchart TD
    A["✅ SELESAI: Produksi Audio Tab\nExtract Prompt, Import AI, Reset"] --> B
    B["🔧 Sprint 1\nSettings: ElevenLabs API Key\nKarakter: voice_id per tokoh"] --> C
    C["🔧 Sprint 2\nEkspor dialog.json\nImport Take Audio hasil script"] --> D
    D["🔧 Sprint 3\nGenerate Audio Per Shot\nPOST /storyboards/:id/generate-audio"] --> E
    E["🔧 Sprint 4\nGenerate Episode Audio\nPOST /episodes/:id/generate-voiceover\nScribe timestamps + potong per shot"] --> F
    F["🔧 Sprint 5\nSFX otomatis saat produksi video\nPOST /episodes/:id/generate-sfx\nAudio episode final"] --> G
    G["🎬 Produksi Video\nkunci audio + render MiniMax H3"]
```

---

## Checklist Implementasi Detail

### Sprint 1 — Pengaturan

- [ ] Buat tabel `settings` di SQLite
- [ ] `GET /settings` dan `PUT /settings` route
- [ ] Tambah kolom `voice_id`, `voice_name` ke tabel `characters`
- [ ] UI: halaman Settings → field ElevenLabs API Key (input type="password")
- [ ] UI: form karakter → tambah field Voice ID + tombol "Test Voice"
- [ ] API key tersimpan di DB, tidak pernah dikirim ke frontend setelah save (hanya status "configured: true/false")

### Sprint 2 — Ekspor/Import Hybrid

- [ ] Tombol "Ekspor dialog.json" di sidebar Produksi Audio
- [ ] `GET /episodes/:id/dialog-json` → download file dialog.json
- [ ] UI modal "Import Take Audio" — upload take.mp3 manual
- [ ] `POST /episodes/:id/import-take` → simpan sebagai `voice_audio_url`

### Sprint 3 — Generate Per Shot

- [ ] `POST /storyboards/:id/generate-audio` route
- [ ] Helper `parseDialogueToInputs()` — parse `dialogue` field ke format ElevenLabs inputs
- [ ] Helper `callElevenLabsTTS()` — panggil API eleven_v4
- [ ] Simpan audio ke `uploads/audio/shot-<id>-<ts>.mp3`
- [ ] Update `storyboard.audio_url` + `audio_name`
- [ ] UI: tombol "🎙 Generate" di tiap shot card

### Sprint 4 — Generate Episode (Full Pipeline)

- [ ] `POST /episodes/:id/generate-voiceover` route
- [ ] Helper `buildDialogJson()` — gabungkan semua shot dialogue
- [ ] Helper `callTextToDialogue()` — ElevenLabs TTS satu take
- [ ] Helper `callScribe()` — ElevenLabs speech-to-text timestamps
- [ ] Helper `findSilenceCuts()` — potong di hening antar-kata (port logika `potong-dialog.py`)
- [ ] Helper `cutAudioAtSilence()` — ffmpeg per segment
- [ ] Simpan `jam-induk.json` per episode
- [ ] UI: tombol "🎙 Generate Episode Audio" di toolbar Produksi Audio
- [ ] Progress indicator real-time (SSE atau polling status)

### Sprint 5 — SFX

- [ ] `POST /episodes/:id/generate-sfx` route
- [ ] Helper `callSoundEffects()` — ElevenLabs Sound Effects v3
- [ ] Builder `buildEfekJson()` dari data shot (deskripsi visual → teks efek)
- [ ] Perakitan audio final dengan ffmpeg

---

## Catatan Teknis Penting

> [!NOTE]
> ### Tentang ElevenLabs eleven_v4 Text-to-Dialogue
> - Endpoint: `POST https://api.elevenlabs.io/v1/text-to-dialogue?output_format=mp3_44100_128`
> - Header: `xi-api-key: <key>`, `Content-Type: application/json`
> - **Semua kalimat dalam SATU request** — ini bukan TTS biasa, tapi "dialogue" mode yang menghasilkan percakapan natural
> - `stability: 0.0` = lebih ekspresif (direkomendasikan untuk drama)

> [!NOTE]
> ### Tentang ElevenLabs Scribe
> - Endpoint: `POST https://api.elevenlabs.io/v1/speech-to-text`
> - Form-data: `model_id=scribe_v1`, `language_code=ind`, `timestamps_granularity=word`
> - Menghasilkan timestamps per kata → dipakai untuk mencari titik potong

> [!WARNING]
> ### Jangan Potong di `voice_segments`!
> ElevenLabs mengembalikan `voice_segments` di response TTS, tapi **titik batas segmen ini bisa meleset 0.1–1.1 detik** dari audio sebenarnya. Selalu gunakan Scribe timestamps dan potong di titik **hening antar-kata**.

> [!TIP]
> ### Emotion Tags Efektif
> Format yang terbukti dari DRAMA-AI.md:
> - `[cold, quick]` — kalimat dingin, cepat
> - `[awkward, quiet, forcing a polite smile]` — canggung, pelan, senyum paksa
> - `[hurt, voice breaking slightly]` — terluka, suara sedikit pecah
> - `[shouting from the back]` — teriak dari jauh
> - Tulis langsung di field `dialogue` storyboard: `Sun Jiao: [cold, quick] Nama?`

> [!IMPORTANT]
> ### Persyaratan ffmpeg
> Backend harus punya akses ke `ffmpeg` di PATH untuk:
> - Memotong audio per segment
> - Mengukur level dB (memastikan titik potong di hening)
> - Konversi format audio

---

## Struktur File Audio di Storage

```
uploads/
└── audio/
    ├── ep1-take.mp3              ← take mentah seluruh episode
    ├── ep1-jam-induk.json        ← timestamps per kata (dari Scribe)
    ├── ep1-dialog-sunjiao.wav    ← track per karakter (mute karakter lain)
    ├── ep1-dialog-jiangchen.wav  ← track per karakter
    ├── ep1-efek-saja.wav         ← efek suara tanpa dialog
    ├── ep1-kunci-penuh.wav       ← dialog + efek (untuk shot multishot)
    ├── ep1-audio-episode.wav     ← audio final episode
    └── shots/
        ├── shot-1-ep1.mp3        ← audio per shot (voice only)
        ├── shot-2-ep1.mp3
        └── ...
```
