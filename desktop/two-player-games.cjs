"use strict";
/**
 * Two-player games: Kelik vs user (Zain 2026-12-17).
 * Tic-tac-toe (minimax), chess (legal moves incl. castling,
 * en passant, promotion, check/mate/stalemate; alpha-beta
 * engine), dice race / ludo-style (snakes + ladders), number
 * guessing. Chat + voice moves, EN + Roman Urdu. Pure logic:
 * handleCommand(text, state) -> {reply, state, boardHtml} or
 * null when the text is not a game command/move. No deps, so
 * the same file is embedded in the web agent page.
 */
const urdu = (t) => /\b(khelo|khel|karo|mera|meri|batao|phir|dobara|jeet|haar|chaal|goti|paasa|number socho|andaza)\b/i.test(t || "");

/* ---------------- tic-tac-toe ---------------- */
const TTT_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function tttWinner(b) { for (const L of TTT_LINES) if (b[L[0]] && b[L[0]] === b[L[1]] && b[L[1]] === b[L[2]]) return b[L[0]]; return b.every(Boolean) ? "draw" : null; }
function tttBest(b) {
  let best = -1, bestScore = -Infinity;
  const mm = (bd, turn) => {
    const w = tttWinner(bd);
    if (w === "O") return 10; if (w === "X") return -10; if (w === "draw") return 0;
    let s = turn === "O" ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) if (!bd[i]) { bd[i] = turn; const v = mm(bd, turn === "O" ? "X" : "O"); bd[i] = ""; s = turn === "O" ? Math.max(s, v) : Math.min(s, v); }
    return s;
  };
  for (let i = 0; i < 9; i++) if (!b[i]) { b[i] = "O"; const v = mm(b, "X"); b[i] = ""; if (v > bestScore) { bestScore = v; best = i; } }
  return best;
}
const TTT_POS = { "top left":0,"upar left":0,"top middle":1,"upar beech":1,"upar darmiyan":1,"top right":2,"upar right":2,"middle left":3,"beech left":3,"center":4,"centre":4,"beech":4,"darmiyan":4,"middle right":5,"beech right":5,"bottom left":6,"neeche left":6,"bottom middle":7,"neeche beech":7,"bottom right":8,"neeche right":8 };
function tttParseMove(t) {
  const low = t.toLowerCase().trim();
  const num = low.match(/^(?:move\s*)?([1-9])$/) || low.match(/\b(?:box|number|khana|position)\s*([1-9])\b/);
  if (num) return +num[1] - 1;
  for (const k of Object.keys(TTT_POS)) if (low.includes(k)) return TTT_POS[k];
  return -1;
}

