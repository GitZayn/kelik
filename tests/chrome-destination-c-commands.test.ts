import { describe, expect, it, afterEach } from "vitest";
import { createRequire } from "node:module";
import { parseVoiceIntent, planFromMini, chromeDestination } from "../src/agent/voice-interface.js";
import { correctHeardCommand } from "../src/agent/heard.js";
import { makeFakeStepPage } from "./helpers/step-page.js";

const require = createRequire(import.meta.url);
const { executePlan, chromeFallbackNote } = require("../desktop/execute.cjs");
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");

// Zain PC 2026-12-15, C not-done commands + the Chrome rule:
// "kisi bhi message main chrome ka nam lo to sirf chrome kholta
// hai" — a Chrome mention is the destination, never the action.
describe("C commands route to the real action", () => {
  it("every C phrase", () => {
    const cases: [string, string, string?][] = [
      ["searh youtube", "open-website", "youtube.com"],
      ["click subscribe button", "mouse", "subscribe"],
      ["click subscribe", "mouse", "subscribe"],
      ["subscribe", "mouse", "click subscribe"],
      ["subscribe karo", "mouse", "click subscribe"],
      ["click sign in", "mouse", "sign in"], // click, never use-login
      ["click any video", "mouse", "any video"],
      ["click live", "mouse", "live"],
      ["click google play", "mouse", "google play"],
      ["click youtube", "mouse", "youtube"],
      ["facebook registeration", "register-account", "facebook.com/"],
      ["type dhoom in search", "search-web", "dhoom"],
      ["open in kelik browser", "open-browser"],
    ];
    for (const [phrase, kind, targetPart] of cases) {
      const plan = parseVoiceIntent(phrase);
      expect(plan.kind, phrase).toBe(kind);
      if (targetPart) expect(String(plan.target).toLowerCase(), phrase).toContain(targetPart);
    }
    expect(parseVoiceIntent("click sign in").kind).not.toBe("use-login");
    expect(parseVoiceIntent("open in kelik browser").summary).toContain("What should I open");
    expect(parseVoiceIntent("open in kelik browser").destination).toBe("kelik-browser");
    expect(correctHeardCommand("searh youtube")).toBe("search YouTube");
    expect(correctHeardCommand("facebook registeration")).toBe("facebook registration");
  });

  it("executor clicks the named label for C phrases", async () => {
    const labels: string[] = [];
    const page = {
      ensureOpen: async () => ({ open: true, url: "https://www.youtube.com/watch?v=x" }),
      clickText: async (t: string) => { labels.push(t); return { clicked: true, verified: true, found: true }; },
      clickVideo: async () => { labels.push("video"); return { clicked: true, verified: true, found: true }; },
    };
    for (const phrase of ["click subscribe button", "subscribe", "click sign in",
      "click live", "click google play", "click youtube", "click any video"]) {
      const plan = parseVoiceIntent(phrase);
      const r = await executePlan(plan, { platform: "linux", home: "/tmp", browserPage: page });
      expect(r.ok, phrase).toBe(true);
    }
    expect(labels).toEqual(["subscribe", "subscribe", "sign in", "live", "google play", "youtube", "video"]);
  });
});

