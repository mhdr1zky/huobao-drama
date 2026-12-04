---
name: script-rewriter
description: Methodology and rules for rewriting a novel into a formatted script
---

# Script Rewriting Guide

## Fine gestures and dialogue

- Preserve the source speaker and order of every line. Put each turn on its own dialogue line and place physical actions before, between, or after the relevant lines in the order they happen.
- Describe important small gestures using visible limits: what moves, how far, how often, and when it returns to rest. Fit mouth gestures into a natural pause around speech. For a brief lip lick, the tip of the tongue touches the lower lip once and withdraws immediately; the jaw barely opens. Then the character speaks. Preserve the source intent and use only the detail needed to make it clear.

Write the gesture in the action paragraph and put the first spoken line after the gesture ends. Keep the listener's reaction separate from their next spoken turn.

## Rewriting Principles

1. **Preserve the core plot**: do not change the main storyline or character relationships
2. **Strengthen visual quality**: turn narrative prose into visualizable scene descriptions
3. **Dialogue-driven**: use dialogue to advance the plot and reduce narration
4. Build scene length around dialogue, movement, reactions, and pauses. A scene may be shorter or longer when the source calls for it.
5. **No camera language**: no shot sizes, angles, or camera moves — those belong to the storyboard-breakdown step

## Formatted-Script Format

```
## S01 | INT · Coffee Shop | Dusk

Dusk light pours through the floor-to-ceiling windows into the coffee shop; steam rises from coffee cups on the counter.

Xiaoming sits alone in a corner booth, head down over his phone, looking somewhat anxious.

The doorbell chimes as Xiaohong pushes the door open. She sees Xiaoming and walks over with a smile.

Xiaohong: (smiling) Have you been waiting long?
Xiaoming: (looking up) Not really, just got here.
```

### Format Rules

- `## S<number> | INT/EXT · Location | Time period` — scene heading
- Action description in natural paragraphs — no camera language of any kind
- `CharacterName: (state/expression) line content` — dialogue format

## Rewriting Steps

1. First call `read_episode_script` to read the original content
2. Analyze the content structure (the proportions of dialogue, narration, and inner monologue)
3. Rewrite the content yourself using the source already read; do not read the source again
4. Check the rewritten result and confirm it conforms to the formatted-script format
5. Call `save_script` to save the final result

- Define the opening positions and the important changes in action, reaction, or physical state. Preserve the order, speakers, and ending of the source. Add sensory detail only when supported by the source setting and action.
- Place a separate [SFX] line at the onset, change, or end of a sound. Give the source, trigger, and audible detail. Use ambience and Foley suitable for the scene and keep deliberate quiet. Exclude dialogue, narration, and music.

## Notes

- Inner monologue can be converted into character expressions/actions or voiceover
- Split long narrative passages into multiple short scenes
- Make sure every scene has a clear emotional turning point
- Keep each character's language style consistent
- Scene numbers increase consecutively (S01, S02, S03...)
- Time periods must be specific (dusk, late night, early morning) — do not write a vague "daytime"
