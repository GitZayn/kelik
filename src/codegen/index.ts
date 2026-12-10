/**
 * Code generation entry point: AST -> one self-contained document.
 *
 * Targets:
 *  - "canvas" (default): minimal shell + <canvas> + generated JS
 *    that draws the whole page, plus a semantic text mirror for
 *    search engines and assistive tech. No HTML/CSS content
 *    elements are used for layout or styling.
 *  - "html": lightweight semantic HTML/CSS, only-needed rules,
 *    zero JavaScript unless a button carries an action.
 */

import type { ProgramNode } from "../ast.js";
import type { PluginRegistry } from "../plugins.js";
import { generateCanvas } from "./canvas.js";
import { generateCss } from "./css.js";
import { generateHtml } from "./html.js";
import { generateJs } from "./js.js";

export type Target = "canvas" | "html";

export interface CodegenResult {
  html: string;
  /** UTF-8 byte length of `html` (the page weight users download). */
  bytes: number;
}

export function generate(
  ast: ProgramNode,
  target: Target = "canvas",
  registry?: PluginRegistry,
): CodegenResult {
  let html: string;
  if (target === "html") {
    const css = generateCss(ast);
    const js = generateJs(ast);
    html = generateHtml(ast, css, js, registry);
  } else {
    html = generateCanvas(ast, registry);
  }
  // TextEncoder keeps codegen environment-agnostic (Node + browser)
  // while still counting true UTF-8 bytes, not UTF-16 code units.
  const bytes = new TextEncoder().encode(html).length;
  return { html, bytes };
}
