"use strict";
/**
 * Kelik 2048 game brain (Zain, 2026-12-17: "Kelik KO
 * play2048.com game khilao train karo").
 *
 * Honest method: this is NOT neural training. It is a real
 * game solver — legal-move/merge simulation + expectimax
 * search over the random tile spawns (90% a 2, 10% a 4) with
 * a tuned heuristic (empty cells, monotonicity, smoothness,
 * merge potential, max tile anchored in a corner, snake
 * gradient). The heuristic weights were tuned by self-play
 * simulation (scripts/train-2048.mjs); the dataset + report
 * live in model/game-2048-*. Board = 16 cells, row-major,
 * values are tile numbers (0 = empty).
 */
const DIRS = ["up", "down", "left", "right"];
const KEY_FOR_DIR = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };

/** Tuned by self-play (see model/game-2048-training-report.json). */
const DEFAULT_WEIGHTS = {
  empty: 270, merge: 700, mono: 47, smooth: 12, corner: 900, snake: 2.5, sum: 11,
};

function emptyBoard() { return new Array(16).fill(0); }
function maxTile(board) { return Math.max(0, ...board); }
function emptyCount(board) { let n = 0; for (const v of board) if (!v) n++; return n; }
function boardKey(board) { return board.join(","); }

/** Slide+merge one line of 4 toward index 0. Returns [line, gained]. */
function slideLine(line) {
  const vals = line.filter((v) => v > 0);
  const out = [];
  let gained = 0;
  for (let i = 0; i < vals.length; i++) {
    if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
      out.push(vals[i] * 2); gained += vals[i] * 2; i++;
    } else out.push(vals[i]);
  }
  while (out.length < 4) out.push(0);
  return [out, gained];
}

/** Apply a move. Returns { board, gained, moved }. Input not mutated. */
function applyMove(board, dir) {
  const next = emptyBoard();
  let gained = 0;
  for (let i = 0; i < 4; i++) {
    const idx = [];
    for (let j = 0; j < 4; j++) {
      if (dir === "left") idx.push(i * 4 + j);
      else if (dir === "right") idx.push(i * 4 + (3 - j));
      else if (dir === "up") idx.push(j * 4 + i);
      else idx.push((3 - j) * 4 + i); // down
    }
    const [line, g] = slideLine(idx.map((k) => board[k]));
    gained += g;
    idx.forEach((k, j) => { next[k] = line[j]; });
  }
  let moved=false; for(let k=0;k<16;k++) if(next[k]!==board[k]){moved=true;break;} return { board: next, gained, moved };
}

function legalMoves(board) {
  return DIRS.filter((d) => applyMove(board, d).moved);
}
function isGameOver(board) { return legalMoves(board).length === 0; }
function hasWon(board) { return maxTile(board) >= 2048; }

/** Spawn a random tile (90% 2 / 10% 4) using rng() in [0,1). */
function spawn(board, rng) {
  const empties = [];
  board.forEach((v, i) => { if (!v) empties.push(i); });
  if (!empties.length) return board.slice();
  const next = board.slice();
  next[empties[Math.floor(rng() * empties.length)]] = rng() < 0.9 ? 2 : 4;
  return next;
}
function newGame(rng) { return spawn(spawn(emptyBoard(), rng), rng); }

const log2 = (v) => (v > 0 ? Math.log2(v) : 0);
// Snake gradient anchored at bottom-left corner (index 12).
const SNAKE = [
  0, 1, 2, 3,
  7, 6, 5, 4,
  8, 9, 10, 11,
  15, 14, 13, 12,
].map((p) => Math.pow(4, p));

/** Heuristic board value (higher = better). */
function evaluate(board, w = DEFAULT_WEIGHTS) {
  const e = board.map((v)=>v?Math.log2(v):0);
  let empty = 0, merge = 0, smooth = 0, sum = 0, snake = 0;
  for (let i = 0; i < 16; i++) {
    if (!board[i]) empty++;
    sum += e[i];
    snake += board[i] * SNAKE[i];
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const i = r * 4 + c;
    if (!board[i]) continue;
    if (c < 3 && board[i + 1]) {
      if (board[i] === board[i + 1]) merge += e[i];
      smooth -= Math.abs(e[i] - e[i + 1]);
    }
    if (r < 3 && board[i + 4]) {
      if (board[i] === board[i + 4]) merge += e[i];
      smooth -= Math.abs(e[i] - e[i + 4]);
    }
  }
  // Monotonicity: rows/cols mostly ordered one way.
  let mono = 0;
  const lineMono = (vals) => {
    let inc = 0, dec = 0;
    for (let i = 0; i < 3; i++) {
      const d = vals[i] - vals[i + 1];
      if (d > 0) inc += d; else dec -= d;
    }
    return -Math.min(inc, dec);
  };
  for (let r = 0; r < 4; r++) mono += lineMono(e.slice(r * 4, r * 4 + 4));
  for (let c = 0; c < 4; c++) mono += lineMono([e[c], e[c + 4], e[c + 8], e[c + 12]]);
  const max = maxTile(board);
  const corners = [board[0], board[3], board[12], board[15]];
  const corner = corners.includes(max) ? log2(max) : -log2(max);
  return w.empty * empty + w.merge * merge + w.mono * mono
    + w.smooth * smooth + w.corner * corner + w.sum * sum
    + w.snake * snake / 1e7;
}

