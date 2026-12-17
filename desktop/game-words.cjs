"use strict";
/**
 * Kelik Words of Wonders / letter-wheel crossword brain
 * (Zain, 2026-12-17: CrazyGames Words of Wonders link, in the
 * "train Kelik on browser games wherever seen" order).
 *
 * Honest method: NOT neural training. A constraint solver:
 *  - licence-clean common-English word list (assets/words-wow.txt,
 *    dwyl Unlicense + FrequencyWords MIT ordering; see
 *    assets/words-wow-ATTRIBUTION.md),
 *  - every word formable from the wheel letters (letter counts
 *    respected) is generated, then ranked by crossword fit
 *    (needed slot lengths + revealed-letter patterns first,
 *    common words before obscure ones),
 *  - session learning: accepted words update the revealed-letter
 *    constraints, rejected words are NEVER retried in the session.
 * The same constraint/ranking core transfers to non-game work
 * (pattern completion for search/form fields) — see
 * rankWordsForPattern and model/game-transfer-*.md.
 */
const fs = require("node:fs");
const path = require("node:path");

const WORDS_PATH = path.join(__dirname, "assets", "words-wow.txt");
let cachedWords = null;
let cachedRank = null;

// Kelik's own small additions: modern common words missing from the
// source lists (e.g. "website" is absent from dwyl words_alpha).
const OWN_WORDS = ["website", "online", "email", "internet", "computer", "mobile", "video", "photo", "game", "games", "player", "level", "score", "winner", "puzzle", "letter", "letters", "word", "words"];

function loadWords() {
  if (cachedWords) return cachedWords;
  let list = [];
  try {
    list = fs.readFileSync(WORDS_PATH, "utf8").split(/\r?\n/).map((w) => w.trim()).filter(Boolean);
  } catch { list = []; }
  for (const w of OWN_WORDS) if (!list.includes(w)) list.push(w);
  cachedWords = list;
  cachedRank = new Map(list.map((w, i) => [w, i]));
  for (const w of OWN_WORDS) if (cachedRank.get(w) > 6000) cachedRank.set(w, 6000);
  return list;
}
function wordRank(word) {
  loadWords();
  const r = cachedRank.get(String(word).toLowerCase());
  return r === undefined ? Number.MAX_SAFE_INTEGER : r;
}

function letterCounts(letters) {
  const counts = {};
  for (const ch of String(letters).toLowerCase()) {
    if (ch >= "a" && ch <= "z") counts[ch] = (counts[ch] || 0) + 1;
  }
  return counts;
}
/** Can `word` be built from the wheel letters, counts respected? */
function canForm(word, letters) {
  const have = letterCounts(letters);
  for (const ch of String(word).toLowerCase()) {
    if (!have[ch]) return false;
    have[ch]--;
  }
  return true;
}
/** Pattern like "w_n" / "w?n" / "w.n": _ ? . = unknown letter. */
function matchesPattern(word, pattern) {
  const w = String(word).toLowerCase();
  const p = String(pattern).toLowerCase();
  if (w.length !== p.length) return false;
  for (let i = 0; i < p.length; i++) {
    if (p[i] === "_" || p[i] === "?" || p[i] === ".") continue;
    if (w[i] !== p[i]) return false;
  }
  return true;
}

/**
 * Ranked candidate words for a wheel.
 * opts: { words, slots:[{len,pattern}], exclude:Set, limit }
 * Slot-fitting words (exact needed length + revealed pattern) rank
 * first; inside a group, common words first, longer before shorter
 * at similar frequency (long words fill the grid / use the wheel).
 */
