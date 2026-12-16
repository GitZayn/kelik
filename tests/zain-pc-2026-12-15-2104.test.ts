import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { parseVoiceIntent, planFromMini } from "../src/agent/voice-interface.js";
import { addScreenNote, appFromWindowTitle, formatScreenNote, isSensitiveTitle } from "../src/agent/learning.js";
import { defaultSettings, normalizeSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs");
const { buildClickScript, buildCursorOverlayScript, buildTypeInSearchScript } = require("../desktop/click-finder.cjs");
const { buildFillFormScript } = require("../desktop/form-filler.cjs");
const fs = require("node:fs");

// Zain's real 3.20.50 PC log, 2026-12-15 ~21:04 PKT.
describe("Zain PC failures 2026-12-15 21:04 — intent routing", () => {
  it("every reported phrase routes correctly", () => {
    const cases: [string, string, string?][] = [
      ["searh youtube", "open-website", "youtube.com"],
      ["search youtube", "open-website", "youtube.com"],
      ["click subscribe button", "mouse"],
      ["facebook registeration", "register-account", "facebook.com/"],
      ["facebook registration", "register-account", "facebook.com/"],
      ["type dhoom in search", "search-web", "dhoom"],
      ["click google play", "mouse"],
      ["click live", "mouse"],
      ["click any video", "mouse"],
      ["click subscribe", "mouse"],
      ["click youtube", "mouse"],
      ["click sign in", "mouse"], // never use-login
      ["open in kelik browser", "open-browser"],
      ["close chrome", "close-app"],
      ["play a song", "play-song"],
    ];
    for (const [phrase, kind, targetPart] of cases) {
      const plan = parseVoiceIntent(phrase);
      expect(plan.kind, phrase).toBe(kind);
      if (targetPart) expect(String(plan.target), phrase).toContain(targetPart);
    }
    expect(parseVoiceIntent("type dhoom in search").target).toBe("dhoom");
    expect(parseVoiceIntent("open in kelik browser").summary).toContain("What should I open");
  });

  it("misheard/nonsense never fakes an action", () => {
    // "Best Chrome" closed Chrome; bare "Break." played a song;
    // "Shift mouse, hack" / "Next mouse" faked mouse done.
    for (const phrase of ["Best Chrome", "Break.", "Shift mouse, hack", "Next mouse"]) {
      const plan = parseVoiceIntent(phrase);
      expect(["close-app", "play-song", "mouse", "write-file"], phrase).not.toContain(plan.kind);
    }
    expect(planFromMini("Best Chrome", "close_app", { app: "chrome" })).toBeNull();
    expect(planFromMini("close chrome", "close_app", { app: "chrome" })?.kind).toBe("close-app");
    expect(planFromMini("Break", "play_music", { song: "Break" })).toBeNull();
    expect(planFromMini("Next mouse", "mouse_control", {})).toBeNull();
    expect(planFromMini("facebook registeration", "write_file", {})).toBeNull();
  });

  it("fill-the-form phrases route to fill-form with dictated details", () => {
    expect(parseVoiceIntent("fill the form").kind).toBe("fill-form");
    expect(parseVoiceIntent(
      "the form in front of you says login to facebook write the details in it").kind).toBe("fill-form");
    expect(parseVoiceIntent("form bhar do").kind).toBe("fill-form");
    const dictated = parseVoiceIntent("fill the form, my name is Zain Ali, email zain@example.com");
    expect(dictated.kind).toBe("fill-form");
    expect(JSON.parse(String(dictated.target))).toMatchObject({ name: "Zain Ali", email: "zain@example.com" });
  });
});

describe("executor: verified clicks, nonsense mouse, type-in-search, fill-form", () => {
  const base = { platform: "linux", home: "/tmp" };

  it("clicked-but-unverified is not done; verified is done", async () => {
    const unverified = await executePlan(
      { kind: "mouse", request: "click subscribe", target: "click subscribe" },
      { ...base, browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://www.youtube.com/watch?v=x" }),
        clickText: async () => ({ clicked: true, verified: false, found: true }),
        clickVideo: async () => false,
      } });
    expect(unverified.ok).toBe(false);
    expect(unverified.message).toContain("did not change");

    const verified = await executePlan(
      { kind: "mouse", request: "click subscribe button", target: "click subscribe button" },
      { ...base, browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://www.youtube.com/watch?v=x" }),
        clickText: async (t: string) => ({ clicked: t === "subscribe", verified: t === "subscribe", found: true }),
        clickVideo: async () => false,
      } });
    expect(verified.ok).toBe(true);
  });

  it("nonsense mouse clicks nothing", async () => {
    const r = await executePlan(
      { kind: "mouse", request: "Next mouse", target: "Next mouse" },
      { ...base, browserPage: { clickText: async () => true } });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("what to do with the mouse");
  });

  it("type dhoom in search types into the page search box", async () => {
    const seen: string[] = [];
    const r = await executePlan(
      { kind: "search-web", request: "type dhoom in search", target: "dhoom" },
      { ...base, openExternal: async () => {},
        browserPage: {
          ensureOpen: async () => ({ open: true, url: "https://www.youtube.com/watch?v=x" }),
          typeInSearch: async (q: string) => { seen.push(q); return { typed: true, verified: true, found: true }; },
          snapshot: async () => ({ url: "https://www.youtube.com/results?search_query=dhoom", title: "dhoom", domFingerprint: "x" }),
        } });
    expect(seen).toEqual(["dhoom"]);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/dhoom|results/i); // typed in the page search box (seen), step by step
  });

  it("fill-form: email verified, password left for user; missing detail asked", async () => {
    const page = (result: any) => ({
      ensureOpen: async () => ({ open: true, url: "https://www.facebook.com/login" }),
      fillForm: async (details: any) => { expect(details.email).toBe("zain@example.com"); return result; },
    });
    const ok = await executePlan(
      { kind: "fill-form", request: "write the details in the form", target: "{}" },
      { ...base, formDetails: { name: "Zain", email: "zain@example.com" },
        browserPage: page({ fieldsFound: 2, filled: ["email"], missing: [], sensitive: ["password"] }) });
    expect(ok.ok).toBe(true);
    expect(ok.message).toContain("Filled your email");
    expect(ok.message).toContain("type your password in the secure card");
    expect(ok.message).toContain("never store it");

    const missing = await executePlan(
      { kind: "fill-form", request: "fill the form", target: "{}" },
      { ...base, formDetails: {},
        browserPage: { ensureOpen: async () => ({ open: true, url: "https://example.com" }),
          fillForm: async () => ({ fieldsFound: 2, filled: [], missing: ["email"], sensitive: ["password"] }) } });
    expect(missing.ok).toBe(false);
    expect(missing.message).toContain("don't have your email");
  });
});

