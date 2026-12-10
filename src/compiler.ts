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

import { gzipSync } from "node:zlib";
import { error, hasErrors, warning, type Diagnostic } from "./diagnostics.js";
import { parse } from "./parser.js";
import { analyze } from "./semantic.js";
import { generate, type Target } from "./codegen/index.js";
import { createRegistry, type KelikPlugin } from "./plugins.js";
import { getProp, type ProgramNode } from "./ast.js";
import { pageEditEnabled, type EditSpan } from "./edit.js";
import { formatBytes, pageBudgetBytes, type ProofRecord } from "./proof.js";
import { localizeDiagnostics } from "./i18n/index.js";

export type { Target };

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
  /** Byte cost of the embedded proof record (0 when no output). */
  proofBytes: number;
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

function countRequests(output: string): number {
  // 1 document + each unique referenced image (the canvas mirror and the
  // scene data reference the same image; count it once).
  const urls = new Set<string>();
  for (const m of output.matchAll(/<img[^>]+src="([^"]+)"/gi)) urls.add(m[1] as string);
  for (const m of output.matchAll(/"src"\s*:\s*"([^"]+)"/g)) urls.add(m[1] as string);
  return 1 + urls.size;
}

/** "runtime 10,234 bytes, mirror 448 bytes, proof 912 bytes" (largest first). */
export function largestContributors(parts: Record<string, number>, count = 3): string {
  return Object.entries(parts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([name, n]) => `${name} ${formatBytes(n)}`)
    .join(", ");
}

const EMPTY_STATS: CompileStats = {
  bytes: 0,
  gzipBytes: 0,
  requests: 0,
  budgetLimit: null,
  budgetOk: null,
  proofBytes: 0,
};

/** The HEAD TARGET a page declares ("html" | "canvas"), or null. */
export function pageTarget(ast: ProgramNode | null): Target | null {
  const head = ast?.page?.head;
  if (!head) return null;
  const prop = getProp(head.props, "TARGET");
  if (!prop || typeof prop.value !== "string") return null;
  const value = prop.value.trim().toLowerCase();
  return value === "html" || value === "canvas" ? value : null;
}

/**
 * Target selection (spec 2.0): explicit option (CLI --target / project
 * target) > HEAD TARGET > "html". An invalid HEAD TARGET is KL3024
 * (semantic analysis), so resolution falls back to "html" only for
 * reporting; the compile still fails on the diagnostic.
 */
export function resolveTarget(ast: ProgramNode | null, explicit?: Target): Target {
  return explicit ?? pageTarget(ast) ?? "html";
}

export function compile(source: string, options: CompileOptions = {}): CompileResult {
  const result = compileInner(source, options);
  if (options.lang === undefined) return result;
  return { ...result, diagnostics: localizeDiagnostics(result.diagnostics, options.lang) };
}

function compileInner(source: string, options: CompileOptions = {}): CompileResult {
  const registry = createRegistry(options.plugins ?? []);
  const { ast, diagnostics } = parse(source, registry);
  // Edit mode (spec 2.1): --edit / options.edit, else HEAD EDIT
  // TRUE. Editing is a canvas feature, so edit mode selects the
  // canvas target, overriding an explicit "html" from --target or
  // HEAD TARGET; the override is reported as editNote.
  const edit = options.edit ?? pageEditEnabled(ast);
  const baseTarget: Target = resolveTarget(ast, options.target);
  const target: Target = edit ? "canvas" : baseTarget;
  const editNote: string | null =
    edit && baseTarget !== "canvas" && (options.target === "html" || pageTarget(ast) === "html")
      ? pageTarget(ast) === "html" && options.target === undefined
        ? 'Edit mode selects the canvas target (editing is a canvas feature); this page declares TARGET "html", which edit mode overrides.'
        : 'Edit mode selects the canvas target (editing is a canvas feature); the "html" target is overridden.'
      : null;
  const all: Diagnostic[] = [...diagnostics];

  if (ast && ast.page) {
    all.push(...analyze(ast, registry, { dataRepos: options.dataRepos }));
  }

  if (!ast || !ast.page || hasErrors(all)) {
    return {
      output: null,
      html: null,
      diagnostics: all,
      ast,
      target,
      stats: { ...EMPTY_STATS },
      bytes: 0,
      proof: null,
      parts: {},
      edit,
      editNote,
      editSpans: [],
    };
  }

  const budgetLimit = pageBudgetBytes(ast) ?? options.defaultBudget ?? null;
  const generated = generate(ast, target, registry, budgetLimit, {
    edit: edit ? { source, file: options.sourceName } : null,
  });
  const { html, bytes, proof, parts, proofBytes, editSpans } = generated;
  const stats: CompileStats = {
    bytes,
    gzipBytes: gzipSync(html).length,
    requests: countRequests(html),
    budgetLimit,
    budgetOk: budgetLimit === null ? null : bytes <= budgetLimit,
    proofBytes,
  };

  if (budgetLimit !== null) {
    const budgetProp = ast.page.head ? getProp(ast.page.head.props, "BUDGET") : undefined;
    const span = budgetProp?.span ?? ast.page.span;
    if (bytes > budgetLimit) {
      const overage = bytes - budgetLimit;
      all.push(
        error(
          "KL3022",
          `Budget exceeded: ${target} output is ${formatBytes(bytes)}, over the ${formatBytes(budgetLimit)} budget by ${formatBytes(overage)}. Largest contributors: ${largestContributors(parts)}`,
          span,
        ),
      );
      return {
        output: null,
        html: null,
        diagnostics: all,
        ast,
        target,
        stats,
        bytes,
        proof,
        parts,
        edit,
        editNote,
        editSpans,
      };
    }
    if (bytes >= budgetLimit * 0.9) {
      all.push(
        warning(
          "KL3023",
          `Near budget: ${target} output is ${formatBytes(bytes)}, within 10% of the ${formatBytes(budgetLimit)} budget (${formatBytes(budgetLimit - bytes)} to spare)`,
          span,
        ),
      );
    }
  }

  return {
    output: html,
    html,
    diagnostics: all,
    ast,
    target,
    stats,
    bytes,
    proof,
    parts,
    edit,
    editNote,
    editSpans,
  };
}
