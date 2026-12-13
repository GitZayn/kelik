/**
 * Kelik compiler facade — the programmatic API agents and tools call.
 *
 * Pipeline: Source → Lexer → Parser → AST → Semantic Analysis → Code Generation.
 * compile() runs the whole pipeline and never throws: every problem is
 * reported as a Diagnostic, and output is null when any error occurred.
 *
 * Targets (selection order, spec 2.0): an explicit CompileOptions.target
 * (the CLI --target flag, or a kelik.json "target" in project builds)
 * wins; otherwise the page's HEAD TARGET property; otherwise "html".
 *  - "html" (default since spec 2.0): semantic HTML/CSS, zero JavaScript
 *    unless a button carries an action. The recommended target for
 *    SEO-critical pages.
 *  - "canvas": a hybrid document — a minimal HTML shell whose visual
 *    layer is a <canvas> drawn entirely by generated JavaScript (no
 *    HTML/CSS content elements for layout/styling), plus a
 *    visually-hidden semantic mirror layer (title/meta/JSON-LD and text
 *    identical to the canvas content) so the page is indexable, a
 *    built-in Reader view that renders the mirror visibly, and a
 *    <noscript> fallback.
 *
 * Budget contract (spec 1.2): a HEAD BUDGET (or a project default
 * budget) caps the emitted size per target. Over-budget output is
 * KL3022 (error, output null, but stats still report the measured
 * size); output within 10% of the limit warns KL3023.
 *
 * Compilation is deterministic: same input + same options → byte-identical
 * output. No timestamps or randomness are embedded (the proof record
 * included — see src/proof.ts).
 */
