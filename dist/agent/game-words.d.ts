/**
 * Kelik Words of Wonders command understanding (Zain,
 * 2026-12-17: CrazyGames Words of Wonders link, "train Kelik
 * on browser games wherever seen").
 *
 * The solver lives in desktop/game-words.cjs (desktop executor
 * runs it against the live page). This module is the pure,
 * testable half: recognising the command in English/Roman Urdu
 * (never play_music). Kelik never auto-starts a game it merely
 * sees — the user must say play / approve first, and it never
 * buys hints/gems or clicks ads.
 */
export interface WordGameCommand {
    action: "play" | "stop";
    /** Site named by the user, if any (default CrazyGames page). */
    url: string;
    /** "current page" = play wherever the wheel already is. */
    currentPage: boolean;
}
export declare const WORDS_OF_WONDERS_URL = "https://www.crazygames.com/game/words-of-wonders";
export declare function parseWordGameCommand(raw: string): WordGameCommand | null;
