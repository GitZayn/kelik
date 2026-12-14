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
  return String(text ?? "").toLowerCase().replace(/^(hey |hi )?(kelik[, ]*)/, "")
    .replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim();
}

/** Parse "nahi, mera matlab X" / "no, I meant X" / "matlab X". */
export function parseCorrection(raw: string): string | null {
  const t = String(raw ?? "").trim();
  const m = /^(?:nahi|nahin|no|wrong|galat)[, ]+(?:mera matlab|i meant|meant|matlab)\s+(.+)$/i.exec(t)
    || /^(?:mera matlab|i meant)\s+(.+)$/i.exec(t);
  return m ? (m[1] as string).trim().replace(/[.!?]+$/, "") : null;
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

/** Apply personal corrections before understanding a command. */
export function applyLearned(raw: string, list: LearnedCorrection[]): string {
  const key = normalizeLearned(raw);
  const hit = list.find((c) => c.heard === key);
  return hit ? hit.meant : raw;
}

export function deleteLearned(list: LearnedCorrection[], heard: string): LearnedCorrection[] {
  const key = normalizeLearned(heard);
  return list.filter((c) => c.heard !== key);
}

export interface ScreenNote {
  at: number;
  /** What the user said/typed while Learn-from-my-screen was on. */
  text: string;
  /** Window title at the time (never a password/payment page). */
  windowTitle?: string;
}

export const MAX_SCREEN_NOTES = 200;

/** Pages Kelik must never note or screenshot. */
export function isSensitiveTitle(title: string): boolean {
  return /\b(password|log ?in|sign ?in|bank|payment|checkout|card|otp|pin)\b/i.test(String(title ?? ""));
}

export function addScreenNote(
  list: ScreenNote[], text: string, windowTitle: string, now: number = Date.now(),
): ScreenNote[] {
  const t = String(text ?? "").trim();
  if (!t || isSensitiveTitle(windowTitle)) return list;
  return [{ at: now, text: t.slice(0, 300), windowTitle: windowTitle.slice(0, 120) }, ...list]
    .slice(0, MAX_SCREEN_NOTES);
}

/** "jo kal kiya tha wahi karo" / "do what I did yesterday". */
export function isReplayRequest(raw: string): boolean {
  const t = String(raw ?? "").toLowerCase();
  return /jo kal kiya tha wahi karo|wahi karo jo kal|do what i did yesterday|repeat yesterday|kal wala kaam phir karo/.test(t);
}

export interface CommandNote { at:number; heard:string; understood:string; result:string; ok:boolean }
export const MAX_COMMAND_NOTES=200;
export function addCommandNote(list:CommandNote[], note:Omit<CommandNote,"at">, now:number=Date.now()):CommandNote[]{
  if(!note.heard.trim()) return list;
  return [{at:now,heard:note.heard.slice(0,200),understood:note.understood.slice(0,120),result:note.result.slice(0,200),ok:note.ok},...list].slice(0,MAX_COMMAND_NOTES);
}
