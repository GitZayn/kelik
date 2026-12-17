"use strict";
/**
 * Two-player games: Kelik vs user (Zain 2026-12-17).
 * Tic-tac-toe (minimax), chess (legal moves incl. castling,
 * en passant, promotion, check/mate/stalemate; alpha-beta
 * engine), dice race / ludo-style (snakes + ladders), number
 * guessing, plus Ludo, Connect 4, word guess, memory cards,
 * snake, car race, quiz and rock paper scissors (click-only
 * game screen). Chat + voice moves, EN + Roman Urdu. Pure logic:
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


/* ---------------- more games (Zain 2026-12-17) ---------------- */
const LUDO_PATH=[[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]];
const LUDO_SAFE=[0,8,13,21,26,34,39,47];
const ludoAbs=(side,pos)=>pos<0||pos>50?null:((side==="user"?0:26)+pos)%52;
function ludoMovable(tokens,roll){return tokens.map((pos,i)=>({pos,i})).filter(({pos})=>pos<57&&(pos>=0||roll===6)&&(pos+roll<=57||pos<0)).map(x=>x.i)}
function ludoApply(g,side,idx,roll){
  const mine=side==="user"?g.user:g.kelik, theirs=side==="user"?g.kelik:g.user;
  let pos=mine[idx]; pos=pos<0?0:pos+roll; mine[idx]=pos;
  let captured=0; const abs=ludoAbs(side,pos);
  if(abs!==null&&!LUDO_SAFE.includes(abs)) theirs.forEach((tp,i)=>{if(ludoAbs(side==="user"?"kelik":"user",tp)===abs){theirs[i]=-1;captured++}});
  return {pos,captured,finished:pos===57};
}
function ludoKelikTurn(g,notes){
  let guard=0;
  while(guard++<8){
    const roll=1+Math.floor(Math.random()*6); g.lastKelikRoll=roll;
    const moves=ludoMovable(g.kelik,roll);
    if(!moves.length){notes.push(`Kelik rolled ${roll}, no move.`);return}
    // prefer finish, capture, leave base, then furthest
    let best=moves[0],bestScore=-1;
    for(const i of moves){const copy=JSON.parse(JSON.stringify(g));const r=ludoApply(copy,"kelik",i,roll);
      const sc=(r.finished?100:0)+r.captured*80+(g.kelik[i]<0?50:0)+r.pos;
      if(sc>bestScore){bestScore=sc;best=i}}
    const r=ludoApply(g,"kelik",best,roll);
    notes.push(`Kelik rolled ${roll}, token ${best+1} to ${r.pos===57?"home":r.pos}${r.captured?", captured yours!":""}.`);
    if(g.kelik.every(x=>x===57))return;
    if(roll!==6&&!r.captured&&!r.finished)return;
  }
}
const C4_WIN=(b)=>{const dirs=[[1,0],[0,1],[1,1],[1,-1]];
  for(let r=0;r<6;r++)for(let c=0;c<7;c++){const v=b[r*7+c];if(!v)continue;
    for(const[dc,dr]of dirs){let ok=true;for(let k=1;k<4;k++){const cc=c+dc*k,rr=r+dr*k;if(cc<0||cc>6||rr<0||rr>5||b[rr*7+cc]!==v){ok=false;break}}if(ok)return v}}return b.every(Boolean)?"draw":null};
function c4Drop(b,col,v){for(let r=5;r>=0;r--)if(!b[r*7+col]){b[r*7+col]=v;return r}return -1}
function c4Score(b){let s=0;const dirs=[[1,0],[0,1],[1,1],[1,-1]];
  for(let r=0;r<6;r++)for(let c=0;c<7;c++)for(const[dc,dr]of dirs){let mine=0,theirs=0,empty=0;
    for(let k=0;k<4;k++){const cc=c+dc*k,rr=r+dr*k;if(cc<0||cc>6||rr<0||rr>5){empty=-9;break}const v=b[rr*7+cc];if(v==="K")mine++;else if(v==="U")theirs++;else empty++}
    if(empty<0)continue;if(mine&&!theirs)s+=[0,2,12,90,10000][mine];else if(theirs&&!mine)s-=[0,2,14,110,10000][theirs]}
  for(let r=0;r<6;r++)if(b[r*7+3]==="K")s+=6;return s}
function c4Best(b,depth){let best=-1,bestV=-Infinity;
  const search=(bd,turn,d)=>{const w=C4_WIN(bd);if(w==="K")return 100000+d;if(w==="U")return -100000-d;if(w==="draw"||d===0)return c4Score(bd);
    let v=turn==="K"?-Infinity:Infinity;
    for(const c of[3,2,4,1,5,0,6]){const copy=bd.slice();if(c4Drop(copy,c,turn)<0)continue;const x=search(copy,turn==="K"?"U":"K",d-1);v=turn==="K"?Math.max(v,x):Math.min(v,x)}
    return v};
  for(const c of[3,2,4,1,5,0,6]){const copy=b.slice();if(c4Drop(copy,c,"K")<0)continue;const v=search(copy,"U",depth);if(v>bestV){bestV=v;best=c}}return best}
