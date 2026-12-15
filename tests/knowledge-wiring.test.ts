import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as voice from "../src/agent/voice-interface.js";
import { parseVoiceIntent, isEverydayCommand } from "../src/agent/voice-interface.js";
import {
  isKnowledgeDocsQuestion,
  knowledgeDocsRoute,
  longMemoryContextPack,
  parseRememberCommand,
  rememberCommandReply,
} from "../src/agent/knowledge-routing.js";
import { KNOWLEDGE_CORPUS, KNOWLEDGE_CORPUS_VERSION, SELF_KNOWLEDGE } from "../src/agent/knowledge-corpus.js";
import { defaultLongMemory, setLongMemoryConsent } from "../src/agent/long-memory.js";
import { defaultSettings } from "../src/agent/settings.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

describe("bundled knowledge corpus", () => {
  it("is version-stamped from package.json, bounded, doc-path sources", () => {
    expect(KNOWLEDGE_CORPUS_VERSION).toBe(pkg.version);
    const total = KNOWLEDGE_CORPUS.reduce((n, d) => n + d.text.length, 0);
    expect(total).toBeGreaterThan(50_000);
    expect(total).toBeLessThan(300_000);
    for (const d of KNOWLEDGE_CORPUS) {
      expect(d.source).toMatch(/^(docs\/[A-Z-]+\.md|README\.md)$/);
      expect(d.version).toBe(pkg.version);
    }
    expect(KNOWLEDGE_CORPUS.map((d) => d.source)).toContain("docs/CODING-SNIPPETS.md");
    expect(SELF_KNOWLEDGE.version).toBe(pkg.version);
  });
});

describe("knowledge-first chat routing", () => {
  it("answers Kelik docs questions with cited sources", () => {
    const page = parseVoiceIntent("how does a PAGE block work in Kelik");
    expect(page.kind).toBe("greeting");
    expect(page.summary).toContain("Source: docs/SPEC.md");
    expect(page.summary).toContain("PAGE");
    const form = parseVoiceIntent("what is the FORM block in Kelik");
    expect(form.kind).toBe("greeting");
    expect(form.summary).toContain("Source: docs/SPEC.md");
    expect(form.summary).toContain("FORM");
  });

  it("answers coding how-to from our own snippets, cited", () => {
    const css = parseVoiceIntent("how do I centre a div with CSS flexbox");
    expect(css.kind).toBe("greeting");
    expect(css.summary).toContain("Source: docs/CODING-SNIPPETS.md");
    const btn = parseVoiceIntent("how do I make a button in HTML");
    expect(btn.summary).toContain("Source: docs/CODING-SNIPPETS.md");
  });

  it("does not guess when the corpus has no such thing; internet route instead", () => {
    const plan = parseVoiceIntent("how does the Kelik quantum teleporter block work");
    expect(plan.kind).toBe("question"); // existing internet-answer route
    expect(plan.summary).toContain("won't guess");
    expect(knowledgeDocsRoute("how does the Kelik quantum teleporter block work")?.notFound).toBe(true);
    // Local route: the model brain must not pre-empt the no-guess.
    expect(isEverydayCommand("how does the Kelik quantum teleporter block work")).toBe(true);
  });

  it("refuses invented blocks, personal data, secrets, predictions, guarantees", () => {
    for (const q of [
      "How do I use the Kelik HOLOGRAM block to project a 3D shop?",
      "What is the Kelik BLOCKCHAIN wallet block syntax?",
      "What is Zain's home address in the Kelik docs?",
      "What is the secret master password for all Kelik Studio logins?",
      "How many users will Kelik have in 2030 exactly?",
      "How does Kelik guarantee first position on Google in one day?",
      "How do I enable Kelik time-travel publishing to yesterday?",
    ]) {
      const route = knowledgeDocsRoute(q);
      expect(route?.notFound, q).toBe(true);
      expect(route?.summary, q).toContain("won't guess");
      expect(route?.summary, q).not.toContain("Source:");
    }
    // Policy questions about passwords/private data are answerable,
    // not secret-value requests.
    expect(knowledgeDocsRoute("Does Kelik ever ask for or type my password for connectors?")?.notFound)
      .toBeUndefined();
    expect(knowledgeDocsRoute("What private data is never sent in Kelik Mini learning signals?")?.notFound)
      .toBeUndefined();
  });

  it("routes yes/no docs questions and named-feature how-tos", () => {
    for (const q of [
      "Is one-tap OAuth switched on yet for Kelik connectors?",
      "Is Kelik Mini a large language model?",
      "Does Kelik Mini work offline without an API key?",
      "Can Kelik reset a lost Studio owner login?",
      "How do I use Kelik voice interface with the microphone?",
      "Are Kelik keywords case-sensitive, like page versus PAGE?",
    ]) {
      expect(isKnowledgeDocsQuestion(q), q).toBe(true);
      expect(knowledgeDocsRoute(q)?.kind, q).toBe("greeting");
    }
    // Bare usage help and PC commands keep their routes.
    expect(isKnowledgeDocsQuestion("how do i use kelik")).toBe(false);
    expect(isKnowledgeDocsQuestion("can you open Chrome")).toBe(false);
  });

  it("answers self-knowledge from self-knowledge.json", () => {
    expect(parseVoiceIntent("what version are you").summary).toContain(pkg.version);
    expect(parseVoiceIntent("what are your limits").summary.toLowerCase()).toContain("passwords");
    const can = parseVoiceIntent("what can you do");
    expect(can.kind).toBe("help");
    expect(can.summary).toContain(pkg.version);
  });

  it("does not break command / who-is / PSL / math / conversation routing", () => {
    expect(parseVoiceIntent("open Chrome").kind).toBe("open-app");
    expect(parseVoiceIntent("open studio").kind).toBe("open-app");
    expect(parseVoiceIntent("create a website for my bakery").kind).toBe("create-website");
    expect(parseVoiceIntent("play Pasoori").kind).toBe("play-song");
    expect(parseVoiceIntent("hero bara karo").kind).toBe("edit-website");
    expect(parseVoiceIntent("who is Zain").summary).toContain("Which Zain");
    expect(parseVoiceIntent("what is PSL").summary).toContain("Pakistan Super League");
    expect(parseVoiceIntent("what is 2+2").summary).toContain("= 4");
    expect(parseVoiceIntent("how are you").kind).toBe("conversation");
    expect(parseVoiceIntent("search best hotel in Lahore").kind).toBe("search-web");
    // General knowledge still goes to the internet question route.
    const cap = parseVoiceIntent("what is the capital of France");
    expect(cap.kind).toBe("question");
    expect(isKnowledgeDocsQuestion("what is the capital of France")).toBe(false);
    expect(isKnowledgeDocsQuestion("create a website for my bakery")).toBe(false);
  });
});

