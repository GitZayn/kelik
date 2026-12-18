"use strict";
/**
 * In-app auto-update (Zain, 2026-12-18: "kuch aisa system karo
 * k bar bar version download na karna pary"): Kelik checks the
 * GitHub latest release itself, downloads the installer in the
 * background, and the user updates with ONE tap inside Kelik —
 * no browser, no manual download, no hunting for the link.
 *
 * Shape:
 *  - check: GET api.github.com/repos/GitZayn/kelik/releases/latest
 *    (public, no token, no user data sent — just a version check).
 *  - download: the platform installer asset (Windows .exe /
 *    macOS .dmg) streams to ~/.kelik/updates/ in the background
 *    with progress, resume via Range, and size + SHA-256
 *    verification (GitHub asset digest) before it is ever run.
 *    Only github.com/GitZayn/kelik release URLs are accepted —
 *    a tampered/other URL is refused, never downloaded.
 *  - install: ONE tap (explicit approved:true from the UI) runs
 *    the verified installer. Windows: silent NSIS (/S) via a
 *    detached helper that waits, installs over the old Kelik and
 *    relaunches it; the app quits so files are not locked.
 *    macOS: opens the .dmg (drag-to-Applications is Apple's
 *    step; Kelik never fakes a silent mac install).
 *  - data preserved: the installer only replaces program files
 *    in %LOCALAPPDATA%\Programs\Kelik; user data
 *    (%APPDATA%\Kelik, ~/.kelik settings/login/learning/skills)
 *    is never touched — same as every manual install so far.
 *  - never auto-installs: download is automatic, installing
 *    always waits for the user's one tap. A failed check or
 *    download is honest state, never a fake "up to date".
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO = "GitZayn/kelik";
const LATEST_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function parseVersion(v) {
  const m = String(v || "").trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function compareVersions(a, b) {
  const pa = parseVersion(a), pb = parseVersion(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  return 0;
}
function isNewer(latest, current) { return compareVersions(latest, current) > 0; }

/** Only our own GitHub release download URLs are ever fetched. */
function isAllowedDownloadUrl(url) {
  try {
    const u = new URL(String(url || ""));
    return u.protocol === "https:" && u.hostname === "github.com" &&
      u.pathname.startsWith(`/${REPO}/releases/download/`);
  } catch { return false; }
}

/** Pick the installer asset for this platform/arch, or null. */
function pickAsset(release, platform = process.platform, arch = process.arch) {
  const assets = (release && release.assets) || [];
  const usable = assets.filter((a) => a && a.name && isAllowedDownloadUrl(a.browser_download_url));
  let asset = null;
  if (platform === "win32")
    asset = usable.find((a) => /^Kelik-Setup-.*\.exe$/i.test(a.name)) ||
            usable.find((a) => /\.exe$/i.test(a.name));
  else if (platform === "darwin")
    asset = usable.find((a) => new RegExp(`-${arch}\\.dmg$`, "i").test(a.name)) ||
            usable.find((a) => /\.dmg$/i.test(a.name));
  else if (platform === "linux")
    asset = usable.find((a) => /\.AppImage$/i.test(a.name));
  if (!asset) return null;
  const digest = String(asset.digest || "").replace(/^sha256:/i, "");
  return { name: asset.name, url: asset.browser_download_url,
    size: Number(asset.size) || 0,
    sha256: /^[a-f0-9]{64}$/i.test(digest) ? digest.toLowerCase() : "" };
}

function kelikHome() { return process.env.KELIK_HOME || path.join(os.homedir(), ".kelik"); }
function defaultStateFile() { return path.join(kelikHome(), "update-state.json"); }
function defaultDownloadDir() { return path.join(kelikHome(), "updates"); }

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    const s = fs.createReadStream(file);
    s.on("data", (c) => h.update(c));
    s.on("end", () => resolve(h.digest("hex")));
    s.on("error", reject);
  });
}

/**
 * The exact command the one tap runs. Pure + testable.
 * Windows helper: wait for silent install, then relaunch Kelik
 * from its install dir — detached, so Kelik itself can quit
 * first and its files are never locked.
 */