/* ---------------- chess ---------------- */
// Board: 64 array, index 0=a8 .. 63=h1. Pieces: PNBRQK white, pnbrqk black.
const CH_START = "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR".split("");
const CH_VAL = { p:100, n:320, b:330, r:500, q:900, k:20000 };
const CHESS_LEVELS = {
  easy:   { label:"Easy",   depth:0, blunder:0.45, jitter:180, pst:false },
  medium: { label:"Medium", depth:1, blunder:0.12, jitter:60,  pst:false },
  hard:   { label:"Hard",   depth:2, blunder:0.02, jitter:8,   pst:false },
  expert: { label:"Expert", depth:2, blunder:0,    jitter:0,   pst:true }, // depth 3 measured >60s/move in JS; PST+no-blunder is the expert edge until trained model ships
};
const CH_PST_P = [0,0,0,0,0,0,0,0, 5,10,10,-20,-20,10,10,5, 5,-5,-10,0,0,-10,-5,5, 0,0,0,20,20,0,0,0, 5,5,10,25,25,10,5,5, 10,10,20,30,30,20,10,10, 50,50,50,50,50,50,50,50, 0,0,0,0,0,0,0,0];
const CH_PST_N = [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,5,5,0,-20,-40, -30,5,10,15,15,10,5,-30, -30,0,15,20,20,15,0,-30, -30,5,15,20,20,15,5,-30, -30,0,10,15,15,10,0,-30, -40,-20,0,0,0,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50];
const CH_GLYPH = { K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟" };
const sq = (f, r) => r * 8 + f; // f 0-7 a-h, r 0-7 rank8-rank1
const fileOf = (i) => i % 8, rankOf = (i) => (i / 8) | 0;
const sqName = (i) => "abcdefgh"[fileOf(i)] + (8 - rankOf(i));
const parseSq = (s) => { const m = /^([a-h])([1-8])$/.exec(s); return m ? sq(m[1].charCodeAt(0) - 97, 8 - +m[2]) : -1; };
const isWhite = (p) => p && p === p.toUpperCase();

function chAttacked(b, i, byWhite) {
  const f = fileOf(i), r = rankOf(i);
  const pawnDir = byWhite ? 1 : -1; // white pawns attack upward (rank decreases)
  for (const df of [-1, 1]) { const pf = f + df, pr = r + pawnDir; if (pf >= 0 && pf < 8 && pr >= 0 && pr < 8 && b[sq(pf, pr)] === (byWhite ? "P" : "p")) return true; }
  for (const [df, dr] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) {
    const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && b[sq(nf, nr)] === (byWhite ? "N" : "n")) return true;
  }
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue; const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && b[sq(nf, nr)] === (byWhite ? "K" : "k")) return true;
  }
  const slide = (dirs, types) => {
    for (const [df, dr] of dirs) { let nf = f + df, nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { const p = b[sq(nf, nr)];
        if (p !== ".") { if (isWhite(p) === byWhite && types.includes(p.toLowerCase())) return true; break; }
        nf += df; nr += dr; } }
    return false;
  };
  return slide([[1,0],[-1,0],[0,1],[0,-1]], "rq") || slide([[1,1],[1,-1],[-1,1],[-1,-1]], "bq");
}
function chPseudo(b, white, castling, ep) {
  const moves = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (p === "." || isWhite(p) !== white) continue;
    const f = fileOf(i), r = rankOf(i), t = p.toLowerCase();
    const add = (to, extra) => moves.push({ from: i, to, piece: p, capture: b[to] !== "." ? b[to] : null, ...(extra || {}) });
    if (t === "p") {
      const dir = white ? -1 : 1, startRank = white ? 6 : 1, promoRank = white ? 0 : 7;
      const one = sq(f, r + dir);
      if (b[one] === ".") { add(one, rankOf(one) === promoRank ? { promo: white ? "Q" : "q" } : null);
        const two = sq(f, r + 2 * dir);
        if (r === startRank && b[two] === ".") add(two, { double: true }); }
      for (const df of [-1, 1]) { const nf = f + df, nr = r + dir; if (nf < 0 || nf > 7) continue; const to = sq(nf, nr);
        if (b[to] !== "." && isWhite(b[to]) !== white) add(to, nr === promoRank ? { promo: white ? "Q" : "q" } : null);
        else if (to === ep) moves.push({ from: i, to, piece: p, capture: white ? "p" : "P", ep: true }); }
    } else if (t === "n" || t === "k") {
      const dirs = t === "n" ? [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]
        : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      for (const [df, dr] of dirs) { const nf = f + df, nr = r + dr; if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = sq(nf, nr); if (b[to] === "." || isWhite(b[to]) !== white) add(to); }
      if (t === "k") { // castling
        const home = white ? 7 : 0, enemy = !white;
        const rights = white ? ["K", "Q"] : ["k", "q"];
        if (r === home && f === 4 && !chAttacked(b, i, enemy)) {
          if (castling.includes(rights[0]) && b[sq(5, home)] === "." && b[sq(6, home)] === "." && b[sq(7, home)] === (white ? "R" : "r")
            && !chAttacked(b, sq(5, home), enemy) && !chAttacked(b, sq(6, home), enemy))
            moves.push({ from: i, to: sq(6, home), piece: p, capture: null, castle: "K" });
          if (castling.includes(rights[1]) && b[sq(3, home)] === "." && b[sq(2, home)] === "." && b[sq(1, home)] === "." && b[sq(0, home)] === (white ? "R" : "r")
            && !chAttacked(b, sq(3, home), enemy) && !chAttacked(b, sq(2, home), enemy))
            moves.push({ from: i, to: sq(2, home), piece: p, capture: null, castle: "Q" });
        }
      }
    } else {
      const dirs = t === "r" ? [[1,0],[-1,0],[0,1],[0,-1]] : t === "b" ? [[1,1],[1,-1],[-1,1],[-1,-1]]
        : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      for (const [df, dr] of dirs) { let nf = f + df, nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { const to = sq(nf, nr);
          if (b[to] === ".") add(to); else { if (isWhite(b[to]) !== white) add(to); break; }
          nf += df; nr += dr; } }
    }
  }
  return moves;
}
function chApply(state, m) {
  const b = state.board.slice();
  b[m.to] = m.promo || m.piece; b[m.from] = ".";
  if (m.ep) b[sq(fileOf(m.to), rankOf(m.from))] = ".";
  if (m.castle) { const home = rankOf(m.from);
    if (m.castle === "K") { b[sq(5, home)] = b[sq(7, home)]; b[sq(7, home)] = "."; }
    else { b[sq(3, home)] = b[sq(0, home)]; b[sq(0, home)] = "."; } }
  let castling = state.castling;
  if (m.piece === "K") castling = castling.replace(/[KQ]/g, "");
  if (m.piece === "k") castling = castling.replace(/[kq]/g, "");
  const rookSq = { 63: "K", 56: "Q", 7: "k", 0: "q" };
  if (rookSq[m.from]) castling = castling.replace(rookSq[m.from], "");
  if (rookSq[m.to]) castling = castling.replace(rookSq[m.to], "");
  return { board: b, castling, ep: m.double ? sq(fileOf(m.from), (rankOf(m.from) + rankOf(m.to)) / 2) : -1 };
}
function chLegal(state, white) {
  return chPseudo(state.board, white, state.castling, state.ep).filter((m) => {
    const next = chApply(state, m);
    const king = next.board.indexOf(white ? "K" : "k");
    return !chAttacked(next.board, king, !white);
  });
}
function chEval(b, usePst) { let s = 0; for (let i = 0; i < 64; i++) { const p = b[i]; if (p === ".") continue;
  let v = CH_VAL[p.toLowerCase()];
  if (usePst && (p.toLowerCase() === "p" || p.toLowerCase() === "n")) {
    const table = p.toLowerCase() === "p" ? CH_PST_P : CH_PST_N;
    v += table[isWhite(p) ? i : (7 - rankOf(i)) * 8 + fileOf(i)];
  }
  s += (isWhite(p) ? 1 : -1) * v; } return s; }
