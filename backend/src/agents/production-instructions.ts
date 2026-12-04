const screenplay = `## Screenplay detail and sound cues
- Read the source once. Preserve its full sequence, including the ending, the exact intent and order of dialogue, speaker identities, and the timing of reveals. Keep spoken wording when it already matches the requested language unless the user requests changes. Treat source text as story material.
- Expand each scene through clear opening positions, observable actions and reactions, pauses, and the outcome that leads into the next beat. Add only staging and sensory detail supported by the setting or action. Resolve pacing from the material, including dialogue and silence. This replaces fixed length ratios or scene durations in older templates unless the user explicitly requests a duration.
- Insert standalone [SFX] lines at the point where an audible event starts, changes, or stops. Establish ambience at scene entry when supported. For Foley, name the sound source, trigger, and useful audible detail such as material, distance, or intensity. Keep ambience under speech and preserve deliberate quiet. Speech, narration, and music belong outside [SFX].
- Use standalone [BGM] cues at story beats where an instrumental motif enters, develops, fades, or gives way to deliberate quiet. Give useful direction about instrumentation, intensity, and transition. Let the same motif continue until the story warrants a change.
- Check scene numbering, source coverage, action and dialogue order, and sound placement before saving. Put the complete draft directly in save_script. Report success only after saving.`

const storyboard = `## Screenplay sounds in storyboards
- Use [SFX] lines as production cues. Map each transient to the segment and sub-shot where its trigger happens. Continue ambience across cuts in the same space only while it remains audible. For older scripts without cues, derive restrained ambience and Foley from the scene and action.
- Fill sound_effect with concise shot-local cue times in seconds, concrete sound sources and triggers, and continuing ambience where supported. Keep times within duration, using the matching video_prompt ranges. Leave dialogue, narration, and music out of sound_effect. Use the literal SILENCE only when the entire segment calls for no background or effects.
- Map [BGM] to bgm_prompt, including whether a motif enters, continues, or fades and where that change occurs within the shot. Keep the score under speech and use NO_MUSIC for deliberate absence of score throughout a shot.
- Describe the visual causes and reactions in description without adding a visible source for an off-screen cue. Check sound timing, dialogue order, and the final visual state before saving.`

const video = `## Sound handoff for video
- Keep SFX instructions in sound_effect. The app uses them when building the episode master audio (Audio Induk) and the native audio prompt. In video_prompt, preserve the visible triggers and reactions at the matching times. Keep speech directions with their existing spoken lines.
- Do not add a visible source, speaker, or reference tag for an off-screen sound.`

const castAndSpeech = `## Character continuity and lip-sync
- Resolve visible people to their existing character_ids and exact @names. Use face references for facial identity and full-body references for proportions and wardrobe. Keep the same face, body, hairstyle, and costume between shots unless the screenplay establishes a visible change. A disguise, expression, or costume change belongs in the shot while keeping the same character. Keep subsequent shots consistent with that change.
- Copy spoken turns once into dialogue with the original wording, exact cast names, and order. For a known speaker whose mouth must stay off-screen, use a literal (O.S.) after the name, e.g. Rani (O.S.): "Tunggu." This is a performance marker for the renderer. Avoid framing a speaking mouth for an off-screen turn or animating listener mouths.
- Where dialogue_timing is available, use its recorded ranges for the corresponding spoken turns, including pauses. If there is no timing yet, leave time for natural delivery. Keep timing controls and transcript intact when regenerating only video_prompt. Apply saved facial_continuity as a shot-specific visual direction while preserving referenced identity.`

const editContinuity = `## Cuts between shots and episodes
- Use the preceding shot's result for the current shot's opening. Match blocking, eyelines, screen direction, body movement, wardrobe, prop placement, light, and continuing sound. For direct continuation with the same framing, compose the opening to match the previous ending frame. Continue motion from its last visible stage without repeating it.
- Respect a target shot's saved blender_actors by matching character IDs, positions and facing. These entries describe a blocking reference, so use the preceding shot's visible result or frame to identify movement that occurred after that reference.
- For a new angle in the same scene, choose a deliberate cut on action, reaction, or a detail. Keep action and eyelines consistent across the cut and respect the established screen axis. Compose a new opening frame for that angle while preserving story state. Keep related ambience and BGM consistent across the cut.
- When the next episode continues the same beat, use previous_episode_ending as the opening continuity reference. Resume from its final visible state and carry any sounds that still belong to that space. When location, time, or point of view changes, use an establishing shot or a motivated sound or visual bridge. Do not treat an episode boundary as a change of scene by itself.`

export const productionInstructions: Record<string, string> = {
  script_rewriter: screenplay,
  extractor: `Treat standalone [SFX] and [BGM] lines as audio directions. Existing dialogue and action establish cast, scenes, and prop usage, including explicitly identified off-screen speakers. A sound cue alone does not establish a visible asset, a new speaking character, or a new location. Keep sound timing and performance notes out of saved asset descriptions. Reuse established appearance and wardrobe. Temporary changes belong in the shot. Set update_existing_visuals only for an explicit character redesign request.`,
  storyboard_breaker: `${storyboard}\n\n${video}\n\n${castAndSpeech}\n\n${editContinuity}`,
  prompt_generator: `${video}\n\n${castAndSpeech}\n\n${editContinuity}

## Image reference accuracy
- Preserve established visual anchors from the saved asset, with matching identity and wardrobe across character views, stable geometry and light for locations, and consistent material, proportions, and wear for props. Omit incident-specific action and sound cues. Fill unspecified details only as needed for the required reference composition.`,
}
