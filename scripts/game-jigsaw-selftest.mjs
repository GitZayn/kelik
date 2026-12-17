/**
 * Jigsaw self-test + transfer lessons (Zain 2026-12-17).
 * Multiple generated images x piece counts, pieces perturbed
 * (brightness/noise) so matching is not trivially exact.
 * Writes model/game-jigsaw-report.json + game-jigsaw-rows.jsonl
 * (own licence-clean rows; datasets are never deleted).
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const jigsaw = require("../desktop/game-jigsaw.cjs");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function rng(seed) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

function makeImage(kind, w, h, seed) {
  const rand = rng(seed);
  const data = new Uint8ClampedArray(w * h * 4);
  const blobs = Array.from({ length: 30 }, () => ({
    x: rand() * w, y: rand() * h, r: 12 + rand() * 46,
    c: [rand() * 255, rand() * 255, rand() * 255],
  }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let r, g, b;
    if (kind === "blobs") {
      r = (x / w) * 200; g = (y / h) * 200; b = 90;
      for (const bl of blobs) if (Math.hypot(x - bl.x, y - bl.y) < bl.r) { [r, g, b] = bl.c; }
    } else if (kind === "stripes") {
      const band = Math.floor((x + y) / 26) % 5;
      [r, g, b] = [[220, 60, 60], [240, 180, 40], [60, 190, 90], [50, 110, 220], [150, 70, 200]][band];
      if (Math.hypot(x - w * 0.7, y - h * 0.3) < 34) { r = 250; g = 245; b = 220; }
    } else { // skyline-ish blocks
      const colBand = Math.floor(x / 34);
      const top = h * (0.25 + 0.5 * ((colBand * 37 + seed) % 10) / 10);
      if (y < top) { r = 120 + (y / h) * 80; g = 180; b = 235; }
      else { r = 70 + (colBand % 4) * 35; g = 65; b = 80; if ((x % 17 < 7) && (y % 23 < 9)) { r = 250; g = 220; b = 120; } }
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}

function perturb(img, rand, brightness, noise) {
  const data = new Uint8ClampedArray(img.data);
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * brightness + (rand() - 0.5) * noise;
  }
  return { width: img.width, height: img.height, data };
}

const rows = [];
const runs = [];
for (const kind of ["blobs", "stripes", "skyline"]) {
  for (const [cols, rowsN] of [[3, 3], [4, 3], [5, 4], [6, 5], [8, 6]]) {
    const seed = kind.length * 100 + cols * 10 + rowsN;
    const ref = makeImage(kind, 320, 240, seed);
    const rand = rng(seed * 7);
    const cw = Math.floor(ref.width / cols), ch = Math.floor(ref.height / rowsN);
    const pieces = [];
    for (let row = 0; row < rowsN; row++) for (let col = 0; col < cols; col++) {
      pieces.push({
        id: `p-${col}-${row}`, trueCol: col, trueRow: row,
        image: perturb(jigsaw.cropImage(ref, col * cw, row * ch, cw, ch), rand, 0.96 + rand() * 0.08, 14),
        x: 0, y: 0,
      });
    }
    for (let i = pieces.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1)); [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
    }
    const session = new jigsaw.JigsawSession(ref, pieces, { cols, rows: rowsN });
    let attempts = 0, failures = 0, next;
    while ((next = session.nextPlacement()) && attempts < cols * rowsN * 3) {
      attempts++;
      const p = pieces.find((x) => x.id === next.pieceId);
      const locked = p.trueCol === next.col && p.trueRow === next.row;
      if (!locked) failures++;
      session.recordResult(next.pieceId, next.col, next.row, locked);
      rows.push({ type: "placement", image: kind, cols, rows: rowsN, piece: next.pieceId,
        col: next.col, row: next.row, kind: next.kind, confidence: next.confidence, locked });
    }
    const pr = session.progress();
    runs.push({ image: kind, cols, rows: rowsN, pieces: cols * rowsN,
      placed: pr.placed, attempts, failures,
      accuracy: Number((pr.placed / (cols * rowsN)).toFixed(3)) });
    console.log(`${kind} ${cols}x${rowsN}: placed ${pr.placed}/${cols * rowsN}, attempts ${attempts}, failures ${failures}`);
  }
}

// Transfer test: non-game drag/drop (cards -> columns).
const cards = [
  { id: "invoice-card", x: 10, y: 10, sig: [220, 40, 40] },
  { id: "photo-card", x: 10, y: 80, sig: [40, 200, 60] },
  { id: "music-card", x: 10, y: 150, sig: [40, 60, 220] },
  { id: "doc-card", x: 10, y: 220, sig: [230, 200, 60] },
];
const folders = [
  { id: "folder-music", x: 420, y: 150, sig: [45, 65, 215] },
  { id: "folder-docs", x: 420, y: 220, sig: [225, 195, 65] },
  { id: "folder-invoices", x: 420, y: 10, sig: [215, 45, 45] },
  { id: "folder-photos", x: 420, y: 80, sig: [45, 195, 65] },
];
const plans = jigsaw.planDragDrop(cards, folders, (a, b) =>
  Math.hypot(a.sig[0] - b.sig[0], a.sig[1] - b.sig[1], a.sig[2] - b.sig[2]) / 441);
const expected = { "invoice-card": "folder-invoices", "photo-card": "folder-photos",
  "music-card": "folder-music", "doc-card": "folder-docs" };
const transferCorrect = plans.filter((p) => expected[p.itemId] === p.targetId).length;
console.log(`transfer cards->folders: ${transferCorrect}/${cards.length}`);
for (const lesson of jigsaw.TRANSFER_LESSONS) rows.push({ type: "transfer-lesson", ...lesson });
rows.push({ type: "transfer-test", task: "cards-to-folders", correct: transferCorrect, total: cards.length });

const totalPieces = runs.reduce((a, r) => a + r.pieces, 0);
const totalPlaced = runs.reduce((a, r) => a + r.placed, 0);
const report = {
  date: "2026-12-17",
  game: "Favorite Puzzles (jigsaw) — solver self-test",
  method: "template matching + edge shape + Hungarian assignment + corners/edges/interior + failed-pair learning; not neural training",
  runs,
  totals: { pieces: totalPieces, placed: totalPlaced,
    accuracy: Number((totalPlaced / totalPieces).toFixed(3)),
    attempts: runs.reduce((a, r) => a + r.attempts, 0),
    failures: runs.reduce((a, r) => a + r.failures, 0) },
  transfer: { task: "cards-to-folders (non-game drag/drop)", correct: transferCorrect, total: cards.length,
    lessons: jigsaw.TRANSFER_LESSONS },
  limits: [
    "Fixture pieces are rectangular crops with brightness/noise perturbation; real Favorite Puzzles pieces have tab/blank shapes, rotation option and canvas rendering.",
    "Live CrazyGames pieces live inside a game canvas/iframe; desktop shell cannot yet extract piece crops, so in-app play detects and stops honestly instead of blind dragging.",
    "Game skill does not prove general intelligence; transfer is tested only on the drag/drop assignment task above.",
  ],
};
fs.writeFileSync(path.join(root, "model/game-jigsaw-report.json"), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(root, "model/game-jigsaw-rows.jsonl"),
  rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`TOTAL placed ${totalPlaced}/${totalPieces} accuracy ${report.totals.accuracy}`);
console.log("wrote model/game-jigsaw-report.json + model/game-jigsaw-rows.jsonl");
