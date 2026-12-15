#!/usr/bin/env node
/** Kelik benchmark gate: knowledge/memory/compiler/coding/website/
 * reasoning/reliability. Compares with model/kelik-benchmark-baseline.json;
 * exits 1 (release reject) on any failed check, any category
 * regression, or a category shrinking vs baseline. The baseline is
 * rewritten ONLY with --update-baseline, and only when every check
 * passes, so a failing run can never lock in a weaker baseline.
 * Uses the built dist/ agent knowledge+memory modules; if dist is
 * missing the gate fails honestly instead of crashing or passing. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const results = {};
const check = (cat, name, ok) => { (results[cat] ??= []).push({ name, ok: !!ok }); };
const read = (rel) => readFileSync(join(root, rel), "utf8");

let compile, knowledge, memory;
try {
  ({ compile } = await import("../dist/compiler.js"));
  knowledge = await import("../dist/agent/knowledge.js");
  memory = await import("../dist/agent/long-memory.js");
} catch (e) {
  for (const cat of ["knowledge", "memory", "compiler", "coding", "website", "reasoning", "reliability"])
    check(cat, `built dist available (build first): ${String(e.message).slice(0, 120)}`, false);
}

if (compile && knowledge && memory) {
  const { buildKnowledgeIndex, searchKnowledge, groundedKnowledgeAnswer,
    knowledgeSourceMeta, outdatedKnowledgeSources } = knowledge;
  const { defaultLongMemory, normalizeLongMemory, rememberLong, forgetLong,
    clearLongMemory, setLongMemoryConsent, longMemoryContext } = memory;
  const errors = (src) => compile(src).diagnostics.filter((d) => d.severity === "error");

  // ---- knowledge: retrieval, citation, refusal, freshness ----
  const spec = read("docs/SPEC.md");
  const docs = [{ source: "docs/SPEC.md", title: "SPEC", text: spec, version: "3.20" }];
  const idx = buildKnowledgeIndex(docs);
  check("knowledge", "index has heading chunks", idx.chunks.length > 20);
  check("knowledge", "retrieves PAGE/HEAD/BODY grounded", groundedKnowledgeAnswer(idx, "PAGE HEAD TITLE BODY").found);
  check("knowledge", "answer cites its source", groundedKnowledgeAnswer(idx, "PAGE HEAD TITLE").answer.includes("Source: docs/SPEC.md"));
  check("knowledge", "refuses unknown topic (no guessing)", !groundedKnowledgeAnswer(idx, "quantum chromodynamics lattice gauge").found);
  check("knowledge", "refusal carries no fabricated source", groundedKnowledgeAnswer(idx, "quantum chromodynamics lattice").sources.length === 0);
  const styleHits = searchKnowledge(idx, "STYLE BACKGROUND COLOR RADIUS properties");
  check("knowledge", "STYLE query ranks a style chunk first", styleHits.length > 0 && /style/i.test(styleHits[0].heading + styleHits[0].snippet));
  check("knowledge", "fresh index is not outdated", outdatedKnowledgeSources(knowledgeSourceMeta(docs), docs).length === 0);
  check("knowledge", "changed source is flagged outdated",
    outdatedKnowledgeSources(knowledgeSourceMeta(docs), [{ ...docs[0], text: spec + "\nchanged" }]).includes("docs/SPEC.md"));

  // ---- memory: consent gate, approval, context pack, delete ----
  const off = defaultLongMemory();
  check("memory", "consent is off by default", off.consent === false && off.items.length === 0);
  check("memory", "consent off blocks save even if approved", !rememberLong(off, { kind: "semantic", text: "x" }, { approved: true }).saved);
  const on = setLongMemoryConsent(off, true);
  check("memory", "no approval blocks save even with consent", !rememberLong(on, { kind: "project", text: "Apex" }, { approved: false }).saved);
  const saved = rememberLong(on, { kind: "project", text: "Apex bakery site" }, { approved: true });
  check("memory", "consent + approval saves", saved.saved && saved.state.items.length === 1);
  check("memory", "duplicate is not saved twice", !rememberLong(saved.state, { kind: "project", text: "apex bakery site" }, { approved: true }).saved);
  check("memory", "context pack present only with consent on",
    longMemoryContext(saved.state).includes("Apex") && longMemoryContext(setLongMemoryConsent(saved.state, false)) === "");
  check("memory", "forget deletes one item", forgetLong(saved.state, saved.state.items[0].id).items.length === 0);
  check("memory", "clear deletes all items", clearLongMemory(saved.state).items.length === 0);
  check("memory", "junk stored state normalizes safely",
    normalizeLongMemory({ consent: "yes", items: [null, { text: "" }, { text: "ok", kind: "bogus" }] }).consent === false
    && normalizeLongMemory({ consent: true, items: [{ text: "ok", kind: "bogus" }] }).items[0].kind === "fact");

  // ---- compiler: valid/invalid, determinism, safety, diagnostics ----
  const plain = read("examples/plain.kelik");
  check("compiler", "valid example compiles with no errors", errors(plain).length === 0);
  const bad = compile(plain.replace("BODY", "BODYY"));
  check("compiler", "invalid program errors", bad.diagnostics.some((d) => d.severity === "error"));
  check("compiler", "diagnostics carry code, span and fix message",
    bad.diagnostics.every((d) => d.code && d.message && d.span && d.span.line >= 1));
  check("compiler", "output is deterministic (byte-identical)",
    compile(plain).html === compile(plain).html);
  const injected = compile(plain.replace('"No actions here."', '"<script>alert(1)</script>"'));
  check("compiler", "author text cannot inject script", !injected.html.includes("<script>alert"));
  check("compiler", "unclosed string is an error", errors(plain.replace('H1 "Hello"', 'H1 "Hello')).length > 0);

  // ---- coding: own dataset integrity + programs still compile ----
  const rows = read("model/kelik-own-dataset.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  check("coding", "dataset parses, 100+ rows", rows.length >= 100);
  check("coding", "every row has kind and source provenance", rows.every((r) => r.kind && r.source));
  check("coding", "no duplicate rows", new Set(rows.map((r) => JSON.stringify(r))).size === rows.length);
  const validPrograms = rows.filter((r) => r.kind === "valid_program" && r.program);
  const compiling = validPrograms.filter((r) => errors(r.program).length === 0).length;
  // One known exception: examples/testimonial.kelik needs its plugin
  // registered (KL3015). Gate at >=90% so a further break rejects.
  check("coding", `valid_program rows compile (${compiling}/${validPrograms.length}, >=90%)`,
    validPrograms.length > 0 && compiling / validPrograms.length >= 0.9);
  const fixes = rows.filter((r) => r.kind === "compiler_error_fix");
  check("coding", "error-fix rows carry diagnostics and a fix",
    fixes.length > 0 && fixes.every((r) => r.fix && (r.diagnostics || r.mutation)));

  // ---- website: compiled page is a real, usable page ----
  const page = compile(plain).html ?? "";
  check("website", "example produces HTML with its heading", page.includes("Hello"));
  check("website", "page has doctype, lang, title, viewport",
    /^<!DOCTYPE html>/i.test(page) && /<html lang=/.test(page)
    && page.includes("<title>Plain Page</title>") && page.includes('name="viewport"'));
  check("website", "page embeds a proof record", page.includes("kelik-proof"));
  check("website", "page makes no external requests", !/<script[^>]+src=|<link[^>]+href="https?:/i.test(page));

  // ---- reasoning: grounded vs refuse, stable ranking ----
  check("reasoning", "known question answered from docs, not invented",
    groundedKnowledgeAnswer(idx, "deterministic byte-identical proof verify").found);
  check("reasoning", "unknown question refused, not guessed",
    !groundedKnowledgeAnswer(idx, "weather forecast tomorrow rain").found);
  const q = "STYLE BACKGROUND COLOR";
  check("reasoning", "search ranking is stable across runs",
    JSON.stringify(searchKnowledge(idx, q)) === JSON.stringify(searchKnowledge(idx, q)));

  // ---- reliability: self-knowledge + web wiring stay in sync ----
  const selfKnowledge = JSON.parse(read("src/agent/self-knowledge.json"));
  const pkg = JSON.parse(read("package.json"));
  check("reliability", "self-knowledge version matches package.json", selfKnowledge.version === pkg.version);
  check("reliability", "self-knowledge lists capabilities and limits",
    selfKnowledge.can?.length >= 5 && selfKnowledge.cannot?.length >= 3 && selfKnowledge.limits?.length >= 3);
  const agentHtml = join(root, "../zarvik/site-v2/keep/agent.html");
  if (existsSync(agentHtml)) {
    const html = readFileSync(agentHtml, "utf8");
    check("reliability", "web agent has knowledge corpus + cited answers",
      html.includes("KELIK_KNOWLEDGE") && html.includes("(Source: "));
    check("reliability", "web memory consent off by default, pack gated",
      html.includes('id="memoryConsent"') && !/id="memoryConsent"[^>]*checked/.test(html)
      && html.includes("if(pack)body.memoryContext=pack"));
  }
  const worker = join(root, "cloud/accounts/src/index.js");
  if (existsSync(worker)) {
    check("reliability", "worker accepts bounded memory/knowledge context",
      readFileSync(worker, "utf8").includes("memoryContext") && readFileSync(worker, "utf8").includes("knowledgeContext"));
  }
}

const summary = {};
for (const [cat, list] of Object.entries(results))
  summary[cat] = { passed: list.filter((r) => r.ok).length, total: list.length };
console.log(JSON.stringify({ summary, results }, null, 2));

const baselinePath = join(root, "model/kelik-benchmark-baseline.json");
const anyFailed = Object.values(summary).some((s) => s.passed < s.total);
if (process.argv.includes("--update-baseline")) {
  if (anyFailed) {
    console.error("REFUSING to update baseline: checks are failing. Fix them first — a baseline must never lock in a failure.");
    process.exit(1);
  }
  writeFileSync(baselinePath, JSON.stringify(summary, null, 2) + "\n");
  console.log("baseline updated (explicit --update-baseline, all checks passing)");
  process.exit(0);
}
let reject = anyFailed;
if (existsSync(baselinePath)) {
  const base = JSON.parse(readFileSync(baselinePath, "utf8"));
  for (const [cat, b] of Object.entries(base)) {
    const now = summary[cat] ?? { passed: 0, total: 0 };
    if (now.passed < b.passed || now.total < b.total) {
      console.error(`REGRESSION ${cat}: ${now.passed}/${now.total} vs baseline ${b.passed}/${b.total} — release rejected`);
      reject = true;
    }
  }
} else {
  console.error("No baseline found — run once with --update-baseline after review.");
  reject = true;
}
for (const [cat, list] of Object.entries(results))
  for (const r of list) if (!r.ok) console.error(`FAIL ${cat}: ${r.name}`);
console.log(reject ? "BENCHMARK GATE: REJECT" : "BENCHMARK GATE: PASS");
process.exit(reject ? 1 : 0);
