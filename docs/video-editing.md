# Kelik video-editing decisions

Taught 2026-12-18 (Zain: "Effects wagera kese decide kary GA k
konsa Kahan match karega?" → "Sikhao esko").

## How Kelik decides where an effect goes

1. **Analyse scenes** — sampled frames (brightness, colour,
   motion, sharpness, faces, speech, audio energy) cluster into
   scenes, each classified: talking-head, action, scenery,
   product, dark, blurry, dead-air, general.
2. **Find beats** — music energy onsets give BPM and beat times;
   cuts snap to a nearby beat (within 0.25s).
3. **Match effects with scored reasons** — e.g. talking head +
   speech → captions (95%) and gentle punch-in, shake scored 10%
   and rejected; action → cut-on-beat/speed-ramp; scenery → slow
   zoom/pan; dark → brightness lift before any filter; dead air
   → trim. Only effects ≥55% are applied; otherwise a plain cut.
   Style adjusts choices: emotional/wedding = soft fades/glow,
   funny talking = pop captions, product = zoom + price text.
4. **Audio** — music ducks under speech; loudness target
   −14 LUFS (9:16) / −16 LUFS (16:9).
5. **Editor workflow** (CapCut or generic) — project → import →
   timeline → trim → effects → captions → audio → preview →
   export. Each stage clicks only an on-screen button whose
   label matches that stage; no match = re-observe/ask, never a
   blind click. Export needs user approval first.
6. **Preview verify** — duration, aspect, black frames, silence,
   loudness, captions, effects applied, cuts on beats. Failures
   become specific fix steps; no preview evidence = unverified.

API: `POST /api/video-editing/plan` with `{goal, frames,
audioSamples, buttons, stageIndex, preview}` returns the plan,
a plain explanation, the next editor step and preview verdict.

Honest limit: frame/audio signals must be sampled from the real
footage on the user's PC; decision logic is tested, real CapCut
UI proof happens on Zain's PC after the next installer.
