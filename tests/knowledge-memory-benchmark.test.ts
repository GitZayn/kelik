import { describe, expect, it } from "vitest";
import { buildKnowledgeIndex, groundedKnowledgeAnswer, knowledgeSourceMeta, outdatedKnowledgeSources, searchKnowledge } from "../src/agent/knowledge.js";
import { clearLongMemory, defaultLongMemory, forgetLong, longMemoryContext, memoryByCategory, rememberLong, setLongMemoryConsent } from "../src/agent/long-memory.js";
import { ProviderRouter } from "../src/agent/provider-adapter.js";
import { selfKnowledgeAnswer } from "../src/agent/self-knowledge.js";
import { defaultSettings, normalizeSettings } from "../src/agent/settings.js";

const docs = [
  { source: "docs/SPEC.md", title: "Kelik SPEC", version: "3.20.48", text: "# Pages\nA PAGE block defines a page. HEAD holds TITLE and meta. BODY holds headings and paragraphs.\n# Forms\nFORM collects enquiries with validation and a success message." },
  { source: "docs/ENGINE.md", title: "Engine", version: "3.20.48", text: "# Design\nEvery website gets a unique design system from its brief: palette, typography, layout archetype." },
];

describe("knowledge RAG", () => {
  it("retrieves with source shown", () => {
    const idx = buildKnowledgeIndex(docs);
    const hits = searchKnowledge(idx, "how does a PAGE block work");
    expect(hits[0].source).toBe("docs/SPEC.md");
    const ans = groundedKnowledgeAnswer(idx, "PAGE block HEAD TITLE");
    expect(ans.found).toBe(true);
    expect(ans.answer).toContain("Source: docs/SPEC.md");
  });
  it("does not guess when not found", () => {
    const idx = buildKnowledgeIndex(docs);
    const ans = groundedKnowledgeAnswer(idx, "quantum chromodynamics lattice gauge");
    expect(ans.found).toBe(false);
    expect(ans.answer).toContain("won't guess");
  });
  it("detects outdated sources by hash/version", () => {
    const meta = knowledgeSourceMeta(docs);
    expect(outdatedKnowledgeSources(meta, docs)).toEqual([]);
    expect(outdatedKnowledgeSources(meta, [{ ...docs[0], text: docs[0].text + " changed" }, docs[1]])).toEqual(["docs/SPEC.md"]);
    expect(outdatedKnowledgeSources(meta, [{ ...docs[0], version: "3.20.49" }, docs[1]])).toEqual(["docs/SPEC.md"]);
  });
});

describe("long-term memory", () => {
  it("consent off by default, nothing saved without consent+approval", () => {
    const s = defaultLongMemory();
    expect(s.consent).toBe(false);
    expect(rememberLong(s, { kind: "semantic", text: "likes dark design" }, { approved: true }).saved).toBe(false);
    const on = setLongMemoryConsent(s, true);
    expect(rememberLong(on, { kind: "semantic", text: "likes dark design" }, { approved: false }).saved).toBe(false);
    const saved = rememberLong(on, { kind: "semantic", text: "likes dark design" }, { approved: true });
    expect(saved.saved).toBe(true);
    expect(longMemoryContext(saved.state)).toContain("dark design");
    expect(memoryByCategory(saved.state, "semantic")).toHaveLength(1);
    expect(forgetLong(saved.state, saved.state.items[0].id).items).toHaveLength(0);
    expect(clearLongMemory(saved.state).items).toHaveLength(0);
  });
  it("settings default off and normalize preserves consent", () => {
    expect(defaultSettings().longMemory.consent).toBe(false);
    expect(normalizeSettings({ longMemory: { consent: true, items: [{ kind: "project", text: "Apex site" }] } }).longMemory.items).toHaveLength(1);
  });
});

describe("provider adapter + self knowledge", () => {
  it("falls back and skips rate-limited, estimates cost", async () => {
    const router = new ProviderRouter([
      { spec: { id: "free", label: "Free", costPer1kTokens: 0, rateLimitPerMinute: 10 }, call: async () => { throw new Error("down"); } },
      { spec: { id: "paid", label: "Paid", costPer1kTokens: 0.01, rateLimitPerMinute: 10 }, call: async () => ({ text: "ok", tokens: 2000 }) },
    ]);
    const r = await router.complete("hello");
    expect(r.provider).toBe("paid");
    expect(r.estimatedCostUsd).toBe(0.02);
  });
  it("answers version and limits honestly", () => {
    const k = { version: "3.20.48", syncedFrom: "package.json", can: ["make websites"], cannot: ["type passwords"], limits: ["Mini is small"], tools: [] };
    expect(selfKnowledgeAnswer(k, "what version are you")).toContain("3.20.48");
    expect(selfKnowledgeAnswer(k, "what are your limits")).toContain("type passwords");
  });
});
