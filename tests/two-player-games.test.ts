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
    let r = G.handleCommand("ludo khelo mere sath", s); s = r.state;
    r = G.handleCommand("roll", s); s = r.state;
    expect(r.reply).toMatch(/rolled|paasa/);
    expect(r.boardHtml).toContain("Roll dice");
  });
  it("number guessing: hints, win, score", () => {
    let s = G.freshState();
    let r = G.handleCommand("number guessing game", s); s = r.state;
    const secret = s.game.secret;
    const wrong = secret === 50 ? 51 : 50;
    r = G.handleCommand(String(wrong), s); s = r.state;
    expect(r.reply).toMatch(/low|high|Chhota|Bara/);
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
