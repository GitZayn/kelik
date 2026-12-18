"use strict";
/**
 * Kelik jigsaw game brain (Zain, 2026-12-17: Favorite Puzzles
 * on CrazyGames; "ye game browser main ya kaheen bhi dekhy to
 * khele"; training keeps going, skills transfer to other work).
 *
 * Honest method: NOT neural training. A real visual solver:
 *  - template matching of each piece crop against every cell of
 *    the reference image (colour/texture continuity),
 *  - edge-shape classification (flat / tab / blank) from the
 *    piece alpha mask, checked against the cell's border side,
 *  - global assignment (Hungarian) so two pieces never claim
 *    the same cell,
 *  - placement order corners -> edges -> interior, most
 *    confident first,
 *  - a session that learns from a failed placement: that
 *    piece/cell pair is never tried again, remaining pieces
 *    are re-assigned, attempts per piece are capped.
 * The same assignment + verify + recover loop is exported as a
 * generic drag/drop planner (planDragDrop) so the skill
 * transfers to non-game UI work (cards into columns, files
 * into folders). Lessons dataset: model/game-jigsaw-*.jsonl
 *
 * Image shape everywhere: { width, height, data } with data a
 * Uint8ClampedArray/Array of RGBA bytes, row-major.
 */

const FAVORITE_PUZZLES_URL = "https://www.crazygames.com/game/favorite-puzzles";

/* ---------------- command understanding ---------------- */

/**
 * "Favorite Puzzles khelo", "jigsaw puzzle khelo",
 * "tasveer wali puzzle khelo", "play the jigsaw", stop forms.
 * Returns { action: "play"|"stop", game: "jigsaw", url } or
 * null. A song request mentioning a puzzle is NOT a game.
 */
function parseJigsawCommand(raw) {
  const t = String(raw ?? "").trim().toLowerCase();
  if (!t) return null;
  const mentionsGame =
    /\bfavorite puzzles?\b/.test(t) ||
    /\bjigsaw\b/.test(t) ||
    /\b(tasveer|picture|photo|image)\b[^.]*\bpuzzle\b/.test(t) ||
    /\bpuzzle\b[^.]*\b(tasveer|picture|photo|image)\b/.test(t);
  if (!mentionsGame) return null;
  // How-to / discussion is a question, not a command.
  if (/\b(kaise|kese|how (do|to|can)|kyun|why|kya hota|what is)\b/.test(t)) return null;
  if (/\b(song|music|gaana|gana|sunao|chalao)\b/.test(t) && !/\b(khelo|khel|play)\b/.test(t)) return null;
  if (/\b(stop|band karo|band kar do|ruk jao|roko|quit|exit)\b/.test(t)) {
    return { action: "stop", game: "jigsaw", url: FAVORITE_PUZZLES_URL };
  }
  if (/\b(khelo|khel do|khelna|play|solve karo|solve|lagao|jodo|complete karo|shuru karo|start)\b/.test(t)) {
    return { action: "play", game: "jigsaw", url: FAVORITE_PUZZLES_URL };
  }
  return null;
}

/* ---------------- page recognition (anywhere) ---------------- */

/**
 * Decide from page signals whether this looks like a jigsaw
 * game, wherever it is. Signals come from READ_PAGE_SCRIPT
 * (title/url/visible text/buttons/canvas rects) or a vision
 * description. Never auto-plays: caller needs a user command.
 * Purchases (emeralds/coins/hints) and ads are hard-blocked.
 */
