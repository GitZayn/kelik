/**
 * Kelik proof records and page-weight budgets (spec 1.2, §7.5/§7.6).
 *
 * Every compiled document embeds a machine-verifiable proof record:
 * the same compact JSON appears in an HTML comment
 * (`<!--kelik-proof:{...}-->`) and in a `<meta name="kelik-proof">`.
 * The proof claims the output's byte size, gzip size, a deterministic
 * build hash, mirror-equivalence hashes (visible text vs semantic
 * mirror text), accessibility checks (image ALT coverage, heading
 * order, WCAG contrast ratios), the external-request count, budget
 * compliance and badge presence. `kelik verify` (src/verify.ts)
 * recomputes every claim from the emitted file itself.
 *
 * Determinism: the proof contains no timestamps or randomness, so
 * the same source always produces byte-identical proof bytes.
 *
 * Build-hash normalisation (normative): take the emitted document,
 * replace the proof JSON payload in BOTH the comment and the meta
 * with the canonical proof JSON in which `bytes` and `gzip` are 0
 * and `build` is 64 zero characters (canonical = JSON with object
 * keys sorted, no insignificant whitespace), then SHA-256 the
 * UTF-8 bytes of the result. Because the volatile fields are
 * zeroed, the hash covers every other byte of the document AND
 * every other proof field: flipping any content byte, or tampering
 * with any proof field, breaks the build-hash claim.
 *
 * Budget units are DECIMAL: 1KB = 1000 bytes, 1MB = 1000KB.
 * The binary units KiB (1024) and MiB (1024KiB) are also accepted.
 */
import { type ProgramNode } from "./ast.js";
import type { ProofFormsClaim } from "./forms.js";
import type { ProofIntegrationsClaim } from "./integrations.js";
export type { ProofFormsClaim, ProofIntegrationsClaim };
/** UTF-8 byte length of a string. */
export declare function byteLen(text: string): number;
/** SHA-256 hex digest of a string's UTF-8 bytes. */
export declare function sha256(text: string): string;
/** gzip byte size of a string's UTF-8 bytes (node zlib). */
export declare function gzipLen(text: string): number;
/** Canonical JSON: object keys sorted recursively, no whitespace. */
export declare function stableStringify(value: unknown): string;
/**
 * Parse a BUDGET size string to bytes. Accepted forms: a number
 * (integer or decimal) followed by B, KB, MB (decimal: 1000-based)
 * or KiB, MiB (binary: 1024-based); a bare number means bytes.
 * Case-insensitive; surrounding whitespace allowed. Returns null
 * for anything else (including zero and negative sizes).
 */
export declare function parseBudget(raw: string): number | null;
/** Human byte count for diagnostics, e.g. "12,507 bytes". */
export declare function formatBytes(bytes: number): string;
/** Compact size for the badge, e.g. "356 B", "1.9 KB", "12.5 KB". */
export declare function formatSize(bytes: number): string;
/** The page's own BUDGET in bytes, or null when absent/invalid. */
export declare function pageBudgetBytes(ast: ProgramNode): number | null;
/** Parse a REQUESTS value to a count (whole number ≥ 0), or null when invalid (spec 3.10). */
export declare function parseRequestBudget(raw: string): number | null;
/** The page's own REQUESTS budget, or null when absent/invalid (spec 3.10). */
export declare function pageRequestBudget(ast: ProgramNode): number | null;
/**
 * Budget relaxation reasons declared on the page (spec 3.10):
 * the non-empty RELAXED reason of the BUDGET / REQUESTS prop, or
 * undefined when that budget is enforced normally. A BUDGET
 * RELAXED with no cap of its own relaxes the project default.
 */
export declare function pageBudgetRelaxed(ast: ProgramNode): {
    bytes?: string;
    requests?: string;
};
/** True when the page asks for the footer badge (HEAD BADGE TRUE). */
export declare function pageBadge(ast: ProgramNode): boolean;
export declare const BADGE_URL = "https://kelik.zee-developers.co.uk/commands.html";
/** The badge's visible text for a document of `bytes` bytes. */
export declare function badgeTextFor(bytes: number): string;
export interface Rgba {
    r: number;
    g: number;
    b: number;
    a: number;
}
/** The CSS named colours Kelik accepts (spec 3.10), lowercase. */
export declare const NAMED_COLOR_NAMES: readonly string[];
/**
 * Parse a CSS colour: #rgb/#rgba/#rrggbb/#rrggbbaa, rgb()/rgba()
 * (comma or space syntax, percentages allowed), hsl()/hsla(), or a
 * named colour. Returns null when the value is not a plain colour
 * (e.g. a gradient) — contrast is then reported as unknown.
 */