describe("Chrome mention = destination, not action", () => {
  it("other action in the message wins, Chrome is destination", () => {
    const form = parseVoiceIntent("mere chrome pe form fill karo");
    expect(form.kind).toBe("fill-form");
    expect(form.destination).toBe("chrome");

    const song = parseVoiceIntent("play a song in my chrome");
    expect(song.kind).toBe("play-song");
    expect(song.destination).toBe("chrome");
    expect(String(song.target)).not.toContain("chrome");

    const yt = parseVoiceIntent("chrome mein youtube search karo");
    expect(yt.kind).toBe("open-website");
    expect(String(yt.target)).toContain("youtube.com");
    expect(yt.destination).toBe("chrome");

    for (const [phrase, kind] of [
      ["youtube search karo chrome mein", "open-website"],
      ["mere chrome mein youtube kholo", "open-website"],
      ["open youtube in my chrome", "open-website"],
      ["chrome mein dhoom search karo", "search-web"],
      ["search dhoom in chrome", "search-web"],
      ["play pasoori in chrome", "play-song"],
      ["form fill karo chrome mein", "fill-form"],
      ["click sign in in my chrome", "mouse"],
      ["chrome mein sign in click karo", "mouse"],
    ] as [string, string][]) {
      const plan = parseVoiceIntent(phrase);
      expect(plan.kind, phrase).toBe(kind);
      expect(plan.destination, phrase).toBe("chrome");
    }
    expect(parseVoiceIntent("search dhoom in chrome").target).toBe("dhoom");
    expect(parseVoiceIntent("play pasoori in chrome").target).toBe("Pasoori");
    expect(chromeDestination("mere chrome pe form fill karo")).toBe(true);
    expect(chromeDestination("open chrome")).toBe(false);
  });

  it("only an explicit whole command opens/closes Chrome", () => {
    for (const phrase of ["open chrome", "chrome kholo", "google chrome kholo"]) {
      const plan = parseVoiceIntent(phrase);
      expect(plan.kind, phrase).toBe("open-app");
      expect(String(plan.target).toLowerCase(), phrase).toBe("chrome");
      expect(plan.destination, phrase).toBeUndefined();
    }
    expect(parseVoiceIntent("close chrome").kind).toBe("close-app");
    expect(parseVoiceIntent("chrome band karo").kind).toBe("close-app");
  });

  it("discussion/question mentioning Chrome never opens it", () => {
    for (const phrase of [
      "chrome slow hai kya karun", "why is chrome slow", "chrome kya hai",
      "mere chrome mein history kaise delete karte hain", "i use chrome for work",
    ]) {
      const plan = parseVoiceIntent(phrase);
      expect(["open-app", "close-app", "mouse", "play-song"], phrase).not.toContain(plan.kind);
    }
    expect(parseVoiceIntent("i use chrome for work").request).toContain("work");
    // Mini guessing open_app(chrome) is refused without an
    // explicit open word / when another action is present.
    expect(planFromMini("why is chrome slow", "open_app", { app: "chrome" })).toBeNull();
    expect(planFromMini("play a song in my chrome", "open_app", { app: "chrome" })).toBeNull();
    expect(planFromMini("mere chrome pe form fill karo", "open_app", { app: "chrome" })).toBeNull();
    expect(planFromMini("open chrome", "open_app", { app: "chrome" })?.kind).toBe("open-app");
  });

  it("executor last gate: open-Chrome plan with another action runs that action", async () => {
    const filled: any[] = [];
    const r = await executePlan(
      { kind: "open-app", request: "mere chrome pe form fill karo", target: "chrome", destination: "chrome" },
      { platform: "linux", home: "/tmp", formDetails: { email: "zain@example.com" },
        browserPage: {
          ensureOpen: async () => ({ open: true, url: "https://example.com/login" }),
          fillForm: async (d: any) => { filled.push(d); return { fieldsFound: 2, filled: ["email"], missing: [], sensitive: ["password"] }; },
        } });
    expect(r.ok).toBe(true);
    expect(filled[0].email).toBe("zain@example.com");
    // Honest note: done in Kelik Browser, not his Chrome.
    expect(r.message).toContain("Kelik Browser");
    expect(r.message).toContain("Chrome");

    const labels: string[] = [];
    const click = await executePlan(parseVoiceIntent("click sign in in my chrome"),
      { platform: "linux", home: "/tmp", browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://www.youtube.com" }),
        clickText: async (t: string) => { labels.push(t); return { clicked: true, verified: true, found: true }; },
      } });
    expect(labels).toEqual(["sign in"]);
    expect(click.ok).toBe(true);
    expect(click.message).toContain("not your Chrome");

    const urduClick = await executePlan(parseVoiceIntent("chrome mein sign in click karo"),
      { platform: "linux", home: "/tmp", browserPage: {
        ensureOpen: async () => ({ open: true, url: "https://www.youtube.com" }),
        clickText: async (t: string) => { labels.push(t); return { clicked: true, verified: true, found: true }; },
      } });
    expect(labels).toEqual(["sign in", "sign in"]);
    expect(urduClick.ok).toBe(true);
    expect(chromeFallbackNote({ kind: "open-app", request: "open chrome" })).toBe("");
  });
});

