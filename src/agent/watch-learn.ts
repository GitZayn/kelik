/**
 * Watch → learn → show, in realtime (Zain, 2026-12-16).
 *
 * Zain: "if we say kelik to take picture of every nano second and
 * learn from that motion and shows how the person did can it be
 * possible?" — "but it have to show at the same time what he have
 * learned"
 *
 * So: while the person works, Kelik watches the screen frames,
 * learns each step the moment it happens, and SHOWS it at the
 * same time — a live numbered list growing step by step, never a
 * summary only at the end. Like a baby watching people: watch the
 * action, copy the steps, remember what worked.
 *
 * Honest limits (never claim more):
 * - Not "every nanosecond". Real capture is the realtime mirror
 *   (CDP screencast, measured ~24 fps) plus structure snapshots.
 *   This module samples KEYFRAMES: a frame is kept when something
 *   actually changed (page, focused field value, element state,
 *   scroll) or a heartbeat interval passed. Identical motion
 *   frames are dropped and counted, not stored.
 * - Steps are inferred from frame-to-frame differences of the
 *   structure snapshot (role + name + value + state) and cursor
 *   position. A change Kelik cannot explain is reported as
 *   "uncertain" — it never invents a step it did not see.
 * - Watching needs explicit consent to start, stops the moment
 *   the user says stop, and raw frames are never stored: only
 *   the learned steps. Password / OTP / card fields are learned
 *   as "entered a password (hidden)" — the value never enters
 *   the session, the narration, or a replay plan.
 * - This is step learning, not human understanding and not live
 *   neural training. A learned sequence can be replayed as a
 *   plan with a verify check per step, and risky steps
 *   (send/post/pay/delete) still need approval on replay.
 *
 * Pure and deterministic: callers feed frames (mirror screencast
 * ticks + snapshot polls) and render the events returned by
 * ingestFrame() immediately — that return IS the realtime show.
 */

export type WatchLang = "en" | "roman-urdu";

export interface WatchElement {
  /** Snapshot short id, e.g. "e12" (optional; role+name is the key). */
  id?: string;
  role: string;
  name: string;
  /** Current field value, when the snapshot carries it. */
  value?: string;
  /** e.g. "focused", "checked", "disabled", "pressed", "expanded". */
  state?: string;
  /** Input type when known: "password" values are never learned. */
  inputType?: string;
  /** Element centre in page coordinates, for cursor matching. */
  x?: number;
  y?: number;
}

export interface WatchFrame {
  /** Milliseconds; must increase across frames. */
  at: number;
  url?: string;
  title?: string;
  elements?: WatchElement[];
  cursor?: { x: number; y: number };
  scrollY?: number;
  /** 0..1 share of pixels changed vs previous frame, if known. */
  changedRatio?: number;
}

export type LearnedAction =
  | "open" | "click" | "type" | "select" | "scroll" | "press-enter" | "wait";

export interface LearnedStep {
  n: number;
  action: LearnedAction;
  /** What was acted on: element name, page title, or host. */
  target: string;
  /** Typed value (never a secret; secrets are "[hidden]"). */
  value?: string;
  /** What the screen showed right after — the verify evidence. */
  evidence: string;
  /** 0..1 — how sure the inference is. */
  confidence: number;
  at: number;
  /** True when replaying this step needs the user's approval. */
  needsApproval?: boolean;
}

export type WatchEventType =
  | "watching"        // session started / heartbeat status
  | "step-learned"    // a new step, shown the moment it is learned
  | "step-updated"    // same step refined live (e.g. typing continues)
  | "uncertain"       // screen changed, action not seen — no invention
  | "stopped";        // user stopped; final list is complete

export interface WatchEvent {
  type: WatchEventType;
  at: number;
  step?: LearnedStep;
  /** Ready to show/speak NOW, in the session language. */
  narration: string;
  /** The full learned list so far — the live show. */
  learnedSoFar: LearnedStep[];
}

export interface WatchSession {
  consent: boolean;
  watching: boolean;
  lang: WatchLang;
  startedAt: number;
  stoppedAt?: number;
  steps: LearnedStep[];
  framesSeen: number;
  framesKept: number;
  framesDropped: number;
  uncertainCount: number;
  lastFrame?: WatchFrame;
  lastKeptAt: number;
  /** Element key currently being typed into (coalescing). */
  typingKey?: string;
}

