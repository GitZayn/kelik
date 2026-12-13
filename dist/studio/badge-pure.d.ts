/**
 * Kelik Studio — verified badge toggle, pure source model
 * (spec 3.20.7), browser-safe.
 *
 * The "Built with Kelik · … · verified" footer badge is the
 * owner's choice, per website: Settings → "Show verified
 * badge". New websites start with it OFF (the generator and
 * templates no longer write BADGE TRUE); existing websites keep
 * whatever their pages already say until the owner flips the
 * toggle. The toggle writes/removes the HEAD BADGE construct
 * on every page of the website.
 */
/** True when this source's HEAD asks for the badge. */
export declare function badgeFromSource(source: string): boolean;
/**
 * Rewrite one source file's badge setting: existing BADGE lines
 * are removed; when on, `BADGE TRUE` is inserted at the end of
 * HEAD (a HEAD block is created after PAGE/LAYOUT when missing).
 * All other source is preserved byte-for-byte outside that line.
 */
export declare function applyBadgeToSource(source: string, on: boolean): string;
