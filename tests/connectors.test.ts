import { describe, expect, it } from "vitest";
import {
  CONNECTORS, connectorStatuses, startConnect, exchangeCode,
  parseConnectorCommand, connectorCommandReply, normalizeConnectors, markBrowserConnected,
} from "../src/agent/connectors.js";
import { defaultSettings, normalizeSettings, redactSettings, exportSettings, mergeSettingsSave } from "../src/agent/settings.js";
import { settingsHtml } from "../src/agent/settings-page.js";

describe("connectors framework", () => {
  it("registers Gmail, Calendar, Drive, YouTube, Facebook with fallback URLs", () => {
    expect(CONNECTORS.map((c) => c.id)).toEqual(["gmail", "calendar", "drive", "youtube", "facebook"]);
    for (const c of CONNECTORS) expect(c.fallbackUrl).toMatch(/^https:\/\//);
  });

  it("no OAuth client id = browser-connected flow opens Gmail, never fake OAuth", () => {
    const r = startConnect("gmail", { env: {}, redirectUri: "http://127.0.0.1/cb", state: "s" });
    expect(r.ok).toBe(true);
    if (r.ok && r.mode === "browser") {
      expect(r.openUrl).toBe("https://mail.google.com/");
      expect(r.reason).toContain("not switched on yet");
      expect(r.reason).toContain("never sees your password");
      expect(r.reason).toContain("browser-connected, not a direct account link");
    } else throw new Error("expected browser mode");
    const st = markBrowserConnected({}, "gmail");
    const status = connectorStatuses(st, {}).find((x) => x.id === "gmail")!;
    expect(status.connected).toBe(false);
    expect(status.browserConnected).toBe(true);
    expect(status.mode).toBe("browser");
    expect(status.statusLabel).toContain("Browser-connected");
    expect(normalizeConnectors(st).gmail?.mode).toBe("browser");
  });

  it("builds a real OAuth auth URL when a client id is configured", () => {
    const r = startConnect("calendar", {
      env: { KELIK_GOOGLE_CLIENT_ID: "abc.apps.googleusercontent.com" },
      redirectUri: "http://127.0.0.1/api/connectors/callback", state: "xyz", codeChallenge: "chal",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.authUrl).toContain("accounts.google.com/o/oauth2/v2/auth");
      expect(r.authUrl).toContain("calendar.readonly");
      expect(r.authUrl).toContain("code_challenge=chal");
      expect(r.authUrl).toContain("state=xyz");
    }
    const fb = startConnect("facebook", {
      env: { KELIK_FACEBOOK_CLIENT_ID: "123" }, redirectUri: "http://127.0.0.1/cb", state: "s",
    });
    expect(fb.ok && fb.authUrl).toContain("facebook.com");
  });

  it("exchanges a code for tokens and fails honestly without config", async () => {
    await expect(exchangeCode("gmail", { env: {}, code: "c", redirectUri: "http://127.0.0.1/cb" }))
      .rejects.toThrow(/not configured/);
    const state = await exchangeCode("gmail", {
      env: { KELIK_GOOGLE_CLIENT_ID: "id" }, code: "c", redirectUri: "http://127.0.0.1/cb",
      fetchFn: (async () => ({ ok: true, json: async () => ({ access_token: "tok123456", refresh_token: "ref123456", expires_in: 3600 }) })) as any,
    });
    expect(state.connected).toBe(true);
    expect(state.accessToken).toBe("tok123456");
  });

  it("statuses never expose tokens; settings redact + backup strip them", () => {
    const s = defaultSettings();
    s.connectors = { gmail: { connected: true, accountLabel: "a@b.com", accessToken: "secret-token-123", refreshToken: "secret-refresh-123" } };
    const statuses = connectorStatuses(s.connectors, {});
    expect(statuses.find((x) => x.id === "gmail")?.connected).toBe(true);
    expect(JSON.stringify(statuses)).not.toContain("secret");
    expect(JSON.stringify(redactSettings(s))).not.toContain("secret");
    expect(exportSettings(s)).not.toContain("secret");
    // Page save without tokens keeps stored tokens; disconnect clears.
    const merged = mergeSettingsSave(normalizeSettings(s), { ...JSON.parse(JSON.stringify(redactSettings(s))) });
    expect(merged.connectors.gmail?.accessToken).toBe("secret-token-123");
    expect(normalizeConnectors({ gmail: { connected: false } }).gmail?.connected).toBe(false);
    expect(normalizeConnectors({ evil: { connected: true } })).toEqual({});
  });

  it("parses chat commands and replies honestly with browser fallback", () => {
    expect(parseConnectorCommand("connect gmail")).toEqual({ id: "gmail", action: "connect" });
    expect(parseConnectorCommand("youtube kholo")).toEqual({ id: "youtube", action: "open" });
    expect(parseConnectorCommand("disconnect facebook")).toEqual({ id: "facebook", action: "disconnect" });
    expect(parseConnectorCommand("play pasoori")).toBeNull();
    const r = connectorCommandReply({ id: "gmail", action: "connect" }, {}, {});
    expect(r.reply).toContain("browser-connected");
    expect(r.openUrl).toBe("https://mail.google.com/");
    const open = connectorCommandReply({ id: "drive", action: "open" }, {}, {});
    expect(open.openUrl).toBe("https://drive.google.com/");
  });

  it("Settings page shows the Connectors section in English", () => {
    const html = settingsHtml();
    expect(html).toContain("<h2>Connectors</h2>");
    expect(html).toContain("/api/connectors");
    expect(html).toContain("never sees or types your password");
    expect(html).toContain("Open in browser");
    expect(html).toContain("t.openUrl");
    expect(html).toContain("browserConnected");
  });
});