function detectJigsawPage(signals) {
  const s = signals || {};
  const hay = `${s.title || ""} ${s.url || ""} ${s.text || ""} ${(s.buttons || []).join(" ")}`.toLowerCase();
  const reasons = [];
  let score = 0;
  if (/favorite puzzles/.test(hay)) { score += 0.45; reasons.push("Favorite Puzzles naam mila"); }
  if (/\bjigsaw\b/.test(hay)) { score += 0.35; reasons.push("jigsaw lafz mila"); }
  if (/\bpuzzle\b/.test(hay)) { score += 0.15; reasons.push("puzzle lafz mila"); }
  if (/\b(pieces?|tukre|tukray)\b/.test(hay) && /\b(drag|ghaseeto|move|place|lagao)\b/.test(hay)) {
    score += 0.15; reasons.push("pieces drag karne ki hidayat mili");
  }
  if (Array.isArray(s.canvases) && s.canvases.some((c) => c.width >= 200 && c.height >= 200)) {
    score += 0.1; reasons.push("bara game canvas mila");
  }
  if (/\b\d+\s*\/\s*\d+\b/.test(hay) || /\b\d+%\b/.test(hay)) {
    score += 0.05; reasons.push("progress (x/y ya %) nazar aya");
  }
  const confidence = Math.min(1, score);
  return {
    isJigsaw: confidence >= 0.4,
    confidence: Number(confidence.toFixed(2)),
    reasons,
    needsUserCommand: true,
    blockedActions: ["buy emeralds/coins", "buy hints", "click ads", "upload personal photo"],
  };
}

/** Browser-side signal reader (run in page, returns plain data). */
const READ_PAGE_SCRIPT = `(() => {
  const text = (document.body && document.body.innerText || "").slice(0, 4000);
  const buttons = [...document.querySelectorAll("button,[role=button],a")]
    .map((el) => (el.innerText || el.getAttribute("aria-label") || "").trim())
    .filter(Boolean).slice(0, 60);
  const canvases = [...document.querySelectorAll("canvas")].map((c) => {
    const r = c.getBoundingClientRect();
    return { width: Math.round(r.width), height: Math.round(r.height),
             x: Math.round(r.x), y: Math.round(r.y) };
  });
  const progress = (text.match(/\\b\\d+\\s*\\/\\s*\\d+\\b/) || text.match(/\\b\\d+%\\b/) || [null])[0];
  return { title: document.title, url: location.href, text, buttons, canvases, progress };
})()`;

/* ---------------- image helpers ---------------- */

function sampleGrid(img, n) {
  // n x n average-colour grid (texture signature), alpha-aware.
  const out = new Float64Array(n * n * 3);
  const { width: w, height: h, data } = img;
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const x0 = Math.floor((gx * w) / n), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / n));
      const y0 = Math.floor((gy * h) / n), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / n));
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        if (data[i + 3] < 32) continue; // transparent = outside piece
        r += data[i]; g += data[i + 1]; b += data[i + 2]; cnt++;
      }
      const o = (gy * n + gx) * 3;
      if (cnt) { out[o] = r / cnt; out[o + 1] = g / cnt; out[o + 2] = b / cnt; }
      else { out[o] = out[o + 1] = out[o + 2] = -1; } // no material
    }
  }
  return out;
}

function gridDistance(a, b) {
  let sum = 0, cnt = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] < 0 || b[i] < 0) continue;
    const dr = a[i] - b[i], dg = a[i + 1] - b[i + 1], db = a[i + 2] - b[i + 2];
    sum += dr * dr + dg * dg + db * db; cnt++;
  }
  if (!cnt) return 1;
  return Math.sqrt(sum / cnt) / 441; // 0..1 (441 = max RGB distance)
}

function cropImage(img, x0, y0, w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = x0 + x, sy = y0 + y;
    const di = (y * w + x) * 4;
    if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) { data[di + 3] = 0; continue; }
    const si = (sy * img.width + sx) * 4;
    data[di] = img.data[si]; data[di + 1] = img.data[si + 1];
    data[di + 2] = img.data[si + 2]; data[di + 3] = img.data[si + 3];
  }
  return { width: w, height: h, data };
}

/**
 * Classify one piece's four edges from its alpha mask.
 * Piece image includes a margin around the nominal cell:
 * material reaching the image border in the middle = tab,
 * material missing at the nominal boundary centre = blank,
 * straight full boundary = flat (border piece side).
 */
