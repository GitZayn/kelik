"use strict";
/**
 * Kelik desktop local server.
 *
 * Serves the exact Kelik Voice interface the CLI serves
 * (`kelik voice-app`): the page and the session logic come from
 * dist/agent/voice-interface.js, injected by main.cjs. This file
 * only owns the HTTP shell, bound to 127.0.0.1, so the desktop
 * window and the browser page can never drift apart.
 *
 * Routes: `/` voice page, `/settings` graphical Settings page
 * (inside Kelik — never the raw JSON file in an external editor),
 * `POST /api/voice`, `GET|POST /api/settings`,
 * `POST /api/listen` (Windows' built-in speech recognizer; 501
 * elsewhere so the page falls back to browser speech).
 *
 * Honest contract, same as the CLI: an approved PC action is
 * returned as a plan for the host. Nothing here runs PC actions
 * and nothing pretends one ran. Permission decisions stay in the
 * voice session (deny by default, Allow once / Deny, once only).
 */
const { createServer } = require("node:http");
const { cleanUserError, cleanUserMessage } = require("./error-log.cjs");

function withTimeout(promise, ms, label) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(label + " timed out after " + Math.round(ms/1000) + " seconds.")), ms))]);
}
function readBody(req, done, limit = 262144) {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > limit) req.destroy();
  });
  req.on("end", () => done(body));
}

/**
 * The saved model API key lives only in the local settings
 * file. The settings API never returns it — only whether one
 * is saved and its last 4 characters.
 */
function redactSettings(settings) {
  const copy = JSON.parse(JSON.stringify(settings || {}));
  const key = copy.model && copy.model.apiKey;
  if (copy.model) {
    delete copy.model.apiKey;
    copy.model.apiKeySaved = Boolean(key);
    if (key) copy.model.apiKeyHint = "••••" + String(key).slice(-4);
  }
  if (copy.connectors) for (const c of Object.values(copy.connectors)) { if (c) { delete c.accessToken; delete c.refreshToken; } }
  const azureKey = copy.voice && copy.voice.azureKey;
  if (copy.voice) {
    delete copy.voice.azureKey;
    copy.voice.azureKeySaved = Boolean(azureKey);
    if (azureKey) copy.voice.azureKeyHint = "••••" + String(azureKey).slice(-4);
  }
  return copy;
}

/** Blank key field keeps the saved key; "__REMOVE__" deletes it. */
function mergeApiKey(current, incoming) {
  const next = incoming && typeof incoming === "object" ? incoming : {};
  next.model = next.model && typeof next.model === "object" ? next.model : {};
  if (next.model.apiKey === "__REMOVE__") delete next.model.apiKey;
  else if (!next.model.apiKey && current && current.model && current.model.apiKey) {
    next.model.apiKey = current.model.apiKey;
  }
  // Connector tokens never round-trip through the page.
  if (current && current.connectors) {
    next.connectors = next.connectors && typeof next.connectors === "object" ? next.connectors : JSON.parse(JSON.stringify(current.connectors));
    for (const [id, stored] of Object.entries(current.connectors)) {
      const n = next.connectors[id];
      if (n && stored && !n.accessToken && stored.accessToken && n.connected) { n.accessToken = stored.accessToken; n.refreshToken = stored.refreshToken; n.expiresAt = stored.expiresAt; }
    }
  }
  next.voice = next.voice && typeof next.voice === "object" ? next.voice : {};
  if (next.voice.azureKey === "__REMOVE__") delete next.voice.azureKey;
  else if (!next.voice.azureKey && current && current.voice && current.voice.azureKey) {
    next.voice.azureKey = current.voice.azureKey;
  }
  return next;
}

/**
 * Knowledge + memory context for the brain goal, assembled ONLY by
 * the voice module's context builder: official knowledge (top
 * retrieved chunks, capped, cited, version-pinned) and the
 * consent-gated long-memory pack stay separately labelled.
 * Knowledge is included only when relevant retrieval found it;
 * memory only when consent is on. The inline fallback below keeps
 * older voice builds honest (memory only, retention-aware).
 * Neither ever goes into web search queries — only the brain goal.
 */