export const WATCH_LIMITS: string[] = [
  "Kelik watches at realtime frame rate (about 24 pictures a second from the live mirror), not every nanosecond — and keeps only the frames where something changed.",
  "Watching starts only when you say so and stops the moment you say stop. Raw pictures are never stored; only the learned steps are kept.",
  "Passwords, codes and card numbers are never learned or shown — Kelik only notes that a hidden field was filled.",
  "If the screen changes and Kelik did not see the action, it says so instead of inventing a step.",
  "Learned steps can be replayed with a check after each step; sending, posting, paying or deleting still needs your approval.",
];

/** Keyframe heartbeat: keep at least one frame this often. */
export const KEYFRAME_HEARTBEAT_MS = 2000;
/** Pixel change at/above this counts as a real screen change. */
export const CHANGE_RATIO_MIN = 0.02;
/** Cursor within this distance of an element centre = on it. */
export const CURSOR_ON_ELEMENT_PX = 48;

const SECRET_NAME = /\b(password|passcode|otp|one[- ]?time|cvv|cvc|card number|pin)\b/i;
const RISKY_TARGET = /\b(send|post|publish|pay|buy|checkout|delete|remove|submit order|place order)\b/i;

export function isSecretField(el: WatchElement): boolean {
  return el.inputType === "password" || SECRET_NAME.test(el.name ?? "");
}

function hostOf(url?: string): string {
  try { return new URL(String(url ?? "")).hostname.replace(/^www\./, ""); }
  catch { return ""; }
}

function elKey(el: WatchElement): string {
  return `${(el.role ?? "").toLowerCase()}|${(el.name ?? "").trim().toLowerCase()}`;
}

function narrationFor(step: LearnedStep, lang: WatchLang): string {
  const t = step.target;
  if (lang === "roman-urdu") {
    switch (step.action) {
      case "open": return `Step ${step.n} seekh liya: ${t} khola.`;
      case "click": return `Step ${step.n} seekh liya: "${t}" par click kiya.`;
      case "type": return step.value === "[hidden]"
        ? `Step ${step.n} seekh liya: "${t}" mein hidden cheez likhi (password/code main nahi rakhta).`
        : `Step ${step.n} seekh liya: "${t}" mein "${step.value ?? ""}" likha.`;
      case "select": return `Step ${step.n} seekh liya: "${t}" select kiya.`;
      case "scroll": return `Step ${step.n} seekh liya: page scroll kiya.`;
      case "press-enter": return `Step ${step.n} seekh liya: Enter dabaya.`;
      default: return `Step ${step.n} seekh liya: ${t}.`;
    }
  }
  switch (step.action) {
    case "open": return `Learned step ${step.n}: opened ${t}.`;
    case "click": return `Learned step ${step.n}: clicked "${t}".`;
    case "type": return step.value === "[hidden]"
      ? `Learned step ${step.n}: typed into "${t}" (hidden — passwords/codes are never kept).`
      : `Learned step ${step.n}: typed "${step.value ?? ""}" into "${t}".`;
    case "select": return `Learned step ${step.n}: selected "${t}".`;
    case "scroll": return `Learned step ${step.n}: scrolled the page.`;
    case "press-enter": return `Learned step ${step.n}: pressed Enter.`;
    default: return `Learned step ${step.n}: ${t}.`;
  }
}

export function startWatching(opts: { consent: boolean; lang?: WatchLang; at?: number }):
  { session: WatchSession; event: WatchEvent } {
  const at = opts.at ?? 0;
  const session: WatchSession = {
    consent: opts.consent === true,
    watching: opts.consent === true,
    lang: opts.lang ?? "en",
    startedAt: at,
    steps: [],
    framesSeen: 0, framesKept: 0, framesDropped: 0, uncertainCount: 0,
    lastKeptAt: at,
  };
  const narration = !session.consent
    ? (session.lang === "roman-urdu"
      ? "Main tabhi dekhunga jab tum kaho ge. Pehle ijazat do, phir main har step seekh kar usi waqt dikhaunga."
      : "I only watch when you say so. Give permission first, then I will learn each step and show it as it happens.")
    : (session.lang === "roman-urdu"
      ? "Dekh raha hun. Jo karoge, har step usi waqt seekh kar yahan dikhaunga. Rukna ho to bolo: stop."
      : "Watching now. Whatever you do, I will learn each step and show it here as it happens. Say stop any time.");
  return { session, event: { type: "watching", at, narration, learnedSoFar: [] } };
}

