/**
 * Shareable proof report page (3.20): one self-contained HTML page
 * summarising what `kelik verify` recomputes for every page of a
 * site — "passes N of M guarantees".
 *
 * Honest-claims rule: the report contains ONLY claims verify
 * recomputes from the emitted documents themselves (verifyDocument
 * claims), plus the proof's own recorded measurements labelled as
 * such. A claim that fails is shown as failing; a page whose proof
 * is missing or tampered counts as failing, never silently dropped.
 * Accessibility findings recorded in the proof (contrast pairs,
 * heading order) are reported as recorded — verify proves the
 * record is truthful, it does not certify WCAG perfection, and the
 * report says so. No timestamps: same pages in, same report out.
 * The report makes zero external requests and ships no JavaScript.
 */

import { verifyDocument, type VerifyClaim } from "./verify.js";
import { expandA11yChecks } from "./proof.js";

export interface ProofReportPageInput {
  /** Site-relative path, e.g. "index.html" or "services/index.html". */
  path: string;
  /** The emitted document HTML. */
  html: string;
}

export interface ProofReportPage {
  path: string;
  ok: boolean;
  /** Guarantees (verify claims) that recompute exactly. */
  passed: number;
  /** Guarantees checked. */
  total: number;
  target: string | null;
  bytes: number;
  gzip: number | null;
  /** External image/video requests (proof claim). */
  externalRequests: number | null;
  /** Total subresource requests when the build measured weight. */
  totalRequests: number | null;
  /** Total page weight when measured (document + local + variants). */
  totalBytes: number | null;
  budget: { limit: number; within: boolean; relaxed?: string } | null;
  buildHash: string | null;
  /** CUSTOM blocks on the page, marked unverified (null when none). */
  custom: { count: number; names: string[]; unverified: true } | null;
  claims: VerifyClaim[];
  /** Recorded accessibility checks (truthful record, not a WCAG certificate). */
  a11yChecks: { name: string; ok: boolean }[];
}

export interface ProofReport {
  ok: boolean;
  siteName: string;
  pages: ProofReportPage[];
  /** Site-wide guarantees passed / checked. */
  passed: number;
  total: number;
  /** The shareable report page (self-contained HTML). */
  html: string;
}

/**
 * Site-relative display path for a shareable report. Callers
 * (CLI directory walk, MCP pages) may hand over absolute paths —
 * `/home/<username>/site/dist/index.html`, `C:\Users\<username>\…`
 * — and the report is meant to be shared, so anything absolute,
 * drive/UNC/file:-prefixed or escaping via `..` collapses to its
 * final segment. Genuine site-relative paths pass through.
 */
export function reportDisplayPath(raw: string): string {
  const cleaned = raw.replace(/\\/g, "/").trim();
  const segments = cleaned.split("/").filter((s) => s !== "" && s !== ".");
  const base = segments[segments.length - 1] ?? "index.html";
  const absolute =
    cleaned.startsWith("/") ||
    /^[a-zA-Z]:/.test(cleaned) ||
    /^file:/i.test(cleaned) ||
    segments.includes("..");
  if (absolute) return base;
  return segments.join("/") || base;
}

/**
 * Redact a free-text fragment (claim detail, RELAXED reason)
 * before it enters the shareable report: secret-shaped strings,
 * URL credentials/query strings and absolute home paths must not
 * ride along just because a verifier detail echoed a URL.
 */
