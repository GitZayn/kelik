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
import { generateCanvasFull } from "./canvas.js";
import { generateCss } from "./css.js";
import { generateHtmlFull } from "./html.js";
import { generateJs } from "./js.js";
export function generate(ast, target = "html", registry, budgetBytes, options = {}) {
    if (target === "html") {
        const assembled = generateHtmlFull(ast, generateCss(ast), generateJs(ast), registry, budgetBytes, options.assets, options.requestBudget, { config: options.live, snapshots: options.liveSnapshots }, options.localAssetBytes, options.pagePath, options.liveApiUrl);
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
//# sourceMappingURL=index.js.map