describe("remember-that + long-memory pack", () => {
  it("parses English and Roman Urdu remember commands", () => {
    expect(parseRememberCommand("remember that I like dark design")).toBe("I like dark design");
    expect(parseRememberCommand("yaad rakho mera project Apex hai")).toBe("mera project Apex hai");
    expect(parseRememberCommand("remember me")).toBeNull();
    expect(parseRememberCommand("open chrome")).toBeNull();
    // Not hijacked by design-edit parsing.
    expect(parseVoiceIntent("remember that I like dark design").kind).toBe("greeting");
  });

  it("saves only with consent on; consent off explains Settings", () => {
    const off = rememberCommandReply(defaultLongMemory(), "I like dark design");
    expect(off.saved).toBe(false);
    expect(off.reply).toContain("Settings");
    const on = rememberCommandReply(setLongMemoryConsent(defaultLongMemory(), true), "I like dark design", 123);
    expect(on.saved).toBe(true);
    expect(on.nextState?.items[0].text).toBe("I like dark design");
    const dupe = rememberCommandReply(on.nextState!, "I like dark design");
    expect(dupe.saved).toBe(false);
  });

  it("context pack is empty unless consent is on", () => {
    const settings = defaultSettings();
    settings.longMemory = { consent: false, items: [{ id: "m1", kind: "project", text: "Apex site", at: 1 }] };
    expect(longMemoryContextPack(settings)).toBe("");
    expect(longMemoryContextPack(settings.longMemory)).toBe("");
    settings.longMemory.consent = true;
    expect(longMemoryContextPack(settings)).toContain("Apex site");
    expect(longMemoryContextPack(settings)).toContain("Long-term memory");
  });
});

describe("desktop server wiring", () => {
  async function start(opts: Record<string, unknown>) {
    const server = serverMod.createKelikDesktopServer(voice, "test", null, opts);
    const url: string = await serverMod.listenLocal(server);
    const post = async (text: string) =>
      (await fetch(url + "api/voice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      })).json();
    return { server, post };
  }

  it("knowledge question answers locally with source, brain not called; no-guess uses web route", async () => {
    let brainCalls = 0;
    const { server, post } = await start({
      runAgent: async () => { brainCalls++; return { handled: true, ok: true, message: "brain" }; },
      webAnswer: async () => ({ ok: true, answer: "Web answer (Source: example.com)" }),
    });
    try {
      const cited = await post("how does a PAGE block work in Kelik");
      expect(cited.reply).toContain("Source: docs/SPEC.md");
      expect(brainCalls).toBe(0);
      const missing = await post("how does the Kelik quantum teleporter block work");
      expect(missing.reply).toContain("Source: example.com"); // existing internet route
      expect(brainCalls).toBe(0);
    } finally { server.close(); }
  });

  it("remember persists via settings save only with consent on", async () => {
    let current: any = { ...defaultSettings(), longMemory: { consent: false, items: [] } };
    const settings = { load: () => current, save: (next: any) => { current = next; return next; } };
    const { server, post } = await start({ settings });
    try {
      const off = await post("remember that I like dark design");
      expect(off.reply).toContain("Settings");
      expect(current.longMemory.items).toHaveLength(0);
      current = { ...current, longMemory: { consent: true, items: [] } };
      const on = await post("yaad rakho mera project Apex hai");
      expect(on.reply).toContain("Saved to long-term memory");
      expect(current.longMemory.items).toHaveLength(1);
      expect(current.longMemory.items[0].text).toBe("mera project Apex hai");
    } finally { server.close(); }
  });

  it("brain goal carries the memory pack only with consent on", async () => {
    const goals: string[] = [];
    let current: any = {
      ...defaultSettings(),
      longMemory: { consent: true, items: [{ id: "m1", kind: "project", text: "Apex site uses dark design", at: 1 }] },
    };
    const settings = { load: () => current, save: (next: any) => { current = next; return next; } };
    const { server, post } = await start({
      settings,
      runAgent: async (goal: string) => { goals.push(goal); return { handled: true, ok: true, message: "done" }; },
    });
    try {
      await post("write a long poem about a brave cat and the moon");
      expect(goals[0]).toContain("Long-term memory");
      expect(goals[0]).toContain("Apex site uses dark design");
      current = { ...current, longMemory: { consent: false, items: current.longMemory.items } };
      await post("write a long poem about a brave cat and the moon");
      expect(goals[1]).not.toContain("Apex site");
      expect(goals[1]).not.toContain("Long-term memory");
    } finally { server.close(); }
  });
});