export declare function parseColor(raw: string | undefined): Rgba | null;
/** Normalised "#rrggbb" for a parsed colour (alpha composited away by callers). */
export declare function colorHex(color: Rgba): string;
/**
 * WCAG 2.x contrast ratio between two CSS colours, rounded to two
 * decimals (black on white = 21). Returns null when either colour
 * cannot be parsed as a plain colour.
 */
export declare function contrastRatio(fgRaw: string, bgRaw: string): number | null;
/** One contrast claim: [pair, fgHex, bgHex, ratio|null, ok|null]. */
export type ContrastPair = [string, string, string, number | null, boolean | null];
export declare function contrastPair(name: string, fgRaw: string, bgRaw: string): ContrastPair;
/** Structural view of the canvas theme (see codegen/canvas.ts). */
export interface CanvasThemeLike {
    bg: string;
    fg: string;
    btnBg: string;
    btnFg: string;
    btnDark: string;
    link: string;
    h1: {
        c: string;
    };
    codeBg: string;
    codeFg: string;
    hdrBg: string;
    hdrFg: string;
    /** Footer band colours (spec 3.10.1); absent in pre-3.10.1 themes. */
    ftrBg?: string;
    ftrFg?: string;
    sbBg: string;
    sbFg: string;
}
export interface ContrastFlags {
    heading: boolean;
    link: boolean;
    button: boolean;
    darkButton: boolean;
    code: boolean;
    headerBand: boolean;
    /** Footer band present (spec 3.10.1); absent in pre-3.10.1 flags. */
    footerBand?: boolean;
    sidebar: boolean;
}
/** Contrast pairs for the canvas target, from its theme + scene flags. */
export declare function contrastPairsCanvas(theme: CanvasThemeLike, flags: ContrastFlags): ContrastPair[];
/** Parse a stylesheet into selector -> property -> value (top level only). */
export declare function parseCss(css: string): Map<string, Map<string, string>>;
/**
 * Contrast pairs for the HTML target, computed from the emitted CSS
 * plus which elements the body actually contains. Missing colours
 * fall back to browser defaults (black text on white, #0000ee
 * links, #efefef button background) — the same defaults `kelik
 * verify` uses when recomputing from the file.
 */
export declare function contrastPairsHtml(css: string, bodyHtml: string): ContrastPair[];
export declare function decodeEntities(text: string): string;
export declare function extractTokens(fragment: string): string[];
/**
 * Normalise text tokens for mirror-equivalence hashing: decorative
 * curly quotes are removed, a leading em/en-dash attribution marker
 * is stripped, whitespace runs collapse to one space, empty tokens
 * drop out, and the rest join with newlines. The same normalisation
 * is applied to both sides, so it reconciles purely decorative
 * framing (e.g. a plugin's curly-quoted testimonial) without ever
 * hiding a content difference.
 */
export declare function normaliseTokens(tokens: readonly string[]): string;
/** SHA-256 of the normalised token stream. */
export declare function hashTokens(tokens: readonly string[]): string;
/** Heading levels (1-3) of an HTML fragment, in document order. */
export declare function extractHeadings(fragment: string): number[];
/** Sane heading order: first heading is H1 and levels never skip. */
export declare function headingsOk(levels: readonly number[]): boolean;
/** [image count, images carrying an alt attribute, all covered]. */
export declare function extractAlt(fragment: string): [number, number, boolean];
/**
 * Form-label coverage of an HTML fragment (spec 3.10):
 * [fields, labelledFields, ok]. A field is an input/select/
 * textarea that a visitor can fill: hidden inputs, the honeypot
 * (name="botcheck", aria-hidden) and the nav/sidebar toggle
 * checkboxes (class k-tgl) are not fields. A field is labelled
 * when it carries a non-empty aria-label/aria-labelledby, an id
 * referenced by a <label for>, or sits inside a <label> element.
 */