export function redactReportText(text: string): string {
  return text
    .replace(/\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/g, "[redacted]")
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/g, "[redacted]")
    .replace(/\bsb_secret_[A-Za-z0-9_-]{10,}\b/g, "[redacted]")
    .replace(/(https?:\/\/)[^/\s@]+@/gi, "$1")
    .replace(/(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>]*/gi, "$1")
    .replace(/(?:\/home|\/Users)\/[^/\s"'<>]+/g, "/home/[redacted]")
    .replace(/[a-zA-Z]:\\Users\\[^\\\s"'<>]+/g, "C:\\Users\\[redacted]");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatBytes(bytes: number): string {
  return `${bytes.toLocaleString("en-US")} bytes`;
}

export function buildProofReport(
  inputs: readonly ProofReportPageInput[],
  options: { siteName?: string } = {},
): ProofReport {
  // A path-like site name (e.g. a home directory handed to
  // `kelik verify --report`) must not publish the username.
  const rawSiteName = options.siteName?.trim() || "This site";
  const siteName = /[/\\]/.test(rawSiteName) ? reportDisplayPath(rawSiteName) : rawSiteName;
  const pages: ProofReportPage[] = inputs.map((input) => {
    const report = verifyDocument(input.html);
    const proof = report.proof;
    return {
      path: reportDisplayPath(input.path),
      ok: report.ok,
      passed: report.claims.filter((c) => c.ok).length,
      total: report.claims.length,
      target: report.target,
      bytes: report.bytes,
      gzip: proof?.gzip ?? null,
      externalRequests: proof?.requests ?? null,
      totalRequests: proof?.weight?.requests ?? null,
      totalBytes: proof?.weight?.total ?? null,
      budget:
        proof?.budget == null
          ? null
          : {
              limit: proof.budget[0],
              within: proof.budget[1],
              ...(proof.budgetRelaxed ? { relaxed: redactReportText(proof.budgetRelaxed) } : {}),
            },
      buildHash: proof?.build ?? null,
      custom: proof?.custom
        ? { ...proof.custom, names: proof.custom.names.map(redactReportText) }
        : null,
      // Claim details can echo URLs/hosts from the document;
      // redact credentials, query strings and home paths before
      // they enter a report meant for sharing. Lengths (bytes,
      // gzip, weight) stay: they describe the published document
      // itself, which any reader can measure.
      claims: report.claims.map((c) => ({ ...c, detail: redactReportText(c.detail) })),
      a11yChecks: proof ? expandA11yChecks(proof.a11y?.checks) : [],
    };
  });
  const passed = pages.reduce((sum, p) => sum + p.passed, 0);
  const total = pages.reduce((sum, p) => sum + p.total, 0);
  const ok = pages.length > 0 && pages.every((p) => p.ok);
  return { ok, siteName, pages, passed, total, html: renderReport(siteName, pages, passed, total, ok) };
}

function renderReport(
  siteName: string,
  pages: ProofReportPage[],
  passed: number,
  total: number,
  ok: boolean,
): string {
  const headline = ok
    ? `${escapeHtml(siteName)} passes ${passed} of ${total} guarantees`
    : `${escapeHtml(siteName)} passes ${passed} of ${total} guarantees — ${total - passed} failing`;
  const pageSections = pages
    .map((page) => {
      const facts: string[] = [
        `Document ${formatBytes(page.bytes)}${page.gzip !== null ? ` (${formatBytes(page.gzip)} gzipped)` : ""}`,
      ];
      if (page.totalBytes !== null) facts.push(`Total page weight ${formatBytes(page.totalBytes)}`);
      if (page.totalRequests !== null) facts.push(`${page.totalRequests} subresource request(s)`);
      if (page.externalRequests !== null) {
        facts.push(`${page.externalRequests} external image/video request(s)`);
      }
      if (page.budget !== null) {
        facts.push(
          page.budget.within
            ? `Within its ${formatBytes(page.budget.limit)} speed budget`
            : `Over its ${formatBytes(page.budget.limit)} speed budget${page.budget.relaxed ? ` (explicitly relaxed: ${escapeHtml(page.budget.relaxed)})` : ""}`,
        );
      }
      if (page.buildHash !== null) facts.push(`Build ${escapeHtml(page.buildHash.slice(0, 12))}…`);
      if (page.custom !== null) {
        facts.push(
          `${page.custom.count} unverified custom block(s) (${page.custom.names.map(escapeHtml).join(", ")}) — sandboxed, outside the guarantees above, which cover the rest of the page`,
        );
      }
      const claimRows = page.claims
        .map(
          (claim) =>
            `<tr><td>${claim.ok ? "PASS" : "FAIL"}</td><td>${escapeHtml(claim.name)}</td><td>${escapeHtml(claim.detail)}</td></tr>`,
        )
        .join("\n");
      const a11y =
        page.a11yChecks.length > 0
          ? `<p>Recorded accessibility checks: ${page.a11yChecks
              .map((c) => `${escapeHtml(c.name)} ${c.ok ? "pass" : "fail"}`)
              .join(", ")}. These are the page's own recorded measurements, verified truthful — not a WCAG certificate.</p>`
          : "";
      return `<section>
<h2>${escapeHtml(page.path)} — ${page.passed} of ${page.total} guarantees ${page.ok ? "pass" : "checked, with failures"}</h2>
<p>${facts.join(" · ")}</p>
${a11y}
<table><thead><tr><th>Result</th><th>Guarantee</th><th>What was recomputed</th></tr></thead>
<tbody>
${claimRows}
</tbody></table>
</section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${headline}</title>
<style>
body{font-family:system-ui,sans-serif;margin:2rem auto;max-width:56rem;padding:0 1rem;line-height:1.5;color:#111;background:#fff}
table{border-collapse:collapse;width:100%;font-size:.9rem}
th,td{border:1px solid #ccc;padding:.35rem .5rem;text-align:left;vertical-align:top}
h1{font-size:1.6rem}h2{font-size:1.15rem;margin-top:2rem}
</style>
</head>
<body>
<h1>${headline}</h1>
<p>Every guarantee below was recomputed from the emitted page itself by
<code>kelik verify</code> — page weight, request count, build hash,
visible/mirror text equivalence, accessibility measurements and budget
compliance. Nothing here is claimed that the verifier did not re-derive;
local-file byte totals are build-measured and sealed by the build hash.
Re-run <code>kelik verify</code> on any page to check this report.</p>
${pageSections}
</body>
</html>
`;
}