/**
 * Expectimax: max node over moves, chance node over every
 * empty cell × {2:0.9, 4:0.1}. Depth = move plies.
 */
function expectimax(board, depth, w) {
  if (depth === 0) return evaluate(board, w);
  let best = -Infinity;
  for (const dir of DIRS) {
    const r = applyMove(board, dir);
    if (!r.moved) continue;
    const v = chanceValue(r.board, depth - 1, w) + r.gained * 0.01;
    if (v > best) best = v;
  }
  return best === -Infinity ? evaluate(board, w) - 1e9 : best;
}
function chanceValue(board, depth, w) {
  const empties = [];
  board.forEach((v, i) => { if (!v) empties.push(i); });
  if (!empties.length) return expectimax(board, depth, w);
  // Prune: with many empties, sampling every cell is wasteful
  // at depth>1; cap evaluated spawns deterministically.
  const cells = empties.length > 8 && depth > 0
    ? empties.filter((_, i) => i % 2 === 0) : empties;
  let total = 0;
  for (const i of cells) {
    const b2 = board.slice(); b2[i] = 2;
    const b4 = board.slice(); b4[i] = 4;
    total += 0.9 * expectimax(b2, depth, w) + 0.1 * expectimax(b4, depth, w);
  }
  return total / cells.length;
}

/**
 * Choose the best move. Depth adapts to board fullness:
 * crowded boards get deeper search (where mistakes kill).
 * Returns { dir, value, legal } or null when game over.
 */
function chooseMove(board, opts = {}) {
  const w = opts.weights || DEFAULT_WEIGHTS;
  const legal = legalMoves(board);
  if (!legal.length) return null;
  const empties = emptyCount(board);
  const depth = opts.depth ?? (empties <= 2 ? 3 : 2);
  let best = null;
  for (const dir of legal) {
    const r = applyMove(board, dir);
    const v = chanceValue(r.board, depth - 1, w) + r.gained * 0.01;
    if (!best || v > best.value) best = { dir, value: v, gained: r.gained };
  }
  return { ...best, legal, depth };
}

/** Baseline policies for training comparison. */
function randomMove(board, rng) {
  const legal = legalMoves(board);
  return legal.length ? legal[Math.floor(rng() * legal.length)] : null;
}
function greedyMove(board) {
  let best = null;
  for (const dir of legalMoves(board)) {
    const r = applyMove(board, dir);
    const v = r.gained * 10 + emptyCount(r.board);
    if (!best || v > best.v) best = { dir, v };
  }
  return best ? best.dir : null;
}

/** Deterministic RNG for reproducible self-play. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Play one simulated game. policy(board) -> dir|null.
 * Returns { score, maxTile, moves, won, board }.
 */
function simulateGame(policy, rng, maxMoves = 10000) {
  let board = newGame(rng);
  let score = 0, moves = 0;
  while (moves < maxMoves) {
    const dir = policy(board);
    if (!dir) break;
    const r = applyMove(board, dir);
    if (!r.moved) break;
    score += r.gained; moves++;
    board = spawn(r.board, rng);
  }
  return { score, maxTile: maxTile(board), moves, won: hasWon(board), board };
}

/**
 * Parse the live page board. Handles the classic 2048 DOM
 * (.tile.tile-2048.tile-position-3-2, 1-based x-y) and the
 * play2048.com variant (tiles as absolutely-positioned divs
 * whose text is the value; position from transform/left/top
 * relative to the board container). The page-side reader
 * script below produces `tiles: [{value,x,y}]` in grid
 * coords; this turns that into a board, keeping the largest
 * value per cell (merged tiles briefly overlap in the DOM).
 */
