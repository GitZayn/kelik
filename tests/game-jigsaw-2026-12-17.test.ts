import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const jigsaw = require("../desktop/game-jigsaw.cjs");

/** Deterministic colourful reference image (no external file). */
function makeReference(w = 240, h = 180, seed = 7) {
  const data = new Uint8ClampedArray(w * h * 4);
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const blobs = Array.from({ length: 26 }, () => ({
    x: rnd() * w, y: rnd() * h, r: 14 + rnd() * 42,
    c: [Math.floor(rnd() * 255), Math.floor(rnd() * 255), Math.floor(rnd() * 255)],
  }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let r = (x / w) * 200, g = (y / h) * 200, b = 90;
    for (const bl of blobs) {
      const d = Math.hypot(x - bl.x, y - bl.y);
      if (d < bl.r) { r = bl.c[0]; g = bl.c[1]; b = bl.c[2]; }
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}

function slicePieces(ref: any, cols: number, rows: number, shuffleSeed = 3) {
  const cw = Math.floor(ref.width / cols), ch = Math.floor(ref.height / rows);
  const pieces: any[] = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    pieces.push({
      id: `p-${col}-${row}`, trueCol: col, trueRow: row,
      image: jigsaw.cropImage(ref, col * cw, row * ch, cw, ch),
      x: 600 + pieces.length * 8, y: 500,
    });
  }
  let s = shuffleSeed;
  const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  return pieces;
}

describe("jigsaw command understanding", () => {
  it("routes Favorite Puzzles / jigsaw / tasveer puzzle to play, never a song", () => {
    for (const cmd of [
      "Favorite Puzzles khelo", "jigsaw puzzle khelo",
      "tasveer wali puzzle khelo", "play the jigsaw puzzle",
    ]) {
      expect(jigsaw.parseJigsawCommand(cmd)?.action).toBe("play");
      const plan = parseVoiceIntent(cmd);
      expect(plan.kind).toBe("play-game");
      expect(plan.target).toBe("jigsaw");
    }
  });
  it("stop forms stop the game", () => {
    expect(jigsaw.parseJigsawCommand("jigsaw band karo")?.action).toBe("stop");
    expect(parseVoiceIntent("Favorite Puzzles band karo").kind).toBe("stop");
  });
  it("how-to and song mentions are not game commands", () => {
    expect(jigsaw.parseJigsawCommand("jigsaw puzzle kaise khelte hain")).toBeNull();
    expect(jigsaw.parseJigsawCommand("puzzle gaana sunao")).toBeNull();
    expect(jigsaw.parseJigsawCommand("pasoori chalao")).toBeNull();
  });
});

describe("jigsaw page recognition anywhere", () => {
  it("detects Favorite Puzzles and generic jigsaw pages", () => {
    const fav = jigsaw.detectJigsawPage({
      title: "Favorite Puzzles", url: "https://www.crazygames.com/game/favorite-puzzles",
      text: "Drag the pieces. 0/24", buttons: ["Play"], canvases: [{ width: 800, height: 600 }],
    });
    expect(fav.isJigsaw).toBe(true);
    expect(fav.needsUserCommand).toBe(true);
    expect(fav.blockedActions.join(" ")).toMatch(/emeralds/);
    const generic = jigsaw.detectJigsawPage({
      title: "Daily Jigsaw", url: "https://example.com/puzzle",
      text: "jigsaw puzzle, drag pieces to place them", buttons: [], canvases: [],
    });
    expect(generic.isJigsaw).toBe(true);
  });
  it("does not call a music page a jigsaw", () => {
    const music = jigsaw.detectJigsawPage({
      title: "YouTube", url: "https://youtube.com", text: "play song music",
      buttons: ["Play"], canvases: [],
    });
    expect(music.isJigsaw).toBe(false);
  });
});

describe("jigsaw solver matching", () => {
  it.each([[3, 3], [4, 3], [5, 4], [6, 5]])(
    "matches shuffled pieces to true cells (%ix%i)",
    (cols, rows) => {
      const ref = makeReference(240, 180, cols * 10 + rows);
      const pieces = slicePieces(ref, cols, rows);
      const placements = jigsaw.matchPieces(ref, pieces, { cols, rows });
      const byId = new Map(pieces.map((p: any) => [p.id, p]));
      const correct = placements.filter((pl: any) => {
        const p = byId.get(pl.pieceId);
        return p.trueCol === pl.col && p.trueRow === pl.row;
      }).length;
      expect(correct).toBe(cols * rows);
      // Corners are placed before interior.
      const kinds = placements.map((p: any) => p.kind);
      expect(kinds.indexOf("interior")).toBeGreaterThan(kinds.lastIndexOf("corner"));
      expect(placements.every((p: any) => p.confidence > 0.5)).toBe(true);
    },
  );

  it("classifies flat / tab / blank edges from the alpha mask", () => {
    // 100x100 piece, margin 18: tab bump on top, blank notch
    // on right, flat left/bottom reaching the border.
    const w = 100, h = 100, m = 18;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let inside = x >= 0 && y >= m;                       // left flat, bottom flat
      if (y < m && x > 35 && x < 65) inside = true;        // top tab bump
      if (x > w - m && y > 35 && y < 65) inside = false;   // right blank notch
      if (x >= w - m && !(y > 35 && y < 65)) inside = y >= m;
      const i = (y * w + x) * 4;
      data[i + 3] = inside ? 255 : 0;
    }
    const edges = jigsaw.classifyEdges({ width: w, height: h, data }, 0.18);
    expect(edges.top).toBe("tab");
    expect(edges.right).toBe("blank");
    expect(edges.left).toBe("flat");
  });

  it("session learns from a failed placement and never retries that pair", () => {
    const ref = makeReference();
    const pieces = slicePieces(ref, 4, 3);
    const session = new jigsaw.JigsawSession(ref, pieces, { cols: 4, rows: 3 });
    const first = session.nextPlacement();
    session.recordResult(first.pieceId, first.col, first.row, false);
    const second = session.nextPlacement();
    expect(`${second.pieceId}@${second.col},${second.row}`)
      .not.toBe(`${first.pieceId}@${first.col},${first.row}`);
    // Locking everything else still completes progress counting.
    let guard = 0;
    let next;
    while ((next = session.nextPlacement()) && guard++ < 40) {
      const p = pieces.find((x: any) => x.id === next.pieceId);
      session.recordResult(next.pieceId, next.col, next.row,
        p.trueCol === next.col && p.trueRow === next.row);
    }
    expect(session.progress().placed).toBeGreaterThanOrEqual(11);
  });
});

describe("step-by-step player with verification", () => {
  it("places pieces on a fixture board and verifies each lock", async () => {
    const ref = makeReference(200, 150, 42);
    const cols = 4, rows = 3;
    const pieces = slicePieces(ref, cols, rows);
    let placed = 0;
    const lockedIds = new Set<string>();
    const adapter = {
      detect: async () => ({ title: "Favorite Puzzles", url: "fixture",
        text: "jigsaw puzzle drag pieces", buttons: [], canvases: [{ width: 400, height: 300 }] }),
      readState: async () => ({ reference: ref, pieces,
        board: { x: 0, y: 0, width: 200, height: 150 }, placed: 0, total: cols * rows }),
      drag: async (from: any, to: any) => {
        const piece = pieces.find((p: any) => p.x === from.x && p.y === from.y);
        const col = Math.floor(to.x / 50), row = Math.floor(to.y / 50);
        if (piece && piece.trueCol === col && piece.trueRow === row && !lockedIds.has(piece.id)) {
          lockedIds.add(piece.id); placed++;
        }
      },
      progress: async () => ({ placed, total: cols * rows }),
    };
    const result = await jigsaw.playJigsawStepByStep(adapter, { cols, rows, delayMs: 0 });
    expect(result.done).toBe(true);
    expect(result.placed).toBe(cols * rows);
    expect(result.steps.filter((s: any) => s.action === "drag").every((s: any) => s.verified)).toBe(true);
  });

  it("stops honestly when pieces cannot be read", async () => {
    const adapter = {
      detect: async () => ({ title: "Favorite Puzzles", url: "x",
        text: "jigsaw puzzle", buttons: [], canvases: [{ width: 800, height: 600 }] }),
      readState: async () => ({ reference: null, pieces: [], placed: 0, total: 0 }),
      drag: async () => { throw new Error("must not drag blind"); },
      progress: async () => ({ placed: 0, total: 0 }),
    };
    const result = await jigsaw.playJigsawStepByStep(adapter, { cols: 4, rows: 4, delayMs: 0 });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/cannot read the pieces clearly/);
  });
});

