#!/usr/bin/env node
/**
 * Build Kelik's bundled knowledge corpus (src/agent/knowledge-corpus.ts)
 * from Kelik's own docs — the only sources desktop chat may cite
 * offline. Bounded on purpose (<300KB of text): whole small docs,
 * capped excerpts of the big ones (README/SPEC/TUTORIAL), the
 * AGENTS.md error-code / applying-fixes tables and the AGENT-LOOP
 * diagnostics examples, plus our own HTML/CSS/JS snippets
 * (docs/CODING-SNIPPETS.md). Source labels are the real doc paths;
 * the version stamp comes from package.json.
 * Self-knowledge (src/agent/self-knowledge.json) is embedded too,
 * so the shipped dist carries it (tsc does not copy loose JSON).
 *
 * Regenerate after doc changes: node scripts/build-knowledge-corpus.mjs
 * (or: npm run knowledge:build)
 * Check freshness without writing (fails when outdated):
 *   node scripts/build-knowledge-corpus.mjs --check
 *   (or: npm run knowledge:check)
 * A doc change that is not regenerated therefore fails the check
 * (and the knowledge test that runs it) instead of silently
 * shipping a stale corpus.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAX_TOTAL = 300_000;

/** Whole docs we own, small enough to bundle entire. */
const WHOLE = [
  "docs/KELIK-AI.md",
  "docs/KELIK-MINI.md",
  "docs/ENGINE.md",
  "docs/KELIK-AGENT.md",
  "docs/CONNECTORS.md",
  "docs/KELIK-WORKFLOW.md",
  "docs/KELIK-MODEL-TIERS.md",
  "docs/LOGIN-PRIVACY.md",
  "docs/BUILDER.md",
  "docs/DATABASES.md",
  "docs/CODING-SNIPPETS.md",
];

/**
 * Bounded excerpts of big docs: [path, headingPrefix, maxChars].
 * The excerpt runs from that heading to the next heading of the
 * same or higher level, capped at maxChars.
 */
const EXCERPTS = [
  ["README.md", "# Kelik", 6_000],
  ["README.md", "## The engine loop", 6_000],
  ["README.md", "## Language tour", 10_000],
  ["README.md", "## Website Builder ecosystem", 5_000],
  ["docs/SPEC.md", "## 1. Overview", 7_000],
  // Language core: case rules, lexical structure (strings,
  // comments, keywords), semantic rules + the property tables
  // (HEAD/IMAGE/LINK/INPUT/STYLE props, BUDGET/BADGE, URL policy,
  // SCRIPT) and the error-code meaning table. Without these the
  // corpus could not answer basic block/property/error questions
  // at all — the facts were in the SPEC but never bundled.
  ["docs/SPEC.md", "## 2. Alphabet and case rules", 3_000],
  ["docs/SPEC.md", "## 3. Lexical structure", 6_000],
  ["docs/SPEC.md", "## 4. Grammar", 6_000],
  ["docs/SPEC.md", "## 6. Semantic rules", 24_000],
  ["docs/SPEC.md", "### 7.3 Target selection", 4_500],
  ["docs/SPEC.md", "### 7.5 Proof record and badge", 6_000],
  ["docs/SPEC.md", "### 7.8 Accessibility", 6_000],
  ["docs/SPEC.md", "## 8. Error codes", 31_000],
  ["docs/SPEC.md", "## 7. Code generation targets", 4_000],
  ["docs/SPEC.md", "### 10.3 Multi-page projects", 6_000],
  ["docs/SPEC.md", "### 10.4 Form delivery", 6_000],
  ["docs/SPEC.md", "### 13.6 AI Website Generation Engine", 7_000],
  ["docs/SPEC.md", "### 13.9 Website Builder ecosystem", 7_000],
  ["docs/SPEC.md", "### 13.24 Kelik Builder and Studio Shop screens", 4_000],
  ["docs/TUTORIAL.md", "## 6. Kelik Voice interface", 5_000],
  ["docs/TUTORIAL.md", "## 11. New in 3.20.32: Kelik Mini", 4_000],
  ["docs/TUTORIAL.md", "## 16. New in 3.20.34: the Builder plus button", 3_000],
  // Error knowledge: without these, KL#### questions retrieved
  // irrelevant README/DATABASES snippets (KL3002 failure, 2026-12-15).
  ["docs/AGENTS.md", "## Error codes", 4_000],
  ["docs/AGENTS.md", "## Applying fixes", 5_000],
  ["docs/AGENT-LOOP.md", "## Diagnostics and the fix-edit format", 4_000],
  ["docs/AGENT-LOOP.md", "## Worked example", 5_000],
];

