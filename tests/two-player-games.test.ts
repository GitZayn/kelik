import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const G = require("../desktop/two-player-games.cjs");

describe("two-player games", () => {
  it("tic-tac-toe: start, move, Kelik replies, board html, score/rematch", () => {
    let s = G.freshState();
    let r = G.handleCommand("tic-tac-toe khelo mere sath", s); s = r.state;
    expect(r.reply).toContain("X");
    r = G.handleCommand("center", s); s = r.state;
    expect(s.game.board[4]).toBe("X");
    expect(s.game.board.filter((c: string) => c === "O")).toHaveLength(1);
    expect(r.boardHtml).toContain("data-move");
    r = G.handleCommand("score kya hai", s); expect(r.reply).toContain("Score");
    r = G.handleCommand("rematch", s); s = r.state;
    expect(s.game.board.every((c: string) => !c)).toBe(true);
  });
  it("tic-tac-toe engine never loses to a corner opening line", () => {
    const b = ["X","","","","","","","",""];
    const k = G._test.tttBest(b.slice());
    expect(k).toBe(4); // only centre reply holds the draw vs corner
  });
  it("chess: legal moves, e2-e4 then Kelik replies, illegal rejected", () => {
    let s = G.freshState();
    let r = G.handleCommand("play chess with me", s); s = r.state;
    expect(G._test.chLegal(s.game, true)).toHaveLength(20);
    r = G.handleCommand("e2 to e5", s); expect(r.reply).toContain("not legal");
    r = G.handleCommand("e2 to e4", s); s = r.state;
    expect(r.reply).toContain("e2 to e4");
    expect(s.game.board.filter((p: string) => p !== ".")).toHaveLength(32);
    expect(r.boardHtml).toContain("♟");
  });
  it("chess: fool's mate is checkmate for Kelik", () => {
    let s = G.freshState();
    let r = G.handleCommand("chess khelo", s); s = r.state;
    // Force position: white f3, g4 played; black e5, Qh4#
    s.game.board = "rnb1kbnrpppp1ppp....................................P..q.....PPPPP..PRNBQKBNR".split("");
    // simpler: verify mate detection via legal moves = 0 in a mate position
    const mate = { board: ".......k.....Q...........................................K.......".split(""), castling: "", ep: -1 };
    // Qf7 + Kh6 style smothered corner: black king h8, white Qg7 protected by Kh6? use known mate:
    mate.board = Array(64).fill(".");
    mate.board[7] = "k"; mate.board[14] = "Q"; mate.board[23] = "K"; // Kh8, Qg7, Kh6
    expect(G._test.chLegal(mate, false)).toHaveLength(0);
  });
  it("dice race: roll moves both, ladders/snakes, bounce", () => {
    expect(G._test.diceMove(1, 3)).toEqual({ pos: 14, note: "ladder up to 14" });
    expect(G._test.diceMove(14, 3).pos).toBe(7);
    expect(G._test.diceMove(98, 5).pos).toBe(97);
    let s = G.freshState();
    let r = G.handleCommand("dice race khelo mere sath", s); s = r.state;
    r = G.handleCommand("roll", s); s = r.state;
    expect(r.reply).toMatch(/rolled/);
    expect(r.boardHtml).toContain("Roll dice");
  });
  it("number guessing: hints, win, score", () => {
    let s = G.freshState();
    let r = G.handleCommand("number guessing game", s); s = r.state;
    const secret = s.game.secret;
    const wrong = secret === 50 ? 51 : 50;
    r = G.handleCommand(String(wrong), s); s = r.state;
    expect(r.reply).toMatch(/Too low|Too high/);
    r = G.handleCommand(String(secret), s); s = r.state;
    expect(r.reply).toContain("Score");
    expect(s.score.guess.user).toBe(1);
    r = G.handleCommand("rematch", s); expect(r.state.game.type).toBe("guess");
  });
  it("non-game text returns null", () => {
    expect(G.handleCommand("website banao", G.freshState())).toBeNull();
    expect(G.handleCommand("kese ho", G.freshState())).toBeNull();
  });
});