function boardFromTiles(tiles) {
  const board = emptyBoard();
  for (const t of tiles || []) {
    const x = Math.round(t.x), y = Math.round(t.y), v = Number(t.value);
    if (x < 0 || x > 3 || y < 0 || y > 3 || !(v > 0)) continue;
    const i = y * 4 + x;
    if (v > board[i]) board[i] = v;
  }
  return board;
}

/** Detection confidence 0..1 (mirror of scoreBoardDetection
 * in src/agent/game-2048.ts). Kelik plays only at >= 0.6. */
function scoreBoardDetection(read) {
  const tiles = ((read && read.tiles) || []).filter((t) =>
    t.value >= 2 && (t.value & (t.value - 1)) === 0 && t.x >= 0 && t.x <= 3 && t.y >= 0 && t.y <= 3);
  if (!tiles.length) return { confidence: 0, tiles: 0, reason: "no tiles found on page" };
  const cells = new Set(tiles.map((t) => t.x + "," + t.y));
  let confidence = 0.25;
  const why = [tiles.length + " power-of-two tiles in a 4x4 grid"];
  if (read.classicMarkup) { confidence += 0.4; why.push("classic 2048 tile classes"); }
  if (cells.size >= 2) { confidence += 0.15; why.push(cells.size + " distinct cells"); }
  if (typeof read.score === "number") { confidence += 0.1; why.push("score element found"); }
  if (/2048/.test(String(read.title || "") + " " + String(read.url || ""))) { confidence += 0.1; why.push("page names 2048"); }
  if (tiles.length > 20) { confidence -= 0.3; why.push("too many numbers - probably not a board"); }
  // Vision-read canvas board (nite.games): the vision gate
  // already required >=0.75 + a sane 4x4; trust it as board.
  if (read.source === "vision" && Number(read.visionConfidence) >= 0.75 && tiles.length >= 2) {
    confidence = Math.max(confidence, 0.85);
    why.push("vision-read canvas board");
  }
  return { confidence: Math.max(0, Math.min(1, confidence)), tiles: tiles.length, reason: why.join("; ") };
}

/**
 * Canvas/iframe board (play2048.com -> nite.games, 2026-12-17):
 * tiles are not in the DOM, so Kelik screenshots its OWN
 * browser guest and asks its vision route for the 4x4 grid.
 * Question kept under 500 chars (Accounts vision truncates).
 */
const VISION_QUESTION =
  "2048 game screenshot. Reply ONLY JSON: " +
  '{"board":[[0,2,0,0],[0,0,0,0],[0,0,4,0],[0,0,0,0]],"score":0,"confidence":0,' +
  '"boardCenter":{"x":0.5,"y":0.5},"playButton":null,"over":false} ' +
  "board=4x4 tile numbers row by row, 0 empty, all zero if no board visible. " +
  "confidence honest 0..1. score=current SCORE only, never BEST. boardCenter/playButton x/y 0..1 or null. " +
  "playButton only a real Play/Start button, never FAQ/menu/ad.";

/** Validate a vision reply into a board read. Low confidence,
 * wrong shape or non-power-of-two values = no tiles (honest
 * stop upstream, never guessed keys). */
function parseVisionBoard(text, width, height, opts = {}) {
  const minConfidence = opts.minConfidence ?? 0.75;
  const empty = { tiles: [], score: null, over: false, won: false,
    source: "vision", visionConfidence: 0, boardCenter: null, playButton: null,
    url: "", title: "2048", controls: { buttons: [], canvas: true } };
  const s = String(text || "");
  const start = s.indexOf("{"), end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return empty;
  let raw;
  try { raw = JSON.parse(s.slice(start, end + 1)); } catch { return empty; }
  const confidence = Math.max(0, Math.min(1, Number(raw.confidence) || 0));
  const point = (p) => {
    if (!p || typeof p !== "object") return null;
    const x = Number(p.x), y = Number(p.y);
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
    return { x: Math.round(x * (width || 0)), y: Math.round(y * (height || 0)) };
  };
  const out = { ...empty, visionConfidence: confidence,
    score: Number.isFinite(Number(raw.score)) && raw.score !== null
      && Number(raw.score) >= 0 && Number(raw.score) <= 999999 ? Number(raw.score) : null,
    over: raw.over === true, boardCenter: point(raw.boardCenter),
    playButton: point(raw.playButton) };
  const grid = raw.board;
  if (confidence < minConfidence || !Array.isArray(grid) || grid.length !== 4) return out;
  const tiles = [];
  for (let y = 0; y < 4; y++) {
    if (!Array.isArray(grid[y]) || grid[y].length !== 4) return out;
    for (let x = 0; x < 4; x++) {
      const v = Number(grid[y][x]);
      if (v === 0) continue;
      if (!(v >= 2 && v <= 131072 && (v & (v - 1)) === 0)) return out;
      tiles.push({ value: v, x, y });
    }
  }
  if (tiles.length < 2 || tiles.length > 16) return out;
  out.tiles = tiles;
  out.won = tiles.some((t) => t.value >= 2048);
  return out;
}

