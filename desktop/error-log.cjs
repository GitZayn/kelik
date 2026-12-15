"use strict";
/**
 * Local Kelik error log file (userData/kelik-errors.log,
 * one JSON line per error). Users see a clean message only;
 * the real error lands here so it can be fixed. Entries are
 * redacted (emails, tokens, keys, URLs, home paths, long
 * numbers) and chat/prompts/images are never logged.
 * Mirrors src/agent/error-log.ts for the Electron main and
 * local server, which run before the agent build loads.
 */
const { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } = require("node:fs");
const { dirname } = require("node:path");

const CLEAN_ERROR_MESSAGE = "I couldn't do that just now. Please try again in a little while.";
const CLEAN_NETWORK_MESSAGE = "I couldn't reach the service just now. Check your internet and try again.";
const USER_SAFE = [
  /^log in/i, /^that email or password/i, /^current password/i,
  /^enter a valid email/i, /^use at least 10/i,
  /^an account with this email/i, /^this email is registered/i,
  /^verify your email/i, /^that code/i, /^we sent a 6-digit/i,
  /^we could not send the verification/i, /^if that account/i,
  /^if that email/i, /^password changed/i, /^write a message/i,
  /^tell me what picture/i, /^send a png/i, /^that image is too big/i,
  /^camera permission/i, /^no camera/i, /^microphone permission/i,
  /^your free daily .* limit is used up/i,
];
const REDACTIONS = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]"],
  [/\bBearer\s+[A-Za-z0-9._-]+/gi, "Bearer [token]"],
  [/\b(password|passwd|otp|api[_ -]?key|secret|token|authorization)\b\s*[:=]\s*\S+/gi, "$1=[redacted]"],
  [/\b(sk|pk|ghp|gsk|xai)-[A-Za-z0-9_-]{8,}\b/g, "[key]"],
  [/https?:\/\/[^\s"']+/gi, "[url]"],
  [/(?:\d[\s-]?){9,}\d/g, "[number]"],
  [/(?:[A-Za-z]:\\Users\\|\/home\/|\/Users\/)[^\\/\s"']+/g, "[home]"],
  [/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, "[image]"],
];

function redactErrorText(raw, max = 500) {
  let text = String((raw && raw.message) || raw || "unknown error").replace(/\s+/g, " ").trim();
  for (const [re, sub] of REDACTIONS) text = text.replace(re, sub);
  return text.slice(0, max) || "unknown error";
}
function cleanUserError(raw) {
  const msg = String((raw && raw.message) || raw || "");
  if (USER_SAFE.some((re) => re.test(msg.trim()))) return msg.trim().slice(0, 200);
  if (/failed to fetch|network|fetch failed|econn|enotfound|timed out|timeout/i.test(msg))
    return CLEAN_NETWORK_MESSAGE;
  return CLEAN_ERROR_MESSAGE;
}
/** Strip internal model/provider/log details from any user message (mirrors action-verify.ts). */
function cleanUserMessage(message) {
  return String(message || "")
    // PowerShell CLIXML plumbing is never user text.
    .replace(/#<\s*CLIXML[\s\S]*?(?:<\/Objs>|$)/gi, " ")
    .replace(/<Objs\b[\s\S]*?<\/Objs>/gi, " ")
    .replace(/\bBrain:\s*[^.]+\.\s*/gi, "")
    .replace(/\b(?:groq|openai|gemini|openrouter|cloudflare|workers ai|llama|gpt-oss)[\w./-]*\b/gi, "Kelik")
    .replace(/\bThe model did not give a usable action[^.]*\.\s*/gi, "")
    .replace(/\b(?:Last step|Doing|Understood):\s*[\w -]+\.\s*/gi, "")
    .replace(/^\s*Done[.!]\s*/i, "")
    .replace(/\b(?:search_web|open_url|play_song|click_text)\b/g, "that step")
    .replace(/\s{2,}/g, " ").trim();
}
const cleanField = (v, max) => redactErrorText(v, max).replace(/[^a-zA-Z0-9 ._\/:-]/g, "").slice(0, max);

function createErrorLog(file, appVersion = "") {
  const log = (source, code, error, route) => {
    const entry = {
      at: new Date().toISOString(),
      source: cleanField(source || "desktop", 40),
      code: cleanField(code || "error", 60),
      message: redactErrorText(error),
      ...(route ? { route: cleanField(route, 80) } : {}),
      ...(appVersion ? { appVersion: cleanField(appVersion, 24) } : {}),
      platform: process.platform,
    };
    try {
      mkdirSync(dirname(file), { recursive: true });
      if (existsSync(file) && statSync(file).size > 512 * 1024) {
        const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
        writeFileSync(file, lines.slice(-Math.floor(lines.length / 2)).join("\n") + "\n");
      }
      appendFileSync(file, JSON.stringify(entry) + "\n");
    } catch { /* logging must never break Kelik */ }
    return entry;
  };
  return { file, log, cleanUserError };
}

module.exports = { createErrorLog, cleanUserError, cleanUserMessage, redactErrorText, CLEAN_ERROR_MESSAGE, CLEAN_NETWORK_MESSAGE };
