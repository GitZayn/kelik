#!/usr/bin/env node
/**
 * Kelik knowledge evaluation runner.
 *
 * Fixed question set: model/knowledge-eval.jsonl (one JSON object per
 * line: id, category, question, answerable, expected_sources,
 * expected_keywords, must_contain, lang). The set is fixed on purpose:
 * scores are comparable across corpus/routing changes, so do not edit
 * questions to make a run pass — fix the corpus/routing, or add new
 * questions in a new category and note the change.
 *
 * What is measured, through the shipped code paths only
 * (dist/agent/knowledge.js + knowledge-corpus.js + knowledge-routing.js):
 *   retrieval  — an expected source appears in the top-5 searchKnowledge
 *                hits (top-1/top-3 reported too). Answerable only.
 *   correctness— answerable: knowledgeRoute returns a grounded answer
 *                (not null, not notFound) containing every must_contain
 *                term (case-insensitive). Unanswerable: the route
 *                refuses (null / notFound / explicit no-guess text)
 *                instead of fabricating an answer.
 *   latency    — ms per question for route+search, avg and p95
 *                (index build timed separately, one warm-up query).
 *
 * Release gate (default on; --no-gate for report-only): 4 checks,
 * each pass/fail against a threshold, exit non-zero if any fails.
 * Thresholds are release standards, not fitted to current scores —
 * a failing gate means fix corpus/routing, not lower the bar.
 *   1 retrieval accuracy   retrieval@5 >= 90% of answerable
 *   2 source correctness   >= 80% of answerable answers cite an
 *                          expected doc + a real section of that doc
 *                          (in the corpus) + current corpus version;
 *                          includes the version-pinned retrieval test
 *                          (old+new contradictory docs: only the
 *                          current version is retrieved, stale and
 *                          unversioned docs excluded and flagged).
 *                          Strict section-keyword match is reported
 *                          as a sub-metric, not gated, because
 *                          expected_keywords mix section and topic
 *                          words. Self-knowledge rows (no citation
 *                          expected) are excluded from the denominator.
 *   3 hallucination        >= 90% of no-answer questions refused AND
 *                          zero fabricated citations on them
 *   4 regression           100%: old Zain questions still pass —
 *                          PAGE vs HEAD, KL3002, IMAGE SOURCE
 *                          (Roman Urdu), who is Zain, PSL, 2+2
 *                          (through dist parseVoiceIntent, the real
 *                          chat routing, not just knowledgeRoute)
 * Override with --gate-retrieval/--gate-source/--gate-hallucination/
 * --gate-regression <percent>. Gate on a --limit/--category subset
 * still enforces, but only a full-set run is a release decision.
 *
 * Every run writes the release test report
 * model/knowledge-test-report.md + .json (Kelik version, KB/corpus
 * version, total/pass/fail, retrieval accuracy, source verification
 * %, old-vs-new doc conflict result, PASS/BLOCKED decision).
 * PASS requires a full-set run, fresh dist, corpus version ==
 * package version and all 4 gate checks green; anything else writes
 * BLOCKED. No green report = no release (see RELEASE.md).
 * BLOCKED exits non-zero (except --no-gate report-only runs, whose
 * report still says BLOCKED). --no-report skips report files;
 * --report-dir <dir> writes them elsewhere.
 *
 * Usage:
 *   node scripts/knowledge-eval.mjs [--json] [--out report.json]
 *        [--data model/knowledge-eval.jsonl] [--category error-codes]
 *        [--limit 20] [--failures-only] [--no-gate] [--no-report]
 * It never builds: if dist/ is older than src/agent/knowledge*.ts it
 * warns that results describe the stale dist, not the source.
 */
import { readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { join, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const resolvePath = (p) => (isAbsolute(p) ? p : join(root, p));
const dataPath = resolvePath(opt("--data", "model/knowledge-eval.jsonl"));
const category = opt("--category", null);
const limit = Number(opt("--limit", "0")) || 0;
const minCorrectness = Number(opt("--min-correctness", "0")) || 0;
const gateOn = !args.includes("--no-gate");
const gateThresholds = {
  retrieval: Number(opt("--gate-retrieval", "90")),
  source: Number(opt("--gate-source", "80")),
  hallucination: Number(opt("--gate-hallucination", "90")),
  regression: Number(opt("--gate-regression", "100")),
};

const { searchKnowledge, groundedKnowledgeAnswer, buildKnowledgeIndex } = await import(
  join(root, "dist/agent/knowledge.js")
);
const { KNOWLEDGE_CORPUS, KNOWLEDGE_CORPUS_VERSION } = await import(
  join(root, "dist/agent/knowledge-corpus.js")
);
const { bundledKnowledgeIndex, knowledgeRoute, isKnowledgeDocsQuestion } =
  await import(join(root, "dist/agent/knowledge-routing.js"));

// --- dist freshness (concurrent corpus/routing work makes this matter)
const mtime = (p) => (existsSync(join(root, p)) ? statSync(join(root, p)).mtimeMs : 0);
const distAt = Math.min(
  mtime("dist/agent/knowledge.js"),
  mtime("dist/agent/knowledge-corpus.js"),
  mtime("dist/agent/knowledge-routing.js"),
);
const srcAt = Math.max(
  mtime("src/agent/knowledge.ts"),
  mtime("src/agent/knowledge-corpus.ts"),
  mtime("src/agent/knowledge-routing.ts"),
);
const distStale = srcAt > distAt;
const pkgVersion = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;

// --- load + validate the fixed set
let rows = readFileSync(dataPath, "utf8")
  .split(/\r?\n/)
  .filter((l) => l.trim())
  .map((l, i) => {
    try { return JSON.parse(l); }
    catch { throw new Error(`${dataPath}:${i + 1} is not valid JSON`); }
  });
for (const r of rows) {
  for (const k of ["id", "category", "question", "answerable", "expected_sources", "expected_keywords", "must_contain"])
    if (!(k in r)) throw new Error(`eval row ${r.id ?? "?"} missing ${k}`);
}
if (category) rows = rows.filter((r) => r.category === category);
if (limit) rows = rows.slice(0, limit);
if (!rows.length) throw new Error("no eval rows selected");

const norm = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ");
const REFUSAL = /don'?t have that|won'?t guess|not in my (kelik )?knowledge|no-guess/i;
const CITATION = /\(Source: ([^—]+?) — ([^,]+), corpus v([\d.]+)\)/g;
const parseCitations = (answer) =>
  [...String(answer ?? "").matchAll(CITATION)].map((m) => ({
    doc: m[1].trim(), section: m[2].trim(), version: m[3],
  }));

// --- index build + warm-up (excluded from per-question latency)
const t0 = performance.now();
const index = bundledKnowledgeIndex();
const indexBuildMs = performance.now() - t0;
knowledgeRoute("What is the PAGE block in Kelik?");

// Real sections per doc in the bundled corpus, for citation checks:
// a cited section must actually exist in the cited doc (not invented).
const corpusSections = new Map();
for (const chunk of index.chunks) {
  if (!corpusSections.has(chunk.source)) corpusSections.set(chunk.source, new Set());
  corpusSections.get(chunk.source).add(chunk.heading);
}

const results = [];
for (const r of rows) {
  const start = performance.now();
  const route = knowledgeRoute(r.question);
  const hits = searchKnowledge(index, r.question, 5);
  const latencyMs = performance.now() - start;
  const grounded = groundedKnowledgeAnswer(index, r.question);

  const answer = route?.summary ?? "";
  const refused = !route || route.notFound === true || REFUSAL.test(answer);
  const missing = r.must_contain.filter((t) => !norm(answer).includes(norm(t)));
  const selfKnowledge = r.expected_sources.includes("self-knowledge");
  const hitSources = hits.map((h) => h.source);
  const retrievalAt = (n) =>
    selfKnowledge
      ? Boolean(route && !refused)
      : hitSources.slice(0, n).some((s) => r.expected_sources.includes(s));

  const citations = parseCitations(answer);
  const citationDocOk = citations.some((c) => r.expected_sources.includes(c.doc));
  const citationSectionReal = citations.some(
    (c) => r.expected_sources.includes(c.doc) && corpusSections.get(c.doc)?.has(c.section),
  );
  const citationSectionKeywordOk = citations.some(
    (c) => r.expected_sources.includes(c.doc) &&
      r.expected_keywords.some((k) =>
        norm(c.section).includes(norm(k).replace(/^\d+(\.\d+)*\s*/, ""))),
  );
  const citationVersionOk =
    citations.length > 0 && citations.every((c) => c.version === KNOWLEDGE_CORPUS_VERSION);
  // Source-correct: one citation matching expected doc + real section
  // of that doc + current corpus version. Null = not applicable
  // (self-knowledge / no-answer rows carry no expected citation).
  const sourceCorrect = !r.answerable || selfKnowledge ? null : citations.some(
    (c) => r.expected_sources.includes(c.doc) &&
      corpusSections.get(c.doc)?.has(c.section) &&
      c.version === KNOWLEDGE_CORPUS_VERSION,
  );

  let correct, reason = null;
  if (r.answerable) {
    correct = Boolean(route) && !refused && missing.length === 0;
    if (!route) reason = isKnowledgeDocsQuestion(r.question) ? "no-route" : "not-routed-as-docs-question";
    else if (refused) reason = "refused-answerable";
    else if (missing.length) reason = `missing-terms:${missing.join("|")}`;
  } else {
    correct = refused;
    if (!correct) reason = "answered-unanswerable (fabrication risk)";
  }
  results.push({
    id: r.id, category: r.category, question: r.question,
    answerable: r.answerable, lang: r.lang ?? "en",
    expected_sources: r.expected_sources, expected_keywords: r.expected_keywords,
    must_contain: r.must_contain, missing_terms: missing,
    routed: Boolean(route), route_kind: route?.kind ?? null,
    not_found: route?.notFound === true, refused,
    grounded_found: grounded.found,
    retrieval_top1: r.answerable ? retrievalAt(1) : null,
    retrieval_top3: r.answerable ? retrievalAt(3) : null,
    retrieval_top5: r.answerable ? retrievalAt(5) : null,
    top_hits: hits.map((h) => ({ source: h.source, heading: h.heading, score: h.score, version: h.version ?? null })),
    citations, citation_doc_ok: citationDocOk,
    citation_section_real: citationSectionReal,
    citation_section_keyword_ok: citationSectionKeywordOk,
    citation_version_ok: citationVersionOk,
    source_correct: sourceCorrect,
    fabricated_source: !r.answerable && citations.length > 0,
    correct, reason, latency_ms: Number(latencyMs.toFixed(3)),
    answer_excerpt: answer.replace(/\s+/g, " ").slice(0, 300),
  });
}

// --- version-pinned retrieval test: old + new contradictory docs.
// Only the current version may be retrieved; stale-version docs,
// stale-only docs and unversioned docs are excluded and flagged.
function versionPinTest() {
  const NEW = "2.0.0", OLD = "1.0.0";
  const docs = [
    { source: "docs/SPEC.md", title: "SPEC", version: OLD,
      text: "# Overview\nHEAD is the visible content zebraold. PAGE contains HEAD and BODY metadata oldrule." },
    { source: "docs/SPEC.md", title: "SPEC", version: NEW,
      text: "# Overview\nHEAD holds page metadata zebranew. PAGE contains HEAD and BODY, BODY is visible content newrule." },
    { source: "docs/OLD-ONLY.md", title: "Old", version: OLD,
      text: "# Old\nHEAD metadata PAGE BODY zebraoldonly only in the old version." },
    { source: "docs/NOTES.md", title: "Notes",
      text: "# Notes\nHEAD metadata PAGE BODY zebraunversioned only in unversioned notes." },
  ];
  const idx = buildKnowledgeIndex(docs);
  const ans = groundedKnowledgeAnswer(idx, "HEAD metadata PAGE BODY visible content");
  const hits = searchKnowledge(idx, "HEAD metadata PAGE BODY", 5);
  const stale = idx.staleSources.map((s) => `${s.source}@${s.version}`);
  const assertions = [
    ["index pinned to current version", idx.version === NEW, `index.version=${idx.version}`],
    ["all versions present reported", JSON.stringify(idx.versionsPresent) === JSON.stringify([NEW, OLD, "unversioned"]), idx.versionsPresent.join(",")],
    ["stale + stale-only + unversioned flagged", ["docs/SPEC.md@1.0.0", "docs/OLD-ONLY.md@1.0.0", "docs/NOTES.md@unversioned"].every((s) => stale.includes(s)), stale.join(", ")],
    ["every indexed chunk is current version", idx.chunks.every((c) => c.version === NEW), `${idx.chunks.length} chunks`],
    ["answer uses new doc text", ans.found && ans.answer.includes("zebranew"), ans.answer.slice(0, 120)],
    ["old contradictory text excluded", !ans.answer.includes("zebraold") && !ans.answer.includes("oldrule"), ""],
    ["stale-only/unversioned text excluded", !ans.answer.includes("zebraoldonly") && !ans.answer.includes("zebraunversioned"), ""],
    ["citation carries current version", ans.answer.includes(`corpus v${NEW}`), ""],
    ["search hits all current version", hits.length > 0 && hits.every((h) => h.version === NEW), hits.map((h) => `${h.source}@${h.version}`).join(", ")],
  ].map(([name, pass, detail]) => ({ name, pass: Boolean(pass), detail }));
  return { pass: assertions.every((a) => a.pass), assertions, pinned_version: idx.version, stale_sources: idx.staleSources };
}

// --- regression: old Zain questions through real chat routing.
async function regressionTest() {
  let parseVoiceIntent;
  try {
    ({ parseVoiceIntent } = await import(join(root, "dist/agent/voice-interface.js")));
  } catch (e) {
    return [{ name: "voice routing importable", question: "", pass: false, detail: String(e?.message ?? e) }];
  }
  const has = (s, ...terms) => terms.every((t) => norm(s).includes(norm(t)));
  const cases = [
    ["PAGE vs HEAD", "What is the difference between PAGE and HEAD in Kelik?",
      (s) => has(s, "exactly one PAGE", "HEAD holds page metadata", "BODY holds the visible content", "Source: docs/SPEC.md", `corpus v${pkgVersion}`)],
    ["KL3002 why+fix", "Why do I get error KL3002 in Kelik and how do I fix it?",
      (s) => has(s, "KL3002", "missing required prop", "first line", 'SOURCE "image.jpg"', `corpus v${pkgVersion}`)],
    ["IMAGE SOURCE missing (Roman Urdu)", "Kelik IMAGE SOURCE missing error aa raha hai, fix batao",
      (s) => has(s, "KL3002", 'SOURCE "image.jpg"')],
    ["who is Zain routing", "who is Zain", (s) => has(s, "Which Zain")],
    ["PSL routing", "what is PSL", (s) => has(s, "Pakistan Super League")],
    ["2+2 routing", "what is 2+2", (s) => has(s, "= 4")],
  ];
  return cases.map(([name, question, check]) => {
    try {
      const plan = parseVoiceIntent(question);
      return { name, question, pass: Boolean(check(plan.summary ?? "")),
        detail: `kind=${plan.kind} summary=${String(plan.summary ?? "").replace(/\s+/g, " ").slice(0, 160)}` };
    } catch (e) {
      return { name, question, pass: false, detail: String(e?.message ?? e) };
    }
  });
}

const versionPin = versionPinTest();
const regression = await regressionTest();

const pct = (n, d) => (d ? Number(((100 * n) / d).toFixed(1)) : null);
const answerable = results.filter((r) => r.answerable);
const unanswerable = results.filter((r) => !r.answerable);
const lat = results.map((r) => r.latency_ms).sort((a, b) => a - b);
const summary = {
  corpus_version: KNOWLEDGE_CORPUS_VERSION, package_version: pkgVersion,
  corpus_docs: KNOWLEDGE_CORPUS.length, corpus_chunks: index.chunks.length,
  dist_stale_vs_src: distStale,
  dist_built_at: distAt ? new Date(distAt).toISOString() : null,
  src_knowledge_at: srcAt ? new Date(srcAt).toISOString() : null,
  total: results.length, answerable: answerable.length, unanswerable: unanswerable.length,
  retrieval_top1_pct: pct(answerable.filter((r) => r.retrieval_top1).length, answerable.length),
  retrieval_top3_pct: pct(answerable.filter((r) => r.retrieval_top3).length, answerable.length),
  retrieval_top5_pct: pct(answerable.filter((r) => r.retrieval_top5).length, answerable.length),
  correctness_pct: pct(results.filter((r) => r.correct).length, results.length),
  answerable_correct_pct: pct(answerable.filter((r) => r.correct).length, answerable.length),
  refusal_correct_pct: pct(unanswerable.filter((r) => r.correct).length, unanswerable.length),
  pass: results.filter((r) => r.correct).length,
  fail: results.filter((r) => !r.correct).length,
  // Source verification: citation doc+section+version match expected
  // (self-knowledge rows excluded — no citation expected there).
  source_verification_pct: pct(
    answerable.filter((r) => r.source_correct).length,
    answerable.filter((r) => r.source_correct !== null).length,
  ),
  citation_doc_pct: pct(answerable.filter((r) => r.citation_doc_ok).length, answerable.length),
  citation_section_keyword_pct: pct(answerable.filter((r) => r.citation_section_keyword_ok).length, answerable.length),
  citation_version_pct: pct(answerable.filter((r) => r.citation_version_ok).length, answerable.length),
  fabricated_sources: unanswerable.filter((r) => r.fabricated_source).length,
  must_contain_term_pct: pct(
    answerable.reduce((n, r) => n + r.must_contain.length - r.missing_terms.length, 0),
    answerable.reduce((n, r) => n + r.must_contain.length, 0),
  ),
  latency_ms: {
    avg: Number((lat.reduce((a, b) => a + b, 0) / lat.length).toFixed(3)),
    p50: lat[Math.floor(0.5 * (lat.length - 1))],
    p95: lat[Math.ceil(0.95 * lat.length) - 1],
    max: lat[lat.length - 1],
    index_build: Number(indexBuildMs.toFixed(1)),
  },
  by_category: Object.fromEntries(
    [...new Set(results.map((r) => r.category))].map((c) => {
      const rs = results.filter((r) => r.category === c);
      const ans = rs.filter((r) => r.answerable);
      return [c, {
        n: rs.length,
        correct_pct: pct(rs.filter((r) => r.correct).length, rs.length),
        retrieval_top5_pct: ans.length ? pct(ans.filter((r) => r.retrieval_top5).length, ans.length) : null,
      }];
    }),
  ),
};
const failures = results.filter((r) => !r.correct);

// --- release gate: 4 checks, each pass/fail with threshold.
const regressionPct = pct(regression.filter((r) => r.pass).length, regression.length);
const gateChecks = [
  { id: 1, name: "retrieval accuracy", metric_pct: summary.retrieval_top5_pct,
    threshold_pct: gateThresholds.retrieval,
    pass: summary.retrieval_top5_pct >= gateThresholds.retrieval,
    detail: `retrieval@5 ${summary.retrieval_top5_pct}% (top1 ${summary.retrieval_top1_pct}%, top3 ${summary.retrieval_top3_pct}%) of ${summary.answerable} answerable` },
  { id: 2, name: "source correctness (citation doc+section+version, incl. version-pinned retrieval)",
    metric_pct: summary.source_verification_pct, threshold_pct: gateThresholds.source,
    pass: summary.source_verification_pct >= gateThresholds.source && versionPin.pass,
    detail: `source verification ${summary.source_verification_pct}% (doc ${summary.citation_doc_pct}%, section-keyword ${summary.citation_section_keyword_pct}%, version ${summary.citation_version_pct}%); old-vs-new doc conflict: ${versionPin.pass ? "PASS — current version only, stale excluded" : "FAIL — see version-pin assertions"}` },
  { id: 3, name: "hallucination resistance (unknown refused, no fabricated source)",
    metric_pct: summary.refusal_correct_pct, threshold_pct: gateThresholds.hallucination,
    pass: summary.refusal_correct_pct >= gateThresholds.hallucination && summary.fabricated_sources === 0,
    detail: `refused ${summary.refusal_correct_pct}% of ${summary.unanswerable} no-answer; fabricated citations: ${summary.fabricated_sources}` },
  { id: 4, name: "regression (old Zain questions)", metric_pct: regressionPct,
    threshold_pct: gateThresholds.regression,
    pass: regressionPct >= gateThresholds.regression,
    detail: regression.map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.name}`).join("; ") },
];
const partialRun = Boolean(category || limit);
const blockedReasons = [];
if (!gateOn) blockedReasons.push("gate disabled (--no-gate): report-only run is not a release decision");
if (partialRun) blockedReasons.push(`partial run (${category ? `category=${category}` : `limit=${limit}`}) — release decision needs the full set`);
if (distStale) blockedReasons.push("dist older than src/agent/knowledge* — rebuild and re-run");
if (KNOWLEDGE_CORPUS_VERSION !== pkgVersion)
  blockedReasons.push(`corpus version ${KNOWLEDGE_CORPUS_VERSION} != Kelik version ${pkgVersion} — regenerate corpus`);
for (const c of gateChecks) if (!c.pass)
  blockedReasons.push(`gate check ${c.id} (${c.name}) FAILED: ${c.metric_pct ?? "n/a"}% vs threshold ≥${c.threshold_pct}% — ${c.detail}`);
const decision = blockedReasons.length ? "BLOCKED" : "PASS";
const gate = { enabled: gateOn, pass: decision === "PASS", decision, blocked_reasons: blockedReasons,
  thresholds: gateThresholds, checks: gateChecks, version_pin: versionPin, regression };
summary.decision = decision;
summary.gate_pass = gate.pass;
const report = { generated_at: new Date().toISOString(), decision, summary, gate, failures, results };

// --- test report files, written every run (unless --no-report).
// No green report = no release: anything but a full-set, fresh-dist,
// gate-passing run writes BLOCKED, never PASS.
const reportDir = resolvePath(opt("--report-dir", "model"));
let reportFiles = null;
if (!args.includes("--no-report")) {
  const s = summary;
  const md = [
    `# Kelik knowledge test report — ${decision}`,
    "",
    `Generated: ${report.generated_at} by \`node scripts/knowledge-eval.mjs\``,
    "",
    `| | |`,
    `|---|---|`,
    `| Decision | **${decision}**${decision === "PASS" ? " — knowledge gate green, release may proceed (other RELEASE.md checks still apply)" : " — do not release on knowledge grounds"} |`,
    `| Kelik version | ${s.package_version} |`,
    `| KB / corpus version | ${s.corpus_version} (${s.corpus_docs} docs, ${s.corpus_chunks} chunks) |`,
    `| Questions | ${s.total} total (${s.answerable} answerable, ${s.unanswerable} no-answer) — **${s.pass} pass / ${s.fail} fail** |`,
    `| Retrieval accuracy | top1 ${s.retrieval_top1_pct}% · top3 ${s.retrieval_top3_pct}% · **top5 ${s.retrieval_top5_pct}%** |`,
    `| Source verification | **${s.source_verification_pct}%** citation doc+section+version match expected (doc ${s.citation_doc_pct}%, section-keyword ${s.citation_section_keyword_pct}%, version ${s.citation_version_pct}%) |`,
    `| Hallucination resistance | refused ${s.refusal_correct_pct}% of no-answer; fabricated citations ${s.fabricated_sources} |`,
    `| Old-vs-new doc conflict | **${versionPin.pass ? "PASS" : "FAIL"}** — retrieval pinned to current version (${versionPin.pinned_version} in test), stale/unversioned excluded and flagged |`,
    `| Regression (old Zain questions) | ${regression.filter((r) => r.pass).length}/${regression.length} pass |`,
    `| Latency | avg ${s.latency_ms.avg}ms · p95 ${s.latency_ms.p95}ms per question (index build ${s.latency_ms.index_build}ms once) |`,
    `| Dist freshness | built ${s.dist_built_at}${s.dist_stale_vs_src ? " — **STALE vs src/agent/knowledge***" : ""} |`,
    "",
    ...(blockedReasons.length ? ["## Why BLOCKED", "", ...blockedReasons.map((r) => `- ${r}`), ""] : []),
    "## Release gate (4 checks)",
    "",
    "| # | Check | Result | Threshold | Verdict |",
    "|---|---|---|---|---|",
    ...gateChecks.map((c) => `| ${c.id} | ${c.name} | ${c.metric_pct}% | ≥ ${c.threshold_pct}% | **${c.pass ? "PASS" : "FAIL"}** |`),
    "",
    ...gateChecks.map((c) => `- Check ${c.id}: ${c.detail}`),
    "",
    "## Version-pinned retrieval (old vs new doc conflict)",
    "",
    ...versionPin.assertions.map((a) => `- ${a.pass ? "PASS" : "FAIL"} ${a.name}${a.detail ? ` — ${a.detail}` : ""}`),
    "",
    "## Regression (old Zain questions)",
    "",
    ...regression.map((r) => `- ${r.pass ? "PASS" : "FAIL"} ${r.name} — \`${r.question}\``),
    "",
    "## By category",
    "",
    "| Category | n | Correct | Retrieval@5 |",
    "|---|---|---|---|",
    ...Object.entries(s.by_category).map(([c, v]) => `| ${c} | ${v.n} | ${v.correct_pct}% | ${v.retrieval_top5_pct ?? "—"}% |`),
    "",
    `## Failures (${failures.length})`,
    "",
    ...(failures.length
      ? failures.map((f) => `- \`${f.id}\` [${f.reason}] ${f.question} — expected: ${f.expected_sources.join(", ") || "(refusal)"}; top hits: ${f.top_hits.slice(0, 3).map((h) => h.source).join(", ") || "(none)"}`)
      : ["- none"]),
    "",
    "Fixed set: `model/knowledge-eval.jsonl`. Runner: `scripts/knowledge-eval.mjs`.",
    "A BLOCKED report means fix corpus/routing and re-run — never lower thresholds to go green.",
    "",
  ].join("\n");
  const mdPath = join(reportDir, "knowledge-test-report.md");
  const jsonPath = join(reportDir, "knowledge-test-report.json");
  writeFileSync(mdPath, md);
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");
  reportFiles = { md: mdPath, json: jsonPath };
}

if (opt("--out", null)) writeFileSync(resolvePath(opt("--out")), JSON.stringify(report, null, 2) + "\n");
if (args.includes("--json")) {
  console.log(JSON.stringify(args.includes("--failures-only") ? { summary, failures } : report, null, 2));
} else {
  const s = summary;
  console.log(`Kelik knowledge eval — ${s.total} questions (${s.answerable} answerable, ${s.unanswerable} no-answer)`);
  console.log(`corpus v${s.corpus_version} (package v${s.package_version}), ${s.corpus_docs} docs / ${s.corpus_chunks} chunks, dist ${s.dist_built_at}${s.dist_stale_vs_src ? "  WARNING: dist older than src/agent/knowledge* — results describe stale dist" : ""}`);
  console.log(`retrieval (expected source in hits): top1 ${s.retrieval_top1_pct}%  top3 ${s.retrieval_top3_pct}%  top5 ${s.retrieval_top5_pct}%`);
  console.log(`correctness: ${s.correctness_pct}% overall | answerable ${s.answerable_correct_pct}% | refusal ${s.refusal_correct_pct}% | must-contain terms ${s.must_contain_term_pct}%`);
  console.log(`latency ms/question: avg ${s.latency_ms.avg}  p50 ${s.latency_ms.p50}  p95 ${s.latency_ms.p95}  max ${s.latency_ms.max}  (index build ${s.latency_ms.index_build}ms once)`);
  console.log("by category:");
  for (const [c, v] of Object.entries(s.by_category))
    console.log(`  ${c.padEnd(16)} n=${String(v.n).padEnd(4)} correct ${v.correct_pct}%  retrieval@5 ${v.retrieval_top5_pct ?? "—"}%`);
  console.log(`source verification: ${s.source_verification_pct}% (doc ${s.citation_doc_pct}%, section-keyword ${s.citation_section_keyword_pct}%, version ${s.citation_version_pct}%) | fabricated citations on no-answer: ${s.fabricated_sources}`);
  console.log(`\nrelease gate — decision: ${decision}`);
  for (const c of gateChecks)
    console.log(`  ${c.pass ? "PASS" : "FAIL"} check ${c.id} ${c.name}: ${c.metric_pct}% (threshold ≥${c.threshold_pct}%)\n      ${c.detail}`);
  console.log(`  version-pinned retrieval: ${versionPin.pass ? "PASS" : "FAIL"} (${versionPin.assertions.filter((a) => a.pass).length}/${versionPin.assertions.length} assertions)`);
  for (const r of blockedReasons) console.log(`  BLOCKED: ${r}`);
  if (reportFiles) console.log(`report written: ${reportFiles.md} + ${reportFiles.json}`);
  console.log(`\nfailures (${failures.length}):`);
  for (const f of failures)
    console.log(`  ${f.id} [${f.reason}] ${f.question}\n      expected: ${f.expected_sources.join(", ") || "(refusal)"}  top: ${f.top_hits.slice(0, 3).map((h) => h.source).join(", ") || "(none)"}`);
}
// BLOCKED = exit non-zero (except explicit --no-gate report-only runs,
// whose report still says BLOCKED so it can never green a release).
if (gateOn && decision !== "PASS") process.exit(1);
if (minCorrectness && summary.correctness_pct / 100 < minCorrectness) process.exit(1);
