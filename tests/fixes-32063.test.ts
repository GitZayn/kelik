import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultSettings, mergeSettingsSave, normalizeSettings } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";
import { studioCreateHtml } from "../src/agent/studio-create-page.js";
import { localApiGuard } from "../src/agent/local-api-guard.js";
import { LocalLoginStore } from "../src/agent/local-login.js";
import { moodMemory, readMood } from "../src/agent/emotion.js";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
import { createLeadsHandler } from "../src/agent/leads-search.js";
import { runLeadsResearch, parseLeadsCommand, emptyLeadsMemory } from "../src/agent/leads-research.js";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

describe("3.20.63 settings save never wipes absent fields", () => {
  const stored = () => {
    const s = defaultSettings();
    s.theme = "light";
    s.account = { name: "Zain", email: "z@example.co.uk", accountsUrl: "https://accounts.example.co.uk" };
    s.model = { provider: "google", name: "gemini", apiKey: "test-key-1234567890" };
    s.history = [{ at: 1, request: "hi", reply: "hello" }];
    s.learning.corrections = [{ heard: "a", meant: "b", at: 1 }];
    s.longMemory = { consent: true, retentionDays: 30, items: [{ id: "m1", kind: "fact", text: "likes tea", at: 1 }] } as never;
    s.connectors = { gmail: { connected: true, accessToken: "tok-123456" } } as never;
    return normalizeSettings(s);
  };

  it("partial save changes only what it carries", () => {
    const next = mergeSettingsSave(stored(), { voice: { rate: 1.2 } });
    expect(next.voice.rate).toBe(1.2);
    expect(next.theme).toBe("light");
    expect(next.account.accountsUrl).toBe("https://accounts.example.co.uk");
    expect(next.account.name).toBe("Zain");
    expect(next.model.apiKey).toBe("test-key-1234567890");
    expect(next.history).toHaveLength(1);
    expect(next.learning.corrections).toHaveLength(1);
    expect(next.longMemory.items).toHaveLength(1);
    expect(next.connectors.gmail?.accessToken).toBe("tok-123456");
  });

  it("present-but-blank clears, absent keeps; connectors are server-owned", () => {
    const next = mergeSettingsSave(stored(), {
      account: { name: "" },
      history: [],
      connectors: { gmail: { connected: false } },
    });
    expect(next.account.name).toBe("");
    expect(next.account.email).toBe("z@example.co.uk"); // absent field kept
    expect(next.history).toEqual([]);
    // A stale page save cannot disconnect/resurrect connectors.
    expect(next.connectors.gmail?.connected).toBe(true);
    expect(next.connectors.gmail?.accessToken).toBe("tok-123456");
  });

  it("desktop CJS merge mirrors the same rule", () => {
    const cur = JSON.parse(JSON.stringify(stored()));
    const next = serverMod.mergeApiKey(cur, { theme: "dark" });
    expect(next.theme).toBe("dark");
    expect(next.account.accountsUrl).toBe("https://accounts.example.co.uk");
    expect(next.history).toHaveLength(1);
    expect(next.connectors.gmail.accessToken).toBe("tok-123456");
  });

  it("settings page: accountsUrl round-trips, no save before load, select values kept", () => {
    const html = settingsHtml();
    expect(html).toContain("accountsUrl:(S&&S.account&&S.account.accountsUrl)");
    expect(html).toContain("Settings are still loading");
    expect(html).toContain('ensureOption("modelProvider"');
    expect(html).toContain('ensureOption("voiceName"');
  });
});

describe("3.20.63 studio-create mobile preview + working contact form", () => {
  const html = studioCreateHtml("test");
  it("mobile: form capped, preview keeps real height", () => {
    expect(html).toContain("#form{width:100%;max-width:none;flex:0 1 54%");
    expect(html).toContain("#previewWrap{flex:1 1 46%;min-height:220px}");
    expect(html).toContain("height:100dvh");
  });
  it("contact form composes a real enquiry, never onsubmit return false", () => {
    expect(html).not.toContain("onsubmit='return false'");
    expect(html).toContain("kelikContact(this)");
    expect(html).toContain("mailto:");
    expect(html).toContain("name=name required");
    expect(html).toContain("name=message required");
    expect(html).toContain("contactStatus");
    // Booking button never targets a switched-off contact section.
    expect(html).toContain("Call to book");
  });
  it("page script parses", () => {
    const script = html.match(/<script>([\s\S]*)<\/script>/)![1]!;
    expect(() => new Function(script)).not.toThrow();
  });
});

