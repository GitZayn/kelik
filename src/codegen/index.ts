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
import type { PluginRegistry } from "../plugins.js";
import type { ProofRecord } from "../proof.js";
import { generateCanvasFull } from "./canvas.js";
import { generateCss } from "./css.js";
import { generateHtmlFull } from "./html.js";
import { generateJs } from "./js.js";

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
}

export function generate(
  ast: ProgramNode,
  target: Target = "html",
  registry?: PluginRegistry,
  budgetBytes?: number | null,
): CodegenResult {
  const assembled =
    target === "html"
      ? generateHtmlFull(ast, generateCss(ast), generateJs(ast), registry, budgetBytes)
      : generateCanvasFull(ast, registry, budgetBytes);
  return {
    html: assembled.doc,
    bytes: assembled.proof.bytes,
    proof: assembled.proof,
    parts: assembled.parts,
    proofBytes: assembled.proofBytes,
  };
}
