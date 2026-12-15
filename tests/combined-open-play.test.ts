/**
 * Combined open+play routing (real Kelik app test 2026-12-15):
 * "Open YouTube and play Odnogo song" routed to open-website
 * only, Kelik falsely said the page was open, want anything
 * else — song never played. Roman Urdu routed to play-song
 * but target was polluted: "YouTube kholo aur Odnogo".
 * Fix: combined = full step-by-step play flow, clean target;
 * pure open stays open-website; executor/extension last gates
 * reroute open-only plans carrying a play clause.
 */
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  cleanSearchQuery, parseCombinedPlayQuery, parseCombinedSiteAction,
  parseVoiceIntent, planFromMini,
} from "../src/agent/voice-interface.js";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const { executePlan, cleanQuery, combinedPlayQuery } =
  require("../desktop/execute.cjs");

describe("combined open+play routing (EN + Roman Urdu)", () => {
  it.each([
    ["Open YouTube and play Odnogo song", "Odnogo"],
    ["open youtube and play pasoori", "pasoori"],
    ["Open YouTube and search Odnogo song", "Odnogo"],
    ["YouTube kholo aur Odnogo song chalao", "Odnogo"],
    ["youtube kholo aur pasoori lagao", "pasoori"],
    ["youtube kholo aur odnogo song search karo", "odnogo"],
    ["kholo youtube aur pasoori chalao", "pasoori"],
  ])("%s -> play-song %s", (cmd, target) => {
    const p = parseVoiceIntent(cmd);
    expect(p.kind).toBe("play-song");
    expect(p.target?.toLowerCase()).toBe(target.toLowerCase());
    expect(parseCombinedPlayQuery(cmd)?.toLowerCase())
      .toBe(target.toLowerCase());
    expect(combinedPlayQuery(cmd)?.toLowerCase())
      .toBe(target.toLowerCase());
  });

  it("query cleaning strips the open clause, keeps the song", () => {
    expect(cleanSearchQuery("Open YouTube and play Odnogo song"))
      .toBe("Odnogo");
    expect(cleanSearchQuery("YouTube kholo aur Odnogo song chalao"))
      .toBe("Odnogo");
    expect(cleanQuery("YouTube kholo aur Odnogo song chalao"))
      .toBe("Odnogo");
    expect(cleanQuery("Open YouTube and play Odnogo song"))
      .toBe("Odnogo");
  });

  it("search without a song noun stays a YouTube search, clean target", () => {
    const p = parseVoiceIntent("youtube kholo aur pasoori search karo");
    expect(p.kind).toBe("search-web");
    expect(p.target?.toLowerCase()).toBe("pasoori");
  });
});

describe("traps: pure open and discussion stay put", () => {
  it.each(["open YouTube", "YouTube kholo", "youtube kholo",
    "open youtube please"])(
    "%s -> open-website", (cmd) => {
      const p = parseVoiceIntent(cmd);
      expect(p.kind).toBe("open-website");
      expect(parseCombinedPlayQuery(cmd)).toBeNull();
    });

  it("how-to question about playing is not a play command", () => {
    expect(parseCombinedPlayQuery(
      "youtube par pasoori chalana kaise hai")).toBeNull();
    expect(parseVoiceIntent(
      "youtube par pasoori chalana kaise hai").kind)
      .not.toBe("play-song");
  });

  it("open + subscribe is not done by opening alone", () => {
    expect(parseVoiceIntent("open youtube and subscribe").kind)
      .not.toBe("open-website");
  });

  it("Mini open_website/open_app guesses cannot shrink combined to open-only", () => {
    const a = planFromMini("Open YouTube and play Odnogo song",
      "open_website", { url: "https://www.youtube.com" });
    expect(a?.kind).toBe("play-song");
    expect(a?.target).toBe("Odnogo");
    const b = planFromMini("YouTube kholo aur Odnogo song chalao",
      "open_app", { app: "youtube" });
    expect(b?.kind).toBe("play-song");
    expect(b?.target).toBe("Odnogo");
  });
});