describe("Learn from my screen: detailed notes, consent off by default", () => {
  it("notes carry app, action, result, screenshot; sensitive skipped", () => {
    expect(defaultSettings().screenLearning.enabled).toBe(false);
    expect(appFromWindowTitle("Video - YouTube - Google Chrome"))
      .toEqual({ app: "Chrome", page: "Video - YouTube" });
    let notes = addScreenNote([], "click subscribe", "Video - YouTube - Google Chrome",
      1000, { action: "mouse", ok: false, result: "not found" });
    notes = addScreenNote(notes, "Working in: Chat - Google Chrome", "Chat - Google Chrome",
      2000, { screenshot: true });
    expect(notes[0]).toMatchObject({ app: "Chrome", screenshot: true });
    expect(notes[1]).toMatchObject({ app: "Chrome", action: "mouse", ok: false });
    expect(formatScreenNote(notes[1]!)).toContain("Kelik: mouse — not done");
    expect(formatScreenNote(notes[0]!)).toContain("screenshot saved");
    expect(isSensitiveTitle("Log in to Facebook")).toBe(true);
    expect(addScreenNote([], "x", "Log in to Facebook")).toEqual([]);
    // New fields survive settings normalisation (save/load round-trip).
    const round = normalizeSettings({ screenLearning: { enabled: true, notes } });
    expect(round.screenLearning.enabled).toBe(true);
    expect(round.screenLearning.notes[1]).toMatchObject({ action: "mouse", ok: false, app: "Chrome" });
  });

  it("Settings shows ON state + last noted and toggle auto-saves", () => {
    const html = settingsHtml();
    expect(html).toContain('id="screenLearningStatus"');
    expect(html).toContain("Learn from my screen is ON");
    expect(html).toContain("Last noted:");
    expect(html).toContain('el("screenLearningEnabled").addEventListener("change"');
    const main = fs.readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
    expect(main).toContain("activeWindowTitle().then");
    expect(main).toContain("screenshot: screenshotSaved");
  });
});

// Real DOM (headless Chromium when available): cursor overlay,
// verified click, search typing, form fill with password rule.
const FORM = `<!doctype html><html><head><title>Log in</title></head><body>
<h1>Login to Facebook</h1>
<form id="f" onsubmit="window.__submitted=true;return false">
  <label>Email <input id="email" type="email" name="email" autocomplete="email" style="width:260px;height:34px"></label>
  <label>Password <input id="pass" type="password" name="pass" autocomplete="current-password" style="width:260px;height:34px"></label>
  <button type="submit" style="width:120px;height:36px">Log in</button>
</form>
<input type="search" name="search_query" placeholder="Search" style="width:300px;height:34px">
<button id="live" style="width:90px;height:34px" onclick="document.title='Live now'">Live</button>
<a href="https://play.google.com" onclick="document.title='Google Play';return false" style="display:inline-block;width:130px;height:34px">Google Play</a>
</body></html>`;