const WORDS=[["KELIK","Your AI friend"],["WEBSITE","On the internet"],["CHESS","Board game"],["BAKERY","Bread shop"],["SCHOOL","Students go here"],["GARDEN","Flowers grow here"],["ROCKET","Goes to space"],["PIANO","Music instrument"],["RIVER","Flowing water"],["CAMERA","Takes photos"],["ORANGE","Fruit and colour"],["LIBRARY","Books live here"]];
const QUIZ=[
 ["Pakistan ka capital kya hai?",["Karachi","Islamabad","Lahore","Multan"],1],
 ["2 + 2 x 3 = ?",["12","8","10","6"],1],
 ["Sab se bara planet konsa hai?",["Mars","Earth","Jupiter","Venus"],2],
 ["Water ka formula kya hai?",["CO2","H2O","O2","NaCl"],1],
 ["Chess mein kitne khane hote hain?",["32","48","64","81"],2],
 ["UK ka capital kya hai?",["Paris","London","Dublin","Cardiff"],1],
 ["Ek ghante mein kitne minute?",["30","60","90","120"],1],
 ["Suraj kis taraf se nikalta hai?",["West","North","East","South"],2],
 ["HTML kis ke liye hai?",["Web pages","Cooking","Cars","Music"],0],
 ["Baraf kis temperature par pighalti hai?",["0°C","10°C","50°C","100°C"],0]];
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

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
    const targets = g.pendingFrom
      ? new Set(chLegal(g, true).filter((mv) => sqName(mv.from) === g.pendingFrom).map((mv) => mv.to)) : new Set();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const i = sq(f, r), p = g.board[i], light = (f + r) % 2 === 0;
      const mark = targets.has(i) ? `<span style="display:block;width:34%;height:34%;margin:auto;border-radius:50%;background:rgba(20,120,60,.55);pointer-events:none"></span>` : "";
      cells += `<button data-move="${sqName(i)}" aria-label="${sqName(i)}${p !== "." ? " " + CH_NAMES[p.toLowerCase()] : ""}${targets.has(i) ? " legal move" : ""}" style="aspect-ratio:1;font-size:26px;border:none;outline:${g.pendingFrom === sqName(i) ? "3px solid #f59e0b" : targets.has(i) && p !== "." ? "3px solid #14803c" : "none"};outline-offset:-3px;background:${light ? "#e8e0cc" : "#7a9a6d"};color:${isWhite(p) ? "#fff" : "#111"};text-shadow:0 0 2px #000;cursor:pointer;padding:0">${p === "." ? mark : CH_GLYPH[p]}</button>`;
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

  if (g.type === "ludo") {
    const cells={};
    LUDO_PATH.forEach(([x,y],i)=>{cells[x+","+y]={safe:LUDO_SAFE.includes(i),tokens:[]}});
    const homeU=[[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]], homeK=[[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]];
    [...homeU,...homeK].forEach(([x,y])=>cells[x+","+y]={home:true,tokens:[]});
    const baseU=[[1,1],[1,4],[4,1],[4,4]], baseK=[[10,10],[10,13],[13,10],[13,13]];
    const put=(side,tokens,base,home)=>tokens.forEach((pos,i)=>{
      let xy=null; if(pos<0)xy=base[i]; else if(pos<=50)xy=LUDO_PATH[ludoAbs(side,pos)]; else if(pos<57)xy=home[pos-51];
      if(xy){const k=xy[0]+","+xy[1];(cells[k]=cells[k]||{tokens:[]}).tokens.push({side,i,pos})}});
    put("user",g.user,baseU,homeU); put("kelik",g.kelik,baseK,homeK);
    let grid="";
    for(let y=0;y<15;y++)for(let x=0;x<15;x++){const c=cells[x+","+y];
      const bg=!c?(x<6&&y<6?"#3b1d1d":x>8&&y>8?"#123524":"#171718"):c.home?"#3f3f46":c.safe?"#713f12":"#34343a";
      const toks=c?c.tokens.map(t=>{
        const movable=t.side==="user"&&g.roll&&ludoMovable(g.user,g.roll).includes(t.i);
        const style=`width:18px;height:18px;border-radius:50%;border:2px solid ${movable?"#fbbf24":"#fff"};background:${t.side==="user"?"#ef4444":"#22c55e"};color:#fff;font-size:10px;font-weight:800;padding:0;cursor:${movable?"pointer":"default"}`;
        return movable?`<button data-move="ludo:token:${t.i}" aria-label="your token ${t.i+1}" style="${style}">${t.i+1}</button>`:`<span style="${style};display:inline-flex;align-items:center;justify-content:center">${t.i+1}</span>`}).join(""):"";
      grid+=`<div style="aspect-ratio:1;background:${bg};border:1px solid #333;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:1px;min-width:0">${toks}</div>`}
    const tokenBtns=g.roll?ludoMovable(g.user,g.roll).map(i=>`<button data-move="ludo:token:${i}" style="padding:10px 14px;border-radius:999px;border:2px solid #fbbf24;background:#7f1d1d;color:#fff;font-weight:800;cursor:pointer">Token ${i+1} chalao</button>`).join(" "):"";
    return wrap(`<div style="display:grid;grid-template-columns:repeat(15,minmax(0,1fr));gap:1px">${grid}</div>
      <p style="color:#ddd;font-size:14px">Tum <b style="color:#f87171">red</b>, Kelik <b style="color:#4ade80">green</b>. ${g.roll?`Paasa ${g.roll} aya — chamakti goti par click karo.`:"Roll par click karo. 6 aye to goti bahar ayegi."}${g.lastKelikRoll?` Kelik ka aakhri paasa: ${g.lastKelikRoll}.`:""}</p>
      ${g.roll?`<div style="display:flex;gap:8px;flex-wrap:wrap">${tokenBtns}</div>`:`<button data-move="ludo:roll" style="padding:12px 26px;border-radius:999px;border:none;background:#34d399;font-weight:800;cursor:pointer">Roll dice</button>`}
      <p style="color:#aaa;font-size:13px">Ghar pohnchi gotiyan — Tum ${g.user.filter(x=>x===57).length}/4 · Kelik ${g.kelik.filter(x=>x===57).length}/4 · Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`,"Ludo board");
  }
  if (g.type === "connect4") {
    const heads=Array.from({length:7},(_,c)=>`<button data-move="c4:${c}" aria-label="drop in column ${c+1}" style="aspect-ratio:1;border-radius:50%;border:1px dashed #666;background:#1c1c1e;color:#fff;font-weight:800;cursor:pointer">↓</button>`).join("");
    const cells=g.board.map(v=>`<div style="aspect-ratio:1;border-radius:50%;background:${v==="U"?"#ef4444":v==="K"?"#facc15":"#26262a"};border:2px solid #3a3a3c"></div>`).join("");
    return wrap(`<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin-bottom:6px">${heads}</div><div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;background:#1e3a5f;padding:10px;border-radius:16px">${cells}</div><p style="color:#aaa;font-size:13px">Tum red, Kelik yellow. Upar wale teer par click karo, chaar ek line mein jeet. Score — You ${g.score.user} · Kelik ${g.score.kelik} · Draws ${g.score.draws}</p>`,"Connect 4 board");
  }
  if (g.type === "word") {
    const shown=g.word.split("").map(ch=>g.guessed.includes(ch)?ch:"_").join(" ");
    const letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(ch=>{
      const used=g.guessed.includes(ch), good=used&&g.word.includes(ch);
      return `<button data-move="word:${ch}" ${used?"disabled":""} style="aspect-ratio:1;border-radius:10px;border:1px solid #444;background:${good?"#14532d":used?"#3b1d1d":"#232325"};color:${used?"#888":"#fff"};font-weight:800;cursor:${used?"default":"pointer"};min-width:0;padding:0">${ch}</button>`}).join("");
    return wrap(`<p style="color:#aaa;margin:0">Hint: ${esc(g.hint)} · Galtiyan ${g.wrong}/6</p><div style="font-size:38px;letter-spacing:4px;font-weight:900;text-align:center;margin:16px 0">${shown}</div><div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px">${letters}</div><p style="color:#aaa;font-size:13px">Harf par click karo. Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`,"Word guess");
  }
  if (g.type === "memory") {
    const cards=g.cards.map((v,i)=>{
      const open=g.matched.includes(i)||g.open.includes(i);
      return `<button data-move="memory:${i}" aria-label="card ${i+1}" style="aspect-ratio:3/4;border-radius:14px;border:1px solid ${g.matched.includes(i)?"#34d399":"#444"};background:${open?"#14532d":"#232325"};color:#fff;font-size:30px;font-weight:900;cursor:pointer;min-width:0">${open?v:"?"}</button>`}).join("");
    return wrap(`<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${cards}</div><p style="color:#aaa;font-size:13px">Do card click karo, jori dhundo. Moves: ${g.moves} · Joriyan: ${g.matched.length/2}/6 · Score — You ${g.score.user}</p>`,"Memory cards");
  }
  if (g.type === "snake") {
    const body=new Set(g.snake.map(p=>p[0]+","+p[1])); let cells="";
    for(let y=0;y<15;y++)for(let x=0;x<15;x++){const k=x+","+y;
      cells+=`<div style="aspect-ratio:1;background:${g.food[0]===x&&g.food[1]===y?"#ef4444":body.has(k)?(g.snake[0][0]===x&&g.snake[0][1]===y?"#a7f3d0":"#22c55e"):"#171718"};border-radius:3px"></div>`}
    const btn=(d,label)=>`<button data-move="snake:${d}" aria-label="${d}" style="width:64px;height:54px;border-radius:14px;border:1px solid #444;background:#232325;color:#fff;font-size:22px;font-weight:900;cursor:pointer">${label}</button>`;
    return wrap(`<div data-autotick="snake:tick:380" style="display:grid;grid-template-columns:repeat(15,minmax(0,1fr));gap:2px">${cells}</div>
      <div style="display:grid;grid-template-columns:repeat(3,64px);gap:6px;justify-content:center;margin-top:12px"><span></span>${btn("up","↑")}<span></span>${btn("left","←")}${btn("down","↓")}${btn("right","→")}</div>
      <p style="color:#aaa;font-size:13px;text-align:center">Laal khana khao, deewar ya khud se takrana nahi. Lambai ${g.snake.length}/10 · Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`,"Snake game");
  }
  if (g.type === "car") {
    let rows="";
    for(let r=0;r<8;r++){let laneCells="";
      for(let lane=0;lane<3;lane++){
        const obstacle=g.obstacles.some(o=>o.lane===lane&&o.row===r);
        const car=r===7&&lane===g.lane;
        laneCells+=`<div style="height:44px;background:${lane===1?"#26262a":"#1c1c1e"};border-left:2px dashed #555;border-right:2px dashed #555;display:flex;align-items:center;justify-content:center;font-size:26px;color:${car?"#34d399":"#f59e0b"};font-weight:900">${car?"▲":obstacle?"■":""}</div>`}
      rows+=`<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr))">${laneCells}</div>`}
    return wrap(`<div data-autotick="car:tick:520" style="border-radius:16px;overflow:hidden;border:1px solid #444">${rows}</div>
      <div style="display:flex;gap:12px;justify-content:center;margin-top:12px"><button data-move="car:left" style="width:92px;height:56px;border-radius:16px;border:1px solid #444;background:#232325;color:#fff;font-size:26px;font-weight:900;cursor:pointer">←</button><button data-move="car:right" style="width:92px;height:56px;border-radius:16px;border:1px solid #444;background:#232325;color:#fff;font-size:26px;font-weight:900;cursor:pointer">→</button></div>
      <p style="color:#aaa;font-size:13px;text-align:center">Peeli rukawat se bacho. Fasla ${g.distance}/30 · Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`,"Car race");
  }
  if (g.type === "quiz") {
    const q=QUIZ[g.index];
    if(!q)return wrap(`<p style="color:#ddd">Quiz khatam.</p>`,"Quiz");
    const opts=q[1].map((o,i)=>`<button data-move="quiz:${i}" style="display:block;width:100%;text-align:left;padding:15px 18px;margin:0 0 10px;border-radius:16px;border:1px solid #444;background:#232325;color:#fff;font-size:17px;font-weight:700;cursor:pointer">${"ABCD"[i]}. ${esc(o)}</button>`).join("");
    return wrap(`<p style="color:#aaa;margin:0">Sawal ${g.index+1}/${QUIZ.length} · Tum ${g.correct} sahi · Kelik ${g.kelikPoints}</p><h3 style="color:#fff;font-size:24px;margin:14px 0">${esc(q[0])}</h3>${opts}<p style="color:#aaa;font-size:13px">Jawab par click karo. Score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`,"Quiz");
  }
  if (g.type === "rps") {
    const btn=(v,label,mark)=>`<button data-move="rps:${v}" style="flex:1;padding:20px 6px;border-radius:18px;border:1px solid #444;background:#232325;color:#fff;font-weight:900;font-size:17px;cursor:pointer"><span style="font-size:34px;display:block">${mark}</span>${label}</button>`;
    return wrap(`<div style="display:flex;gap:10px">${btn("rock","Rock","●")}${btn("paper","Paper","■")}${btn("scissors","Scissors","✂")}</div>
      <p style="color:#ddd;font-size:16px;text-align:center">${g.last?`Tum: ${g.last.user} · Kelik: ${g.last.kelik} — ${esc(g.last.result)}`:"Ek par click karo."}</p>
      <p style="color:#aaa;font-size:13px;text-align:center">Pehle 5 jeetne wala match jeetega. Round score — Tum ${g.userWins} · Kelik ${g.kelikWins} · Barabar ${g.draws}<br>Match score — You ${g.score.user} · Kelik ${g.score.kelik}</p>`,"Rock paper scissors");
  }
  return "";
}

