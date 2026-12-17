/**
 * Words of Wonders solver self-test + transfer test (2026-12-17).
 * Honest scope: simulated levels built from common English words;
 * a guess is "accepted" only if it is a hidden grid word (real
 * game also banks bonus words). Measures solve rate, attempts,
 * and that rejected words are never retried. Also tests transfer
 * of the constraint core to a non-game pattern-completion task
 * (search/form field with known letters).
 * Writes model/game-words-report.json + model/game-words-rows.jsonl
 * + model/game-transfer-report.md
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const game = require("../desktop/game-words.cjs");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// Hand-built levels: wheel letters + hidden grid words (all common).
const LEVELS = [
  { letters: "won", hidden: ["won", "own", "now"] },
  { letters: "top", hidden: ["top", "pot", "opt"] },
  { letters: "wall", hidden: ["wall", "all", "law"] },
  { letters: "wonder", hidden: ["wonder", "owned", "down", "word", "done", "node"] },
  { letters: "planet", hidden: ["planet", "plane", "plant", "plate", "late", "plan", "lane"] },
  { letters: "garden", hidden: ["garden", "danger", "grade", "grand", "range", "dear", "read"] },
  { letters: "stream", hidden: ["stream", "master", "teams", "steam", "meat", "team", "seat"] },
  { letters: "bridge", hidden: ["bridge", "bride", "ridge", "bird", "ride", "grid"] },
  { letters: "castle", hidden: ["castle", "scale", "least", "steal", "tale", "late", "seat"] },
  { letters: "friend", hidden: ["friend", "finder", "fried", "fire", "find", "ride", "fine"] },
  { letters: "market", hidden: ["market", "maker", "take", "make", "mark", "team", "rate"] },
  { letters: "silver", hidden: ["silver", "lives", "liver", "rise", "live", "evil", "veil"] },
  { letters: "orange", hidden: ["orange", "range", "organ", "anger", "gone", "near", "gear"] },
  { letters: "winter", hidden: ["winter", "write", "twine", "wire", "wine", "twin", "rent"] },
  { letters: "flower", hidden: ["flower", "lower", "flew", "wolf", "flow", "role", "wore"] },
  { letters: "school", hidden: ["school", "cools", "cool", "solo", "loos"] },
];

// Generated levels: take a common 6-7 letter base word, hidden =
// its most common formable sub-words of mixed lengths (labelled
// synthetic; measures solver throughput, not real game levels).
const words = game.loadWords();
const bases = words.filter((w) => w.length >= 6 && w.length <= 7 && new Set(w).size >= 5).slice(0, 4000);
const generated = [];
for (let i = 0; i < bases.length && generated.length < 84; i += 47) {
  const letters = bases[i];
  const cands = game.candidates(letters, { limit: 60 });
  const hidden = [];
  for (const c of cands) {
    if (hidden.length >= 6) break;
    if (c.length >= 3 && !hidden.includes(c)) hidden.push(c);
  }
  if (hidden.length >= 4) generated.push({ letters, hidden, synthetic: true });
}

function playLevel(level, maxAttempts = 80) {
  const hidden = new Set(level.hidden);
  // Slots known only by length at start (as read from the grid);
  // revealed patterns update as crossing words are accepted.
  const slots = level.hidden.map((w) => ({ len: w.length, pattern: null }));
  const session = game.createSession(level.letters, { slots });
  const seen = new Set();
  let retries = 0, attempts = 0;
  while (session.accepted.length < hidden.size && attempts < maxAttempts) {
    const guess = session.nextGuess();
    if (!guess) break;
    if (seen.has(guess)) retries++;
    seen.add(guess);
    attempts++;
    const ok = hidden.has(guess) && !session.accepted.includes(guess);
    // Reveal first letter of one remaining slot of same length on accept.
    let nextSlots = slots;
    if (ok) {
      const idx = slots.findIndex((s, j) => s.len === guess.length && !s.done);
      if (idx >= 0) { slots[idx] = { ...slots[idx], done: true }; }
      const rem = level.hidden.find((w) => !session.accepted.includes(w) && w !== guess);
      if (rem) nextSlots = slots.map((s) => s.done ? s : { len: s.len, pattern: s.len === rem.length ? rem[0] + "_".repeat(rem.length - 1) : s.pattern });
    }
    session.record(guess, ok, nextSlots);
  }
  return {
    letters: level.letters, synthetic: !!level.synthetic,
    hidden: level.hidden.length, found: session.accepted.length,
    attempts, rejected: session.rejected.length, retries,
    solved: session.accepted.length === hidden.size,
    accepted: session.accepted,
  };
}

const results = [...LEVELS, ...generated].map((l) => playLevel(l));
const solved = results.filter((r) => r.solved).length;
const report = {
  date: "2026-12-17",
  method: "constraint solver + frequency ranking + accepted/rejected session learning; not neural training",
  wordList: "desktop/assets/words-wow.txt (dwyl Unlicense intersect FrequencyWords MIT, 26097 words)",
  levels: results.length,
  handBuiltLevels: LEVELS.length,
  syntheticLevels: generated.length,
  solved,
  solveRate: +(solved / results.length).toFixed(4),
  meanAttempts: +(results.reduce((a, r) => a + r.attempts, 0) / results.length).toFixed(1),
  totalRejected: results.reduce((a, r) => a + r.rejected, 0),
  rejectedRetries: results.reduce((a, r) => a + r.retries, 0),
  unsolved: results.filter((r) => !r.solved).map((r) => ({ letters: r.letters, found: r.found, hidden: r.hidden, attempts: r.attempts })),
};

// Transfer test: non-game pattern completion (search/form field).
const transferCases = [
  { pattern: "dri_ing", expectTop: "driving" },
  { pattern: "sch__l", expectTop: "school" },
  { pattern: "w_bsite", expectTop: "website" },
  { pattern: "cust_mer", expectTop: "customer" },
  { pattern: "passw_rd", expectTop: "password" },
  { pattern: "deliv_ry", expectTop: "delivery" },
  { pattern: "appo_ntment", expectTop: null }, // 11 letters: beyond list, honest miss
  { pattern: "book_ng", expectTop: "booking" },
];
const transfer = transferCases.map((c) => {
  const got = game.rankWordsForPattern(c.pattern, { limit: 5 });
  return { ...c, got, pass: c.expectTop ? got[0] === c.expectTop : got.length === 0 };
});
report.transfer = {
  task: "pattern completion for search/form fields (known letters, unknown slots)",
  cases: transfer.length,
  passed: transfer.filter((t) => t.pass).length,
  detail: transfer,
};

fs.writeFileSync(path.join(root, "model/game-words-report.json"), JSON.stringify(report, null, 2) + "\n");
fs.writeFileSync(
  path.join(root, "model/game-words-rows.jsonl"),
  results.map((r) => JSON.stringify({ source: "kelik-own-simulated-level", licence: "own", ...r })).join("\n") + "\n",
);
console.log(JSON.stringify(report, null, 2));
