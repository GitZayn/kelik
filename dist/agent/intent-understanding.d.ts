/**
 * Intent understanding (Zain 2026-12-18): "commands nhi intent
 * sekhy kehna kya chahta hai or kelik kese karega" — the user
 * will say the same outcome a hundred ways, in Roman Urdu,
 * English or mixed, sometimes only as a complaint ("awaz bohat
 * tez hai", "sunai nahi de raha"). Kelik must infer the
 * INTENDED OUTCOME and HOW to achieve it, not match one exact
 * command string.
 *
 * This layer is concept-based, not phrase-list based:
 *  - normalize spelling variants (kardo/kar do, awaz/awaaz,
 *    bandh/band, chalao/chlao, gaana/gana…)
 *  - detect the OBJECT (youtube/song/video/tab/chrome/pc/volume/
 *    app/file/wifi/battery…) and the DESIRED STATE (silence,
 *    quieter, louder, stopped, closed, open, playing, checked…)
 *    from direct verbs AND indirect complaints
 *  - score candidate outcomes; a clear winner becomes a
 *    canonical request the existing executor already knows how
 *    to run and verify; a tie / missing object becomes ONE
 *    short question instead of a guess or a generic failure.
 *
 * Safety: negated ("mat band karo") and how-to ("kaise band
 * karte hain") requests never become actions here — the
 * caller checks those first and this module double-checks.
 */
export type IntentOutcome = "silence" | "unsilence" | "quieter" | "louder" | "stop-playback" | "resume-playback" | "close" | "open" | "play" | "check" | "unknown";
export interface UnderstoodIntent {
    outcome: IntentOutcome;
    /** What it applies to: youtube|song|video|tab|chrome|pc|volume|app name… */
    object: string;
    /** How Kelik will do it, plain words for the reply/log. */
    how: string;
    /** Canonical request for the existing parser/executor. */
    canonical: string;
    confidence: number;
    /** True when truly ambiguous — ask, never guess. */
    ask: boolean;
    question?: string;
    reason: string;
}
/** Spelling/typo variants collapse to one form so meaning,
 *  not orthography, decides. */
export declare function normalizeIntentText(raw: string): string;
/**
 * Understand the intended outcome. Returns null when there is
 * no clear action outcome (talk/question — caller keeps its
 * normal route). Ambiguous action words with no object return
 * ask=true with one short question.
 */
export declare function understandIntent(raw: string): UnderstoodIntent | null;
