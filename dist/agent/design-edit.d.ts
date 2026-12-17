/**
 * Chat iteration editing (design upgrade part C): after a website
 * exists, the user keeps designing it by talking — English or
 * Roman Urdu — instead of regenerating it:
 *
 *   "hero bara karo" / "make the hero bigger"
 *   "rang badlo, neela kar do" / "change the colour to blue"
 *   "testimonials section add karo" / "add a pricing section"
 *   "font badlo, Poppins kar do" / "change the font to Inter"
 *   "dark karo" / "light karo" / "make it dark"
 *
 * This module is the pure half: parse the command, then transform
 * the EXISTING project files (design.json, kelik.json tokens,
 * layouts/main.kelik style block, styles.kelik, the home page).
 * It never regenerates the template and never rewrites content:
 * headings, services, reviews and brief.json stay byte-identical;
 * only design values change, and an added section is seeded only
 * from data already in brief.json (no invented reviews/prices).
 *
 * The filesystem half (find the project, read/write only the
 * changed files) is design-edit-fs.ts, Node/desktop only, so this
 * file stays browser-safe for the voice/chat interface.
 */
export type DesignEditSection = "reviews" | "faq" | "pricing";
export type DesignEditColourSlot = "brand" | "accent" | "paper" | "ink";
export type DesignEditCommand = {
    kind: "hero-size";
    direction: 1 | -1;
    urdu: boolean;
    raw: string;
} | {
    kind: "colour";
    slot: DesignEditColourSlot;
    colour?: {
        name: string;
        hex: string;
    };
    urdu: boolean;
    raw: string;
} | {
    kind: "add-section";
    section?: DesignEditSection;
    urdu: boolean;
    raw: string;
} | {
    kind: "font";
    font?: string;
    target: "both" | "heading" | "body";
    urdu: boolean;
    raw: string;
} | {
    kind: "mode";
    mode: "dark" | "light";
    urdu: boolean;
    raw: string;
} | {
    kind: "price";
    from?: string;
    to: string;
    plan?: string;
    urdu: boolean;
    raw: string;
} | {
    kind: "text";
    field: "headline" | "tagline" | "phone" | "email" | "replace";
    value: string;
    from?: string;
    urdu: boolean;
    raw: string;
} | {
    kind: "add-page";
    page: string;
    urdu: boolean;
    raw: string;
} | {
    kind: "remove";
    what: "section" | "page";
    name: string;
    urdu: boolean;
    raw: string;
} | {
    kind: "undo";
    urdu: boolean;
    raw: string;
};
export interface DesignEditResult {
    ok: boolean;
    /** True when the command was understood but a slot is missing
     *  (which colour? which font?) — ask, never guess. */
    needsClarification?: boolean;
    /** True when the site already is that way; nothing changed. */
    alreadyDone?: boolean;
    /** Only the files whose contents actually change. */
    changed: Record<string, string>;
    changedFiles: string[];
    deletedFiles?: string[];
    /** Text that must appear in rebuilt HTML to verify the edit. */
    verifyNeedle?: string;
    /** Plain reply in the user's language mix. */
    message: string;
    /** Short factual detail, e.g. "hero heading 50px -> 58px". */
    detail: string;
}
/**
 * Parse one chat line into a design-edit command, or null when it
 * is not one (creating a NEW website is not an edit: "make a dark
 * website for my bakery" stays create-website).
 */
export declare function parseDesignEditCommand(rawIn: string): DesignEditCommand | null;
/** The question to ask when a slot is missing — never guess. */
export declare function designEditClarification(cmd: DesignEditCommand): string | null;
/** What Kelik says while it does the edit, in the user's mix. */
export declare function designEditSummary(cmd: DesignEditCommand): string;
/**
 * Apply one parsed command to a map of existing project files
 * (relative posix paths -> contents). Returns only changed files.
 * The input map is never mutated; content is never regenerated.
 */
export declare function applyDesignEdit(files: Record<string, string>, cmd: DesignEditCommand): DesignEditResult;
