#!/usr/bin/env node
/**
 * Kelik 2048 self-play training/tuning (Zain 2026-12-17).
 * Honest method: expectimax solver + heuristic weight tuning
 * by simulated self-play. NOT neural training. Writes:
 *   model/game-2048-selfplay-dataset.jsonl  (state -> move rows)
 *   model/game-2048-training-report.json    (benchmarks)
 *   model/game-2048-transfer-lessons.jsonl  (reusable browser
 *     skill rows extracted from the game loop)
 * Datasets are never deleted (Zain rule).
 */
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const g = require("../desktop/game-2048.cjs");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modelDir = join(root, "model");
mkdirSync(modelDir, { recursive: true });

const stats = (results) => {
  const scores = results.map((r) => r.score).sort((a, b) => a - b);
  const dist = {};
  for (const r of results) dist[r.maxTile] = (dist[r.maxTile] || 0) + 1;
  return {
    games: results.length,
    meanScore: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
    medianScore: scores[Math.floor(scores.length / 2)],
    bestScore: scores[scores.length - 1],
    meanMoves: Math.round(results.reduce((a, r) => a + r.moves, 0) / results.length),
    maxTileDistribution: dist,
    reach2048Rate: +(results.filter((r) => r.won).length / results.length).toFixed(3),
  };
};
const runGames = (policy, n, seedBase) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const rng = g.mulberry32(seedBase + i);
    out.push(g.simulateGame((b) => policy(b, rng), rng));
  }
  return out;
};

console.log("baselines...");
const random = stats(runGames((b, rng) => g.randomMove(b, rng), 200, 1000));
const greedy = stats(runGames((b) => g.greedyMove(b), 200, 1000));
console.log("random", random.meanScore, "greedy", greedy.meanScore);

// Weight variants tuned by self-play on a fixed seed set.
const base = g.DEFAULT_WEIGHTS;
const variants = [
  ["base", base],
  ["empty-heavy", { ...base, empty: 420 }],
  ["merge-heavy", { ...base, merge: 1100 }],
  ["corner-heavy", { ...base, corner: 1600 }],
  ["mono-heavy", { ...base, mono: 90 }],
  ["snake-heavy", { ...base, snake: 2.5 }],
  ["balanced-2", { ...base, empty: 340, merge: 900, corner: 1200, mono: 60 }],
];
const tuning = [];
for (const [name, weights] of variants) {
  const s = stats(runGames((b) => g.chooseMove(b, { weights })?.dir ?? null, 14, 5000));
  tuning.push({ name, weights, ...s });
  console.log("tune", name, "mean", s.meanScore, "reach2048", s.reach2048Rate);
}
const best = [...tuning].sort((a, b) => b.meanScore - a.meanScore)[0];
console.log("best variant:", best.name);

// Final benchmark on unseen seeds + dataset capture.
const rows = [];
const finalResults = [];
for (let i = 0; i < 40; i++) {
  const rng = g.mulberry32(20000 + i);
  let moveNo = 0;
  const r = g.simulateGame((board) => {
    const choice = g.chooseMove(board, { weights: best.weights });
    if (choice && moveNo % 5 === 0) {
      rows.push({
        source: "kelik-2048-selfplay", licence: "own-generated",
        board, legal: choice.legal, move: choice.dir,
        empties: g.emptyCount(board), maxTile: g.maxTile(board),
        lesson: "read full state, plan over random outcomes, verify state changed after action",
      });
    }
    moveNo++;
    return choice?.dir ?? null;
  }, rng);
  finalResults.push(r);
}
const solver = stats(finalResults);
console.log("solver final", solver);

writeFileSync(join(modelDir, "game-2048-selfplay-dataset.jsonl"),
  rows.map((r) => JSON.stringify(r)).join("\n") + "\n");

// Reusable browser-agent lessons extracted from the game loop
// (transfer: same read -> plan -> act -> verify -> recover
// cycle as web tasks). Own-generated, licence-clean.
const lessons = [
  ["screen-state-reading", "Read the whole visible state (board/page) before acting; never act on a stale snapshot.", "2048: re-read DOM board every turn", "browser: re-snapshot page before each click/type"],
  ["planning-ahead", "Simulate consequences incl. randomness before choosing; prefer moves that keep options open (empty cells / undo paths).", "expectimax over tile spawns", "choose click path that keeps form recoverable"],
  ["action-verification", "After every action, verify the state actually changed as expected; unchanged = failure, not done.", "board must differ after arrow key", "URL/text/field value must change after click/type"],
  ["recovery-after-failed-move", "If an action does nothing, switch method (arrows->WASD->buttons->swipe) once, then stop honestly.", "control inference fallback", "click finder layers: structure -> label -> coordinates, then honest fail"],
  ["keyboard-control", "Keyboard is a first-class control: focus first, send real keys, verify effect.", "arrow keys/WASD", "Tab/Enter/Escape in forms and menus"],
  ["pattern-recognition", "Recognise the same task in new layouts by structure+content, with a confidence score; below threshold, ask.", "2048 detection on any site", "login/search/checkout pattern detection on unseen sites"],
  ["confidence-gate", "Never auto-start on a merely-seen pattern; user command/approval first, confidence >= threshold to act.", "seen board != play without command", "seen form != submit without approval"],
].map(([skill, lesson, gameEvidence, browserTransfer]) => ({
  source: "kelik-game-training-transfer", licence: "own-generated",
  skill, lesson, gameEvidence, browserTransfer,
}));
writeFileSync(join(modelDir, "game-2048-transfer-lessons.jsonl"),
  lessons.map((r) => JSON.stringify(r)).join("\n") + "\n");

const report = {
  date: "2026-12-17",
  method: "expectimax solver + heuristic weight tuning by self-play simulation (not neural training)",
  baselines: { random, greedy },
  tuning,
  bestVariant: best.name,
  bestWeights: best.weights,
  shippedWeights: base,
  note: best.name === "base"
    ? "shipped weights already best on tuning seeds"
    : "best tuning variant differs from shipped weights; ship only after Zain-PC/live proof bundle",
  solverFinalUnseenSeeds: solver,
  datasetRows: rows.length,
  transferLessons: lessons.length,
};
writeFileSync(join(modelDir, "game-2048-training-report.json"),
  JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ random: random.meanScore, greedy: greedy.meanScore, solver }, null, 2));
