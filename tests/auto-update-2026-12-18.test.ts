import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const au = require("../desktop/auto-update.cjs");

const installerBytes = Buffer.from("fake-kelik-installer-bytes-for-test");
const sha = createHash("sha256").update(installerBytes).digest("hex");
function release(tag = "v3.20.77", digest = `sha256:${sha}`) {
  return { tag_name: tag, html_url: `https://github.com/GitZayn/kelik/releases/tag/${tag}`,
    assets: [
      { name: "Kelik-Setup-3.20.77.exe", size: installerBytes.length, digest,
        browser_download_url: "https://github.com/GitZayn/kelik/releases/download/v3.20.77/Kelik-Setup-3.20.77.exe" },
      { name: "Kelik-3.20.77-arm64.dmg", size: 10, digest: "",
        browser_download_url: "https://github.com/GitZayn/kelik/releases/download/v3.20.77/Kelik-3.20.77-arm64.dmg" },
      { name: "evil.exe", size: 5, digest: "",
        browser_download_url: "https://example.com/GitZayn/kelik/releases/download/v3.20.77/evil.exe" },
    ] };
}
function fakeFetch(rel: any, opts: { failCheck?: boolean } = {}) {
  return async (url: string) => {
    if (String(url).includes("api.github.com")) {
      if (opts.failCheck) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => rel };
    }
    return { ok: true, status: 200,
      headers: { get: () => String(installerBytes.length) },
      arrayBuffer: async () => installerBytes.buffer.slice(
        installerBytes.byteOffset, installerBytes.byteOffset + installerBytes.length) };
  };
}
function makeUpdater(extra: any = {}) {
  const dir = mkdtempSync(join(tmpdir(), "kelik-update-"));
  return { dir, updater: au.createAutoUpdater({
    currentVersion: "3.20.76", platform: "win32", arch: "x64",
    downloadDir: join(dir, "updates"), stateFile: join(dir, "update-state.json"),
    fetchImpl: fakeFetch(release()), autoDownload: false, ...extra }) };
}

describe("in-app auto-update: check GitHub, background download, one tap, data preserved", () => {
  it("version compare + only our GitHub release URLs allowed", () => {
    expect(au.isNewer("3.20.77", "3.20.76")).toBe(true);
    expect(au.isNewer("v3.20.76", "3.20.76")).toBe(false);
    expect(au.isNewer("3.20.75", "3.20.76")).toBe(false);
    expect(au.isAllowedDownloadUrl(
      "https://github.com/GitZayn/kelik/releases/download/v3.20.77/Kelik-Setup-3.20.77.exe")).toBe(true);
    expect(au.isAllowedDownloadUrl("https://example.com/x.exe")).toBe(false);
    expect(au.isAllowedDownloadUrl("https://github.com/SomeoneElse/kelik/releases/download/v1/x.exe")).toBe(false);
    const asset = au.pickAsset(release(), "win32", "x64");
    expect(asset.name).toBe("Kelik-Setup-3.20.77.exe");
    expect(asset.sha256).toBe(sha);
    expect(au.pickAsset(release(), "darwin", "arm64").name).toContain("arm64.dmg");
  });

  it("check finds update; background download verifies size+sha256 and is ready", async () => {
    const { updater } = makeUpdater({ autoDownload: true });
    const checked = await updater.check();
    expect(checked.updateAvailable).toBe(true);
    expect(checked.latestVersion).toBe("3.20.77");
    const done = await updater.download(); // joins the background download
    expect(done.ok).toBe(true);
    expect(done.status).toBe("ready");
    expect(done.progress).toBe(100);
    expect(existsSync(done.downloaded.path)).toBe(true);
    expect(readFileSync(done.downloaded.path).equals(installerBytes)).toBe(true);
  });

  it("checksum mismatch discards the download, nothing installable", async () => {
    const { updater } = makeUpdater({
      fetchImpl: fakeFetch(release("v3.20.77", `sha256:${"0".repeat(64)}`)) });
    await updater.check();
    const r = await updater.download();
    expect(r.ok).toBe(false);
    expect(r.status).toBe("download-failed");
    expect(r.error).toContain("checksum");
    expect(updater.status().downloaded).toBeNull();
  });

  it("one tap only: install refused without approval, silent+relaunch with it", async () => {
    const spawned: any[] = []; let quit = false;
    const { updater } = makeUpdater({
      spawnImpl: (cmd: string, args: string[]) => { spawned.push({ cmd, args }); return { unref() {} }; },
      quitImpl: () => { quit = true; }, localAppData: "C:\\Users\\Zain\\AppData\\Local" });
    await updater.check();
    await updater.download();
    const refused = await updater.install(false);
    expect(refused.ok).toBe(false);
    expect(refused.needsApproval).toBe(true);
    expect(spawned).toHaveLength(0);
    const r = await updater.install(true);
    expect(r.ok).toBe(true);
    expect(r.silent).toBe(true);
    expect(r.message).toContain("settings, login and learning stay");
    expect(spawned).toHaveLength(1);
    expect(spawned[0].cmd).toBe("powershell.exe");
    expect(spawned[0].args.join(" ")).toContain("/S");
    expect(spawned[0].args.join(" ")).toContain("Programs\\Kelik\\Kelik.exe");
    await new Promise((res) => setTimeout(res, 600));
    expect(quit).toBe(true);
  });

  it("up-to-date and check-failure are honest, never fake", async () => {
    const { updater } = makeUpdater({ fetchImpl: fakeFetch(release("v3.20.76")) });
    const r = await updater.check();
    expect(r.status).toBe("up-to-date");
    expect(r.updateAvailable).toBe(false);
    const { updater: broken } = makeUpdater({ fetchImpl: fakeFetch(release(), { failCheck: true }) });
    const f = await broken.check();
    expect(f.status).toBe("check-failed");
    expect(f.error).toContain("keeps working");
  });

  it("wired: server routes, main start, settings one-tap UI, packaged", () => {
    const server = readFileSync(join(__dirname, "../desktop/server.cjs"), "utf8");
    expect(server).toContain('"/api/update/status"');
    expect(server).toContain('"/api/update/check"');
    expect(server).toContain('"/api/update/install"');
    expect(server).toContain("d.approved === true");
    const main = readFileSync(join(__dirname, "../desktop/main.cjs"), "utf8");
    expect(main).toContain("createAutoUpdater");
    expect(main).toContain("autoUpdater.start()");
    const settings = readFileSync(join(__dirname, "../src/agent/settings-page.ts"), "utf8");
    expect(settings).toContain("Update now");
    expect(settings).toContain("/api/update/install");
    expect(settings).toContain("no manual download");
    const pkg = JSON.parse(readFileSync(join(__dirname, "../desktop/package.json"), "utf8"));
    expect(pkg.build.files).toContain("auto-update.cjs");
  });
});
