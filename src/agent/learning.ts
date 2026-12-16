/**
 * Local learning (3.20.43): Kelik keeps learning YOUR words
 * on YOUR PC only. When you correct Kelik — clarification
 * yes, or "nahi, mera matlab ..." / "no, I meant ..." — the
 * correction is saved in local settings and used next time
 * as a personal mis-hearing map. Settings shows everything
 * learned, with delete, and a toggle to turn learning off.
 * Nothing is sent to Kelik servers. Honest limit: this learns
 * your words and preferences locally; it does not retrain a
 * large model by itself.
 */

export interface LearnedCorrection {
  /** What Kelik heard (normalised). */
  heard: string;
  /** What you actually meant. */
  meant: string;
  at: number;
}

export const MAX_LEARNED = 200;

export function normalizeLearned(text: string): string {
  return String(text ?? "").toLowerCase()
    .replace(/^(hey |hi |hello )?(kelik[, ]*)/, "")
    .replace(/^(please|can you|could you|zara|yar|yaar)[, ]+/, "")
    .replace(/[, ]+(please|zara|yar|yaar)$/, "")
    .replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim();
}

/** Parse "nahi, mera matlab X" / "no, I meant X" / "matlab X". */
export function parseCorrection(raw: string): string | null {
  const t = String(raw ?? "").trim();
  const m = /^(?:nahi|nahin|no|wrong|galat)[, ]+(?:mera matlab(?: tha)?|i meant(?: to say)?|i mean|meant|matlab)\s+(.+)$/i.exec(t)
    || /^(?:mera matlab(?: tha)?|i meant(?: to say)?|i mean)\s+(.+)$/i.exec(t);
  if (m) return (m[1] as string).trim().replace(/[.!?]+$/, "");
  // "nahi, ye wala subscribe button" = that one: click it.
  const ye = /^(?:nahi|nahin|no|galat)[, ]+(?:ye|yeh|is|wo|woh) wala\s+(.+)$/i.exec(t);
  if (ye) {
    const rest = (ye[1] as string).trim().replace(/[.!?]+$/, "");
    return /\b(click|open|kholo|search|play|scroll|type|likho)\b/i.test(rest) ? rest : `click ${rest}`;
  }
  return null;
}

/** Add/replace a correction; newest first, capped. */
export function learnCorrection(
  list: LearnedCorrection[],
  heard: string,
  meant: string,
  now: number = Date.now(),
): LearnedCorrection[] {
  const h = normalizeLearned(heard);
  const m = String(meant ?? "").trim();
  if (!h || !m || h === normalizeLearned(m)) return list;
  const rest = list.filter((c) => c.heard !== h);
  return [{ heard: h, meant: m, at: now }, ...rest].slice(0, MAX_LEARNED);
}

/**
 * Apply personal corrections before understanding a command.
 * The learning list must change behaviour, not just sit in
 * Settings: the same phrase with filler ("Kelik, please open
 * nolan zara") and the learned phrase inside a longer command
 * ("open nolan and type hello") both get the correction.
 * Longest learned phrase wins; whole words only, so a short
 * correction can never mangle an unrelated longer word.
 */
