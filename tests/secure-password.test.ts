import { describe, it, expect } from "vitest";
import { voiceInterfaceHtml } from "../src/agent/voice-interface.js";
// @ts-ignore CJS desktop modules
import secureMod from "../desktop/secure-password.cjs";
// @ts-ignore CJS desktop server
import serverMod from "../desktop/server.cjs";

describe("secure-card password fill (Zain 2026-12-16)", () => {
  it("page script fills password field, returns booleans only, submit only when asked", () => {
    const noSubmit = secureMod.buildSecurePasswordScript("test-pass-123", false);
    expect(noSubmit).toContain("input[type='password']");
    expect(noSubmit).toContain(",false,");
    expect(noSubmit).not.toContain("console.log");
    const submit = secureMod.buildSecurePasswordScript("test-pass-123", true);
    expect(submit).toContain(",true,");
    expect(submit).toContain("log ?in");
  });

  it("card is bottom-left absolute, OK fills, password cleared, never in chat bubble", () => {
    const html = voiceInterfaceHtml("test");
    expect(html).toContain("#card,#secureCard{display:none;position:fixed;left:16px;right:auto;");
    expect(html).toContain("OK — fill password");
    expect(html).toContain("/api/secure-password");
    expect(html).toContain("window.secureCardRequest");
    expect(html).toContain("scr.nonce");
    expect(html).not.toContain("window.secureSubmit");
    expect(html).not.toContain("Kelik never types or stores it");
    const script = html.split("<script>")[1].split("</script>")[0];
    expect(() => new Function(script)).not.toThrow();
  });

  it("server endpoint passes password only to filler, reply has no password, no chat record", async () => {
    const voice = {
      voiceInterfaceHtml: () => voiceInterfaceHtml("test"),
      createVoiceSession: () => ({}),
      handleVoiceUtterance: () => ({}),
      answerVoicePermission: () => ({}),
      pendingPermissionCard: () => null,
    };
    let seen: any = null;
    const server = serverMod.createKelikDesktopServer(voice, "test", null, {
      secureCards: secureMod.secureCards,
      fillSecurePassword: async (pw: string, binding: any) => {
        seen = { len: pw.length, submit: binding.submit,
          origin: binding.origin, destination: binding.destination };
        return { filled: true, submitted: false, found: true };
      },
    });
    const url: string = await serverMod.listenLocal(server);
    try {
      const card = secureMod.secureCards.issue({
        origin: "https://www.facebook.com", destination: "kelik-browser",
        submit: false, service: "facebook", authForm: "login" });
      const r = await (await fetch(url + "api/secure-password", {
        method: "POST", headers: { "content-type": "application/json" },
        // Client-sent submit/service must be ignored: binding wins.
        body: JSON.stringify({ password: "test-pass-123", nonce: card.nonce,
          submit: true, service: "google" }),
      })).json();
      expect(r.ok).toBe(true);
      expect(r.filled).toBe(true);
      expect(r.submitted).toBe(false);
      expect(JSON.stringify(r)).not.toContain("test-pass-123");
      expect(seen).toEqual({ len: 13, submit: false,
        origin: "https://www.facebook.com", destination: "kelik-browser" });
      // Replay of the same nonce fills nothing.
      const replay = await (await fetch(url + "api/secure-password", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "test-pass-123", nonce: card.nonce }),
      })).json();
      expect(replay.ok).toBe(false);
      expect(replay.filled).toBe(false);
    } finally { server.close(); }
  });
});