describe("transfer: same brain on non-game drag/drop", () => {
  it("assigns cards to columns by label/colour signature, no double-claim", () => {
    const cards = [
      { id: "card-red", x: 10, y: 10, sig: [220, 40, 40] },
      { id: "card-green", x: 10, y: 80, sig: [40, 200, 60] },
      { id: "card-blue", x: 10, y: 150, sig: [40, 60, 220] },
    ];
    const columns = [
      { id: "col-blue", x: 400, y: 150, sig: [45, 65, 215] },
      { id: "col-red", x: 400, y: 10, sig: [215, 45, 45] },
      { id: "col-green", x: 400, y: 80, sig: [45, 195, 65] },
    ];
    const plans = jigsaw.planDragDrop(cards, columns, (card: any, col: any) =>
      Math.hypot(card.sig[0] - col.sig[0], card.sig[1] - col.sig[1], card.sig[2] - col.sig[2]) / 441);
    const pairs = Object.fromEntries(plans.map((p: any) => [p.itemId, p.targetId]));
    expect(pairs).toEqual({
      "card-red": "col-red", "card-green": "col-green", "card-blue": "col-blue",
    });
    expect(plans[0].drag[0].action).toBe("move");
    expect(plans[0].drag.some((s: any) => s.action === "press")).toBe(true);
    expect(plans[0].drag[plans[0].drag.length - 1].action).toBe("verify");
    expect(jigsaw.TRANSFER_LESSONS.length).toBeGreaterThanOrEqual(6);
  });
});