export function applyLearned(raw: string, list: LearnedCorrection[]): string {
  const key = normalizeLearned(raw);
  if (!key || !list.length) return raw;
  const sorted = [...list].sort((a, b) => b.heard.length - a.heard.length);
  const exact = sorted.find((c) => c.heard === key);
  if (exact) return exact.meant;
  for (const c of sorted) {
    if (!c.heard || c.heard === normalizeLearned(c.meant)) continue;
    const esc = c.heard.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|\\s)${esc}(?=\\s|$)`);
    if (re.test(key)) return key.replace(re, `$1${c.meant}`);
  }
  return raw;
}

export function deleteLearned(list: LearnedCorrection[], heard: string): LearnedCorrection[] {
  const key = normalizeLearned(heard);
  return list.filter((c) => c.heard !== key);
}

export interface ScreenNote {
  at: number;
  /** What the user said/typed, or "Working in: <title>" heartbeat. */
  text: string;
  /** Window title at the time (never a password/payment page). */
  windowTitle?: string;
  /** App in front, parsed from the window title (Chrome, Kelik…). */
  app?: string;
  /** What Kelik understood/did (plan kind), when this note is a command. */
  action?: string;
  /** Result message shown to the user, trimmed. */
  result?: string;
  /** Whether the action verified done. */
  ok?: boolean;
  /** A periodic screenshot was saved on this PC with this note. */
  screenshot?: boolean;
}

/** "Video - YouTube - Google Chrome" -> { app: "Chrome", page: "Video - YouTube" }. */
export function appFromWindowTitle(title: string): { app: string; page: string } {
  const t = String(title ?? "").trim();
  const apps: [RegExp, string][] = [
    [/ - Google Chrome$/, "Chrome"], [/ - Microsoft Edge$/, "Edge"],
    [/ - Mozilla Firefox$/, "Firefox"], [/^Kelik (Voice|Settings|Browser)/, "Kelik"],
    [/ - Notepad$/, "Notepad"], [/ - Visual Studio Code$/, "VS Code"],
    [/ - File Explorer$/, "File Explorer"], [/ - Word$/, "Word"], [/ - Excel$/, "Excel"],
  ];
  for (const [re, app] of apps) {
    if (re.test(t)) return { app, page: t.replace(re, "").trim() || t };
  }
  return { app: "", page: t };
}

/** One detailed, human-readable note line for Settings. */
export function formatScreenNote(note: ScreenNote): string {
  const { app, page } = appFromWindowTitle(note.windowTitle ?? "");
  const where = app ? `${app}${page && page !== note.text ? `: ${page}` : ""}` : (note.windowTitle ?? "");
  const parts = [note.text];
  if (where && !note.text.includes(where)) parts.push(`in ${where}`);
  if (note.action) parts.push(`Kelik: ${note.action} — ${note.ok ? "done" : "not done"}`);
  if (note.screenshot) parts.push("screenshot saved on this PC");
  return parts.join(" · ");
}

export const MAX_SCREEN_NOTES = 200;

/** Pages Kelik must never note or screenshot. */
export function isSensitiveTitle(title: string): boolean {
  return /\b(password|log ?in|sign ?in|bank|payment|checkout|card|otp|pin)\b/i.test(String(title ?? ""));
}

export function addScreenNote(
  list: ScreenNote[], text: string, windowTitle: string, now: number = Date.now(),
  extra: Partial<Pick<ScreenNote, "action" | "result" | "ok" | "screenshot">> = {},
): ScreenNote[] {
  const t = String(text ?? "").trim();
  if (!t || isSensitiveTitle(windowTitle)) return list;
  const { app } = appFromWindowTitle(windowTitle);
  return [{
    at: now, text: t.slice(0, 300), windowTitle: String(windowTitle ?? "").slice(0, 120),
    ...(app ? { app } : {}),
    ...(extra.action ? { action: String(extra.action).slice(0, 60) } : {}),
    ...(extra.result ? { result: String(extra.result).slice(0, 200) } : {}),
    ...(typeof extra.ok === "boolean" ? { ok: extra.ok } : {}),
    ...(extra.screenshot ? { screenshot: true } : {}),
  }, ...list].slice(0, MAX_SCREEN_NOTES);
}

/** "jo kal kiya tha wahi karo" / "kal wala kaam dohrao" /
 * "do what I did yesterday" — repeat the noted workflow. */
export function isReplayRequest(raw: string): boolean {
  const t = String(raw ?? "").toLowerCase();
  return /jo kal kiya tha wahi karo|wahi karo jo kal|kal wala kaam (phir )?(karo|dohrao|dohra do)|kal ka kaam dohrao|wahi kaam phir karo|do what i did yesterday|repeat (what i did )?yesterday|yesterday wala kaam|same as yesterday/.test(t);
}

export interface CommandNote {
  at: number; heard: string; understood: string; result: string; ok: boolean;
  /** First route kind when it failed and an alternate was tried. */
  firstKind?: string;
  /** Alternate route kind tried automatically after a failure. */
  alternate?: string;
}
export const MAX_COMMAND_NOTES = 200;
export function addCommandNote(list: CommandNote[], note: Omit<CommandNote, "at">, now: number = Date.now()): CommandNote[] {
  if (!note.heard.trim()) return list;
  // Junk mis-hearings ("Next mouse") are not learning and do
  // not grow the list or the learned count.
  if (isJunkHeard(note.heard) && !note.ok) return list;
  return [{
    at: now, heard: note.heard.slice(0, 200), understood: note.understood.slice(0, 120),
    result: note.result.slice(0, 200), ok: note.ok,
    ...(note.firstKind ? { firstKind: note.firstKind.slice(0, 60) } : {}),
    ...(note.alternate ? { alternate: note.alternate.slice(0, 60) } : {}),
  }, ...list].slice(0, MAX_COMMAND_NOTES);
}

/* ------------------------------------------------------------------ */
/* Learning that changes behaviour: failed command -> alternate route  */
/* ------------------------------------------------------------------ */

/** Structural plan shape (voice-interface's VoiceActionPlan fits). */
export interface LearnedPlan {
  kind: string; request: string; summary: string;
  target?: string; scope?: string; risk?: string; reason?: string;
}

const WEB_SERVICES: Record<string, string> = {
  youtube: "https://www.youtube.com", facebook: "https://www.facebook.com",
  instagram: "https://www.instagram.com", gmail: "https://mail.google.com",
  tiktok: "https://www.tiktok.com", spotify: "https://open.spotify.com",
  netflix: "https://www.netflix.com", whatsapp: "https://web.whatsapp.com",
  twitter: "https://x.com", linkedin: "https://www.linkedin.com",
};

/**
 * The other way to do the same job, or null when there is no safe
 * alternate. Only everyday, no-permission kinds get an alternate:
 * a failure must never auto-retry a risky action (delete, install,
 * run-command, publish, login, payment, typing, mouse) and never
 * escalate scope. The alternate is a genuinely different route —
 * PC app launch falls back to Windows search (or the web service),
 * a dead website falls back to web search, Windows search falls
 * back to web search, a song that would not play falls back to
 * YouTube search, a missing file falls back to PC search.
 */
export function alternatePlanFor(plan: LearnedPlan): LearnedPlan | null {
  const target = String(plan.target ?? "").trim();
  const request = plan.request;
  const mk = (kind: string, scope: string, altTarget: string, summary: string): LearnedPlan => ({
    kind, request, target: altTarget, scope, summary,
    reason: `Alternate route after "${plan.kind}" did not work: "${request}".`,
  });
  switch (plan.kind) {
    case "open-app": {
      const name = target.toLowerCase().replace(/^the\s+/, "").trim();
      if (!name) return null;
      // Scope lock 3.20.51: no Windows-search alternate for a
      // PC app (that route is next-update), and never an
      // alternate that reopens Chrome. Web services only.
      if (WEB_SERVICES[name]) return mk("open-website", "browser.use", WEB_SERVICES[name] as string, `Opening ${target} in the browser instead.`);
      return null;
    }
    case "open-website": {
      const q = target.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || request;
      return mk("search-web", "browser.use", q, `Searching the web for ${q} instead.`);
    }
    case "open-browser":
      return mk("open-website", "browser.use", "https://www.google.com", "Opening Google in the browser instead.");
    case "search-web": {
      // No downgrade alternate: opening Google alone is not
      // the search the user asked for, and recording it as
      // understood=open-website taught the wrong route.
      return null;
    }
    case "windows-search":
      return target ? mk("search-web", "browser.use", target, `Searching the web for ${target} instead.`) : null;
    case "play-song": {
      // Alternate is a YouTube search step flow, never
      // open-only: opening YouTube alone did not play the
      // song, and learning it as understood=open-website
      // made combined commands skip the play steps.
      const song = target || request;
      const alt = mk("search-web", "browser.use", song,
        `Searching YouTube for ${song} instead.`);
      alt.request = `search youtube for ${song}`;
      return alt;
    }
    case "read-file":
      // Scope lock: files/Windows search are next update.
      return null;
    default:
      return null;
  }
}

/**
 * Retry only a plain failure. Never retry past a user pause
 * (browser handover), a permission refusal, or a safety refusal
 * (password/payment) — those are decisions, not failures.
 */
export function shouldRetryAlternate(plan: LearnedPlan, result: { ok: boolean; message?: string; timedOut?: boolean; cancelled?: boolean }): boolean {
  if (result.ok) return false;
  // Timed out / cancelled: the first attempt may still have
  // acted in the background. An alternate run would duplicate
  // the same action, so it never retries past a timeout.
  if (result.timedOut || result.cancelled) return false;
  // Scope-lock refusals and unverified opens are never retried:
  // retrying an open that may already have launched Chrome is
  // how Chrome opened repeatedly (3.20.51 live bug).
  if (/you have control|paused|permission|password|payment|never types|will not|not allowed|next update|couldn't confirm|could not confirm|already open|captcha|solve it yourself|one-time code|otp/i.test(result.message ?? "")) return false;
  return alternatePlanFor(plan) !== null;
}

export interface RetryOutcome<R extends { ok: boolean; message?: string }> {
  result: R;
  /** True when the alternate route was actually run (once). */
  retried: boolean;
  firstResult?: R;
  alternatePlan?: LearnedPlan;
}

/**
 * Run a plan; on failure automatically try the alternate route
 * exactly once. Success on either route is the result; if both
 * fail, the alternate's honest failure is returned with the first
 * failure kept for the note/reply. No loop, no second retry.
 */
export async function runWithAlternateRetry<R extends { ok: boolean; message?: string; cancelled?: boolean; timedOut?: boolean }>(
  plan: LearnedPlan,
  execute: (plan: LearnedPlan) => Promise<R>,
): Promise<RetryOutcome<R>> {
  const first = await execute(plan);
  // Cancelled (new command / Stop): never alternate-retry the
  // old task — that was the loop Zain saw.
  if (first && (first.cancelled || first.timedOut)) return { result: first, retried: false };
  if (!shouldRetryAlternate(plan, first)) return { result: first, retried: false };
  const alternatePlan = alternatePlanFor(plan) as LearnedPlan;
  (alternatePlan as unknown as Record<string, unknown>).__task =
    (plan as unknown as Record<string, unknown>).__task;
  const second = await execute(alternatePlan);
  return { result: second, retried: true, firstResult: first, alternatePlan };
}

/**
 * The not-done list teaches the next attempt: if this exact phrase
 * failed on its first route before and the alternate route worked,
 * go straight to the alternate next time instead of failing again.
 * A later plain success on the first route clears the lesson.
 */
export function learnedRouteFor(heard: string, history: CommandNote[]): string | null {
  const key = normalizeLearned(heard);
  for (const note of history) {
    if (normalizeLearned(note.heard) !== key) continue;
    if (note.ok && note.alternate && note.firstKind && note.understood === note.alternate) return note.alternate;
    if (note.ok && !note.alternate) return null; // first route works now
    // A failed note teaches nothing; keep looking at older notes.
  }
  return null;
}

/** Apply a learned route up front, when history says it works. */
export function applyLearnedRoute(plan: LearnedPlan, heard: string, history: CommandNote[]): LearnedPlan {
  const route = learnedRouteFor(heard, history);
  if (!route || route === plan.kind) return plan;
  const alt = alternatePlanFor(plan);
  return alt && alt.kind === route ? alt : plan;
}

/* ------------------------------------------------------------------ */
/* Yesterday's workflow, from screen notes (history as fallback)       */
/* ------------------------------------------------------------------ */

function startOfDay(at: number): number {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * The commands to repeat for "do what I did yesterday / kal wala
 * kaam dohrao": yesterday's successful noted commands, in the
 * order they were done, duplicates and replay requests removed.
 * Screen notes are the source; command history fills in when
 * screen learning was off. If yesterday has nothing, the most
 * recent earlier day with successful commands is used — never
 * today's half-finished work, never a failed (not-done) step.
 */
export function workflowToRepeat(
  notes: ScreenNote[], history: CommandNote[] = [], now: number = Date.now(), max = 5,
): string[] {
  const today = startOfDay(now);
  const fromNotes = notes
    .filter((n) => n.action && n.ok === true && !/^(Still )?[Ww]orking in:/.test(n.text || "")
      && !isReplayRequest(n.text))
    .map((n) => ({ at: n.at, text: n.text }));
  const fromHistory = history
    .filter((h) => h.ok && h.understood && !["greeting", "conversation", "question", "unknown"].includes(h.understood)
      && !isReplayRequest(h.heard))
    .map((h) => ({ at: h.at, text: h.heard }));
  // Screen notes win per command text; history only adds missing ones.
  const seenText = new Set(fromNotes.map((c) => normalizeLearned(c.text)));
  const all = [...fromNotes, ...fromHistory.filter((c) => !seenText.has(normalizeLearned(c.text)))]
    .filter((c) => c.at < today)
    .sort((a, b) => a.at - b.at);
  if (!all.length) return [];
  const yesterday = today - 24 * 3600 * 1000;
  let day = all.filter((c) => c.at >= yesterday);
  if (!day.length) {
    const lastDay = startOfDay((all[all.length - 1] as { at: number }).at);
    day = all.filter((c) => c.at >= lastDay && c.at < lastDay + 24 * 3600 * 1000);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of day) {
    const key = normalizeLearned(c.text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c.text);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Feedback loop (Zain 2026-12-15: "learning is on but it isn't
 * learning, it just makes a list"). Notes must change behaviour:
 * repeated failures ask/route differently, routines replay,
 * frequent apps/phrases are suggested, corrections apply, and
 * junk mis-hearings never count as learned. This is behaviour
 * rules from notes on this PC — no model retraining on the PC.
 */

/** Misheard nonsense that must not inflate the learned count. */
export function isJunkHeard(text: string): boolean {
  const t = normalizeLearned(text);
  if (!t || t.length < 3) return true;
  if (/^(next|shift|hack|break|best|test|hello|hi|hey|ok|okay|yes|no)\b/.test(t)
    && !/\b(click|open|close|search|play|scroll|type|kholo|chalao|band)\b/.test(t)) return true;
  if (/\bmouse\b/.test(t) && !/\b(click|scroll|drag|move|test|show|centre|center|left|right|up|down|karo)\b/.test(t)) return true;
  if (/^(shift|next|hack)\b/.test(t)) return true;
  return false;
}

const USEFUL_KINDS = new Set(["mouse", "search-web", "open-website", "open-browser",
  "open-app", "close-app", "play-song", "fill-form", "create-website", "edit-website",
  "read-file", "write-file", "keyboard", "open-and-type", "windows-search", "question"]);

/** A note that can actually teach Kelik something. */
export function isUsefulCommandNote(note: CommandNote): boolean {
  return !isJunkHeard(note.heard) && USEFUL_KINDS.has(note.understood);
}

export interface Routine { day: string; steps: string[]; label: string }

/** Successful action steps grouped by calendar day = routines. */
export function routinesFromNotes(notes: ScreenNote[]): Routine[] {
  const byDay = new Map<string, string[]>();
  const sorted = [...notes].sort((a, b) => a.at - b.at);
  for (const n of sorted) {
    if (!n.action || n.ok !== true || isJunkHeard(n.text)) continue;
    if (/^(Still )?[Ww]orking in:/.test(n.text)) continue;
    const day = new Date(n.at).toDateString();
    const steps = byDay.get(day) ?? [];
    if (steps[steps.length - 1] !== n.text) steps.push(n.text);
    byDay.set(day, steps);
  }
  return [...byDay.entries()]
    .filter(([, steps]) => steps.length >= 2)
    .map(([day, steps]) => ({ day, steps, label: `${day}: ${steps.join(" → ")}` }));
}

/**
 * Steps to replay for "do what I did yesterday": yesterday's
 * successful action notes in order; if none, the most recent
 * day with steps (said honestly by the caller).
 */
export function routineSteps(
  notes: ScreenNote[], now: number = Date.now(),
): { steps: string[]; day: string; fromYesterday: boolean } {
  const yesterday = new Date(now - 24 * 60 * 60 * 1000).toDateString();
  const routines = routinesFromNotes(notes);
  const y = routines.find((r) => r.day === yesterday);
  if (y) return { steps: y.steps.slice(0, 8), day: y.day, fromYesterday: true };
  // Single successful step yesterday still replays.
  const single = [...notes].sort((a, b) => a.at - b.at)
    .filter((n) => n.action && n.ok === true && !isJunkHeard(n.text)
      && new Date(n.at).toDateString() === yesterday)
    .map((n) => n.text);
  if (single.length) return { steps: [...new Set(single)].slice(0, 8), day: yesterday, fromYesterday: true };
  const latest = routines[routines.length - 1];
  if (latest) return { steps: latest.steps.slice(0, 8), day: latest.day, fromYesterday: false };
  return { steps: [], day: "", fromYesterday: false };
}

/**
 * Same command not-done twice: do not repeat the same failure.
 * Returns an ask/alternate-route message, or null. Fires at
 * exactly the second failure so a repeat after answering the
 * question tries again instead of blocking forever.
 */
export function repeatedFailureAdvice(
  history: CommandNote[], heard: string, kind: string,
): { count: number; advice: string } | null {
  const key = normalizeLearned(heard);
  if (!key || isJunkHeard(heard)) return null;
  // Deterministic current-page commands are idempotent and
  // verified on screen (subscribe checks already-subscribed,
  // skip-ad/next-song read the page first): never block them
  // with advice instead of trying (Zain PC 2026-12-16: first
  // "click subscribe" got the advice, second got a real try
  // on an unbound tab and failed).
  if (/\b(subscribe|skip (the )?ad|next song|change (the )?song|search icon)\b/i.test(heard)) return null;
  const count = history.filter((h) => normalizeLearned(h.heard) === key
    && h.ok === false && h.understood === kind).length;
  if (count !== 2) return null;
  const urdu = /\b(karo|kholo|mein|likho|bhar|chalao)\b/i.test(heard);
  const byKind: Record<string, [string, string]> = {
    mouse: [
      `That click did not work twice, so I won't repeat it blindly. Which website is it on? Say "open YouTube" (or the site name) and then "click" again — or pair the Chrome extension in Settings so I can click in your own Chrome.`,
      "Ye click do dafa nahi hua, is liye wahi dobara nahi karunga. Ye kis website par hai? Pehle website ka naam bolo, phir click bolo."],
    "search-web": [
      "That search did not work twice. Tell me the exact words to search, and whether in Kelik Browser or YouTube.",
      "Ye search do dafa nahi hui. Exact words bata do, aur ye bhi ke browser mein ya YouTube par."],
    "open-app": [
      "That app did not open twice. Tell me its exact name as it shows in Windows search.",
      "Ye app do dafa nahi khula. Windows search mein jo exact naam hai wo bata do."],
    "fill-form": [
      "That form did not fill twice. Which website is the form on, and which detail should I write first?",
      "Ye form do dafa nahi bhara. Form kis website par hai, aur pehle konsi detail likhun?"],
  };
  const pair = byKind[kind] ?? [
    `That did not work twice ("${heard}"), so I won't repeat the same way. Say it a little differently, or tell me the website/app name.`,
    `Ye do dafa nahi hua ("${heard}"), is liye wahi tareeqa dobara nahi karunga. Thoda mukhtalif bolo, ya website/app ka naam bata do.`];
  return { count, advice: urdu ? pair[1] : pair[0] };
}

