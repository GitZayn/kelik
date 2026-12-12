/**
 * Kelik Studio — Head & Footer pure source model (spec 3.20.4), browser-safe.
 *
 * The visual layer over the LINK/META/FOOTERLINK/FOOTERTEXT HEAD
 * constructs: users add their own head links (SEO, verification,
 * feeds, icons), meta tags, footer links and footer text without
 * touching source. Site-wide entries live in the layout HEAD
 * (every page inherits them); per-page entries live in that
 * page's HEAD and win on the same identity. With no layout, a
 * site-wide save writes every page. Every save goes through the
 * build gate — a refused change leaves sources untouched.
 */
export interface HeadFooterData {
    links: {
        rel: string;
        href: string;
        type: string;
    }[];
    meta: {
        kind: "name" | "property";
        key: string;
        content: string;
    }[];
    footerLinks: {
        label: string;
        href: string;
    }[];
    footerText: string[];
}
export declare const HEAD_FOOTER_EMPTY: HeadFooterData;
/** Read head/footer extras from one source file's HEAD. Layout
 * files parse as a LAYOUT block; its HEAD is read the same way. */
export declare function headFooterFromSource(source: string): HeadFooterData;
export declare function headFooterLines(data: HeadFooterData, indent?: string): string[];
/**
 * Rewrite one source file's HEAD extras: existing extra lines are
 * removed, the new set is inserted at the end of HEAD (a HEAD
 * block is created after PAGE/LAYOUT when missing). All other
 * source is preserved byte-for-byte outside those lines.
 */
export declare function applyHeadFooterToSource(source: string, data: HeadFooterData): string;
/** Validate Studio input with the same rules as the compiler. */
export declare function validateHeadFooterData(data: HeadFooterData): string[];