describe("combined site+action generalises (har kaam, sirf YouTube nahi)", () => {
  it.each([
    ["Open Gmail and send email to ali@example.com subject Hello body Hi there", "gmail-compose"],
    ["Gmail kholo aur ali@example.com ko email bhejo", "gmail-compose"],
    ["Open Facebook and register", "register-account"],
    ["Facebook kholo aur account banao", "register-account"],
    ["Facebook kholo aur form bhar do", "fill-form"],
    ["Open Facebook and fill the form", "fill-form"],
    ["Open Google and search best hotel", "search-web"],
    ["Google kholo aur best hotel search karo", "search-web"],
    ["Open YouTube and subscribe", "mouse"],
    ["YouTube kholo aur subscribe karo", "mouse"],
    ["Open YouTube and click sign in", "mouse"],
    ["YouTube kholo aur sign in click karo", "mouse"],
    ["Open Facebook and click log in", "mouse"],
    ["Facebook kholo aur log in click karo", "mouse"],
    ["Open YouTube and type dhoom in search", "search-web"],
    ["YouTube kholo aur search mein dhoom likho", "search-web"],
    ["open youtube and scroll down", "mouse"],
    ["youtube kholo aur neeche scroll karo", "mouse"],
  ])("%s -> %s (never open-only)", (cmd, kind) => {
    expect(parseVoiceIntent(cmd).kind).toBe(kind);
  });

  it("targets are clean action labels/queries, no open clause", () => {
    expect(parseVoiceIntent("Open YouTube and click sign in").target)
      .toBe("click sign in");
    expect(parseVoiceIntent("YouTube kholo aur sign in click karo").target)
      .toBe("click sign in");
    expect(parseVoiceIntent("Open YouTube and type dhoom in search").target)
      .toBe("dhoom");
    expect(parseVoiceIntent("YouTube kholo aur search mein dhoom likho").target)
      .toBe("dhoom");
    expect(parseVoiceIntent("Open Google and search best hotel").target)
      .toContain("best hotel");
    expect(parseVoiceIntent("Google kholo aur best hotel search karo").target)
      .toContain("best hotel");
    expect(parseCombinedSiteAction("Open YouTube and subscribe"))
      .toEqual({ kind: "mouse", target: "click subscribe" });
  });

  it.each([
    ["open gmail", "https://mail.google.com"],
    ["Gmail kholo", "https://mail.google.com"],
    ["open google", "https://www.google.com"],
    ["Google kholo", "https://www.google.com"],
    ["open facebook", "https://www.facebook.com"],
    ["Facebook kholo", "https://www.facebook.com"],
  ])("pure %s stays open-website", (cmd, url) => {
    const p = parseVoiceIntent(cmd);
    expect(p.kind).toBe("open-website");
    expect(p.target).toBe(url);
  });

  it("executor gate reroutes open-only plans for any site/task", async () => {
    const { combinedActionPlan } = require("../desktop/execute.cjs");
    const cases: [string, string][] = [
      ["Open Facebook and register", "register-account"],
      ["Facebook kholo aur account banao", "register-account"],
      ["Open Gmail and send email to ali@example.com", "gmail-compose"],
      ["Gmail kholo aur email bhejo", "gmail-compose"],
      ["Open YouTube and subscribe", "mouse"],
      ["YouTube kholo aur sign in click karo", "mouse"],
      ["Open Google and search best hotel", "search-web"],
      ["Google kholo aur best hotel search karo", "search-web"],
      ["Facebook kholo aur form bhar do", "fill-form"],
    ];
    for (const [request, kind] of cases) {
      const plan = combinedActionPlan(
        { kind: "open-website", request, target: "https://example.com" });
      expect(plan?.kind, request).toBe(kind);
    }
    expect(combinedActionPlan(
      { kind: "open-website", request: "open YouTube",
        target: "https://www.youtube.com" })).toBeNull();
  });

  it("executor opens named site first, then clicks (no partial done)", async () => {
    const fake = makeFakeStepPage();
    const r = await executePlan(
      { kind: "mouse", request: "Open Facebook and click log in",
        target: "click log in", scope: "pc.mouse" },
      { browserPage: fake.browserPage, stepSettleMs: 0,
        openExternal: fake.openExternal });
    expect(fake.opened[0]).toContain("facebook.com");
    // Fake Facebook home has no Log in button: honest fail,
    // never "page open, want anything else".
    expect(r.ok).toBe(false);
    expect(r.message).not.toMatch(/want anything else/i);
  });
});

describe("executor last gate: open-only plan + play clause plays", () => {
  it("open-website plan with combined request runs play flow, not false done", async () => {
    const fake = makeFakeStepPage();
    const r = await executePlan(
      { kind: "open-website",
        request: "Open YouTube and play Odnogo song",
        target: "https://www.youtube.com", scope: "browser.use" },
      { browserPage: fake.browserPage, stepSettleMs: 0,
        openExternal: fake.openExternal });
    // Play flow attempted in the fake browser: YouTube home
    // opened, search typed — never "page is open" partial done.
    expect(fake.opened[0]).toContain("youtube.com");
    expect(JSON.stringify(fake.commands)).toContain("Odnogo");
    expect(r.message).not.toMatch(/want anything else/i);
  });

  it("pure open-website still just opens", async () => {
    const fake = makeFakeStepPage();
    const r = await executePlan(
      { kind: "open-website", request: "open YouTube",
        target: "https://www.youtube.com", scope: "browser.use" },
      { browserPage: fake.browserPage, stepSettleMs: 0,
        openExternal: fake.openExternal });
    expect(r.ok).toBe(true);
    expect(fake.opened[0]).toContain("youtube.com");
  });
});