function candidates(letters, opts = {}) {
  const words = opts.words || loadWords();
  const exclude = opts.exclude || new Set();
  const slots = (opts.slots || []).filter((s) => s && s.len >= 3);
  const maxLen = String(letters).replace(/[^a-z]/gi, "").length;
  const out = [];
  for (const word of words) {
    if (word.length < 3 || word.length > maxLen) continue;
    if (exclude.has(word)) continue;
    if (!canForm(word, letters)) continue;
    let fit = 0;
    for (const slot of slots) {
      if (slot.len !== word.length) continue;
      if (slot.pattern && matchesPattern(word, slot.pattern)) fit = Math.max(fit, 2);
      else if (!slot.pattern) fit = Math.max(fit, 1);
    }
    out.push({ word, fit, rank: wordRank(word) });
  }
  out.sort((a, b) =>
    b.fit - a.fit ||
    Math.floor(a.rank / 4000) - Math.floor(b.rank / 4000) ||
    b.word.length - a.word.length ||
    a.rank - b.rank);
  const limit = opts.limit || 200;
  return out.slice(0, limit).map((c) => c.word);
}

/**
 * One level session. Learns from feedback: accepted words are kept,
 * rejected words are never offered again, revealed slots constrain
 * the next guesses.
 */
function createSession(letters, opts = {}) {
  const tried = new Set();
  const accepted = [];
  const rejected = [];
  let slots = opts.slots || [];
  return {
    letters: String(letters).toLowerCase(),
    accepted, rejected,
    get triedCount() { return tried.size; },
    setSlots(next) { if (Array.isArray(next) && next.length) slots = next; },
    nextGuess() {
      const list = candidates(this.letters, { ...opts, slots, exclude: tried, limit: 1 });
      return list[0] || null;
    },
    peek(n = 10) {
      return candidates(this.letters, { ...opts, slots, exclude: tried, limit: n });
    },
    record(word, wasAccepted, revealedSlots) {
      const w = String(word).toLowerCase();
      tried.add(w);
      if (wasAccepted) { if (!accepted.includes(w)) accepted.push(w); }
      else if (!rejected.includes(w)) rejected.push(w);
      if (revealedSlots) this.setSlots(revealedSlots);
    },
  };
}

/** Assign distinct wheel-letter instances to a word -> drag points. */
function dragPathFor(word, letterPositions) {
  const used = new Set();
  const points = [];
  for (const ch of String(word).toLowerCase()) {
    const idx = letterPositions.findIndex((p, i) =>
      !used.has(i) && String(p.ch).toLowerCase() === ch);
    if (idx < 0) return null;
    used.add(idx);
    points.push({ x: letterPositions[idx].x, y: letterPositions[idx].y, ch });
  }
  return points;
}

/**
 * Command understanding (English + Roman Urdu). Returns
 * { action:"play"|"stop", game:"words-of-wonders" } or null.
 * Deliberately never matches music ("gaana chalao" etc.).
 */
