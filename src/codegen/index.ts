/**
 * Code generation entry point: AST -> one self-contained document.
 *
 * Targets:
 *  - "html" (default since spec 2.0): lightweight semantic HTML/CSS,
 *    only-needed rules, zero JavaScript unless a button carries an
 *    action.
 *  - "canvas": minimal shell + <canvas> + generated JS that draws the
 *    whole page, plus a semantic text mirror for search engines and
 *    assistive tech and a built-in Reader view. No HTML/CSS content
 *    elements are used for layout or styling.
 *
 * Both targets embed the proof record (src/proof.ts) and
 * report named byte contributors (`parts`) so budget failures can
 * name the largest costs. `budgetBytes` is the effective budget
 * (page BUDGET, or the project default); undefined reads the
 * page's own BUDGET, null means no budget.
 */

import type { ProgramNode } from "../ast.js";
import type { EditSpan } from "../edit.js";
import type { PluginRegistry } from "../plugins.js";
import type { ProofRecord } from "../proof.js";
import type { AssetManifest } from "../assets/manifest.js";
import { generateCanvasFull } from "./canvas.js";
import { generateCss } from "./css.js";
import { generateHtmlFull } from "./html.js";
import { generateJs } from "./js.js";
import type { LiveProjectConfig, LiveRow } from "../live/model.js";

export type Target = "canvas" | "html";

export interface CodegenResult {
  html: string;
  /** UTF-8 byte length of `html` (the page weight users download). */
  bytes: number;
  /** The proof record embedded in `html`. */
  proof: ProofRecord;
  /** Named byte contributors (runtime/scene/mirror/css/body/proof/shell). */
  parts: Record<string, number>;
  /** Byte cost of the embedded proof block (comment + meta). */
  proofBytes: number;
  /** Click-to-Edit span map (empty unless edit mode generated it). */
  editSpans: EditSpan[];
}

export interface GenerateOptions {
  /**
   * Click-to-Edit mode (spec 2.1, canvas target): embed the source
   * and span map plus the edit runtime. `source` is the original
   * `.kelik` text the AST was parsed from; `file` names the
   * downloaded source (default "page.kelik").
   */
  edit?: { source: string; file?: string } | null;
  /**
   * Asset manifest (spec 3.6): responsive image variants from
   * `kelik assets`. Images with manifest entries emit srcset /
   * sizes / intrinsic dimensions; typical-variant bytes count
   * toward the budget.
   */
  assets?: AssetManifest;
  /**
   * Effective external-request budget (spec 3.10): the page's
   * REQUESTS cap, or the project "requestBudget" default.
   * Undefined reads the page's own REQUESTS; null = no cap.
   */
  requestBudget?: number | null;
  /**
   * Live-Data (spec 3.12): project live configuration
   * (kelik.json "live") and build-fetched snapshot rows by
   * table. Without snapshots, BIND snapshots come from the
   * tables' RECORD seeds.
   */
  live?: LiveProjectConfig | null;
  liveSnapshots?: Record<string, LiveRow[]>;
  /** Authored page path ("about.html") for clean-URL rewriting. */
  pagePath?: string;
  /** Public Live API base URL (kelik.json sql.apiUrl). */
  liveApiUrl?: string;
  /** Measured local subresource bytes (3.20); see proof weight claim. */
  localAssetBytes?: number;
}

export function generate(
  ast: ProgramNode,
  target: Target = "html",
  registry?: PluginRegistry,
  budgetBytes?: number | null,
  options: GenerateOptions = {},
): CodegenResult {
  if (target === "html") {
    const assembled = generateHtmlFull(
      ast,
      generateCss(ast),
      generateJs(ast),
      registry,
      budgetBytes,
      options.assets,
      options.requestBudget,
      { config: options.live, snapshots: options.liveSnapshots },
      options.localAssetBytes,
      options.pagePath,
      options.liveApiUrl,
    );
    return {
      html: assembled.doc,
      bytes: assembled.proof.bytes,
      proof: assembled.proof,
      parts: assembled.parts,
      proofBytes: assembled.proofBytes,
      editSpans: [],
    };
  }
  const assembled = generateCanvasFull(ast, registry, budgetBytes, options.edit, options.assets, options.requestBudget, {
    config: options.live,
    snapshots: options.liveSnapshots,
  }, options.localAssetBytes, options.pagePath, options.liveApiUrl);
  return {
    html: assembled.doc,
    bytes: assembled.proof.bytes,
    proof: assembled.proof,
    parts: assembled.parts,
    proofBytes: assembled.proofBytes,
    editSpans: assembled.spans,
  };
}
