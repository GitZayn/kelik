/**
 * Kelik Studio core — the pure, browser-safe editing model behind the
 * visual drag-and-drop editor (Kelik Studio).
 *
 * Everything here works on Kelik *source text*: parse → mutate the AST
 * → print. The printer is the single source of truth for formatting, so
 * every Studio edit round-trips through the same canonical form the CLI
 * produces (`print(parse(print(parse(src)))) === print(parse(src))`).
 *
 * Browser safety: this module imports only the parser, the printer and
 * AST types. No Node.js imports, no filesystem, no DOM — it runs
 * identically under Node (tests) and in the browser (Studio UI).
 *
 * Sections: a "section" is one top-level BODY child of a page —
 * except a MAIN landmark, whose children are the sections (imported
 * and generated pages wrap their content sections in MAIN, and each
 * one must stay individually selectable, movable and styleable in
 * Builder; an empty MAIN stays a section itself so it remains
 * visible). Studio lists, reorders, duplicates and deletes sections,
 * inserts snippet fragments, and edits the texts and style props
 * inside a section. Structural edits act on the section's real
 * parent list (BODY or MAIN), so the landmark structure survives:
 * HEADER / FOOTER / NAV / MAIN never land inside MAIN, and a snippet
 * dropped between the last MAIN section and the FOOTER joins MAIN.
 *
 * Text paths: `listSections` returns, per section, every editable text
 * with a stable path of the form `<nodePath>#<field>`:
 *   - nodePath is `self` for the section node itself, otherwise the
 *     dot-joined child indices from the section node (`0`, `1.2`, …).
 *     Tabs and accordion items count as children of TABS / ACCORDION.
 *   - field is `text` for the node's own text (leaf text, button/link
 *     label, form title, tab label, accordion item title, …) or
 *     `prop:NAME` for an editable string prop (ALT, URL, NAME, …).
 * `setSectionText` resolves the same path back to the AST node, so a
 * path from `listSections` always edits exactly the text it named.
 * Paths are positional: they are valid for the source they were listed
 * from and must be re-listed after a structural edit.
 *
 * Breakpoint style edits: Kelik instance props have no breakpoint
 * dimension, but STYLES classes do (MOBILE / TABLET variants, spec
 * 3.4). A breakpoint edit therefore creates or updates a generated
 * class and applies it to the section with a CLASS prop:
 *   - the class name is seeded from the section index
 *     (`studio-<index>`, then `studio-<index>-2`, … if taken), but once
 *     applied it is *stable*: later edits find the section's existing
 *     `studio-*` class and reuse it, so reordering or deleting other
 *     sections never merges two sections' breakpoint styles;
 *   - the prop is upserted into that class's MOBILE or TABLET variant;
 *   - base (desktop) edits write instance props directly, which win
 *     over classes in the cascade, so base and breakpoint values can
 *     coexist without fighting.
 * Setting a prop value to the empty string removes the prop.
 */
/** One editable text inside a section, addressed by its text path. */
export interface SectionText {
    /** `<nodePath>#<field>` — see the module header for the scheme. */
    path: string;
    text: string;
}
/** One section of a page, as Studio presents it (see module header). */
export interface SectionInfo {
    /** Position in the flattened section list (0-based). */
    index: number;
    /** Display kind: the container/leaf tag, or the node kind. */
    kind: string;
    /** First heading text, else first text, else the kind. */
    label: string;
    /** True when the section lives inside the page's MAIN landmark. */
    inMain: boolean;
    texts: SectionText[];
}
/** Style props of one section, split by breakpoint target. */
export interface SectionStyleProps {
    /** Instance props on the section node (desktop / base). */
    base: Record<string, string>;
    /** MOBILE variant props merged from the section's applied classes. */
    mobile: Record<string, string>;
    /** TABLET variant props merged from the section's applied classes. */
    tablet: Record<string, string>;
    /** HOVER variant props merged from the section's applied classes. */
    hover: Record<string, string>;
}
/** A DATA table declared on a page (spec 3.3 / 3.7). */
export interface DataTableInfo {
    name: string;
    /** Storage backend as declared ("github", "supabase", …). */
    backend: string;
    repo: string | null;
    supabaseUrl: string | null;
    fields: {
        name: string;
        type: string;
        private: boolean;
        required: boolean;
        encrypted: boolean;
    }[];
}
/** A Studio project: a named set of Kelik pages. */
export interface StudioProject {
    name: string;
    pages: {
        name: string;
        source: string;
    }[];
}
/** One insertable section snippet (a Kelik body fragment). */
export interface StudioSnippet {
    id: string;
    name: string;
    description: string;
    source: string;
}
/**
 * List a page source's sections: BODY children in order, with a
 * non-empty MAIN flattened into its child sections.
 */