/**
 * Page script: keep the game at the top and stop arrow keys
 * scrolling the page to the FAQ (2026-12-17 proof run). Also
 * focuses the game iframe/canvas so keys reach the game.
 */
const LOCK_GAME_SCROLL_SCRIPT = `(() => {
  try { window.scrollTo(0, 0); } catch (e) {}
  if (!window.__kelikGameKeyLock) {
    window.__kelikGameKeyLock = true;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
    }, { capture: true, passive: false });
  }
  const frame = document.querySelector('iframe[src*="game"], iframe');
  const canvas = document.querySelector('canvas');
  const el = canvas || frame;
  if (el && el.focus) el.focus();
  return { scrollY: window.scrollY, focused: el ? el.tagName : null,
    frameSrc: frame ? String(frame.src || '').slice(0, 200) : null };
})()`;

/**
 * Page script: find a REAL Play/Start button precisely —
 * exact label, button-like element, near the top of the page.
 * Never FAQ headings ("Can you keep playing..."), menus or
 * other-game links (the old clickText("Play") matched those
 * and scrolled the page away from the game).
 */
const FIND_PLAY_SCRIPT = `(() => {
  window.scrollTo(0, 0);
  const els = [...document.querySelectorAll('button, [role="button"], input[type="button"], a')];
  let best = null;
  for (const el of els) {
    const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
    if (!/^(play|play now|start|start game|▶|►)$/i.test(t)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 20) continue;
    if (r.top < 0 || r.top > innerHeight * 0.85) continue;
    if (!best || r.top < best.r.top) best = { el, r, t };
  }
  if (!best) return null;
  return { x: Math.round(best.r.left + best.r.width / 2),
    y: Math.round(best.r.top + best.r.height / 2), label: best.t };
})()`;

/**
 * Page-side script (string) that reads the 2048 board from
 * the DOM honestly: tile elements + score + game-over/win
 * banners. Works for classic 2048 markup and generic
 * tile-div markup. Returns { tiles, score, over, won, url }.
 */