/* ---------------- session / commands ---------------- */
const GAME_TYPES=["ttt","chess","dice","guess","ludo","connect4","word","memory","snake","car","quiz","rps"];
function freshState() { const score={}; for(const t of GAME_TYPES)score[t]={user:0,kelik:0,draws:0};
  return { game: null, chessLevel: "medium", score }; }
function ensureScores(state){state.score=state.score||{};for(const t of GAME_TYPES)if(!state.score[t])state.score[t]={user:0,kelik:0,draws:0};return state}
function startGame(type, state, ur) {
  const score = state.score[type];
  if (type === "ttt") state.game = { type, board: Array(9).fill(""), score };
  if (type === "chess") state.game = { type, board: CH_START.slice(), castling: "KQkq", ep: -1, score, pendingFrom: null, level: CHESS_LEVELS[state.chessLevel] ? state.chessLevel : "medium" };
  if (type === "dice") state.game = { type, user: 0, kelik: 0, score };
  if (type === "guess") state.game = { type, secret: 1 + Math.floor(Math.random() * 100), tries: 0, last: null, lo: 1, hi: 100, guessed: [], score };

  if (type === "ludo") state.game = { type, user:[-1,-1,-1,-1], kelik:[-1,-1,-1,-1], roll:null, lastKelikRoll:null, score };
  if (type === "connect4") state.game = { type, board:Array(42).fill(""), score };
  if (type === "word") { const w=WORDS[Math.floor(Math.random()*WORDS.length)]; state.game={type,word:w[0],hint:w[1],guessed:[],wrong:0,score}; }
  if (type === "memory") state.game={type,cards:shuffle(["★","●","▲","■","♥","◆","★","●","▲","■","♥","◆"]),open:[],matched:[],moves:0,score};
  if (type === "snake") state.game={type,snake:[[7,7],[6,7],[5,7]],dir:[1,0],food:[11,7],score};
  if (type === "car") state.game={type,lane:1,distance:0,obstacles:[{lane:0,row:1},{lane:2,row:4}],score};
  if (type === "quiz") state.game={type,index:0,correct:0,kelikPoints:0,score};
  if (type === "rps") state.game={type,userWins:0,kelikWins:0,draws:0,last:null,score};
  const intro = {
    ttt: ur ? "Tic-tac-toe shuru! Tum X ho, main O. Box par click karo." : "Tic-tac-toe started. You are X, I am O. Tap a box.",
    chess: ur ? `Chess shuru! Level ${CHESS_LEVELS[state.game.level||state.chessLevel||"medium"].label} hai, upar se badal sakte ho. Tum White ho, pehli chaal tumhari.` : `Chess started on ${CHESS_LEVELS[state.game.level||state.chessLevel||"medium"].label}. Change the level above any time. You are White and move first.`,
    dice: ur ? "Dice race shuru! 100 tak pehle pohnchna hai, seedhi upar, saanp neeche. Roll dice par click karo." : "Dice race started. First to 100 wins — ladders up, snakes down. Tap Roll dice.",
    guess: ur ? "Main ne 1 se 100 tak ek number socha hai. Number par click karo!" : "I am thinking of a number from 1 to 100. Click a number!",

    ludo: ur ? "Ludo shuru! Tum red, main green. Roll par click karo, 6 aye to goti bahar." : "Ludo started. You are red, I am green. Tap Roll; a 6 brings a token out.",
    connect4: ur ? "Connect 4 shuru! Tum red ho, column ke teer par click karo." : "Connect 4 started. You are red; tap a column arrow.",
    word: ur ? "Word guess shuru! Hint dekho aur harf click karo." : "Word guess started. Use the hint and tap letters.",
    memory: ur ? "Memory cards shuru! Do card click karke joriyan dhundo." : "Memory cards started. Tap two cards and find the pairs.",
    snake: ur ? "Snake shuru! Teeron se chalao, laal khana khao." : "Snake started. Steer with the arrows and eat the red food.",
    car: ur ? "Car race shuru! Left right click karke rukawat se bacho." : "Car race started. Tap left and right to dodge.",
    quiz: ur ? "Quiz shuru! Sahi jawab par click karo." : "Quiz started. Tap the correct answer.",
    rps: ur ? "Rock paper scissors shuru! Ek par click karo, pehle 5 jeetne wala jeetega." : "Rock paper scissors started. Tap one; first to 5 wins.",
  }[type];
  return { reply: intro, state, boardHtml: boardHtml(state.game), kind: "game" };
}
function endGame(state, type, result, ur, detail) {
  const s = state.score[type];
  if (result === "user") s.user++; else if (result === "kelik") s.kelik++; else s.draws++;
  const line = result === "user" ? (ur ? "Tum jeet gaye! Mubarak ho." : "You win! Well played.")
    : result === "kelik" ? (ur ? "Main jeet gaya! Agli dafa pakka." : "I win this one. Good game!")
    : (ur ? "Barabar ho gaya." : "It is a draw.");
  const reply = `${detail ? detail + " " : ""}${line} Score — You ${s.user} · Kelik ${s.kelik}${["ttt","chess","connect4","quiz","rps"].includes(type) ? ` · Draws ${s.draws}` : ""}. ${ur ? "Dobara khelne ke liye Rematch par click karo." : "Tap Rematch to play again."}`;
  // Finished board: no autotick (snake/car timer must stop),
  // Rematch / Games menu stay clickable.
  const html = boardHtml(state.game).replace(/\sdata-autotick="[^"]*"/g, "");
  state.lastType = type; state.game = null;
  return { reply, state, boardHtml: html, kind: "game" };
}