export declare function listSections(source: string): SectionInfo[];
/**
 * Move the section at `from` so it ends up at index `to` in the
 * resulting flattened order. Moving across the MAIN boundary
 * reparents the section (a content section dragged above the HEADER
 * leaves MAIN; one dragged into the MAIN range joins it), except
 * landmarks, which stay at BODY level. Returns the printed source.
 */
export declare function moveSection(source: string, from: number, to: number): string;
/** Delete the section at `index`. Returns the printed source. */
export declare function deleteSection(source: string, index: number): string;
/** Duplicate the section at `index`, inserting the copy after it. */
export declare function duplicateSection(source: string, index: number): string;
/**
 * Insert a Kelik body fragment (one or more body commands) at section
 * position `atIndex` (clamped to the section range; `sections.length`
 * appends). Throws when the fragment does not parse.
 */
export declare function insertSnippet(source: string, atIndex: number, snippetBodySource: string): string;
/**
 * Replace one editable text inside a section. `textPath` must come
 * from `listSections` for the same source. Returns printed source.
 */
export declare function setSectionText(source: string, sectionIndex: number, textPath: string, newText: string): string;
/** Read a section's style props, split into base / mobile / tablet. */
export declare function getSectionStyleProps(source: string, sectionIndex: number): SectionStyleProps;
/**
 * Set a style prop on a container section. Without `breakpoint` the
 * prop is written as an instance prop; with `"mobile"` / `"tablet"`
 * it is written into the section's generated STYLES class variant
 * (see the module header). An empty value removes the prop.
 */
export declare function setSectionProp(source: string, sectionIndex: number, propName: string, value: string, breakpoint?: "mobile" | "tablet" | "hover"): string;
/** Parse and re-print a page source in canonical form. */
export declare function roundTrip(source: string): string;
/** List the DATA tables declared on a page, with their fields. */
export declare function listDataTables(source: string): DataTableInfo[];
/** Serialize a Studio project to JSON (versioned envelope). */
export declare function serializeProject(project: StudioProject): string;
/** Parse a serialized Studio project. Throws on malformed input. */
export declare function deserializeProject(json: string): StudioProject;
/** A minimal compilable page source for a new Studio page. */
export declare function blankPageSource(title: string): string;
/**
 * The Studio snippet palette. Every snippet is a Kelik body fragment
 * built from plain commands (SECTION / COLUMNS / DIV / ACCORDION /
 * FORM / FOOTER) and compiles with zero errors on any page — the
 * test suite inserts each one and compiles the result.
 */
export declare const SNIPPETS: StudioSnippet[];
export declare function validateClassNames(input: string): string[];
/** All class names defined in the page STYLES block (reuse suggestions). */
export declare function listSiteClasses(source: string): string[];
/** All element ids already used on the page. */
export declare function listPageIds(source: string): string[];
/**
 * Set the user classes on a block. Names are validated; a STYLES
 * definition is created for each new class so the page never carries
 * an unknown class (KL3043). Generated studio-* breakpoint classes
 * are preserved.
 */