const READ_BOARD_SCRIPT = `(() => {
  const tiles = [];
  const els = document.querySelectorAll('.tile, [class*="tile-"], .grid-cell, [data-value]');
  const seen = new Set();
  // Classic markup: tile-position-X-Y classes (1-based).
  document.querySelectorAll('.tile').forEach((el) => {
    const cls = el.className || '';
    const pos = /tile-position-(\\d)-(\\d)/.exec(cls);
    const val = /tile-(\\d+)\\b/.exec(cls.replace(/tile-position-\\d-\\d/g, ''));
    const text = (el.textContent || '').trim();
    const value = val ? Number(val[1]) : Number(text);
    if (pos && value > 0) { tiles.push({ value, x: Number(pos[1]) - 1, y: Number(pos[2]) - 1 }); seen.add(el); }
  });
  if (!tiles.length) {
    // Generic: leaf divs whose text is a power of two, inside
    // the largest square-ish container; grid from geometry.
    const cands = [...document.querySelectorAll('div,span')].filter((el) => {
      const t = (el.textContent || '').trim();
      if (!/^(2|4|8|16|32|64|128|256|512|1024|2048|4096|8192)$/.test(t)) return false;
      if (el.children.length) return false;
      const r = el.getBoundingClientRect();
      return r.width > 20 && r.height > 20 && r.width < 400;
    });
    if (cands.length) {
      const rects = cands.map((el) => ({ el, r: el.getBoundingClientRect(), v: Number(el.textContent.trim()) }));
      const size = Math.min(...rects.map(({ r }) => Math.min(r.width, r.height)));
      const minX = Math.min(...rects.map(({ r }) => r.left));
      const minY = Math.min(...rects.map(({ r }) => r.top));
      // Cell pitch: smallest positive gap between distinct centres.
      const pitch = (vals) => {
        const s = [...new Set(vals.map((v) => Math.round(v)))].sort((a, b) => a - b);
        let best = Infinity;
        for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > 10) best = Math.min(best, s[i] - s[i - 1]);
        return best === Infinity ? size : best;
      };
      const px = pitch(rects.map(({ r }) => r.left + r.width / 2));
      const py = pitch(rects.map(({ r }) => r.top + r.height / 2));
      // Anchor grid origin so cells land 0..3: use board-sized
      // ancestor if found, else min corner minus half pitch.
      let ox = minX, oy = minY;
      const boardEl = document.querySelector('.game-container, .board, [class*="board"], [class*="grid"]');
      if (boardEl) { const br = boardEl.getBoundingClientRect(); if (br.width > size * 2) { ox = br.left; oy = br.top; } }
      for (const { r, v } of rects) {
        const x = Math.round((r.left + r.width / 2 - ox) / px - 0.5);
        const y = Math.round((r.top + r.height / 2 - oy) / py - 0.5);
        tiles.push({ value: v, x: Math.max(0, Math.min(3, x)), y: Math.max(0, Math.min(3, y)) });
      }
    }
  }
  const scoreEl = document.querySelector('.score-container, [class*="score"]');
  // First number only: score boxes often read "SCORE 504 BEST
  // 32504" and stripping non-digits concatenated them.
  const scoreMatch = scoreEl ? /\d+/.exec(scoreEl.textContent || '') : null;
  const scoreText = scoreMatch ? scoreMatch[0] : '';
  const bodyText = (document.body ? document.body.innerText : '').toLowerCase();
  const btnText = [...document.querySelectorAll('button, [role="button"]')]
    .map((b) => (b.textContent || b.getAttribute('aria-label') || '').trim().toLowerCase());
  const controls = {
    buttons: ['up','down','left','right'].filter((d) =>
      btnText.some((t) => t === d || t.includes('arrow ' + d) || t === ({up:'↑',down:'↓',left:'←',right:'→'})[d])),
    canvas: Boolean(document.querySelector('canvas')),
  };
  return {
    tiles,
    classicMarkup: tiles.length > 0 && document.querySelectorAll('.tile-position-1-1, .tile[class*="tile-position"]').length > 0,
    controls,
    score: scoreText ? Number(scoreText) : null,
    over: /game over/.test(bodyText),
    won: /you win|you won|congratulations/.test(bodyText),
    url: location.href,
    title: document.title,
  };
})()`;

/**
 * Play loop over an adapter:
 *   readBoard() -> { tiles, score, over, won }
 *   pressKey(key) -> sends one real arrow key
 *   shouldStop() -> bool (user STOP)
 *   narrate(text), sleep(ms), maxMoves, moveDelayMs
 * Verifies the board actually changed after each key; an
 * unchanged board twice in a row = honest failure, never a
 * fake "done". Returns { ok, moves, score, maxTile, reason }.
 */