export declare function extractFormLabels(fragment: string): [number, number, boolean];
/**
 * Tap-target coverage for the HTML target (spec 3.10):
 * [targets, targetsAtLeast44px, ok]. Targets are author
 * controls: buttons (excluding compiler widget chrome —
 * carousel controls, modal close, tab buttons, playground
 * chrome) and links outside text blocks (links inside
 * sentences are exempt from minimum target size under WCAG
 * 2.5.8; the proof badge link is compiler chrome). Heights
 * are estimated from the emitted CSS the same way the
 * verifier recomputes them.
 */
export declare function tapTargetsHtml(css: string, bodyHtml: string): [number, number, boolean];
/** Structural view of a canvas scene node for tap-target derivation. */
export interface SceneLike {
    t: string;
    k?: string;
    href?: string;
    bg?: string;
    pad?: [number, number, number, number];
    sz?: number;
    lh?: number;
    minh?: number;
    bd?: string;
    ic?: string;
    minw?: number;
    c?: SceneLike[];
    ops?: SceneLike[];
    tabs?: {
        c: SceneLike[];
    }[];
    items?: {
        c: SceneLike[];
    }[];
}
/**
 * Tap-target coverage for the canvas target (spec 3.10):
 * [targets, targetsAtLeast44px, ok]. Heights mirror the
 * canvas runtime's own metrics (btnMetrics/pillMetrics in
 * codegen/canvas.ts): buttons and pill links from their scene
 * metrics; plain links from their layout context (header nav
 * hit height, sidebar rows, otherwise the 48px flow hit
 * height). Widget chrome (tabs, accordion headers, carousel
 * controls, modal close) and data-panel DOM controls are not
 * counted — they are sized by the compiler, not the author.
 */
export declare function tapTargetsCanvas(scene: readonly SceneLike[], baseFontPx: number): [number, number, boolean];
/** The per-check a11y summary recorded in the proof (spec 3.10). */
export declare function a11yChecks(alt: [number, number, boolean], headings: [number[], boolean], contrast: readonly ContrastPair[], tapTargets: [number, number, boolean], formLabels: [number, number, boolean]): {
    name: string;
    ok: boolean;
}[];
/**
 * The proof's compact checks encoding (spec 3.10): a name→ok map
 * present only when at least one check fails. Absence is the
 * canonical "all five checks pass" claim — verify recomputes the
 * checks from the document and compares, and the build hash
 * covers the field either way, so the omission cannot hide a
 * failure. (The proof is embedded twice per document; the
 * omission keeps all-pass pages at their pre-3.10 size.)
 */
export declare function a11yChecksClaim(checks: {
    name: string;
    ok: boolean;
}[]): Record<string, boolean> | undefined;
/** Expand a proof a11y section's checks claim to the named list. */
export declare function expandA11yChecks(claim: Record<string, boolean> | undefined): {
    name: string;
    ok: boolean;
}[];
/** src URLs of resource-loading elements (img, video) in a fragment. */
export declare function extractResourceUrls(fragment: string): string[];
/**
 * External-request count: the number of DISTINCT absolute http(s)
 * URLs in resource-loading positions (img/video src) — the requests
 * a browser makes to other origins when the page loads. Anchor
 * hrefs are navigation, not requests, and never count; relative
 * resources are same-origin and do not count as external. Kelik
 * output makes zero external requests by construction unless the
 * author references an external image or video.
 */
