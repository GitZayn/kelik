"use strict";
/* Kelik Robot Simulator routes for the REAL desktop app.
   Scope (Zain, 2026-12-17): Robot Simulator + local offline
   pose detection + learning sync for robot lessons ONLY.
   Watch & Learn video lessons / 400-video search are NOT in
   the real desktop app (they stay in Kelik Test).
   Local detection (MediaPipe, bundled) needs no cloud cap;
   cloud vision is optional and falls back honestly.
   Learning sync is opt-in (Settings learning.robotSync, OFF
   default) + Kelik account login; text-only, never raw
   video/frames/audio/passwords. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const robotSim = require("./robot-sim.cjs");
const learningSync = require("./learning-sync.cjs");

function createRobotHandler(options = {}) {
  const dataPath = options.robotDataPath ||
    path.join(__dirname, "kelik-robot-data.json");
  function readData() {
    try { return JSON.parse(fs.readFileSync(dataPath, "utf8")); }
    catch { return { lessons: [], vision: null, sync: learningSync.defaultSyncState() }; }
  }
  function writeData(d) {
    try {
      fs.mkdirSync(path.dirname(dataPath), { recursive: true });
      fs.writeFileSync(dataPath, JSON.stringify(d, null, 2), { mode: 0o600 });
    } catch { /* keep in memory */ }
  }
  let data = readData();
  if (!data.sync) data.sync = learningSync.defaultSyncState();
  if (!Array.isArray(data.lessons)) data.lessons = [];

  function syncEnabled() {
    try {
      const s = options.settings && options.settings.load();
      return Boolean(s && s.learning && s.learning.robotSync);
    } catch { return false; }
  }
  function setSyncEnabled(on) {
    if (!options.settings) return;
    const s = options.settings.load() || {};
    s.learning = { ...(s.learning || {}), robotSync: Boolean(on) };
    options.settings.save(s);
    if (typeof options.onSettingsSaved === "function") {
      try { options.onSettingsSaved(s, null); } catch {}
    }
  }
  async function flush(accountToken) {
    data.sync.enabled = syncEnabled();
    const r = await learningSync.flushQueue(data.sync, accountToken || "");
    writeData(data);
    return r;
  }

  /* Returns true when the request was a robot route. ctx:
     { accountToken, readBody(req, done, limit), json(res, code, obj),
       tokenCookie } */
  async function handle(req, res, ctx) {
    const url = req.url.split("?")[0];
    if (req.method === "GET" && url === "/robot") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store", "set-cookie": ctx.tokenCookie });
      res.end(fs.readFileSync(path.join(__dirname, "robot.html")));
      return true;
    }
    if (req.method === "GET" && (url.startsWith("/vendor/") || url.startsWith("/assets/avatar/") || url === "/pose-action.cjs" || url === "/pose-retarget.cjs" ||
        url === "/music-beat.cjs" || url === "/motion-curves.json")) {
      const rel = decodeURIComponent(url).replace(/^\/+/, "");
      const file = path.join(__dirname, rel);
      if (!file.startsWith(path.join(__dirname, "vendor") + path.sep) &&
          !file.startsWith(path.join(__dirname, "assets", "avatar") + path.sep) &&
          file !== path.join(__dirname, "pose-action.cjs") &&
          file !== path.join(__dirname, "pose-retarget.cjs") &&
          file !== path.join(__dirname, "music-beat.cjs") &&
          file !== path.join(__dirname, "motion-curves.json")) {
        res.writeHead(403); res.end("forbidden"); return true;
      }
      const mime = file.endsWith(".wasm") ? "application/wasm"
        : /\.(mjs|js|cjs)$/.test(file) ? "text/javascript; charset=utf-8"
        : file.endsWith(".glb") ? "model/gltf-binary"
        : file.endsWith(".png") ? "image/png"
        : file.endsWith(".webp") ? "image/webp"
        : file.endsWith(".task") ? "application/octet-stream"
        : "text/plain; charset=utf-8";
      try {
        res.writeHead(200, { "content-type": mime, "cache-control": "max-age=86400" });
        res.end(fs.readFileSync(file));
      } catch { res.writeHead(404); res.end("not found"); }
      return true;
    }
    if (!url.startsWith("/api/robot/")) return false;
    const send = (code, obj) => ctx.json(res, code, obj);
    ctx.readBody(req, async (body) => {
      let d = {}; try { d = JSON.parse(body || "{}"); } catch {}
      try {
        if (url === "/api/robot/vision") {
          const today = new Date().toISOString().slice(0, 10);
          if (!data.vision || data.vision.date !== today)
            data.vision = { date: today, count: 0, cache: {} };
          if (!data.vision.cache) data.vision.cache = {};
          const hasOwn = Boolean(ctx.accountToken) ||
            Boolean(options.settings && (options.settings.load().model || {}).apiKey);
          const cap = hasOwn ? robotSim.VISION_DAILY_CAP_OWN : robotSim.VISION_DAILY_CAP_FREE;
          const cappedReply = () => send(200, { ok: false, capped: true, remaining: 0,
            error: "Free vision limit reached — using local detection." });
          const imgB64 = String(d.imageBase64 || "");
          const hash = crypto.createHash("sha256").update(imgB64).digest("hex").slice(0, 24);
          const cached = data.vision.cache[hash];
          if (cached) return send(200, { ok: true, ...cached, cached: true,
            remaining: Math.max(0, cap - data.vision.count) });
          if (data.vision.count >= cap) { writeData(data); return cappedReply(); }
          if (typeof options.describeImage !== "function")
            return send(200, { ok: false, error: "Cloud vision is not available in this build — using local detection." });
          const question = "A small humanoid robot is learning by watching this frame. " +
            "First line exactly: ACTION: <one of stand, wave, raise_hand, nod, step, walk, turn, look, sit, dance, fall, get_up, unknown>. " +
            "Choose unknown if the person is doing anything else, including jumping, running, kicking or hitting. " +
            "Then one short sentence describing what the person is doing and wearing. Never name or identify the person.";
          const r = await options.describeImage(
            { base64: imgB64, mimeType: "image/jpeg" }, question, ctx.accountToken || null);
          if (!r || !r.ok) {
            if (/free image-reading limit|used today'?s free|limit.*resets/i.test(String((r && r.answer) || ""))) {
              data.vision.count = cap; writeData(data);
              return cappedReply();
            }
            return send(200, { ok: false, error: (r && r.answer) || "Vision failed.",
              route: r && r.route, remaining: cap - data.vision.count });
          }
          data.vision.count++;
          const parsed = robotSim.parseVisionAction(r.answer);
          const result = { ...parsed, route: r.route };
          const keys = Object.keys(data.vision.cache);
          if (keys.length > 60) delete data.vision.cache[keys[0]];
          data.vision.cache[hash] = result;
          writeData(data);
          return send(200, { ok: true, ...result, remaining: cap - data.vision.count });
        }
        if (url === "/api/robot/command") {
          const text = String(d.text || "").trim();
          let mini = null;
          if (typeof options.miniPredict === "function") {
            try { mini = options.miniPredict(text); }
            catch (err) { mini = { model: "Kelik Mini", error: String((err && err.message) || err) }; }
          }
          /* Kelik Mini (trained on robot commands, v6.8) is PRIMARY.
             The deterministic layer is only a safety fallback:
             dangerous actions are refused before Mini is trusted,
             an explicit stop always wins, and Mini is only used
             when it predicts a robot_* intent with >=50% confidence. */
          const fallback = robotSim.parseRobotCommand(text);
          let cmd = fallback, source = "safety-fallback";
          const miniIntent = mini && String(mini.intent || "");
          const miniConf = mini ? Number(mini.confidence || 0) : 0;
          if (fallback.command === "refused" || fallback.command === "stop") {
            cmd = fallback; source = "safety-fallback";
          } else if (miniIntent.startsWith("robot_") && miniConf >= 50) {
            const command = miniIntent.slice("robot_".length);
            cmd = { command, action: robotSim.ACTIONS[command] ? command : "unknown",
              reason: "" };
            source = "kelik-mini";
          }
          return send(200, { ok: true, mini, command: cmd.command, action: cmd.action,
            reason: cmd.reason, source,
            note: "" });
        }
        if (url === "/api/robot/plan") {
          const { plan, refused } = robotSim.buildPlan(
            Array.isArray(d.entries) ? d.entries.slice(0, 200) : []);
          return send(200, { ok: true, plan, refused });
        }
        if (url === "/api/robot/lesson-save") {
          const lesson = {
            id: "robot-" + Date.now().toString(36),
            createdAt: new Date().toISOString(),
            title: String(d.title || "Robot lesson").slice(0, 160),
            timeline: (Array.isArray(d.timeline) ? d.timeline.slice(0, 500) : []).map((e) => ({
              t: Math.max(0, Number(e.t) || 0),
              action: robotSim.classifyAction(String(e.action || "")).action,
              description: String(e.description || "").slice(0, 400),
              speech: String(e.speech || "").slice(0, 300),
              source: String(e.source || "manual").slice(0, 40),
              outcome: String(e.outcome || "").slice(0, 120),
            })),
          };
          data.lessons = [lesson, ...data.lessons].slice(0, 1000);
          // Queue ONLY while sync is on: lessons saved while
          // off must not upload retroactively when toggled on.
          const queued = syncEnabled()
            ? learningSync.enqueue(data.sync,
                learningSync.queueItemsForLesson(lesson, "robot"))
            : 0;
          writeData(data);
          if (queued && syncEnabled() && !data.sync.paused) {
            flush(ctx.accountToken).catch(() => {});
          }
          return send(200, { ok: true, lesson, learningSyncQueued: queued,
            learningSync: learningSync.syncStatus(
              { ...data.sync, enabled: syncEnabled() }, Boolean(ctx.accountToken)) });
        }
        if (url === "/api/robot/lessons") {
          return send(200, { ok: true, lessons: data.lessons.map((l) =>
            ({ id: l.id, title: l.title, createdAt: l.createdAt,
               entries: (l.timeline || []).length })) });
        }
        if (url === "/api/robot/lesson-get") {
          const lesson = data.lessons.find((l) => l.id === d.id);
          return send(200, lesson ? { ok: true, lesson }
            : { ok: false, error: "Robot lesson not found." });
        }
        if (url === "/api/robot/lesson-delete") {
          data.lessons = data.lessons.filter((l) => l.id !== d.id);
          writeData(data);
          return send(200, { ok: true });
        }
        if (url === "/api/robot/learning-sync") {
          if (d.action === "toggle") {
            setSyncEnabled(d.enabled === true);
            data.sync.enabled = syncEnabled();
            if (!data.sync.enabled) {
              data.sync.queue = [];
              if (ctx.accountToken)
                learningSync.setRobotConsent(false, ctx.accountToken).catch(() => {});
            }
            writeData(data);
            if (data.sync.enabled) {
              const r = await flush(ctx.accountToken);
              return send(200, { ok: true, flush: r,
                learningSync: learningSync.syncStatus(data.sync, Boolean(ctx.accountToken)) });
            }
          } else if (d.action === "pause") {
            data.sync.paused = d.paused === true; writeData(data);
          } else if (d.action === "delete-pending") {
            data.sync.queue = []; data.sync.lastError = ""; writeData(data);
          } else if (d.action === "flush") {
            const r = await flush(ctx.accountToken);
            return send(200, { ok: true, flush: r,
              learningSync: learningSync.syncStatus(data.sync, Boolean(ctx.accountToken)) });
          }
          data.sync.enabled = syncEnabled();
          return send(200, { ok: true,
            learningSync: learningSync.syncStatus(data.sync, Boolean(ctx.accountToken)) });
        }
        if (url === "/api/robot/lesson-export") {
          const gate = robotSim.validateExport(d);
          if (!gate.ok) return send(400, { ok: false, error: gate.errors.join("; ") });
          const lesson = data.lessons.find((l) => l.id === gate.id);
          if (!lesson) return send(404, { ok: false, error: "Robot lesson not found." });
          const rows = robotSim.trainingRows(lesson).map((r) =>
            ({ ...r, licence: gate.licence, consent: true }));
          return send(200, { ok: true, filename: "kelik-robot-lesson-" + lesson.id + ".jsonl",
            jsonl: rows.map((r) => JSON.stringify(r)).join("\n") + "\n", rowCount: rows.length });
        }
        return send(404, { ok: false, error: "Unknown robot endpoint." });
      } catch (err) {
        return send(200, { ok: false,
          error: "Robot route failed: " + String((err && err.message) || err) });
      }
    }, 6000000);
    return true;
  }
  return { handle };
}
module.exports = { createRobotHandler };
