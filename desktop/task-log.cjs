"use strict";
/**
 * Local Kelik task outcome/step log (userData/kelik-tasks.log,
 * one JSON line per browser task). Every task records ok/fail,
 * a machine reason and each step's verified flag, so logic
 * failures (search leak, fill-form unknown, cursor missing)
 * are visible — before this only crash errors were logged.
 * Redacted: no raw command, typed text, emails, passwords,
 * tokens or full URLs (host only). Mirrors
 * src/agent/task-log.ts for the Electron main process.
 * Central copy is sent by main.cjs only with sharing consent.
 */
const { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } = require("node:fs");
const { dirname } = require("node:path");
const { redactErrorText } = require("./error-log.cjs");

const cleanField = (v, max) =>
  redactErrorText(v, max).replace(/[^a-zA-Z0-9 ._\/:-]/g, "").slice(0, max);

function targetHost(target) {
  const t = String(target ?? "").trim();
  if (!t) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ? u.hostname.replace(/^www\./, "") : "";
  } catch { return ""; }
}

function taskReason(result) {
  if (result.ok) return "done";
  const stepText = Array.isArray(result.steps)
    ? result.steps.filter((s) => s && s.ok === false).map((s) => String(s.detail ?? s.message ?? "")).join(" ")
    : "";
  const m = `${result.message ?? ""} ${(result.verification && result.verification.evidence) ?? ""} ${stepText}`;
  if (result.pairingCard || /pair(ing)? (the )?(chrome )?extension|not (paired|connected)/i.test(m)) return "pairing";
  if (/captcha|verify you are human|picture puzzle/i.test(m)) return "captcha";
  if (/secure card|password|one-time code|\botp\b|sign in yourself|log in first/i.test(m)) return "secure-card";
  if (/you have control|take control|paused/i.test(m)) return "user-control";
  if (/permission|allow once|denied|not allowed/i.test(m)) return "permission";
  if (/couldn'?t confirm|could not confirm|not verified|unverified/i.test(m)) return "unverified";
  if (/timed out|timeout|too long/i.test(m)) return "timeout";
  if (/failed to fetch|network|econn|enotfound|offline|internet/i.test(m)) return "network";
  if (/not found|couldn'?t find|could not find|no (results|match)|missing/i.test(m)) return "not-found";
  if (/never|will not|won'?t work yet|next update|refus/i.test(m)) return "refused";
  if (result.askUser) return "ask-user";
  return "unknown";
}

function sanitizeSteps(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const s of raw.slice(0, 40)) {
    if (typeof s === "string") {
      if (s.trim()) out.push({ action: "narrate", ok: true, detail: redactErrorText(s, 140) });
      continue;
    }
    if (!s || typeof s !== "object") continue;
    const action = cleanField(s.action ?? s.step ?? s.name ?? "step", 40) || "step";
    const ok = s.ok !== false && s.verified !== false && s.done !== false;
    const detailRaw = s.detail ?? s.evidence ?? s.message ?? s.target ?? "";
    const detail = detailRaw ? redactErrorText(detailRaw, 140) : "";
    out.push({ action, ok, ...(detail ? { detail } : {}) });
  }
  return out;
}

function buildTaskEvent(input) {
  const result = input.result || {};
  const steps = sanitizeSteps(result.steps);
  if (!steps.length && input.narratedSteps && input.narratedSteps.length)
    steps.push(...sanitizeSteps(input.narratedSteps));
  if (!result.ok && !steps.some((s) => !s.ok)) {
    steps.push({ action: "outcome", ok: false,
      detail: redactErrorText(result.message ?? "task did not complete", 200) });
  }
  const host = targetHost(input.target);
  return {
    at: new Date().toISOString(),
    kind: cleanField(input.kind || "unknown", 60) || "unknown",
    surface: cleanField(input.surface || "desktop", 24) || "desktop",
    ok: Boolean(result.ok),
    ...(result.askUser ? { askUser: true } : {}),
    reason: taskReason(result),
    ...(host ? { host } : {}),
    steps,
    ...(typeof input.durationMs === "number" && input.durationMs >= 0
      ? { durationMs: Math.round(input.durationMs) } : {}),
    ...(input.appVersion ? { appVersion: cleanField(input.appVersion, 24) } : {}),
    platform: process.platform,
  };
}

function createTaskLog(file, appVersion = "") {
  const log = (input) => {
    const event = buildTaskEvent({ appVersion, ...input });
    try {
      mkdirSync(dirname(file), { recursive: true });
      if (existsSync(file) && statSync(file).size > 512 * 1024) {
        const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
        writeFileSync(file, lines.slice(-Math.floor(lines.length / 2)).join("\n") + "\n");
      }
      appendFileSync(file, JSON.stringify(event) + "\n");
    } catch { /* logging must never break Kelik */ }
    return event;
  };
  return { file, log };
}

module.exports = { createTaskLog, buildTaskEvent, taskReason, sanitizeSteps, targetHost };