function titleOf(text, fallback) {
  const m = text.match(/^#\s+(.+)/m);
  return m ? m[1].trim().slice(0, 120) : fallback;
}

function excerpt(text, headingPrefix, maxChars) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(headingPrefix));
  if (start < 0) throw new Error(`heading not found: ${headingPrefix}`);
  const level = (lines[start].match(/^#+/) ?? ["#"])[0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s/);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return lines.slice(start, end).join("\n").trim().slice(0, maxChars);
}

/** Build the corpus module text from the docs under `root`. Pure read. */
export function buildKnowledgeCorpus(root = defaultRoot) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const version = pkg.version;
  const docs = [];
  for (const path of WHOLE) {
    const abs = join(root, path);
    if (!existsSync(abs)) throw new Error(`missing doc: ${path}`);
    const text = readFileSync(abs, "utf8").trim();
    docs.push({ source: path, title: titleOf(text, path), text, version });
  }
  // Excerpts of one file merge into a single doc per source path, so
  // citations read "docs/SPEC.md" (the heading carries the section).
  const bySource = new Map();
  for (const [path, heading, maxChars] of EXCERPTS) {
    const text = readFileSync(join(root, path), "utf8");
    const part = excerpt(text, heading, maxChars);
    if (!bySource.has(path)) bySource.set(path, { source: path, title: titleOf(text, path), parts: [] });
    bySource.get(path).parts.push(part);
  }
  for (const d of bySource.values()) {
    docs.push({ source: d.source, title: d.title, text: d.parts.join("\n\n"), version });
  }

  const total = docs.reduce((n, d) => n + d.text.length, 0);
  if (total > MAX_TOTAL) throw new Error(`corpus too big: ${total} chars > ${MAX_TOTAL}`);

  const selfKnowledge = JSON.parse(
    readFileSync(join(root, "src/agent/self-knowledge.json"), "utf8"),
  );

  const out = `/**
 * GENERATED by scripts/build-knowledge-corpus.mjs — do not edit.
 * Kelik's bundled offline knowledge: excerpts of Kelik's own docs
 * (source labels are the real doc paths) plus our own coding
 * snippets, stamped with the package version they were built from.
 * Regenerate with: node scripts/build-knowledge-corpus.mjs
 * Check freshness with: npm run knowledge:check
 */
import type { KnowledgeDoc } from "./knowledge.js";
import type { SelfKnowledge } from "./self-knowledge.js";

export const KNOWLEDGE_CORPUS_VERSION = ${JSON.stringify(version)};

/** Embedded copy of src/agent/self-knowledge.json (dist ships TS/JS only). */
export const SELF_KNOWLEDGE: SelfKnowledge = ${JSON.stringify(selfKnowledge, null, 2)};

export const KNOWLEDGE_CORPUS: KnowledgeDoc[] = ${JSON.stringify(docs, null, 1)};
`;
  return { out, docs, total, version };
}

/**
 * Outdated detection: the committed corpus module differs from what
 * the current docs would generate (doc edited, version bumped, or
 * corpus file missing). Returns { outdated, reason }.
 */
export function checkKnowledgeCorpus(root = defaultRoot) {
  const target = join(root, "src/agent/knowledge-corpus.ts");
  const { out, total, version, docs } = buildKnowledgeCorpus(root);
  if (!existsSync(target)) {
    return { outdated: true, reason: "src/agent/knowledge-corpus.ts is missing", total, version, docs };
  }
  const current = readFileSync(target, "utf8");
  if (current !== out) {
    return {
      outdated: true,
      reason: "docs or package version changed since the corpus was generated",
      total, version, docs,
    };
  }
  return { outdated: false, reason: "up to date", total, version, docs };
}

function main(argv) {
  const check = argv.includes("--check");
  const rootArg = argv.indexOf("--root");
  const root = rootArg >= 0 && argv[rootArg + 1] ? resolve(argv[rootArg + 1]) : defaultRoot;
  if (check) {
    const result = checkKnowledgeCorpus(root);
    if (result.outdated) {
      console.error(
        `knowledge corpus OUTDATED: ${result.reason}. ` +
        `Regenerate with: npm run knowledge:build ` +
        `(node scripts/build-knowledge-corpus.mjs)`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `knowledge corpus up to date: ${result.docs.length} docs, ` +
      `${result.total} chars, version ${result.version}`,
    );
    return;
  }
  const { out, docs, total, version } = buildKnowledgeCorpus(root);
  writeFileSync(join(root, "src/agent/knowledge-corpus.ts"), out);
  console.log(
    `knowledge corpus: ${docs.length} docs, ${total} chars, version ${version} ` +
    `(${docs.map((d) => `${d.source}:${d.text.length}`).join(", ")})`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