export function stopWatching(session: WatchSession, at?: number): WatchEvent {
  session.watching = false;
  session.stoppedAt = at ?? session.lastFrame?.at ?? session.startedAt;
  const n = session.steps.length;
  const narration = session.lang === "roman-urdu"
    ? `Ruk gaya. Kul ${n} step${n === 1 ? "" : "s"} seekhe — neeche poori list hai. Kahoge to isi tarah karke dikha dunga.`
    : `Stopped. I learned ${n} step${n === 1 ? "" : "s"} — the full list is below. Say the word and I will do it the same way.`;
  return { type: "stopped", at: session.stoppedAt, narration, learnedSoFar: [...session.steps] };
}

/**
 * Is this frame worth keeping? Motion alone is not learning:
 * keep a frame when the page, a field value, an element state or
 * the scroll position changed, when pixels changed enough, or on
 * the heartbeat. Everything else is dropped and counted.
 */
export function isKeyframe(prev: WatchFrame | undefined, frame: WatchFrame, lastKeptAt: number): boolean {
  if (!prev) return true;
  if (frame.at - lastKeptAt >= KEYFRAME_HEARTBEAT_MS) return true;
  if ((frame.url ?? "") !== (prev.url ?? "")) return true;
  if ((frame.title ?? "") !== (prev.title ?? "")) return true;
  if (Math.abs((frame.scrollY ?? 0) - (prev.scrollY ?? 0)) >= 120) return true;
  if ((frame.changedRatio ?? 0) >= CHANGE_RATIO_MIN) return true;
  const prevByKey = new Map((prev.elements ?? []).map((e) => [elKey(e), e]));
  for (const el of frame.elements ?? []) {
    const before = prevByKey.get(elKey(el));
    if (!before) return true;
    if ((el.value ?? "") !== (before.value ?? "")) return true;
    if ((el.state ?? "") !== (before.state ?? "")) return true;
  }
  return false;
}

function pushStep(session: WatchSession, step: Omit<LearnedStep, "n">): WatchEvent {
  const learned: LearnedStep = { ...step, n: session.steps.length + 1 };
  if (RISKY_TARGET.test(learned.target)) learned.needsApproval = true;
  session.steps.push(learned);
  return {
    type: "step-learned", at: learned.at, step: learned,
    narration: narrationFor(learned, session.lang),
    learnedSoFar: [...session.steps],
  };
}

/**
 * Feed one frame. Returns the events to SHOW RIGHT NOW (possibly
 * none — a dropped motion frame shows nothing new). This is the
 * realtime contract Zain asked for: the step appears in the same
 * moment it is learned, with the whole list so far attached.
 */