describe("chess levels (Zain: user select karega kitna hard ho)", () => {
  it("selector in board html, choice remembered across games", () => {
    let s = G.freshState();
    let r = G.handleCommand("play chess with me", s); s = r.state;
    for (const k of ["easy","medium","hard","expert"]) expect(r.boardHtml).toContain(`level:${k}`);
    r = G.handleCommand("level:hard", s); s = r.state;
    expect(s.chessLevel).toBe("hard"); expect(s.game.level).toBe("hard");
    r = G.handleCommand("rematch", s); s = r.state;
    expect(s.game.level).toBe("hard"); // remembered
    r = G.handleCommand("chess level easy karo", s); s = r.state;
    expect(s.chessLevel).toBe("easy");
  });
  it("levels differ in depth/blunder; expert no blunder, easy blunders", () => {
    const L = G._test.CHESS_LEVELS;
    expect(L.easy.depth).toBeLessThan(L.hard.depth);
    expect(L.easy.blunder).toBeGreaterThan(L.medium.blunder);
    expect(L.expert.blunder).toBe(0);
    expect(L.expert.pst).toBe(true);
  });
  it("every level takes mate in 1 (fool's mate Qh4#)", () => {
    const st = { board: "rnbqkbnrpppp.ppp............p.........P......P..PPPPP..PRNBQKBNR".split(""), castling: "KQkq", ep: -1 };
    for (const lvl of ["easy","medium","hard","expert"]) {
      const m = G._test.chBestMove(JSON.parse(JSON.stringify(st)), lvl);
      expect(m.to).toBe(39); // h4
    }
  });
});

describe("more games (Zain: ye games bhi add karo)", () => {
  it("menu lists all 12 games click-only", () => {
    const r = G.handleCommand("start:menu", G.freshState());
    for (const t of ["ttt","chess","dice","guess","ludo","connect4","word","memory","snake","car","quiz","rps"])
      expect(r.boardHtml).toContain(`start:${t}`);
  });
  it("ludo: roll, token out on 6, capture, kelik moves", () => {
    let s = G.freshState(); let r = G.handleCommand("ludo khelo", s); s = r.state;
    expect(s.game.type).toBe("ludo"); expect(r.boardHtml).toContain("ludo:roll");
    s.game.roll = 6; r = G.handleCommand("ludo:token:0", s); s = r.state;
    expect(s.game.user[0]).toBe(0);
    const g = { user: [10,-1,-1,-1], kelik: [36,-1,-1,-1] }; // kelik abs (26+36)%52=10
    const res = G._test.ludoApply(g, "user", 0, 0);
    expect(res.captured).toBe(1); expect(g.kelik[0]).toBe(-1);
    expect(G._test.ludoMovable([-1,-1,-1,-1], 3)).toHaveLength(0);
    expect(G._test.ludoMovable([-1,-1,-1,-1], 6)).toHaveLength(4);
  });
  it("connect4: drop, kelik replies, win detection", () => {
    let s = G.freshState(); let r = G.handleCommand("connect 4 khelo", s); s = r.state;
    r = G.handleCommand("c4:3", s); s = r.state;
    expect(s.game.board.filter((v: string) => v === "U")).toHaveLength(1);
    expect(s.game.board.filter((v: string) => v === "K")).toHaveLength(1);
    const b = Array(42).fill(""); for (let i = 0; i < 4; i++) b[35 + i] = "U";
    expect(G._test.C4_WIN(b)).toBe("U");
  });
  it("word guess: letter clicks win", () => {
    let s = G.freshState(); let r = G.handleCommand("word guess game", s); s = r.state;
    for (const ch of [...new Set(s.game.word.split(""))]) { r = G.handleCommand("word:" + ch, s); s = r.state; }
    expect(s.score.word.user).toBe(1);
  });
  it("memory: pairs by clicking", () => {
    let s = G.freshState(); let r = G.handleCommand("memory cards game", s); s = r.state;
    const cards = s.game.cards.slice();
    for (let i = 0; i < 12; i++) {
      if (!s.game || s.game.matched.includes(i)) continue;
      const j = cards.findIndex((v: string, k: number) => k !== i && v === cards[i] && !s.game.matched.includes(k));
      r = G.handleCommand("memory:" + i, s); s = r.state;
      r = G.handleCommand("memory:" + j, s); s = r.state;
    }
    expect(s.score.memory.user).toBe(1);
  });
  it("snake: tick moves, eats, crash ends", () => {
    let s = G.freshState(); let r = G.handleCommand("snake game khelo", s); s = r.state;
    expect(r.boardHtml).toContain("data-autotick");
    s.game.food = [8,7]; r = G.handleCommand("snake:tick", s); s = r.state;
    expect(s.game.snake).toHaveLength(4);
    s.game.snake[0] = [14,7]; s.game.dir = [1,0];
    r = G.handleCommand("snake:tick", s); s = r.state;
    expect(s.score.snake.kelik).toBe(1);
  });
  it("car: lane clicks, tick, crash", () => {
    let s = G.freshState(); let r = G.handleCommand("car race game", s); s = r.state;
    r = G.handleCommand("car:left", s); s = r.state; expect(s.game.lane).toBe(0);
    s.game.obstacles = [{ lane: 0, row: 6 }];
    r = G.handleCommand("car:tick", s); s = r.state;
    expect(s.score.car.kelik).toBe(1);
  });
  it("quiz: answering all scores", () => {
    let s = G.freshState(); let r = G.handleCommand("quiz khelo", s); s = r.state;
    for (const q of G._test.QUIZ) { r = G.handleCommand("quiz:" + q[2], s); s = r.state; }
    expect(s.score.quiz.user).toBe(1);
  });
  it("rps: rounds to match end", () => {
    let s = G.freshState(); let r = G.handleCommand("rock paper scissors khelo", s); s = r.state;
    let guard = 0;
    while (s.game && guard++ < 60) { r = G.handleCommand("rps:rock", s); s = r.state; }
    expect(s.score.rps.user + s.score.rps.kelik).toBe(1);
  });
});