export interface LearningSummary {
  /** Raw notes kept (honest list size). */
  notes: number;
  /** Useful learned items: corrections + routines. */
  learned: number;
  corrections: LearnedCorrection[];
  routines: Routine[];
  frequentApps: string[];
  frequentPhrases: string[];
  suggestions: string[];
  /** Plain-English lines for Settings / "what did you learn". */
  plainEnglish: string[];
}

export function learningSummary(input: {
  corrections?: LearnedCorrection[];
  history?: CommandNote[];
  notes?: ScreenNote[];
}): LearningSummary {
  const corrections = input.corrections ?? [];
  const history = input.history ?? [];
  const notes = input.notes ?? [];
  const routines = routinesFromNotes(notes);
  const appCount = new Map<string, number>();
  for (const n of notes) {
    const app = n.app || appFromWindowTitle(n.windowTitle ?? "").app;
    if (app) appCount.set(app, (appCount.get(app) ?? 0) + 1);
  }
  const phraseCount = new Map<string, number>();
  for (const h of history) {
    if (h.ok && isUsefulCommandNote(h)) {
      const k = normalizeLearned(h.heard);
      phraseCount.set(k, (phraseCount.get(k) ?? 0) + 1);
    }
  }
  const top = (m: Map<string, number>, min: number) =>
    [...m.entries()].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  const frequentApps = top(appCount, 2);
  const frequentPhrases = top(phraseCount, 2);
  const suggestions = [
    ...frequentPhrases.map((p) => `You often say "${p}" — say it and I'll do it straight away.`),
    ...frequentApps.map((a) => `You often work in ${a}.`),
  ];
  const plainEnglish: string[] = [];
  for (const c of corrections.slice(0, 5))
    plainEnglish.push(`Correction: when you say "${c.heard}", you mean "${c.meant}" — I use that next time.`);
  for (const r of routines.slice(-3))
    plainEnglish.push(`Routine (${r.day}): ${r.steps.join(" → ")}. Say "do what I did yesterday" to replay it.`);
  plainEnglish.push(...suggestions);
  if (!plainEnglish.length)
    plainEnglish.push("Nothing useful learned yet. Correct me once (\"no, I meant…\") or let me watch a routine, and it will show here in plain words.");
  return {
    notes: history.length + notes.length,
    learned: corrections.length + routines.length,
    corrections, routines, frequentApps, frequentPhrases, suggestions, plainEnglish,
  };
}