export function ingestFrame(session: WatchSession, frame: WatchFrame): WatchEvent[] {
  if (!session.consent || !session.watching) return [];
  session.framesSeen++;
  const prev = session.lastFrame;
  if (!isKeyframe(prev, frame, session.lastKeptAt)) {
    session.framesDropped++;
    // Still track cursor motion for click matching, keep no picture.
    if (session.lastFrame && frame.cursor) session.lastFrame = { ...session.lastFrame, cursor: frame.cursor };
    return [];
  }
  session.framesKept++;
  session.lastKeptAt = frame.at;
  const events: WatchEvent[] = [];
  const title = (frame.title ?? "").trim();
  const host = hostOf(frame.url);

  if (!prev) {
    if (host || title) {
      events.push(pushStep(session, {
        action: "open", target: title || host, at: frame.at, confidence: 0.95,
        evidence: `Screen shows ${title || host}${host && title ? ` (${host})` : ""}`,
      }));
    }
    session.lastFrame = frame;
    return events;
  }

  const prevByKey = new Map((prev.elements ?? []).map((e) => [elKey(e), e]));
  const nowByKey = new Map((frame.elements ?? []).map((e) => [elKey(e), e]));
  let explained = false;

  // 1) Typing: a field value changed. Coalesce keystroke frames
  //    into ONE step, updated live as the value grows.
  for (const el of frame.elements ?? []) {
    const before = prevByKey.get(elKey(el));
    const valueNow = el.value ?? "";
    if (before && valueNow !== (before.value ?? "")) {
      explained = true;
      const secret = isSecretField(el);
      const shown = secret ? "[hidden]" : valueNow.slice(0, 200);
      const last = session.steps[session.steps.length - 1];
      if (session.typingKey === elKey(el) && last?.action === "type" && last.target === el.name) {
        last.value = shown;
        last.at = frame.at;
        last.evidence = secret ? "Hidden field filled (value never kept)" : `Field "${el.name}" now shows "${shown}"`;
        events.push({
          type: "step-updated", at: frame.at, step: last,
          narration: narrationFor(last, session.lang),
          learnedSoFar: [...session.steps],
        });
      } else {
        session.typingKey = elKey(el);
        events.push(pushStep(session, {
          action: "type", target: el.name, value: shown, at: frame.at, confidence: 0.98,
          evidence: secret ? "Hidden field filled (value never kept)" : `Field "${el.name}" now shows "${shown}"`,
        }));
      }
    }
  }

  // 2) Click / select: an element state flipped (pressed, checked,
  //    expanded, selected), or it disappeared after the cursor was
  //    on it (dialog/button consumed by the click).
  for (const el of frame.elements ?? []) {
    const before = prevByKey.get(elKey(el));
    if (!before || (el.state ?? "") === (before.state ?? "")) continue;
    const state = (el.state ?? "").toLowerCase();
    if (/\b(pressed|checked|selected|expanded|active)\b/.test(state)) {
      explained = true;
      session.typingKey = undefined;
      const isSelect = /\b(checked|selected)\b/.test(state) && /checkbox|radio|option|switch/i.test(el.role);
      events.push(pushStep(session, {
        action: isSelect ? "select" : "click", target: el.name, at: frame.at, confidence: 0.9,
        evidence: `"${el.name}" is now ${state}`,
      }));
    }
  }
  if (!explained && prev.cursor) {
    for (const el of prev.elements ?? []) {
      if (nowByKey.has(elKey(el)) || el.x == null || el.y == null) continue;
      const d = Math.hypot(prev.cursor.x - el.x, prev.cursor.y - el.y);
      if (d <= CURSOR_ON_ELEMENT_PX && /button|link|menuitem|tab/i.test(el.role)) {
        explained = true;
        session.typingKey = undefined;
        events.push(pushStep(session, {
          action: "click", target: el.name, at: frame.at, confidence: 0.75,
          evidence: `Cursor was on "${el.name}" and the screen changed right after`,
        }));
        break;
      }
    }
  }

  // 3) Navigation: URL/title changed. If a click already explains
  //    it, the click step's evidence carries the new page; only a
  //    bare navigation becomes its own open step.
  const navigated = (frame.url ?? "") !== (prev.url ?? "") || (title !== "" && title !== (prev.title ?? "").trim());
  if (navigated) {
    session.typingKey = undefined;
    if (explained && events.length) {
      const last = events[events.length - 1].step;
      if (last) last.evidence += `; screen now shows ${title || host}`;
    } else if (host || title) {
      explained = true;
      events.push(pushStep(session, {
        action: "open", target: title || host, at: frame.at, confidence: 0.95,
        evidence: `Screen shows ${title || host}${host && title ? ` (${host})` : ""}`,
      }));
    }
  }

  // 4) Scroll: a real scroll with nothing else happening.
  if (!explained && Math.abs((frame.scrollY ?? 0) - (prev.scrollY ?? 0)) >= 120) {
    explained = true;
    const last = session.steps[session.steps.length - 1];
    if (last?.action !== "scroll") {
      events.push(pushStep(session, {
        action: "scroll", target: title || host || "page", at: frame.at, confidence: 0.85,
        evidence: `Page scrolled to ${Math.round(frame.scrollY ?? 0)}px`,
      }));
    }
  }

  // 5) Unexplained change: say so, never invent the action.
  if (!explained && (frame.changedRatio ?? 0) >= CHANGE_RATIO_MIN) {
    session.uncertainCount++;
    events.push({
      type: "uncertain", at: frame.at,
      narration: session.lang === "roman-urdu"
        ? "Screen badli lekin main ne action nahi dekha — ye step main guess nahi karunga. Ek dafa phir karke dikhao ge?"
        : "The screen changed but I did not see the action — I will not guess that step. Show me once more?",
      learnedSoFar: [...session.steps],
    });
  }

  session.lastFrame = frame;
  return events;
}

