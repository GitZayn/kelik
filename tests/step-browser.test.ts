/**
 * Step-by-step browser rule (Zain, 3.20.51): direct navigation
 * ONLY opens the named website's home page. After that the
 * cursor glides, clicks, types character by character, settles
 * and verifies — one visible step at a time. No direct
 * search/results/watch/compose/signup URLs in any plan.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  isShortcutUrl as tsIsShortcut, namedSiteUrl as tsNamedSiteUrl,
  validateBrowserAction, BROWSER_AGENT_RULES,
} from "../src/agent/browser-actions.js";
import { normalizeBrowserUrl } from "../src/agent/browser-page.js";
import { songPlan } from "../src/agent/desktop-features.js";
import { alternatePlanFor } from "../src/agent/learning.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const step = require("../desktop/step-browser.cjs");
const { executePlan } = require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");

const SHORTCUTS = [
  "https://www.youtube.com/results?search_query=pasoori",
  "https://www.youtube.com/watch?v=abc123",
  "https://youtu.be/abc123",
  "https://www.google.com/search?q=hotels",
  "https://www.bing.com/search?q=hotels",
  "https://mail.google.com/mail/u/0/#inbox?compose=new",
  "https://www.facebook.com/r.php",
  "https://accounts.google.com/signup",
];

function fakeAdapter(fake: ReturnType<typeof makeFakeStepPage>, extra: any = {}) {
  const narrated: string[] = [];
  return {
    narrated,
    adapter: {
      settleMs: 0,
      open: async (url: string) => { await fake.openExternal(url); return { ok: true }; },
      snapshot: async () => fake.page,
      clickElement: async (id: string) => fake.browserPage.clickElement(id),
      clickLabel: async (label: string) => fake.browserPage.clickText(label),
      typeElement: async (id: string, text: string, o: any) => fake.browserPage.typeElement(id, text, o),
      narrate: (t: string) => { narrated.push(t); },
      ...extra,
    },
  };
}
const actions = (steps: any[]) => steps.map((s) => s.action === "snapshot" ? "snapshot:" : `${s.action}:${s.target || s.url || ""}`);

describe("no direct-URL shortcuts in plans", () => {
  it("shortcut URLs are recognised and stripped to the named site home", () => {
    for (const u of SHORTCUTS) {
      expect(step.isShortcutUrl(u), u).toBe(true);
      expect(tsIsShortcut(u), u).toBe(true);
      expect(step.namedSiteUrl(u)).toMatch(/^https:\/\/[^/]+\/$/);
      expect(tsNamedSiteUrl(u)).toMatch(/^https:\/\/[^/]+\/$/);
    }
    expect(step.namedSiteUrl("youtube.com")).toBe("https://youtube.com/");
    expect(step.namedSiteUrl("best hotel")).toBeNull();
    expect(normalizeBrowserUrl("best hotel")).toBe("https://www.google.com/");
  });

  it("pure step plans contain only home-page opens, in order", () => {
    const plans = [
      step.songSteps("pasoori"), step.searchSteps("hotels"),
      step.gmailSteps({ to: "a@b.co" }), step.subscribeSteps(),
      step.registrationSteps("Facebook", "https://www.facebook.com/"),
    ];
    for (const plan of plans)
      for (const s of plan)
        if (s.url) expect(step.isShortcutUrl(s.url), s.url).toBe(false);
    expect(actions(step.songSteps("pasoori"))).toEqual([
      "open:https://www.youtube.com/", "snapshot:", "cursor+click:search box",
      "type:search box", "cursor+click:Search button", "snapshot:",
      "cursor+click:best matching video", "verify:video playing",
    ]);
    expect(step.songSteps("pasoori")[3].text).toBe("pasoori song");
    const gmail = actions(step.gmailSteps({ to: "a@b.co", subject: "Hi", body: "Hello" }));
    expect(gmail.indexOf("ask_user:draft approval"))
      .toBeLessThan(gmail.indexOf("cursor+click:Send"));
    expect(gmail).toEqual([
      "open:https://mail.google.com/", "snapshot:", "cursor+click:Compose",
      "cursor+click:To", "type:To", "cursor+click:Subject", "type:Subject",
      "cursor+click:message body", "type:message body",
      "ask_user:draft approval", "cursor+click:Send", "verify:sent confirmation",
    ]);
  });

  it("goto validation refuses shortcut/deep URLs, allows home pages", () => {
    for (const u of SHORTCUTS) expect(validateBrowserAction({ tool: "goto", url: u }).ok, u).toBe(false);
    expect(validateBrowserAction({ tool: "goto", url: "https://www.youtube.com/" }).ok).toBe(true);
    expect(BROWSER_AGENT_RULES).toContain("Step-by-step rule");
    expect(BROWSER_AGENT_RULES).toContain("character by character");
  });

  it("voice/desktop/learning plans never carry shortcut URLs", () => {
    expect(songPlan("play pasoori").url).toBe("https://www.youtube.com/");
    // No open-only downgrade alternate (learning label bug):
    // play-song alternates to a YouTube search step flow,
    // search-web has no alternate. Neither carries a URL.
    const alt = alternatePlanFor({ kind: "play-song", request: "x", target: "pasoori", summary: "" });
    expect(alt?.kind).toBe("search-web");
    expect(alt?.target).not.toMatch(/https?:\/\//);
    expect(alternatePlanFor({ kind: "search-web", request: "x", target: "pasoori", summary: "" })).toBeNull();
    const gmail = parseVoiceIntent("send email to zain@example.com subject Hello body How are you");
    expect(gmail.kind).toBe("gmail-compose");
    expect(JSON.parse(gmail.target!)).toEqual(
      { to: "zain@example.com", subject: "Hello", body: "How are you" });
    expect(gmail.summary).toContain("stop for your approval");
    const reg = parseVoiceIntent("facebook registration");
    expect(reg.kind).toBe("register-account");
    expect(JSON.parse(reg.target!).siteUrl).toBe("https://www.facebook.com/");
  });

  it("executor/bridge sources construct no shortcut URLs", () => {
    for (const f of ["desktop/execute.cjs", "desktop/extension-bridge.cjs",
      "src/agent/browser-page.ts", "src/agent/desktop-features.ts",
      "src/agent/learning.ts", "src/agent/voice-interface.ts"]) {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      expect(src, f).not.toMatch(/results\?search_query=\$\{|watch\?v=\$\{|google\.com\/search\?q=\$\{|compose=new|accounts\.google\.com\/signup|facebook\.com\/r\.php/);
    }
    const content = readFileSync(new URL("../extension/content.js", import.meta.url), "utf8");
    expect(content).toContain("charByChar: true");
    expect(content).toContain("window.__kelikEnsureCursor =");
    const finder = readFileSync(new URL("../desktop/click-finder.cjs", import.meta.url), "utf8");
    expect(finder).toContain("kelikTypeById");
    expect(finder).toContain("character by character");
  });
});

describe("song flow: cursor step by step, verified playing", () => {
  it("open YouTube -> search bar -> type -> Search -> best result -> playing", async () => {
    const fake = makeFakeStepPage();
    const { adapter, narrated } = fakeAdapter(fake);
    const r = await step.playSongStepByStep(adapter, "pasoori");
    expect(r.ok).toBe(true);
    expect(fake.opened).toEqual(["https://www.youtube.com/"]);
    // Decision loop: screen read (decision) before every act.
    const acts = actions(r.steps).filter((a: string) => !a.startsWith("decision"));
    expect(acts).toEqual([
      "open:https://www.youtube.com/", "snapshot:", "cursor+click:search box",
      "snapshot:", "type:search box", "snapshot:", "cursor+click:Search button", "snapshot:",
      "cursor+click:Pasoori - Ali Sethi x Shae Gill (Official Audio)",
      "snapshot:", "verify:video playing",
    ]);
    expect(r.decisions.length).toBeGreaterThanOrEqual(4);
    // Cursor moved on every click/type step; typing char-by-char.
    for (const s of r.steps.filter((x: any) => x.action.startsWith("cursor") || x.action === "type"))
      expect(s.cursorMoved, JSON.stringify(s)).toBe(true);
    expect(r.steps.find((s: any) => s.action === "type")).toMatchObject(
      { text: "pasoori song", charByChar: true, verified: true });
    expect(narrated[0]).toBe("Opening YouTube.");
    expect(narrated.join(" ")).toContain("search bar");
    expect(r.verification.verified).toBe(true);
  });

  it("no title match stops honestly, clicks no wrong video", async () => {
    const fake = makeFakeStepPage();
    const { adapter } = fakeAdapter(fake);
    const r = await step.playSongStepByStep(adapter, "tum hi ho");
    expect(r.ok).toBe(false);
    expect(r.message).toContain("genuinely blocked");
    expect(fake.commands.filter((c) => c.type === "click" && /Pasoori|Odnogo|Hotel/.test(String(c.label||"")))).toHaveLength(0); // retries, never wrong video
  });
});

describe("search / subscribe / registration flows", () => {
  it("google search typed in the search bar, results verified", async () => {
    const fake = makeFakeStepPage();
    const { adapter } = fakeAdapter(fake);
    const r = await step.searchStepByStep(adapter, "best hotel near me");
    expect(r.ok).toBe(true);
    expect(fake.opened).toEqual(["https://www.google.com/"]);
    expect(fake.commands).toContainEqual(
      expect.objectContaining({ type: "type", text: "best hotel near me" }));
  });

  it("subscribe clicks with cursor and verifies subscribed state", async () => {
    const fake = makeFakeStepPage();
    await fake.openExternal("https://www.youtube.com/");
    // Drive to the watch page through the song flow first.
    const { adapter } = fakeAdapter(fake);
    await step.playSongStepByStep(adapter, "pasoori");
    const r = await step.subscribeStepByStep(adapter);
    expect(r.ok).toBe(true);
    expect(actions(r.steps)).toContain("cursor+click:Subscribe");
    expect(r.steps.at(-1)).toMatchObject({ action: "verify", verified: true });
  });

  it("registration clicks Sign up, fills safe fields, stops at password", async () => {
    const fake = makeFakeStepPage();
    const { adapter } = fakeAdapter(fake);
    const r = await step.registrationStepByStep(adapter, {
      siteName: "Facebook", siteUrl: "https://www.facebook.com/",
      details: { email: "zain@example.com", name: "Zain" },
    });
    expect(r.ok).toBe(true);
    expect(r.stoppedBeforeSubmit).toBe(true);
    expect(fake.opened).toEqual(["https://www.facebook.com/"]);
    expect(actions(r.steps)).toContain("cursor+click:Sign up");
    expect(fake.commands).toContainEqual(
      expect.objectContaining({ type: "type", text: "zain@example.com" }));
    // Final Sign up submit was never clicked.
    expect(fake.commands.filter((c) => c.type === "click" && c.targetId === "e4")).toEqual([]);
    expect(r.message).toContain("password");
  });
});

describe("gmail flow: draft approval gate", () => {
  const draft = { to: "zain@example.com", subject: "Hello", body: "How are you?" };

  it("composes step by step and STOPS before Send without approval", async () => {
    const fake = makeFakeStepPage();
    const { adapter, narrated } = fakeAdapter(fake);
    const r = await step.gmailComposeStepByStep(adapter, draft);
    expect(r.ok).toBe(true);
    expect(r.stoppedBeforeSend).toBe(true);
    expect(r.askUser).toBe(true);
    expect(fake.opened).toEqual(["https://mail.google.com/"]);
    expect(actions(r.steps)).toEqual([
      "open:https://mail.google.com/", "snapshot:", "cursor+click:Compose",
      "snapshot:", "type:To", "snapshot:", "type:Subject", "snapshot:",
      "type:message body", "snapshot:", "ask_user:draft approval",
    ]);
    for (const s of r.steps.filter((x: any) => x.action === "type"))
      expect(s).toMatchObject({ cursorMoved: true, charByChar: true, verified: true });
    expect(narrated).toContain("Clicking Compose.");
    // Send (e4) never clicked.
    expect(fake.commands.filter((c) => c.type === "click" && c.targetId === "e4")).toEqual([]);
  });

  it("approval -> Send click -> sent toast verified", async () => {
    const fake = makeFakeStepPage();
    const { adapter } = fakeAdapter(fake, { askApproval: async () => true });
    const r = await step.gmailComposeStepByStep(adapter, draft);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Sent your email");
    expect(actions(r.steps).at(-2)).toBe("snapshot:");
    expect(actions(r.steps)).toContain("cursor+click:Send");
    expect(r.steps.at(-1)).toMatchObject({ action: "verify", target: "sent confirmation", verified: true });
  });

  it("declined approval keeps the draft, sends nothing", async () => {
    const fake = makeFakeStepPage();
    const { adapter } = fakeAdapter(fake, { askApproval: async () => false });
    const r = await step.gmailComposeStepByStep(adapter, draft);
    expect(r.stoppedBeforeSend).toBe(true);
    expect(fake.commands.filter((c) => c.type === "click" && c.targetId === "e4")).toEqual([]);
  });

  it("login page stops at ask_user, types no password", async () => {
    const fake = makeFakeStepPage({ gmailLogin: true });
    const { adapter } = fakeAdapter(fake);
    const r = await step.gmailComposeStepByStep(adapter, draft);
    expect(r.ok).toBe(false);
    expect(r.askUser).toBe(true);
    expect(r.message).toContain("sign in yourself");
    expect(fake.commands.filter((c) => c.type === "type")).toEqual([]);
  });
});

describe("executor + extension route the same step flows", () => {
  it("executePlan gmail-compose stops before Send; song opens home only", async () => {
    const fake = makeFakeStepPage();
    const deps = { platform: "linux", stepSettleMs: 0,
      openExternal: fake.openExternal, browserPage: fake.browserPage };
    const gmail = await executePlan(
      { kind: "gmail-compose", request: "send email to zain@example.com",
        target: JSON.stringify({ to: "zain@example.com", subject: "Hi", body: "Hello" }) }, deps);
    expect(gmail.ok).toBe(true);
    expect(gmail.stoppedBeforeSend).toBe(true);
    expect(fake.opened).toEqual(["https://mail.google.com/"]);
    const song = await executePlan(
      { kind: "play-song", request: "play pasoori", target: "pasoori" }, deps);
    expect(song.ok).toBe(true);
    expect(fake.opened).toEqual(["https://mail.google.com/", "https://www.youtube.com/"]);
  });

  it("extension bridge song/gmail in Chrome, no shortcut open-url", async () => {
    const fake = makeFakeStepPage();
    const bridge = createExtensionBridge({ sendCommand: async (cmd: any) => fake.extensionHandler(cmd) });
    try {
      const song = await bridge.routePlan(
        { kind: "play-song", request: "play pasoori in my chrome", target: "pasoori", destination: "chrome" },
        {}, { stepSettleMs: 0 });
      expect(song.ok).toBe(true);
      expect(song.message).toContain("in your Chrome");
      const gmail = await bridge.routePlan(
        { kind: "gmail-compose", request: "send email", destination: "chrome",
          target: JSON.stringify({ to: "zain@example.com", subject: "Hi", body: "Hello" }) },
        {}, { stepSettleMs: 0 });
      expect(gmail.ok).toBe(true);
      expect(gmail.stoppedBeforeSend).toBe(true);
      expect(fake.opened).toEqual(["https://www.youtube.com/", "https://mail.google.com/"]);
      // Direct shortcut open-url is refused by the bridge.
      const refused = await bridge.act({ type: "open-url", url: SHORTCUTS[0] });
      expect(refused.ok).toBe(true); // stripped to YouTube home, never results
      expect(fake.opened.at(-1)).toBe("https://www.youtube.com/");
    } finally { bridge.server.close(); }
  });
});
