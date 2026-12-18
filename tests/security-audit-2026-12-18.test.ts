import { describe, it, expect } from "vitest";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import http from "node:http";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const serverMod = req("../desktop/server.cjs");
const workflow = req("../desktop/workflow.cjs");
const pcMouse = req("../desktop/pc-mouse.cjs");
const guardrails = req("../desktop/guardrails.cjs");
const autoUpdate = req("../desktop/auto-update.cjs");
const { createExtensionBridge } = req("../desktop/extension-bridge.cjs");

describe("security audit 2026-12-18 critical fixes", () => {
  it("local API guard: exact origin incl. port, same-site blocked", () => {
    const token = "tok123";
    const r = (headers: any, method = "POST", url = "/api/settings") =>
      serverMod.localApiGuard({ method, url, headers }, token);
    const own = { host: "127.0.0.1:4320", origin: "http://127.0.0.1:4320",
      cookie: `kelik_local_token=${token}` };
    expect(r(own).ok).toBe(true);
    // Another local port: cookie would ride along (cookies
    // ignore ports, same-site) — must be refused.
    expect(r({ ...own, origin: "http://127.0.0.1:9999" }).ok).toBe(false);
    expect(r({ ...own, origin: undefined,
      referer: "http://127.0.0.1:9999/x" }).ok).toBe(false);
    expect(r({ host: "127.0.0.1:4320", "sec-fetch-site": "same-site" },
      "GET", "/api/keys").ok).toBe(false);
    expect(r({ host: "127.0.0.1:4320", "sec-fetch-site": "cross-site" },
      "GET", "/api/keys").ok).toBe(false);
    expect(r({ host: "evil.example", origin: "http://evil.example" }).ok).toBe(false);
  });

  it("read-only command gate: no file/clipboard/subexpression reads", () => {
    for (const cmd of ["ipconfig", "ipconfig /all", "dir", "whoami",
      "Get-PSDrive", "Get-Volume", "Get-NetAdapter",
      "Get-CimInstance Win32_VideoController", "git status",
      "dxdiag /t report.txt", "netsh wlan show interfaces",
      "fsutil volume diskfree C:\\", "echo hello"])
      expect(workflow.commandGate(cmd).required, cmd).toBe(false);
    for (const cmd of [
      "Get-Content C:\\Users\\x\\.kelik\\api-keys.json",
      "Get-Clipboard", "Get-ChildItem -Recurse C:\\Users",
      "Get-ItemProperty HKLM:\\Software", "cat ~/.ssh/id_rsa",
      "type C:\\secret.txt", "echo (Get-Content C:\\secret.txt)",
      "echo $env:USERPROFILE", "echo hi; calc", "dir /s C:\\",
      "git diff --output=x.txt", "git log --ext-diff",
      "dxdiag /t C:\\Windows\\evil.txt", "wmic process get commandline",
      "tasklist /v", "Get-Credential",
    ]) {
      expect(workflow.commandGate(cmd).required, cmd).toBe(true);
      expect(pcMouse.commandGate(cmd).required, cmd).toBe(true);
    }
  });

  it("guardrails ordinary command: no chaining/subexpression/unknown app", () => {
    for (const c of ["start chrome", "chrome.exe", "ipconfig",
      "echo hello", "dir C:\\"])
      expect(guardrails.isOrdinaryCommand(c), c).toBe(true);
    for (const c of ["echo hi; calc", "ipconfig; Start-Process calc",
      "echo (Get-Content secret.txt)", "start eviltool",
      "open eviltool", "Get-ChildItem -Recurse C:\\", "del file.txt"])
      expect(guardrails.isOrdinaryCommand(c), c).toBe(false);
  });

  it("auto-update: traversal asset name and no-digest installer refused", async () => {
    const rel = (name: string, digest = "") => ({ tag_name: "v9.9.9",
      assets: [{ name, size: 3, digest,
        browser_download_url:
          "https://github.com/GitZayn/kelik/releases/download/v9.9.9/x.exe" }] });
    expect(autoUpdate.pickAsset(rel("../../evil.exe"), "win32", "x64")).toBeNull();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-upd-sec-"));
    const updater = autoUpdate.createAutoUpdater({
      currentVersion: "1.0.0", platform: "win32", arch: "x64",
      downloadDir: path.join(dir, "updates"),
      stateFile: path.join(dir, "state.json"), autoDownload: false,
      fetchImpl: async (url: string) => String(url).includes("api.github.com")
        ? { ok: true, status: 200, json: async () => rel("Kelik-Setup-9.9.9.exe") }
        : { ok: true, status: 200, headers: { get: () => "3" },
            arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer },
    });
    await updater.check();
    const dl = await updater.download();
    expect(dl.ok).toBe(false);
    expect(dl.error).toContain("checksum");
    expect(updater.status().downloaded).toBeNull();
    expect((await updater.install(true)).ok).toBe(false);
  });

  it("extension bridge: website Origin / rebinding Host cannot reach /pair", async () => {
    const bridge = createExtensionBridge({});
    const port = 47699;
    expect(await bridge.listen(port)).toBe(true);
    const post = (headers: any) => new Promise<number>((resolve) => {
      const r = http.request({ host: "127.0.0.1", port, path: "/pair",
        method: "POST", headers: { "content-type": "application/json", ...headers } },
        (res) => { res.resume(); res.on("end", () => resolve(res.statusCode || 0)); });
      r.on("error", () => resolve(0));
      r.end(JSON.stringify({ code: "000000" }));
    });
    try {
      expect(await post({ origin: "https://evil.example" })).toBe(403);
      expect(await post({ host: "evil.example" })).toBe(403);
      // Extension origin reaches the code check (403 = wrong code,
      // no pairing active) — not the origin block; both are 403,
      // so assert via a started pairing code instead below.
      bridge.startPairing();
      expect(await post({ origin: "chrome-extension://abc" })).toBe(403);
    } finally { bridge.server.close(); }
  });

  it("API key cannot self-approve; chat key cannot run actions", async () => {
    process.env.KELIK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-api-sec-"));
    delete req.cache[req.resolve("../desktop/api-keys.cjs")];
    const apiKeys = req("../desktop/api-keys.cjs");
    const tasksKey = apiKeys.create({ scopes: ["tasks"] }).key;
    const chatKey = apiKeys.create({ scopes: ["chat"] }).key;
    let pending = true;
    const voice = {
      voiceInterfaceHtml: () => "<html>Kelik</html>",
      createVoiceSession: () => pending
        ? { pending: { kind: "delete-file", scope: "pc",
            summary: "Delete secret.txt", target: "secret.txt" } }
        : {},
      pendingPermissionCard: () => "Delete secret.txt?",
      handleVoiceUtterance: (session: any) => ({ session, reply: "Opening.",
        plan: { kind: "open-app", target: "Chrome", summary: "Open Chrome" },
        needsPermission: false, readyToRun: true }),
      answerVoicePermission: () => { throw new Error("must not approve"); },
    };
    let ran = 0;
    const srv = serverMod.createKelikDesktopServer(voice, "0.0.0",
      async () => { ran++; return { ok: true, message: "ran" }; }, {});
    const url = await serverMod.listenLocal(srv);
    const post = async (route: string, key: string, body: any) => {
      const res = await fetch(url.replace(/\/$/, "") + route, {
        method: "POST",
        headers: { "content-type": "application/json",
          authorization: `Bearer ${key}` },
        body: JSON.stringify(body) });
      return res.json();
    };
    try {
      const approve = await post("/v1/tasks", tasksKey,
        { text: "yes", chatId: "chat-1" });
      expect(approve.needsPermission).toBe(true);
      expect(ran).toBe(0);
      pending = false;
      const chat = await post("/v1/chat", chatKey, { text: "blorp zzqq" });
      expect(chat.reply).toContain("chat-only");
      expect(ran).toBe(0);
    } finally { srv.close(); }
  });
});
