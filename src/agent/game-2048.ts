/**
 * Kelik 2048 command understanding + board-detection scoring
 * (Zain, 2026-12-17: "Kelik KO play2048.com game khilao
 * train karo" + "Ye game browser main ya kaheen Bhi dekhy
 * to khele").
 *
 * The solver itself lives in desktop/game-2048.cjs (the
 * desktop executor runs it against the live page). This
 * module is the pure, testable half: recognising the command
 * in English/Roman Urdu (never play_music), and scoring how
 * confident Kelik is that a page really shows a 2048 board
 * before it presses any key. Kelik never auto-starts a game
 * it merely sees — the user must say play / approve first.
 */

export interface Game2048Command {
  action: "play" | "stop" | "status";
  /** Site named by the user, if any (default play2048.com). */
  url: string;
  /** "current page" = play wherever the board already is. */
  currentPage: boolean;
}

const GAME_WORD = /\b(2048|play2048)\b/i;
const PLAY_WORD = /\b(khelo|khelna|khel|khilao|khila|play|start|chalao|shuru|game)\b/i;

/**
 * Parse a 2048 command. Returns null for anything else —
 * including how-to questions ("2048 kaise khelte hain" is a
 * question, not a command) and song commands.
 */
export function parse2048Command(raw: string): Game2048Command | null {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text || !GAME_WORD.test(text)) return null;
  if (/\b(kaise|kese|how (do|to|can)|kyun|why|kya hota|rules?|strategy|tips?)\b/.test(text)
    && !/\b(khelo|khilao|play karo|play it)\b/.test(text)) return null;
  if (/\b(song|gaana|gana|music)\b/.test(text) && !/\bgame\b/.test(text)) return null;
  if (/\b(stop|band karo|band kar do|ruk jao|roko|pause)\b/.test(text)
    && /\b(game|2048|khel)\b/.test(text)) {
    return { action: "stop", url: "https://play2048.com/", currentPage: true };
  }
  if (/\b(score|kitna|status|kahan tak|progress)\b/.test(text)
    && !PLAY_WORD.test(text.replace(/\b2048\b/g, ""))) {
    return { action: "status", url: "https://play2048.com/", currentPage: true };
  }
  if (!PLAY_WORD.test(text) && !/play2048\.com/.test(text)) return null;
  const named = /((?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?)/.exec(text);
  const currentPage = /\b(yahan|yahi|isi page|is page|current page|ye wala|yeh wala|screen par|browser mein|browser main)\b/.test(text)
    && !named;
  return {
    action: "play",
    url: named
      ? (named[1].startsWith("http") ? named[1] : `https://${named[1]}`)
      : "https://play2048.com/",
    currentPage,
  };
}

export interface BoardDetection {
  /** 0..1 — Kelik plays only at >= 0.6, else asks/stops. */
  confidence: number;
  tiles: number;
  reason: string;
}

/**
 * Score a DOM board read: how sure are we this is really a
 * 2048 board? Classic tile classes are strongest; generic
 * power-of-two tile divs in a 4x4 grid are next; a couple of
 * stray numbers on a page are not a game.
 */
export function scoreBoardDetection(read: {
  tiles?: Array<{ value: number; x: number; y: number }>;
  classicMarkup?: boolean;
  score?: number | null;
  title?: string;
  url?: string;
} | null | undefined): BoardDetection {
  const tiles = (read?.tiles ?? []).filter(
    (t) => t.value >= 2 && (t.value & (t.value - 1)) === 0
      && t.x >= 0 && t.x <= 3 && t.y >= 0 && t.y <= 3);
  if (!tiles.length) return { confidence: 0, tiles: 0, reason: "no tiles found on page" };
  const cells = new Set(tiles.map((t) => `${t.x},${t.y}`));
  let confidence = 0.25;
  const why: string[] = [`${tiles.length} power-of-two tiles in a 4x4 grid`];
  if (read?.classicMarkup) { confidence += 0.4; why.push("classic 2048 tile classes"); }
  if (cells.size >= 2) { confidence += 0.15; why.push(`${cells.size} distinct cells`); }
  if (typeof read?.score === "number") { confidence += 0.1; why.push("score element found"); }
  if (/2048/.test(`${read?.title ?? ""} ${read?.url ?? ""}`)) {
    confidence += 0.1; why.push("page names 2048");
  }
  if (tiles.length > 20) { confidence -= 0.3; why.push("too many numbers — probably not a board"); }
  return {
    confidence: Math.max(0, Math.min(1, confidence)),
    tiles: tiles.length,
    reason: why.join("; "),
  };
}
