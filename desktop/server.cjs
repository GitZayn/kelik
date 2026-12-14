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
 * Honest contract, same as the CLI: an approved PC action is
 * returned as a plan for the host. Nothing here runs PC actions
 * and nothing pretends one ran. Permission decisions stay in the
 * voice session (deny by default, Allow once / This session /
 * Always / Deny).
 */
const { createServer } = require("node:http");

function createKelikDesktopServer(voice, version, onApproved) {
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
    if (req.method === "POST" && req.url === "/api/voice") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 65536) req.destroy();
      });
      req.on("end", () => {
        try {
          const data = JSON.parse(body || "{}");
          const turn =
            typeof data.answer === "string" && data.answer
              ? voice.answerVoicePermission(
                  session,
                  data.answer === "deny" ? "deny" : "allow",
                  data.answer === "session" ? "session" : data.answer === "always" ? "always" : "once",
                )
              : voice.handleVoiceUtterance(session, String(data.text ?? ""));
          session = turn.session;
          if (turn.readyToRun && turn.plan && typeof onApproved === "function") {
            try { onApproved(turn.plan); } catch { /* host action failed; page already answered honestly */ }
          }
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              reply: turn.reply,
              needsPermission: turn.needsPermission,
              readyToRun: turn.readyToRun,
              plan: turn.plan,
              card: voice.pendingPermissionCard(session),
            }),
          );
        } catch {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ reply: "Sorry, I could not understand that. Please try again." }));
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

module.exports = { createKelikDesktopServer, listenLocal };
