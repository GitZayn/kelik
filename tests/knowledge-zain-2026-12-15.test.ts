import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
import {
  buildChatContext,
  bundledKnowledgeIndex,
  isKnowledgeDocsQuestion,
  knowledgeDocsRoute,
  longMemoryContextPack,
  parseErrorCode,
  parseMissingPropQuestion,
  rememberCommandReply,
} from "../src/agent/knowledge-routing.js";
import {
  buildKnowledgeContext,
  buildKnowledgeIndex,
  groundedKnowledgeAnswer,
  knowledgeSourceMeta,
  knowledgeSourcePriority,
  outdatedKnowledgeSources,
  searchKnowledge,
  MAX_KNOWLEDGE_CONTEXT_CHARS,
} from "../src/agent/knowledge.js";
import { KNOWLEDGE_CORPUS, KNOWLEDGE_CORPUS_VERSION } from "../src/agent/knowledge-corpus.js";
import {
  defaultLongMemory,
  editLongMemoryItem,
  longMemoryContext,
  normalizeLongMemory,
  pruneLongMemory,
  rememberLong,
  setLongMemoryConsent,
  setLongMemoryRetention,
} from "../src/agent/long-memory.js";
import { settingsHtml } from "../src/agent/settings-page.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const DAY = 24 * 60 * 60 * 1000;

/**
 * The five Zain knowledge tests (2026-12-15):
 * 1. PAGE vs HEAD  2. KL3002 why+fix  3. IMAGE SOURCE Roman Urdu
 * 4. memory consent recall  5. SPEC outdated detection
 * plus memory edit/retention and the adopted retrieval rules.
 */
describe("Zain test 1: PAGE vs HEAD", () => {
  it("explains the difference in English, cited to SPEC section + version", () => {
    const plan = parseVoiceIntent("What is the difference between PAGE and HEAD in Kelik?");
    expect(plan.kind).toBe("greeting");
    expect(plan.summary).toContain("exactly one PAGE");
    expect(plan.summary).toContain("HEAD holds page metadata");
    expect(plan.summary).toContain("TITLE");
    expect(plan.summary).toContain("BODY holds the visible content");
    expect(plan.summary).toContain(
      `Source: docs/SPEC.md — 1. Overview, corpus v${pkg.version}`,
    );
  });

  it("explains the difference in English to a Roman Urdu ask, not as a PC command", () => {
    const plan = parseVoiceIntent("PAGE aur HEAD mein kya farq hai?");
    expect(plan.kind).toBe("greeting");
    expect(plan.summary).toContain("PAGE is the whole page");
    expect(plan.summary).toContain("metadata");
    expect(plan.summary).toContain("BODY");
    expect(plan.summary).toContain(`corpus v${pkg.version}`);
  });
});

describe("Zain test 2: KL3002 why + fix", () => {
  it("answers with why, fix, code example and exact citation", () => {
    const plan = parseVoiceIntent("Why do I get error KL3002 in Kelik and how do I fix it?");
    expect(plan.kind).toBe("greeting");
    expect(plan.summary).toContain("KL3002");
    expect(plan.summary.toLowerCase()).toContain("missing required prop");
    expect(plan.summary).toContain("first line");
    expect(plan.summary).toContain('SOURCE "image.jpg"');
    expect(plan.summary).toContain('URL "/"');
    expect(plan.summary).toContain('NAME "Field"');
    expect(plan.summary).toContain('TYPE "TEXT"');
    expect(plan.summary).toContain("IMAGE");
    expect(plan.summary).toContain(
      `Source: docs/AGENTS.md — Applying fixes, corpus v${pkg.version}`,
    );
    // The old failure quoted irrelevant README/DATABASES snippets.
    expect(plan.summary).not.toContain("Source: README.md");
    expect(plan.summary).not.toContain("Source: docs/DATABASES.md");
    expect(plan.summary.length).toBeLessThanOrEqual(MAX_KNOWLEDGE_CONTEXT_CHARS);
  });

  it("corpus now carries the AGENTS error table + AGENT-LOOP diagnostics", () => {
    const agents = KNOWLEDGE_CORPUS.find((d) => d.source === "docs/AGENTS.md");
    const loop = KNOWLEDGE_CORPUS.find((d) => d.source === "docs/AGENT-LOOP.md");
    expect(agents?.text).toContain("KL3002 missing required prop");
    expect(agents?.text).toContain("## Applying fixes");
    expect(loop?.text).toContain("## Diagnostics and the fix-edit format");
    expect(loop?.text).toContain('Missing required property SOURCE in IMAGE');
    expect(KNOWLEDGE_CORPUS_VERSION).toBe(pkg.version);
  });

  it("unknown error code is an honest not-found, never invented", () => {
    const plan = parseVoiceIntent("Why do I get error KL9999 in Kelik and how do I fix it?");
    expect(plan.kind).toBe("question");
    expect(plan.summary).toContain("KL9999");
    expect(plan.summary).toContain("won't guess");
    expect(plan.summary).not.toContain("Source:");
    expect(parseErrorCode("error kl3002 hai")).toBe("KL3002");
  });
});

