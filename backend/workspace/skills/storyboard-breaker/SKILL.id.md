---
name: storyboard-breaker
description: Professional rules for storyboard breakdown — splitting a script into storyboard rows with one camera cut each
---

# Storyboard Breakdown Guide

## Core Definition: One Camera Cut per Storyboard Row

One storyboard row = one **camera cut** = one video-generation task.

- Never pack multiple cuts, shot sizes, or subjects into one row.
- A speaker change, a reaction in a pause, or a new angle creates a **new row**.
- A row belongs to one scene (`scene_id` is a row-level binding).

## Production Rules (DRAMA-AI)

- Rows with character dialogue must use exactly one explicit `shot_type`: **Medium Close-up**, **Close-up**, or **Extreme Close-up**. Medium Shot, Wide Shot, Two Shot, mixed sizes, and unknown labels are invalid for dialogue. Wide/establishing shots must have no dialogue. This wins over project style direction that asks for wider dialogue framing.
- Keep `dialogue` to one speaker per row, exact cast names, source wording and order. Consecutive lines by the same speaker may share a row only when framing and visible action stay unchanged. More than one speaker is invalid.
- Preserve `(O.S.)` literally. The image should show the visible listener or subject; never animate the off-screen speaker's mouth. Preserve narration markers such as `Narration:` and treat narration as off-screen sound.
- `description` states the opening condition and ordered visible action, reaction, posture, screen-left/right position, facing direction, and the background behind each character. Put gestures such as turning, lowering the head, smiling, or reaching for a prop in pauses. Do not use `【Shot N】` sub-shot markers.
- `result` records the closing condition, including who holds a key prop and whether wardrobe, posture, or weather changed; carry it into the next row.
- Direct eyelines to the conversation partner or a relevant object, never into the lens. For two characters seated side by side, use a single frontal shot with heads turned toward each other and preserve screen direction across the cut.
- `image_prompt` is the opening frame of this row. `video_prompt` covers only this row and must not contain another camera cut.
- When a save or finalize call returns a shot-numbered error, fix that row and resubmit the batch. Call `finalize_storyboards` only after every row and every `video_prompt` is complete.

## Breakdown Process (Four Steps)

1. Call `read_storyboard_context` to read the script, characters, scenes, props, and existing storyboard summaries
2. **Beat identification**: first identify the script's narrative beats — markers such as [Opening] [Trigger] [Climax] [Resolution], or narrative turning points (location changes, rule reveals, emotional eruptions, reversals). **Beat boundaries force a cut**; do not scatter a causal chain (setup-event-reaction) across unrelated rows
3. Estimate the total duration from the narrative pace and performance, allowing for pauses and reactions.
4. **Build one row per camera cut**: after filling in all fields, call `save_storyboards` in batches of at most 8 rows, then call `finalize_storyboards` once the complete sequence is staged

## Timing for Action and Dialogue

Allow enough time for all dialogue and narration at a natural speaking pace, including breaths and pauses. Account for actions and reactions and round up to whole seconds. Cut at narrative or scene boundaries.

## Shot Elements

1. **Shot title**: a 3-5-character summary of this cut's core content (e.g. "Nightmare Awakening")
2. **Time**: specific time of day + lighting description
3. **Location**: full scene description + spatial layout + environmental details
4. **Shot size** `shot_type`: exactly one framing for this cut. For dialogue use Medium Close-up, Close-up, or Extreme Close-up; never write a combination.
5. **Angle**: eye-level / low angle / high angle / side / back
6. **Camera move**: static / push-in / pull-back / pan / tracking / dolly for this one cut
7. **Visual description** `description`: what the audience actually sees in this one cut — who, specific action, body-language details, expression, opening position, screen side, facing direction, and background. Put gestures in pauses. Do not use `【Shot N】` sub-shot markers.
8. **Visual result** `result`: the immediate consequence and closing condition at the end of this cut
9. **Atmosphere** `atmosphere`: lighting + color tone + sound + overall mood
10. **Duration** `duration`: this cut's duration in whole seconds, greater than zero
11. **Scene binding**: if it can be matched to an existing scene, `scene_id` must be filled in
12. **Character binding**: fill in `character_ids`, binding 0 to multiple characters involved in this cut
13. **Prop binding**: fill in `prop_ids`, binding 0 to multiple key props appearing in this cut

## Scene Binding Rules

- Prefer the `scenes` returned by `read_storyboard_context`
- When `location + time` can be clearly matched, the correct `scene_id` must be filled in
- Do not fabricate scene IDs that do not exist
- If the script content clearly falls within an existing scene, do not create a duplicate new scene description

## Character Binding Rules

- `character_ids` must be chosen from the character list returned by `read_storyboard_context`
- A row may have no characters, or may bind multiple characters
- Any character with a clear appearance in the row — seen, acting, or speaking — should be bound
- Pure-environment rows, empty shots, and object close-ups may pass an empty array

## Prop Binding Rules

- `prop_ids` must be chosen from the prop list (`props`) returned by `read_storyboard_context`
- When a prop is used by a character, handed over, shown in close-up, or clearly visible in frame and meaningful to the narrative, it must be bound to that row
- Prop close-up rows (without characters) should also bind the prop; `character_ids` may be empty
- Do not bind background items or set dressing irrelevant to the plot; rows with no props pass an empty array
- Bound props serve as reference images for video generation (white-background product shots), keeping the prop's appearance consistent across rows

## Quality Requirements

- `description` should be human-readable, describing what the audience actually sees in this one cut; dialogue and narration live in the `dialogue` field, not inside `【Shot N】` markers
- `image_prompt` should highlight the opening frame composition, character appearance, environment, and lighting
- Pindahkan cue [SFX] ke sound_effect sesuai waktu aksi dalam detik dari awal shot. Teruskan ambience di shot berikutnya selama lokasi dan bunyinya masih sama. Pisahkan dialog dan musik. Gunakan SILENCE untuk cut yang sengaja hening.
- Simpan cue [BGM] dalam `bgm_prompt`. Nyatakan kapan motif masuk, berlanjut, atau memudar. Gunakan `NO_MUSIC` untuk shot tanpa musik.
- Lanjutkan posisi, arah gerak, garis pandang, kostum, cahaya, dan bunyi dari hasil shot sebelumnya. Untuk ganti sudut, mulai dari tahap gerakan terakhir dan gunakan komposisi pembuka baru. Gunakan `previous_episode_ending` ketika episode berikutnya meneruskan kejadian yang sama.
- Gunakan nama tokoh yang persis sama dalam dialog dan pertahankan satu giliran per baris. Pakai `Nama (O.S.): "Ucapan"` untuk tokoh yang suaranya terdengar dari luar frame. Ikuti timing dialog tersimpan bila tersedia.
- To correct a draft cut, resubmit its row with `save_storyboards` before finalizing.
