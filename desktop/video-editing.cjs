"use strict";
/**
 * Video-editing decisions (Zain 2026-12-18: "Effects wagera kese
 * decide kary GA k konsa Kahan match karega?" -> "Sikhao esko").
 *
 * Kelik does not slap effects randomly. The taught workflow:
 *   1. ANALYSE the footage: sampled frames (brightness, colour,
 *      motion, sharpness, faces, speech, audio energy) cluster
 *      into scenes; each scene is classified (talking head,
 *      action, scenery, product, dark, blurry, dead air).
 *   2. BEATS: music energy onsets (music-beat tracker) give cut
 *      points; cuts snap to a beat when one is close.
 *   3. MATCH effects to scene + intent with a scored reason for
 *      every choice ("talking head + speech -> captions and a
 *      gentle punch-in, no flashy shake"). Low confidence =
 *      plain cut, never a guessed effect.
 *   4. EDITOR workflow (CapCut or generic): stage by stage
 *      (project -> import -> timeline -> trim -> effects ->
 *      captions -> audio -> preview -> export), choosing the
 *      on-screen button whose label matches the stage; no label
 *      match = re-observe/ask, never a blind click. Export is
 *      guarded (approval first).
 *   5. PREVIEW verify: duration, aspect, black frames, silence,
 *      loudness, captions, effects applied, cuts on beats.
 *      Failed checks become specific fix steps; no preview
 *      evidence = unverified, never claimed done.
 */
const { createBeatTracker } = require("./music-beat.cjs");

const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

function parseEditIntent(goal) {
  const t = norm(goal);
  const style = /sad|emotional|dukh|rona/.test(t) ? "emotional"
    : /funny|comedy|mazah|hansi/.test(t) ? "funny"
    : /product|shop|sell|bech|ad\b|advert/.test(t) ? "product"
    : /wedding|shadi/.test(t) ? "wedding"
    : /vlog|travel|safar/.test(t) ? "vlog"
    : /reel|short|tiktok/.test(t) ? "short-form" : "general";
  return {
    style,
    aspect: /9:16|reel|short|tiktok|vertical/.test(t) ? "9:16"
      : /1:1|square/.test(t) ? "1:1" : "16:9",
    captions: !/no captions|captions nahi|bina captions/.test(t),
    effects: !/no effects|effects nahi|simple cut|plain/.test(t),
    music: /music|song|gana|beat/.test(t),
    editor: /capcut/.test(t) ? "capcut" : "generic",
    export: /export|save kar|final video/.test(t),
  };
}

/** Classify one scene from its averaged frame signals. */
function classifyScene(s) {
  if (s.brightness < 0.18) return "dark";
  if (s.sharpness < 0.25) return "blurry";
  if (s.faces > 0 && s.speech > 0.35 && s.motion < 0.55) return "talking-head";
  if (s.motion < 0.12 && s.audioEnergy < 0.12 && s.speech < 0.1) return "dead-air";
  if (s.motion >= 0.6) return "action";
  if (s.faces === 0 && s.saturation >= 0.45 && s.motion < 0.45) return "scenery";
  if (s.faces === 0 && s.sharpness >= 0.6 && s.motion < 0.3) return "product";
  return "general";
}

/**
 * frames: [{t, brightness, saturation, motion, sharpness, faces,
 * speech, audioEnergy}] sampled over the clip. A new scene starts
 * when the visual signature jumps (brightness/colour/motion).
 */
