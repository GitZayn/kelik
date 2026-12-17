import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { parseWordGameCommand } from "../src/agent/game-words.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const game = require("../desktop/game-words.cjs");
const adapter = require("../desktop/game-words-adapter.cjs");

describe("Words of Wonders solver", () => {
  it("respects letter counts", () => {
    expect(game.canForm("wall", "wall")).toBe(true);
    expect(game.canForm("walls", "wall")).toBe(false);
    expect(game.canForm("loss", "school")).toBe(false); // only one s
    expect(game.canForm("loos", "school")).toBe(true);
  });

  it("generates common candidates first", () => {
    const list = game.candidates("wonder", { limit: 10 });
    expect(list[0]).toBe("wonder");
    expect(list).toContain("down");
    expect(list).not.toContain("wonderful");
  });

  it("ranks crossword slot fits first", () => {
    const list = game.candidates("planet", {
      slots: [{ len: 4, pattern: "l_n_" }],
      limit: 5,
    });
    expect(list[0]).toBe("lane");
  });

  it("never retries a rejected word in a session", () => {
    const session = game.createSession("wonder");
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const guess = session.nextGuess();
      if (!guess) break;
      expect(seen.has(guess)).toBe(false);
      seen.add(guess);
      session.record(guess, guess === "wonder" || guess === "down");
    }
    expect(session.accepted).toContain("wonder");
    expect(session.rejected.length).toBeGreaterThan(0);
  });

  it("assigns distinct wheel letters for the drag path", () => {
    const wheel = "wall".split("").map((ch, i) => ({ ch, x: i * 50, y: 0 }));
    const path = game.dragPathFor("wall", wheel);
    expect(path).toHaveLength(4);
    expect(new Set(path.map((p: any) => p.x)).size).toBe(4);
    expect(game.dragPathFor("walls", wheel)).toBeNull();
  });

  it("parses English/Roman Urdu commands, never music", () => {
    expect(game.parseWordGameCommand("Words of Wonders khelo")).toEqual({ action: "play", game: "words-of-wonders" });
    expect(game.parseWordGameCommand("ye word game khelo")).toEqual({ action: "play", game: "words-of-wonders" });
    expect(game.parseWordGameCommand("lafzon wali game khelo")).toEqual({ action: "play", game: "words-of-wonders" });
    expect(game.parseWordGameCommand("word game band karo")).toEqual({ action: "stop", game: "words-of-wonders" });
    expect(game.parseWordGameCommand("pasoori gaana chalao")).toBeNull();
    expect(game.parseWordGameCommand("play pasoori song")).toBeNull();
  });

  it("stops honestly when the wheel cannot be read", async () => {
    const result = await game.playWordsStepByStep({
      readState: async () => ({ letters: [] }),
      drag: async () => { throw new Error("must not drag"); },
    });
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(0);
  });

  it("plays a simulated level and learns from rejection", async () => {
    const hidden = new Set(["won", "own", "now"]);
    const accepted: string[] = [];
    const wheel = "won".split("").map((ch, i) => ({ ch, x: 100 + i * 60, y: 100 }));
    const result = await game.playWordsStepByStep({
      readState: async () => ({
        letters: wheel,
        slots: [{ len: 3, pattern: null }],
        filledCells: accepted.length * 3,
        acceptedWords: accepted.slice(),
        levelComplete: accepted.length === hidden.size,
      }),
      drag: async (points: any[]) => {
        const word = points.filter((p) => p.ch).map((p) => p.ch).join("");
        if (hidden.has(word) && !accepted.includes(word)) accepted.push(word);
      },
    }, { moveDelayMs: 1 });
    expect(result.levelComplete).toBe(true);
    expect(result.accepted.sort()).toEqual(["now", "own", "won"]);
    const tried = result.steps.map((s: any) => s.word);
    expect(new Set(tried).size).toBe(tried.length); // no retries
  });

  it("routes through voice intent as play-game, never play-song", () => {
    expect(parseWordGameCommand("lafzon wali game khelo")?.action).toBe("play");
    expect(parseWordGameCommand("words of wonders kaise khelte hain")).toBeNull();
    const plan = parseVoiceIntent("Words of Wonders khelo");
    expect(plan.kind).toBe("play-game");
    expect(JSON.parse(plan.target || "{}").game).toBe("words-of-wonders");
    expect(parseVoiceIntent("lafzon wali game khelo").kind).toBe("play-game");
    expect(parseVoiceIntent("word game band karo").kind).toBe("stop");
  });

  it("vision adapter: ring letters parsed to page pixels, gate enforced", () => {
    const ring = ["w", "o", "n", "d", "e", "r"].map((ch, i) => {
      const a = (i / 6) * Math.PI * 2;
      return { ch, x: 0.5 + Math.cos(a) * 0.1, y: 0.7 + Math.sin(a) * 0.14 };
    });
    const ok = adapter.parseVisionState(JSON.stringify({
      letters: ring, confidence: 0.92, filledCells: 6, totalCells: 20,
      slots: [{ len: 4, pattern: "d__n" }, { len: 99 }],
      acceptedWords: ["wonder"], playButton: null, cookieReject: null,
    }), 1000, 800);
    expect(ok.letters).toHaveLength(6);
    expect(ok.letters[0]).toEqual({ ch: "w", x: 600, y: 560 });
    expect(ok.filledCells).toBe(6);
    expect(ok.slots).toEqual([{ len: 4, pattern: "d__n" }]);
    // Low confidence = no letters = caller must not drag.
    const low = adapter.parseVisionState(JSON.stringify({
      letters: ring, confidence: 0.4 }), 1000, 800);
    expect(low.letters).toEqual([]);
    // Crossword rows mistaken for a wheel are rejected (not a ring).
    const rows = adapter.parseVisionState(JSON.stringify({
      letters: ["a", "b", "c", "d"].map((ch, i) => ({ ch, x: 0.2 + i * 0.05, y: 0.3 })),
      confidence: 0.95 }), 1000, 800);
    expect(rows.letters).toEqual([]);
    expect(adapter.parseVisionState("no json here", 1000, 800).letters).toEqual([]);
  });

  it("adapter: drag interpolation, cookie reject-only, proxy from env", () => {
    const path = adapter.interpolatePath([{ x: 0, y: 0, ch: "w" }, { x: 100, y: 0, ch: "o" }], 25);
    expect(path.length).toBeGreaterThan(3);
    expect(path[path.length - 1]).toEqual({ x: 100, y: 0, ch: "o" });
    expect(adapter.COOKIE_REJECT_SCRIPT).toContain("reject");
    expect(adapter.COOKIE_REJECT_SCRIPT).not.toMatch(/\.click\(\).*accept/i);
    expect(adapter.proxyFromEnv({ https_proxy: "http://user:pass@proxy.example:3128" }))
      .toEqual({ proxyRules: "http://user:pass@proxy.example:3128",
        proxyBypassRules: "localhost,127.0.0.1,::1" });
    expect(adapter.proxyFromEnv({})).toBeNull();
  });

  it("transfer: pattern completion for search/form fields", () => {
    expect(game.rankWordsForPattern("dri_ing")[0]).toBe("driving");
    expect(game.rankWordsForPattern("w_bsite")[0]).toBe("website");
    expect(game.rankWordsForPattern("passw_rd")[0]).toBe("password");
  });
});
