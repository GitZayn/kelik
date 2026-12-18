"use strict";
/**
 * Kelik Chrome extension bridge (Zain, 2026-12-15).
 *
 * A tiny HTTP server bound to 127.0.0.1 ONLY, on a fixed port the
 * extension knows. The extension pairs once with a 6-digit code
 * shown in Kelik Settings (5 minutes, single use, attempt-limited);
 * pairing returns a random token the extension keeps in
 * chrome.storage.local. Only the token's SHA-256 hash is kept here
 * (optionally persisted in userData) — the token itself is never
 * logged, never in chat, never in the repo.
 *
 * Commands queue to the extension by long-poll; results come back
 * by POST. Every claim is verify-before-claiming: click/open/type/
 * scroll compare a page snapshot before and after, and an
 * unverified action is reported honestly, never as done.
 * No data leaves this PC: the only peer is the local extension.
 */
const { createServer } = require("node:http");
const { createHash, randomBytes, randomInt, timingSafeEqual } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const stepBrowser = require("./step-browser.cjs");
const guardrails = require("./guardrails.cjs");
const googleRouting = require("./google-routing.cjs");
const gameWords = require("./game-words.cjs");
const wordAdapter = require("./game-words-adapter.cjs");
const reelsWatch = require("./reels-watch.cjs");

const EXTENSION_PORT = 47653;
const PAIR_TTL_MS = 5 * 60 * 1000;
const MAX_PAIR_ATTEMPTS = 5;
const COMMAND_TIMEOUT_MS = 30000;
const LONG_POLL_MS = 25000;

const hash = (s) => createHash("sha256").update(String(s)).digest("hex");

/** Plain-English Chrome downloads answer from the real list
 * the extension read (name/state/size only). In-progress
 * first with percent; honest "nothing downloading" + the
 * most recent finished ones. Never a web lookup. */