function analyzeScenes(frames = []) {
  const samples = [...frames].sort((a, b) => a.t - b.t);
  if (!samples.length) return [];
  const scenes = [];
  let cur = [samples[0]];
  const sig = (f) => [clamp01(f.brightness), clamp01(f.saturation), clamp01(f.motion)];
  for (let i = 1; i < samples.length; i++) {
    const a = sig(samples[i - 1]), b = sig(samples[i]);
    const jump = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
      + (Number(samples[i].faces) !== Number(samples[i - 1].faces) ? 0.6 : 0)
      + Math.abs(clamp01(samples[i].speech) - clamp01(samples[i - 1].speech)) * 0.6;
    if (jump > 0.85) { scenes.push(cur); cur = [samples[i]]; } else cur.push(samples[i]);
  }
  scenes.push(cur);
  const avg = (arr, k) => arr.reduce((s, f) => s + (Number(f[k]) || 0), 0) / arr.length;
  return scenes.map((arr, i) => {
    const s = {
      index: i, start: arr[0].t,
      end: i + 1 < scenes.length ? scenes[i + 1][0].t : arr[arr.length - 1].t,
      brightness: avg(arr, "brightness"), saturation: avg(arr, "saturation"),
      motion: avg(arr, "motion"), sharpness: avg(arr, "sharpness"),
      faces: Math.max(...arr.map((f) => Number(f.faces) || 0)),
      speech: avg(arr, "speech"), audioEnergy: avg(arr, "audioEnergy"),
    };
    s.duration = Math.max(0, s.end - s.start);
    s.type = classifyScene(s);
    return s;
  });
}

/** audioSamples: [{t, energy}] -> {beats:[t], bpm, tempo} */
function detectBeats(audioSamples = []) {
  const tracker = createBeatTracker();
  const beats = [];
  let last = {};
  for (const s of [...audioSamples].sort((a, b) => a.t - b.t)) {
    last = tracker.push(Number(s.t) || 0, clamp01(s.energy));
    if (last.beat) beats.push(Number(s.t) || 0);
  }
  return { beats, bpm: last.bpm || null, tempo: last.tempo || "unknown" };
}

function nearestBeat(t, beats, window = 0.25) {
  let best = null, bestD = Infinity;
  for (const b of beats) { const d = Math.abs(b - t); if (d < bestD) { bestD = d; best = b; } }
  return best !== null && bestD <= window ? best : null;
}

/**
 * Effect matching: every effect carries score + reason. Only
 * effects scoring >= 55 are applied; below that the honest
 * choice is a plain cut (no guessed effect).
 */
function matchEffects(scene, intent, beatsInfo = {}) {
  const out = [];
  const add = (effect, score, reason) => out.push({ effect, score, reason });
  if (!intent.effects) return [{ effect: "plain-cut", score: 100, reason: "user asked for simple/plain edit" }];
  switch (scene.type) {
    case "talking-head":
      if (intent.captions) add("captions", 95, "speech on a face: captions carry the message, viewers watch muted");
      add("punch-in-zoom", 72, "talking head: gentle zoom on emphasis keeps attention without distraction");
      add("shake", 10, "shake on a talking face looks like a mistake");
      break;
    case "action":
      add("cut-on-beat", beatsInfo.beats && beatsInfo.beats.length ? 90 : 60,
        "high motion: cuts land on music beats so movement and sound hit together");
      add("speed-ramp", 68, "action scene: brief slow-down then speed-up emphasises the peak moment");
      if (beatsInfo.tempo === "fast") add("shake", 62, "fast tempo + action: short shake matches the energy");
      break;
    case "scenery":
      add("slow-zoom-pan", 85, "still scenery: slow zoom/pan adds life without hiding the view");
      add("colour-boost", 66, "colourful scenery: mild saturation lift, not a heavy filter");
      break;
    case "product":
      add("zoom-highlight", 88, "product shot: zoom to the product and hold so buyers see detail");
      add("price-text", intent.style === "product" ? 80 : 40, "selling intent: name/price text on the product scene");
      break;
    case "dark":
      add("brightness-lift", 92, "dark scene: lift brightness first; a filter on darkness stays dark");
      add("denoise", 64, "dark footage is noisy: denoise after brightness");
      break;
    case "blurry":
      add("sharpen-mild", 58, "blurry scene: mild sharpen only; heavy sharpen creates fake edges");
      add("trim-or-replace", 70, "blurry scene: better trimmed short or replaced than heavily filtered");
      break;
    case "dead-air":
      add("trim", 95, "no motion, no speech, no sound: dead air loses viewers, trim it");
      break;
    default:
      add("plain-cut", 60, "general scene: clean cut, no effect forced where none matches");
  }
  if (intent.style === "emotional") add("fade-transition", 78, "emotional style: soft fades, no hard flashy cuts");
  if (intent.style === "funny" && scene.type === "talking-head") add("pop-captions", 82, "funny talking scene: pop captions land the punchline");
  if (intent.style === "wedding") add("soft-glow", 74, "wedding style: soft glow + slow fades fit the mood");
  return out.sort((a, b) => b.score - a.score);
}