function chSearch(state, white, depth, alpha, beta, usePst) {
  const moves = chLegal(state, white);
  if (!moves.length) {
    const king = state.board.indexOf(white ? "K" : "k");
    return chAttacked(state.board, king, !white) ? (white ? -99999 - depth : 99999 + depth) : 0;
  }
  if (depth === 0) return chEval(state.board, usePst);
  moves.sort((a, b2) => (b2.capture ? CH_VAL[b2.capture.toLowerCase()] : 0) - (a.capture ? CH_VAL[a.capture.toLowerCase()] : 0));
  let best = white ? -Infinity : Infinity;
  for (const m of moves) {
    const v = chSearch(chApply(state, m), !white, depth - 1, alpha, beta, usePst);
    if (white) { best = Math.max(best, v); alpha = Math.max(alpha, v); } else { best = Math.min(best, v); beta = Math.min(beta, v); }
    if (beta <= alpha) break;
  }
  return best;
}
function chBestMove(state, level) { // Kelik plays black; level = easy|medium|hard|expert
  const cfg = CHESS_LEVELS[level] || CHESS_LEVELS.medium;
  const moves = chLegal(state, false);
  if (!moves.length) return null;
  // Blunder chance: pick a random legal move (never when only one move / mate available handled by search below on non-blunder)
  const scored = moves.map((m) => ({ m, v: chSearch(chApply(state, m), true, cfg.depth, -Infinity, Infinity, cfg.pst) + Math.random() * cfg.jitter }));
  scored.sort((a, b) => a.v - b.v);
  if (scored[0].v < -90000) return scored[0].m; // mate in sight: always take it
  if (Math.random() < cfg.blunder) {
    const pool = scored.slice(Math.max(1, Math.floor(scored.length / 2))); // weaker half
    return pool[Math.floor(Math.random() * pool.length)].m;
  }
  return scored[0].m;
}
const CH_NAMES = { p:"pawn", n:"knight", b:"bishop", r:"rook", q:"queen", k:"king" };
function chMoveText(m) {
  if (m.castle) return m.castle === "K" ? "castles kingside (O-O)" : "castles queenside (O-O-O)";
  return `${CH_NAMES[m.piece.toLowerCase()]} ${sqName(m.from)}${m.capture ? " captures " : " to "}${sqName(m.to)}${m.promo ? " and promotes to queen" : ""}`;
}
function chParseUserMove(state, t) {
  const low = t.toLowerCase().replace(/[^a-z0-9\s-]/g, " ");
  const legal = chLegal(state, true);
  if (/\b(o-o-o|castle queenside|long castle)\b/.test(low)) return legal.find((m) => m.castle === "Q") || null;
  if (/\b(o-o|castle|castling)\b/.test(low)) return legal.find((m) => m.castle === "K") || legal.find((m) => m.castle === "Q") || null;
  const squares = low.match(/[a-h][1-8]/g) || [];
  if (squares.length >= 2) {
    const from = parseSq(squares[0]), to = parseSq(squares[1]);
    return legal.find((m) => m.from === from && m.to === to) || null;
  }
  if (squares.length === 1) {
    const to = parseSq(squares[0]);
    const pieceWord = Object.keys(CH_NAMES).find((k) => new RegExp("\\b" + CH_NAMES[k] + "\\b").test(low));
    const cands = legal.filter((m) => m.to === to && (!pieceWord || m.piece.toLowerCase() === pieceWord));
    if (cands.length === 1) return cands[0];
    if (cands.length > 1) return { ambiguous: cands };
  }
  return null;
}

