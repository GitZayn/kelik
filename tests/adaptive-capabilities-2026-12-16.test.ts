import { describe, expect, it } from "vitest";
import {
  assessKnowledge,
  consolidateLongMemory,
  defaultSkillStore,
  forgetSkill,
  learnSkill,
  learnSkillSafely,
  lessonFor,
  normalizeSkillStore,
  planToolUse,
  readSocialCues,
  recallLongMemory,
  recallSkill,
  recordMistake,
  routeModalities,
  CAPABILITY_LIMITS,
} from "../src/agent/adaptive-capabilities.js";
import { goalWithContext } from "../src/agent/conversation.js";
import type { LongMemoryState } from "../src/agent/long-memory.js";

const taught = () => {
  let store = { ...defaultSkillStore(), consent: true };
  store = learnSkill(store, "invoice greeting", [
    { input: "write invoice greeting for a plumber", output: "Assalamualaikum, your plumbing invoice is ready." },
    { input: "invoice greeting for electrician", output: "Assalamualaikum, your electrical invoice is ready." },
  ], { approved: true }).store;
  return store;
};

describe("continual & few-shot learning (Zain 2026-12-16)", () => {
  it("consent and approval gate teaching, like long-term memory", () => {
    expect(learnSkill(defaultSkillStore(), "x", [{ input: "a", output: "b" }], { approved: true }).learned).toBe(false);
    const on = { ...defaultSkillStore(), consent: true };
    expect(learnSkill(on, "x", [{ input: "a", output: "b" }], { approved: false }).learned).toBe(false);
    expect(learnSkill(on, "x", [], { approved: true }).learned).toBe(false);
  });

  it("learns from a handful of examples and recalls by similarity", () => {
    const store = taught();
    const hit = recallSkill(store, "plumber invoice greeting likho");
    expect(hit?.skill).toBe("invoice greeting");
    expect(hit?.example.output).toMatch(/plumbing invoice/);
    expect(recallSkill(store, "weather in Karachi tomorrow")).toBeNull();
    expect(recallSkill({ ...store, consent: false }, "plumber invoice greeting")).toBeNull();
  });

  it("continual: extending a skill keeps old examples and bumps version", () => {
    const before = taught();
    const after = learnSkill(before, "invoice greeting", [
      { input: "invoice greeting for a dentist", output: "Assalamualaikum, your dental invoice is ready." },
    ], { approved: true }).store;
    expect(after.skills[0]?.examples).toHaveLength(3);
    expect(after.skills[0]?.version).toBe(2);
    expect(recallSkill(after, "plumber invoice greeting")?.example.output).toMatch(/plumbing/);
  });

  it("forgetting guard rejects an update that breaks a taught skill", () => {
    const store = taught();
    const probes = [{ query: "plumber invoice greeting likho", expectSkill: "invoice greeting" }];
    // A clashing skill whose examples swallow the probe wording.
    const bad = learnSkillSafely(store, "plumber invoice greeting likho", [
      { input: "plumber invoice greeting likho", output: "something else entirely" },
    ], probes, { approved: true });
    expect(bad.learned).toBe(false);
    expect(bad.reason).toMatch(/break/);
    expect(bad.store).toBe(store);
    const good = learnSkillSafely(store, "thank-you note", [
      { input: "write a thank you note for a client", output: "Thank you for your business." },
    ], probes, { approved: true });
    expect(good.learned).toBe(true);
    expect(good.guard?.after).toBe(1);
  });

  it("normalize + forget are safe on junk input", () => {
    expect(normalizeSkillStore(null)).toEqual({ consent: false, skills: [] });
    expect(normalizeSkillStore({ consent: true, skills: [{ name: "a", examples: [{ input: "", output: "x" }] }] }).skills[0]?.examples).toEqual([]);
    expect(forgetSkill(taught(), "invoice greeting").skills).toEqual([]);
  });
});

describe("persistent long-term memory recall", () => {
  const state: LongMemoryState = {
    consent: true,
    retentionDays: 90,
    items: [
      { id: "1", kind: "preference", text: "Zain likes short Roman Urdu replies", at: 1000 },
      { id: "2", kind: "project", text: "Kelik release goes live after PC proof", at: 2000 },
      { id: "3", kind: "episodic", text: "Old episodic note about Kelik release", at: 1000 },
    ],
  };
  it("recalls relevant memories ranked, consent and expiry respected", () => {
    const hits = recallLongMemory(state, "Kelik release live proof", { now: 3000 });
    expect(hits[0]?.item.id).toBe("2");
    expect(recallLongMemory({ ...state, consent: false }, "Kelik release")).toEqual([]);
    const later = recallLongMemory(state, "episodic Kelik release note", { now: 1000 + 200 * 86400000 });
    expect(later.some((h) => h.item.id === "3")).toBe(false);
  });

  it("consolidation merges near-duplicates and reports removals", () => {
    const dup: LongMemoryState = { consent: true, items: [
      { id: "a", kind: "fact", text: "Zain runs Zee Developers in the UK", at: 1 },
      { id: "b", kind: "fact", text: "Zain runs Zee Developers in the UK market", at: 2 },
      { id: "c", kind: "fact", text: "SnapFixy is a tools website", at: 3 },
    ] };
    const out = consolidateLongMemory(dup);
    expect(out.state.items).toHaveLength(2);
    expect(out.removed).toHaveLength(1);
  });
});