function transitionFor(prev, next, intent, beatsInfo) {
  if (!prev) return "none (opening)";
  if (intent.style === "emotional" || intent.style === "wedding") return "fade/dissolve (soft mood)";
  if (next.type === "action" && beatsInfo.beats && beatsInfo.beats.length) return "hard cut on beat (energy)";
  if (prev.type === "scenery" && next.type === "scenery") return "dissolve (same place, time passing)";
  if (prev.type === "talking-head" && next.type === "talking-head") return "jump cut (remove pause, keep pace)";
  return "hard cut (clean, default)";
}

/** Full edit plan from goal + sampled frames/audio. */
function buildEditPlan({ goal = "", frames = [], audioSamples = [], duration = null } = {}) {
  const intent = parseEditIntent(goal);
  const scenes = analyzeScenes(frames);
  const beatsInfo = detectBeats(audioSamples);
  const timeline = scenes.map((scene, i) => {
    const effects = matchEffects(scene, intent, beatsInfo).filter((e) => e.score >= 55);
    const snapped = i > 0 ? nearestBeat(scene.start, beatsInfo.beats) : null;
    return {
      scene: i, type: scene.type,
      start: snapped !== null ? snapped : scene.start,
      cutSnappedToBeat: snapped !== null,
      end: scene.end, duration: scene.duration,
      transitionIn: transitionFor(scenes[i - 1], scene, intent, beatsInfo),
      effects,
      trim: scene.type === "dead-air" && scene.duration > 1.5,
    };
  });
  const speechScenes = scenes.filter((s) => s.speech > 0.35).length;
  return {
    intent, scenes, beats: beatsInfo, timeline,
    audio: {
      duckMusicUnderSpeech: speechScenes > 0,
      loudnessTargetLufs: intent.aspect === "9:16" ? -14 : -16,
      reason: speechScenes > 0
        ? "speech present: music ducks under voice so words stay clear"
        : "no speech: music can carry the edit",
    },
    captions: intent.captions && speechScenes > 0,
    totalDuration: duration !== null ? duration
      : (scenes.length ? scenes[scenes.length - 1].end : 0),
    previewChecklist: ["duration matches plan", "aspect " + intent.aspect,
      "no long black frames", "no long silence",
      speechScenes > 0 && intent.captions ? "captions visible on speech" : "captions not required",
      "planned effects actually applied", "cuts land on beats where planned"],
  };
}

/* ---------------- editor workflow (CapCut / generic) ---------------- */
const STAGES = [
  { id: "project", labels: ["new project", "create project", "new", "create"], capcut: ["new project", "create project"] },
  { id: "import", labels: ["import", "add media", "upload", "media", "open file"], capcut: ["import", "media"] },
  { id: "timeline", labels: ["timeline", "add to timeline", "edit"], capcut: ["timeline"] },
  { id: "trim", labels: ["split", "trim", "cut"], capcut: ["split"] },
  { id: "effects", labels: ["effects", "transitions", "filters", "animation"], capcut: ["effects", "transitions"] },
  { id: "captions", labels: ["text", "captions", "subtitles", "auto captions"], capcut: ["text", "auto captions"] },
  { id: "audio", labels: ["audio", "music", "sound"], capcut: ["audio"] },
  { id: "preview", labels: ["preview", "play", "fullscreen preview"], capcut: ["preview", "play"] },
  { id: "export", labels: ["export", "share", "download", "render"], capcut: ["export"], guarded: true },
];

/**
 * Next editor step from stage + observed on-screen buttons.
 * Exact/known label match only; no match = ask/re-observe.
 */
