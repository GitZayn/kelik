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
const BADGE_LINE = /^\s*BADGE\s+(TRUE|FALSE)\s*$/i;
/** True when this source's HEAD asks for the badge. */
export function badgeFromSource(source) {
    return source.split("\n").some((l) => /^\s*BADGE\s+TRUE\s*$/i.test(l));
}
/**
 * Rewrite one source file's badge setting: existing BADGE lines
 * are removed; when on, `BADGE TRUE` is inserted at the end of
 * HEAD (a HEAD block is created after PAGE/LAYOUT when missing).
 * All other source is preserved byte-for-byte outside that line.
 */
export function applyBadgeToSource(source, on) {
    const lines = source.split("\n").filter((l) => !BADGE_LINE.test(l));
    if (!on)
        return lines.join("\n");
    const headStart = lines.findIndex((l) => /^\s*HEAD\s*$/.test(l));
    if (headStart >= 0) {
        let end = headStart + 1;
        while (end < lines.length && !/^\s*END HEAD\s*$/.test(lines[end]))
            end++;
        lines.splice(end, 0, "    BADGE TRUE");
        return lines.join("\n");
    }
    const anchor = lines.findIndex((l) => /^\s*(PAGE|LAYOUT)\s+"/.test(l));
    const insertAt = anchor >= 0 ? anchor + 1 : 0;
    lines.splice(insertAt, 0, "", "HEAD", "    BADGE TRUE", "END HEAD");
    return lines.join("\n");
}
//# sourceMappingURL=badge-pure.js.map