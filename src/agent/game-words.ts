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

export const WORDS_OF_WONDERS_URL =
  "https://www.crazygames.com/game/words-of-wonders";

const GAME_PHRASE =
  /words? of wonders|word game|lafzon wali game|lafz wali game|word wali game|letter game|crossword game/i;

export function parseWordGameCommand(raw: string): WordGameCommand | null {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text || !GAME_PHRASE.test(text)) return null;
  if (/\b(kaise|kese|how (do|to|can)|kyun|why|rules?|strategy|tips?)\b/.test(text)
    && !/\b(khelo|khilao|play karo|play it)\b/.test(text)) return null;
  if (/\b(song|gaana|gana|music)\b/.test(text) && !/\bgame\b/.test(text)) return null;
  if (/\b(stop|band karo|band kar do|ruk jao|roko|pause)\b/.test(text)) {
    return { action: "stop", url: WORDS_OF_WONDERS_URL, currentPage: true };
  }
  if (!/\b(khelo|khelna|khel|khilao|khila|play|start|chalao|shuru)\b/.test(text)) return null;
  const named = /((?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?)/.exec(text);
  const currentPage =
    /\b(yahan|yahi|isi page|is page|current page|ye wala|yeh wala|screen par|browser mein|browser main)\b/.test(text)
    && !named;
  return {
    action: "play",
    url: named
      ? (named[1].startsWith("http") ? named[1] : `https://${named[1]}`)
      : WORDS_OF_WONDERS_URL,
    currentPage,
  };
}
