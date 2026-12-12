/**
 * Head & footer extras (spec 3.20.4): user-managed <link> and
 * <meta> tags plus footer links/text, declared in HEAD so they
 * live in Kelik source — per page, or per site via the layout
 * HEAD (page entries merge over layout entries, page wins on the
 * same identity). Everything is validated before it can ship:
 * https-only head links, an allowlist of rel values (never
 * stylesheet/import/script-bearing rels), no meta refresh or
 * charset/viewport overrides, no duplicate canonical, and footer
 * text is plain text (escaped), never raw HTML. The proof record
 * claims the extras so `kelik verify` recomputes them.
 */
import type { Prop, ProgramNode } from "./ast.js";
export interface HeadLink {
    rel: string;
    href: string;
    type?: string;
    prop: Prop;
}
export interface HeadMeta {
    kind: "name" | "property";
    key: string;
    content: string;
    prop: Prop;
}
export interface FooterLink {
    label: string;
    href: string;
    prop: Prop;
}
export interface HeadExtras {
    links: HeadLink[];
    meta: HeadMeta[];
    footerLinks: FooterLink[];
    footerText: string[];
    footerTextProps: Prop[];
}
/** rel values a user link may carry. Script/style-bearing rels
 * (stylesheet, import, modulepreload, preload-as-script) are
 * refused: custom code belongs in a CUSTOM block, marked
 * unverified, never smuggled through a <link>. */
export declare const HEAD_LINK_RELS: ReadonlySet<string>;
export declare const HEAD_EXTRAS_LIMIT = 50;
/** Read the declared extras from HEAD (unvalidated shapes are
 * dropped here; semantic analysis reports them as KL3176). */
export declare function headExtras(ast: ProgramNode): HeadExtras;
export declare function parseMetaKey(raw: string): {
    kind: "name" | "property";
    key: string;
} | null;
export interface HeadExtraProblem {
    message: string;
    prop: Prop;
}
/** Validate declared extras. Returns every problem found; the
 * caller reports them as KL3176 errors. `hasCanonicalProp` is
 * true when HEAD CANONICAL is also declared. */
export declare function validateHeadExtras(extras: HeadExtras, hasCanonicalProp: boolean): HeadExtraProblem[];
/** The <link>/<meta> tags for HEAD, in declared order. Invalid
 * entries are skipped (semantic analysis already refused them). */
export declare function headExtrasTags(ast: ProgramNode): string;
/** Footer links/text block appended at the end of the page body.
 * Plain text only, escaped; external links get rel="noopener". */
export declare function footerExtrasHtml(ast: ProgramNode): string;
export interface HeadExtrasClaim {
    links: {
        rel: string;
        href: string;
        type?: string;
    }[];
    meta: {
        kind: string;
        key: string;
        content: string;
    }[];
    footerLinks: {
        label: string;
        href: string;
    }[];
    footerText: string[];
}
export declare function headExtrasClaim(ast: ProgramNode): HeadExtrasClaim | undefined;