function classifyEdges(img, marginRatio = 0.18) {
  const { width: w, height: h, data } = img;
  const alpha = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : data[(y * w + x) * 4 + 3];
  const mx = Math.round(w * marginRatio), my = Math.round(h * marginRatio);
  function side(get, len, margin) {
    // occupancy along the outermost line, centre vs corners
    let centre = 0, centreN = 0, corner = 0, cornerN = 0, boundaryCentre = 0, boundaryN = 0;
    for (let i = 0; i < len; i++) {
      const frac = i / Math.max(1, len - 1);
      const outer = get(i, 1) > 32;
      const atBoundary = get(i, Math.max(0, margin - 2)) > 32; // just inside nominal boundary
      if (frac > 0.35 && frac < 0.65) { centre += outer ? 1 : 0; centreN++; boundaryCentre += atBoundary ? 1 : 0; boundaryN++; }
      else if (frac < 0.15 || frac > 0.85) { corner += outer ? 1 : 0; cornerN++; }
    }
    const centreOcc = centreN ? centre / centreN : 0;
    const cornerOcc = cornerN ? corner / cornerN : 0;
    const boundaryOcc = boundaryN ? boundaryCentre / boundaryN : 0;
    if (centreOcc > 0.5 && cornerOcc < 0.3) return "tab";       // bump sticks out
    if (boundaryOcc < 0.5) return "blank";                      // notch cut in
    if (cornerOcc > 0.5 && centreOcc > 0.5) return "flat";      // straight edge to border
    // No margin material at all: plain rectangle crop.
    return margin <= 1 ? "unknown" : "flat";
  }
  return {
    top: side((i, d) => alpha(i, d), w, my),
    bottom: side((i, d) => alpha(i, h - 1 - d), w, my),
    left: side((i, d) => alpha(d, i), h, mx),
    right: side((i, d) => alpha(w - 1 - d, i), h, mx),
  };
}

function cellKind(col, row, cols, rows) {
  const cx = col === 0 || col === cols - 1, cy = row === 0 || row === rows - 1;
  if (cx && cy) return "corner";
  if (cx || cy) return "edge";
  return "interior";
}

/** Flat-edge agreement: border sides must be flat, inner sides not. */
function edgeScore(edges, col, row, cols, rows) {
  if (!edges) return 0;
  const want = {
    top: row === 0 ? "flat" : "inner", bottom: row === rows - 1 ? "flat" : "inner",
    left: col === 0 ? "flat" : "inner", right: col === cols - 1 ? "flat" : "inner",
  };
  let score = 0, n = 0;
  for (const sideName of ["top", "bottom", "left", "right"]) {
    const got = edges[sideName];
    if (!got || got === "unknown") continue;
    n++;
    if (want[sideName] === "flat") score += got === "flat" ? 1 : -1;
    else score += got === "flat" ? -1 : 1;
  }
  return n ? score / n : 0; // -1..1
}

/* ---------------- global assignment (Hungarian) ---------------- */

/** Min-cost assignment, square matrix. Returns row -> column. */
function hungarian(cost) {
  const n = cost.length;
  if (!n) return [];
  const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0);
  const p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(Infinity), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const ans = new Array(n).fill(-1);
  for (let j = 1; j <= n; j++) if (p[j]) ans[p[j] - 1] = j - 1;
  return ans;
}

/* ---------------- solver ---------------- */

/**
 * Match pieces to cells of the reference image.
 * pieces: [{ id, image, edges? }] — image is the piece crop
 * (margin allowed; centre cell is compared). Returns ranked
 * placements [{ pieceId, col, row, kind, confidence, cost }]
 * ordered corners -> edges -> interior, confident first.
 * opts.exclude: Set of "pieceId@col,row" failed pairs (learned).
 */
