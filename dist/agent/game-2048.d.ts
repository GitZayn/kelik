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
/**
 * Parse a 2048 command. Returns null for anything else —
 * including how-to questions ("2048 kaise khelte hain" is a
 * question, not a command) and song commands.
 */
export declare function parse2048Command(raw: string): Game2048Command | null;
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
export declare function scoreBoardDetection(read: {
    tiles?: Array<{
        value: number;
        x: number;
        y: number;
    }>;
    classicMarkup?: boolean;
    score?: number | null;
    title?: string;
    url?: string;
} | null | undefined): BoardDetection;
