import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { parseVoiceIntent, planFromMini } from "../src/agent/voice-interface.js";
import { classifyAction } from "../src/agent/permissions.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs");
const { cleanUserAgent } = require("../desktop/browser-ua.cjs");
const fs = require("node:fs");

function deps(seen: string[]) {
  return {
    platform: "linux",
    home: "/tmp",
    browserPage: {
      ensureOpen: async () => ({ open: true, url: "https://www.google.com/search?q=Any%20problems%20there" }),
      clickText: async (t: string) => { seen.push(t); return t === "sign in"; },
      clickVideo: async () => false,
      clickFirstResult: async () => true,
    },
  };
}

describe("Zain browser failures 2026-12-15", () => {
  it("click sign in routes to mouse, never credentials permission", () => {
    for (const cmd of ["click sign in \\", "click sign in", "click sign in button in kelik browser"]) {
      const plan = parseVoiceIntent(cmd);
      expect(plan.kind).toBe("mouse");
      expect(plan.scope).toBe("pc.mouse");
    }
    expect(classifyAction("click sign in").scope).toBe("pc.mouse");
    expect(classifyAction("use my saved logins").scope).toBe("credentials.use");
  });

  it("click in kelik browser asks what, clicks nothing", async () => {
    const seen: string[] = [];
    const r = await executePlan({ kind: "mouse", request: "click in kelik browser", target: "click in kelik browser" }, deps(seen));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("What should I click");
    expect(seen).toEqual([]);
  });

  it("click sign in button in kelik browser clicks Sign in", async () => {
    const seen: string[] = [];
    const r = await executePlan(
      { kind: "mouse", request: "click sign in button in kelik browser", target: "click sign in button in kelik browser" },
      deps(seen),
    );
    expect(r.ok).toBe(true);
    expect(seen[0]).toBe("sign in");
  });

  it("not-found stays honest", async () => {
    const seen: string[] = [];
    const r = await executePlan({ kind: "mouse", request: "click banana button in kelik browser", target: "banana" }, deps(seen));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("Nothing was clicked");
  });

  it("create account opens that service signup, never youtube guess", () => {
    const fb = parseVoiceIntent("create facebook account");
    // Step-by-step registration: home page + Sign up click,
    // never a direct signup URL.
    expect(fb.kind).toBe("register-account");
    expect(fb.target).toContain("facebook.com/");
    expect(fb.target).not.toContain("r.php");
    expect(parseVoiceIntent("create gmail account").target).toContain("google.com/");
    expect(parseVoiceIntent("create gmail account").target).not.toContain("signup");
    expect(parseVoiceIntent("sign up for instagram").target).toContain("instagram.com/");
    expect(parseVoiceIntent("sign up for instagram").target).not.toContain("emailsignup");
    const unknown = parseVoiceIntent("create account");
    expect(unknown.target ?? "").not.toContain("youtube");
    expect(unknown.summary).toContain("Which service");
    expect(planFromMini("create facebook account", "open_website", {})).toBeNull();
  });

  it("no model/provider names user-facing", () => {
    const server = fs.readFileSync(new URL("../desktop/server.cjs", import.meta.url), "utf8");
    const voice = fs.readFileSync(new URL("../src/agent/voice-interface.ts", import.meta.url), "utf8");
    expect(server).not.toContain("Brain: ${agent.brain}");
    expect(voice).not.toContain("Brain: ");
    expect(voice).not.toContain("m.provider+");
  });

  it("browser UA has no Electron/app tokens", () => {
    const ua = cleanUserAgent("Mozilla/5.0 Chrome/130.0 Safari/537.36 Kelik/3.20.47 Electron/33.0");
    expect(ua).not.toMatch(/Electron|Kelik/);
    expect(ua).toContain("Chrome/130.0");
  });
});

import { parseVoiceIntent as parse2, isEverydayCommand, voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { answerFromWeb, ambiguousNameQuestion } from "../src/agent/web-answer.js";

describe("Zain secure card + who-is 2026-12-15", () => {
  it("exact who sequence: clarify, biography question, clarify again, search suffix", async () => {
    expect(parse2("who is zain").summary).toContain("Which Zain");
    expect(parse2("who is imran khan").kind).toBe("question");
    expect(parse2("who is zain").summary).toContain("Which Zain");
    expect(parse2("who is imran khan search").kind).toBe("question");
    expect(isEverydayCommand("who is imran khan")).toBe(true);
    expect(ambiguousNameQuestion("who is zain")).toContain("many people named Zain");
    const web = await answerFromWeb("who is imran khan search", {
      fetchImpl: async (url: string) => ({
        ok: url.includes("wikipedia.org/api/rest_v1"),
        status: 200,
        text: async () => "",
        json: async () => ({ extract: "Imran Khan is a Pakistani politician and former cricketer.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Imran_Khan" } } }),
      }),
    });
    expect(web.answer).toContain("former cricketer");
    expect(web.answer).toContain("Source: Wikipedia");
  });

  it("secure card: bottom-left, OK fills password, Enter, clears, no internal logs", () => {
    const html = voiceInterfaceHtml("3.20.47");
    expect(html).toContain("OK — fill password");
    expect(html).toContain("/api/secure-password");
    expect(html).toContain('#card,#secureCard{display:none;position:fixed;left:16px;right:auto;'); // 3.20.53 bottom-left absolute until select
    expect(html).toContain('e.key==="Enter"');
    expect(html).toContain("secureOk");
    expect(html).toContain('var pw=i.value;i.value=""');
    expect(html).not.toContain("Doing: ");
    expect(html).not.toContain("Understood: ");
    expect(html).toContain('id="stepLog" aria-hidden="true" style="display:none;');
  });
});

describe("camera open fallback", () => {
  it("falls back to any camera, panel shows, clean error bubble", () => {
    const html = voiceInterfaceHtml("3.20.47");
    expect(html).toContain('facingMode:{ideal:"user"}');
    expect(html).toContain("gum({video:true,audio:false})");
    expect(html).toContain("Windows Settings, Privacy and security, Camera, allow Kelik");
  });
});
