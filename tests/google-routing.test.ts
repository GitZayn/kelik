import { describe, it, expect, afterEach } from "vitest";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS desktop modules
import googleRouting from "../desktop/google-routing.cjs";
// @ts-expect-error plain CJS desktop modules
import bridgePkg from "../desktop/extension-bridge.cjs";
// @ts-expect-error plain CJS desktop modules
import stepBrowser from "../desktop/step-browser.cjs";
// @ts-expect-error plain CJS desktop modules
import executePkg from "../desktop/execute.cjs";

const root = join(__dirname, "..");
let bridges: any[] = [];
afterEach(() => { for (const b of bridges) b.server.close(); bridges = []; });

describe("Google sign-in routing (Zain 2026-12-16)", () => {
  it("detects Google/Gmail/Drive/Calendar login need, not plain search", () => {
    const need = googleRouting.detectGoogleSignInNeed({
      kind: "fill-form",
      request: "open Google sign in add email misterali164@gmail.com",
      target: "{}",
    });
    expect(need.service.id).toBe("google");
    expect(need.email).toBe("misterali164@gmail.com");
    expect(need.reason).toBe("sign-in");
    expect(googleRouting.detectGoogleSignInNeed({
      kind: "open-website", request: "open gmail", target: "https://mail.google.com",
    }).service.id).toBe("gmail");
    expect(googleRouting.detectGoogleSignInNeed({
      kind: "open-website", request: "open google drive", target: "https://drive.google.com",
    }).service.id).toBe("drive");
    expect(googleRouting.detectGoogleSignInNeed({
      kind: "search-web", request: "google best hotel near me", target: "best hotel",
    })).toBeNull();
    expect(googleRouting.detectGoogleSignInNeed({
      kind: "fill-form", request: "open facebook and add this email in login box dont add password a@b.com",
      target: "{}",
    })).toBeNull();
  });

  it("voice plan routes Google sign-in to Chrome destination", () => {
    const plan = parseVoiceIntent("open Google sign in add email misterali164@gmail.com");
    expect(plan.kind).toBe("fill-form");
    expect(plan.destination).toBe("chrome");
    expect(JSON.parse(plan.target || "{}")).toMatchObject({
      googleSignIn: true, service: "google", email: "misterali164@gmail.com",
    });
    expect(plan.summary).toContain("your own Chrome");
    const gmail = parseVoiceIntent("open gmail");
    expect(gmail.destination).toBe("chrome");
  });

  it("executor last gate: unpaired Google sign-in = pairing card, Kelik Browser never opened", async () => {
    let opened = "";
    const r = await executePkg.executePlan(
      { kind: "fill-form", request: "open Google sign in add email a@b.com",
        target: JSON.stringify({ googleSignIn: true, service: "google", email: "a@b.com" }),
        destination: "chrome" },
      { extensionConnected: false,
        openExternal: async (url: string) => { opened = url; },
        browserPage: { fillForm: async () => ({ fieldsFound: 1, filled: ["email"] }) } },
    );
    expect(r.ok).toBe(false);
    expect(r.pairingCard).toBe(true);
    expect(r.message).toContain("Make pairing code");
    expect(opened).toBe("");
  });

  it("step flow in user Chrome: Sign in click, email typed, Next, secure card asked", async () => {
    const pages = [
      { url: "https://www.google.com/", title: "Google", text: "Sign in",
        elements: [{ id: "e1", role: "link", name: "Sign in", tag: "a" }] },
      { url: "https://accounts.google.com/signin", title: "Sign in", text: "Email or phone",
        elements: [
          { id: "e1", role: "textbox", name: "Email or phone", tag: "input", type: "email" },
          { id: "e2", role: "button", name: "Next", tag: "button" },
        ] },
      { url: "https://accounts.google.com/signin", title: "Welcome", text: "Enter your password",
        elements: [{ id: "e1", role: "textbox", name: "Enter your password", tag: "input", type: "password" }] },
    ];
    let i = 0;
    const clicks: string[] = [];
    const adapter = {
      settleMs: 1,
      open: async () => ({ ok: true }),
      snapshot: async () => pages[Math.min(i, pages.length - 1)],
      clickElement: async (_id: string, label: string) => {
        clicks.push(label); i += 1;
        return { clicked: true, verified: true, cursorMoved: true };
      },
      clickLabel: async (label: string) => {
        clicks.push(label); i += 1;
        return { clicked: true, verified: true, cursorMoved: true };
      },
      typeElement: async () => ({ typed: true, verified: true, cursorMoved: true, charByChar: true }),
      typeLabel: async () => ({ typed: true, verified: true, cursorMoved: true, charByChar: true }),
    };
    const r = await stepBrowser.googleSignInStepByStep(adapter, {
      serviceName: "Google", homeUrl: "https://www.google.com/", email: "a@b.com",
    });
    expect(clicks).toEqual(["Sign in", "Next"]);
    expect(r.secureCard).toBe(true);
    expect(r.sensitive).toEqual(["password"]);
    expect(r.message).toContain("secure card");
    expect(r.message).toContain("your Chrome");
  });

  it("bridge routePlan google-sign-in + secure password booleans only", async () => {
    const sent: any[] = [];
    let page = { url: "https://accounts.google.com/", title: "Welcome",
      text: "Enter your password", fingerprint: "1",
      elements: [{ id: "e1", role: "textbox", name: "Enter your password", tag: "input", type: "password" }] };
    const bridge = bridgePkg.createExtensionBridge({
      sendCommand: async (cmd: any) => {
        sent.push(cmd.type);
        if (cmd.type === "open-url") return { ok: true };
        if (cmd.type === "read-page") return { ok: true, page };
        if (cmd.type === "secure-password")
          return { ok: true, filled: true, submitted: cmd.submit, found: true };
        return { ok: true };
      },
    });
    bridges.push(bridge);
    const r = await bridge.routePlan(
      { kind: "fill-form", request: "open Google sign in add email a@b.com",
        target: JSON.stringify({ googleSignIn: true, service: "google", email: "a@b.com" }) },
      {},
    );
    expect(r.secureCard).toBe(true);
    const pw = await bridge.fillSecurePassword("dummy-wrong-pass", true);
    expect(pw.filled).toBe(true);
    expect(pw.submitted).toBe(true);
    expect(JSON.stringify(pw)).not.toContain("dummy-wrong-pass");
    expect(sent).toContain("secure-password");
    page = page; // silence lint-style unused reassignment concerns
  });
});