describe("facebook email login-box (Zain PC 3.20.52 fail)", () => {
  it.each([
    "open facebook and add this email in login box dont add password misterali164@gmail.com",
    "open facebook and add email misterali164@gmail.com",
  ])("%s -> fill-form with email, never password", (cmd) => {
    const p = parseVoiceIntent(cmd);
    expect(p.kind).toBe("fill-form");
    expect(JSON.parse(p.target || "{}").email).toBe("misterali164@gmail.com");
  });
});

describe("google sign-in email then secure card (Zain 2026-12-16)", () => {
  it("routes fill-form with email", () => {
    const p = parseVoiceIntent(
      "open Google sign in add email misterali164@gmail.com");
    expect(p.kind).toBe("fill-form");
    expect(JSON.parse(p.target || "{}").email)
      .toBe("misterali164@gmail.com");
  });

  it("unpaired: pairing card, Kelik Browser Google sign-in never attempted", async () => {
    const clicks: string[] = [];
    let fills = 0;
    const browserPage = {
      ensureOpen: async () => ({ open: true }),
      clickText: async (want: string) => {
        clicks.push(want);
        return { clicked: true, verified: true, found: true };
      },
      fillForm: async () => {
        fills++;
        if (fills === 1) return { filled: [], missing: [],
          sensitive: [], fieldsFound: 0 };
        if (fills === 2) return { filled: ["email"], missing: [],
          sensitive: [], fieldsFound: 1, cursorVisible: true };
        return { filled: [], missing: [], sensitive: ["password"],
          fieldsFound: 1 };
      },
    };
    const r = await executePlan(
      { kind: "fill-form",
        request: "open Google sign in add email misterali164@gmail.com",
        target: JSON.stringify({ email: "misterali164@gmail.com" }),
        scope: "browser.use" },
      { browserPage, openExternal: async () => ({ ok: true }) });
    expect(clicks).toEqual([]);
    expect(r.ok).toBe(false);
    expect((r as any).pairingCard).toBe(true);
    expect(r.message).toContain("Make pairing code");
    expect(r.message).toContain("your own Chrome");
  }, 20000);
});

describe("google sign-in rejection + captcha honesty", () => {
  it("email domain does not hijack site; unpaired opens nothing", async () => {
    const opened: string[] = [];
    const browserPage = {
      ensureOpen: async () => ({ open: true }),
      clickText: async () => ({ clicked: true, verified: true, found: true }),
      fillForm: async () => ({ filled: ["email"], missing: [],
        sensitive: [], fieldsFound: 1 }),
      snapshot: async () => ({ title: "Couldn't sign you in",
        text: "This browser or app may not be secure.",
        url: "https://accounts.google.com/v3/signin/rejected" }),
    };
    const r = await executePlan(
      { kind: "fill-form",
        request: "open Google sign in add email misterali164@gmail.com",
        target: JSON.stringify({ email: "misterali164@gmail.com" }),
        scope: "browser.use" },
      { browserPage,
        openExternal: async (url: string) => { opened.push(url); return { ok: true }; } });
    expect(opened).toEqual([]);
    expect(r.ok).toBe(false);
    expect((r as any).pairingCard).toBe(true);
    expect(r.message).toContain("Google sign-in happens in your own Chrome");
  }, 20000);
});

describe("destination phrases never enter the search query (Zain 2026-12-16)", () => {
  const { cleanDestinationQuery, cleanCombinedQuery } =
    require("../desktop/extension-bridge.cjs");
  const { cleanSongQuery, songSteps } = require("../desktop/step-browser.cjs");
  it.each([
    "play pasoori in kelik browser",
    "play pasoori in the kelik browser",
    "play pasoori inside kelik browser",
    "play pasoori in chrome",
    "play pasoori in my chrome",
    "play pasoori on youtube",
    "pasoori chalao kelik browser mein",
    "kelik browser mein pasoori chalao",
    "chrome mein pasoori chalao",
    "youtube par pasoori chalao",
    "search pasoori in kelik browser",
  ])("%s -> pasoori everywhere", (cmd) => {
    expect(cleanSearchQuery(cmd).toLowerCase()).toBe("pasoori");
    expect(cleanQuery(cmd).toLowerCase()).toBe("pasoori");
    expect(cleanCombinedQuery(cmd).toLowerCase()).toBe("pasoori");
    expect(cleanSongQuery(cmd).toLowerCase()).toBe("pasoori");
    expect(cleanDestinationQuery(cmd).toLowerCase())
      .not.toMatch(/kelik browser|chrome|youtube/);
    const p = parseVoiceIntent(cmd);
    expect(p.target?.toLowerCase()).toBe("pasoori");
  });
  it("step plan types only the song", () => {
    const steps = songSteps("pasoori in kelik browser");
    expect(steps.find((s: any) => s.action === "type")?.text)
      .toBe("pasoori song");
  });
});
