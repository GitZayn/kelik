"use strict";
/* Local music beat tracker (WebAudio energy onset -> BPM).
   No cloud, no song identification. Energy is a 0..1 bass-band level
   sampled by the UI; a beat is an onset above the recent average.
   BPM comes from the median interval between recent beats and is
   reported honestly as an estimate. Node + browser (window.MusicBeat). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.MusicBeat = api;
})(typeof window !== "undefined" ? window : null, function () {
  function createBeatTracker() {
    let history = [];      // {t, e}
    let beats = [];        // timestamps (s)
    let lastBeatAt = -10;
    let prevE = 0;
    return {
      /* push(tSeconds, energy0to1) -> {beat, bpm, energy, tempo} */
      push(t, energy) {
        const e = Math.max(0, Math.min(1, Number(energy) || 0));
        history.push({ t, e });
        history = history.filter((h) => t - h.t <= 1.2);
        const avg = history.reduce((s, h) => s + h.e, 0) / Math.max(1, history.length);
        let beat = false;
        if (e > 0.14 && e > avg * 1.16 && e >= prevE && t - lastBeatAt >= 0.26) {
          beat = true; lastBeatAt = t; beats.push(t);
          beats = beats.filter((b) => t - b <= 12);
        }
        let bpm = null;
        if (beats.length >= 4) {
          const intervals = [];
          for (let i = 1; i < beats.length; i++) intervals.push(beats[i] - beats[i - 1]);
          intervals.sort((a, b) => a - b);
          const median = intervals[Math.floor(intervals.length / 2)];
          if (median > 0.25 && median < 1.6) bpm = Math.round(60 / median);
        }
        prevE = e;
        const tempo = bpm === null ? "unknown" : bpm < 95 ? "slow" : bpm < 125 ? "medium" : "fast";
        return { beat, bpm, energy: e, tempo, beats: beats.length };
      },
      reset() { history = []; beats = []; lastBeatAt = -10; prevE = 0; },
    };
  }
  /* Dance style from tempo: slow sway/nod, fast step/clap/wave/bounce. */
  function danceStyle(bpm, energy) {
    if (bpm === null || bpm === undefined) return "sway";
    if (bpm < 95) return "slow-sway";
    if (bpm < 125) return "step-sway";
    return energy > 0.45 ? "fast-bounce" : "fast-step";
  }
  return { createBeatTracker, danceStyle };
});
