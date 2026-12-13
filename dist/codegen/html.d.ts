/**
 * HTML generation: one self-contained, minified document.
 *
 * Every piece of user text passes through escapeHtml / escapeAttr —
 * raw user text is never emitted. SCRIPT blocks are ignored in v1.0
 * (their lines are reserved for a future release; see ast.ts).
 */
import type { PluginNode, ProgramNode } from "../ast.js";
import { getProp } from "../ast.js";
import { type LiveProjectConfig, type LiveRow } from "../live/model.js";
import { type FontDef } from "../assets/fonts.js";
import { type AssetManifest } from "../assets/manifest.js";
import type { PluginRegistry } from "../plugins.js";
import { type AssembledDocument } from "../proof.js";
/** Helpers handed to plugin renderers. */
export interface PluginHelpers {
    escapeHtml: (text: string) => string;
    escapeAttr: (text: string) => string;
    /** Allowlist a URL for href/src (disallowed schemes and
     * protocol-relative hosts become "#"). escapeAttr alone does
     * not stop a javascript: href. */
    safeUrl: (url: string) => string;
    getProp: typeof getProp;
}
export declare const pluginHelpers: PluginHelpers;
/** Resolve a plugin command by its full or bare name. */
export declare function pluginCommand(registry: PluginRegistry | undefined, node: PluginNode): import("../plugins.js").PluginCommand | undefined;
/** Escape text-node content: & < > */
export declare function escapeHtml(text: string): string;
/** Escape a double-quoted attribute value: escapeHtml plus " and '. */
export declare function escapeAttr(text: string): string;
/** Font definitions declared on the page (spec 3.6), in source order. */
export declare function fontDefsFromAst(ast: ProgramNode): FontDef[];
/**
 * Visible-text tokens of the page from the AST side, mirroring
 * renderNode's semantics exactly (same fallbacks, same table
 * handling), for the proof record's mirror-equivalence hash.
 */
export declare function astVisibleTokens(ast: ProgramNode, registry?: PluginRegistry, badgeText?: string | null, live?: {
    config?: LiveProjectConfig | null;
    snapshots?: Record<string, LiveRow[]>;
}): string[];
export interface HtmlBuildOptions {
    badgeText?: string | null;
    proofJson?: string;
    /** Asset manifest (spec 3.6) for responsive image variants. */
    assets?: AssetManifest;
    /** Live-Data project configuration (kelik.json "live", spec 3.12). */
    live?: LiveProjectConfig | null;
    /** Build-fetched live snapshot rows by table (spec 3.12). */
    liveSnapshots?: Record<string, LiveRow[]>;
    pagePath?: string;
    liveApiUrl?: string;
}
/** Assemble the HTML-target document (proof payloads inserted verbatim). */
export declare function assembleHtml(ast: ProgramNode, css: string, js: string, registry?: PluginRegistry, options?: HtmlBuildOptions): {
    doc: string;
    body: string;
};
/** Asset proof claim (spec 3.6): responsive images + typical-variant bytes. */
export declare function proofAssetsClaim(ast: ProgramNode, manifest: AssetManifest): {
    images: number;
    bytes: number;
};
/** Full HTML-target generation: document + proof record + byte parts. */
export declare function generateHtmlFull(ast: ProgramNode, css: string, js: string, registry?: PluginRegistry, budgetBytes?: number | null, assets?: AssetManifest, requestBudgetLimit?: number | null, live?: {
    config?: LiveProjectConfig | null;
    snapshots?: Record<string, LiveRow[]>;
}, localAssetBytes?: number, pagePath?: string, liveApiUrl?: string): AssembledDocument;
export declare function generateHtml(ast: ProgramNode, css: string, js: string, registry?: PluginRegistry): string;