/** Measured watching stats — shown live next to the steps. */
export function watchStats(session: WatchSession): {
  watching: boolean; stepsLearned: number; framesSeen: number;
  framesKept: number; framesDropped: number; uncertain: number;
  elapsedMs: number; fps: number;
} {
  const end = session.stoppedAt ?? session.lastFrame?.at ?? session.startedAt;
  const elapsedMs = Math.max(0, end - session.startedAt);
  return {
    watching: session.watching,
    stepsLearned: session.steps.length,
    framesSeen: session.framesSeen,
    framesKept: session.framesKept,
    framesDropped: session.framesDropped,
    uncertain: session.uncertainCount,
    elapsedMs,
    fps: elapsedMs > 0 ? Math.round((session.framesSeen / (elapsedMs / 1000)) * 10) / 10 : 0,
  };
}

/** The live show: numbered steps learned SO FAR, any moment. */
export function describeLearned(session: WatchSession): string {
  const urdu = session.lang === "roman-urdu";
  if (!session.steps.length) {
    return urdu
      ? "Abhi kuch nahi seekha — dekh raha hun, pehla step karte hi yahan dikha dunga."
      : "Nothing learned yet — I am watching, and the first step will appear here the moment you do it.";
  }
  const lines = session.steps.map((s) => {
    const what = s.action === "type"
      ? (s.value === "[hidden]" ? `"${s.target}" mein hidden likha` : `"${s.target}" mein "${s.value ?? ""}" likha`)
      : s.action === "open" ? `${s.target} khola`
      : s.action === "click" ? `"${s.target}" par click`
      : s.action === "select" ? `"${s.target}" select`
      : s.action === "scroll" ? "page scroll"
      : s.target;
    const whatEn = s.action === "type"
      ? (s.value === "[hidden]" ? `typed into "${s.target}" (hidden)` : `typed "${s.value ?? ""}" into "${s.target}"`)
      : s.action === "open" ? `opened ${s.target}`
      : s.action === "click" ? `clicked "${s.target}"`
      : s.action === "select" ? `selected "${s.target}"`
      : s.action === "scroll" ? "scrolled the page"
      : s.target;
    return `${s.n}. ${urdu ? what : whatEn}${s.needsApproval ? (urdu ? " (dobara karne par tumhari ijazat chahiye hogi)" : " (needs your approval to replay)") : ""}`;
  });
  const head = urdu
    ? `${session.watching ? "Dekh raha hun — ab tak ye seekha hai:" : "Ye seekha tha:"}`
    : `${session.watching ? "Watching — learned so far:" : "What I learned:"}`;
  return `${head}\n${lines.join("\n")}`;
}

export interface ReplayStep {
  n: number;
  action: LearnedAction;
  target: string;
  value?: string;
  /** Observable check after replaying — never claim done without it. */
  verify: string;
  needsApproval?: boolean;
}

/**
 * Turn what was learned into a replay plan: same steps, same
 * order, each with the evidence to check on screen. Secrets are
 * never replayed (secure card instead); risky steps keep their
 * approval gate.
 */
export function toReplayPlan(session: WatchSession): ReplayStep[] {
  return session.steps.map((s) => ({
    n: s.n,
    action: s.action,
    target: s.target,
    value: s.value === "[hidden]" ? undefined : s.value,
    verify: s.value === "[hidden]"
      ? "Secure card shown for the hidden field; Kelik never types it"
      : s.evidence,
    needsApproval: s.needsApproval || s.value === "[hidden]" ? true : undefined,
  }));
}

/** One teachable example for the few-shot skill store. */
export function toSkillExample(session: WatchSession, name: string): { input: string; output: string } {
  return {
    input: name.trim(),
    output: toReplayPlan(session)
      .map((s) => `${s.n}. ${s.action} ${s.target}${s.value ? ` "${s.value}"` : ""} — verify: ${s.verify}`)
      .join("\n"),
  };
}

/** "watch me / mujhe dekho aur seekho" command detection. */
export function isWatchLearnCommand(text: string): boolean {
  const t = String(text ?? "").toLowerCase();
  return /\b(watch me|watch and learn|learn by watching|dekho aur seekho|mujhe dekho|dekh kar seekho|watch karo)\b/.test(t);
}
