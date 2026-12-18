import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const au = require("../desktop/auto-update.cjs");

const bytes = Buffer.from("fake-kelik-installer-bytes-for-test");
const sha = createHash("sha256").update(bytes).digest("hex");
function release() {
  return { tag_name: "v3.20.77", html_url: "https://github.com/GitZayn/kelik/releases/tag/v3.20.77",
    assets: [{ name: "Kelik-Setup-3.20.77.exe", size: bytes.length, digest: `sha256:${sha}`,
      browser_download_url: "https://github.com/GitZayn/kelik/releases/download/v3.20.77/Kelik-Setup-3.20.77.exe" }] };
}
function fakeFetch() {
  return async (url: string) => String(url).includes("api.github.com")
    ? { ok: true, status: 200, json: async () => release() }
    : { ok: true, status: 200, headers: { get: () => String(bytes.length) },
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
}
function make(extra: any = {}) {
  const dir = mkdtempSync(join(tmpdir(), "kelik-force-"));
  let clock = 1_700_000_000_000;
  const spawned: any[] = []; const notices: any[] = [];
  const updater = au.createAutoUpdater({
    currentVersion: "3.20.76", platform: "win32", arch: "x64",
    downloadDir: join(dir, "updates"), stateFile: join(dir, "update-state.json"),
    fetchImpl: fakeFetch(), autoDownload: false, now: () => clock,
    spawnImpl: (cmd: string, args: string[]) => { spawned.push({ cmd, args }); return { unref() {} }; },
    quitImpl: () => {}, localAppData: "C:\\Users\\Zain\\AppData\\Local",
    onNotice: (u: any) => notices.push(u), ...extra });
  return { dir, updater, spawned, notices, advance: (ms: number) => { clock += ms; } };
}

describe("force update: notice, 24h grace, auto install, data preserved", () => {
  it("new version is mandatory with notice + grace; no install inside grace", async () => {
    const { updater, spawned, notices } = make();
    const c = await updater.check();
    expect(c.mandatory).toBe(true);
    expect(c.notice).toContain("required update");
    expect(c.notice).toContain("settings, login and learning stay");
    expect(c.graceEndsAt - c.firstSeenAt).toBe(au.FORCE_GRACE_MS);
    expect(notices.length).toBeGreaterThan(0);
    await updater.download();
    const r = await updater.maybeForceInstall();
    expect(r).toMatchObject({ ok: false, reason: "grace" });
    expect(spawned).toHaveLength(0);
    // Manual one tap still works inside grace.
    expect((await updater.install(true)).ok).toBe(true);
    expect(spawned).toHaveLength(1);
  });

  it("grace expired + ready: installs by itself, silent + relaunch", async () => {
    const { updater, spawned, advance } = make();
    await updater.check(); await updater.download();
    advance(au.FORCE_GRACE_MS + 1000);
    const r = await updater.maybeForceInstall();
    expect(r.ok).toBe(true); expect(r.forced).toBe(true); expect(r.silent).toBe(true);
    expect(r.message).toContain("settings, login and learning stay");
    expect(spawned).toHaveLength(1);
    expect(spawned[0].args.join(" ")).toContain("/S");
    expect(updater.status().status).toBe("installing");
  });

  it("busy task defers the forced install, never mid-task; retries after", async () => {
    let busy = true;
    const { updater, spawned, advance } = make({ isBusy: () => busy });
    await updater.check(); await updater.download();
    advance(au.FORCE_GRACE_MS + 1000);
    expect(await updater.maybeForceInstall()).toMatchObject({ ok: false, reason: "busy-deferred" });
    expect(spawned).toHaveLength(0);
    busy = false;
    expect((await updater.maybeForceInstall()).ok).toBe(true);
    expect(spawned).toHaveLength(1);
  });

  it("grace clock persists across restarts (firstSeen saved)", async () => {
    const a = make();
    await a.updater.check();
    const saved = JSON.parse(readFileSync(join(a.dir, "update-state.json"), "utf8"));
    expect(saved.firstSeenVersion).toBe("3.20.77");
    expect(saved.firstSeenAt).toBeGreaterThan(0);
    // Restart after grace: same state file, downloaded file present.
    await a.updater.download();
    const b = make({ stateFile: join(a.dir, "update-state.json"),
      downloadDir: join(a.dir, "updates") });
    b.advance(au.FORCE_GRACE_MS + 5000);
    // b's clock starts at same base; firstSeen from disk is old enough
    // only after advancing past grace from the saved firstSeen.
    const r = await b.updater.maybeForceInstall();
    expect(r.ok).toBe(true); expect(r.forced).toBe(true);
  });

  it("not downloaded / no installer never bricks the old version", async () => {
    const { updater, advance } = make();
    await updater.check();
    advance(au.FORCE_GRACE_MS + 1000);
    expect(await updater.maybeForceInstall()).toMatchObject({ ok: false, reason: "not-downloaded" });
    expect(updater.status().updateAvailable).toBe(true);
    expect(updater.status().notice).toContain("required update");
  });

  it("wired: main busy+notice, settings required text, chat notice", () => {
    const main = readFileSync(join(__dirname, "../desktop/main.cjs"), "utf8");
    expect(main).toContain("isBusy:");
    expect(main).toContain("overlayTasks.status()");
    const settings = readFileSync(join(__dirname, "../src/agent/settings-page.ts"), "utf8");
    expect(settings).toContain("Updates are required");
    expect(settings).toContain("24 hours");
    const voice = readFileSync(join(__dirname, "../src/agent/voice-interface.ts"), "utf8");
    expect(voice).toContain("pollUpdateNotice");
    expect(voice).toContain("/api/update/status");
  });
});
