/**
 * CUSTOM custom-code blocks: shared helpers for semantic analysis,
 * both codegen targets and the proof record.
 *
 * A CUSTOM block is the deliberate escape hatch: author-supplied
 * HTML/CSS/JS that Kelik does not verify. The guarantees Kelik
 * makes (links, prices, accessibility, budgets, mirror equivalence)
 * cover the rest of the page; the block itself is marked unverified
 * in diagnostics (KL3173) and in the proof record, and runs only
 * inside a sandboxed iframe (`sandbox="allow-scripts"`, never
 * allow-same-origin) on the HTML target. The canvas target never
 * executes it — it draws a labelled placeholder box.
 */

import { getProp, walkBody, type CustomNode, type ProgramNode } from "./ast.js";
import type { ProofCustomClaim } from "./proof.js";

export const CUSTOM_DEFAULT_HEIGHT = "320px";

/** CUSTOM name / INPUT name shape: a slug starting with a letter. */
export const CUSTOM_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

/** HEIGHT shape: a CSS length, or a bare number (read as px). */
export const CUSTOM_HEIGHT_RE = /^\d+(?:\.\d+)?(?:px|%|vh|vw|em|rem|ch)?$/i;

function propString(node: CustomNode, name: string): string | undefined {
  const prop = getProp(node.props, name);
  return prop && typeof prop.value === "string" ? prop.value : undefined;
}

/** Accessible name for the iframe / placeholder (TITLE prop, else derived). */
export function customTitle(node: CustomNode): string {
  const title = propString(node, "TITLE")?.trim();
  return title ? title : `Custom block: ${node.name}`;
}

/** Normalised CSS height for the iframe (default 320px; bare number = px). */
export function customHeight(node: CustomNode): string {
  const raw = propString(node, "HEIGHT")?.trim();
  if (!raw || !CUSTOM_HEIGHT_RE.test(raw)) return CUSTOM_DEFAULT_HEIGHT;
  return /^\d+(?:\.\d+)?$/.test(raw) ? `${raw}px` : raw.toLowerCase();
}

/** Placeholder height in px for the canvas target (non-px lengths approximate). */
export function customHeightPx(node: CustomNode): number {
  const height = customHeight(node);
  const px = /^(\d+(?:\.\d+)?)px$/.exec(height);
  return px ? Math.max(0, Math.round(Number(px[1]))) : 320;
}

/**
 * The one visible-text token a CUSTOM block contributes on both
 * targets: the iframe fallback text (HTML) and the placeholder
 * label (canvas). The code's own rendered text is unverified and
 * deliberately outside the mirror/proof token stream.
 */
export function customFallbackLabel(node: CustomNode): string {
  return `Custom block "${node.name}" (unverified custom code, sandboxed)`;
}

/**
 * Secret-key patterns refused in CUSTOM code (KL3174), mirroring the
 * SHOP secret check (KL3166) and `kelik verify`'s no-secrets claim,
 * plus the common token shapes. Sandboxed code is still shipped in
 * the page, so a secret inside it is a published secret.
 */
const SECRET_PATTERNS: { re: RegExp; what: string }[] = [
  { re: /\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/, what: "a Stripe-style secret key (sk_live/sk_test/rk_/whsec_)" },
  { re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, what: "a private key" },
  { re: /\bAKIA[0-9A-Z]{16}\b/, what: "an AWS access key id" },
  { re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/, what: "a GitHub token" },
  { re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/, what: "a GitHub token" },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/, what: "a Slack token" },
  { re: /\bAIza[0-9A-Za-z_-]{20,}\b/, what: "a Google API key" },
  { re: /\bsb_secret_[A-Za-z0-9_-]{10,}\b/, what: "a Supabase secret key" },
];

/**
 * Why this CUSTOM code is refused (KL3174), or null when it may
 * ship sandboxed. The reason names the pattern kind only — the
 * matched secret itself is never echoed into a diagnostic.
 */
export function forbiddenCustomCode(code: string): string | null {
  for (const { re, what } of SECRET_PATTERNS) {
    if (re.test(code)) return what;
  }
  if (/\bjavascript\s*:/i.test(code)) return "a javascript: URL";
  if (/\bvbscript\s*:/i.test(code)) return "a vbscript: URL";
  if (/\bdata\s*:\s*text\/html/i.test(code)) return "a data:text/html URL";
  return null;
}

/** Every CUSTOM block on the page, in document order. */
export function customBlocks(ast: ProgramNode): CustomNode[] {
  const blocks: CustomNode[] = [];
  walkBody(ast.page?.body?.children ?? [], (node) => {
    if (node.kind === "Custom") blocks.push(node);
  });
  return blocks;
}

/**
 * Proof claim for CUSTOM blocks: count + names, explicitly marked
 * unverified. Present only when the page carries at least one;
 * `kelik verify` re-derives count/names from the document's
 * data-kelik-custom markers and checks the sandbox contract.
 */
export function proofCustomClaim(ast: ProgramNode): ProofCustomClaim | undefined {
  const blocks = customBlocks(ast);
  if (blocks.length === 0) return undefined;
  return { count: blocks.length, names: blocks.map((b) => b.name), unverified: true };
}