async function withPage(fn: (page: any) => Promise<void>) {
  let chromium: any;
  try { ({ chromium } = require("playwright-core")); } catch { return false; }
  let browser: any;
  try { browser = await chromium.launch({ headless: true }); } catch { return false; }
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
    await page.setContent(FORM);
    await fn(page);
    return true;
  } finally { await browser.close(); }
}

describe("real DOM: cursor, form fill, search, live/google-play clicks", () => {
  it("email filled+verified, password untouched+highlighted, cursor visible", async () => {
    const ran = await withPage(async (page) => {
      const r = await page.evaluate(buildFillFormScript({ name: "Zain", email: "zain@example.com" }));
      expect(r.filled).toContain("email");
      expect(r.sensitive).toContain("password");
      expect(r.cursorVisible).toBe(true);
      expect(await page.evaluate("document.getElementById('email').value")).toBe("zain@example.com");
      expect(await page.evaluate("document.getElementById('pass').value")).toBe("");
      expect(await page.evaluate("document.getElementById('pass').style.outline")).toContain("solid");
      const cursor = await page.evaluate(`(() => { const c = document.getElementById('kelik-cursor');
        const st = getComputedStyle(c); const r = c.getBoundingClientRect();
        return { parent: c.parentNode.tagName, display: st.display, z: st.zIndex,
          visible: r.width > 0 && r.left < innerWidth && r.top < innerHeight }; })()`);
      expect(cursor.parent).toBe("HTML");
      expect(cursor.display).toBe("block");
      expect(cursor.visible).toBe(true);
    });
    if (!ran) return;
  }, 30000);

  it("cursor overlay re-injects after navigation (new document)", async () => {
    const ran = await withPage(async (page) => {
      await page.evaluate(buildCursorOverlayScript({ x: 200, y: 150 }, "Kelik"));
      expect(await page.evaluate("!!document.getElementById('kelik-cursor')")).toBe(true);
      // Navigation wipes the document; main.cjs re-injects on
      // did-navigate/did-finish-load — simulate that re-inject.
      await page.setContent("<!doctype html><title>Next</title><p>next page</p>");
      expect(await page.evaluate("!!document.getElementById('kelik-cursor')")).toBe(false);
      const r = await page.evaluate(buildCursorOverlayScript({ x: 200, y: 150 }, "Kelik"));
      expect(r.visible).toBe(true);
      const seen = await page.evaluate(`(() => { const c = document.getElementById('kelik-cursor');
        const st = getComputedStyle(c); return st.display !== 'none' && c.parentNode.tagName === 'HTML'; })()`);
      expect(seen).toBe(true);
      const main = fs.readFileSync(new URL("../desktop/main.cjs", import.meta.url), "utf8");
      expect(main).toContain("injectCursorOverlay(guest)");
      expect(main).toContain('guest.on("did-finish-load"');
    });
    if (!ran) return;
  }, 30000);

  it("type in search verifies box value; click live / google play verify", async () => {
    const ran = await withPage(async (page) => {
      const typed = await page.evaluate(buildTypeInSearchScript("dhoom"));
      expect(typed.verified).toBe(true);
      expect(await page.evaluate("document.querySelector('input[type=search]').value")).toBe("dhoom");
      const live = await page.evaluate(buildClickScript("live"));
      expect(live.clicked).toBe(true);
      expect(live.verified).toBe(true);
      const play = await page.evaluate(buildClickScript("google play"));
      expect(play.clicked).toBe(true);
      expect(play.verified).toBe(true);
    });
    if (!ran) return;
  }, 30000);
});

import {
  addCommandNote, applyLearned, isJunkHeard, learnCorrection, learningSummary,
  parseCorrection, repeatedFailureAdvice, routineSteps,
  type CommandNote, type ScreenNote,
} from "../src/agent/learning.js";
import { createVoiceSession, handleVoiceUtterance } from "../src/agent/voice-interface.js";