function parseWordGameCommand(text) {
  const t = " " + String(text || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ") + " ";
  const mentionsGame =
    /words? of wonders|word game|lafzon wali game|lafz wali game|word wali game|letter game|crossword game/.test(t);
  if (!mentionsGame) return null;
  if (/\b(band|ruk|roko|stop|khatam)\b/.test(t)) return { action: "stop", game: "words-of-wonders" };
  if (/\b(khelo|khilao|khel|play|chalao|shuru|start)\b/.test(t)) {
    return { action: "play", game: "words-of-wonders" };
  }
  return null;
}

/**
 * Page-side detection (run in the page via evaluate). DOM-only and
 * honest: canvas games return low confidence with no letters, so
 * the caller stops instead of guessing. Finds single-letter
 * elements clustered like a wheel + crossword-ish cells.
 */
const DETECT_SCRIPT = `(() => {
  const title = (document.title || "") + " " + (document.body ? document.body.innerText.slice(0, 600) : "");
  const named = /words? of wonders|word connect|wordscapes|crossword/i.test(title);
  const els = [...document.querySelectorAll("div,span,button,li")];
  const singles = [];
  for (const el of els) {
    const txt = (el.textContent || "").trim();
    if (!/^[A-Za-z]$/.test(txt)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 18 || r.width > 130 || r.height < 18 || r.height > 130) continue;
    if (r.bottom < 0 || r.top > innerHeight) continue;
    singles.push({ ch: txt.toLowerCase(), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width });
  }
  // Wheel letters: a tight cluster of 3-8 similar-size singles.
  let wheel = [];
  if (singles.length >= 3) {
    const sorted = singles.slice().sort((a, b) => b.w - a.w);
    let bestScore = -Infinity;
    for (const seed of sorted) {
      // Wheel letters share one size and sit on a ring (similar
      // distance from their centroid). Filled crossword cells are
      // smaller single letters in rows; size + ring scoring keeps
      // them out (caught in fixture proof twice: after words
      // landed, detection mixed grid cells into the wheel).
      const cluster = singles.filter((s) =>
        Math.abs(s.w - seed.w) <= seed.w * 0.25 &&
        Math.hypot(s.x - seed.x, s.y - seed.y) < 300);
      if (cluster.length < 3 || cluster.length > 9) continue;
      const cx = cluster.reduce((a, s) => a + s.x, 0) / cluster.length;
      const cy = cluster.reduce((a, s) => a + s.y, 0) / cluster.length;
      const radii = cluster.map((s) => Math.hypot(s.x - cx, s.y - cy));
      const meanR = radii.reduce((a, r) => a + r, 0) / radii.length;
      const cv = meanR > 0
        ? Math.sqrt(radii.reduce((a, r) => a + (r - meanR) ** 2, 0) / radii.length) / meanR
        : 1;
      const score = cluster.length - cv * 12 + seed.w / 40;
      if (score > bestScore) { bestScore = score; wheel = cluster; }
    }
  }
  const canvases = [...document.querySelectorAll("canvas")].map((c) => ({ w: c.clientWidth, h: c.clientHeight }));
  const bigCanvas = canvases.some((c) => c.w > 280 && c.h > 280);
  const confidence = wheel.length >= 3 ? (named ? 0.95 : 0.8) : (named && bigCanvas ? 0.4 : 0);
  return {
    isWordGame: confidence >= 0.75,
    named, confidence,
    letters: wheel.map(({ ch, x, y }) => ({ ch, x, y })),
    canvasOnly: bigCanvas && wheel.length < 3,
    url: location.href, title: document.title,
  };
})()`;

/** Signature of visible game state, for accept/reject verification. */
function stateSignature(state) {
  if (!state) return "";
  return JSON.stringify({
    filled: state.filledCells ?? null,
    accepted: (state.acceptedWords || []).slice().sort(),
    level: state.level ?? null,
    complete: !!state.levelComplete,
    score: state.score ?? null,
  });
}

/**
 * Expand letter points into a safe drag path: travel via the wheel
 * centre between letters, otherwise a straight line between two
 * letters crosses (and selects) letters in between — caught in
 * fixture proof 2026-12-17, only the first word landed.
 */
function expandDragPath(points, letterPositions) {
  if (!points || points.length < 2) return points;
  const cx = letterPositions.reduce((a, p) => a + p.x, 0) / letterPositions.length;
  const cy = letterPositions.reduce((a, p) => a + p.y, 0) / letterPositions.length;
  const out = [points[0]];
  for (const p of points.slice(1)) {
    out.push({ x: cx, y: cy, ch: null });
    out.push(p);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Play step by step through an adapter:
 *   adapter.readState() -> { letters:[{ch,x,y}], slots, filledCells,
 *                            acceptedWords, level, levelComplete, score }
 *   adapter.drag(points) -> drags mouse through points in order
 * Verifies every attempt by state change; rejected words are never
 * retried; stops honestly when the board cannot be read.
 */
async function playWordsStepByStep(adapter, opts = {}) {
  const maxAttempts = opts.maxAttempts || 60;
  const delay = opts.moveDelayMs ?? 650;
  const narrate = opts.narrate || adapter.narrate || (() => {});
  const steps = [];
  let state = await adapter.readState().catch(() => null);
  if (!state || !Array.isArray(state.letters) || state.letters.length < 3) {
    return { ok: false, attempts: 0, accepted: [], rejected: [], steps,
      message: "Page par letter wheel saaf nahi parh saka, is liye koi word try nahi kiya. Game canvas mein hai to pehle level khula hona chahiye; phir bhi na parha jaye to main andaza nahi lagaunga." };
  }
  const letters = state.letters.map((l) => l.ch).join("");
  const session = createSession(letters, { slots: state.slots || [], words: opts.words });
  narrate(`Word game mil gaya — letters: ${letters.toUpperCase().split("").join(" ")}. Words bana raha hun.`);
  let attempts = 0;
  while (attempts < maxAttempts) {
    if (opts.shouldStop && opts.shouldStop()) {
      return { ok: true, stopped: true, attempts, accepted: session.accepted, rejected: session.rejected, steps,
        message: `Ruk gaya. ${session.accepted.length} word lagay: ${session.accepted.join(", ") || "koi nahi"}.` };
    }
    if (state.levelComplete) {
      return { ok: true, levelComplete: true, attempts, accepted: session.accepted, rejected: session.rejected, steps,
        message: `Level pura! ${session.accepted.length} word lagay: ${session.accepted.join(", ")}.` };
    }
    const guess = session.nextGuess();
    if (!guess) {
      return { ok: true, exhausted: true, attempts, accepted: session.accepted, rejected: session.rejected, steps,
        message: `Meri word list se aur word nahi ban raha. ${session.accepted.length} lagay (${session.accepted.join(", ") || "koi nahi"}), ${session.rejected.length} reject hue. Hint use karna hai to tum bolo, main khud gems/hint nahi kharidunga.` };
    }
    const points = dragPathFor(guess, state.letters);
    if (!points) { session.record(guess, false); continue; }
    const before = stateSignature(state);
    await adapter.drag(expandDragPath(points, state.letters));
    attempts++;
    await sleep(delay);
    const after = await adapter.readState().catch(() => null);
    const changed = after ? stateSignature(after) !== before : false;
    const acceptedNow = changed && (
      (after.acceptedWords || []).includes(guess) ||
      (after.filledCells ?? 0) > (state.filledCells ?? 0) ||
      after.levelComplete);
    session.record(guess, acceptedNow, after && after.slots);
    steps.push({ action: "drag-word", word: guess, verified: acceptedNow,
      narration: `${guess.toUpperCase()} — ${acceptedNow ? "lag gaya" : "nahi laga"}` });
    if (acceptedNow) narrate(`${guess.toUpperCase()} lag gaya.`);
    if (after && Array.isArray(after.letters) && after.letters.length >= 3) state = after;
    else if (!after) {
      return { ok: false, attempts, accepted: session.accepted, rejected: session.rejected, steps,
        message: `Game ki halat dobara nahi parh saka, ruk gaya. ${session.accepted.length} word lagay thay: ${session.accepted.join(", ") || "koi nahi"}.` };
    }
  }
  return { ok: true, attempts, accepted: session.accepted, rejected: session.rejected, steps,
    message: `${attempts} koshish ho gayi, ${session.accepted.length} word lagay: ${session.accepted.join(", ") || "koi nahi"}. Aage khelna hai to phir bolo.` };
}

/**
 * Transfer core (non-game): rank dictionary completions for a
 * partially-known pattern, e.g. a search box / form field where
 * some letters are known ("dri_ing" -> driving...). Same
 * constraint + common-first ranking as the game solver.
 */
function rankWordsForPattern(pattern, opts = {}) {
  const words = opts.words || loadWords();
  const out = [];
  for (const word of words) {
    if (matchesPattern(word, pattern)) out.push(word);
    if (out.length >= (opts.limit || 20)) break;
  }
  return out; // list is already frequency-ordered
}

module.exports = {
  loadWords, wordRank, letterCounts, canForm, matchesPattern,
  candidates, createSession, dragPathFor, expandDragPath, parseWordGameCommand,
  DETECT_SCRIPT, stateSignature, playWordsStepByStep,
  rankWordsForPattern, WORDS_PATH,
};