describe("metacognition", () => {
  it("strong agreeing sources answer; no source searches; only-user asks", () => {
    expect(assessKnowledge({ topic: "capital of France", agreeingSources: 3 }).action).toBe("answer");
    expect(assessKnowledge({ topic: "today's gold price", fastChanging: true }).action).toBe("search");
    expect(assessKnowledge({ topic: "user's password", onlyUserKnows: true }).action).toBe("ask-user");
    expect(assessKnowledge({ topic: "file contents", checkableByTool: true }).action).toBe("use-tool");
  });

  it("contradictions and staleness lower confidence honestly", () => {
    const clean = assessKnowledge({ topic: "x", agreeingSources: 2 });
    const messy = assessKnowledge({ topic: "x", agreeingSources: 2, contradictions: 2, fastChanging: true, evidenceAgeDays: 60 });
    expect(messy.confidence).toBeLessThan(clean.confidence);
    expect(messy.gaps.join(" ")).toMatch(/contradicting|stale/);
  });

  it("mistakes become lessons recalled in similar situations", () => {
    let log = recordMistake([], { what: "Clicked search suggestion but not the search icon", cause: "assumed suggestion click searches", lesson: "Always click the Search icon and verify results" });
    log = recordMistake(log, { what: "Clicked search suggestion but not the search icon", cause: "dup", lesson: "dup" });
    expect(log).toHaveLength(1);
    expect(lessonFor(log, "search icon click suggestion problem")?.lesson).toMatch(/Search icon/);
    expect(lessonFor(log, "painting a cat picture")).toBeNull();
  });
});

describe("multimodality routing with honest limits", () => {
  it("text/voice/image/code route; video and spatial refuse honestly", () => {
    const ok = routeModalities([{ kind: "voice", direction: "input" }, { kind: "image", direction: "input" }, { kind: "text", direction: "output" }]);
    expect(ok.unsupported).toEqual([]);
    expect(ok.plan).toHaveLength(3);
    const no = routeModalities([{ kind: "video", direction: "input" }, { kind: "spatial", direction: "output" }]);
    expect(no.unsupported).toEqual(["video", "spatial"]);
    expect(no.honestMessage).toMatch(/cannot do video or spatial yet/);
    expect(CAPABILITY_LIMITS.join(" ")).toMatch(/not live neural-network training/);
  });
});

describe("autonomous tool use planning", () => {
  const tools = [
    { name: "browser-search", description: "search the web in the browser", keywords: ["search", "google"] },
    { name: "send-email", description: "compose and send an email", keywords: ["email", "mail"], risky: true },
    { name: "paint", description: "paint a picture in the app", keywords: ["paint", "draw"] },
  ];
  it("matches tools, gates risky steps, always verifies", () => {
    const plan = planToolUse("search google then send email to client", tools);
    expect(plan.steps.map((s) => s.tool)).toContain("browser-search");
    expect(plan.steps.find((s) => s.tool === "send-email")?.needsApproval).toBe(true);
    expect(plan.steps[plan.steps.length - 1]?.tool).toBe("verify");
  });

  it("no matching tool is an honest gap, never a fake plan", () => {
    const plan = planToolUse("control the robot arm in the kitchen", tools);
    expect(plan.steps).toEqual([]);
    expect(plan.gap).toMatch(/No available tool/);
    expect(plan.guidance).toMatch(/Never fake/);
  });
});

describe("social & emotional comprehension", () => {
  it("reads intent and unspoken constraints in Roman Urdu and English", () => {
    const urgent = readSocialCues("jaldi karo, sasta wala chahiye, sawal na pooch bas kar do");
    expect(urgent.intent).toBe("urgent");
    expect(urgent.constraints).toMatchObject({ hurry: true, budget: true, noQuestions: true });
    expect(readSocialCues("dil udaas hai yar, thak gaya hun").intent).toBe("venting");
    expect(readSocialCues("ye private hai, kisi ko na batana").constraints.privacy).toBe(true);
    expect(readSocialCues("konsa behtar hai, kya karun?").intent).toBe("decision-help");
  });

  it("guidance reaches the brain goal only when cues apply", () => {
    expect(goalWithContext("jaldi karo sasta wala, sawal na pooch", undefined)).toMatch(/Social read:/);
    expect(goalWithContext("shayad ye sahi hai, pata nahi", undefined)).toMatch(/Metacognition:/);
    expect(goalWithContext("open youtube", undefined)).not.toMatch(/Social read:|Metacognition:/);
  });
});