describe("Zain test 3: IMAGE SOURCE missing, Roman Urdu", () => {
  it("routes to the KL3002 fix, not generic conversation", () => {
    const q = "Kelik IMAGE SOURCE missing error aa raha hai, fix batao";
    expect(isKnowledgeDocsQuestion(q)).toBe(true);
    expect(parseMissingPropQuestion(q)).toEqual({ block: "IMAGE", prop: "SOURCE" });
    const plan = parseVoiceIntent(q);
    expect(plan.kind).toBe("greeting");
    expect(plan.kind).not.toBe("conversation");
    expect(plan.summary).toContain("KL3002");
    expect(plan.summary).toContain('SOURCE "image.jpg"');
    expect(plan.summary).toContain("first line");
    expect(plan.summary).toContain(
      `Source: docs/AGENTS.md — Applying fixes, corpus v${pkg.version}`,
    );
  });

  it("synonym expansion: tasveer / ghaib / galti / thek also route there", () => {
    const plan = parseVoiceIntent("tasveer ka source ghaib hai, galti thek karo");
    expect(plan.kind).toBe("greeting");
    expect(plan.summary).toContain("KL3002");
    expect(plan.summary).toContain('SOURCE "image.jpg"');
    const idx = buildKnowledgeIndex(KNOWLEDGE_CORPUS);
    const hits = searchKnowledge(idx, "tasveer ghaib galti thek", 3);
    expect(hits[0].source).toBe("docs/AGENTS.md");
    expect(hits[0].matchedTerms.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Zain test 4: memory consent recall", () => {
  it("nothing is saved or recalled while consent is off", () => {
    const off = rememberCommandReply(defaultLongMemory(), "mera project Apex hai");
    expect(off.saved).toBe(false);
    expect(off.reply).toContain("Settings");
    const state = { consent: false, items: [{ id: "m1", kind: "project" as const, text: "Apex site", at: 1 }] };
    expect(longMemoryContext(state)).toBe("");
    expect(longMemoryContextPack(state)).toBe("");
    expect(buildChatContext("how does a PAGE block work in Kelik", state).memoryPack).toBe("");
  });

  it("with consent on, the item saves and is recalled in context", () => {
    const on = rememberCommandReply(
      setLongMemoryConsent(defaultLongMemory(), true),
      "mera project Apex hai",
      123,
    );
    expect(on.saved).toBe(true);
    expect(longMemoryContext(on.nextState!)).toContain("mera project Apex hai");
    const ctx = buildChatContext("how does a PAGE block work in Kelik", on.nextState);
    expect(ctx.memoryPack).toContain("mera project Apex hai");
    // Knowledge and memory stay separately labelled in one context.
    expect(ctx.text).toContain("Official Kelik knowledge");
    expect(ctx.text).toContain("Long-term memory (user memory, separate from Kelik knowledge");
    expect(ctx.text).toContain("mera project Apex hai");
    expect(ctx.knowledge.found).toBe(true);
    expect(ctx.knowledge.sources).toContain("docs/SPEC.md");
  });
});

describe("Zain test 5: SPEC outdated detection", () => {
  it("hash/version change on docs/SPEC.md is reported outdated", () => {
    const meta = knowledgeSourceMeta(KNOWLEDGE_CORPUS);
    expect(outdatedKnowledgeSources(meta, KNOWLEDGE_CORPUS)).toEqual([]);
    const changed = KNOWLEDGE_CORPUS.map((d) =>
      d.source === "docs/SPEC.md" ? { ...d, text: `${d.text}\nchanged` } : d,
    );
    expect(outdatedKnowledgeSources(meta, changed)).toEqual(["docs/SPEC.md"]);
    const reversioned = KNOWLEDGE_CORPUS.map((d) =>
      d.source === "docs/SPEC.md" ? { ...d, version: "9.9.9" } : d,
    );
    expect(outdatedKnowledgeSources(meta, reversioned)).toEqual(["docs/SPEC.md"]);
  });

  it("knowledge:check passes on the committed corpus", () => {
    const out = execFileSync(
      process.execPath,
      [join(root, "scripts/build-knowledge-corpus.mjs"), "--check"],
      { cwd: root, encoding: "utf8" },
    );
    expect(out).toContain("up to date");
    expect(pkg.scripts["knowledge:check"]).toContain("--check");
    expect(pkg.scripts["knowledge:build"]).toContain("build-knowledge-corpus");
  });

  it("knowledge:check fails when a doc changes without regenerating", () => {
    const tmp = mkdtempSync(join(tmpdir(), "kelik-corpus-"));
    const needed = [
      "package.json",
      "README.md",
      "src/agent/self-knowledge.json",
      "src/agent/knowledge-corpus.ts",
      ...KNOWLEDGE_CORPUS.map((d) => d.source),
    ];
    for (const rel of [...new Set(needed)]) {
      mkdirSync(join(tmp, dirname(rel)), { recursive: true });
      cpSync(join(root, rel), join(tmp, rel));
    }
    const script = join(root, "scripts/build-knowledge-corpus.mjs");
    const fresh = spawnSync(process.execPath, [script, "--check", "--root", tmp], { encoding: "utf8" });
    expect(fresh.status).toBe(0);
    // Edit inside a corpus excerpt of SPEC, do not regenerate.
    const specPath = join(tmp, "docs/SPEC.md");
    const spec = readFileSync(specPath, "utf8").replace(
      "A Kelik source file contains exactly one `PAGE`.",
      "A Kelik source file contains exactly one `PAGE` block.",
    );
    writeFileSync(specPath, spec);
    const stale = spawnSync(process.execPath, [script, "--check", "--root", tmp], { encoding: "utf8" });
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain("OUTDATED");
    expect(stale.stderr).toContain("knowledge:build");
    // Regenerating in the temp root makes the check pass again.
    execFileSync(process.execPath, [script, "--root", tmp], { encoding: "utf8" });
    const fixed = spawnSync(process.execPath, [script, "--check", "--root", tmp], { encoding: "utf8" });
    expect(fixed.status).toBe(0);
  });
});

describe("memory edit + retention", () => {
  it("edits text/kind in place, refuses empty/duplicate/unknown", () => {
    let state = setLongMemoryConsent(defaultLongMemory(), true);
    state = rememberLong(state, { kind: "episodic", text: "met James yesterday" }, { approved: true, at: 1000 }).state;
    state = rememberLong(state, { kind: "preference", text: "likes dark design" }, { approved: true, at: 1000 }).state;
    const id = state.items[0].id;
    const edited = editLongMemoryItem(state, id, { text: "met James on Monday", kind: "fact" }, { at: 2000 });
    expect(edited.edited).toBe(true);
    expect(edited.state.items[0]).toMatchObject({ id, text: "met James on Monday", kind: "fact", at: 2000 });
    expect(edited.state.consent).toBe(true);
    expect(editLongMemoryItem(state, id, { text: "  " }).edited).toBe(false);
    expect(editLongMemoryItem(state, id, { text: "Likes Dark Design" }).edited).toBe(false);
    expect(editLongMemoryItem(state, "nope", { text: "x" }).edited).toBe(false);
    // Failed edits leave state untouched.
    expect(editLongMemoryItem(state, id, { text: "" }).state).toBe(state);
  });

  it("episodic memories expire after configurable retention; others do not", () => {
    const now = 200 * DAY;
    const state = normalizeLongMemory({
      consent: true,
      retentionDays: 30,
      items: [
        { id: "old-episodic", kind: "episodic", text: "old event", at: now - 31 * DAY },
        { id: "new-episodic", kind: "episodic", text: "recent event", at: now - 2 * DAY },
        { id: "old-fact", kind: "fact", text: "old fact", at: now - 500 * DAY },
        { id: "old-project", kind: "project", text: "Apex site", at: now - 500 * DAY },
        { id: "unknown-age", kind: "episodic", text: "no timestamp", at: 0 },
      ],
    });
    // Context excludes expired episodic even before pruning.
    const ctx = longMemoryContext(state, now);
    expect(ctx).not.toContain("old event");
    expect(ctx).toContain("recent event");
    expect(ctx).toContain("old fact");
    const pruned = pruneLongMemory(state, { now });
    expect(pruned.removed.map((i) => i.id)).toEqual(["old-episodic"]);
    expect(pruned.state.items.map((i) => i.id)).toEqual(
      ["new-episodic", "old-fact", "old-project", "unknown-age"],
    );
    // Retention is configurable: 0 keeps forever, longer window keeps it.
    expect(pruneLongMemory(setLongMemoryRetention(state, 0), { now }).removed).toEqual([]);
    expect(pruneLongMemory(state, { now, retentionDays: 90 }).removed).toEqual([]);
    expect(normalizeLongMemory({ consent: true, items: [] }).retentionDays).toBe(90);
    expect(normalizeLongMemory({ consent: true, retentionDays: -5, items: [] }).retentionDays).toBe(0);
  });

  it("settings UI exposes memory edit + retention", () => {
    const html = settingsHtml();
    expect(html).toContain('id="longMemoryRetentionDays"');
    expect(html).toContain("Episodic memory retention");
    expect(html).toContain('"Edit"');
    expect(html).toContain("Save memory");
    expect(html).toContain("retentionDays");
  });
});

describe("adopted retrieval rules", () => {
  const idx = buildKnowledgeIndex(KNOWLEDGE_CORPUS);

  it("grounded answers refuse hotel/cricket single-common-word matches", () => {
    for (const q of ["find best hotel", "best hotel in Lahore", "cricket score", "weather forecast tomorrow rain"]) {
      const ans = groundedKnowledgeAnswer(idx, q);
      expect(ans.found, q).toBe(false);
      expect(ans.sources, q).toEqual([]);
      expect(ans.answer, q).toContain("won't guess");
    }
    // Routing keeps those on their existing non-knowledge routes.
    expect(parseVoiceIntent("find best hotel").kind).toBe("search-web");
    expect(knowledgeDocsRoute("cricket score kya hai")).toBeNull();
  });

  it("official SPEC/docs outrank coding snippets in ranking", () => {
    expect(knowledgeSourcePriority("docs/SPEC.md")).toBeGreaterThan(
      knowledgeSourcePriority("docs/CODING-SNIPPETS.md"),
    );
    expect(knowledgeSourcePriority("docs/AGENTS.md")).toBeGreaterThan(
      knowledgeSourcePriority("README.md"),
    );
    const page = parseVoiceIntent("how does a PAGE block work in Kelik");
    expect(page.summary).toContain("Source: docs/SPEC.md");
    expect(page.summary).toContain(`corpus v${pkg.version}`);
  });

  it("context is top-chunks only, capped, framed, exact citations", () => {
    const ctx = buildKnowledgeContext(idx, "how does a PAGE block work in Kelik");
    expect(ctx.found).toBe(true);
    expect(ctx.hits.length).toBeLessThanOrEqual(3);
    expect(ctx.text.length).toBeLessThanOrEqual(MAX_KNOWLEDGE_CONTEXT_CHARS);
    expect(ctx.text).toContain("outrank generic model knowledge");
    expect(ctx.text).toMatch(/Source: docs\/SPEC\.md — .+, corpus v/);
    // Never a whole doc: SPEC excerpt alone is far larger than the cap.
    const spec = KNOWLEDGE_CORPUS.find((d) => d.source === "docs/SPEC.md")!;
    expect(ctx.text.length).toBeLessThan(spec.text.length);
    const miss = buildKnowledgeContext(idx, "quantum chromodynamics lattice gauge");
    expect(miss.found).toBe(false);
    expect(miss.text).toContain("do not fabricate");
    expect(miss.sources).toEqual([]);
  });

  it("every grounded route answer carries doc + section + version", () => {
    for (const q of [
      "how does a PAGE block work in Kelik",
      "what is the FORM block in Kelik",
      "how do I centre a div with CSS flexbox",
    ]) {
      const plan = parseVoiceIntent(q);
      expect(plan.kind, q).toBe("greeting");
      expect(plan.summary, q).toMatch(/\(Source: (docs\/[A-Z-]+\.md|README\.md) — .+, corpus v\d+\.\d+\.\d+\)/);
    }
  });
});

describe("knowledge versioning: current wins, stale excluded/flagged", () => {
  const oldSpec = {
    source: "docs/SPEC.md", title: "SPEC", version: "3.20.47",
    text: "# Overview\nHEAD is the visible content zebraold. PAGE contains HEAD and BODY metadata.",
  };
  const newSpec = {
    source: "docs/SPEC.md", title: "SPEC", version: "3.20.48",
    text: "# Overview\nHEAD holds page metadata zebranew. PAGE contains HEAD and BODY, BODY is visible content.",
  };

  it("old and new docs never mix: retrieval is pinned to the newest version", () => {
    const idx = buildKnowledgeIndex([oldSpec, newSpec]);
    expect(idx.version).toBe("3.20.48");
    expect(idx.versionsPresent).toEqual(["3.20.48", "3.20.47"]);
    expect(idx.staleSources).toEqual([{ source: "docs/SPEC.md", version: "3.20.47" }]);
    expect(idx.chunks.every((c) => c.version === "3.20.48")).toBe(true);
    const ans = groundedKnowledgeAnswer(idx, "HEAD metadata PAGE BODY visible");
    expect(ans.found).toBe(true);
    expect(ans.answer).toContain("zebranew");
    expect(ans.answer).not.toContain("zebraold");
    expect(ans.answer).toContain("corpus v3.20.48");
    const ctx = buildKnowledgeContext(idx, "HEAD metadata PAGE BODY");
    expect(ctx.text).toContain("Stale knowledge excluded as outdated");
    expect(ctx.text).toContain("docs/SPEC.md v3.20.47");
    expect(ctx.text).not.toContain("zebraold");
  });

  it("an explicit pin wins; stale-only and unversioned docs are excluded", () => {
    const pinnedOld = buildKnowledgeIndex([oldSpec, newSpec], { version: "3.20.47" });
    expect(pinnedOld.version).toBe("3.20.47");
    expect(pinnedOld.staleSources).toEqual([{ source: "docs/SPEC.md", version: "3.20.48" }]);
    const mixed = buildKnowledgeIndex([
      newSpec,
      { source: "docs/OLD.md", title: "Old", version: "3.20.40", text: "# Old\nHEAD metadata PAGE BODY zebraold only here." },
      { source: "docs/NOTES.md", title: "Notes", text: "# Notes\nHEAD metadata PAGE BODY zebraunversioned only here." },
    ]);
    expect(mixed.staleSources).toEqual([
      { source: "docs/OLD.md", version: "3.20.40" },
      { source: "docs/NOTES.md", version: "unversioned" },
    ]);
    const ans = groundedKnowledgeAnswer(mixed, "HEAD metadata PAGE BODY");
    expect(ans.answer).not.toContain("zebraold");
    expect(ans.answer).not.toContain("zebraunversioned");
  });

  it("bundled corpus index is pinned to the package version, nothing stale", () => {
    const idx = bundledKnowledgeIndex();
    expect(idx.version).toBe(pkg.version);
    expect(idx.staleSources).toEqual([]);
    expect(idx.versionsPresent).toEqual([pkg.version]);
  });
});
