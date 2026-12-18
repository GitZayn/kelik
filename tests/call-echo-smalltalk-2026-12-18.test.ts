import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { voiceInterfaceHtml, parseVoiceIntent } from "../src/agent/voice-interface.js";
const page = voiceInterfaceHtml("test");
const require = createRequire(import.meta.url);
const skillsMod = require("../desktop/skills.cjs");

function harness(history: string[]) {
  const grab = (name: string) => {
    const start = page.indexOf(`function ${name}(`);
    return page.slice(start, page.indexOf("\nfunction ", start + 1));
  };
  const code = [
    `var lastSpokenText=${JSON.stringify(history[history.length-1]||"")};var lastSpokenAt=Date.now();`,
    `var spokenHistory=${JSON.stringify(history.map(t=>({text:t,at:Date.now()})))};`,
    grab("normText"), grab("wordClose"), grab("echoWordHits"), grab("isOwnEcho"), grab("stripOwnEcho"),
    "return {isOwnEcho,stripOwnEcho};",
  ].join("\n");
  return new Function(code)() as any;
}

describe("call echo: Kelik hears its own TTS (Zain PC 3.20.73)", () => {
  const h = harness(["Anytime! Glad that helped. Anything else?", "Opened youtube.com in Chrome."]);
  it("short fragments are echo", () => {
    expect(h.isOwnEcho("Anytime.")).toBe(true);
    expect(h.isOwnEcho("Glad that helped.")).toBe(true);
    expect(h.isOwnEcho("Anything else?")).toBe(true);
    expect(h.isOwnEcho("glad helped")).toBe(true);
  });
  it("real user words still pass", () => {
    expect(h.isOwnEcho("Open YouTube.")).toBe(false); // user command, not in spoken history verbatim? opened != open
    expect(h.isOwnEcho("yes")).toBe(false);
    expect(h.isOwnEcho("stop")).toBe(false);
    expect(h.isOwnEcho("what is the weather in Lahore")).toBe(false);
  });
  it("smalltalk phrases are conversation, never search/question", () => {
    for (const t of ["Anytime.", "Glad that helped.", "Anything else?", "You're welcome", "No problem"])
      expect(parseVoiceIntent(t).kind, t).toBe("conversation");
  });
  it("smalltalk never saves a skill", () => {
    const sk = skillsMod.createSkills({ store: skillsMod.memoryStore() });
    for (const t of ["Anytime", "Glad that helped"]) {
      const r = sk.saveFromVerifiedTask({ request: t, plan: { kind: "search-web", request: t }, execution: { ok: true, verified: true, message: "done" } });
      expect(r.saved, t).toBe(false);
    }
    expect(sk.list()).toHaveLength(0);
    const r2 = sk.saveFromVerifiedTask({ request: "Anytime", plan: { kind: "conversation" }, execution: { ok: true, verified: true, message: "x" } });
    expect(r2.saved).toBe(false);
  });
});
