/** Zain PC 3.20.56: chat scroll cut, search suggestion selected
 * but Search never clicked, "search icon py click karo",
 * bare "play a song" searched generic "Pakistani". */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { parseVoiceIntent, voiceInterfaceHtml } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");

describe("zain pc 1235", () => {
  it("chat auto-scroll scrolls the body container to latest", () => {
    const html = voiceInterfaceHtml("3.20.57");
    expect(html).toContain("document.body.scrollTop=h");
    expect(html).toContain("scrollIntoView({block:\"end\"})");
  });
  it("suggestion-rewritten search value still counts as typed", () => {
    expect(step.searchValueOk("Pasoori song", "pasoori ali sethi song")).toBe(true);
    expect(step.searchValueOk("Pasoori song", "pasoori")).toBe(true);
    expect(step.searchValueOk("Pasoori song", "odnogo")).toBe(false);
  });
  it("search icon py click karo routes to click search", () => {
    const plan = parseVoiceIntent("search icon py click karo");
    expect(plan.kind).toBe("mouse");
    expect(plan.target).toBe("click search");
  });
  it("bare play a song picks a popular named song, not generic", () => {
    const plan = parseVoiceIntent("play a song");
    expect(plan.kind).toBe("play-song");
    expect(plan.target).toContain("Pasoori");
    expect(plan.target).not.toContain("Pakistani");
  });
  it("clickSearch clicks Search and verifies results loaded", async () => {
    let url = "https://www.youtube.com/";
    const adapter = {
      settleMs: 1,
      snapshot: async () => ({ url, title: "YouTube", text: "Search",
        elements: [
          { id: "e1", role: "searchbox", name: "Search", text: "Search", value: "pasoori song", inViewport: true },
          { id: "e2", role: "button", name: "Search", text: "Search", inViewport: true },
        ] }),
      clickElement: async () => { url = "https://www.youtube.com/results"; return { clicked: true, verified: true }; },
      clickLabel: async () => ({ clicked: true }),
      typeElement: async () => ({ typed: true, verified: true }),
      narrate: async () => {},
    };
    const out = await step.clickSearchStepByStep(adapter);
    expect(out.ok).toBe(true);
    expect(out.message).toContain("results page loaded");
  });
});

describe("persistent retry + own tab", () => {
  it("extension works in own Kelik tab group, user tabs untouched", () => {
    const bg = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
    expect(bg).toContain('title: "Kelik", color: "orange"');
    expect(bg).toContain("useCurrentTab");
    const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));
    expect(manifest.permissions).toContain("tabGroups");
    expect(manifest.version).toBe("1.6.13");
  });
  it("decision loop retries varied strategies instead of early fail", async () => {
    let calls = 0;
    const adapter = { settleMs: 1,
      snapshot: async () => ({ url: "https://www.youtube.com/", title: "YouTube", text: "Search", elements: [] }),
      scroll: async () => ({}), reload: async () => ({}), narrate: async () => {} };
    const run = { settle: async () => adapter.snapshot(), snapshot: async () => adapter.snapshot(),
      decide: async () => {}, narrate: async () => {}, verify: async () => {},
      click: async () => ({ clicked: true }), type: async () => ({ typed: true, verified: true }) };
    const decide = () => (++calls < 4
      ? { type: "fail", reason: "not yet", message: "not yet" }
      : { type: "done", message: "done verified" });
    const out = await step.runDecisionLoop(run, adapter, decide, { maxSteps: 60 });
    expect(out.ok).toBe(true);
    expect(calls).toBeGreaterThan(3);
  });
});

import { createVoiceSession, handleVoiceUtterance } from "../src/agent/voice-interface.js";
describe("conversation context", () => {
  it("facebook email -> secure card -> allow/open continue same task", () => {
    let turn = handleVoiceUtterance(createVoiceSession(), "open facebook login and add email misterali164@gmail.com");
    expect(turn.reply).toContain("secure card");
    expect(turn.reply).not.toContain("never type passwords");
    expect(turn.session.taskContext?.site).toBe("facebook");
    expect(turn.session.taskContext?.account).toBe("misterali164@gmail.com");
    turn = handleVoiceUtterance(turn.session, "give secure card");
    expect(turn.reply).toContain("secure card");
    expect(turn.reply).toContain("facebook");
    turn = handleVoiceUtterance(turn.session, "open");
    expect(turn.readyToRun).toBe(true);
    expect(turn.reply).not.toMatch(/next update|won't work/i);
  });
  it("open gmail opens Gmail in Chrome, not marketing fail and not a forced sign-in", () => {
    const plan = parseVoiceIntent("open gmail");
    expect(plan.kind).toBe("open-website");
    expect(plan.destination).toBe("chrome");
    expect(String(plan.target)).toContain("mail.google.com");
    const signIn = parseVoiceIntent("sign in to gmail");
    expect(signIn.kind).toBe("fill-form");
    expect(signIn.destination).toBe("chrome");
    expect(signIn.target).toContain("googleSignIn");
  });
});