describe("learning feedback loop — notes change behaviour (Zain 21:05)", () => {
  const fail = (heard: string, kind: string): CommandNote =>
    ({ at: Date.now(), heard, understood: kind, result: "not done", ok: false });

  it("not-done twice -> ask/alternate route, not same failure", () => {
    // Subscribe is deterministic/idempotent: never blocked by
    // advice (Zain PC 2026-12-16). Generic clicks still ask.
    expect(repeatedFailureAdvice(
      [fail("click subscribe", "mouse"), fail("click subscribe", "mouse")],
      "click subscribe", "mouse")).toBeNull();
    const history = [fail("click checkout", "mouse"), fail("click checkout", "mouse")];
    const advice = repeatedFailureAdvice(history, "click checkout", "mouse");
    expect(advice?.count).toBe(2);
    expect(advice?.advice).toContain("won't repeat it blindly");
    expect(advice?.advice).toContain("Which website");
    // Once is not enough; junk never triggers.
    expect(repeatedFailureAdvice([history[0]!], "click checkout", "mouse")).toBeNull();
    expect(repeatedFailureAdvice([fail("Next mouse", "mouse"), fail("Next mouse", "mouse")], "Next mouse", "mouse")).toBeNull();
  });

  it("server: second failure asks instead of executing a third blind try", async () => {
    const { createKelikDesktopServer } = require("../desktop/server.cjs");
    const voice = await import("../src/agent/voice-interface.js");
    const history = [fail("click checkout", "mouse"), fail("click checkout", "mouse")];
    let executions = 0;
    const server = createKelikDesktopServer(voice, "test",
      async () => { executions += 1; return { ok: false, message: "not found" }; },
      { repeatedFailure: (heard: string, plan: any) =>
          repeatedFailureAdvice(history, heard, plan.kind)?.advice ?? null });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const port = (server.address() as { port: number }).port;
      const res = await (await fetch(`http://127.0.0.1:${port}/api/voice`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "click checkout" }),
      })).json() as any;
      expect(executions).toBe(0);
      expect(res.execution.ok).toBe(false);
      expect(res.reply).toContain("Which website");
    } finally { server.close(); }
  });

  it("correction stored + applied, incl. nahi ye wala", () => {
    expect(parseCorrection("nahi, ye wala subscribe button")).toBe("click subscribe button");
    let session = createVoiceSession();
    let turn = handleVoiceUtterance(session, "click subscribe");
    session = turn.session;
    turn = handleVoiceUtterance(session, "nahi, ye wala subscribe button");
    session = turn.session;
    expect(turn.learnedCorrection).toEqual({ heard: "click subscribe", meant: "click subscribe button" });
    expect(turn.plan.kind).toBe("mouse");
    const list = learnCorrection([], "open diary", "open notepad");
    expect(applyLearned("open diary", list)).toBe("open notepad");
  });

  it("routine replay steps from yesterday's notes, failures excluded", () => {
    const y = Date.now() - 24 * 60 * 60 * 1000;
    const notes: ScreenNote[] = [
      { at: y, text: "open chrome", action: "open-app", ok: true },
      { at: y + 60000, text: "click subscribe", action: "mouse", ok: false },
      { at: y + 120000, text: "play pasoori", action: "play-song", ok: true },
    ];
    const r = routineSteps(notes);
    expect(r.fromYesterday).toBe(true);
    expect(r.steps).toEqual(["open chrome", "play pasoori"]);
  });

  it("junk phrases are not counted as learned; honest summary", () => {
    expect(isJunkHeard("Next mouse")).toBe(true);
    expect(isJunkHeard("Shift mouse, hack")).toBe(true);
    expect(isJunkHeard("click subscribe")).toBe(false);
    let history: CommandNote[] = [];
    history = addCommandNote(history, { heard: "Next mouse", understood: "mouse", result: "done", ok: false });
    expect(history).toHaveLength(0); // junk failure does not grow the list
    const y = Date.now() - 24 * 60 * 60 * 1000;
    const summary = learningSummary({
      corrections: learnCorrection([], "open diary", "open notepad"),
      history: [
        { at: y, heard: "Next mouse", understood: "mouse", result: "done", ok: true },
        { at: y, heard: "open chrome", understood: "open-app", result: "done", ok: true },
        { at: y, heard: "open chrome", understood: "open-app", result: "done", ok: true },
      ],
      notes: [
        { at: y, text: "open chrome", windowTitle: "YouTube - Google Chrome", app: "Chrome", action: "open-app", ok: true },
        { at: y + 60000, text: "play pasoori", windowTitle: "YouTube - Google Chrome", app: "Chrome", action: "play-song", ok: true },
      ],
    });
    expect(summary.notes).toBe(5);
    expect(summary.learned).toBe(2); // 1 correction + 1 routine, junk excluded
    expect(summary.frequentApps).toContain("Chrome");
    expect(summary.frequentPhrases).toContain("open chrome");
    expect(summary.plainEnglish.join(" ")).toContain("Correction:");
    expect(summary.plainEnglish.join(" ")).toContain("Routine");
    const settings = settingsHtml();
    expect(settings).toContain('id="learnedSummary"');
    expect(settings).toContain("notes on this PC");
    expect(settings).toContain("Notes alone are not learning");
  });
});