async function play2048StepByStep(adapter, opts = {}) {
  const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const maxMoves = opts.maxMoves ?? 2000;
  const delay = opts.moveDelayMs ?? 180;
  const narrate = opts.narrate || adapter.narrate || (() => {});
  const steps = [];
  let moves = 0, unchanged = 0, lastBoard = null, lastScore = null;
  narrate("2048 game khul gaya hai — board parh kar chaal chal raha hun.");
  for (let turn = 0; turn < maxMoves; turn++) {
    if (opts.shouldStop && opts.shouldStop()) {
      return { ok: true, stopped: true, moves, score: lastScore, maxTile: lastBoard ? maxTile(lastBoard) : 0,
        message: `Ruk gaya. ${moves} chaal chali, score ${lastScore ?? "?"}, sab se bara tile ${lastBoard ? maxTile(lastBoard) : "?"}.`, steps };
    }
    const read = await adapter.readBoard();
    if (!read || !Array.isArray(read.tiles) || !read.tiles.length) {
      return { ok: false, moves, score: lastScore, maxTile: 0, steps,
        message: "Page par 2048 ka board nahi mila, is liye koi chaal nahi chali. Game wala page khula hai ya nahi, check kar lo." };
    }
    const detection = scoreBoardDetection(read);
    if (detection.confidence < 0.6) {
      return { ok: false, moves, score: lastScore, maxTile: 0, steps, detection,
        message: read.controls && read.controls.canvas && !read.tiles.length
          ? "Ye game canvas par hai, board ke number DOM mein nahi mil rahe, is liye main andaza laga kar chaal nahi chalunga. Screenshot/vision wala board parhna abhi is game ke liye pakka nahi hai."
          : `Board pakka nahi parh saka (confidence ${Math.round(detection.confidence * 100)}%: ${detection.reason}), is liye koi chaal nahi chali. 2048 wala page khol kar phir bolo.` };
    }
    const board = boardFromTiles(read.tiles);
    lastBoard = board;
    if (typeof read.score === "number") lastScore = read.score;
    if (read.won || hasWon(board)) {
      narrate("2048 tile ban gaya!");
      if (!opts.keepPlayingAfterWin) {
        return { ok: true, won: true, moves, score: lastScore, maxTile: maxTile(board), steps,
          message: `Jeet gaya! 2048 tile ban gaya. ${moves} chaal, score ${lastScore ?? "?"}.` };
      }
    }
    const choice = chooseMove(board, opts);
    if (!choice || read.over) {
      return { ok: true, gameOver: true, moves, score: lastScore, maxTile: maxTile(board), steps,
        message: `Game khatam. ${moves} chaal chali, score ${lastScore ?? "?"}, sab se bara tile ${maxTile(board)}.` };
    }
    // Control inference: arrow keys first; if the board does
    // not respond, WASD, then on-page direction buttons, then
    // swipe — whichever first verifiably moves the board is
    // remembered for the rest of the game.
    const control = opts._control || "arrows";
    if (control === "wasd" && adapter.pressKey) await adapter.pressKey({ up: "w", down: "s", left: "a", right: "d" }[choice.dir]);
    else if (control === "buttons" && adapter.pressControl) await adapter.pressControl(choice.dir);
    else if (control === "swipe" && adapter.swipe) await adapter.swipe(choice.dir);
    else await adapter.pressKey(KEY_FOR_DIR[choice.dir]);
    moves++;
    await sleep(delay);
    const after = await adapter.readBoard().catch(() => null);
    const afterBoard = after && after.tiles ? boardFromTiles(after.tiles) : null;
    const changed = afterBoard ? boardKey(afterBoard) !== boardKey(board) : false;
    steps.push({ action: "key", dir: choice.dir, verified: changed,
      narration: `${choice.dir} — board ${changed ? "badla" : "nahi badla"}` });
    if (after && typeof after.score === "number") lastScore = after.score;
    if (!changed) {
      unchanged++;
      // Try the next control scheme before giving up.
      const order = ["arrows", "swipe", "wasd", "buttons"];
      const available = (c) => (c === "wasd" && adapter.pressKey)
        || (c === "buttons" && adapter.pressControl && read.controls && read.controls.buttons.length)
        || (c === "swipe" && adapter.swipe);
      const nextControl = order.slice(order.indexOf(opts._control || "arrows") + 1).find(available);
      const canTry = Boolean(nextControl);
      if (canTry && unchanged === 1) {
        opts._control = nextControl; unchanged = 0;
        steps.push({ action: "control-switch", verified: false,
          narration: `board nahi badla, ab ${nextControl} try kar raha hun` });
        continue;
      }
      if (unchanged >= 2) {
        return { ok: false, moves, score: lastScore, maxTile: maxTile(board), steps,
          message: `Arrow key dabane par board nahi badla (${moves} chaal ke baad ruk gaya). Score ${lastScore ?? "?"}, sab se bara tile ${maxTile(board)}. Page par click karke game ko focus karna parega.` };
      }
      await sleep(delay);
    } else unchanged = 0;
    if (moves % 50 === 0) narrate(`${moves} chaal ho gayi, score ${lastScore ?? "?"}, bara tile ${maxTile(lastBoard)}.`);
  }
  return { ok: true, moves, score: lastScore, maxTile: lastBoard ? maxTile(lastBoard) : 0, steps,
    message: `${moves} chaal chali, score ${lastScore ?? "?"}, sab se bara tile ${lastBoard ? maxTile(lastBoard) : "?"}. Aage khelna hai to phir bolo.` };
}

module.exports = {
  DIRS, KEY_FOR_DIR, DEFAULT_WEIGHTS, emptyBoard, maxTile, emptyCount,
  boardKey, slideLine, applyMove, legalMoves, isGameOver, hasWon,
  spawn, newGame, evaluate, expectimax, chooseMove, randomMove,
  greedyMove, mulberry32, simulateGame, boardFromTiles,
  READ_BOARD_SCRIPT, play2048StepByStep, scoreBoardDetection,
  VISION_QUESTION, parseVisionBoard, LOCK_GAME_SCROLL_SCRIPT, FIND_PLAY_SCRIPT,
};