describe("Chrome pairing persistence (Zain: sahi sy connect hojae)", () => {
  it("pairing survives bridge restart via persisted store + backup", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kelik-pair-"));
    const store = join(dir, "pairing.json");
    const b1 = bridgePkg.createExtensionBridge({ storePath: store });
    bridges.push(b1);
    await new Promise<void>((res) => b1.server.listen(0, "127.0.0.1", res));
    const port = b1.server.address().port;
    const pair = await fetch(`http://127.0.0.1:${port}/pair`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: b1.startPairing().code }),
    }).then((r) => r.json());
    expect(pair.ok).toBe(true);
    expect(b1.status().state).toBe("connected");
    b1.server.close();
    // Restart: new bridge, same store — paired, no new code.
    const b2 = bridgePkg.createExtensionBridge({ storePath: store });
    bridges.push(b2);
    expect(b2.status().paired).toBe(true);
    expect(b2.status().state).toBe("paired-offline");
    expect(b2.status().statusLabel).toContain("pairing is saved");
    const repair = await b2.repair();
    expect(repair.message).toContain("reconnects by itself");
    b2.server.close();
  });

  it("extension auto-reconnects: alarms keepalive, repair state, popup repair", () => {
    const bg = readFileSync(join(root, "extension/background.js"), "utf8");
    expect(bg).toContain("kelik-keepalive");
    expect(bg).toContain("chrome.alarms");
    expect(bg).toContain("kelikNeedsRepair");
    expect(bg).toContain("kelik-reconnect");
    expect(bg).toContain("chrome.storage.local");
    const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8"));
    expect(manifest.permissions).toContain("alarms");
    expect(manifest.permissions).toContain("storage");
    const popup = readFileSync(join(root, "extension/popup.html"), "utf8");
    expect(popup).toContain("Reconnect / Repair connection");
    expect(popup).toContain("reconnects by itself");
    const content = readFileSync(join(root, "extension/content.js"), "utf8");
    expect(content).toContain('"secure-password"');
    expect(content).toContain('"captcha-checkbox"');
  });

  it("Settings shows repair + clear status; connectors honest about OAuth", async () => {
    const { settingsHtml } = await import("../src/agent/settings-page.js");
    const html = settingsHtml("test");
    expect(html).toContain("Repair connection");
    expect(html).toContain("/api/extension/repair");
    expect(html).toContain("reconnects by itself");
    expect(html).toContain("Google sign-in (Gmail, Drive, Calendar) always goes to your Chrome");
    const { startConnect } = await import("../src/agent/connectors.js");
    const r = startConnect("gmail", { env: {}, redirectUri: "http://127.0.0.1/cb", state: "x" });
    expect(r.ok && r.mode).toBe("browser");
    if (r.ok && r.mode === "browser") expect(r.reason).toContain("not switched on yet");
  });
});