function installCommand(platform, file, opts = {}) {
  if (platform === "win32") {
    const localAppData = opts.localAppData || process.env.LOCALAPPDATA || "";
    const exe = path.win32.join(localAppData, "Programs", "Kelik", "Kelik.exe");
    const script = `Start-Process -FilePath '${String(file).replace(/'/g, "''")}' -ArgumentList '/S' -Wait; ` +
      `Start-Process -FilePath '${exe.replace(/'/g, "''")}'`;
    return { command: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script],
      silent: true, relaunches: true };
  }
  if (platform === "darwin")
    return { command: "open", args: [file], silent: false, relaunches: false };
  return { command: file, args: [], silent: false, relaunches: false };
}

function createAutoUpdater(opts = {}) {
  const currentVersion = String(opts.currentVersion || "0.0.0");
  const platform = opts.platform || process.platform;
  const arch = opts.arch || process.arch;
  const fetchImpl = opts.fetchImpl || ((...a) => fetch(...a));
  const spawnImpl = opts.spawnImpl || ((cmd, args) =>
    require("node:child_process").spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }));
  const quitImpl = typeof opts.quitImpl === "function" ? opts.quitImpl : null;
  const downloadDir = opts.downloadDir || defaultDownloadDir();
  const stateFile = opts.stateFile || defaultStateFile();
  const autoDownload = opts.autoDownload !== false;
  const now = () => (typeof opts.now === "function" ? opts.now() : Date.now());

  let state = { status: "idle", currentVersion, latestVersion: "", updateAvailable: false,
    asset: null, downloaded: null, progress: 0, lastCheckAt: 0, error: "", notesUrl: "" };
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (saved && saved.downloaded && fs.existsSync(saved.downloaded.path) &&
        isNewer(saved.downloaded.version, currentVersion)) {
      state = { ...state, status: "ready", latestVersion: saved.downloaded.version,
        updateAvailable: true, downloaded: saved.downloaded, progress: 100 };
    }
  } catch { /* first run */ }
  let downloading = null;

  function persist() {
    try {
      fs.mkdirSync(path.dirname(stateFile), { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify(
        { lastCheckAt: state.lastCheckAt, downloaded: state.downloaded }, null, 2), { mode: 0o600 });
    } catch { /* state is a cache, never fatal */ }
  }
  function status() { return { ...state, asset: state.asset ? { ...state.asset } : null }; }

  async function check() {
    state = { ...state, status: state.status === "ready" ? "ready" : "checking", error: "" };
    try {
      const res = await fetchImpl(LATEST_URL, { headers: {
        "user-agent": `Kelik/${currentVersion}`, accept: "application/vnd.github+json" } });
      if (!res || !res.ok) throw new Error(`GitHub answered ${res ? res.status : "nothing"}`);
      const release = await res.json();
      const latestVersion = String(release.tag_name || "").replace(/^v/i, "");
      const asset = pickAsset(release, platform, arch);
      const updateAvailable = isNewer(latestVersion, currentVersion);
      state = { ...state, latestVersion, updateAvailable, asset,
        notesUrl: String(release.html_url || ""), lastCheckAt: now(),
        status: !updateAvailable ? "up-to-date"
          : state.downloaded && state.downloaded.version === latestVersion ? "ready"
          : asset ? "available" : "no-installer",
        error: updateAvailable && !asset
          ? `Kelik ${latestVersion} is out, but no installer for this computer is attached yet.` : "" };
      persist();
      // Background download: ready before the user even taps.
      if (updateAvailable && asset && autoDownload && state.status === "available")
        download().catch(() => { /* honest state already set */ });
      return status();
    } catch (e) {
      state = { ...state, status: state.downloaded ? "ready" : "check-failed",
        error: "Could not check for updates just now. Kelik keeps working as it is.",
        lastCheckAt: now() };
      persist();
      return status();
    }
  }

  async function download() {
    if (downloading) return downloading;
    if (!state.updateAvailable || !state.asset)
      return { ...status(), ok: false, error: state.error || "No update to download." };
    if (state.downloaded && state.downloaded.version === state.latestVersion &&
        fs.existsSync(state.downloaded.path))
      return { ...status(), ok: true, alreadyDownloaded: true };
    const asset = state.asset, version = state.latestVersion;
    downloading = (async () => {
      state = { ...state, status: "downloading", progress: 0, error: "" };
      try {
        fs.mkdirSync(downloadDir, { recursive: true });
        const finalPath = path.join(downloadDir, asset.name);
        const partPath = `${finalPath}.part`;
        let have = 0;
        try { have = fs.statSync(partPath).size; } catch { have = 0; }
        if (asset.size && have > asset.size) { fs.rmSync(partPath, { force: true }); have = 0; }
        const headers = { "user-agent": `Kelik/${currentVersion}` };
        if (have > 0) headers.range = `bytes=${have}-`;
        const res = await fetchImpl(asset.url, { headers, redirect: "follow" });
        if (!res || (!res.ok && res.status !== 206)) throw new Error(`download answered ${res ? res.status : "nothing"}`);
        if (have > 0 && res.status !== 206) { have = 0; fs.rmSync(partPath, { force: true }); }
        const total = asset.size || (Number(res.headers && res.headers.get && res.headers.get("content-length")) || 0) + have;
        const out = fs.createWriteStream(partPath, { flags: have > 0 ? "a" : "w" });
        let received = have;
        const body = res.body;
        if (body && typeof body.getReader === "function") {
          const reader = body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.length;
            await new Promise((r, j) => out.write(Buffer.from(value), (e) => e ? j(e) : r()));
            if (total) state = { ...state, progress: Math.min(99, Math.floor(received / total * 100)) };
          }
        } else {
          const buf = Buffer.from(await res.arrayBuffer());
          received += buf.length;
          await new Promise((r, j) => out.write(buf, (e) => e ? j(e) : r()));
        }
        await new Promise((r, j) => out.end((e) => e ? j(e) : r()));
        const size = fs.statSync(partPath).size;
        if (asset.size && size !== asset.size)
          throw new Error(`download incomplete (${size} of ${asset.size} bytes)`);
        let sha256 = "";
        if (asset.sha256) {
          sha256 = await sha256File(partPath);
          if (sha256 !== asset.sha256) {
            fs.rmSync(partPath, { force: true });
            throw new Error("download did not match its checksum — discarded, nothing installed");
          }
        }
        fs.renameSync(partPath, finalPath);
        state = { ...state, status: "ready", progress: 100, error: "",
          downloaded: { version, path: finalPath, name: asset.name, size, sha256 } };
        persist();
        return { ...status(), ok: true };
      } catch (e) {
        state = { ...state, status: "download-failed",
          error: `Update download did not finish (${String(e && e.message || e)}). ` +
            "Tap Check for updates to try again — your Kelik is unchanged." };
        return { ...status(), ok: false };
      } finally { downloading = null; }
    })();
    return downloading;
  }

  /** ONE tap. Explicit approval required; verified file only. */
  async function install(approved) {
    if (approved !== true)
      return { ok: false, needsApproval: true,
        error: "Tap Update now in Kelik to install — Kelik never installs by itself." };
    const d = state.downloaded;
    if (!d || !fs.existsSync(d.path))
      return { ok: false, error: "The update is not downloaded yet. Tap Check for updates first." };
    if (d.sha256) {
      const actual = await sha256File(d.path).catch(() => "");
      if (actual !== d.sha256)
        return { ok: false, error: "The downloaded update changed on disk — discarded. Check for updates again." };
    }
    const cmd = installCommand(platform, d.path, opts);
    try {
      const child = spawnImpl(cmd.command, cmd.args);
      if (child && typeof child.unref === "function") child.unref();
    } catch (e) {
      return { ok: false, error: `Could not start the installer (${String(e && e.message || e)}).` };
    }
    state = { ...state, status: "installing" };
    // Windows helper waits + relaunches; quit so files unlock.
    // Data (%APPDATA%\Kelik, ~/.kelik) is never touched.
    if (cmd.silent && quitImpl) setTimeout(() => { try { quitImpl(); } catch {} }, 400);
    return { ok: true, installing: true, version: d.version, silent: cmd.silent,
      message: cmd.silent
        ? `Updating to Kelik ${d.version} now. Kelik will close, update itself and open again — your settings, login and learning stay exactly as they are.`
        : `Opening the Kelik ${d.version} installer. Your settings, login and learning stay exactly as they are.` };
  }

  let timer = null;
  function start() {
    check().catch(() => {});
    timer = setInterval(() => { check().catch(() => {}); }, CHECK_INTERVAL_MS);
    if (timer && typeof timer.unref === "function") timer.unref();
    return timer;
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  return { check, download, install, status, start, stop };
}

module.exports = { createAutoUpdater, parseVersion, compareVersions, isNewer,
  pickAsset, isAllowedDownloadUrl, installCommand, sha256File,
  REPO, LATEST_URL, CHECK_INTERVAL_MS };