import { type Diagnostic } from "./diagnostics.js";
import { type KnownPages } from "./semantic.js";
import { type Target } from "./codegen/index.js";
import { type KelikPlugin } from "./plugins.js";
import { type ProgramNode } from "./ast.js";
import { type EditSpan } from "./edit.js";
import { type ProofRecord } from "./proof.js";
import { type ExpandOptions } from "./expand.js";
import type { LiveProjectConfig, LiveRow } from "./live/model.js";
import { type AssetManifest } from "./assets/manifest.js";
import { type DisplayContext } from "./display/model.js";
import { type PageWeight } from "./budget.js";
export type { Target };
export type { ExpandOptions, IncludeResolver, LayoutResolver, ProjectPage, ResolvedFile } from "./expand.js";
export interface CompileOptions {
    target?: Target;
    /** Plugins registering additional `plugin:NAME` commands. */
    plugins?: KelikPlugin[];
    /**
     * Project default budget in bytes (kelik.json "budget"). A page
     * HEAD BUDGET overrides it. Null/undefined means no default.
     */
    defaultBudget?: number | null;
    /**
     * Project default external-request budget (kelik.json
     * "requestBudget", spec 3.10). A page HEAD REQUESTS overrides
     * it. Null/undefined means no default.
     */
    defaultRequestBudget?: number | null;
    /**
     * Pages known to this compile for local-link checking
     * (spec 3.10). When omitted, the compiler derives them from
     * `expand.pages` (authoritative) or from `expand.pagePath` /
     * `sourceName` (partial: links warn KL3095 instead of failing).
     */
    knownPages?: KnownPages;
    /**
     * Click-to-Edit mode (spec 2.1): emit an editable canvas page
     * with the source and span map embedded. Undefined means "the
     * page decides" (HEAD EDIT TRUE); an explicit boolean wins.
     * Edit mode selects the canvas target — it overrides an "html"
     * target from --target or HEAD TARGET (see editNote).
     */
    edit?: boolean;
    /** Source file name for the edit page's Save download. */
    sourceName?: string;
    /**
     * Locale for diagnostic messages (spec 2.2, §13.1): "en"
     * (default) or "ur". Localisation replaces only `message` and
     * adds `lang`/`fallback`; codes, spans and fixes are unchanged.
     * An unsupported locale behaves as English (the CLI rejects it
     * as a usage error before compiling).
     */
    lang?: string;
    /**
     * Kelik Data (spec 3.3): repository visibility by "owner/repo"
     * as recorded in kelik.json by `kelik db create`. Overrides the
     * source REPO prop for the KL3033 PRIVATE-in-public check.
     */
    dataRepos?: Record<string, "public" | "private">;
    /**
     * Kelik Data Supabase backend (spec 3.7): project connection
     * from kelik.json ("supabase": { url, anonKey }). Fills any
     * SUPABASE table that omits its URL or ANONKEY in source, so
     * pages can write just `DATA "orders" SUPABASE`. Source values
     * win over the project entry.
     */
    supabase?: {
        url: string;
        anonKey: string;
    };
    /**
     * Kelik Data MySQL/PostgreSQL backends (spec 3.8): generated-API
     * base URL from kelik.json ("sql": { apiUrl }). Fills any
     * MYSQL/POSTGRES table that omits its URL in source. Source
     * values win over the project entry.
     */
    sql?: {
        apiUrl: string;
    };
    /**
     * Multi-page expansion (spec 3.5): INCLUDE/LAYOUT resolvers,
     * design tokens, project page list, current page path and the
     * Web3Forms key from kelik.json. Without resolvers, INCLUDE and
     * LAYOUT report KL3038/KL3039.
     */
    expand?: ExpandOptions;
    /**
     * Asset manifest (spec 3.6) from `kelik assets`: responsive
     * variants for referenced images. Typical-variant bytes are
     * added to the budget evaluation and recorded in the proof.
     */
    assets?: AssetManifest;
    /**
     * Live-Data (spec 3.12): project live configuration from
     * kelik.json ("live"). Resolves BIND read URLs for the
     * KL3123/KL3125 checks and the embedded live config.
     */
    live?: LiveProjectConfig | null;
    /**
     * Build-fetched live snapshot rows by table (spec 3.12),
     * supplied by `kelik build` after fetching each live table.
     * Absent tables snapshot from their RECORD seeds.
     */
    liveSnapshots?: Record<string, LiveRow[]>;
    /**
     * Measured local file sizes by project-relative path (3.20),
     * supplied by `kelik build`/`compile`/`check`. Referenced local
     * subresources (images, fonts, media) then count toward the
     * BUDGET page-weight cap alongside the document and manifest
     * bytes, and the proof records the total weight. A referenced
     * local file with no supplied size makes a set BUDGET fail
     * KL3022 (the weight cannot be verified). Omit for pure-source
     * compiles: budget then caps document + manifest bytes only.
     */
    assetSizes?: Record<string, number>;
    /**
     * Display conditions (SHOWWHEN/HIDEWHEN): facts about this
     * page the compiler may decide conditions against — page
     * type, path, categories, tags, author. Project/template
     * builds supply these per page (e.g. a post's categories);
     * author falls back to HEAD AUTHOR and page type/path to the
     * known page path. Visitor clauses (user/device/referrer/
     * campaign/date) always stay runtime conditions.
     */
    displayContext?: DisplayContext;
}
export interface CompileStats {
    /** UTF-8 byte size of the output document. */
    bytes: number;
    /** gzip-compressed byte size of the output document. */
    gzipBytes: number;
    /** External requests the page makes: 1 document + referenced images. */
    requests: number;
    /** Effective budget in bytes (page BUDGET or project default), if any. */
    budgetLimit: number | null;
    /** Whether the output is within budget (null when no budget applies). */
    budgetOk: boolean | null;
    /** External requests (distinct http(s) image/video URLs; the proof count). */
    externalRequests: number;
    /** Effective request budget (page REQUESTS or project default), if any. */
    requestBudgetLimit: number | null;
    /** Whether external requests are within budget (null when no budget applies). */
    requestBudgetOk: boolean | null;
    /** RELAXED reason for the byte budget, when the page declared one. */
    budgetRelaxed: string | null;
    /** RELAXED reason for the request budget, when the page declared one. */
    requestBudgetRelaxed: string | null;
    /** Byte cost of the embedded proof record (0 when no output). */
    proofBytes: number;
    /** Typical-variant asset bytes (spec 3.6; 0 without a manifest). */
    assetBytes: number;
    /** Measured referenced local-file bytes (3.20; 0 when unmeasured). */
    localAssetBytes: number;
    /** Total page weight: document + manifest + local bytes (3.20). */
    totalBytes: number;
    /** Distinct subresource requests, local + external (3.20). */
    totalRequests: number;
}
export interface CompileResult {
    /** Generated document (canvas hybrid or HTML page), or null on failure. */
    output: string | null;
    /** Alias of `output` (kept for convenience). */
    html: string | null;
    /** All diagnostics from every phase (lexer diagnostics flow through parse). */
    diagnostics: Diagnostic[];
    /** The parsed AST (null only when no PAGE was found). */
    ast: ProgramNode | null;
    /** The target that produced (or would have produced) the output. */
    target: Target;
    stats: CompileStats;
    /** UTF-8 byte size of the output (measured even on budget failure; 0 when no output was generated). */
    bytes: number;
    /** The proof record embedded in the output (also set on budget failure). */
    proof: ProofRecord | null;
    /** Named byte contributors of the output (runtime/scene/mirror/css/body/proof/shell). */
    parts: Record<string, number>;
    /** Total page-weight measurement (3.20); null when nothing was generated. */
    weight: PageWeight | null;
    /** Whether this compile produced a Click-to-Edit page (spec 2.1). */
    edit: boolean;
    /**
     * Note when edit mode overrode an explicit "html" target
     * (editing is a canvas feature); null otherwise. The CLI prints
     * it; API callers can surface it the same way.
     */
    editNote: string | null;
    /** The edit span map embedded in the output (empty when not editing). */
    editSpans: EditSpan[];
}
/** "runtime 10,234 bytes, mirror 448 bytes, proof 912 bytes" (largest first). */
export declare function largestContributors(parts: Record<string, number>, count?: number): string;
/** The HEAD TARGET a page declares ("html" | "canvas"), or null. */
export declare function pageTarget(ast: ProgramNode | null): Target | null;
/**
 * Target selection (spec 2.0): explicit option (CLI --target / project
 * target) > HEAD TARGET > "html". An invalid HEAD TARGET is KL3024
 * (semantic analysis), so resolution falls back to "html" only for
 * reporting; the compile still fails on the diagnostic.
 */
export declare function resolveTarget(ast: ProgramNode | null, explicit?: Target): Target;
export declare function compile(source: string, options?: CompileOptions): CompileResult;