// Extension route: the action happens in the user's Chrome.
let bridges: any[] = [];
afterEach(() => { for (const b of bridges) b.server.close(); bridges = []; });

async function fakeChrome(handler: (cmd: any) => any, options: any = {}) {
  const bridge = createExtensionBridge(options);
  bridges.push(bridge);
  await new Promise<void>((resolve) => bridge.server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${bridge.server.address().port}`;
  const pair = await fetch(`${base}/pair`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: bridge.startPairing().code }),
  }).then((r) => r.json());
  expect(pair.ok).toBe(true);
  const auth = { authorization: `Bearer ${pair.token}`, "content-type": "application/json" };
  let stopped = false;
  (async () => {
    while (!stopped) {
      try {
        const next = await fetch(`${base}/next`, { headers: auth }).then((r) => r.json());
        if (next.id && next.command) {
          const result = handler(next.command);
          await fetch(`${base}/result`, { method: "POST", headers: auth, body: JSON.stringify({ id: next.id, result }) });
        }
      } catch { break; }
    }
  })();
  return { bridge, stop: () => { stopped = true; } };
}

describe("extension: Chrome-destination actions run in user's Chrome", () => {
  it("form fill, song, youtube search, subscribe click, type-in-search — all step by step", async () => {
    const fake = makeFakeStepPage();
    const { bridge, stop } = await fakeChrome(fake.extensionHandler);

    const form = await bridge.routePlan(parseVoiceIntent("mere chrome pe form fill karo"), { email: "zain@example.com" });
    expect(form.ok).toBe(true);
    expect(form.message).toContain("Chrome");
    expect(fake.commands.find((c) => c.type === "fill-form")?.details.email).toBe("zain@example.com");

    // Song: YouTube home opened, search typed + clicked,
    // result clicked — never a results/watch URL navigation.
    const song = await bridge.routePlan(parseVoiceIntent("play pasoori in my chrome"), {}, { stepSettleMs: 0 });
    expect(song.ok).toBe(true);
    expect(song.message).toContain("in your Chrome");
    expect(fake.opened).toEqual(["https://www.youtube.com/"]);
    expect(fake.commands).toContainEqual(expect.objectContaining({ type: "type", text: expect.stringMatching(/pasoori song/i) }));

    const yt = await bridge.routePlan(parseVoiceIntent("chrome mein youtube search karo"));
    expect(yt.ok).toBe(true);
    expect(fake.opened).toContain("https://www.youtube.com/");

    const sub = await bridge.routePlan(parseVoiceIntent("click subscribe in my chrome"), {}, { stepSettleMs: 0 });
    expect(sub.ok).toBe(true);

    const typed = await bridge.routePlan(parseVoiceIntent("type dhoom in search"), {}, { stepSettleMs: 0 });
    expect(typed.ok).toBe(true);
    expect(fake.commands).toContainEqual(expect.objectContaining({ type: "type", text: "dhoom" }));
    expect(fake.opened.some((u) => /results|watch|search\?/.test(u))).toBe(false);

    // Explicit Kelik Browser never routes to Chrome.
    expect(await bridge.routePlan(parseVoiceIntent("open in kelik browser"))).toBeNull();
    stop();
  }, 30000);
});