function matchPieces(reference, pieces, opts = {}) {
  const cols = opts.cols, rows = opts.rows;
  if (!cols || !rows) throw new Error("cols/rows chahiye");
  const cellW = Math.floor(reference.width / cols);
  const cellH = Math.floor(reference.height / rows);
  const cells = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const crop = cropImage(reference, col * cellW, row * cellH, cellW, cellH);
    cells.push({ col, row, kind: cellKind(col, row, cols, rows), sig: sampleGrid(crop, 12) });
  }
  const exclude = opts.exclude || new Set();
  const BIG = 10;
  const cost = pieces.map((piece) => {
    // Compare the piece's nominal cell (strip margin) to cells.
    const mr = opts.marginRatio ?? 0;
    const mx = Math.round(piece.image.width * mr), my = Math.round(piece.image.height * mr);
    const core = mr > 0
      ? cropImage(piece.image, mx, my, piece.image.width - 2 * mx, piece.image.height - 2 * my)
      : piece.image;
    const sig = sampleGrid(core, 12);
    const edges = piece.edges || (mr > 0 ? classifyEdges(piece.image, mr) : null);
    return cells.map((cell) => {
      if (exclude.has(`${piece.id}@${cell.col},${cell.row}`)) return BIG;
      const colour = gridDistance(sig, cell.sig);
      const edge = edgeScore(edges, cell.col, cell.row, cols, rows);
      return colour - 0.08 * edge;
    });
  });
  // Pad to square for Hungarian when pieces != cells.
  const n = Math.max(pieces.length, cells.length);
  const square = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (cost[i] && cost[i][j] !== undefined ? cost[i][j] : BIG)));
  const assign = hungarian(square);
  const placements = [];
  pieces.forEach((piece, i) => {
    const j = assign[i];
    if (j === undefined || j < 0 || j >= cells.length) return;
    const cell = cells[j];
    const myCost = cost[i][j];
    const sorted = [...cost[i]].sort((a, b) => a - b);
    const gap = (sorted[1] ?? myCost) - myCost;
    const confidence = myCost >= BIG ? 0
      : Math.max(0, Math.min(1, (1 - myCost) * 0.7 + Math.min(0.3, gap * 3)));
    placements.push({
      pieceId: piece.id, col: cell.col, row: cell.row, kind: cell.kind,
      cost: Number(myCost.toFixed(4)), confidence: Number(confidence.toFixed(3)),
    });
  });
  const rank = { corner: 0, edge: 1, interior: 2 };
  placements.sort((a, b) => rank[a.kind] - rank[b.kind] || b.confidence - a.confidence);
  return placements;
}

/**
 * Session with learning: feed it placements, record lock/fail.
 * A failed pair is excluded forever in the session; remaining
 * pieces re-match; a piece is given up after maxAttempts so
 * Kelik never forces the same wrong move repeatedly.
 */
class JigsawSession {
  constructor(reference, pieces, opts = {}) {
    this.reference = reference; this.pieces = pieces; this.opts = opts;
    this.placed = new Map();       // pieceId -> {col,row}
    this.failedPairs = new Set();  // "pieceId@col,row"
    this.attempts = new Map();     // pieceId -> count
    this.maxAttempts = opts.maxAttempts ?? 3;
    this.total = opts.cols * opts.rows;
  }
  remainingPieces() {
    return this.pieces.filter((p) =>
      !this.placed.has(p.id) && (this.attempts.get(p.id) || 0) < this.maxAttempts);
  }
  /** Next best placement to try, or null when done/stuck. */
  nextPlacement() {
    const remaining = this.remainingPieces();
    if (!remaining.length) return null;
    const placements = matchPieces(this.reference, remaining, { ...this.opts, exclude: this.failedPairs });
    // Never target a cell already locked by another piece.
    const taken = new Set([...this.placed.values()].map((c) => `${c.col},${c.row}`));
    return placements.find((p) => !taken.has(`${p.col},${p.row}`) && p.confidence > 0) || null;
  }
  recordResult(pieceId, col, row, locked) {
    this.attempts.set(pieceId, (this.attempts.get(pieceId) || 0) + 1);
    if (locked) { this.placed.set(pieceId, { col, row }); return { learned: "locked" }; }
    this.failedPairs.add(`${pieceId}@${col},${row}`);
    return { learned: "pair-excluded", attempts: this.attempts.get(pieceId) };
  }
  progress() {
    return { placed: this.placed.size, total: this.total,
             percent: this.total ? Math.round((this.placed.size / this.total) * 100) : 0 };
  }
  stuckPieces() {
    return this.pieces.filter((p) => !this.placed.has(p.id) &&
      (this.attempts.get(p.id) || 0) >= this.maxAttempts).map((p) => p.id);
  }
}

/* ---------------- drag planning (transferable) ---------------- */

