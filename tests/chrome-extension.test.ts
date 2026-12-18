import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error plain CJS desktop module
import bridgePkg from "../desktop/extension-bridge.cjs";

const { createExtensionBridge } = bridgePkg as any;
const root = join(__dirname, "..");
let bridges: any[] = [];

async function startBridge() {
  const bridge = createExtensionBridge({});
  bridges.push(bridge);
  await new Promise<void>((resolve) => bridge.server.listen(0, "127.0.0.1", resolve));
  const port = bridge.server.address().port;
  return { bridge, base: `http://127.0.0.1:${port}` };
}
afterEach(() => { for (const b of bridges) b.server.close(); bridges = []; });

/** Fake extension: pairs, then answers commands from a script. */
async function fakeExtension(base: string, code: string, handler: (cmd: any) => any) {
  const pair = await fetch(`${base}/pair`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  }).then((r) => r.json());
  expect(pair.ok).toBe(true);
  const token = pair.token as string;
  const auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };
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
  return { token, auth, stop: () => { stopped = true; } };
}

describe("chrome extension bridge", () => {
  it("pairing: wrong code rejected, right code once only, token required after", async () => {
    const { bridge, base } = await startBridge();
    const { code } = bridge.startPairing();
    const wrong = await fetch(`${base}/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "999999" === code ? "000000" : "999999" }) });
    expect(wrong.status).toBe(403);
    const ext = await fakeExtension(base, code, () => ({ ok: true }));
    // Single use: same code cannot pair again.
    const again = await fetch(`${base}/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    expect(again.status).toBe(403);
    // No token / wrong token cannot poll commands.
    expect((await fetch(`${base}/next`)).status).toBe(401);
    expect((await fetch(`${base}/ping`, { headers: { authorization: "Bearer nope" } })).status).toBe(401);
    expect((await fetch(`${base}/ping`, { headers: ext.auth })).status).toBe(200);
    ext.stop();
  });

  it("click is claimed only when the page observably changes", async () => {
    const { bridge, base } = await startBridge();
    let page = { url: "https://example.com/", title: "Home", fingerprint: "1" };
    const ext = await fakeExtension(base, bridge.startPairing().code, (cmd) => {
      if (cmd.type === "read-page") return { ok: true, page };
      if (cmd.type === "click") { page = { url: "https://example.com/login", title: "Login", fingerprint: "2" }; return { ok: true, clicked: cmd.label }; }
      return { ok: true };
    });
    const r = await bridge.act({ type: "click", label: "sign in" });
    expect(r.ok).toBe(true);
    expect(r.verified).toBe(true);
    expect(r.message).toContain("Clicked sign in");
    ext.stop();
  });

  it("unchanged page after click is honest, never fake done", async () => {
    const { bridge, base } = await startBridge();
    const page = { url: "https://example.com/", title: "Home", fingerprint: "1" };
    const ext = await fakeExtension(base, bridge.startPairing().code, (cmd) =>
      cmd.type === "read-page" ? { ok: true, page } : { ok: true, clicked: cmd.label });
    const r = await bridge.act({ type: "click", label: "sign in" });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("couldn't confirm");
    ext.stop();
  });

  it("secret-field refusal and Stop pause pass through honestly", async () => {
    const { bridge, base } = await startBridge();
    const ext = await fakeExtension(base, bridge.startPairing().code, (cmd) =>
      cmd.type === "type"
        ? { ok: false, secret: true, error: "That is a password or code field, so Kelik never types there. Please type it yourself — Kelik waits." }
        : { ok: true });
    const r = await bridge.act({ type: "type", text: "hunter2", field: "password" });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("never types");
    await fetch(`${base}/pause`, { method: "POST", headers: ext.auth, body: JSON.stringify({ paused: true }) });
    const paused = await bridge.act({ type: "click", label: "sign in" });
    expect(paused.ok).toBe(false);
    expect(paused.message || paused.error).toContain("paused");
    ext.stop();
  });

  it("routePlan returns null when extension not connected (Kelik Browser fallback)", async () => {
    const { bridge } = await startBridge();
    expect(await bridge.routePlan({ kind: "open-website", target: "youtube.com", request: "open youtube" })).toBeNull();
  });

  it("manifest is MV3, local-only host, minimal permissions; content script refuses secrets", () => {
    const manifest = JSON.parse(readFileSync(join(root, "extension/manifest.json"), "utf8"));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.host_permissions).toEqual(["http://127.0.0.1:47653/*", "http://*/*", "https://*/*"]);
    expect(manifest.permissions.sort()).toEqual(["activeTab", "alarms", "debugger", "downloads", "scripting", "storage", "tabGroups", "tabs"]);
    expect(manifest.action.default_popup).toBe("popup.html");
    const content = readFileSync(join(root, "extension/content.js"), "utf8");
    expect(content).toContain("isSecretField");
    expect(content).toContain("never types there");
    expect(content).toContain("kelik-cursor");
    const popup = readFileSync(join(root, "extension/popup.html"), "utf8");
    expect(popup).toContain("Stop Kelik in Chrome");
    const background = readFileSync(join(root, "extension/background.js"), "utf8");
    expect(background).toContain("127.0.0.1:47653");
    expect(background).not.toMatch(/fetch\(\s*["'`]https?:\/\/(?!127\.0\.0\.1)/);
  });

  it("Settings shows Chrome extension pairing section", async () => {
    const { settingsHtml } = await import("../src/agent/settings-page.js");
    const html = settingsHtml("test");
    expect(html).toContain("Chrome extension");
    expect(html).toContain("Make pairing code");
    expect(html).toContain("/api/extension/pair-code");
  });
});