describe("3.20.63 local API origin/token guard + login lock auth", () => {
  const token = "tok123";
  const req = (headers: Record<string, string>, method = "POST", url = "/api/settings") =>
    ({ method, url, headers });

  it("blocks rebinding Host, foreign Origin, cross-site fetch", () => {
    expect(localApiGuard(req({ host: "evil.example" }), token).ok).toBe(false);
    expect(localApiGuard(req({ host: "127.0.0.1:4320", origin: "https://evil.example" }), token).ok).toBe(false);
    expect(localApiGuard(req({ host: "127.0.0.1:4320", "sec-fetch-site": "cross-site" }), token).ok).toBe(false);
    expect(localApiGuard(req({ host: "127.0.0.1:4320", referer: "https://evil.example/x" }), token).ok).toBe(false);
  });
  it("browser mutations need the local token cookie; own page has it", () => {
    const base = { host: "127.0.0.1:4320", origin: "http://127.0.0.1:4320" };
    expect(localApiGuard(req(base), token).ok).toBe(false);
    expect(localApiGuard(req({ ...base, cookie: `kelik_local_token=${token}` }), token).ok).toBe(true);
    expect(localApiGuard(req({ ...base, "x-kelik-token": token }), token).ok).toBe(true);
    // Non-browser local client (no browser headers): trusted boundary.
    expect(localApiGuard(req({ host: "127.0.0.1:4320" }), token).ok).toBe(true);
    // Reads from own origin need no token.
    expect(localApiGuard(req(base, "GET", "/api/settings"), token).ok).toBe(true);
  });

  it("desktop server: foreign Origin refused, lock needs a session", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-lock-"));
    const store = new LocalLoginStore(join(dir, "login.json"));
    const { token: session } = store.create({ username: "zain", password: "correct horse battery" });
    const voice = {
      voiceInterfaceHtml: () => "<html><body>Kelik</body></html>",
      createVoiceSession: () => ({}),
      handleVoiceUtterance: () => ({ session: {}, reply: "ok", needsPermission: false, readyToRun: false, plan: { kind: "x", request: "", summary: "" } }),
      answerVoicePermission: () => ({}),
      pendingPermissionCard: () => null,
    };
    const server = serverMod.createKelikDesktopServer(voice, "test", null, {
      login: { store, html: () => "<html>login</html>" },
    });
    const base: string = await serverMod.listenLocal(server);
    try {
      // Cross-site POST at the lock endpoint: refused by Origin.
      const evil = await fetch(base + "api/login/lock", {
        method: "POST",
        headers: { "content-type": "text/plain", origin: "https://evil.example" },
        body: JSON.stringify({ enabled: false }),
      });
      expect(evil.status).toBe(403);
      expect(store.status().lockEnabled).toBe(true);
      // Same-origin browser POST without the token cookie: refused.
      const noToken = await fetch(base + "api/login/lock", {
        method: "POST",
        headers: { "content-type": "application/json", origin: base.replace(/\/$/, "") },
        body: JSON.stringify({ enabled: false }),
      });
      expect(noToken.status).toBe(403);
      // Own page first (sets token cookie), still no local session: lock refused.
      const page = await fetch(base + "login");
      const cookie = (page.headers.get("set-cookie") || "").split(";")[0]!;
      expect(cookie).toContain("kelik_local_token=");
      const unauth = await fetch(base + "api/login/lock", {
        method: "POST",
        headers: { "content-type": "application/json", origin: base.replace(/\/$/, ""), cookie },
        body: JSON.stringify({ enabled: false }),
      });
      expect(unauth.status).toBe(401);
      expect(store.status().lockEnabled).toBe(true);
      // With a real local session it works.
      const ok = await fetch(base + "api/login/lock", {
        method: "POST",
        headers: {
          "content-type": "application/json", origin: base.replace(/\/$/, ""),
          cookie: `${cookie}; kelik_local_session=${encodeURIComponent(session)}`,
        },
        body: JSON.stringify({ enabled: false }),
      });
      expect(ok.status).toBe(200);
      expect(store.status().lockEnabled).toBe(false);
      // Unknown login route no longer falls through to a login attempt.
      const unknown = await fetch(base + "api/login/whatever", {
        method: "POST",
        headers: { "content-type": "application/json", origin: base.replace(/\/$/, ""), cookie },
        body: "{}",
      });
      expect(unknown.status).toBe(404);
    } finally { server.close(); }
  });
});