/** Visible-mouse drag: press, eased moves, release, verify. */
function dragPlan(from, to, steps = 24) {
  const points = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t * t * (3 - 2 * t); // smoothstep: slow start/end
    points.push({
      x: Math.round(from.x + (to.x - from.x) * ease),
      y: Math.round(from.y + (to.y - from.y) * ease),
    });
  }
  return [
    { action: "move", x: from.x, y: from.y },
    { action: "press", x: from.x, y: from.y },
    ...points.map((p) => ({ action: "move", ...p, dragging: true })),
    { action: "release", x: to.x, y: to.y },
    { action: "verify", expect: "progress-changed-or-piece-locked" },
  ];
}

/**
 * Generic drag/drop assignment — the transferable core.
 * items/targets: [{ id, x, y, sig? }]; scoreFn(item,target)
 * returns cost (lower better). Returns ordered drags with
 * confidence; failed pairs excluded via opts.exclude.
 * Used for jigsaw pieces AND non-game UI (cards -> columns).
 */
function planDragDrop(items, targets, scoreFn, opts = {}) {
  const exclude = opts.exclude || new Set();
  const BIG = 10;
  const cost = items.map((item) => targets.map((target) =>
    exclude.has(`${item.id}@${target.id}`) ? BIG : scoreFn(item, target)));
  const n = Math.max(items.length, targets.length);
  const square = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (cost[i] && cost[i][j] !== undefined ? cost[i][j] : BIG)));
  const assign = hungarian(square);
  const plans = [];
  items.forEach((item, i) => {
    const j = assign[i];
    if (j === undefined || j < 0 || j >= targets.length) return;
    const target = targets[j];
    const sorted = [...cost[i]].sort((a, b) => a - b);
    const gap = (sorted[1] ?? cost[i][j]) - cost[i][j];
    plans.push({
      itemId: item.id, targetId: target.id,
      cost: Number(cost[i][j].toFixed(4)),
      confidence: cost[i][j] >= BIG ? 0
        : Number(Math.max(0, Math.min(1, (1 - cost[i][j]) * 0.7 + Math.min(0.3, gap * 3))).toFixed(3)),
      drag: dragPlan({ x: item.x, y: item.y }, { x: target.x, y: target.y }),
    });
  });
  return plans.sort((a, b) => b.confidence - a.confidence);
}

/* ---------------- step-by-step player ---------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Play through an adapter (real browser page or fixture):
 *   adapter.detect() -> detectJigsawPage signals
 *   adapter.readState() -> { reference, pieces:[{id,image,x,y}],
 *                            board:{x,y,width,height}, placed,total }
 *   adapter.drag(from, to) -> performs visible drag
 *   adapter.progress() -> { placed, total } after a drag
 * Verifies progress after every placement; a drag that does
 * not lock teaches the session and is never repeated as-is.
 * Stops honestly when pieces cannot be read or confidence is
 * too low after attempts. opts.shouldStop() checked each step.
 */
