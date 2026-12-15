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

const EXTENSION_PORT = 47653;
const PAIR_TTL_MS = 5 * 60 * 1000;
const MAX_PAIR_ATTEMPTS = 5;
const COMMAND_TIMEOUT_MS = 30000;
const LONG_POLL_MS = 25000;

const hash = (s) => createHash("sha256").update(String(s)).digest("hex");

function createExtensionBridge(options = {}) {
  const storePath = options.storePath || null;
  let tokenHash = null;
  try {
    if (storePath && fs.existsSync(storePath)) {
      const saved = JSON.parse(fs.readFileSync(storePath, "utf8"));
      if (saved && typeof saved.tokenHash === "string") tokenHash = saved.tokenHash;
    }
  } catch { tokenHash = null; }
  const persist = () => {
    if (!storePath) return;
    try { fs.writeFileSync(storePath, JSON.stringify({ tokenHash }), { mode: 0o600 }); } catch {}
  };

  let pairCode = null; // { code, expiresAt, attempts }
  let lastSeenAt = 0;
  let paused = false; // user takeover / Stop pressed in popup
  const queue = []; // { id, command, resolve, timer }
  const waiting = new Map(); // id -> entry (sent, awaiting result)
  const pollers = []; // res objects long-polling /next
  let nextId = 1;

  const connected = () => Boolean(tokenHash) && Date.now() - lastSeenAt < 45000;

  function status() {
    return {
      paired: Boolean(tokenHash),
      connected: connected(),
      paused,
      port: EXTENSION_PORT,
      pairCodeActive: Boolean(pairCode && pairCode.expiresAt > Date.now()),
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
    persist();
    lastSeenAt = Date.now();
    paused = false;
    return { ok: true, token };
  }

  function disconnect() {
    tokenHash = null; pairCode = null; paused = false; persist();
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
      json(res, 200, { id: entry.id, command: entry.command });
    }
  }

  /** Send one command to the extension; resolves its raw result. */
  function command(cmd, timeoutMs = COMMAND_TIMEOUT_MS) {
    if (!tokenHash) return Promise.resolve({ ok: false, error: "Chrome extension is not paired.", notPaired: true });
    if (paused && cmd.type !== "ping") return Promise.resolve({ ok: false, error: "You pressed Stop / took control in Chrome, so Kelik is paused there. Press Resume in the Kelik extension popup, then ask again.", paused: true });
    return new Promise((resolve) => {
      const entry = { id: nextId++, command: cmd, resolve, timer: null };
      entry.timer = setTimeout(() => {
        const qi = queue.indexOf(entry); if (qi >= 0) queue.splice(qi, 1);
        waiting.delete(entry.id);
        resolve({ ok: false, error: "Chrome extension did not answer. Is Chrome open with the Kelik extension enabled?" });
      }, timeoutMs);
      queue.push(entry);
      flushPollers();
    });
  }

  const snapshot = async () => {
    const r = await command({ type: "read-page" }, 10000);
    return r && r.ok ? r.page : null;
  };
  const changed = (a, b) => Boolean(a && b) && (a.url !== b.url || a.title !== b.title || a.fingerprint !== b.fingerprint);

  /**
   * Verified actions. Success wording only after an observable
   * change in the user's Chrome tab.
   */
  async function act(cmd) {
    if (cmd.type === "open-url") {
      const r = await command(cmd);
      if (!r.ok) return r;
      const page = await snapshot();
      const host = (() => { try { return new URL(cmd.url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
      const verified = Boolean(page && host && page.url.includes(host));
      return verified
        ? { ok: true, verified: true, message: `Opened ${cmd.url} in your Chrome.`, page }
        : { ok: false, verified: false, message: `I asked Chrome to open ${cmd.url} but couldn't confirm it opened. Nothing is being claimed as done.` };
    }
    if (cmd.type === "click") {
      const before = await snapshot();
      const r = await command(cmd);
      if (!r.ok) return { ...r, message: r.error || `I could not find "${cmd.label}" in your Chrome tab. Nothing was clicked.` };
      await new Promise((res) => setTimeout(res, 700));
      const after = await snapshot();
      const verified = changed(before, after) || Boolean(r.stateChanged);
      return verified
        ? { ok: true, verified: true, message: `Clicked ${cmd.label} in your Chrome.`, page: after }
        : { ok: false, verified: false, message: `I clicked ${cmd.label} in your Chrome but the page did not change, so I couldn't confirm it worked.` };
    }
    if (cmd.type === "type") {
      const r = await command(cmd);
      if (!r.ok) return { ...r, message: r.error || "I could not type there." };
      const verified = r.valueMatches === true;
      return verified
        ? { ok: true, verified: true, message: `Typed into ${r.fieldLabel || "the field"} in your Chrome.` }
        : { ok: false, verified: false, message: "I typed, but couldn't confirm the text is in the field." };
    }
    if (cmd.type === "scroll") {
      const r = await command(cmd);
      if (!r.ok) return { ...r, message: r.error || "I could not scroll." };
      const verified = Math.abs((r.scrollYAfter || 0) - (r.scrollYBefore || 0)) > 20;
      return verified
        ? { ok: true, verified: true, message: `Scrolled ${cmd.direction || "down"} in your Chrome.` }
        : { ok: false, verified: false, message: "The page did not scroll — it may already be at the end." };
    }
    const r = await command(cmd);
    return r.ok ? { ...r, message: r.message || "Done in your Chrome." } : { ...r, message: r.error || "That did not work in Chrome." };
  }

  /**
   * Route a browser plan to the extension when connected;
   * otherwise return null so the caller uses Kelik Browser.
   */
  async function routePlan(plan) {
    if (!connected()) return null;
    const target = String(plan.target || "").trim();
    const request = String(plan.request || "");
    if (plan.kind === "open-website" || plan.kind === "open-browser") {
      const url = /^https?:\/\//i.test(target) ? target
        : target && /\./.test(target) ? `https://${target}`
        : "https://www.google.com";
      const r = await act({ type: "open-url", url });
      return { ok: r.ok, message: r.message };
    }
    if (plan.kind === "search-web") {
      const q = target || request;
      const r = await act({ type: "open-url", url: `https://www.google.com/search?q=${encodeURIComponent(q)}` });
      return { ok: r.ok, message: r.ok ? `Searching for ${q} in your Chrome.` : r.message };
    }
    if (plan.kind === "mouse") {
      const scroll = /\bscroll\s+(down|up)\b/i.exec(request);
      if (scroll) { const r = await act({ type: "scroll", direction: scroll[1].toLowerCase() }); return { ok: r.ok, message: r.message }; }
      const m = /\bclick\s+(?:on\s+)?(?:the\s+|any\s+|a\s+)?(.+?)\s*$/i.exec(request);
      if (m) {
        const label = m[1].toLowerCase()
          .replace(/\s+(in|on|inside)\s+(the\s+|your\s+)?(kelik browser|browser|chrome|this page|the page|page)$/, "")
          .replace(/\s+(button|link)$/, "").trim();
        if (label && !/^(button|link)$/.test(label)) {
          const r = await act({ type: "click", label });
          return { ok: r.ok, message: r.message };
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
    req.on("data", (c) => { body += c; if (body.length > 262144) req.destroy(); });
    req.on("end", () => done(body));
  }

  const server = createServer((req, res) => {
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
    if (req.method === "GET" && url.pathname === "/ping") { json(res, 200, { ok: true, paused }); return; }
    if (req.method === "POST" && url.pathname === "/pause") {
      readBody(req, (body) => {
        let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
        paused = Boolean(d.paused);
        json(res, 200, { ok: true, paused });
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/next") {
      if (queue.length) { flushPollers(); const entry = queue.shift(); if (entry) { waiting.set(entry.id, entry); json(res, 200, { id: entry.id, command: entry.command }); } return; }
      pollers.push(res);
      const timer = setTimeout(() => {
        const i = pollers.indexOf(res); if (i >= 0) pollers.splice(i, 1);
        json(res, 200, { id: null, command: null });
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

  function listen(port = EXTENSION_PORT) {
    return new Promise((resolve) => {
      server.once("error", () => resolve(false)); // port busy: honest status, app still starts
      server.listen(port, "127.0.0.1", () => resolve(true));
    });
  }

  return { server, listen, status, startPairing, disconnect, command, act, routePlan, connected, setPaused: (p) => { paused = Boolean(p); } };
}

module.exports = { createExtensionBridge, EXTENSION_PORT };