export declare function externalRequestCount(urls: readonly string[]): number;
export interface ProofRecord {
    /** Proof format version. */
    v: 1;
    /** Compiler version that emitted the document. */
    kelik: string;
    /** Language spec version. */
    spec: string;
    target: "canvas" | "html";
    /** UTF-8 byte size of the whole document. */
    bytes: number;
    /** gzip byte size of the whole document. */
    gzip: number;
    /** Deterministic build hash (see normalisation note above). */
    build: string;
    /** SHA-256 of normalised visible text. */
    visible: string;
    /** SHA-256 of normalised mirror text. */
    mirror: string;
    /** visible === mirror. */
    mirrorOk: boolean;
    /** External requests on load (see externalRequestCount). */
    requests: number;
    /** [limitBytes, withinBudget] or null when no budget applies. */
    budget: [number, boolean] | null;
    /** [limitRequests, withinBudget]; absent when no request budget applies (spec 3.10). */
    requestBudget?: [number, boolean];
    /** RELAXED reason for the byte budget, when the page declared one (spec 3.10). */
    budgetRelaxed?: string;
    /** RELAXED reason for the request budget, when the page declared one (spec 3.10). */
    requestBudgetRelaxed?: string;
    /**
     * Total page-weight claim (3.20), present when the build measured
     * the page's local subresource files: their byte total, the full
     * page weight (document + local + manifest typical-variant
     * bytes, which is what BUDGET caps), and the total distinct
     * subresource request count (local + external). `kelik verify`
     * recomputes the request count and the arithmetic from the
     * document; the local byte total itself is build-measured (the
     * files are not in the document) and is covered by the build hash.
     */
    weight?: ProofWeightClaim;
    /** Whether the footer badge is rendered. */
    badge: boolean;
    /**
     * Convergence padding (a run of "0"s), present only when the
     * size/gzip fixed point needed it. Covered by the build hash
     * like every other field; verifiers ignore its content.
     */
    pad?: string;
    a11y: {
        /** [images, imagesWithAlt, ok] */
        alt: [number, number, boolean];
        /** [headingLevels, ok] */
        headings: [number[], boolean];
        contrast: ContrastPair[];
        /**
         * [targets, targetsAtLeast44px, ok] (spec 3.10). Absent only
         * when the recomputed value is [0, 0, true] (no tap targets).
         */
        tapTargets?: [number, number, boolean];
        /**
         * [fields, labelledFields, ok] (spec 3.10). Absent only when
         * the recomputed value is [0, 0, true] (no form fields).
         */
        formLabels?: [number, number, boolean];
        /**
         * Per-check summary (spec 3.10): name→ok for alt, headings,
         * contrast, tap-targets, form-labels. Present only when a
         * check fails; absence claims all five pass (see
         * a11yChecksClaim).
         */
        checks?: Record<string, boolean>;
    };
    /**
     * Kelik Data claims (spec 3.3), present only when the page
     * declares DATA tables: per table, the repository, the SHA-256
     * of its canonical schema, the PRIVATE-field count and the
     * submit mode. `kelik verify` recomputes the schema hash from
     * the embedded config and checks the encryption markers.
     * Dynamic records are never part of the proof.
     */
    data?: ProofDataClaim;
    /**
     * Form delivery claims (spec 3.5), present when the page has a
     * FORM: endpoint hosts, how many forms can actually send, and
     * the honeypot field name. `kelik verify` checks the document
     * carries the endpoints, the honeypot and the POST runtime.
     */
    forms?: ProofFormsClaim;
    /**
     * Integration claims (spec 3.5): GA4 measurement ID and the
     * BUSINESS schema.org type/name, when declared.
     */
    integrations?: ProofIntegrationsClaim;
    /**
     * Safe Interactions claims (spec 3.6), present when the page
     * uses interactions: the sorted interaction kinds and the total
     * interactive element count. `kelik verify` re-derives both
     * from the document's interaction markers.
     */
    interactions?: ProofInteractionsClaim;
    /**
     * Effects claims (spec 3.11), present when the page uses
     * EFFECT lines: the sorted effect kinds, the EFFECT instance
     * count, particle budget usage [total, largest] and any
     * RELAXED reasons. `kelik verify` re-derives kinds/count/
     * particle usage from the document's effect markers and
     * checks the budget (over-budget usage must carry reasons).
     */
    effects?: ProofEffectsClaim;
    /**
     * Asset claims (spec 3.6), present when the page was compiled
     * with an asset manifest: how many images carry responsive
     * variants and their typical-variant byte total, which counts
     * toward the BUDGET contract.
     */
    assets?: ProofAssetsClaim;
    /**
     * Live-Data claims (spec 3.12), present when the page carries
     * BIND content bindings: per binding, the table, live flag,
     * backend, snapshot row count, the SHA-256 of the canonical
     * snapshot rows and the public field names. `kelik verify`
     * recomputes the snapshot hash from the embedded live config,
     * validates snapshot rows against the field specs, and checks
     * the live runtime is present exactly when a live binding
     * exists. Runtime-fetched rows are never part of the proof.
     */
    live?: ProofLiveClaim;
    /**
     * CUSTOM custom-code claims, present only when the page carries
     * CUSTOM blocks: the block count and names, explicitly marked
     * unverified. Kelik guarantees cover the rest of the page, not
     * these blocks. `kelik verify` re-derives count/names from the
     * document's data-kelik-custom markers and checks each block's
     * sandbox contract (allow-scripts only, never allow-same-origin,
     * on the HTML target; a labelled placeholder on canvas).
     */
    custom?: ProofCustomClaim;
}
export interface ProofWeightClaim {
    /** Measured bytes of referenced local files (images, fonts, media). */
    local: number;
    /** Document + local + manifest typical-variant bytes. */
    total: number;
    /** Distinct subresource requests, local + external (document excluded). */
    requests: number;
}
export interface ProofLiveClaim {
    bindings: {
        id: string;
        table: string;
        live: boolean;
        backend: string;
        /** Snapshot rows baked into the document. */
        rows: number;
        /** SHA-256 of the canonical snapshot rows. */
        snapshot: string;
        /** Public field names the binding may render. */
        fields: string[];
    }[];
    /** Whether the live runtime ships (true iff a live binding exists). */
    runtime: boolean;
}
export interface ProofCustomClaim {
    /** CUSTOM blocks on the page. */
    count: number;
    /** Block names in document order. */
    names: string[];
    /** Always true: custom code is sandboxed and NOT verified. */
    unverified: true;
}
export interface ProofEffectsClaim {
    /** Sorted effect kinds: gradient, parallax, particles, reveal. */
    kinds: string[];
    /** EFFECT instances (one per kind per container). */
    count: number;
    /** Particle budget usage: [page total, largest single effect]. */
    particles?: [number, number];
    /** RELAXED reasons recorded when a particle budget is exceeded. */
    particleRelaxed?: string[];
}
export interface ProofInteractionsClaim {
    /** Sorted unique kinds: accordion, copy, countdown, modal, openhours, reveal, share, showif, tabs, toggle. */
    kinds: string[];
    /** Interactive elements: controllers (ONCLICK buttons) + widgets. */
    count: number;
}
export interface ProofAssetsClaim {
    /** Images emitted with a srcset of responsive variants. */
    images: number;
    /** Typical-variant byte total of referenced assets (counts toward BUDGET). */
    bytes: number;
}
export interface ProofDataClaim {
    tables: {
        name: string;
        repo: string;
        /** SHA-256 of the canonical table schema. */
        schema: string;
        /** Number of PRIVATE (encrypted) fields. */
        priv: number;
        submit: "direct" | "pr" | "queue";
        /** Storage backend when not GitHub (spec 3.7; local spec 3.13). */
        backend?: "supabase" | "mysql" | "postgres" | "local";
    }[];
    /** ACTION names compiled to Supabase RPCs (spec 3.7). */
    actions?: string[];
    /** Stripe Payment Link URLs claimed by PAYMENT blocks (spec 3.7). */
    payments?: {
        links: string[];
    };
    /** FUNCTION names (spec 3.8): generated Edge Functions. */
    functions?: string[];
    /** ON triggers as "EVENT table call" (spec 3.8). */
    triggers?: string[];
    /** SCHEDULEs as "name cron" (spec 3.8): pg_cron jobs. */
    schedules?: string[];
    /** APIs as "table:access" (spec 3.8). */
    apis?: string[];
}
/** Escape a JSON payload for an HTML comment (no `-->` breakouts). */
export declare function proofCommentPayload(json: string): string;
/**
 * Escape a JSON payload for a single-quoted attribute value.
 * Single quotes keep the payload compact: JSON's many double
 * quotes need no escaping (a `&quot;` per quote would add ~5
 * bytes each). Only &, <, > and ' itself are escaped.
 */