function handleCommand(text, state) {
  const t = String(text || "").trim();
  if (!t) return null;
  state = ensureScores(state && state.score ? state : freshState());
  const ur = urdu(t), low = t.toLowerCase();
  const g = state.game;

  const startMatch = /^[a-z0-9]+:/.test(low) && !low.startsWith("start:") ? null :
    /\b(tic.?tac.?toe|naughts and crosses|zero kata|zero kaata)\b/.test(low) ? "ttt"
    : /\b(chess|shatranj)\b/.test(low) && /\b(play|khelo|khel|start|shuru|game|mere sath|with me)\b/.test(low) ? "chess"
    : /\bludo\b/.test(low) ? "ludo"
    : /\b(connect ?4|connect four|chaar golay)\b/.test(low) ? "connect4"
    : /\b(word guess|hangman|lafz guess|harf guess)\b/.test(low) ? "word"
    : /\b(memory cards|memory game|jori dhundo)\b/.test(low) ? "memory"
    : /\b(snake game|saanp game|snake khelo)\b/.test(low) ? "snake"
    : /\b(car race|car game|race game)\b/.test(low) ? "car"
    : /\b(quiz|sawal jawab)\b/.test(low) && /\b(play|khelo|khel|start|shuru|game|mere sath|with me)\b/.test(low) ? "quiz"
    : /\b(rock paper scissors|pathar kagaz qainchi)\b/.test(low) ? "rps"
    : /\b(dice|paasa|pasa)\b/.test(low) && /\b(play|khelo|khel|start|shuru|game|race|mere sath|with me)\b/.test(low) ? "dice"
    : /\b(number guessing|guessing game|number socho|andaza lagao|guess the number)\b/.test(low) ? "guess"
    : /\b(two.?player|mere sath game|game khelo mere sath|play (a )?game with me|game khelte hain|games? khelo|games? kholo|open games?|play games?|koi game|game start karo|games? menu)\b/.test(low) ? "menu"
    : null;
  const levelMatch = /^level:(easy|medium|hard|expert)$/.exec(low)
    || (/(chess|shatranj|level)/.test(low) ? /\b(easy|medium|hard|expert|asaan|mushkil)\b/.exec(low) : null);
  if (levelMatch) {
    const map = { asaan: "easy", mushkil: "hard" };
    const lvl = map[levelMatch[1]] || levelMatch[1];
    state.chessLevel = lvl;
    if (g && g.type === "chess") { g.level = lvl;
      return { reply: ur ? `Chess level ${CHESS_LEVELS[lvl].label} kar diya, yaad rahega.` : `Chess level set to ${CHESS_LEVELS[lvl].label}. I will remember it.`,
        state, boardHtml: boardHtml(g), kind: "game" }; }
    // No chess on screen: "chess level hard karo" opens chess at
    // that level on the game screen (never a blank screen). A
    // bare level word during another game only remembers it.
    if (!g || /\b(chess|shatranj)\b/.test(low)) return startGame("chess", state, ur);
    return { reply: ur ? `Chess level ${CHESS_LEVELS[lvl].label} yaad kar liya.` : `Chess level ${CHESS_LEVELS[lvl].label} remembered.`,
      state, boardHtml: boardHtml(g), kind: "game" };
  }
  const clickStart = /^start:(ttt|chess|dice|guess|ludo|connect4|word|memory|snake|car|quiz|rps|menu)$/.exec(low);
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

        + btn("ludo", "Ludo", "Asal board — paasa roll karo, goti click karke chalao")
        + btn("connect4", "Connect 4", "Chaar golay ek line mein — column click karo")
        + btn("word", "Word guess", "Hint dekho, harf click karke lafz pakdo")
        + btn("memory", "Memory cards", "Card click karke joriyan dhundo")
        + btn("snake", "Snake", "Teeron se chalao, khana khao")
        + btn("car", "Car race", "Left right click, rukawat se bacho")
        + btn("quiz", "Quiz", "Sawal ka sahi jawab click karo")
        + btn("rps", "Rock paper scissors", "Pathar, kagaz ya qainchi click karo")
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
    // Click-only tap-two-squares: tap your own (white) piece to
    // select/reselect, tap a highlighted square to move, tap the
    // selected piece again to deselect. Empty/black square first
    // never becomes a selection; illegal destination keeps the
    // selection and answers with click guidance, never typing.
    const squares = low.match(/[a-h][1-8]/g) || [];
    let moveText = t;
    if (squares.length === 1 && !/\b(pawn|knight|bishop|rook|queen|king)\b/.test(low)) {
      const clicked = squares[0], piece = g.board[parseSq(clicked)];
      if (piece !== "." && isWhite(piece)) {
        if (g.pendingFrom === clicked) { g.pendingFrom = null;
          return { reply: ur ? "Selection khatam. Apne mohre par click karo." : "Deselected. Tap one of your pieces.", state, boardHtml: boardHtml(g), kind: "game" }; }
        g.pendingFrom = clicked;
        return { reply: ur ? `${clicked} chuna. Ab chamakte khane par click karo.` : `${clicked} selected. Now tap a highlighted square.`, state, boardHtml: boardHtml(g), kind: "game" };
      }
      if (!g.pendingFrom)
        return { reply: ur ? "Pehle apne safed mohre par click karo, phir jahan chalana hai wahan." : "Tap one of your white pieces first, then tap where it goes.", state, boardHtml: boardHtml(g), kind: "game" };
      moveText = `${g.pendingFrom} to ${clicked}`;
    }
    const m = chParseUserMove(g, moveText);
    if (!m) {
      if (/\b[a-h][1-8]\b/.test(low) || /\b(castle|pawn|knight|bishop|rook|queen|king)\b/.test(low))
        return { reply: ur ? "Ye chaal nahi chal sakti. Chamakta khana click karo, ya dusra mohra chuno." : "That move is not legal. Tap a highlighted square, or tap another piece.", state, boardHtml: boardHtml(g), kind: "game" };
      return null;
    }
    g.pendingFrom = null;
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

  if (g.type === "ludo") {
    if (low === "ludo:roll") {
      if (g.roll) return { reply: ur?"Pehle goti chalao.":"Move a token first.", state, boardHtml: boardHtml(g), kind:"game" };
      g.roll=1+Math.floor(Math.random()*6);
      const moves=ludoMovable(g.user,g.roll);
      if(!moves.length){const notes=[ur?`Paasa ${g.roll} aya, koi goti nahi chal sakti.`:`You rolled ${g.roll}, no token can move.`];g.roll=null;ludoKelikTurn(g,notes);
        if(g.kelik.every(x=>x===57))return endGame(state,"ludo","kelik",ur,notes.join(" "));
        return {reply:notes.join(" "),state,boardHtml:boardHtml(g),kind:"game"}}
      return {reply:ur?`Paasa ${g.roll} aya. Chamakti goti par click karo.`:`You rolled ${g.roll}. Tap a highlighted token.`,state,boardHtml:boardHtml(g),kind:"game"};
    }
    const m=/^ludo:token:([0-3])$/.exec(low);
    if(!m||!g.roll)return null;
    const idx=+m[1]; if(!ludoMovable(g.user,g.roll).includes(idx))
      return {reply:ur?"Ye goti nahi chal sakti, chamakti goti chuno.":"That token cannot move; choose a highlighted one.",state,boardHtml:boardHtml(g),kind:"game"};
    const roll=g.roll; g.roll=null;
    const r=ludoApply(g,"user",idx,roll);
    const notes=[ur?`Goti ${idx+1} ${r.pos===57?"ghar pohnch gayi":r.pos+" par gayi"}${r.captured?", Kelik ki goti kaat di!":""}.`:`Token ${idx+1} to ${r.pos===57?"home":r.pos}${r.captured?", captured Kelik!":""}.`];
    if(g.user.every(x=>x===57))return endGame(state,"ludo","user",ur,notes.join(" "));
    if(roll===6||r.captured||r.finished){notes.push(ur?"Ek aur baari mili, phir roll karo.":"Bonus turn — roll again.");
      return {reply:notes.join(" "),state,boardHtml:boardHtml(g),kind:"game"}}
    ludoKelikTurn(g,notes);
    if(g.kelik.every(x=>x===57))return endGame(state,"ludo","kelik",ur,notes.join(" "));
    notes.push(ur?"Ab tumhari baari, roll karo.":"Your turn — roll.");
    return {reply:notes.join(" "),state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "connect4") {
    const m=/^c4:([0-6])$/.exec(low); if(!m)return null;
    const col=+m[1]; if(c4Drop(g.board,col,"U")<0)return {reply:ur?"Ye column bhar gaya hai.":"That column is full.",state,boardHtml:boardHtml(g),kind:"game"};
    let w=C4_WIN(g.board); if(w)return endGame(state,"connect4",w==="U"?"user":"draw",ur);
    const k=c4Best(g.board,4); c4Drop(g.board,k,"K");
    w=C4_WIN(g.board); if(w)return endGame(state,"connect4",w==="K"?"kelik":"draw",ur,ur?`Maine column ${k+1} mein dala.`:`I dropped in column ${k+1}.`);
    return {reply:ur?`Maine column ${k+1} mein dala. Ab tum.`:`I dropped in column ${k+1}. Your turn.`,state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "word") {
    const m=/^word:([a-z])$/.exec(low); if(!m)return null;
    const ch=m[1].toUpperCase(); if(g.guessed.includes(ch))return {reply:ur?"Ye harf pehle click kiya tha.":"Already tried that letter.",state,boardHtml:boardHtml(g),kind:"game"};
    g.guessed.push(ch); const good=g.word.includes(ch); if(!good)g.wrong++;
    if(g.word.split("").every(c=>g.guessed.includes(c)))return endGame(state,"word","user",ur,ur?`Lafz ${g.word} tha, pakad liya!`:`The word was ${g.word} — got it!`);
    if(g.wrong>=6)return endGame(state,"word","kelik",ur,ur?`6 galtiyan ho gayin. Lafz ${g.word} tha.`:`Six misses. The word was ${g.word}.`);
    return {reply:good?(ur?`Sahi harf ${ch}!`:`Good, ${ch} is in it.`):(ur?`${ch} nahi hai. Galtiyan ${g.wrong}/6.`:`No ${ch}. Misses ${g.wrong}/6.`),state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "memory") {
    const m=/^memory:(\d{1,2})$/.exec(low); if(!m)return null;
    const i=+m[1]; if(i>11||g.matched.includes(i))return null;
    if(g.open.length===2)g.open=[];
    if(g.open.includes(i))return {reply:ur?"Dusra card click karo.":"Tap a different card.",state,boardHtml:boardHtml(g),kind:"game"};
    g.open.push(i);
    if(g.open.length<2)return {reply:ur?"Ek aur card click karo.":"Tap one more card.",state,boardHtml:boardHtml(g),kind:"game"};
    g.moves++; const [a,b]=g.open;
    if(g.cards[a]===g.cards[b]){g.matched.push(a,b);g.open=[];
      if(g.matched.length===12)return endGame(state,"memory","user",ur,ur?`Saari joriyan mil gayin, ${g.moves} moves mein!`:`All pairs found in ${g.moves} moves!`);
      return {reply:ur?"Jori mil gayi!":"Pair found!",state,boardHtml:boardHtml(g),kind:"game"}}
    return {reply:ur?"Jori nahi mili, yaad rakho aur phir click karo.":"No match — remember them and tap again.",state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "snake") {
    const dirs={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
    const m=/^snake:(up|down|left|right|tick)$/.exec(low); if(!m)return null;
    if(m[1]!=="tick"){const d=dirs[m[1]];
      if(!(g.snake.length>1&&d[0]===-g.dir[0]&&d[1]===-g.dir[1]))g.dir=d;
      return {reply:ur?"Rukh badal diya.":"Direction changed.",state,boardHtml:boardHtml(g),kind:"game"}}
    const head=[g.snake[0][0]+g.dir[0],g.snake[0][1]+g.dir[1]];
    if(head[0]<0||head[0]>14||head[1]<0||head[1]>14||g.snake.some(p=>p[0]===head[0]&&p[1]===head[1]))
      return endGame(state,"snake","kelik",ur,ur?`Takra gaya! Lambai ${g.snake.length} thi.`:`Crash! Length was ${g.snake.length}.`);
    g.snake.unshift(head);
    if(head[0]===g.food[0]&&head[1]===g.food[1]){
      if(g.snake.length>=10)return endGame(state,"snake","user",ur,ur?"Lambai 10 ho gayi!":"Length 10 reached!");
      do{g.food=[Math.floor(Math.random()*15),Math.floor(Math.random()*15)]}while(g.snake.some(p=>p[0]===g.food[0]&&p[1]===g.food[1]));
      return {reply:ur?`Khana kha liya, lambai ${g.snake.length}.`:`Food eaten, length ${g.snake.length}.`,state,boardHtml:boardHtml(g),kind:"game"}}
    g.snake.pop();
    return {reply:ur?"Snake chal raha hai, teeron se chalao.":"Snake moving — steer with the arrows.",state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "car") {
    const m=/^car:(left|right|tick)$/.exec(low); if(!m)return null;
    if(m[1]==="left")g.lane=Math.max(0,g.lane-1);
    if(m[1]==="right")g.lane=Math.min(2,g.lane+1);
    if(m[1]!=="tick")return {reply:ur?"Car "+(m[1]==="left"?"left":"right")+" gayi.":"Car moved "+m[1]+".",state,boardHtml:boardHtml(g),kind:"game"};
    g.distance++; g.obstacles.forEach(o=>o.row++);
    if(g.obstacles.some(o=>o.row===7&&o.lane===g.lane))
      return endGame(state,"car","kelik",ur,ur?`Rukawat se takra gaya, fasla ${g.distance}.`:`Crashed at distance ${g.distance}.`);
    g.obstacles=g.obstacles.filter(o=>o.row<8);
    if(g.distance>=30)return endGame(state,"car","user",ur,ur?"Race poori kar li!":"Race finished!");
    if(Math.random()<0.55)g.obstacles.push({lane:Math.floor(Math.random()*3),row:0});
    return {reply:ur?`Fasla ${g.distance}/30, bachte raho.`:`Distance ${g.distance}/30, keep dodging.`,state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "quiz") {
    const m=/^quiz:([0-3])$/.exec(low); if(!m)return null;
    const q=QUIZ[g.index]; if(!q)return null;
    const right=+m[1]===q[2]; if(right)g.correct++; else g.kelikPoints++;
    g.index++;
    const note=right?(ur?"Sahi jawab!":"Correct!"):(ur?`Galat. Sahi jawab: ${q[1][q[2]]}.`:`Wrong. Correct: ${q[1][q[2]]}.`);
    if(g.index>=QUIZ.length){
      const result=g.correct>g.kelikPoints?"user":g.correct<g.kelikPoints?"kelik":"draw";
      return endGame(state,"quiz",result,ur,`${note} ${ur?"Final":"Final"} — Tum ${g.correct}, Kelik ${g.kelikPoints}.`)}
    return {reply:note,state,boardHtml:boardHtml(g),kind:"game"};
  }
  if (g.type === "rps") {
    const m=/^rps:(rock|paper|scissors)$/.exec(low); if(!m)return null;
    const user=m[1], kelik=["rock","paper","scissors"][Math.floor(Math.random()*3)];
    const beats={rock:"scissors",paper:"rock",scissors:"paper"};
    let result;
    if(user===kelik){g.draws++;result=ur?"Barabar!":"Draw!"}
    else if(beats[user]===kelik){g.userWins++;result=ur?"Ye round tumhara!":"Round yours!"}
    else{g.kelikWins++;result=ur?"Ye round mera!":"Round mine!"}
    g.last={user,kelik,result};
    if(g.userWins>=5||g.kelikWins>=5)
      return endGame(state,"rps",g.userWins>=5?"user":"kelik",ur,`${user} vs ${kelik}. ${result} ${g.userWins}-${g.kelikWins}.`);
    return {reply:`${user} vs ${kelik}. ${result} ${g.userWins}-${g.kelikWins}.`,state,boardHtml:boardHtml(g),kind:"game"};
  }
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { handleCommand, freshState, boardHtml, startGame,
    _test: { tttWinner, tttBest, chLegal, chApply, chBestMove, chParseUserMove, diceMove, CH_START, CHESS_LEVELS, chEval, ludoMovable, ludoApply, C4_WIN, c4Drop, c4Best, QUIZ, WORDS } };
}