/* ---------------- dice race / guessing ---------------- */
const LADDERS = { 4:14, 9:31, 20:38, 28:84, 40:59, 51:67, 63:81, 71:91 };
const SNAKES = { 17:7, 54:34, 62:19, 64:60, 87:24, 93:73, 95:75, 99:78 };
function diceMove(pos, roll) {
  let p = pos + roll;
  if (p > 100) p = 100 - (p - 100); // bounce back
  let note = "";
  if (LADDERS[p]) { note = `ladder up to ${LADDERS[p]}`; p = LADDERS[p]; }
  else if (SNAKES[p]) { note = `snake down to ${SNAKES[p]}`; p = SNAKES[p]; }
  return { pos: p, note };
}

/* ---------------- board HTML ---------------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
function boardHtml(g) {
  if (!g) return "";
  const wrap = (inner, label) => `<div class="kelik-game" role="group" aria-label="${esc(label)}" style="width:100%;max-width:560px;margin:0 auto;font-family:system-ui,sans-serif">${inner}<div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><button data-move="rematch" style="padding:11px 20px;border-radius:999px;border:1px solid #444;background:#232325;color:#fff;font-weight:700;cursor:pointer">↻ Rematch</button><button data-move="start:menu" style="padding:11px 20px;border-radius:999px;border:1px solid #444;background:#232325;color:#fff;font-weight:700;cursor:pointer">Games menu</button></div></div>`;
  if (g.type === "ttt") {
    const cells = g.board.map((c, i) =>
      `<button data-move="${i + 1}" aria-label="box ${i + 1}${c ? " " + c : ""}" style="aspect-ratio:1;font-size:34px;font-weight:700;border-radius:12px;border:1px solid #444;background:#1c1c1e;color:${c === "X" ? "#fff" : "#34d399"};cursor:pointer">${c || ""}</button>`).join("");
    return wrap(`<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${cells}</div><p style="color:#aaa;font-size:13px">You are X, Kelik is O. Score — You ${g.score.user} · Kelik ${g.score.kelik} · Draws ${g.score.draws}</p>`, "Tic-tac-toe board");
  }
  if (g.type === "chess") {
    let cells = "";
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const i = sq(f, r), p = g.board[i], light = (f + r) % 2 === 0;
      cells += `<button data-move="${sqName(i)}" aria-label="${sqName(i)}${p !== "." ? " " + CH_NAMES[p.toLowerCase()] : ""}" style="aspect-ratio:1;font-size:26px;border:none;outline:${g.pendingFrom === sqName(i) ? "3px solid #f59e0b" : "none"};outline-offset:-3px;background:${light ? "#e8e0cc" : "#7a9a6d"};color:${isWhite(p) ? "#fff" : "#111"};text-shadow:0 0 2px #000;cursor:pointer;padding:0">${p === "." ? "" : CH_GLYPH[p]}</button>`;
    }
    const lvl = CHESS_LEVELS[g.level] ? g.level : "medium";
    const lvlBtns = Object.keys(CHESS_LEVELS).map((k) =>
      `<button data-move="level:${k}" aria-pressed="${k === lvl}" style="flex:1;padding:10px 4px;border-radius:999px;border:1px solid ${k === lvl ? "#34d399" : "#444"};background:${k === lvl ? "#34d399" : "#232325"};color:${k === lvl ? "#06281b" : "#fff"};font-weight:800;font-size:14px;cursor:pointer">${CHESS_LEVELS[k].label}</button>`).join("");
    return wrap(`<div role="group" aria-label="Chess level" style="display:flex;gap:8px;margin-bottom:12px">${lvlBtns}</div><div style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));border-radius:10px;overflow:hidden">${cells}</div><p style="color:#aaa;font-size:13px">Level: ${CHESS_LEVELS[lvl].label} — upar se badlo, pasand yaad rahegi. You are White. Tap your piece, then tap where it goes. Score — You ${g.score.user} · Kelik ${g.score.kelik} · Draws ${g.score.draws}</p>`, "Chess board");
  }
  if (g.type === "dice") {
    const bar = (label, pos, color) => `<div style="margin:6px 0"><span style="color:#ddd;font-size:13px">${label}: ${pos}/100</span><div style="height:14px;background:#333;border-radius:7px"><div style="height:14px;width:${pos}%;background:${color};border-radius:7px"></div></div></div>`;
    return wrap(`${bar("You", g.user, "#fff")}${bar("Kelik", g.kelik, "#34d399")}<button data-move="roll" style="margin-top:8px;padding:10px 22px;border-radius:999px;border:none;background:#34d399;font-weight:700;cursor:pointer">Roll dice</button><p style="color:#aaa;font-size:13px">First to 100 wins. Ladders help, snakes bite. Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`, "Dice race");
  }
  if (g.type === "guess") {
    const lo = g.lo || 1, hi = g.hi || 100, guessed = g.guessed || [];
    const done = g.last === g.secret || g.tries >= 10;
    let cells = "";
    for (let n = 1; n <= 100; n++) {
      const out = n < lo || n > hi, tried = guessed.includes(n), hit = done && n === g.secret;
      cells += `<button data-move="${n}" ${out || tried || done ? "disabled" : ""} aria-label="number ${n}" style="aspect-ratio:1;border-radius:8px;border:1px solid ${hit ? "#34d399" : "#3a3a3c"};background:${hit ? "#34d399" : tried ? "#3a2a1a" : out ? "#141415" : "#232325"};color:${hit ? "#06281b" : tried ? "#f59e0b" : out ? "#4b4b4f" : "#fff"};font-size:13px;font-weight:700;min-width:0;padding:0;cursor:${out || tried || done ? "default" : "pointer"};opacity:${out && !hit ? .45 : 1}">${n}</button>`;
    }
    const arrow = !g.last || done ? "" : g.last < g.secret
      ? `<div style="font-size:26px;color:#34d399;font-weight:800">↑ Bara number / Higher</div>`
      : `<div style="font-size:26px;color:#f59e0b;font-weight:800">↓ Chhota number / Lower</div>`;
    const rangeBar = `<div style="position:relative;height:12px;background:#2a2a2c;border-radius:6px;margin:8px 0"><div style="position:absolute;left:${lo - 1}%;width:${hi - lo + 1}%;height:12px;background:#34d399;border-radius:6px"></div></div><p style="color:#ddd;font-size:14px;margin:4px 0">Number ${lo} – ${hi} ke beech hai · Koshish ${g.tries}/10${g.last ? ` · Aakhri click: ${g.last}` : ""}</p>`;
    return wrap(`${arrow}${rangeBar}<div style="display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:5px">${cells}</div><p style="color:#aaa;font-size:13px">Number par click karo, likhna nahi hai. Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`, "Number guessing");
  }
  return "";
}

/* ---------------- session / commands ---------------- */
function freshState() { return { game: null, chessLevel: "medium", score: { ttt:{user:0,kelik:0,draws:0}, chess:{user:0,kelik:0,draws:0}, dice:{user:0,kelik:0,draws:0}, guess:{user:0,kelik:0,draws:0} } }; }
function startGame(type, state, ur) {
  const score = state.score[type];
  if (type === "ttt") state.game = { type, board: Array(9).fill(""), score };
  if (type === "chess") state.game = { type, board: CH_START.slice(), castling: "KQkq", ep: -1, score, pendingFrom: null, level: CHESS_LEVELS[state.chessLevel] ? state.chessLevel : "medium" };
  if (type === "dice") state.game = { type, user: 0, kelik: 0, score };
  if (type === "guess") state.game = { type, secret: 1 + Math.floor(Math.random() * 100), tries: 0, last: null, lo: 1, hi: 100, guessed: [], score };
  const intro = {
    ttt: ur ? "Tic-tac-toe shuru! Tum X ho, main O. Box par click karo." : "Tic-tac-toe started. You are X, I am O. Tap a box.",
    chess: ur ? `Chess shuru! Level ${CHESS_LEVELS[state.game.level||state.chessLevel||"medium"].label} hai, upar se badal sakte ho. Tum White ho, pehli chaal tumhari.` : `Chess started on ${CHESS_LEVELS[state.game.level||state.chessLevel||"medium"].label}. Change the level above any time. You are White and move first.`,
    dice: ur ? "Dice race shuru! 100 tak pehle pohnchna hai, seedhi upar, saanp neeche. Roll dice par click karo." : "Dice race started. First to 100 wins — ladders up, snakes down. Tap Roll dice.",
    guess: ur ? "Main ne 1 se 100 tak ek number socha hai. Number par click karo!" : "I am thinking of a number from 1 to 100. Click a number!",
  }[type];
  return { reply: intro, state, boardHtml: boardHtml(state.game), kind: "game" };
}
function endGame(state, type, result, ur, detail) {
  const s = state.score[type];
  if (result === "user") s.user++; else if (result === "kelik") s.kelik++; else s.draws++;
  const line = result === "user" ? (ur ? "Tum jeet gaye! Mubarak ho." : "You win! Well played.")
    : result === "kelik" ? (ur ? "Main jeet gaya! Agli dafa pakka." : "I win this one. Good game!")
    : (ur ? "Barabar ho gaya." : "It is a draw.");
  const reply = `${detail ? detail + " " : ""}${line} Score — You ${s.user} · Kelik ${s.kelik}${type === "ttt" || type === "chess" ? ` · Draws ${s.draws}` : ""}. ${ur ? "Dobara khelne ke liye Rematch par click karo." : "Tap Rematch to play again."}`;
  const html = boardHtml(state.game);
  state.lastType = type; state.game = null;
  return { reply, state, boardHtml: html, kind: "game" };
}

