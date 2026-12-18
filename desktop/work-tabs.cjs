"use strict";
/**
 * Separate work tabs (Zain, 2026-12-18) — desktop mirror of
 * src/agent/work-tabs.ts. Tabs are rooms over one shared core;
 * this only tags a request/plan with its room so the UI can
 * show work in Chat / Tasks / Browser / Code / Chrome and
 * self-healing knows which room failed. Additive: no executor
 * behaviour changes here.
 */
const WORK_TABS = ["chat", "tasks", "browser", "code", "chrome"];
const WORK_TAB_LABELS = { chat: "Chat", tasks: "Tasks", browser: "Browser", code: "Code", chrome: "Chrome" };
const HEALING_BY_TAB = {
  chat: "re-understand and ask one short question; never run to web search",
  tasks: "reroute to the known safe PC op or retry a different safe route",
  browser: "scroll, keyboard-find or another selector; ad skip tries another route",
  code: "read the error, search, fix, re-test; deploy never without approval",
  chrome: "reconnect the extension, queue held, never restart from step one",
};
const HEALING_HARD_STOPS = ["permission", "password", "otp", "captcha", "payment", "user-stop"];

function tabForRequest(request) {
  const t = String(request || "");
  if (/\bchrome\b/i.test(t)) return "chrome";
  if (/\b(skip (the )?ad|ad skip|reels?|tiktok|youtube)\b/i.test(t)
      && /\b(skip|show|play|open|watch|scroll|chalao|kholo)\b/i.test(t)) return "browser";
  if (/\b(windows 11|duplicate files|unused apps|notepad|duplicate|oldest files|largest files)\b/i.test(t)) return "tasks";
  if (/\b(website|landing page|home ?page)\b/i.test(t)
      && /\b(create|build|make|design|banao|bana)\b/i.test(t)) return "code";
  if (/\b(open|kholo)\b/i.test(t) && /\b(browser|youtube|tiktok|canva)\b/i.test(t)) return "browser";
  return "chat";
}

function tabForPlan(plan, request = "") {
  const kind = String((plan && plan.kind) || "");
  const text = `${request} ${(plan && plan.request) || ""} ${(plan && plan.target) || ""}`;
  if (/\bchrome\b/i.test(text) && kind !== "conversation" && kind !== "greeting") return "chrome";
  if (["pc-terminal", "pc-mouse", "open-and-type", "terminal"].includes(kind)) return "tasks";
  if (["keyboard", "mouse"].includes(kind))
    return /\b(youtube|tiktok|reels|skip ad|ad)\b/i.test(text) ? "browser" : "tasks";
  if (["website", "website-build", "website-edit", "code", "deploy"].includes(kind)) return "code";
  if (["browser", "web", "search", "youtube", "media"].includes(kind)) return "browser";
  return tabForRequest(request || text);
}

module.exports = { WORK_TABS, WORK_TAB_LABELS, HEALING_BY_TAB, HEALING_HARD_STOPS, tabForPlan, tabForRequest };