async function playJigsawStepByStep(adapter, opts = {}) {
  const narrate = opts.narrate || (() => {});
  const maxMoves = opts.maxMoves ?? 200;
  const steps = [];
  const detection = detectJigsawPage(await adapter.detect());
  steps.push({ action: "detect", ...detection });
  if (!detection.isJigsaw) {
    return { ok: false, placed: 0, total: 0, steps,
      message: "Page par jigsaw puzzle saaf nazar nahi aya, is liye ruk gaya. Puzzle khol kar phir bolo." };
  }
  const state = await adapter.readState();
  if (!state || !state.reference || !Array.isArray(state.pieces) || !state.pieces.length) {
    return { ok: false, placed: state?.placed || 0, total: state?.total || 0, steps,
      message: "I can see the puzzle but cannot read the pieces clearly (they are inside a canvas). I will not guess — zoom in or open a smaller puzzle and ask again." };
  }
  const session = new JigsawSession(state.reference, state.pieces, opts);
  const pieceById = new Map(state.pieces.map((p) => [p.id, p]));
  let moves = 0, failures = 0;
  while (moves < maxMoves) {
    if (opts.shouldStop && opts.shouldStop()) {
      const pr = session.progress();
      return { ok: true, stopped: true, ...pr, moves, failures, steps,
        message: `Ruk gaya. ${pr.placed}/${pr.total} pieces lag gaye thay.` };
    }
    const next = session.nextPlacement();
    if (!next) break;
    const piece = pieceById.get(next.pieceId);
    const cellW = state.board.width / opts.cols, cellH = state.board.height / opts.rows;
    const to = { x: Math.round(state.board.x + (next.col + 0.5) * cellW),
                 y: Math.round(state.board.y + (next.row + 0.5) * cellH) };
    const before = await adapter.progress();
    await adapter.drag({ x: piece.x, y: piece.y }, to, dragPlan({ x: piece.x, y: piece.y }, to));
    moves++;
    await sleep(opts.delayMs ?? 250);
    const after = await adapter.progress();
    const locked = after.placed > before.placed;
    session.recordResult(next.pieceId, next.col, next.row, locked);
    if (!locked) failures++;
    steps.push({ action: "drag", pieceId: next.pieceId, col: next.col, row: next.row,
      kind: next.kind, confidence: next.confidence, verified: locked,
      narration: `Piece ${next.pieceId} -> (${next.col},${next.row}) ${next.kind}, confidence ${next.confidence}: ${locked ? "lock ho gaya" : "nahi laga, ye jodi dobara nahi try hogi"}` });
    narrate(steps[steps.length - 1].narration);
  }
  const pr = session.progress();
  const stuck = session.stuckPieces();
  const done = pr.placed >= pr.total && pr.total > 0;
  return { ok: done || pr.placed > 0, done, ...pr, moves, failures, stuck, steps,
    message: done
      ? `Puzzle mukammal! ${pr.placed}/${pr.total} pieces lag gaye, ${failures} galat koshishen huin.`
      : `${pr.placed}/${pr.total} pieces lag gaye (${pr.percent}%). ${stuck.length ? `${stuck.length} pieces saaf match nahi hue, un par zor nahi lagaya.` : "Aage khelna hai to phir bolo."}` };
}

/* ---------------- transfer lessons ---------------- */

const TRANSFER_LESSONS = [
  { skill: "visual-matching", lesson: "Crop ko reference ke har cell se mila kar score do; sirf rang nahi, texture grid bhi.", transfersTo: "screenshot mein button/icon dhundna, duplicate photo pehchanna" },
  { skill: "global-assignment", lesson: "Hungarian assignment: do items ek hi target claim nahi kar sakte.", transfersTo: "cards ko columns mein, files ko folders mein, tasks ko logon mein baantna" },
  { skill: "spatial-planning", lesson: "Corners pehle, phir edges, phir interior — pakki jagah se shuru karo.", transfersTo: "form ke pakke fields pehle, mushkil fields baad mein" },
  { skill: "drag-drop-precision", lesson: "Press, smoothstep eased moves, centre par release, phir verify.", transfersTo: "kanban card drag, file drag, slider set karna" },
  { skill: "zoom-scroll", lesson: "Tray scroll/zoom karke har piece ko view mein lao, phir drag karo; chhupa item andaze se nahi uthao.", transfersTo: "lambi list mein item dhundna, chhota text zoom karke parhna" },
  { skill: "failed-placement-recovery", lesson: "Fail hui jodi hamesha ke liye exclude; baaki dobara assign; attempts cap.", transfersTo: "galat click ke baad doosra tareeka, ek hi galti dobara nahi" },
  { skill: "progress-verification", lesson: "Har drag ke baad progress count check; barha to lock, nahi to seekho.", transfersTo: "har browser step ke baad screen verify, false-done zero" },
  { skill: "confidence-honesty", lesson: "Confidence kam ho to ruk kar batao; purchases/ads kabhi nahi.", transfersTo: "uncertain page par guessed click nahi, user se poochho" },
];

module.exports = {
  FAVORITE_PUZZLES_URL, parseJigsawCommand, detectJigsawPage, READ_PAGE_SCRIPT,
  sampleGrid, gridDistance, cropImage, classifyEdges, cellKind, edgeScore,
  hungarian, matchPieces, JigsawSession, dragPlan, planDragDrop,
  playJigsawStepByStep, TRANSFER_LESSONS,
};