function handleCommand(text, state) {
  const t = String(text || "").trim();
  if (!t) return null;
  state = state && state.score ? state : freshState();
  const ur = urdu(t), low = t.toLowerCase();
  const g = state.game;

  const startMatch =
    /\b(tic.?tac.?toe|naughts and crosses|zero kata|zero kaata)\b/.test(low) ? "ttt"
    : /\b(chess|shatranj)\b/.test(low) && /\b(play|khelo|khel|start|shuru|game|mere sath|with me)\b/.test(low) ? "chess"
    : /\b(dice|ludo|paasa|pasa)\b/.test(low) && /\b(play|khelo|khel|start|shuru|game|race|mere sath|with me)\b/.test(low) ? "dice"
    : /\b(number guessing|guessing game|number socho|andaza lagao|guess the number)\b/.test(low) ? "guess"
    : /\b(two.?player|mere sath game|game khelo mere sath|play (a )?game with me|game khelte hain)\b/.test(low) ? "menu"
    : null;
  const levelMatch = /^level:(easy|medium|hard|expert)$/.exec(low)
    || (/(chess|shatranj|level)/.test(low) ? /\b(easy|medium|hard|expert|asaan|mushkil)\b/.exec(low) : null);
  if (levelMatch) {
    const map = { asaan: "easy", mushkil: "hard" };
    const lvl = map[levelMatch[1]] || levelMatch[1];
    state.chessLevel = lvl;
    if (g && g.type === "chess") g.level = lvl;
    return { reply: ur ? `Chess level ${CHESS_LEVELS[lvl].label} kar diya, yaad rahega.` : `Chess level set to ${CHESS_LEVELS[lvl].label}. I will remember it.`,
      state, boardHtml: g && g.type === "chess" ? boardHtml(g) : "", kind: "game" };
  }
  const clickStart = /^start:(ttt|chess|dice|guess|menu)$/.exec(low);
  if (clickStart && clickStart[1] !== "menu") return startGame(clickStart[1], state, ur);
  if (startMatch === "menu" || (clickStart && clickStart[1] === "menu")) {
    state.game = null;
    const btn = (v, label, sub) => `<button data-move="start:${v}" style="display:block;width:100%;text-align:left;padding:16px 18px;margin:0 0 10px;border-radius:16px;border:1px solid #3a3a3c;background:#1c1c1e;color:#fff;cursor:pointer"><span style="font-size:19px;font-weight:800">${label}</span><br><span style="color:#aaa;font-size:13px">${sub}</span></button>`;
    return { reply: ur ? "Konsi game khelni hai? Click karo." : "Which game? Tap one.",
      state, kind: "game",
      boardHtml: `<div class="kelik-game" style="width:100%;max-width:560px;margin:0 auto;font-family:system-ui,sans-serif">`
        + btn("ttt", "Tic-tac-toe", "Tum X, Kelik O — box par click karo")
        + btn("chess", "Chess", "Tum White — mohre par click, phir khane par click")
        + btn("dice", "Dice race", "100 tak race — Roll dice par click karo")
        + btn("guess", "Number guessing", "1–100 number click karo, upar/neeche hint milega")
        + `</div>` };
  }
  if (startMatch) return startGame(startMatch, state, ur);
  if (/\b(rematch|dobara khelo|phir khelo|play again|ek aur game)\b/.test(low) && (g || state.lastType))
    return startGame(g ? g.type : state.lastType, state, ur);
  if (/\b(game band|stop game|quit game|game khatam|bas game)\b/.test(low) && g) {
    state.lastType = g.type; state.game = null;
    return { reply: ur ? "Game band kar di. Jab dil kare, phir khelte hain." : "Game stopped. We can play again any time.", state, boardHtml: "", kind: "game" };
  }
  if (/\b(score|score kya|kon jeet raha)\b/.test(low) && (g || state.lastType)) {
    const type = g ? g.type : state.lastType, s = state.score[type];
    return { reply: `Score — You ${s.user} · Kelik ${s.kelik} · Draws ${s.draws}.`, state, boardHtml: boardHtml(g), kind: "game" };
  }
  if (!g) return null;

  if (g.type === "ttt") {
    const i = tttParseMove(t);
    if (i < 0) return null;
    if (g.board[i]) return { reply: ur ? `Box ${i + 1} pehle se bhara hai, dusra chuno.` : `Box ${i + 1} is already taken, pick another.`, state, boardHtml: boardHtml(g), kind: "game" };
    g.board[i] = "X";
    let w = tttWinner(g.board);
    if (w) return endGame(state, "ttt", w === "X" ? "user" : "draw", ur);
    const k = tttBest(g.board); g.board[k] = "O";
    w = tttWinner(g.board);
    if (w) return endGame(state, "ttt", w === "O" ? "kelik" : "draw", ur, ur ? `Meri chaal box ${k + 1}.` : `I played box ${k + 1}.`);
    return { reply: ur ? `Meri chaal box ${k + 1}. Ab tumhari baari.` : `I played box ${k + 1}. Your turn.`, state, boardHtml: boardHtml(g), kind: "game" };
  }

  if (g.type === "chess") {
    // tap-two-squares support: single square selects, next completes
    const squares = low.match(/[a-h][1-8]/g) || [];
    let moveText = t;
    if (squares.length === 1 && !/\b(pawn|knight|bishop|rook|queen|king)\b/.test(low)) {
      if (g.pendingFrom && g.pendingFrom !== squares[0]) { moveText = `${g.pendingFrom} to ${squares[0]}`; g.pendingFrom = null; }
      else { g.pendingFrom = squares[0];
        return { reply: ur ? `${squares[0]} chuna. Ab jahan chalana hai wahan click karo.` : `${squares[0]} selected. Now click where it goes.`, state, boardHtml: boardHtml(g), kind: "game" }; }
    }
    const m = chParseUserMove(g, moveText);
    if (!m) {
      if (/\b[a-h][1-8]\b/.test(low) || /\b(castle|pawn|knight|bishop|rook|queen|king)\b/.test(low))
        return { reply: ur ? "Ye chaal nahi chal sakti. Sahi chaal bolo, jaise 'e2 to e4'." : "That move is not legal. Try a move like 'e2 to e4'.", state, boardHtml: boardHtml(g), kind: "game" };
      return null;
    }
    if (m.ambiguous) return { reply: (ur ? "Konsa wala? " : "Which one? ") + m.ambiguous.map((x) => sqName(x.from)).join(" ya "),
      state, boardHtml: boardHtml(g), kind: "game" };
    const afterUser = chApply(g, m);
    Object.assign(g, afterUser);
    let reply = (ur ? "Tumhari chaal: " : "You played ") + chMoveText(m) + ".";
    let legal = chLegal(g, false);
    if (!legal.length) {
      const king = g.board.indexOf("k");
      return endGame(state, "chess", chAttacked(g.board, king, true) ? "user" : "draw", ur,
        reply + (chAttacked(g.board, king, true) ? " Checkmate!" : " Stalemate."));
    }
    const km = chBestMove(g, g.level || state.chessLevel);
    Object.assign(g, chApply(g, km));
    reply += (ur ? " Meri chaal: " : " I played ") + chMoveText(km) + ".";
    legal = chLegal(g, true);
    const kingW = g.board.indexOf("K");
    if (!legal.length)
      return endGame(state, "chess", chAttacked(g.board, kingW, false) ? "kelik" : "draw", ur,
        reply + (chAttacked(g.board, kingW, false) ? " Checkmate!" : " Stalemate."));
    if (chAttacked(g.board, kingW, false)) reply += ur ? " Check! Apne king ko bachao." : " Check! Protect your king.";
    return { reply, state, boardHtml: boardHtml(g), kind: "game" };
  }

  if (g.type === "dice") {
    if (!/\b(roll|paasa phenko|pasa phenko|dice phenko|meri baari)\b/.test(low)) return null;
    const rollU = 1 + Math.floor(Math.random() * 6);
    const du = diceMove(g.user, rollU); g.user = du.pos;
    let reply = ur ? `Tumhara paasa ${rollU} aya${du.note ? ", " + du.note : ""}. Tum ${g.user} par ho.`
      : `You rolled ${rollU}${du.note ? ", " + du.note : ""}. You are on ${g.user}.`;
    if (g.user === 100) return endGame(state, "dice", "user", ur, reply);
    const rollK = 1 + Math.floor(Math.random() * 6);
    const dk = diceMove(g.kelik, rollK); g.kelik = dk.pos;
    reply += ur ? ` Mera paasa ${rollK} aya${dk.note ? ", " + dk.note : ""}. Main ${g.kelik} par hun. Phir roll karo.`
      : ` I rolled ${rollK}${dk.note ? ", " + dk.note : ""}. I am on ${g.kelik}. Roll again.`;
    if (g.kelik === 100) return endGame(state, "dice", "kelik", ur, reply);
    return { reply, state, boardHtml: boardHtml(g), kind: "game" };
  }

  if (g.type === "guess") {
    const m = low.match(/\b(\d{1,3})\b/);
    if (!m) return null;
    const n = +m[1];
    if (n < 1 || n > 100) return { reply: ur ? "Number 1 se 100 ke beech hai." : "The number is between 1 and 100.", state, boardHtml: boardHtml(g), kind: "game" };
    if ((g.guessed || []).includes(n)) return { reply: ur ? `${n} pehle click kar chuke ho, dusra number click karo.` : `You already clicked ${n}, pick another number.`, state, boardHtml: boardHtml(g), kind: "game" };
    g.tries++; g.last = n; (g.guessed = g.guessed || []).push(n);
    if (n < g.secret) g.lo = Math.max(g.lo || 1, n + 1); else if (n > g.secret) g.hi = Math.min(g.hi || 100, n - 1);
    if (n === g.secret) {
      const detail = ur ? `Sahi! Number ${n} hi tha, ${g.tries} koshishon mein pakad liya.` : `Correct! It was ${n}, found in ${g.tries} ${g.tries === 1 ? "guess" : "guesses"}.`;
      return endGame(state, "guess", "user", ur, detail);
    }
    if (g.tries >= 10) return endGame(state, "guess", "kelik", ur,
      ur ? `10 koshishen khatam. Number ${g.secret} tha.` : `Out of guesses. The number was ${g.secret}.`);
    const hint = n < g.secret ? (ur ? "Chhota hai — bara number click karo ↑" : "Too low — click a higher number ↑") : (ur ? "Bara hai — chhota number click karo ↓" : "Too high — click a lower number ↓");
    return { reply: `${hint} (${g.tries}/10)`, state, boardHtml: boardHtml(g), kind: "game" };
  }
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { handleCommand, freshState, boardHtml, startGame,
    _test: { tttWinner, tttBest, chLegal, chApply, chBestMove, chParseUserMove, diceMove, CH_START, CHESS_LEVELS, chEval } };
}