function formatChromeDownloads(items) {
  const list = Array.isArray(items) ? items : [];
  const size = (n) => {
    const b = Number(n) || 0;
    if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(1)} GB`;
    if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
    if (b >= 1024) return `${Math.round(b / 1024)} KB`;
    return `${b} B`;
  };
  const active = list.filter((d) => d.state === "in_progress");
  const lines = [];
  if (active.length) {
    lines.push("Downloading now in your Chrome:");
    for (const d of active) {
      const pct = d.totalBytes > 0
        ? ` — ${Math.min(100, Math.floor((d.bytesReceived / d.totalBytes) * 100))}% (${size(d.bytesReceived)} of ${size(d.totalBytes)})`
        : ` — ${size(d.bytesReceived)} so far`;
      lines.push(`• ${d.name}${pct}${d.paused ? " (paused)" : ""}`);
    }
  } else {
    lines.push("Nothing is downloading in your Chrome right now.");
  }
  const recent = list.filter((d) => d.state !== "in_progress").slice(0, 3);
  if (recent.length) {
    lines.push("Most recent downloads:");
    for (const d of recent) {
      const state = d.state === "complete" ? "done"
        : d.state === "interrupted" ? "interrupted" : (d.state || "unknown");
      lines.push(`• ${d.name} — ${state}${d.totalBytes > 0 ? ` (${size(d.totalBytes)})` : ""}`);
    }
  }
  return lines.join("\n");
}

/** Combined open+play/search ("Open YouTube and play Odnogo
 * song") must run the full play flow in Chrome too — never
 * open-only + false done. Mirrors execute.cjs combinedPlayQuery. */

/** Destination phrases are never part of the query (Zain
 * 2026-12-16: "play pasoori in kelik browser" searched
 * "pasoori in kelik browser" in Chrome — this bridge used the
 * raw target). Strip in/on kelik browser, in chrome, on
 * youtube, kelik browser mein, chrome mein, youtube par. */
function cleanDestinationQuery(text) {
  return String(text || "")
    .replace(/\b(in|on|inside)\s+((your|the|my)\s+)?(kelik\s+)?browser\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(the\s+|your\s+|my\s+)?kelik\b/gi, " ")
    .replace(/\bkelik(\s+browser)?\s+(mein|main|me|par|pe)\b/gi, " ")
    .replace(/\b(apne|apnay|tumhare|kelik ke)\s+browser\s+(mein|main|me)\b/gi, " ")
    .replace(/\bbrowser\s+(mein|main|me)\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(my\s+|the\s+)?(youtube|you tube|spotify|facebook|chrome|google)\b/gi, " ")
    .replace(/\b(mere|meri|my)\s+(google\s+)?chrome\s+(pe|par|mein|main|me)?\b/gi, " ")
    .replace(/\b(youtube|you tube|spotify|facebook|chrome)\s+(par|pe|mein|main|me)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
}

function combinedPlayQuery(request) {
  const t = String(request || "").trim();
  if (!/\b(youtube|you tube|spotify|facebook)\b/i.test(t)) return null;
  if (/\b(kaise|kese|how (do|to|can)|kyun|why|kya hota)\b/i.test(t)) return null;
  const play = /\b(play|put on|listen to|watch|chalao|chala do|lagao|laga do|sunao|suna do)\b/i.test(t);
  const searchSong = /\b(search|searh|dhundo|dhund)\b/i.test(t)
    && /\b(song|music|gaana|gana)\b/i.test(t);
  if (!play && !searchSong) return null;
  if (!/\b(open|kholo|khol do|khol kar|khol ke|launch|go to)\b/i.test(t)) return null;
  const clause = stepBrowser.extractMediaQuery ? stepBrowser.extractMediaQuery(t) : "";
  const q = cleanDestinationQuery(clause || t)
    .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(chrome|youtube|you tube|spotify|facebook)\s*[,;]?\s*(and|aur|phir|then|go to)?\s*/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(youtube|you tube|spotify|facebook)\s+(and|aur|phir|then)\s+/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(kholo|khol do|open karo|open)?\s*(aur|and|phir|then)\s+/i, "")
    .replace(/^(play|put on|listen to|watch|search|chalao|lagao|sunao)(\s+(song|music|gaana))?\s+/i, "")
    .replace(/\s+(search karo|search kar do|chalao|lagao|sunao|kholo)\s*$/i, "")
    .replace(/\s+(song|music|gaana)\s*$/i, "")
    .replace(/\s+/g, " ").trim();
  return q || "Pasoori Ali Sethi Shae Gill";
}


const NAMED_SITES = [
  [/\bchatgpt\b/i, "https://chatgpt.com/"],
  [/\bclaude\b/i, "https://claude.ai/"],
  [/\bcanva\b/i, "https://www.canva.com/"],
  [/\bvercel\b/i, "https://vercel.com/"],
  [/\bgithub\b/i, "https://github.com/"],
  [/\bgitlab\b/i, "https://gitlab.com/"],
  [/\byoutube|you tube\b/i, "https://www.youtube.com/"],
  [/\bfacebook\b/i, "https://www.facebook.com/"],
  [/\bgmail\b/i, "https://mail.google.com/"],
  [/\bgoogle drive\b/i, "https://drive.google.com/"],
  [/\bgoogle calendar\b/i, "https://calendar.google.com/"],
  [/\bgoogle\b/i, "https://www.google.com/"],
  [/\binstagram\b/i, "https://www.instagram.com/"],
  [/\btiktok\b/i, "https://www.tiktok.com/"],
  [/\btwitter\b/i, "https://x.com/"],
  [/\blinkedin\b/i, "https://www.linkedin.com/"],
  [/\bnetflix\b/i, "https://www.netflix.com/"],
  [/\bspotify\b/i, "https://open.spotify.com/"],
  [/\bwhatsapp\b/i, "https://web.whatsapp.com/"],
];
function namedSiteFromRequest(request) {
  const t = String(request || "").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ");
  if (!/\b(open|kholo|khol do|khol kar|khol ke|launch|go to)\b/i.test(t)) return null;
  for (const [re, url] of NAMED_SITES) if (re.test(t)) return url;
  return null;
}
function cleanCombinedQuery(t) {
  const clause = stepBrowser.extractMediaQuery ? stepBrowser.extractMediaQuery(String(t || "")) : "";
  return cleanDestinationQuery(clause || String(t || ""))
    .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(chrome|youtube|you tube|spotify|google|facebook)\s*[,;]?\s*(and|aur|phir|then|go to)?\s*/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(and|aur|phir|then)\s+/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(kholo|khol do|open karo|open)\s+(aur|and|phir|then)\s+/i, "")
    .replace(/^(search|google|find|look up|play|watch|chalao|lagao)(\s+(song|music|gaana))?(\s+for|\s+karo|\s+kar do)?\s+/i, "")
    .replace(/\s+(search karo|search kar do|chalao|lagao|sunao|kholo)\s*$/i, "")
    .replace(/\s+(song|music|gaana)\s*$/i, "")
    .replace(/\s+/g, " ").trim();
}
/** General combined site+action gate for Chrome route. */
function combinedActionPlan(plan) {
  const req = String(plan.request || "");
  const googleNeed = googleRouting.detectGoogleSignInNeed(plan);
  // Signup before sign-in: "open gmail and sign up" registers.
  if (googleNeed && googleNeed.reason === "sign-up") {
    return { ...plan, kind: "register-account", destination: "chrome",
      target: JSON.stringify({ siteName: googleNeed.service.name,
        siteUrl: "https://www.google.com/" }) };
  }
  if (googleNeed && ["sign-in","plan-target"].includes(googleNeed.reason)) {
    return { ...plan, kind: "google-sign-in", destination: "chrome",
      target: JSON.stringify({ service: googleNeed.service.id,
        email: googleNeed.email || "", submit: googleNeed.submit === true,
        googleSignIn: true }) };
  }
  const siteMatch = NAMED_SITES.find(([re]) =>
    re.test(req.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")));
  if (siteMatch && googleRouting.isSignInRequest(req) && !/\bclick\b/i.test(req)) {
    const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(req);
    const name = (req.match(/facebook|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp/i) || ["the site"])[0];
    return { ...plan, kind: "fill-form",
      target: JSON.stringify({ loginSite: name, siteUrl: siteMatch[1],
        email: email ? email[0] : "",
        submit: !/\b(dont|do not|mat)\b[^.,;]*\b(submit|press|click)\b|\b(just|only|sirf)\b[^.,;]*\b(fill|type|bhar)\b/i.test(req) }) };
  }
  if (!namedSiteFromRequest(req)) return null;
  const combined = combinedPlayQuery(req);
  if (combined) return { ...plan, kind: "play-song", target: combined };
  if (/\bfacebook\b/i.test(req) && /\b(post|publish|share)\b/i.test(req)
      && !/\b(sign ?in|log ?in|login|sign ?up|register)\b/i.test(req)) {
    const quoted = /["\u201c]([^"\u201d]{1,2000})["\u201d]/.exec(req) || /'([^']{1,2000})'/.exec(req);
    return { ...plan, kind: "facebook-post",
      target: JSON.stringify({ text: quoted ? quoted[1].trim() : "" }) };
  }
  if (/\b(gmail|email|mail)\b/i.test(req)
    && /\b(compose|send|write|bhejo|bhej do|likho|email karo|mail karo)\b/i.test(req)
    && !/\b(account|sign ?up|register)\b/i.test(req)) {
    const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(req);
    return { ...plan, kind: "gmail-compose",
      target: JSON.stringify({ to: email ? email[0] : "", subject: "", body: "" }) };
  }
  if (/\b(register|sign ?up|registration|account banao|account bana do)\b/i.test(req)) {
    const site = NAMED_SITES.find(([re]) => re.test(req));
    const name = (req.match(/facebook|gmail|google|instagram|twitter|linkedin|youtube|tiktok|spotify|netflix|whatsapp/i) || ["the site"])[0];
    return { ...plan, kind: "register-account",
      target: JSON.stringify({ siteName: name, siteUrl: site ? site[1] : "" }) };
  }
  if (/\b(form|details?)\b/i.test(req) && /\b(fill|bhar|likh|write|type|enter)\b/i.test(req))
    return { ...plan, kind: "fill-form", target: "{}" };
  const typeSearch = /\btype\s+(.+?)\s+in(?:to)?\s+(?:the\s+)?search/i.exec(req)
    || /\bsearch\s+(?:box|bar\s+)?(?:mein|main|me)\s+(.+?)\s+(?:likho|likh do|type karo)/i.exec(req);
  if (typeSearch) return { ...plan, kind: "search-web",
    target: cleanCombinedQuery(typeSearch[1]) || typeSearch[1].trim() };
  if (reelsWatch.isReelsWatchRequest(req)) {
    const site = reelsWatch.reelsSiteFromRequest(req);
    return { ...plan, kind: "mouse",
      target: site ? `reels-watch ${site}` : "reels-watch" };
  }
  if (/\bsubscribe\b/i.test(req) && !/\bunsubscribe\b|don\'t|do not|mat\b/i.test(req))
    return { ...plan, kind: "mouse", target: "click subscribe" };
  const findItem = /\b(?:find|dhundo|dhund|look for)\s+(?:the\s+)?(.+?)\s+(?:project|repo|repository|item|card)\b/i.exec(req)
    || /\b(.+?)\s+(?:project|repo|repository)\s+(?:dhundo|dhund|find)\b/i.exec(req)
    // "Vercel kholo aur kelik project kholo" (Zain PC): second
    // kholo is the project click — never open-only already-on.
    || /(?:\b(?:aur|and|phir|then)\s+|,\s*)(.+?)\s+(?:project|repo|repository)\s+(?:kholo|khol do|open karo|open)\b/i.exec(req)
    || /(?:\b(?:aur|and|phir|then)\s+|,\s*)(?:open|kholo)\s+(?:the\s+)?(.+?)\s+(?:project|repo|repository)\b/i.exec(req);
  if (findItem) {
    const name = findItem[1].trim().toLowerCase()
      .replace(/^(open|kholo|khol do|launch|go to)\s+\S+\s+(and|aur|phir|then)\s+/, "")
      .replace(/^\S+\s+(kholo|khol do|open karo|open)\s+(aur|and|phir|then)\s+/, "").trim();
    if (name) return { ...plan, kind: "mouse", target: `click ${name}` };
  }
  if (/\bclick\b/i.test(req) || /\bscroll\b/i.test(req))
    return { ...plan, kind: "mouse", target: req };
  if (/\b(search|dhundo|dhund)\b/i.test(req))
    return { ...plan, kind: "search-web", target: cleanCombinedQuery(req) };
  return null;
}

/** Verified step ticks for chat: only steps the screen
 * confirmed get a tick; unverified steps are named. */
/** "tell me the latest deployment status" (Zain PC 3.20.72:
 * answered page links, project never opened): the status
 * must be read from the opened project page itself. */
function wantsDeploymentStatus(req) {
  return /\b(deployment|deploy)\b[^.]*\b(status|state|ready|batao|tell|check|dekho)\b|\b(status|state)\b[^.]*\b(deployment|deploy)\b|latest deployment/i.test(String(req || ""));
}
function extractDeploymentStatus(page) {
  const text = String((page && (page.text || page.title)) || "").replace(/\s+/g, " ");
  const m = /(?:production deployment|latest deployment|deployment|production)[^.]{0,160}?\b(Ready|Building|Error|Queued|Canceled|Cancelled|Initializing|Deploying|Failed)\b/i.exec(text)
    || /\b(Ready|Building|Error|Queued|Canceled|Cancelled|Initializing|Deploying|Failed)\b[^.]{0,80}?(?:deployment|production)/i.exec(text);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : "";
}
function projectPageVerified(page, label) {
  if (!page) return false;
  const slug = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const url = String(page.url || "").toLowerCase();
  const text = `${page.title || ""} ${page.text || ""}`.toLowerCase();
  return (slug && url.includes("/" + slug)) || (text.includes(String(label || "").toLowerCase()) && /deployment/.test(text));
}

/** "open the latest release, tell me version + files attached"
 * (Zain PC 2026-12-18: answered GitHub homepage text, repo and
 * release never opened, skill saved wrongly): every step must
 * verify — repo page, releases page, version + asset names
 * read from the release page itself. Incomplete = not done. */
function wantsLatestRelease(req) {
  return /\blatest release\b|\brelease\b[^.]*\b(version|files?|assets?|attached)\b|\b(version|files? attached|assets?)\b[^.]*\brelease\b/i.test(String(req || ""));
}
function extractReleaseInfo(page) {
  const text = String((page && (page.text || page.title)) || "").replace(/\s+/g, " ");
  const url = String((page && page.url) || "");
  const vm = /\/releases\/tag\/(v?\d+\.\d+\.\d+[\w.-]*)/i.exec(url)
    || /\b(?:latest|release)\b[^.]{0,80}?\b(v\d+\.\d+\.\d+[\w.-]*)\b/i.exec(text)
    || /\b(v\d+\.\d+\.\d+)\b/.exec(text);
  const assets = [];
  const re = /\b([\w][\w.-]*\.(?:exe|dmg|vsix|zip|msi|pkg|deb|rpm|appimage|tar\.gz|tgz))\b/gi;
  let m; while ((m = re.exec(text))) { if (!assets.includes(m[1])) assets.push(m[1]); }
  if (/source code \(zip\)/i.test(text) && !assets.some((a) => /source/i.test(a))) assets.push("Source code (zip)");
  if (/source code \(tar\.gz\)/i.test(text)) assets.push("Source code (tar.gz)");
  return { version: vm ? vm[1] : "", assets };
}
function repoPageVerified(page, label) {
  if (!page) return false;
  const slug = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const url = String(page.url || "").toLowerCase();
  if (new RegExp("github\\.com/[^/]+/" + slug + "(/|$)").test(url)) return true;
  const text = `${page.title || ""} ${page.text || ""}`.toLowerCase();
  return text.includes(String(label || "").toLowerCase()) && /\breleases?\b/.test(text) && /\bcode\b/.test(text);
}
function releasePageVerified(page, label) {
  if (!page) return false;
  const url = String(page.url || "").toLowerCase();
  const info = extractReleaseInfo(page);
  return /\/releases(\/|$)/.test(url) && Boolean(info.version) && info.assets.length > 0
    && repoPageVerified({ ...page, url: url.replace(/\/releases.*$/, "") }, label);
}

function stepTicks(result, request = "") {
  // Zain PC: no step-by-step narration unless asked.
  if (!/\b(step by step|steps|detail|details|explain|batao kya kiya)\b/i.test(String(request))) return "";
  const steps = (result && result.steps) || [];
  const ticks = steps.filter((s) => s.verified && ["open", "type", "cursor+click", "verify"].includes(s.action))
    .map((s) => `✓ ${s.narration || s.action}`);
  return ticks.length ? `\n${[...new Set(ticks)].slice(-6).join("\n")}` : "";
}
function createExtensionBridge(options = {}) {
  const storePath = options.storePath || null;
  let tokenHash = null;
  let pairedAt = 0;
  // Pairing persistence (Zain: "Chrome sahi sy connect hojae"):
  // token hash lives in userData, survives app restart/update;
  // a .bak copy guards a torn write. Atomic tmp+rename persist.
  const loadStore = (file) => {
    try {
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      if (saved && typeof saved.tokenHash === "string" && saved.tokenHash)
        return { tokenHash: saved.tokenHash, pairedAt: Number(saved.pairedAt) || 0 };
    } catch {}
    return null;
  };
  if (storePath) {
    const saved = loadStore(storePath) || loadStore(`${storePath}.bak`);
    if (saved) { tokenHash = saved.tokenHash; pairedAt = saved.pairedAt; }
  }
  const persist = () => {
    if (!storePath) return;
    try {
      fs.mkdirSync(path.dirname(storePath), { recursive: true });
      const body = JSON.stringify({ tokenHash, pairedAt });
      const tmp = `${storePath}.tmp`;
      fs.writeFileSync(tmp, body, { mode: 0o600 });
      fs.renameSync(tmp, storePath);
      try { fs.copyFileSync(storePath, `${storePath}.bak`); } catch {}
    } catch {}
  };

  let pairCode = null; // { code, expiresAt, attempts }
  let lastSeenAt = 0;
  let listening = false;
  let listenError = "";
  let paused = false; // user takeover / Stop pressed in popup
  const queue = []; // { id, command, resolve, timer }
  const waiting = new Map(); // id -> entry (sent, awaiting result)
  const pollers = []; // res objects long-polling /next
  let nextId = 1;
  // Same-open loop guard: identical open-url within 3s (or
  // still in flight) reuses the tab already opened — one
  // command never opens Chrome/tabs repeatedly.
  let lastOpen = { url: "", at: 0, inFlight: null };
  let extVersion = ""; let extHostAccess = null;
  let mirrorWanted = false; let mirrorFrame = null;
  // Realtime mirror (Zain 2026-12-16: "realtime nhi hai,
  // images dikha raha hai"): extension streams JPEG frames
  // (CDP screencast) over a localhost WebSocket; bridge relays
  // to the Kelik panel. captureVisibleTab is capped at 2fps by
  // Chrome, so it is only the honest fallback.
  let mirrorTabs = []; let mirrorSelected = null;
  let mirrorStats = null; // {fps, mode, at, reason}
  let userControl = false; // input lock: user input only after Take control
  const mirrorConsumers = new Set(); let mirrorProducer = null;
  const mirrorTickets = new Map(); // ticket -> expiresAt
  function wsAcceptKey(key) {
    return createHash("sha1").update(String(key) + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  }
  function wsSend(socket, opcode, payload) {
    if (!socket || socket.destroyed) return false;
    if (socket.writableLength > 1500000) return false; // drop, never queue stale frames
    const len = payload.length;
    let head;
    if (len < 126) { head = Buffer.from([0x80 | opcode, len]); }
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    try { socket.write(Buffer.concat([head, payload])); return true; } catch { return false; }
  }
  function wsAttach(socket, onMessage, onClose) {
    let buf = Buffer.alloc(0); let frags = []; let fragOpcode = 0;
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (buf.length < 2) return;
        const fin = (buf[0] & 0x80) !== 0; const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0; let len = buf[1] & 0x7f; let off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (len > 8000000) { socket.destroy(); return; }
        const maskOff = off; if (masked) off += 4;
        if (buf.length < off + len) return;
        let payload = buf.subarray(off, off + len);
        if (masked) { const mask = buf.subarray(maskOff, maskOff + 4);
          payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4])); }
        buf = buf.subarray(off + len);
        if (opcode === 8) { try { socket.end(); } catch {} onClose && onClose(); return; }
        if (opcode === 9) { wsSend(socket, 10, payload); continue; }
        if (opcode === 0) { frags.push(payload); if (!fin) continue;
          payload = Buffer.concat(frags); frags = []; onMessage(fragOpcode, payload); continue; }
        if (!fin) { fragOpcode = opcode; frags = [payload]; continue; }
        onMessage(opcode, payload);
      }
    });
    socket.on("close", () => onClose && onClose());
    socket.on("error", () => onClose && onClose());
  }

  // Stable status: extension heartbeats every 10s and long-polls
  // 25s; 90s window means one missed beat never flaps the
  // status connected -> offline -> connected (drop loop).
  const connected = () => Boolean(tokenHash) && Date.now() - lastSeenAt < 90000;

  const bundledExtVersion = String(options.bundledExtensionVersion || "1.6.14");
  const versionLt = (a, b) => {
    const pa = String(a || "0").split(".").map(Number), pb = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i += 1) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0); }
    return false;
  };
  function status() {
    const isConnected = connected();
    const state = !tokenHash ? "not-paired"
      : paused ? "paused"
      : isConnected ? "connected"
      : "paired-offline";
    return {
      paired: Boolean(tokenHash),
      connected: isConnected,
      paused,
      state,
      statusLabel: state === "connected" && extVersion && versionLt(extVersion, bundledExtVersion)
        ? `Chrome connected but the Kelik extension is old (${extVersion}, bundled ${bundledExtVersion}) — reload it in chrome://extensions (Developer mode → Reload), then the cursor will show`
        : state === "connected" && extHostAccess === false
        ? "Chrome connected but site access is off — extension popup → Allow site access, then reload the page"
        : state === "connected" ? "Chrome connected — Kelik works in your Chrome"
        : state === "paused" ? "Chrome connected but paused — press Resume in the extension popup"
        : state === "paired-offline" ? "Chrome paired — open Chrome to reconnect (pairing is saved)"
        : "Chrome not paired yet",
      pairedAt: pairedAt || undefined,
      lastSeenAt: lastSeenAt || undefined,
      listening,
      listenError: listenError || undefined,
      port: EXTENSION_PORT,
      pairCodeActive: Boolean(pairCode && pairCode.expiresAt > Date.now()),
      extensionVersion: extVersion || undefined,
      hostAccess: extHostAccess,
      needsExtensionUpdate: Boolean(tokenHash && extVersion && versionLt(extVersion, bundledExtVersion)),
      bundledExtensionVersion: bundledExtVersion,
      cursorReady: Boolean(isConnected && extVersion && !versionLt(extVersion, bundledExtVersion) && extHostAccess !== false),
    };
  }

  function startPairing() {
    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    pairCode = { code, expiresAt: Date.now() + PAIR_TTL_MS, attempts: 0 };
    return { code, expiresInSeconds: Math.round(PAIR_TTL_MS / 1000) };
  }

  function tryPair(code) {
    if (!pairCode || pairCode.expiresAt <= Date.now()) return { ok: false, error: "That code has expired. In Kelik, open Settings and make a new pairing code." };
    pairCode.attempts += 1;
    if (pairCode.attempts > MAX_PAIR_ATTEMPTS) { pairCode = null; return { ok: false, error: "Too many tries. Make a new pairing code in Kelik Settings." }; }
    const given = Buffer.from(hash(String(code || "").trim()));
    const want = Buffer.from(hash(pairCode.code));
    if (!timingSafeEqual(given, want)) return { ok: false, error: "That code does not match. Check the 6 digits in Kelik Settings." };
    pairCode = null; // single use
    const token = randomBytes(32).toString("hex");
    tokenHash = hash(token);
    pairedAt = Date.now();
    persist();
    lastSeenAt = Date.now();
    paused = false;
    return { ok: true, token };
  }

  function disconnect() {
    tokenHash = null; pairedAt = 0; pairCode = null; paused = false; persist();
    for (const e of [...queue, ...waiting.values()]) { clearTimeout(e.timer); e.resolve({ ok: false, error: "Extension disconnected." }); }
    queue.length = 0; waiting.clear();
    return status();
  }

  function authed(req) {
    if (!tokenHash) return false;
    const m = /^Bearer\s+(.+)$/.exec(String(req.headers.authorization || ""));
    if (!m) return false;
    const given = Buffer.from(hash(m[1].trim()));
    const want = Buffer.from(tokenHash);
    return given.length === want.length && timingSafeEqual(given, want);
  }

  function flushPollers() {
    while (pollers.length && queue.length) {
      const res = pollers.shift();
      const entry = queue.shift();
      waiting.set(entry.id, entry);
      json(res, 200, { id: entry.id, command: entry.command, mirrorWanted });
    }
  }

  /** Send one command to the extension; resolves its raw result. */
  function command(cmd, timeoutMs = COMMAND_TIMEOUT_MS) {
    // Cancelled task: its commands never reach Chrome again.
    const signal = cmd && cmd.__signal;
    if (signal && signal.aborted)
      return Promise.resolve({ ok: false, cancelled: true, error: "Task cancelled — a new task has started." });
    const { __signal, ...wire } = cmd || {};
    // Test seam: an injected sender stands in for the paired
    // extension (sandbox proof, never a real Chrome claim).
    if (typeof options.sendCommand === "function") return options.sendCommand(wire, timeoutMs);
    if (!tokenHash) return Promise.resolve({ ok: false, error: "Chrome extension is not paired.", notPaired: true });
    if (paused && cmd.type !== "ping") return Promise.resolve({ ok: false, error: "You pressed Stop / took control in Chrome, so Kelik is paused there. Press Resume in the Kelik extension popup, then ask again.", paused: true });
    return new Promise((resolve) => {
      const entry = { id: nextId++, command: wire, taskId: wire.taskId, resolve, timer: null, signal };
      const settle = (value) => {
        clearTimeout(entry.timer);
        const qi = queue.indexOf(entry); if (qi >= 0) queue.splice(qi, 1);
        waiting.delete(entry.id);
        if (signal && entry.onAbort) signal.removeEventListener("abort", entry.onAbort);
        resolve(value);
      };
      entry.settle = settle;
      entry.timer = setTimeout(() => {
        // Timed out != not done: Chrome may still be executing
        // it. Mark timedOut so callers never retry the same
        // click/type and do it twice.
        settle({ ok: false, timedOut: true, error: "Chrome extension did not answer in time. The step may still have happened, so Kelik will not repeat it — check the page." });
      }, timeoutMs);
      // Stop actually cancels: aborting the task drops this
      // command from the queue (or stops waiting on the one
      // already sent) instead of letting it act later.
      if (signal && typeof signal.addEventListener === "function") {
        entry.onAbort = () => settle({ ok: false, cancelled: true, error: "Task cancelled — stopped." });
        signal.addEventListener("abort", entry.onAbort, { once: true });
      }
      queue.push(entry);
      flushPollers();
    });
  }

  /** Drop every queued (not yet sent) command of a cancelled
   * task so the old task can never act after the new one. */
  function cancelTask(taskId) {
    // Queued AND already-sent (waiting) commands of this task:
    // queued ones never reach Chrome; waiting ones stop being
    // awaited so the step loop ends now, not at its timeout.
    let dropped = 0;
    let wasWaiting = false;
    for (const entry of [...queue, ...waiting.values()]) {
      if (entry.taskId === taskId) {
        dropped += 1;
        if (waiting.has(entry.id)) wasWaiting = true;
        if (typeof entry.settle === "function")
          entry.settle({ ok: false, cancelled: true, error: "Task cancelled — stopped." });
        else {
          const qi = queue.indexOf(entry); if (qi >= 0) queue.splice(qi, 1);
          waiting.delete(entry.id); clearTimeout(entry.timer);
          entry.resolve({ ok: false, cancelled: true, error: "Task cancelled — stopped." });
        }
      }
    }
    // Notify the extension too: a command already executing in
    // Chrome must stop/release, not only queued ones. Fire and
    // forget; its result is not awaited by the stopped task.
    // Only notify when a command was already sent/executing.
    // A merely queued command was dropped above; queueing a
    // cancel notice would jump ahead of the next task's work.
    if (wasWaiting && (tokenHash || typeof options.sendCommand === "function"))
      command({ type: "cancel-task", taskId }, 10000).catch(() => {});
    return dropped;
  }
  const snapshot = async (cmd) => {
    // Parallel tasks: read only this task's own tab.
    const r = await command({ type: "read-page",
      taskId: cmd && typeof cmd.taskId === "number" ? cmd.taskId : undefined,
      useCurrentTab: Boolean(cmd && cmd.useCurrentTab),
      useOpenedTab: Boolean(cmd && cmd.useOpenedTab),
      __signal: cmd ? cmd.__signal : undefined }, 10000);
    return r && r.ok ? r.page : null;
  };
  const hostMatches=(u,w)=>{try{const h=new URL(u).hostname.replace(/^www\./,"");return h===w||h.endsWith("."+w);}catch{return false;}};
  // Hash-only navigation and toggle clicks (aria-pressed/
  // checked/expanded/selected flips, no text change) ARE
  // verified changes.
  const changed = (a, b) => Boolean(a && b) && stepBrowser.screenChanged(a, b);

  /**
   * Verified actions. Success wording only after an observable
   * change in the user's Chrome tab.
   */
  async function act(cmd) {
    if (cmd.__signal && cmd.__signal.aborted)
      return { ok: false, cancelled: true, verified: false, message: "Stopped — a new task has started, so I will not repeat the old one." };
    // Consent/captcha boundaries (3.20.51): never silently accept
    // marketing/tracking consent; captcha is always the user's.
    if (cmd.type === "click" && !cmd.consentConfirmed
      && /^accept( all)?( cookies)?$/i.test(String(cmd.label || "").trim())) {
      return { ok: false, verified: false, askUser: true, layer: "none",
        message: "That accepts cookies/tracking, and I never accept that silently. Please choose on the banner yourself, then ask again." };
    }
    // Code guardrails: guarded clicks (pay/delete/send/submit…)
    // and typing into sensitive fields are blocked by the
    // harness, not by prompt. Approval is one-time, exact-action.
    if (cmd.type === "click" || cmd.type === "type") {
      const gate = await guardrails.guardAction(
        { kind: cmd.type, label: cmd.label, target: cmd.label,
          field: cmd.field, source: cmd.source, url: cmd.url },
        { approvalToken: cmd.approvalToken,
          askApproval: cmd.askApproval || options.askApproval });
      if (!gate.allowed)
        return { ok: false, verified: false, askUser: true, blocked: true,
          needsPermission: Boolean(gate.needsPermission), layer: "none",
          message: gate.message };
    }
    if (cmd.type === "click" && /\b(not a robot|verify you are human|captcha)\b/i.test(String(cmd.label || ""))) {
      return { ok: false, verified: false, askUser: true, layer: "none",
        message: "That is a captcha/human check — that step is yours. Complete it, then ask again." };
    }
    if (cmd.type === "open-url") {
      // Step-by-step rule: direct navigation only opens the
      // named website's home page, never search/results/watch/
      // compose/signup URLs.
      const root = cmd.allowPath && /^https:\/\/[\w.-]+(\/\S*)?$/.test(String(cmd.url || ""))
        ? String(cmd.url) : stepBrowser.namedSiteUrl(cmd.url);
      if (!root) return { ok: false, verified: false, layer: "none",
        message: `Kelik only opens a named website directly, not ${cmd.url}. Search, videos and compose are done step by step on the page.` };
      cmd = { ...cmd, url: root };
      if (!cmd.freshTab && lastOpen.url === cmd.url && Date.now() - lastOpen.at < 3000)
        return { ok: true, verified: true, layer: "structure", reused: true,
          message: `Already open in your Chrome — reusing the same tab: ${cmd.url}` };
      if (!cmd.freshTab && lastOpen.inFlight && lastOpen.url === cmd.url) return lastOpen.inFlight;
      const run = (async () => {
      // Same host already open deeper than its home page (a
      // playing video, a filled form, a captcha the user just
      // solved): act there, never refresh/navigate away and
      // throw the state away. A task-scoped snapshot returns
      // null for a brand-new parallel task, so this cannot
      // steal another task's tab.
      const cur = await snapshot(cmd).catch(() => null);
      const wantHost = (() => { try { return new URL(cmd.url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
      const curPath = (() => { try { return new URL(cur.url).pathname; } catch { return "/"; } })();
      const marketingPath = /^\/(about|pricing|docs|features|products|solutions|resources|blog|contact|enterprise|customers)(\/|$)/i.test(curPath);
      if (cur && wantHost && hostMatches(cur.url,wantHost) && !marketingPath
          && (!cmd.freshTab || curPath !== "/"))
        return { ok: true, verified: true, layer: "structure", reused: true, page: cur,
          message: `Already on ${cur.title || cmd.url} in your Chrome — working on this tab, no reload.` };
      const r = await command(cmd);
      if (!r.ok) return r;
      const page = await snapshot(cmd);
      const host = (() => { try { return new URL(cmd.url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
      const verified = Boolean(page && host && hostMatches(page.url,host));
      const out = verified
        ? { ok: true, verified: true, layer: "structure", cursorVisible: Boolean(r.cursorShown),
            message: `Opened ${(() => { try { return new URL(cmd.url).hostname.replace(/^www\./, ""); } catch { return cmd.url; } })()} in Chrome.`, page }
        : { ok: false, verified: false, layer: "structure", message: `I asked Chrome to open ${cmd.url} but couldn't confirm it opened. Nothing is being claimed as done.` };
      if (out.ok) lastOpen = { url: cmd.url, at: Date.now(), inFlight: null };
      return out;
      })();
      lastOpen = { url: cmd.url, at: lastOpen.at, inFlight: run };
      try { return await run; } finally { if (lastOpen.inFlight === run) lastOpen.inFlight = null; }
    }
    if (cmd.type === "click") {
      const before = cmd.targetId ? null : await snapshot(cmd); // targetId: before-snapshot would reassign eIDs
      const r = await command(cmd);
      if (!r.ok) return { ...r, message: r.error || `I could not find "${cmd.label}" in your Chrome tab. Nothing was clicked.` };
      await new Promise((res) => setTimeout(res, 700));
      const after = await snapshot(cmd);
      const verified = changed(before, after) || Boolean(r.stateChanged) || Boolean(r.verified);
      return verified
        ? { ok: true, clicked: true, verified: true, layer: "structure", message: `Clicked ${cmd.label} in your Chrome.`, page: after, cursorMoved: Boolean(r.cursorMoved && r.cursor && r.cursor.visible) }
        : { ok: false, clicked: true, verified: false, layer: "structure", message: `I clicked ${cmd.label} in your Chrome but the page did not change, so I couldn't confirm it worked.`, cursorMoved: Boolean(r.cursorMoved && r.cursor && r.cursor.visible) };
    }
    if (cmd.type === "type") {
      const r = await command(cmd);
      if (!r.ok) return { ...r, message: r.error || "I could not type there." };
      const verified = r.valueMatches === true;
      return verified
        ? { ok: true, typed: true, verified: true, layer: "structure", cursorMoved: Boolean(r.cursorMoved && r.cursor && r.cursor.visible), charByChar: r.charByChar !== false, message: `Typed into ${r.fieldLabel || "the field"} in your Chrome.` }
        : { ok: false, typed: Boolean(r.typed), verified: false, layer: "structure", cursorMoved: Boolean(r.cursorMoved && r.cursor && r.cursor.visible), charByChar: r.charByChar !== false, message: "I typed, but couldn't confirm the text is in the field." };
    }
    if (cmd.type === "scroll") {
      const r = await command(cmd);
      if (!r.ok) return { ...r, message: r.error || "I could not scroll." };
      const verified = Math.abs((r.scrollYAfter || 0) - (r.scrollYBefore || 0)) > 20;
      return verified
        ? { ok: true, verified: true, layer: "structure", nested: Boolean(r.nested), message: `Scrolled ${cmd.direction || "down"} in your Chrome${r.nested ? " (inner panel)" : ""}.` }
        : { ok: false, verified: false, layer: "structure", message: "The page did not scroll — it may already be at the end." };
    }
    if (cmd.type === "fill-form") {
      const r = await command(cmd, 60000);
      if (!r || r.ok === false && !r.fieldsFound)
        return { ok: false, verified: false, ...(r || {}),
          message: /unknown kelik command/i.test(String((r && r.error) || ""))
            ? "The Chrome extension is out of date — reload Kelik at chrome://extensions, then reload the page and ask again. Nothing was typed."
            : ((r && r.error) || "I could not fill that form in your Chrome. Nothing was typed.") };
      const filled = Array.isArray(r.filled) ? r.filled : [];
      const missing = Array.isArray(r.missing) ? r.missing : [];
      const sensitive = Array.isArray(r.sensitive) ? r.sensitive : [];
      const urdu = false;
      if (!r.fieldsFound)
        return { ok: false, verified: false, ...r, message: urdu
          ? "No form was found on this Chrome page. Open a website with a form and ask again. Nothing was typed."
          : "I looked in your Chrome but couldn't find a form on this page. Open the form page, then ask again. Nothing was typed." };
      if (!filled.length && missing.length)
        return { ok: false, verified: false, ...r, message: urdu
          ? `Form mil gaya, lekin mujhe tumhara ${missing[0]} nahi pata. Wo bata do, main bhar dunga. Password tum khud likhoge.`
          : `I found the form in your Chrome, but I don't have your ${missing[0]}. Tell me that one detail and I'll fill it in.` };
      if (!filled.length && sensitive.length && r.authForm === "signup")
        return { ok: true, verified: true, ...r, secureCard: false,
          message: urdu
            ? "Ye sign-up form hai — naya password tum khud site par likhoge (confirm wala bhi), secure card se nahi ayega. Field highlight kar diya hai."
            : "This is a sign-up form — type your new password yourself on the site (and confirm it if asked); a new password never goes through the secure card. I highlighted it in your Chrome." };
      if (!filled.length)
        return { ok: false, verified: false, ...r, message: sensitive.length
          ? (r.secureCard
            ? (urdu
              ? `Sirf ${sensitive[0]} reh gaya hai, aur wo tum khud likhoge — field highlight kar diya hai. Neeche secure card mein password likh kar OK dabao, main field mein bhar dunga — store kabhi nahi karunga.`
              : `Only the ${sensitive[0]} is left, and that is yours to type — I highlighted it in your Chrome. Type your password in the secure card below and press OK — I will fill it in and never store it.`)
            : (urdu
              ? `Sirf ${sensitive[0]} reh gaya hai, aur wo tum khud likhoge — field highlight kar diya hai.`
              : `Only the ${sensitive[0]} is left, and that is yours to type — I highlighted it in your Chrome.`))
          : (urdu ? "Form mil gaya lekin bharne ke liye kuch nahi tha. Kuch type nahi kiya."
            : "I found the form but there was nothing I could fill. Nothing was typed.") };
      const vv = r.verifiedValues || {};
      const shown = filled.map((k) => vv[k] ? `${k} (${vv[k]})` : k).join(", ");
      let message = urdu
        ? `Tumhare Chrome mein form bhar diya hai — ${shown} box mein check bhi kar liya hai ✓`
        : `Filled ${shown} in your Chrome — verified in the box ✓`;
      if (missing.length) message += urdu
        ? ` Tumhara ${missing[0]} abhi chahiye — bata do, wo bhi bhar dunga.`
        : ` I still need your ${missing[0]} — tell me and I'll add it.`;
      if (sensitive.length && r.authForm === "signup") message += urdu
        ? " Ab naya password tum khud site par likhoge (confirm wala bhi) — secure card se nahi ayega."
        : " Now type your new password yourself on the site (and confirm it if asked) — it never goes through the secure card.";
      else if (sensitive.length && r.secureCard) message += urdu
        ? ` Ab ${sensitive[0]} neeche secure card mein likh kar OK dabao — main highlight wale field mein bhar dunga, store kabhi nahi karunga.`
        : ` Now type your ${sensitive[0]} in the secure card below and press OK — I will fill the highlighted field and never store it.`;
      else if (sensitive.length) message += urdu
        ? ` Ab ${sensitive[0]} tum khud likhoge — field highlight kar diya hai.`
        : ` Now the ${sensitive[0]} is yours to type — I highlighted it.`;
      return { ok: true, verified: true, layer: "structure", ...r, message };
    }
    if (cmd.type === "secure-password") {
      // Password only from the secure card; booleans back.
      // expectedOrigin is the nonce binding: the content
      // script fills nothing on any other origin.
      const r = await command(cmd, 60000);
      if (!r || !r.filled) return { ok: false, filled: false, submitted: false,
        found: Boolean(r && r.found), verified: false,
        originMismatch: Boolean(r && r.originMismatch),
        signupForm: Boolean(r && r.signupForm),
        ambiguous: Boolean(r && r.ambiguous),
        message: r && r.originMismatch
          ? "The page changed — this is not the site the secure card was for, so the password was not filled anywhere. Go back to the login page and ask again."
          : r && r.signupForm
          ? "This is a sign-up form — a new password never goes through the secure card; type it yourself on the site. Nothing was filled."
          : r && r.ambiguous
          ? "There is more than one password field on the page and the highlighted one was not confirmed, so I filled nothing. Click the login field and ask again."
          : (r && r.error) || "I could not find the password field in your Chrome. Keep the login page open and send it again." };
      let nextStep = "";
      let resumeState;
      if (r.submitted) {
        await new Promise((res) => setTimeout(res, 1200));
        const snap = await snapshot(cmd).catch(() => null);
        const cls = snap ? stepBrowser.classifyAuthScreen(snap) : { kind: "unknown" };
        if (["two-factor", "passkey", "captcha", "chooser"].includes(cls.kind)) {
          nextStep = cls.kind;
          resumeState = { flow: "login", type: cls.kind, stage: cls.kind,
            origin: cls.origin, destination: "chrome", submit: true };
        } else if (cls.kind === "password") nextStep = "password-again";
        else if (snap && !stepBrowser.looksLikeLogin(snap)) nextStep = "signed-in";
      }
      const nextMessages = {
        "two-factor": "I filled your password and signed in — now there is two-factor verification. Type the code yourself or tap Yes on your phone, then say continue and I will resume from there.",
        passkey: "I filled your password and signed in — now there is a passkey screen, and that step is yours. Complete it, then say continue and I will resume from there.",
        captcha: "I filled your password and signed in — now there is a captcha. Solve the puzzle yourself, then say continue and I will resume from that page.",
        chooser: "I filled your password and signed in — now there is an account chooser. Tell me which account to use.",
        "password-again": "I filled your password and tried to sign in, but the password page came back — the site seems not to have accepted it. Check what the screen says, then ask again.",
        "signed-in": "I filled your password and signed in in your Chrome — the login page is gone, so you look signed in.",
      };
      return { ok: true, filled: true, submitted: Boolean(r.submitted),
        found: true, verified: true, nextStep: nextStep || undefined,
        resumeState, askUser: Boolean(resumeState),
        message: nextMessages[nextStep]
          || (r.submitted
            ? "I filled your password and tried to sign in in your Chrome — check the result on screen."
            : "I filled the password field in your Chrome. I did not press Login.") };
    }
    const r = await command(cmd);
    const cleanErr = /unknown kelik command/i.test(String((r && r.error) || ""))
      ? "The Chrome extension is out of date — reload Kelik at chrome://extensions, then reload the page and ask again. Nothing was typed."
      : (r && r.error);
    return r.ok ? { ...r, message: r.message || "Done in your Chrome." } : { ...r, message: cleanErr || "That did not work in Chrome." };
  }

  /**
   * Route a browser plan to the extension when connected;
   * otherwise return null so the caller uses Kelik Browser.
   */
  async function routePlan(plan, formDetails = {}, options2 = {}) {
    if (!connected() && typeof options.sendCommand !== "function") return null;
    // Explicit Kelik Browser destination stays in Kelik Browser.
    if (plan.destination === "kelik-browser") return null;
    if (["open-website", "open-browser", "open-app"].includes(plan.kind)) {
      const combinedPlan = combinedActionPlan(plan);
      if (combinedPlan) plan = combinedPlan;
    }
    // Zain rule: Kelik works in its OWN tab (Kelik group);
    // user tabs untouched unless explicitly "current/this tab".
    const explicitCurrentTab = Boolean(plan.resumeState)
      || /\b(current|this|isi|is) tab\b/i.test(String(plan.request || ""));
    // Tab-choice "same" means the already-OPENED Kelik tab,
    // never whatever user tab happens to be active now.
    const useOpenedTab = plan.__tabChoice === "same";
    // One task at a time: this plan's task signal cancels every
    // step when a newer command arrives. First site-open of a
    // task uses a FRESH Kelik tab — never the previous task's
    // tab, so old work is never redone in the same tab.
    const task = plan.__task || options2.task || null;
    const signal = task ? task.signal : null;
    if (signal && signal.aborted)
      return { ok: false, cancelled: true, message: "Stopped — a new task has started, so I will not repeat the old one." };
    let freshTabPending = !explicitCurrentTab && !useOpenedTab;
    const actOwn = (cmd) => {
      const freshTab = Boolean(freshTabPending && cmd.type === "open-url");
      if (freshTab) freshTabPending = false;
      return act({ ...cmd, useCurrentTab: explicitCurrentTab, useOpenedTab, freshTab,
        taskId: task ? task.id : undefined, __signal: signal });
    };
    const target = String(plan.target || "").trim();
    const request = String(plan.request || "");
    // Step-by-step adapter over the extension commands: the
    // visible cursor in the user's Chrome clicks/types one
    // verified step at a time (unified snapshot eIDs).
    const stepAdapter = {
      signal,
      settleMs: options2.stepSettleMs,
      open: async (url) => {
        const r = await actOwn({ type: "open-url", url });
        return { ok: Boolean(r.ok), error: r.message };
      },
      snapshot: async (hint) => {
        const r = await command({ useCurrentTab: explicitCurrentTab, useOpenedTab, useOpenedTab, type: "read-page", taskId: task ? task.id : undefined, __signal: signal, snapshotOpts: { taskHint: hint || "" } }, 15000);
        return r && r.ok ? r.page : null;
      },
      clickElement: async (id, label, el) => {
        const r = await actOwn({ type: "click", targetId: el&&el.frameId?el.frameElementId:id, label, frameId: el?el.frameId:undefined, expectedName: el?(el.name||el.text||""):"", expectedHref: el?(el.href||""):"" });
        return { ...r, clicked: Boolean(r.clicked || r.ok) };
      },
      clickLabel: async (label) => {
        const r = await actOwn({ type: "click", label });
        return { ...r, clicked: Boolean(r.clicked || r.ok) };
      },
      typeElement: async (id, text, opts = {}, el) => {
        const r = await actOwn({ type: "type", targetId: el&&el.frameId?el.frameElementId:id, text, submit: opts.submit, keepValue: opts.keepValue, frameId: el?el.frameId:undefined, expectedName: el?(el.name||el.text||""):"" });
        return { ...r, typed: Boolean(r.typed || r.ok) };
      },
      typeLabel: async (label, text, opts = {}) => {
        const r = await actOwn({ type: "type", field: label, text, submit: opts.submit, keepValue: opts.keepValue });
        return { ...r, typed: Boolean(r.typed || r.ok) };
      },
      // Dedicated ad-skip: extension waits out the countdown,
      // trusted CDP click + synthetic + keyboard fallbacks,
      // verified ad-gone. Long timeout: countdown + pod ads.
      skipAd: async () => command({ type: "skip-ad",
        useCurrentTab: explicitCurrentTab, useOpenedTab,
        taskId: task ? task.id : undefined, __signal: signal }, 75000),
      scroll: async (direction) => actOwn({ type: "scroll", direction }),
      reload: async () => actOwn({ type: "reload" }),
      back: async () => actOwn({ type: "back" }),
      tryCaptchaCheckbox: async () => {
        const r = await command({ useCurrentTab: explicitCurrentTab, useOpenedTab, useOpenedTab, type: "captcha-checkbox", taskId: task ? task.id : undefined, __signal: signal }, 20000);
        return r && typeof r === "object" ? r : { attempted: false, solved: false };
      },
      fillForm: async (details) => {
        const r = await actOwn({ type: "fill-form", details: details || {} });
        return r && typeof r === "object" ? r : null;
      },
      narrate: options2.narrate || options.narrate,
      askApproval: options2.askApproval || options.askApproval,
    };
    const stepOut = (result) => ({ ok: result.ok, cancelled: Boolean(result.cancelled),
      message: (result.ok ? `${result.message} (in your Chrome)` : result.message)
        + stepTicks(result, request),
      steps: result.steps, askUser: result.askUser,
      secureCard: Boolean(result.secureCard), sensitive: result.sensitive,
      secureOrigin: result.secureOrigin, secureDestination: result.secureDestination,
      secureSubmit: result.secureSubmit, secureService: result.secureService,
      authForm: result.authForm, resumeState: result.resumeState,
      pairingCard: result.pairingCard, stoppedBeforeSubmit: result.stoppedBeforeSubmit,
      stoppedBeforeSend: result.stoppedBeforeSend,
      verification: result.verification });
    if (plan.kind === "chrome-downloads") {
      // Real downloads list from the user's Chrome (extension
      // 1.6.14+ downloads-state). Old extension = honest
      // reload message, noRetry — never a web lookup instead.
      const r = await command({ type: "downloads-state",
        taskId: task ? task.id : undefined, __signal: signal }, 15000)
        .catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
      if (r && r.ok && Array.isArray(r.downloads)) {
        return { ok: true, message: formatChromeDownloads(r.downloads),
          verification: { verified: true,
            evidence: `Chrome downloads list read via extension (${r.downloads.length} recent items)` } };
      }
      const err = String((r && (r.error || r.message)) || "");
      return { ok: false, noRetry: true,
        message: /unknown kelik command|reload kelik|cannot read chrome downloads/i.test(err)
          ? "I could not read your Chrome downloads — the Kelik extension needs a reload for this: open chrome://extensions, press Reload on Kelik (1.6.14), then ask again. I did not search the web instead."
          : `I could not read your Chrome downloads (${err || "no answer from the extension"}). I did not search the web instead.`,
        verification: { verified: false, evidence: "downloads-state failed; no web lookup substituted" } };
    }
    if (plan.kind === "close-app") {
      const name = target.toLowerCase()
        .replace(/^(close|quit|shut( down)?|exit|stop)\s+(the\s+)?/, "")
        .replace(/\s+(tab\s+)?(band karo|band kar do|band kardo|band kro)$/, "").replace(/\s+tab$/, "").trim();
      if (["youtube", "you tube", "song", "music"].includes(name)) {
        const r = await actOwn({ type: "close-tab", host: "youtube.com" });
        return { ok: Boolean(r.ok), message: r.message || "Closed the YouTube tab only — Chrome is untouched.",
          verification: { verified: Boolean(r.ok), evidence: "only the youtube.com tab was closed; Chrome process untouched" } };
      }
      return null; // explicit close Chrome etc.: executor path
    }
    if (plan.kind === "open-website" || plan.kind === "open-browser") {
      const url = /^https?:\/\//i.test(target) ? target
        : target && /\./.test(target) ? `https://${target}`
        : "https://www.google.com";
      const r = await actOwn({ type: "open-url", url });
      return { ok: r.ok, message: r.message };
    }
    if (plan.kind === "play-song") {
      // Step-by-step in the user's Chrome: YouTube home,
      // search-bar click, type, Search click, title-matched
      // result click, verify playing. No results/watch URL.
      const cleanedSong = cleanDestinationQuery(target)
        .replace(/^(play|put on|listen to|watch|chalao|lagao|sunao)(\s+(song|music|gaana))?\s+/i, "")
        .replace(/\s+(chalao|lagao|sunao)\s*$/i, "").trim()
        || cleanDestinationQuery(request)
          .replace(/^(play|put on|listen to|watch|chalao|lagao|sunao)(\s+(song|music|gaana))?\s+/i, "")
          .replace(/\s+(chalao|lagao|sunao)\s*$/i, "").trim();
      const song = cleanedSong && !/^(a|some|the)?\s*(song|music)?$/i.test(cleanedSong) ? cleanedSong : "Pasoori Ali Sethi Shae Gill";
      // Named site wins: Spotify/Facebook play never becomes YouTube.
      const site = stepBrowser.playSiteFromRequest(request);
      return stepOut(await stepBrowser.playSongStepByStep(stepAdapter, song,
        { site: site ? site.key : undefined, request }));
    }
    if (plan.kind === "google-sign-in"
        || (plan.kind === "fill-form" && ["sign-in","plan-target"].includes(googleRouting.detectGoogleSignInNeed(plan)?.reason))) {
      let info = {};
      try { info = JSON.parse(target || "{}"); } catch {}
      const need = googleRouting.detectGoogleSignInNeed(plan);
      const svc = googleRouting.SERVICES[info.service] || (need && need.service)
        || googleRouting.SERVICES.google;
      return stepOut(await stepBrowser.googleSignInStepByStep(stepAdapter, {
        serviceName: svc.name, service: svc.id, homeUrl: svc.homeUrl,
        email: info.email || (need && need.email) || formDetails.email || "",
        submit: info.submit === true || Boolean(need && need.submit),
        resume: plan.resumeState || undefined,
      }));
    }
    if (plan.kind === "gmail-compose") {
      let draft = {};
      try { draft = JSON.parse(target || "{}"); } catch {}
      return stepOut(await stepBrowser.gmailComposeStepByStep(stepAdapter, draft));
    }
    if (plan.kind === "facebook-post") {
      let post = {};
      try { post = JSON.parse(target || "{}"); } catch {}
      if (!post.text) {
        const quoted = /["\u201c]([^"\u201d]{1,2000})["\u201d]/.exec(request || "");
        post.text = quoted ? quoted[1].trim() : "";
      }
      return stepOut(await stepBrowser.facebookPostStepByStep(stepAdapter, post));
    }
    if (plan.kind === "read-page") {
      return stepOut(await stepBrowser.readPageStepByStep(stepAdapter));
    }
    if (plan.kind === "register-account") {
      let info = {};
      try { info = JSON.parse(target || "{}"); } catch {}
      return stepOut(await stepBrowser.registrationStepByStep(stepAdapter, {
        siteName: info.siteName || info.site || "the site",
        siteUrl: info.siteUrl || info.url || "",
        details: { ...formDetails, ...(info.details || {}) },
        resume: plan.resumeState || undefined, destination: "chrome",
      }));
    }
    if (plan.kind === "search-web") {
      const searchOpen = /^search\s+(vercel|github|gitlab|chatgpt|claude|canva|youtube|facebook|instagram|gmail|tiktok|netflix|linkedin)\s+(?:and|aur)\s+(?:open|kholo)\s+\1\b/i.exec(request);
      if (searchOpen) {
        const siteUrl2 = namedSiteFromRequest(`open ${searchOpen[1]}`);
        if (siteUrl2) {
          const r2 = await actOwn({ type: "open-url", url: siteUrl2 });
          return { ok: r2.ok, message: r2.ok ? `Opened ${searchOpen[1]} in your Chrome.` : r2.message };
        }
      }
      const q = cleanCombinedQuery(target || request) || cleanDestinationQuery(target || request);
      const typeInPage = /\bsearch\s+(box|bar)\b/i.test(request)
        || /^type\s+.+\s+in(to)?\s+(the\s+)?search/i.test(request);
      const onYouTube = /\byoutube\b/i.test(request) && !typeInPage;
      return stepOut(await stepBrowser.searchStepByStep(stepAdapter, q,
        typeInPage
          ? { currentPage: true, siteName: "this page", where: "your Chrome" }
          : onYouTube
            ? { siteName: "YouTube", siteUrl: "https://www.youtube.com/", where: "your Chrome" }
            : { siteName: "Google", siteUrl: "https://www.google.com/", where: "your Chrome" }));
    }
    if (plan.kind === "fill-form") {
      // "mere chrome pe form fill karo" / "Chrome mein jao aur
      // form bhar do": fill the form in the user's own Chrome.
      // A Chrome mention alone must never degrade to just
      // opening Chrome. Explicit Kelik Browser stays there.
      if (/kelik browser/i.test(request)) return null;
      let dictated = {};
      try { dictated = JSON.parse(target || "{}"); } catch {}
      const details = {};
      for (const k of ["name", "email", "phone", "username", "address", "city", "company", "message", "country", "language", "gender"]) {
        const v = dictated[k] ?? formDetails[k];
        if (typeof v === "string" && v.trim()) details[k] = v.trim().slice(0, 200);
      }
      const urdu = false;
      const resume = plan.resumeState || null;
      if (dictated.loginSite || (resume && resume.flow === "login")) {
        return stepOut(await stepBrowser.loginStepByStep(stepAdapter, {
          siteName: dictated.loginSite || (resume && resume.siteName) || "the site",
          siteUrl: dictated.siteUrl || (resume && resume.siteUrl) || "",
          email: details.email || (resume && resume.email) || "",
          details, submit: dictated.submit === true || Boolean(resume && resume.submit),
          resume: resume || undefined, destination: "chrome",
        }));
      }
      const r = await actOwn({ type: "fill-form", details, urdu });
      const secureEligible = Boolean(r && r.secureCard);
      return { ok: r.ok, message: r.message,
        secureCard: secureEligible,
        sensitive: r.sensitive, authForm: r.authForm,
        secureOrigin: secureEligible ? (r.origin || "") : undefined,
        secureDestination: secureEligible ? "chrome" : undefined,
        secureSubmit: secureEligible
          ? googleRouting.isSignInRequest(request) : undefined,
        verification: { verified: Boolean(r.verified),
          evidence: r.ok ? `extension form fill in user Chrome: ${(r.filled || []).join(", ")}` : "extension form fill not verified" } };
    }
    if (plan.kind === "play-game") {
      // Words of Wonders in the user's Chrome with Kelik's
      // cursor (Zain 2026-12-17). Other games return null and
      // run in Kelik Browser. Screenshot -> Kelik vision reads
      // the canvas wheel -> solver -> extension CDP drag with
      // visible cursor -> re-screenshot verifies accepted.
      let info = {};
      try { info = JSON.parse(target || "{}"); } catch {}
      if (info.game !== "words-of-wonders") return null;
      if (!info.currentPage) {
        const url = info.url || "https://www.crazygames.com/game/words-of-wonders";
        const opened = await actOwn({ type: "open-url", url, allowPath: true });
        if (!opened.ok) return { ok: false, message: `Word game Chrome mein nahi khula (${opened.message || "error"}).` };
        await new Promise((r) => setTimeout(r, options2.stepSettleMs ?? 3500));
      }
      const reader = options.wordGameVisionReader;
      const readState = async () => {
        await actOwn({ type: "word-game-cookie-reject" }).catch(() => null);
        let state = null;
        for (let i = 0; i < 4; i++) {
          const shot = await command({ useCurrentTab: explicitCurrentTab, useOpenedTab,
            type: "word-game-screenshot", taskId: task ? task.id : undefined,
            __signal: signal }, 30000).catch(() => null);
          if (!shot || !shot.ok || !shot.dataUrl || typeof reader !== "function")
            return { letters: [], confidence: 0, source: "chrome-screenshot-failed" };
          const png = Buffer.from(String(shot.dataUrl).split(",")[1] || "", "base64");
          // Viewport size from the snapshot route (CSS pixels).
          const snap = await stepAdapter.snapshot("word game").catch(() => null);
          const w = (snap && snap.viewport && snap.viewport.width) || 1280;
          const h = (snap && snap.viewport && snap.viewport.height) || 800;
          const text = await reader(png, w, h).catch(() => null);
          state = text ? wordAdapter.parseVisionState(text, w, h)
            : { letters: [], confidence: 0, source: "vision-unavailable" };
          if (state.letters.length >= 3) return state;
          const target2 = state.cookieReject || state.playButton;
          if (!target2) return state;
          await actOwn({ type: "word-game-click-point", ...target2,
            label: state.cookieReject ? "reject cookies" : "play" }).catch(() => null);
          await new Promise((r) => setTimeout(r, 2800));
        }
        return state || { letters: [], confidence: 0, source: "chrome" };
      };
      const result = await gameWords.playWordsStepByStep({
        readState,
        drag: async (points) => {
          const r = await command({ useCurrentTab: explicitCurrentTab, useOpenedTab,
            type: "word-game-drag",
            points: wordAdapter.interpolatePath(points, 24),
            taskId: task ? task.id : undefined, __signal: signal }, 60000);
          if (!r || !r.ok) throw new Error((r && r.error) || "drag failed");
          return r;
        },
        narrate: options2.narrate || options.narrate,
      }, {
        shouldStop: () => Boolean(signal && signal.aborted),
        narrate: options2.narrate || options.narrate,
        maxAttempts: info.maxAttempts,
      });
      return stepOut(result);
    }
    if (plan.kind === "mouse") {
      // Continuous reels watch in Chrome (Zain PC TikTok):
      // same loop as Kelik Browser, driven through extension
      // reels-state/open/next/play commands, until Stop.
      if (/^reels-watch\b/.test(String(target || "").toLowerCase())
        || reelsWatch.isReelsWatchRequest(request)) {
        const siteKey = reelsWatch.reelsSiteFromRequest(request)
          || (String(target || "").match(/reels-watch\s+(\w+)/) || [])[1] || null;
        if (siteKey && reelsWatch.REELS_SITES[siteKey]) {
          const opened = await actOwn({ type: "open-url",
            url: reelsWatch.REELS_SITES[siteKey] });
          if (!opened.ok) return { ok: false, noRetry: true, siteOpenFailed: true,
            message: `That site didn't open in your Chrome, so I didn't scroll on the previous tab. ${opened.message || ""}`.trim(),
            verification: { verified: false, evidence: "named reels site did not open in Chrome" } };
        }
        const probe = await actOwn({ type: "reels-state" }).catch(() => null);
        if (!probe || probe.ok === false) {
          const err = String((probe && (probe.error || probe.message)) || "");
          return { ok: false, noRetry: true,
            message: /unknown|not paired|did not answer|reload|purani/i.test(err)
              ? "The Chrome extension needs a reload for the reels watch loop — reload Kelik in chrome://extensions, reload the page, then ask again. Nothing was scrolled."
              : "I could not reach the reels page in your Chrome, so nothing was scrolled. Open TikTok there, then ask again.",
            verification: { verified: false, evidence: `reels-state unreachable in Chrome: ${err.slice(0, 120)}` } };
        }
        let firstState = probe.state || null;
        const result = await reelsWatch.runReelsWatchLoop({
          getState: async () => {
            if (firstState) { const s = firstState; firstState = null; return s; }
            const r = await actOwn({ type: "reels-state" }).catch(() => null);
            return r && r.state ? r.state : null;
          },
          openFeed: () => actOwn({ type: "reels-open" }).catch(() => null),
          next: (attempt) => actOwn({ type: "reels-next", attempt }).catch(() => null),
          play: () => actOwn({ type: "reels-play" }).catch(() => null),
          isStopped: () => Boolean(signal && signal.aborted),
          sleep: options2.reelsSleep, pollMs: options2.reelsPollMs,
          maxVideos: options2.reelsMaxVideos, maxMs: options2.reelsMaxMs,
        });
        return { ...result,
          message: result.ok ? `${result.message} (in your Chrome)` : result.message };
      }
      // Media control FIRST (Zain PC 2026-12-18): mute/pause
      // the already-playing Chrome tab — never open YouTube
      // again, never a click hunt. Verified by the extension.
      const mediaReq = `${request} ${target}`.toLowerCase();
      const mediaAction = /\bunmute\b|awaz (wapis|wapas|on)/.test(mediaReq) ? "unmute"
        : /\bmute\b|(awaz|awaaz|sound) band/.test(mediaReq) ? "mute"
        : (/\bpause\b|rok ?do|roko/.test(mediaReq) && /(song|gaana|video|youtube|music)/.test(mediaReq)) ? "pause" : null;
      if (mediaAction) {
        const r = await actOwn({ type: "media-control", action: mediaAction,
          host: /youtube|you tube/.test(mediaReq) ? "youtube.com" : "" });
        return { ok: Boolean(r && r.ok && r.verified),
          message: (r && r.message) || `I could not verify the tab was ${mediaAction}d, so I am not claiming it done.`,
          verification: { verified: Boolean(r && r.verified),
            evidence: (r && r.evidence) || `media ${mediaAction} not verified in Chrome` } };
      }
      const siteUrl = namedSiteFromRequest(request);
      if (siteUrl) {
        const opened = await actOwn({ type: "open-url", url: siteUrl });
        if (!opened.ok) return { ok: false, siteOpenFailed: true,
          message: `That site didn't open in your Chrome, so I didn't click or scroll on the previous tab. ${opened.message || ""}`.trim() };
      }
      if (/(skip\s+(ad|ads|add)|ad\s+(ko\s+)?skip)/i.test(request) || target === "skip ad")
        return stepOut(await stepBrowser.skipAdStepByStep(stepAdapter));
      if (/\b(next song|change (the )?song|song change|gaana badlo|dusra gaana)\b/i.test(request) || target === "next song")
        return stepOut(await stepBrowser.nextSongStepByStep(stepAdapter));
      if ((/\bsubscribe\b/i.test(request)||/\bsubscribe\b/i.test(target)) && !/\bunsubscribe\b/i.test(request+" "+target))
        return stepOut(await stepBrowser.subscribeStepByStep(stepAdapter));
      const scroll = /\bscroll\s+(down|up)\b/i.exec(request);
      if (scroll) { const r = await act({ type: "scroll", direction: scroll[1].toLowerCase() }); return { ok: r.ok, message: r.message }; }
      const m = /^(.+?)\s+(?:(?:par|py|pe)\s+)?click\s+(?:karo|kar do)$/i.exec(request)
        || /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)\s*$/i.exec(request)
        || /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)\s*$/i.exec(target);
      if (m) {
        // Chrome named = destination, never part of the label:
        // "click sign in in my chrome" -> "sign in";
        // "chrome mein sign in click karo" -> "sign in".
        const label = m[1].toLowerCase()
          .replace(/^(open|kholo|khol do|launch|go to)\s+(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp|vercel|github|gitlab|chatgpt|claude|canva)\s+(and|aur|phir|then)\s+/, "")
          .replace(/^(youtube|you tube|facebook|gmail|google|instagram|tiktok|twitter|linkedin|netflix|spotify|whatsapp)\s+(kholo|khol do|open karo)\s+(aur|and|phir|then)\s+/, "")
          .replace(/\b(mere|meri|my)\s+(google\s+)?chrome\s+(pe|par|mein|main|me)\b/g, " ")
          .replace(/\bchrome\s+(pe|par|mein|main|me)\b/g, " ")
          .replace(/\s+(in|on|inside)\s+(my\s+|the\s+|your\s+)?(google\s+)?chrome$/, "")
          .replace(/\s+(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|this page|the page|page)$/, "")
          .replace(/\s+(button|link)$/, "").replace(/\s+/g, " ").trim();
        if (label && !/^(button|link)$/.test(label)) {
          let r = await actOwn({ type: "click", label });
          if (!r.ok) {
            // Item may be below the fold (project cards): scroll
            // once and retry the same visible-text click.
            await actOwn({ type: "scroll", direction: "down" }).catch(() => null);
            r = await actOwn({ type: "click", label });
          }
          if (r.ok || wantsLatestRelease(request)) {
            let after = await stepAdapter.snapshot(label).catch(() => null);

            if (wantsLatestRelease(request)) {
              let snap = after;
              if (!repoPageVerified(snap, label)) {
                await actOwn({ type: "click", label: "Search or jump to" }).catch(() => null);
                await actOwn({ type: "type", field: "Search", text: label, submit: true }).catch(() => null);
                await actOwn({ type: "click", label }).catch(() => null);
                snap = await stepAdapter.snapshot(label).catch(() => snap);
              }
              if (repoPageVerified(snap, label)) {
                let info = extractReleaseInfo(snap);
                if (!releasePageVerified(snap, label)) {
                  await actOwn({ type: "click", label: "Releases" }).catch(() => null);
                  snap = await stepAdapter.snapshot(label).catch(() => snap);
                  info = extractReleaseInfo(snap);
                }
                if (!releasePageVerified(snap, label) && info.version) {
                  await actOwn({ type: "click", label: info.version }).catch(() => null);
                  snap = await stepAdapter.snapshot(label).catch(() => snap);
                  info = extractReleaseInfo(snap);
                }
                if (!releasePageVerified(snap, label)) {
                  await actOwn({ type: "click", label: "Assets" }).catch(() => null);
                  snap = await stepAdapter.snapshot(label).catch(() => snap);
                  info = extractReleaseInfo(snap);
                }
                if (releasePageVerified(snap, label))
                  return { ok: true,
                    message: `Opened the ${label} repository and its latest release ${info.version} in your Chrome. Attached files: ${info.assets.join(", ")}.`,
                    verification: { verified: true,
                      evidence: `repo+release pages verified (${snap.url}); version ${info.version}; assets ${info.assets.join(", ")}` } };
              }
              return { ok: false,
                message: `I could not open the ${label} repository's latest release in your Chrome and read its version and attached files, so I am not claiming it done.`,
                verification: { verified: false, evidence: "latest release version/assets not verified on release page" } };
            }
            if (wantsDeploymentStatus(request)) {
              let status = extractDeploymentStatus(after);
              if (!status) {
                await actOwn({ type: "click", label: "Deployments" }).catch(() => null);
                after = await stepAdapter.snapshot(label).catch(() => after);
                status = extractDeploymentStatus(after);
              }
              if (status && projectPageVerified(after, label))
                return { ok: true,
                  message: `Opened the ${label} project in your Chrome. Latest deployment status: ${status}.`,
                  verification: { verified: true,
                    evidence: `project page verified (${after.url || label}); deployment status read from page: ${status}` } };
              return { ok: false,
                message: `I opened ${label} in your Chrome, but I could not read the latest deployment status from the project page, so I am not claiming it done.`,
                verification: { verified: false, evidence: "deployment status not found on project page" } };
            }
            const openedItem = after && new RegExp(label.replace(/[^a-z0-9]+/gi, "[-_ ]?"), "i")
              .test(`${after.url || ""} ${after.title || ""}`);
            return { ok: true, message: openedItem
              ? `Opened ${label} in your Chrome.`
              : r.message,
              verification: { verified: true, evidence: openedItem
                ? `after click, tab shows ${label}: ${after.url}` : "click verified by page change" } };
          }
          // "click on vercel" while already on vercel.com: no
          // such control, but the goal state is already true —
          // say so and ask the next step, never generic fail.
          const snapNow = await stepAdapter.snapshot(label).catch(() => null);
          if (snapNow && label && String(snapNow.url || "").toLowerCase().includes(label.replace(/\s+/g, "")))
            return { ok: true, askUser: true,
              message: `You're already on ${label} in your Chrome. Which project or page should I open there?` };
          return { ok: false, message: `I looked on this page but couldn't find "${label}" to click. Nothing was clicked.` };
        }
      }
    }
    return null;
  }

  function json(res, code, value) {
    if (res.writableEnded) return;
    res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(value));
  }
  function readBody(req, done) {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 4500000) req.destroy(); });
    req.on("end", () => done(body));
  }

  // Host must be loopback (DNS-rebinding) and a browser Origin,
  // when present, must be the extension itself — a website the
  // user visits must not reach /pair (code guessing/DoS) at all.
  const bridgeRequestAllowed = (req) => {
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/.test(
      String(req.headers.host || "").trim().toLowerCase())) return false;
    const origin = String(req.headers.origin || "");
    return !origin || /^(chrome-extension|moz-extension):\/\//.test(origin);
  };
  const server = createServer((req, res) => {
    if (!bridgeRequestAllowed(req)) { json(res, 403, { ok: false, error: "Blocked." }); return; }
    const url = new URL(req.url, "http://127.0.0.1");
    // Pairing: the only unauthenticated route, code-gated above.
    if (req.method === "POST" && url.pathname === "/pair") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        const r = tryPair(d.code);
        json(res, r.ok ? 200 : 403, r);
      });
      return;
    }
    if (!authed(req)) { json(res, 401, { ok: false, error: "Not paired. Open Kelik Settings for a pairing code." }); return; }
    lastSeenAt = Date.now();
    extVersion = String(req.headers["x-kelik-extension-version"] || extVersion || "");
    if (req.headers["x-kelik-host-access"] != null)
      extHostAccess = req.headers["x-kelik-host-access"] === "1";
    if (req.method === "GET" && url.pathname === "/ping") { json(res, 200, { ok: true, paused, mirrorWanted }); return; }
    if (req.method === "POST" && url.pathname === "/mirror") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        if (typeof d.image === "string" && d.image.startsWith("data:image/") && d.image.length < 4000000)
          mirrorFrame = { image: d.image, url: String(d.url || ""), title: String(d.title || ""), at: Date.now() };
        json(res, 200, { ok: true, mirrorWanted });
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/mirror-tabs") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        if (Array.isArray(d.tabs)) mirrorTabs = d.tabs.slice(0, 24).map((t) => ({
          id: Number(t.id), title: String(t.title || "").slice(0, 140),
          url: String(t.url || "").slice(0, 400), active: Boolean(t.active) }));
        if (d.selectedId != null) mirrorSelected = Number(d.selectedId);
        json(res, 200, { ok: true, mirrorWanted });
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/mirror-stats") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        mirrorStats = { fps: Number(d.fps) || 0, mode: String(d.mode || ""),
          reason: String(d.reason || "").slice(0, 200), at: Date.now() };
        json(res, 200, { ok: true, mirrorWanted });
      });
      return;
    }
    if (req.method === "POST" && url.pathname === "/pause") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        paused = Boolean(d.paused);
        json(res, 200, { ok: true, paused });
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/next") {
      if (queue.length) { const entry = queue.shift(); if (entry) { waiting.set(entry.id, entry); json(res, 200, { id: entry.id, command: entry.command, mirrorWanted }); } return; }
      // Single poll socket: a new long-poll replaces any stale
      // one (worker restarted / alarm woke a second loop), so
      // commands are never split across competing pollers.
      while (pollers.length) { const stale = pollers.shift(); json(stale, 200, { id: null, command: null, mirrorWanted, replaced: true }); }
      pollers.push(res);
      const timer = setTimeout(() => {
        const i = pollers.indexOf(res); if (i >= 0) pollers.splice(i, 1);
        json(res, 200, { id: null, command: null, mirrorWanted });
      }, LONG_POLL_MS);
      res.on("close", () => { clearTimeout(timer); const i = pollers.indexOf(res); if (i >= 0) pollers.splice(i, 1); });
      return;
    }
    if (req.method === "POST" && url.pathname === "/result") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        const entry = waiting.get(d.id);
        if (entry) { waiting.delete(d.id); clearTimeout(entry.timer); entry.resolve(d.result || { ok: false, error: "Empty result." }); }
        json(res, 200, { ok: true });
      });
      return;
    }
    json(res, 404, { ok: false, error: "Unknown extension route." });
  });

  server.on("upgrade", (req, socket) => {
    if (!bridgeRequestAllowed(req)) { socket.destroy(); return; }
    const url = new URL(req.url, "http://127.0.0.1");
    const key = req.headers["sec-websocket-key"];
    if (!key || !["/mirror-producer", "/mirror-consumer"].includes(url.pathname)) {
      socket.destroy(); return;
    }
    if (url.pathname === "/mirror-consumer") {
      const ticket = url.searchParams.get("ticket") || "";
      const exp = mirrorTickets.get(ticket);
      mirrorTickets.delete(ticket);
      if (!exp || exp < Date.now()) { socket.destroy(); return; }
    }
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
      + `Connection: Upgrade\r\nSec-WebSocket-Accept: ${wsAcceptKey(key)}\r\n\r\n`);
    lastSeenAt = Date.now();
    if (url.pathname === "/mirror-consumer") {
      mirrorConsumers.add(socket);
      wsAttach(socket, () => {}, () => mirrorConsumers.delete(socket));
      return;
    }
    // Producer: first text message must carry the pairing token.
    let authedProducer = false;
    wsAttach(socket, (opcode, payload) => {
      if (!authedProducer) {
        let d = {}; try { d = JSON.parse(payload.toString("utf8")); } catch {}
        const given = Buffer.from(hash(String(d.token || "")));
        const want = Buffer.from(tokenHash || "");
        authedProducer = Boolean(tokenHash) && given.length === want.length
          && timingSafeEqual(given, want);
        if (!authedProducer) { socket.destroy(); return; }
        mirrorProducer = socket;
        return;
      }
      lastSeenAt = Date.now();
      if (opcode === 2) { // JPEG frame -> relay, drop stale
        for (const c of mirrorConsumers) wsSend(c, 2, payload);
      } else if (opcode === 1) {
        let d = {}; try { d = JSON.parse(payload.toString("utf8")); } catch {}
        if (d.type === "stats") mirrorStats = { fps: Number(d.fps) || 0,
          mode: String(d.mode || "realtime"), reason: "", at: Date.now() };
      }
    }, () => { if (mirrorProducer === socket) mirrorProducer = null; });
  });

  function listen(port = EXTENSION_PORT) {
    if (listening) return Promise.resolve(true);
    return new Promise((resolve) => {
      const onError = (err) => {
        listening = false;
        listenError = String((err && err.code) || (err && err.message) || "listen failed");
        resolve(false); // port busy: honest status, app still starts; repair retries
      };
      server.once("error", onError);
      server.listen(port, "127.0.0.1", () => {
        server.removeListener("error", onError);
        listening = true; listenError = "";
        resolve(true);
      });
    });
  }

  /** One-tap repair: restart bridge listener if down, report
   * clear state. Pairing itself is never wiped by repair. */
  async function repair() {
    if (!listening) await listen();
    const st = status();
    return { ...st, ok: listening,
      message: !listening
        ? "Kelik could not start the Chrome bridge (port busy). Close any other Kelik window, then press Repair again."
        : st.needsExtensionUpdate ? "The extension is out of date: open chrome://extensions in Chrome, turn on Developer mode, press Reload on the Kelik extension, then reload the page — the cursor will appear. Pairing is saved, no new code needed."
        : st.connected ? "Chrome is connected. Pairing is saved — it survives restart and update."
        : st.paired ? "Pairing is saved. Open your Chrome (Kelik extension enabled) and it reconnects by itself — no new code needed."
        : "Chrome is not paired yet. Make a pairing code and type it into the Kelik extension popup in Chrome." };
  }

  /** Secure-card password into the user's Chrome tab. */
  async function fillSecurePassword(password, binding) {
    if (!connected() && typeof options.sendCommand !== "function") return null;
    const b = binding && typeof binding === "object" ? binding
      : { submit: Boolean(binding) };
    return act({ type: "secure-password", password: String(password || ""),
      submit: b.submit === true, expectedOrigin: b.origin || "" });
  }

  return { server, listen, status, startPairing, disconnect, command, act, routePlan, connected, repair, fillSecurePassword, cancelTask,
    snapshotCurrent: async () => snapshot({}),
    setPaused: (p) => { paused = Boolean(p); },
    setMirrorWanted: (w) => {
      mirrorWanted = Boolean(w);
      if (!mirrorWanted) { mirrorFrame = null; mirrorStats = null; }
      // Fire-and-forget: extension starts/stops the realtime
      // stream; result arrives as frames + stats, not a claim.
      if (tokenHash) command({ type: mirrorWanted ? "mirror-start" : "mirror-stop" }, 20000).catch(() => {});
      return { ok: true, mirrorWanted };
    },
    getMirror: () => ({ ok: Boolean(mirrorFrame) || Boolean(mirrorProducer), mirrorWanted,
      frame: mirrorFrame, tabs: mirrorTabs, selectedId: mirrorSelected,
      stats: mirrorStats, streaming: Boolean(mirrorProducer), userControl,
      connected: connected(), paused,
      stale: mirrorStats ? Date.now() - mirrorStats.at > 4000
        : mirrorFrame ? Date.now() - mirrorFrame.at > 4000 : true }),
    mirrorTicket: () => { const t = randomBytes(18).toString("hex");
      mirrorTickets.set(t, Date.now() + 60000); return { ok: true, ticket: t, port: EXTENSION_PORT }; },
    mirrorSelect: (tabId) => command({ type: "mirror-select", tabId: Number(tabId) }, 20000),
    setUserControl: (on) => { userControl = Boolean(on); return { ok: true, userControl }; },
    mirrorInput: (input) => {
      // Input lock (Zain): while Kelik has control the user
      // cannot click/type in the mirror — Take control first.
      if (!userControl) return Promise.resolve({ ok: false, locked: true,
        message: "Kelik has control — press Take control to click or type here." });
      return command({ type: "mirror-input", input }, 15000);
    },
    mirrorClick: (x, y) => {
      if (!userControl) return Promise.resolve({ ok: false, locked: true,
        message: "Kelik has control — press Take control to click or type here." });
      return act({ type: "click-at", x, y });
    } };
}

module.exports = { createExtensionBridge, EXTENSION_PORT, cleanDestinationQuery, cleanCombinedQuery, combinedPlayQuery, formatChromeDownloads };