export declare function setSectionClasses(source: string, sectionIndex: number, input: string): string;
/**
 * Set the element id on a block. Ids are unique per page: a duplicate
 * is refused with the reason, so anchor links (#id) always land on
 * exactly one element.
 */
export declare function setSectionId(source: string, sectionIndex: number, id: string): string;
/**
 * Scoped custom CSS: simple `.class { prop: value; }` rules are stored
 * as STYLES class definitions in the page source, so verify still
 * checks contrast and speed. !important, @import, external url() and
 * global selectors are refused — custom CSS can never break the rest
 * of the site silently.
 */
export declare function applyCustomCss(source: string, css: string): string;
/** Current scoped custom CSS, read back from STYLES class definitions. */
export declare function readCustomCss(source: string): string;
/** One visual control in the Builder CSS panel. */
export interface CssPanelField {
    /** Kelik style prop written to source, e.g. "PADDING". */
    prop: string;
    label: string;
    kind: "color" | "text" | "select";
    placeholder?: string;
    options?: readonly string[];
}
/** A labelled group of CSS panel controls. Shared by both Studios. */
export interface CssPanelGroup {
    id: string;
    label: string;
    fields: readonly CssPanelField[];
}
/**
 * The Builder CSS panel: every visual control both Studios render for
 * the selected element. Only props the compiler actually emits are
 * listed — a control that does nothing is worse than a missing one.
 * Values are per device: desktop writes instance props, tablet /
 * mobile / hover write the generated studio-* class variants.
 */
export declare const CSS_PANEL_GROUPS: readonly CssPanelGroup[];
/** Every prop the CSS panel may write. Anything else is refused. */
export declare const CSS_PANEL_PROPS: ReadonlySet<string>;
/** Device/state a CSS panel edit targets. */
export type CssPanelDevice = "desktop" | "tablet" | "mobile" | "hover";
/**
 * Apply visual CSS panel values to one element for one device.
 * Desktop writes instance props; tablet/mobile/hover write the
 * generated studio-* class variant, so one element can carry a
 * different padding, size or colour on each device. An empty value
 * removes that prop for that device only.
 */
export declare function applyCssPanelProps(source: string, sectionIndex: number, props: Record<string, string>, device?: CssPanelDevice): string;
/**
 * Per-element custom CSS (declarations only, no selector). Stored in
 * the element's generated studio-* class — base for desktop, the
 * TABLET/MOBILE/HOVER variant for the other targets — so it travels
 * with the element and verify still checks the page. Applying
 * upserts each declaration for that device (visual panel values for
 * the same device live in the same variant and are kept); clear a
 * single value from its visual control.
 */
export declare function applyElementCss(source: string, sectionIndex: number, css: string, device?: CssPanelDevice): string;
/** This element's custom CSS for one device, as declarations text. */
export declare function readElementCss(source: string, sectionIndex: number, device?: CssPanelDevice): string;
/** One row in the Builder navigator (layers) tree. */
export interface NavigatorNode {
    /** Section index for top-level rows; -1 for child rows. */
    index: number;
    kind: string;
    label: string;
    depth: number;
    children: NavigatorNode[];
}
/**
 * Navigator (layers) tree: every top-level block with its nested
 * elements underneath, so the owner can see the page structure and
 * jump to a block. Child rows are structure only until nested
 * element selection ships (docs/BUILDER-GAP.md P1).
 */
export declare function listNavigator(source: string): NavigatorNode[];
/**
 * Copy one block as a Kelik body fragment (clipboard text). Paste it
 * on this page or another page with pasteSection; the fragment is
 * plain Kelik source, so it also pastes into a text editor.
 */
export declare function copySection(source: string, index: number): string;
/** Paste a copied block fragment at section position `atIndex`. */
export declare function pasteSection(source: string, fragment: string, atIndex: number): string;