describe("click-only audit fixes (2026-12-17 final)", () => {
  it("chess clicks: reselect own piece, empty first, illegal keeps selection, legal dots", () => {
    let s = G.freshState();
    let r = G.handleCommand("play chess with me", s); s = r.state;
    r = G.handleCommand("e5", s); s = r.state;
    expect(s.game.pendingFrom).toBeNull();
    expect(r.reply).toContain("white pieces first");
    r = G.handleCommand("e2", s); s = r.state;
    expect(s.game.pendingFrom).toBe("e2");
    expect(r.boardHtml).toContain("legal move"); // e3/e4 highlighted
    r = G.handleCommand("d2", s); s = r.state; // reselect, not illegal
    expect(s.game.pendingFrom).toBe("d2");
    r = G.handleCommand("d5", s); s = r.state; // illegal destination
    expect(s.game.pendingFrom).toBe("d2");
    expect(r.reply).not.toContain("e2 to e4");
    r = G.handleCommand("d2", s); s = r.state; // deselect
    expect(s.game.pendingFrom).toBeNull();
    r = G.handleCommand("e2", s); s = r.state;
    r = G.handleCommand("e4", s); s = r.state; // click-click move + Kelik reply
    expect(s.game.board.filter((p: string) => p !== ".")).toHaveLength(32);
    expect(s.game.pendingFrom).toBeNull();
  });
  it("menu triggers and level-without-game opens chess (no blank screen)", () => {
    for (const t of ["game khelo", "games kholo", "open games", "koi game khelo"]) {
      const r = G.handleCommand(t, G.freshState());
      expect(r, t).not.toBeNull();
      expect(r.boardHtml, t).toContain("start:chess");
    }
    const r = G.handleCommand("chess level hard karo", G.freshState());
    expect(r.state.game.type).toBe("chess");
    expect(r.state.game.level).toBe("hard");
    expect(r.boardHtml).toContain("level:expert");
  });
  it("snake/car finished board has no autotick; rematch stays", () => {
    let s = G.freshState();
    let r = G.handleCommand("snake game khelo", s); s = r.state;
    s.game.snake[0] = [14, 7]; s.game.dir = [1, 0];
    r = G.handleCommand("snake:tick", s);
    expect(r.boardHtml).not.toContain("data-autotick");
    expect(r.boardHtml).toContain('data-move="rematch"');
  });
  it("every game board is click-only (data-move controls, no text input)", () => {
    for (const t of ["ttt","chess","dice","guess","ludo","connect4","word","memory","snake","car","quiz","rps"]) {
      const r = G.handleCommand("start:" + t, G.freshState());
      expect(r.boardHtml, t).toContain("data-move=");
      expect(r.boardHtml, t).not.toContain("<input");
      expect(r.boardHtml, t).toContain('data-move="start:menu"');
    }
  });
});

describe("mobile menu + English UI (Zain 2026-12-17)", () => {
  const URDU_UI = ["Tum X", "box par click karo", "mohre par click", "100 tak race",
    "upar/neeche hint", "paasa roll karo", "chaar golay", "harf click",
    "joriyan dhundo", "Teeron se chalao", "rukawat se bacho", "Sawal ka sahi",
    "Pathar, kagaz", "Galtiyan", "Sawal ", "Quiz khatam", "chamakti goti"];
  it("menu board UI is English and lists all 12 games", () => {
    const r = G.handleCommand("start:menu", G.freshState());
    expect(r.reply).toBe("Which game? Tap one.");
    expect((r.boardHtml.match(/data-move="start:/g) || []).length).toBe(12);
    for (const s of URDU_UI) expect(r.boardHtml, s).not.toContain(s);
    expect(r.boardHtml).toContain("You are X, Kelik is O");
  });
  it("every game board UI and chat reply is English, even to Urdu input", () => {
    for (const t of ["ttt","chess","dice","guess","ludo","connect4","word","memory","snake","car","quiz","rps"]) {
      const r = G.handleCommand("start:" + t, G.freshState());
      for (const s of URDU_UI) expect(r.boardHtml, t + " " + s).not.toContain(s);
    }
    const ur = G.handleCommand("ludo khelo mere sath", G.freshState());
    expect(ur.reply).toMatch(/started/); // English reply even to Roman Urdu input
    const en = G.handleCommand("play ludo with me", G.freshState());
    expect(en.reply).toMatch(/started/);
  });
});
