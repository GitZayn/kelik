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

function readBody(req, done) {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > 262144) req.destroy();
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
  const server = createServer((req, res) => {
    if (req.method === "GET" && (req.url === "/" || req.url === "/voice")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(voice.voiceInterfaceHtml(version || ""));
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
                  reply: agent.message,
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
          const turn =
            typeof data.answer === "string" && data.answer
              ? voice.answerVoicePermission(
                  session,
                  data.answer === "deny" ? "deny" : "allow",
                  data.answer === "session" ? "session" : data.answer === "always" ? "always" : "once",
                )
              : voice.handleVoiceUtterance(session, String(data.text ?? ""));
          session = turn.session;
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