describe("3.20.63 emotion is not sticky", () => {
  it("recovery and negation clear the mood", () => {
    expect(readMood("ab theek hun").mood).toBe("neutral");
    expect(readMood("udaas nahi hun").mood).toBe("neutral");
    expect(readMood("I'm fine now").mood).toBe("neutral");
    const turns = [{ role: "user", text: "bohat udaas hun" }] as never;
    expect(moodMemory(turns, "ab theek hun, shukriya").mood).not.toBe("sad");
    expect(moodMemory(turns, "ab theek hun").mood).toBe("neutral");
  });
  it("mood fades after two neutral turns instead of lasting the chat", () => {
    const sad = [{ role: "user", text: "bohat pareshan hun" }] as never;
    expect(moodMemory(sad, "phir kya karun").mood).toBe("stressed");
    const later = [
      { role: "user", text: "bohat pareshan hun" },
      { role: "user", text: "youtube kholo" },
      { role: "user", text: "volume barhao" },
      { role: "user", text: "gaana chalao" },
    ] as never;
    expect(moodMemory(later, "aur batao").mood).toBe("neutral");
  });
  it("client mood expires and never overwrites saved voice rate/pitch", () => {
    const html = voiceInterfaceHtml("test");
    expect(html).toContain("kelikMoodAge");
    expect(html).toContain("moodRateMul");
    expect(html).not.toContain("voicePrefs.rate=pr[0]");
  });
});

describe("3.20.63 leads research is cancellable", () => {
  it("core: abort during live-check records nothing as given", async () => {
    const req = parseLeadsCommand("find me 4 driving school leads in Leeds")!;
    const controller = new AbortController();
    const { report, memory } = await runLeadsResearch(req, emptyLeadsMemory(), {
      search: async () => [{
        name: "Bright Wheels", town: "Leeds", phone: "07123 456789",
        websiteClass: "none" as const, whatsappEvidence: "own-social" as const,
      }],
      liveCheck: async (c) => { controller.abort(); return c; },
    }, Date.now(), {}, controller.signal);
    expect(report.cancelled).toBe(true);
    expect(report.leads).toEqual([]);
    expect(memory.records).toEqual([]);
  });

  it("handler: stop during search returns promptly, saves no memory file", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-leads-cancel-")), "kelik-leads.json");
    const controller = new AbortController();
    const handler = createLeadsHandler({
      memoryPath: file,
      // A search fetch that never answers and ignores the signal:
      // cancellation must still return instead of hanging.
      fetchImpl: () => new Promise(() => {}),
    });
    const run = handler("find me 4 driving school leads in Leeds", controller.signal);
    setTimeout(() => controller.abort(), 30);
    const reply = await run;
    expect(reply).toContain("rok di");
    expect(reply).toContain("no lead was marked given");
    expect(existsSync(file)).toBe(false);
  });

  it("handler: already-aborted signal does no work", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-leads-cancel-")), "kelik-leads.json");
    let fetched = false;
    const handler = createLeadsHandler({
      memoryPath: file,
      fetchImpl: async () => { fetched = true; throw new Error("no"); },
    });
    const controller = new AbortController();
    controller.abort();
    const reply = await handler("find me 4 driving school leads in Leeds", controller.signal);
    expect(reply).toContain("rok di");
    expect(fetched).toBe(false);
    expect(existsSync(file)).toBe(false);
  });
});
