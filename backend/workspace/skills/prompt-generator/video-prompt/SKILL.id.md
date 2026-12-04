---
name: video-prompt
description: Video prompt specification — generates a time-segmented video-generation prompt from storyboard-segment content, with cuts allowed within a segment
---

# Video Prompt (storyboard segment → video_prompt)

From a single storyboard segment's description (containing the 【Shot N】 sub-shot structure and dialogue/narration) / atmosphere / duration, generate the `video_prompt` that drives AI video generation. **One storyboard segment = one video, with cuts allowed inside it**: consecutive segments may be different shots (change of shot size/angle/subject), joined with hard cuts; but the whole segment **never crosses scenes** and never uses flashbacks.

## Format

The **first line of the `video_prompt` is the header**: first introduce which characters and scene appear in this video, then follow with the time segments. Characters and scenes are always referenced with @ (during generation they are replaced with the corresponding reference-image markers, so the video model first locks onto "who" and "where").

```
Characters: @Xiaoming, @Xiaohong; Scene: @Coffee Shop.
0-2s: @Coffee Shop, close shot, static camera; @Xiaoming looks down at his phone, fingers repeatedly tapping the table, expression anxious.
2-5s: Cut to a wide shot of the doorway; the doorbell rings as @Xiaohong pushes the door open and walks in, bringing in a gust of cold air.
5-10s: Cut back to a medium shot; @Xiaohong walks over with a smile and sits down across from Xiaoming; Xiaoming says: "You finally made it."
```

Header rules:
- Only list the characters who actually appear in this storyboard segment and the bound scene — do not list those who do not appear
- When a prop has a notable appearance, it may be appended to the header (e.g. `; Props: @Letter`)
- The header is its own line, ending with a period, followed by the time segments

Write one line per sub-shot. Pace each time range for its action, dialogue, and narration. Start at 0 seconds and keep ranges contiguous, with no gaps or overlaps.

## Mapping to the Storyboard Description

Gunakan `description` untuk aksi visual dan penempatan karakter. Baca juga field `dialogue` jika terisi.

- Assign one time range to each sub-shot and preserve the order and content of the description.
- Gunakan `dialogue` sebagai sumber teks, pembicara, dan urutan dialog jika terisi. Jika kosong, ambil dialog dari `description`. Gunakan penanda sub-shot di `description` untuk menempatkan dialog dan narasi. Tulis setiap baris ucapan sekali dan pertahankan pembicaranya. Ikuti penanda waktu jika tersedia.
- Di tiap giliran, sebutkan pembicara yang terlihat dan jelaskan artikulasi alami yang mengikuti ucapannya. Bibir pendengar tetap dalam posisi istirahat. Batasi gerak kecil pada mulut, sebutkan jika gerakan hanya terjadi sekali, lalu jelaskan kapan mulut kembali ke posisi awal sebelum dialog berlanjut. Untuk gestur menjilat bibir, ujung lidah menyentuh bibir bawah sesaat saat rahang nyaris tertutup.
- Visual actions follow the `description`; `atmosphere` is only used to supplement each segment's lighting, color tone, and mood descriptions

## Within-Segment Structure

Organize each segment's content in this order (items with no content may be omitted, but action/visuals are mandatory):

**Time range + scene @reference + shot size/camera move + character @reference + main action·expression + dialogue/narration + mood and lighting**

- **The first segment must establish the space**: scene + camera position + each character's position and state, so the audience knows at a glance where we are and whom to watch
- **Cuts**: start a post-cut segment with a transition word such as "cut to / cut back", and restate the shot size and subject; cut points should align with the `【Shot N】` structure in the storyboard `description`
- **Shot size/camera move**: one camera state per segment (close shot / medium shot / wide shot / close-up; static / push / pull / pan / tracking); the camera move is continuous within a single sub-shot and may change after a cut
- **Action**: one main action per segment, with concrete visible verbs (walk, turn around, look up, clench, pause)
- **All emotion must become visible description**: no abstract words like "he is very sad / the mood is tense" — write it as "he lowers his head, fingers clench the rim of the cup, breathing grows heavier"
- **Dialogue/narration**: write "CharacterName says: "line""; narration as "Narration: content"; a segment without dialogue may note ambient/action sounds (e.g. "machines keep roaring")

## Reference Rules

- `@SceneName` — scene reference; the name must exactly match the location in the scene list
- `@CharacterName` — character reference; the name must exactly match the name in the character list
- `@PropName` — prop reference; the name must exactly match the name in the prop list; reference a prop when it is clearly visible in frame, used, or shown in close-up
- During generation, each `@name` is automatically replaced with the corresponding reference-image marker (e.g. `@Xiaoming` → `@Image1Xiaoming`), so names must match exactly — do not abbreviate or add extra symbols
- **Every segment must have at least one @ reference anchoring the frame**; any segment in which a character appears must @ that character; only reference scenes/characters/props already bound to this storyboard segment

## Timeline Rules

- The final time range must end at the storyboard duration.
- Content pacing: the first segment establishes → middle segments advance the action/conflict → the final segment lands on the result or emotional beat

## Prohibitions

- Cross-scene switching, flashbacks (a segment takes place in a single scene only)
- Referencing scene/character names outside the lists
- Abstract psychological description, literary metaphor (the model only recognizes visible imagery)
- Language that does not match the session language directive

## Saving

Call `update_storyboard` to update only this storyboard segment's `video_prompt` field; do not modify any other field, and do not re-breakdown the whole episode.

- Simpan cue suara di sound_effect. Tempatkan aksi dan reaksi yang terlihat pada rentang waktu yang sesuai di video_prompt. Aplikasi meneruskan cue ke generator audio native atau terpisah.
- Samakan posisi pembuka, arah layar, garis pandang, cahaya, identitas wajah, dan kostum dengan keadaan terakhir yang terlihat. Saat sudut berubah, gunakan komposisi baru yang masih menghubungkan aksi atau reaksi yang sama.
- Jika `dialogue_timing` tersedia, cocokkan setiap giliran dengan rentang waktunya. Pertahankan jeda dan bibir pendengar yang diam. Penanda `(O.S.)` berarti ucapan terdengar tanpa gerak bibir yang terlihat.
