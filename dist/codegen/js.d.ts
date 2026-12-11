/**
 * JavaScript generation.
 *
 * The runtime is emitted ONLY when at least one BUTTON carries an
 * ACTION — a page with no actions ships zero JavaScript. The runtime
 * is a fixed, minified string: it contains no eval/Function and no
 * user-supplied code (SCRIPT blocks are ignored in v1.0).
 */
import type { ProgramNode } from "../ast.js";
export declare function generateJs(ast: ProgramNode): string;
