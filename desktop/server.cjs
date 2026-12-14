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
  return next;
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
  const server = createServer((req, res) => {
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
    if (req.method === "GET" && req.url === "/api/settings" && options.settings) {
      json(res, 200, redactSettings(options.settings.load()));
      return;
    }
    if (req.method === "POST" && req.url === "/api/settings" && options.settings) {
      readBody(req, async (body) => {
        try {
          const saved = options.settings.save(mergeApiKey(options.settings.load(), JSON.parse(body || "{}")));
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
        catch (e) { json(res, 200, { ok: false, status: "error", provider: "", model: "", keySaved: false, ms: 0, message: "API test could not run: " + String((e && e.message) || e) }); }
      });
      return;
    }
    if (req.method === "GET" && req.url === "/api/engine") {
      if (!options.engine) { json(res, 501, { available: false, installed: false }); return; }
      json(res, 200, { ...options.engine.status(), installing: engineState.installing, percent: engineState.percent, error: engineState.error });
      return;
    }
    if (req.method === "POST" && req.url === "/api/engine/install") {
      if (!options.engine) { json(res, 501, { available: false, installed: false }); return; }
      readBody(req, async () => {
        if (!engineState.installing && !options.engine.status().installed) {
          engineState.installing = true; engineState.percent = 0; engineState.error = "";
          options.engine.install((p) => { engineState.percent = p.percent || 0; })
            .then(() => { engineState.percent = 100; })
            .catch((e) => { engineState.error = String((e && e.message) || e || "download failed"); })
            .finally(() => { engineState.installing = false; });
        }
        json(res, 200, { ...options.engine.status(), installing: engineState.installing, percent: engineState.percent, error: engineState.error });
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
          const result = await options.engine.transcribe(wav);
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
    if (req.method === "POST" && req.url === "/api/speak") {
      // Windows SAPI reply voice: Electron speechSynthesis often
      // has no voices, so Kelik must still answer out loud.
      readBody(req, async (body) => {
        try {
          const data = JSON.parse(body || "{}");
          if (typeof options.speak !== "function") { json(res, 501, { ok: false, unavailable: true }); return; }
          const result = await options.speak(String(data.text || ""));
          json(res, result.unavailable ? 501 : 200, result);
        } catch { json(res, 200, { ok: false, error: "Windows voice could not speak. The reply is on screen." }); }
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/voice") {
      readBody(req, async (body) => {
        try {
          const data = JSON.parse(body || "{}");
          // Real agent first: when a model brain is configured,
          // the goal goes to the brain (screenshot -> think ->
          // mouse/keyboard -> check), not the shortcut parser.
          // handled:false (no model / greeting) falls through to
          // the voice session below, honestly.
          if (typeof options.runAgent === "function" && typeof data.text === "string" && data.text.trim() && !(typeof voice.isEverydayCommand === "function" && voice.isEverydayCommand(data.text.trim()))) {
            try {
              const agent = await options.runAgent(data.text.trim());
              if (agent && agent.handled) {
                json(res, 200, {
                  reply: agent.brain ? `Brain: ${agent.brain}. ${agent.message}` : agent.message,
                  execution: { ok: agent.ok, message: agent.message },
                  needsPermission: false, readyToRun: agent.ok,
                  plan: { kind: "agent", request: data.text.trim(), summary: agent.message },
                  steps: agent.steps || [], card: null,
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
            if (replayed) { json(res, 200, replayed); return; }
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
            try { options.learn(turn.learnedCorrection); } catch {}
          }
          // Really run the approved action and wait for the result.
          // The page must never say "I will do it now" and then go
          // silent: the reply below is what actually happened.
          let execution = null;
          let reply = turn.reply;
          if (turn.readyToRun && turn.plan) {
            if (typeof onApproved === "function") {
              try {
                execution = await onApproved(turn.plan);
              } catch (error) {
                execution = { ok: false, message: String((error && error.message) || error || "The action failed.") };
              }
            } else {
              execution = { ok: false, message: "Kelik cannot use your PC from this page alone. Start the Kelik desktop app, or kelik voice-app, on this computer." };
            }
            if (execution && typeof execution.message === "string") {
              reply = execution.ok ? `Done. ${execution.message}` : `I could not do that. ${execution.message}`;
            }
            if (turn.plan && turn.plan.kind === "unknown" && data.noModelMessage) {
              reply = `${reply} For open-ended tasks I need a model key in Settings (Gemini/Groq free); everyday commands work without one.`;
            }
          }
          // Clear question Kelik cannot answer -> search the
          // internet and answer with the source (no key needed).
          if (turn.plan && turn.plan.kind === "unknown" && typeof options.webAnswer === "function" && typeof data.text === "string") {
            try {
              const web = await options.webAnswer(data.text);
              if (web && web.answer) reply = web.answer;
            } catch {}
          }
          if (typeof options.noteCommand === "function" && typeof data.text === "string" && data.text.trim()) {
            try { options.noteCommand({ heard: data.text.trim(), understood: turn.plan ? turn.plan.kind : "unknown", result: reply, ok: execution ? execution.ok : !turn.needsPermission }); } catch {}
          }
          json(res, 200, {
            reply,
            execution,
            needsPermission: turn.needsPermission,
            readyToRun: turn.readyToRun,
            plan: turn.plan,
            card: voice.pendingPermissionCard(session),
          });
        } catch {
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
