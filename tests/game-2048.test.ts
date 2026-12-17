import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { parse2048Command, scoreBoardDetection } from "../src/agent/game-2048.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const g = require("../desktop/game-2048.cjs");

describe("2048 solver", () => {
  it("slides and merges once per tile", () => {
    expect(g.slideLine([2, 2, 2, 2])).toEqual([[4, 4, 0, 0], 8]);
    expect(g.slideLine([2, 0, 2, 4])).toEqual([[4, 4, 0, 0], 4]);
    expect(g.slideLine([4, 4, 8, 0])).toEqual([[8, 8, 0, 0], 8]);
  });
  it("applies moves in all directions without mutating", () => {
    const b = [2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 4, 4, 0, 0];
    const left = g.applyMove(b, "left");
    expect(left.board.slice(0, 4)).toEqual([4, 0, 0, 0]);
    expect(left.board.slice(12)).toEqual([8, 0, 0, 0]);
    expect(left.gained).toBe(12);
    expect(b[0]).toBe(2);
    expect(g.applyMove(b, "down").moved).toBe(true);
  });
  it("knows legal moves, game over and win", () => {
    const dead = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
    expect(g.isGameOver(dead)).toBe(true);
    expect(g.chooseMove(dead)).toBeNull();
    expect(g.hasWon([2048, ...new Array(15).fill(0)])).toBe(true);
  });
  it("chooses a legal move and beats greedy in simulation", () => {
    const run = (policy: (b: number[], rng: () => number) => string | null, n: number) => {
      let total = 0;
      for (let i = 0; i < n; i++) {
        const rng = g.mulberry32(7000 + i);
        total += g.simulateGame((b: number[]) => policy(b, rng), rng).score;
      }
      return total / n;
    };
    const solver = run((b) => g.chooseMove(b)?.dir ?? null, 8);
    const greedy = run((b) => g.greedyMove(b), 8);
    expect(solver).toBeGreaterThan(greedy * 2);
  }, 60000);
  it("parses classic tile DOM data into a board", () => {
    const board = g.boardFromTiles([
      { value: 2, x: 0, y: 0 }, { value: 2048, x: 3, y: 3 },
      { value: 4, x: 3, y: 3 }, { value: 8, x: 9, y: 0 },
    ]);
    expect(board[0]).toBe(2);
    expect(board[15]).toBe(2048);
  });
});

describe("2048 command routing", () => {
  it.each([
    "2048 game khelo",
    "play2048.com par game khelo",
    "2048 khilao",
    "play 2048",
    "browser mein 2048 khelo",
  ])("routes %s to play-game, never play-song", (cmd) => {
    const plan = parseVoiceIntent(cmd);
    expect(plan.kind).toBe("play-game");
    expect(JSON.parse(plan.target ?? "{}").game).toBe("2048");
  });
  it("stop and how-to are not play commands", () => {
    expect(parseVoiceIntent("2048 game band karo").kind).toBe("stop");
    expect(parse2048Command("2048 kaise khelte hain")).toBeNull();
    expect(parse2048Command("pasoori song chalao")).toBeNull();
  });
  it("named site and current page are honoured", () => {
    expect(parse2048Command("2048 game khelo example.com par")?.url)
      .toContain("example.com");
    expect(parse2048Command("yahan 2048 khelo")?.currentPage).toBe(true);
  });
});

describe("2048 board detection confidence", () => {
  it("classic markup scores high, stray numbers score low", () => {
    const classic = scoreBoardDetection({
      tiles: [{ value: 2, x: 0, y: 0 }, { value: 4, x: 1, y: 2 }],
      classicMarkup: true, score: 12, title: "2048",
    });
    expect(classic.confidence).toBeGreaterThanOrEqual(0.6);
    expect(scoreBoardDetection({ tiles: [{ value: 2, x: 0, y: 0 }] }).confidence)
      .toBeLessThan(0.6);
    expect(scoreBoardDetection({ tiles: [] }).confidence).toBe(0);
  });
  it("play loop stops honestly on an unreadable board", async () => {
    const r = await g.play2048StepByStep({
      readBoard: async () => ({ tiles: [], controls: { canvas: true, buttons: [] } }),
      pressKey: async () => { throw new Error("must not press"); },
    }, { sleep: async () => {} });
    expect(r.ok).toBe(false);
    expect(r.moves).toBe(0);
  });
  it("play loop verifies board change and honours stop", async () => {
    let board = g.newGame(g.mulberry32(42));
    let score = 0, calls = 0;
    const rng = g.mulberry32(99);
    const r = await g.play2048StepByStep({
      readBoard: async () => ({
        tiles: board.map((v: number, i: number) => ({ value: v, x: i % 4, y: Math.floor(i / 4) }))
          .filter((t: { value: number }) => t.value > 0),
        classicMarkup: true, score, title: "2048",
      }),
      pressKey: async (key: string) => {
        const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[key];
        const m = g.applyMove(board, dir);
        if (m.moved) { score += m.gained; board = g.spawn(m.board, rng); }
      },
    }, { sleep: async () => {}, shouldStop: () => ++calls > 30, maxMoves: 500 });
    expect(r.moves).toBeGreaterThan(5);
    expect(r.steps.every((s: { verified: boolean }) => s.verified)).toBe(true);
  });
});

describe("2048 vision board (canvas/iframe, nite.games)", () => {
  it("parses a confident 4x4 vision board and scores it playable", () => {
    const read = g.parseVisionBoard(JSON.stringify({
      board: [[2, 0, 0, 0], [0, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
      score: 8, confidence: 0.9, boardCenter: { x: 0.5, y: 0.5 }, playButton: null,
    }), 800, 600);
    expect(read.tiles).toEqual([{ value: 2, x: 0, y: 0 }, { value: 4, x: 1, y: 1 }]);
    expect(read.boardCenter).toEqual({ x: 400, y: 300 });
    expect(g.scoreBoardDetection(read).confidence).toBeGreaterThanOrEqual(0.6);
    expect(g.VISION_QUESTION.length).toBeLessThan(500);
  });
  it("rejects low confidence, bad shape and non-power-of-two tiles", () => {
    const mk = (board: unknown, confidence: number) =>
      g.parseVisionBoard(JSON.stringify({ board, confidence }), 800, 600).tiles;
    expect(mk([[2, 0, 0, 0], [0, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 0.5)).toEqual([]);
    expect(mk([[3, 0, 0, 0], [0, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 0.9)).toEqual([]);
    expect(mk([[2, 4], [0, 0]], 0.9)).toEqual([]);
    expect(g.parseVisionBoard("no json here", 800, 600).tiles).toEqual([]);
  });
});