function nextEditorStep({ editor = "generic", stageIndex = 0, buttons = [], approved = false } = {}) {
  if (stageIndex >= STAGES.length) return { action: "done", reason: "all editor stages complete" };
  const stage = STAGES[stageIndex];
  if (stage.guarded && !approved) {
    return { action: "ask", stage: stage.id, reason: "export/save is guarded: user approval first, then export" };
  }
  const wanted = editor === "capcut" ? [...stage.capcut, ...stage.labels] : stage.labels;
  const labels = buttons.map((b) => String((b && b.label) || b));
  for (const w of wanted) {
    const hit = labels.find((l) => norm(l) === w) || labels.find((l) => norm(l).includes(w));
    if (hit) return { action: "next", stage: stage.id, click: hit,
      reason: `stage "${stage.id}": on-screen "${hit}" matches; click it, then observe the next screen`,
      expectedEvidence: `editor shows the ${stage.id} stage` };
  }
  return { action: "ask", stage: stage.id,
    reason: `no on-screen button matches stage "${stage.id}" (${wanted.join("/")}); re-observe or ask, never blind-click` };
}

/**
 * Preview verification. preview: {duration, aspect, blackFramePct,
 * silencePct, loudnessLufs, captionsVisible, effectsApplied,
 * cutsOnBeat, cutsPlanned}. Missing preview = unverified.
 */
function verifyPreview(plan, preview) {
  if (!preview || typeof preview !== "object") {
    return { verified: false, pass: false, fixes: ["play the preview and observe it first; no preview evidence, not claiming the edit is right"] };
  }
  const fixes = [];
  const plannedEffects = plan.timeline.reduce((n, s) => n + s.effects.filter((e) => e.effect !== "plain-cut").length, 0);
  if (plan.totalDuration && preview.duration
      && Math.abs(preview.duration - plan.totalDuration) > Math.max(2, plan.totalDuration * 0.15)) {
    fixes.push(`duration ${preview.duration}s vs planned ${plan.totalDuration}s: check trims/exports range`);
  }
  if (preview.aspect && preview.aspect !== plan.intent.aspect) {
    fixes.push(`aspect ${preview.aspect} but goal needs ${plan.intent.aspect}: change project ratio before export`);
  }
  if (Number(preview.blackFramePct) > 5) fixes.push("long black frames in preview: find the gap on the timeline and close it");
  if (Number(preview.silencePct) > 10) fixes.push("long silence in preview: trim dead air or add music/voice");
  if (preview.loudnessLufs !== undefined
      && Math.abs(preview.loudnessLufs - plan.audio.loudnessTargetLufs) > 3) {
    fixes.push(`loudness ${preview.loudnessLufs} LUFS vs target ${plan.audio.loudnessTargetLufs}: adjust audio levels`);
  }
  if (plan.captions && preview.captionsVisible !== true) {
    fixes.push("speech scenes need captions but preview shows none: add auto captions and re-preview");
  }
  if (plannedEffects > 0 && Number(preview.effectsApplied || 0) < plannedEffects) {
    fixes.push(`only ${preview.effectsApplied || 0}/${plannedEffects} planned effects visible: apply the missing ones per scene plan`);
  }
  if (Number(preview.cutsPlanned) > 0 && Number(preview.cutsOnBeat || 0) < Number(preview.cutsPlanned) * 0.6) {
    fixes.push("most cuts miss the beat: nudge cut points to the nearest beat markers");
  }
  return { verified: true, pass: fixes.length === 0, fixes,
    evidence: fixes.length === 0 ? "preview matches plan: duration/aspect/audio/captions/effects checked" : "preview checked, fixes listed" };
}

/** Plain explanation of where each effect goes and why. */
function explainPlan(plan, lang = "ur") {
  const lines = plan.timeline.map((s) => {
    const fx = s.effects.map((e) => `${e.effect} (${e.score}%)`).join(", ") || "plain cut";
    return lang === "en"
      ? `Scene ${s.scene + 1} (${s.type}) at ${s.start}s: ${fx}. Transition: ${s.transitionIn}.`
      : `Scene ${s.scene + 1} (${s.type}) ${s.start}s par: ${fx}. Transition: ${s.transitionIn}.`;
  });
  return lines.join("\n");
}

module.exports = { parseEditIntent, analyzeScenes, classifyScene, detectBeats,
  matchEffects, transitionFor, buildEditPlan, nextEditorStep, verifyPreview,
  explainPlan, STAGES };