function chatContextPack(text, settings, voice) {
  try {
    if (voice && typeof voice.buildChatContext === "function") {
      return voice.buildChatContext(text, settings, { includeNotFoundKnowledge: false }).text || "";
    }
  } catch {}
  return longMemoryPack(settings, voice);
}
function longMemoryPack(settings, voice) {
  try {
    if (voice && typeof voice.longMemoryContextPack === "function") {
      return voice.longMemoryContextPack(settings) || "";
    }
  } catch {}
  const lm = settings && settings.longMemory;
  if (!lm || lm.consent !== true || !Array.isArray(lm.items) || !lm.items.length) return "";
  const retentionDays = typeof lm.retentionDays === "number" ? lm.retentionDays : 90;
  const lines = lm.items
    .filter((i) => i && typeof i.text === "string" && i.text.trim())
    .filter((i) => !(i.kind === "episodic" && retentionDays > 0 && i.at > 0 && Date.now() - i.at > retentionDays * 86400000))
    .slice(0, 50)
    .map((i) => `- (${i.kind || "fact"}) ${String(i.text).slice(0, 500)}`);
  return lines.length
    ? "Long-term memory (saved by the user on this computer; use only when relevant, never mention it unprompted):\n" + lines.join("\n")
    : "";
}

/** Fallback remember-command parser (voice module normally owns it). */
function parseRememberFallback(text) {
  const t = String(text || "").trim().replace(/^(hey |hi |hello )?(kelik)[, ]*/i, "");
  const m = /^remember(?:\s+that)?\s+(.+)$/i.exec(t)
    || /^(?:yaad rakho|yaad rakhna|yaad kar lo)(?:\s+ke|\s+ki)?\s+(.+)$/i.exec(t)
    || /^(.+?)\s+yaad rakho$/i.exec(t);
  if (!m) return null;
  const item = (m[1] || "").trim().replace(/[.!]+$/, "").trim();
  return item.length >= 3 && !/^(me|that|this|it)$/i.test(item) ? item.slice(0, 500) : null;
}