export declare function proofMetaPayload(json: string): string;
export declare function proofCommentTag(json: string): string;
export declare function proofMetaTag(json: string): string;
/** Canonical proof JSON (sorted keys, compact). */
export declare function canonicalProofJson(proof: ProofRecord): string;
/** The canonical proof JSON with volatile fields zeroed (build-hash input). */
export declare function zeroedProofJson(proof: ProofRecord): string;
/**
 * Normalise a document for build-hash computation: replace both
 * proof payloads with the zeroed canonical proof JSON.
 */
export declare function normaliseDocument(doc: string, proof: ProofRecord): string;
/** Deterministic build hash of a document carrying `proof`. */
export declare function buildHashOf(doc: string, proof: ProofRecord): string;
export interface ExtractedProof {
    /** Parsed proof from the HTML comment (null when absent/invalid). */
    fromComment: ProofRecord | null;
    /** Parsed proof from the meta tag (null when absent/invalid). */
    fromMeta: ProofRecord | null;
    /** Raw comment payload text (null when absent). */
    commentPayload: string | null;
    /** Raw meta payload text, entity-decoded (null when absent). */
    metaPayload: string | null;
}
/** Extract the proof record(s) embedded in an emitted document. */
export declare function extractProof(doc: string): ExtractedProof;
export interface ProofBuild {
    /** The full document (proof payloads inserted from the given JSON). */
    doc: string;
    /** Visible-text tokens (scene / AST side). */
    visibleTokens: string[];
    /** Mirror-text tokens (mirror / body side). */
    mirrorTokens: string[];
    contrast: ContrastPair[];
    /** Tap-target coverage [targets, passing, ok] for this target (spec 3.10). */
    tapTargets: [number, number, boolean];
    /** HTML fragment the alt/heading/request claims are computed from. */
    a11yFragment: string;
    /** Resource URLs (img/video srcs) for the request count. */
    resourceUrls: string[];
    /** Named byte contributors, excluding the proof block itself. */
    parts: Record<string, number>;
    /** Kelik Data claims (spec 3.3), when the page declares DATA tables. */
    data?: ProofDataClaim;
    /** Form delivery claims (spec 3.5), when the page has a FORM. */
    forms?: ProofFormsClaim;
    /** Integration claims (spec 3.5), when ANALYTICS/BUSINESS declared. */
    integrations?: ProofIntegrationsClaim;
    /** Safe Interactions claims (spec 3.6), when the page uses interactions. */
    interactions?: ProofInteractionsClaim;
    /** Effects claims (spec 3.11), when the page uses EFFECT lines. */
    effects?: ProofEffectsClaim;
    /** Asset claims (spec 3.6), when compiled with an asset manifest. */
    assets?: ProofAssetsClaim;
    /** Live-Data claims (spec 3.12), when the page carries BINDs. */
    live?: ProofLiveClaim;
    /** CUSTOM claims, when the page carries CUSTOM blocks. */
    custom?: ProofCustomClaim;
}
export interface AssembledDocument {
    doc: string;
    proof: ProofRecord;
    /** Byte contributors including `proof`; sums to the document size. */
    parts: Record<string, number>;
    /** Byte cost of the proof block (comment + meta). */
    proofBytes: number;
}
/**
 * Assemble a document with its proof record. The proof claims the
 * document's own size and gzip size, and the badge prints the size,
 * so assembly iterates to a fixed point: build with the current
 * proof/badge text, recompute both from the built document, and
 * repeat until neither changes. Hash fields have fixed length, so
 * this converges in a few iterations; the result is deterministic.
 */
export declare function assembleWithProof(options: {
    target: "canvas" | "html";
    budgetBytes: number | null;
    /** Effective external-request budget (spec 3.10); null/undefined = none. */
    requestBudgetLimit?: number | null;
    /** RELAXED reason recorded for the byte budget (spec 3.10). */
    budgetRelaxed?: string;
    /** RELAXED reason recorded for the request budget (spec 3.10). */
    requestBudgetRelaxed?: string;
    /**
     * Measured bytes of referenced local subresource files (3.20).
     * Undefined = the build did not measure local files (no weight
     * claim, budget caps document + manifest bytes as before).
     */
    localAssetBytes?: number;
    badge: boolean;
    build: (badgeText: string | null, proofJson: string) => ProofBuild;
}): AssembledDocument;
