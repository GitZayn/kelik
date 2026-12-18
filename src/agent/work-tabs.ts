/**
 * Separate work tabs (Zain, 2026-12-18): "chat ke liye alag tab,
 * websites code wagera ke liye alag, tasks ke liye alag, chrome
 * ke liye alag". Tabs are rooms, not engines: one shared core
 * (intent, decision-router, guardrails, self-healing, memory,
 * skills) behind five rooms, so a fix lands once and healing
 * works in every tab. Additive only — executors are unchanged;
 * this module only says WHICH room a request/plan belongs to.
 */
import { routeDecision, type RouteSurface } from "./decision-router.js";

export type WorkTab = "chat" | "tasks" | "browser" | "code" | "chrome";

export const WORK_TABS: readonly WorkTab[] = ["chat", "tasks", "browser", "code", "chrome"];

export const WORK_TAB_LABELS: Record<WorkTab, string> = {
  chat: "Chat", tasks: "Tasks", browser: "Browser", code: "Code", chrome: "Chrome",
};

/** What each room is for — shown in the tab panel, English only. */
export const WORK_TAB_HINTS: Record<WorkTab, string> = {
  chat: "Talk and questions only. Work you ask for here runs in its own tab, so chat never gets stuck.",
  tasks: "PC work: files, apps, Notepad, Windows checks. Each task has its own Stop.",
  browser: "Websites, YouTube and TikTok in Kelik Browser, with Kelik's own cursor.",
  code: "Websites and code: create, edit, terminal panel and deploy with your approval.",
  chrome: "Your real Chrome through the extension, in the one Kelik tab group.",
};

export function tabForSurface(surface: RouteSurface): WorkTab {
  switch (surface) {
    case "chrome": return "chrome";
    case "kelik-browser": return "browser";
    case "website-build": return "code";
    case "pc-terminal":
    case "pc-mouse": return "tasks";
    default: return "chat"; // chat, robot, game stay where they are
  }
}

/** Plan kinds the executors already emit -> room. Unknown kinds
 *  fall back to the request text, never to a guessed room. */
export function tabForPlan(plan: { kind?: string; target?: string; request?: string } | null | undefined,
  request = ""): WorkTab {
  const kind = String(plan?.kind || "");
  const text = `${request} ${plan?.request || ""} ${plan?.target || ""}`;
  if (/\bchrome\b/i.test(text) && kind !== "conversation" && kind !== "greeting") return "chrome";
  if (["pc-terminal", "pc-mouse", "keyboard", "mouse", "open-and-type", "terminal"].includes(kind)
      && !/\b(youtube|tiktok|reels|skip ad)\b/i.test(text)) return "tasks";
  if (["mouse", "keyboard"].includes(kind)) return "browser"; // ad skip / reels steps
  if (["website", "website-build", "website-edit", "code", "deploy"].includes(kind)) return "code";
  if (["browser", "web", "search", "youtube", "media"].includes(kind)) return "browser";
  if (["conversation", "greeting", "question", "unknown", "research", "skills", "library", "robot", "game", "scene3d", "image", "assistant"].includes(kind))
    return tabForRequest(request || text);
  return tabForRequest(request || text);
}

export function tabForRequest(request: string): WorkTab {
  const t = String(request || "");
  // Named Chrome always wins; ad-skip/reels are Browser work
  // unless Chrome was named (decision-router leaves bare
  // "skip the ad" in chat, which is how it used to get lost).
  if (/\bchrome\b/i.test(t)) return "chrome";
  if (/\b(skip (the )?ad|ad skip|reels?|tiktok|youtube)\b/i.test(t)
      && /\b(skip|show|play|open|watch|scroll|chalao|kholo)\b/i.test(t)) return "browser";
  if (/\b(windows 11|duplicate files|unused apps|notepad)\b/i.test(t)) return "tasks";
  return tabForSurface(routeDecision(t).surface);
}

/** Self-healing is one engine for every room; only the safe
 *  first move differs. Hard stops never heal, in any tab. */
export const HEALING_BY_TAB: Record<WorkTab, string> = {
  chat: "re-understand and ask one short question; never run to web search",
  tasks: "reroute to the known safe PC op or retry a different safe route",
  browser: "scroll, keyboard-find or another selector; ad skip tries another route",
  code: "read the error, search, fix, re-test; deploy never without approval",
  chrome: "reconnect the extension, queue held, never restart from step one",
};
export const HEALING_HARD_STOPS = ["permission", "password", "otp", "captcha", "payment", "user-stop"] as const;