function json(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

/**
 * options: { settings: { load(), save(next) }, settingsHtml,
 *            listen(language) -> Promise<ListenResult> }
 */
function createKelikDesktopServer(voice, version, onApproved, options = {}) {
  if (!voice || typeof voice.voiceInterfaceHtml !== "function") {
    throw new Error("Kelik desktop: voice interface module is missing. Run npm run build in the Kelik folder first.");
  }
  let session = voice.createVoiceSession();
  // Hearing engine (Whisper) install state for progress polling.
  const engineState = { installing: false, percent: 0, error: "" };
  // Error log: real error to the log file (options.onError),
  // clean message to the user — never internal detail.
  const logError = (code, e, route, token) => {
    try { if (typeof options.onError === "function") options.onError(code, e, route, token || null); } catch {}
  };
  const server = createServer((req, res) => {
    // Local login: profile lives only on this PC (options.login).
    // Gate only when the user created a profile and turned lock on.
    const login = options.login;
    const cookieToken = () => { const m = String(req.headers.cookie || "").match(/kelik_local_session=([^;]+)/); return m ? decodeURIComponent(m[1]) : null; };
    const setSession = (token) => ({ "set-cookie": `kelik_local_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${12*60*60}` });
    if (login && req.method === "GET" && req.url === "/login") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(login.html(version || "")); return;
    }
    if (login && req.url.startsWith("/api/login")) {
      if (req.method === "GET" && req.url === "/api/login/status") { json(res, 200, login.store.status()); return; }
      readBody(req, async (body) => {
        try {
          const d = JSON.parse(body || "{}");
          if (req.url === "/api/login/create") { const r = login.store.create(d); res.writeHead(200, { "content-type": "application/json", ...setSession(r.token) }); res.end(JSON.stringify({ ok: true, recoveryCode: r.recoveryCode, status: r.status })); return; }
          if (req.url === "/api/login/recover") { const r = login.store.recover(d.username || "", d.recoveryCode || "", d.newPassword || ""); res.writeHead(200, { "content-type": "application/json", ...setSession(r.token) }); res.end(JSON.stringify({ ok: true, recoveryCode: r.recoveryCode, status: r.status })); return; }
          if (req.url === "/api/login/logout") { login.store.sessions.destroy(cookieToken()); res.writeHead(200, { "content-type": "application/json", "set-cookie": "kelik_local_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" }); res.end(JSON.stringify({ ok: true })); return; }
          if (req.url === "/api/login/lock") { json(res, 200, login.store.setLock(Boolean(d.enabled))); return; }
          const r = login.store.login(d.username || "", d.password || "");
          res.writeHead(200, { "content-type": "application/json", ...setSession(r.token) }); res.end(JSON.stringify({ ok: true, status: r.status }));
        } catch (e) { logError("local_login_failed", e, req.url); json(res, 400, { error: cleanUserError(e) }); }
      });
      return;
    }
    // Kelik account (central): options.account proxies to the
    // accounts endpoint; the session token stays in an HttpOnly
    // cookie on this PC and is never exposed to the page.
    const account = options.account;
    const accountToken = () => { const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/); return m ? decodeURIComponent(m[1]) : null; };
    if (account && req.url.startsWith("/api/account")) {
      if (req.method === "GET" && req.url === "/api/account/status") {
        const token = accountToken();
        if (!token) { json(res, 200, { user: null, email: account.email ? account.email() : "" }); return; }
        Promise.resolve(account.me(token)).then(
          (r) => json(res, 200, { user: r.user || null, email: r.user ? r.user.email : "" }),
          () => json(res, 200, { user: null, email: account.email ? account.email() : "" }));
        return;
      }
      readBody(req, async (body) => {
        try {
          const d = JSON.parse(body || "{}");
          if (req.url === "/api/account/logout") {
            const token = accountToken();
            if (token) await account.logout(token).catch(() => {});
            res.writeHead(200, { "content-type": "application/json", "set-cookie": "kelik_account_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" });
            res.end(JSON.stringify({ ok: true })); return;
          }
          if (req.url === "/api/account/forgot") {
            const r = await account.forgot(d.email || "");
            json(res, 200, { ok: true, message: r.message }); return;
          }
          if (req.url === "/api/account/reset") {
            const r = await account.reset(d.email || "", d.code || "", d.newPassword || "");
            json(res, 200, { ok: true, message: r.message }); return;
          }
          if (req.url === "/api/account/verify/resend") {
            const r = await account.resendVerification(d.email || "");
            json(res, 200, { ok: true, message: r.message }); return;
          }
          const r = req.url === "/api/account/signup"
            ? await account.signup(d.email || "", d.password || "", d.displayName || "")
            : req.url === "/api/account/verify"
              ? await account.verify(d.email || "", d.code || "")
              : await account.login(d.email || "", d.password || "");
          if (r.verificationRequired) { // register: emailed code still to enter, no session yet
            json(res, 200, { ok: true, verificationRequired: true, email: r.email, message: r.message }); return;
          }
          if (account.remember && r.user) account.remember(r.user);
          res.writeHead(200, { "content-type": "application/json", "set-cookie": `kelik_account_session=${encodeURIComponent(r.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30*24*60*60}` });
          res.end(JSON.stringify({ ok: true, user: r.user }));
        } catch (e) {
          logError("account_failed", e, req.url, accountToken());
          if (e && e.data && e.data.verificationRequired)
            json(res, 403, { error: cleanUserError(e), verificationRequired: true, email: e.data.email });
          else json(res, 400, { error: cleanUserError(e) });
        }
      });
      return;
    }
    if (login && login.store.needsLogin(cookieToken())) {
      if (req.method === "GET") { res.writeHead(302, { location: "/login" }); res.end(); }
      else json(res, 401, { error: "Log in to Kelik on this PC first.", login: "/login" });
      return;
    }
    if (req.method === "GET" && (req.url === "/" || req.url === "/voice")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(voice.voiceInterfaceHtml(version || ""));
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/browser") && typeof options.browserHtml === "function") {
      const q = new URL(req.url, "http://127.0.0.1").searchParams.get("url") || "";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(options.browserHtml(version || "", q));
      return;
    }
    if (req.method === "GET" && req.url === "/settings" && typeof options.settingsHtml === "function") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(options.settingsHtml(version || ""));
      return;
    }
    // Connectors (Gmail/Calendar/Drive/YouTube/Facebook): status,
    // connect start (OAuth auth URL or honest not-configured +
    // browser fallback), disconnect. Tokens never leave this PC.
    if (req.url.startsWith("/api/connectors")) {
      const conn = options.connectors;
      if (!conn) { json(res, 200, { connectors: [] }); return; }
      if (req.method === "GET" && req.url === "/api/connectors") { json(res, 200, { connectors: conn.statuses() }); return; }
      const m = req.url.match(/^\/api\/connectors\/([a-z]+)\/(connect|disconnect)$/);
      if (req.method === "POST" && m) {
        try {
          const r = m[2] === "connect" ? conn.connect(m[1]) : conn.disconnect(m[1]);
          json(res, 200, r);
        } catch (e) { logError("connector_failed", e, req.url); json(res, 400, { ok: false, reason: cleanUserError(e) }); }
        return;
      }
      json(res, 404, { ok: false, reason: "Unknown connector route." }); return;
    }
    // Chrome extension pairing (options.extensionBridge): status,
    // one-time code for Settings to show, disconnect, test command.
    // The pairing token itself never passes through this API.
    if (req.url.startsWith("/api/extension")) {
      const bridge = options.extensionBridge;
      if (!bridge) { json(res, 200, { paired: false, connected: false, available: false }); return; }
      if (req.method === "GET" && req.url === "/api/extension/status") { json(res, 200, { ...bridge.status(), available: true }); return; }
      if (req.method === "POST" && req.url === "/api/extension/pair-code") { readBody(req, () => json(res, 200, { ok: true, ...bridge.startPairing() })); return; }
      if (req.method === "POST" && req.url === "/api/extension/disconnect") { readBody(req, () => json(res, 200, { ok: true, ...bridge.disconnect() })); return; }
      if (req.method === "POST" && req.url === "/api/extension/test") {
        readBody(req, async () => {
          const r = await bridge.act({ type: "cursor-test" }).catch(() => null);
          json(res, 200, r && r.ok
            ? { ok: true, message: "Cursor moved in your Chrome — you should have seen the green Kelik cursor." }
            : { ok: false, message: (r && (r.message || r.error)) || "Chrome extension did not answer. Is Chrome open and paired?" });
        });
        return;
      }
      json(res, 404, { ok: false, error: "Unknown extension route." }); return;
    }
    if (req.method === "GET" && req.url === "/api/settings" && options.settings) {
      json(res, 200, redactSettings(options.settings.load()));
      return;
    }
    if (req.method === "POST" && req.url === "/api/settings" && options.settings) {
      readBody(req, async (body) => {
        try {
          const saved = options.settings.save(mergeApiKey(options.settings.load(), JSON.parse(body || "{}")));
          if (typeof options.onSettingsSaved === "function") {
            const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/);
            try { options.onSettingsSaved(saved, m ? decodeURIComponent(m[1]) : null); } catch {}
          }
          json(res, 200, redactSettings(saved));
        } catch {
          json(res, 400, { error: "Settings could not be saved." });
        }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/settings/test-api") {
      if (typeof options.testApi !== "function") { json(res, 501, { ok: false, status: "error", message: "API test is not available here." }); return; }
      readBody(req, async () => {
        try { json(res, 200, await options.testApi()); }
        catch (e) { logError("api_test_failed", e, req.url); json(res, 200, { ok: false, status: "error", provider: "", model: "", keySaved: false, ms: 0, message: cleanUserError(e) }); }
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/engine") {
      if (!options.engine) { json(res, 501, { available: false, installed: false }); return; }
      json(res, 200, { ...options.engine.status(), installing: engineState.installing, percent: engineState.percent, error: engineState.error ? cleanUserError(engineState.error) : "" });
      return;
    }
    if (req.method === "POST" && req.url === "/api/engine/install") {
      if (!options.engine) { json(res, 501, { available: false, installed: false }); return; }
      readBody(req, async () => {
        if (!engineState.installing && !options.engine.status().installed) {
          engineState.installing = true; engineState.percent = 0; engineState.error = "";
          options.engine.install((p) => { engineState.percent = p.percent || 0; })
            .then(() => { engineState.percent = 100; })
            .catch((e) => { engineState.error = String((e && e.message) || e || "download failed"); logError("engine_install_failed", e, req.url); })
            .finally(() => { engineState.installing = false; });
        }
        json(res, 200, { ...options.engine.status(), installing: engineState.installing, percent: engineState.percent, error: engineState.error ? cleanUserError(engineState.error) : "" });
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/transcribe") {
      if (!options.engine) { json(res, 501, { ok: false, unavailable: true, error: "Hearing engine is not available here." }); return; }
      // One spoken sentence as base64 WAV: allow up to ~3 MB.
      readBody(req, async (body) => {
        try {
          const data = JSON.parse(body || "{}");
          const wav = Buffer.from(String(data.wavBase64 || ""), "base64");
          const result = await withTimeout(options.engine.transcribe(wav), 45000, "Transcription");
          json(res, result.unavailable ? 501 : 200, result);
        } catch {
          json(res, 200, { ok: false, error: "Kelik could not transcribe that. Speak again." });
        }
      }, 3145728);
      return;
    }
    if (req.method === "POST" && req.url === "/api/listen") {
      if (typeof options.listen !== "function") {
        json(res, 501, { unavailable: true, error: "Native listening is not available here." });
        return;
      }
      readBody(req, async () => {
        try {
          const language = options.settings ? options.settings.load().voice.language : undefined;
          const result = await options.listen(language);
          json(res, result.unavailable ? 501 : 200, result);
        } catch {
          json(res, 200, { ok: false, error: "Kelik could not listen on this PC. Check the microphone, or type below." });
        }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/speak/stop") {
      readBody(req, async () => {
        const stopped = typeof options.stopSpeak === "function" ? Boolean(options.stopSpeak()) : false;
        json(res, 200, { ok: true, stopped });
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/voices") {
      if (typeof options.listVoices !== "function") { json(res, 200, { voices: [] }); return; }
      Promise.resolve(options.listVoices()).then(
        (voices) => json(res, 200, { voices: Array.isArray(voices) ? voices : [] }),
        () => json(res, 200, { voices: [] }));
      return;
    }
    if (req.method === "POST" && req.url === "/api/speak") {
      // Windows SAPI reply voice: Electron speechSynthesis often
      // has no voices, so Kelik must still answer out loud.
      readBody(req, async (body) => {
        try {
          const data = JSON.parse(body || "{}");
          if (typeof options.speak !== "function") { json(res, 501, { ok: false, unavailable: true }); return; }
          const result = await withTimeout(options.speak(String(data.text || ""), data.preview && typeof data.preview === "object" ? data.preview : undefined), 20000, "Windows voice");
          json(res, result.unavailable ? 501 : 200, result);
        } catch { json(res, 200, { ok: false, error: "Windows voice could not speak. The reply is on screen." }); }
      });
      return;
    }
    // Chat history: stored on this PC only (options.chats).
    if (options.chats && req.url.startsWith("/api/chats")) {
      const chatId = decodeURIComponent(req.url.replace(/^\/api\/chats\/?/, "").split("?")[0] || "");
      if (req.method === "GET" && !chatId) { json(res, 200, { chats: options.chats.list() }); return; }
      if (req.method === "GET" && chatId) { const c = options.chats.get(chatId); json(res, c ? 200 : 404, c ? { chat: c } : { error: "Chat not found on this PC." }); return; }
      if (req.method === "DELETE" && chatId) { json(res, 200, { ok: options.chats.delete(chatId) }); return; }
      if (req.method === "POST" && !chatId) { readBody(req, () => json(res, 200, { chat: options.chats.create() })); return; }
      json(res, 404, { error: "Not found" }); return;
    }
    // Image understanding: attached image -> brain vision or
    // Cloudflare Workers AI (options.describeImage). The image
    // is read once; only a small preview stays in the PC chat.
    if (req.method === "POST" && req.url === "/api/image") {
      if (typeof options.describeImage !== "function") {
        json(res, 501, { ok: false, reply: "Image reading is not available in this Kelik build." });
        return;
      }
      readBody(req, async (body) => {
        try {
          const data = JSON.parse(body || "{}");
          const question = String(data.text || "").slice(0, 500);
          const token = accountToken();
          const result = await withTimeout(
            options.describeImage(data.image || {}, question, token), 90000, "Image reading");
          let chatId = data.chatId || null;
          if (options.chats) {
            try {
              const img = data.image || {};
              const preview = typeof img.previewDataUrl === "string" && img.previewDataUrl.length <= 400000
                ? { name: String(img.name || "image"), mimeType: String(img.mimeType || "image/jpeg"), dataUrl: img.previewDataUrl }
                : undefined;
              chatId = options.chats.append(chatId,
                question || `[Image: ${String(img.name || "attached image")}]`,
                String(result.answer || ""), Date.now(), preview).id;
            } catch {}
          }
          json(res, 200, {
            ok: Boolean(result.ok), reply: result.answer, route: result.route, point: result.point || null,
            model: result.model || "", chatId,
            plan: { kind: "image", request: question, summary: result.answer },
          });
        } catch (e) {
          json(res, 400, { ok: false, reply: String((e && e.message) || "That image could not be read.") });
        }
      }, 9437184);
      return;
    }
    // File summary (kaam yaad): PDF/text summarised locally on
    // this PC by the voice module; content is never stored.
    if (req.method === "POST" && req.url === "/api/file-summary") {
      readBody(req, (body) => {
        try {
          const data = JSON.parse(body || "{}");
          const name = String(data.name || "file").slice(0, 160);
          let reply;
          if (/\.pdf$/i.test(name) && typeof voice.summarizePdf === "function") {
            reply = voice.summarizePdf(name, Buffer.from(String(data.base64 || ""), "base64"));
          } else if (typeof voice.summarizeFileText === "function") {
            reply = voice.summarizeFileText(name, String(data.text || ""));
          } else {
            reply = "File summary is not available in this Kelik build.";
          }
          let chatId = data.chatId || null;
          if (options.chats) {
            try { chatId = options.chats.append(chatId, "Summarise " + name, reply).id; } catch {}
          }
          json(res, 200, { ok: true, reply, chatId, plan: { kind: "file-summary", request: name, summary: reply } });
        } catch (e) {
          logError("file_summary_failed", e, "/api/file-summary");
          json(res, 200, { ok: false, reply: "That file could not be read. Nothing was saved." });
        }
      }, 12582912);
      return;
    }
    if (req.method === "POST" && req.url === "/api/voice") {
      readBody(req, async (body) => {
        try {
          const data = JSON.parse(body || "{}");
          // Conversation context: continue this chat, never reset.
          let chatTurns = [];
          try {
            const existing = options.chats ? (data.chatId ? options.chats.get(data.chatId) : (options.chats.list()[0] ? options.chats.get(options.chats.list()[0].id) : null)) : null;
            if (existing && Array.isArray(existing.turns)) chatTurns = existing.turns.slice(-12);
            if (existing && !data.chatId) data.chatId = existing.id;
          } catch {}
          const contextText = chatTurns.map((t) => (t.role === "user" ? "User: " : "Kelik: ") + String(t.text || "").slice(0, 300)).join("\n");
          // Knowledge + long-term memory join the goal only via
          // the context builder (separately labelled, capped):
          // relevant official knowledge when found, memory only
          // with consent on. Consent off = no memory injected.
          const goalWithContext = (text) => {
            let goal = text;
            if (contextText) goal += "\n\nEarlier in this same conversation (continue it, do not start over; resolve follow-ups like usko/wo/it/that from here):\n" + contextText;
            let pack = "";
            try { pack = chatContextPack(text, options.settings ? options.settings.load() : undefined, voice); } catch {}
            if (pack) goal += "\n\n" + pack;
            return goal;
          };
          const recordChat = (reply) => {
            if (!options.chats || typeof data.text !== "string" || !data.text.trim()) return data.chatId || null;
            try { return options.chats.append(data.chatId || null, data.text.trim(), String(reply || "")).id; } catch { return data.chatId || null; }
          };
          // Real agent first: when a model brain is configured,
          // the goal goes to the brain (screenshot -> think ->
          // mouse/keyboard -> check), not the shortcut parser.
          // handled:false (no model / greeting) falls through to
          // the voice session below, honestly.
          if (typeof data.text === "string" && /\b(what (have|did) you learn|what you have learned|kya seekha|seekha hai|learning list|things learned)\b/i.test(data.text)) {
            let reply = "I have not learned anything yet. Correct me once and I will remember it on this PC.";
            try {
              const st = options.settings ? options.settings.load() : {};
              const l = st.learning || {}; const hist = l.history || []; const corr = l.corrections || [];
              const total = hist.length + corr.length;
              if (total) reply = `I have learned ${total} thing${total === 1 ? "" : "s"} on this PC.` + (hist[0] ? ` Last: "${hist[0].heard}" means ${hist[0].understood}.` : "") + (corr[0] ? ` Correction: "${corr[0].heard}" means "${corr[0].meant}".` : "") + " Full list is in Settings.";
            } catch {}
            json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "greeting", request: data.text, summary: reply }, card: null });
            return;
          }
          // Kaam yaad rakhna: reminders + project resume, run
          // against the PC-only work store (options.work). The
          // explicit ask is the consent for that item; nothing
          // leaves this computer. Attached text files are
          // summarised locally here too (never stored).
          if (typeof data.text === "string" && data.text.trim()) {
            const attached = /^([\s\S]*?)\n\n\[Attached file: ([^\]]+)\]\n([\s\S]*)$/.exec(data.text.trim());
            if (attached && typeof voice.summarizeFileText === "function"
              && /\b(summary|summarise|summarize|read|parho|parh kar|batao|what does|kya likha)\b/i.test(attached[1] + " read")) {
              const reply = voice.summarizeFileText(attached[2].trim(), attached[3]);
              json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "file-summary", request: attached[2].trim(), summary: reply }, card: null });
              return;
            }
            if (options.work && typeof voice.parseWorkCommand === "function"
              && typeof voice.runWorkCommand === "function") {
              const cmd = voice.parseWorkCommand(data.text.trim());
              if (cmd) {
                const reply = voice.runWorkCommand(options.work, cmd);
                json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "work-memory", request: data.text.trim(), summary: reply }, card: null });
                return;
              }
            }
          }
          // Remember-that: "remember that X" / "yaad rakho X".
          // The command approves this one item, but saving still
          // needs long-memory consent on; consent off saves
          // nothing and explains Settings. Persisted through the
          // existing settings save path (options.settings.save).
          const rememberText = typeof data.text === "string" && data.text.trim()
            ? (typeof voice.parseRememberCommand === "function"
                ? voice.parseRememberCommand(data.text.trim())
                : parseRememberFallback(data.text))
            : null;
          if (rememberText) {
            let reply = "I could not save that memory just now. Nothing was saved.";
            try {
              const settings = options.settings ? options.settings.load() : {};
              const state = (settings && settings.longMemory) || { consent: false, items: [] };
              if (typeof voice.rememberCommandReply === "function") {
                const r = voice.rememberCommandReply(state, rememberText);
                reply = r.reply;
                if (r.saved && r.nextState && options.settings) {
                  options.settings.save({ ...settings, longMemory: r.nextState });
                }
              } else if (state.consent === true && options.settings) {
                const items = Array.isArray(state.items) ? state.items : [];
                if (items.some((i) => i && String(i.text).toLowerCase() === rememberText.toLowerCase())) {
                  reply = "Already remembered.";
                } else {
                  options.settings.save({ ...settings, longMemory: { consent: true, items: [...items, { id: `mem-${Date.now()}`, kind: "fact", text: rememberText, at: Date.now() }] } });
                  reply = `Saved to long-term memory on this computer: "${rememberText}". You can view or delete it anytime in Settings.`;
                }
              } else {
                reply = "I can remember that, but long-term memory is off. Turn on \"Remember my preferences and projects\" in Settings, then tell me again — nothing is saved while it is off.";
              }
            } catch { /* reply stays the honest not-saved line */ }
            json(res, 200, { reply, chatId: recordChat(reply), execution: null, needsPermission: false, readyToRun: false, plan: { kind: "greeting", request: data.text, summary: reply }, card: null });
            return;
          }
          // Image generation: "tasveer banao ..." -> user's own
          // API key or Cloudflare Workers AI (options.generateImage
          // returns null for non-image chat). Image is shown in
          // chat and saved on this PC by the host.
          if (typeof options.generateImage === "function" && typeof data.text === "string" && data.text.trim()) {
            try {
              const made = await withTimeout(
                options.generateImage(data.text.trim(), accountToken()), 150000, "Image generation");
              if (made) {
                const dataUrl = made.ok && made.base64
                  ? `data:${made.mimeType || "image/png"};base64,${made.base64}` : null;
                let chatId = data.chatId || null;
                if (options.chats) {
                  try {
                    const preview = dataUrl && dataUrl.length <= 400000
                      ? { name: "generated-image", mimeType: made.mimeType || "image/png", dataUrl }
                      : undefined;
                    chatId = options.chats.append(data.chatId || null, data.text.trim(),
                      String(made.reply || ""), Date.now(), undefined, preview).id;
                  } catch {}
                }
                json(res, 200, {
                  reply: made.reply, chatId, execution: null, needsPermission: false,
                  readyToRun: Boolean(made.ok), imageDataUrl: dataUrl,
                  route: made.route, model: made.model || "",
                  plan: { kind: "image-generate", request: data.text.trim(), summary: made.reply },
                  card: null,
                });
                return;
              }
            } catch { /* fall through to normal chat */ }
          }
          if (typeof options.runAgent === "function" && typeof data.text === "string" && data.text.trim() && !(typeof voice.isEverydayCommand === "function" && voice.isEverydayCommand(data.text.trim()))) {
            try {
              const agent = await withTimeout(options.runAgent(goalWithContext(data.text.trim())), 75000, "Agent brain");
              if (agent && agent.handled) {
                if (agent.brain) logError("agent_brain_route", new Error(String(agent.brain)), req.url);
                json(res, 200, {
                  reply: cleanUserMessage(agent.message),
                  execution: { ok: agent.ok, message: cleanUserMessage(agent.message) },
                  needsPermission: false, readyToRun: agent.ok,
                  plan: { kind: "agent", request: data.text.trim(), summary: cleanUserMessage(agent.message) },
                  steps: agent.steps || [], card: null, chatId: recordChat(cleanUserMessage(agent.message)),
                });
                return;
              }
              if (agent && agent.reason === "no-model" && agent.message) {
                // Still try shortcuts for simple things; the
                // no-model note is appended when they cannot help.
                data.noModelMessage = agent.message;
              }
            } catch { /* fall through to shortcuts */ }
          }
          if (typeof data.text === "string" && typeof options.screenNote === "function") {
            try { options.screenNote(data.text); } catch {}
          }
          if (typeof data.text === "string" && typeof options.replay === "function") {
            const replayed = await options.replay(data.text).catch(() => null);
            if (replayed) { json(res, 200, { ...replayed, chatId: recordChat(replayed.reply) }); return; }
          }
          if (typeof data.text === "string" && typeof options.applyLearned === "function") {
            data.text = options.applyLearned(data.text);
          }
          const turn =
            typeof data.answer === "string" && data.answer
              ? voice.answerVoicePermission(
                  session,
                  data.answer === "deny" ? "deny" : "allow",
                  data.answer === "session" ? "session" : data.answer === "always" ? "always" : "once",
                )
              : voice.handleVoiceUtterance(session, String(data.text ?? ""));
          session = turn.session;
          if (turn.learnedCorrection && typeof options.learn === "function") {
            try { const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/);
                options.learn(turn.learnedCorrection, m ? decodeURIComponent(m[1]) : null); } catch {}
          }
          // Really run the approved action and wait for the result.
          // The page must never say "I will do it now" and then go
          // silent: the reply below is what actually happened.
          let execution = null;
          let reply = turn.reply;
          if (turn.readyToRun && turn.plan) {
            if (typeof onApproved === "function") {
              try {
                execution = await withTimeout(onApproved(turn.plan), 60000, "Action");
              } catch (error) {
                logError("action_failed", error, "/api/voice");
                execution = { ok: false, message: cleanUserError(error) };
              }
            } else {
              execution = { ok: false, message: "Kelik cannot use your PC from this page alone. Start the Kelik desktop app, or kelik voice-app, on this computer." };
            }
            if (execution && typeof execution.message === "string") {
              reply = typeof voice.conversationalReply === "function"
                ? voice.conversationalReply(String(data.text || turn.plan.request || ""), execution.ok, execution.message, turn.plan.kind)
                : (execution.ok ? execution.message : "That didn't work — " + execution.message + " Tell me the exact name and I'll try again.");
            }
            if (turn.plan && turn.plan.kind === "unknown" && data.noModelMessage) {
              reply = `${reply} For open-ended tasks I need a free model key in Settings; everyday commands work without one.`;
            }
          }
          // Clear question Kelik cannot answer -> search the
          // internet and answer with the source (no key needed).
          if (turn.plan && (turn.plan.kind === "unknown" || turn.plan.kind === "question") && typeof options.webAnswer === "function" && typeof data.text === "string") {
            try {
              const lastUserTurn = [...chatTurns].reverse().find((t) => t.role === "user");
              // Only a real follow-up ("uski price?", "aur wo?") inherits
              // the previous topic; a fresh short question stands alone.
              const isFollow = /^(uski|uske|uska|wo|woh|wahi|aur|phir|iska|iski|it|that|same|again)\b/i.test(data.text.trim());
              const webQuery = lastUserTurn && isFollow ? lastUserTurn.text + " " + data.text : data.text;
              const web = await options.webAnswer(webQuery);
              if (web && web.answer) reply = web.answer;
            } catch {}
          }
          if (typeof options.noteCommand === "function" && typeof data.text === "string" && data.text.trim()) {
            try { const m = String(req.headers.cookie || "").match(/kelik_account_session=([^;]+)/);
              options.noteCommand({ heard: data.text.trim(), understood: turn.plan ? turn.plan.kind : "unknown", result: reply, ok: execution ? execution.ok : !turn.needsPermission },
                m ? decodeURIComponent(m[1]) : null); } catch {}
          }
          json(res, 200, {
            reply: cleanUserMessage(reply),
            chatId: recordChat(cleanUserMessage(reply)),
            execution,
            needsPermission: turn.needsPermission,
            readyToRun: turn.readyToRun,
            plan: turn.plan,
            card: voice.pendingPermissionCard(session),
          });
        } catch (e) {
          logError("voice_turn_failed", e, "/api/voice");
          json(res, 400, { reply: "Sorry, I could not understand that. Please try again." });
        }
      });
      return;
    }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  });
  return server;
}

/** Listen on an OS-chosen free port on 127.0.0.1 only. */
function listenLocal(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${address.port}/`);
    });
  });
}

module.exports = { createKelikDesktopServer, listenLocal, redactSettings, mergeApiKey };
