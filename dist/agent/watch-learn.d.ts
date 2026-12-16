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
    cursor?: {
        x: number;
        y: number;
    };
    scrollY?: number;
    /** 0..1 share of pixels changed vs previous frame, if known. */
    changedRatio?: number;
}
export type LearnedAction = "open" | "click" | "type" | "select" | "scroll" | "press-enter" | "wait";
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
export type WatchEventType = "watching" | "step-learned" | "step-updated" | "uncertain" | "stopped";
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
export declare const WATCH_LIMITS: string[];
/** Keyframe heartbeat: keep at least one frame this often. */
export declare const KEYFRAME_HEARTBEAT_MS = 2000;
/** Pixel change at/above this counts as a real screen change. */
export declare const CHANGE_RATIO_MIN = 0.02;
/** Cursor within this distance of an element centre = on it. */
export declare const CURSOR_ON_ELEMENT_PX = 48;
export declare function isSecretField(el: WatchElement): boolean;
export declare function startWatching(opts: {
    consent: boolean;
    lang?: WatchLang;
    at?: number;
}): {
    session: WatchSession;
    event: WatchEvent;
};
export declare function stopWatching(session: WatchSession, at?: number): WatchEvent;
/**
 * Is this frame worth keeping? Motion alone is not learning:
 * keep a frame when the page, a field value, an element state or
 * the scroll position changed, when pixels changed enough, or on
 * the heartbeat. Everything else is dropped and counted.
 */
export declare function isKeyframe(prev: WatchFrame | undefined, frame: WatchFrame, lastKeptAt: number): boolean;
/**
 * Feed one frame. Returns the events to SHOW RIGHT NOW (possibly
 * none — a dropped motion frame shows nothing new). This is the
 * realtime contract Zain asked for: the step appears in the same
 * moment it is learned, with the whole list so far attached.
 */
export declare function ingestFrame(session: WatchSession, frame: WatchFrame): WatchEvent[];
/** Measured watching stats — shown live next to the steps. */
export declare function watchStats(session: WatchSession): {
    watching: boolean;
    stepsLearned: number;
    framesSeen: number;
    framesKept: number;
    framesDropped: number;
    uncertain: number;
    elapsedMs: number;
    fps: number;
};
/** The live show: numbered steps learned SO FAR, any moment. */
export declare function describeLearned(session: WatchSession): string;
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
export declare function toReplayPlan(session: WatchSession): ReplayStep[];
/** One teachable example for the few-shot skill store. */
export declare function toSkillExample(session: WatchSession, name: string): {
    input: string;
    output: string;
};
/** "watch me / mujhe dekho aur seekho" command detection. */
export declare function isWatchLearnCommand(text: string): boolean;
