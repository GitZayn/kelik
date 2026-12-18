/**
 * Separate work tabs (Zain, 2026-12-18): "chat ke liye alag tab,
 * websites code wagera ke liye alag, tasks ke liye alag, chrome
 * ke liye alag". Tabs are rooms, not engines: one shared core
 * (intent, decision-router, guardrails, self-healing, memory,
 * skills) behind five rooms, so a fix lands once and healing
 * works in every tab. Additive only — executors are unchanged;
 * this module only says WHICH room a request/plan belongs to.
 */
import { type RouteSurface } from "./decision-router.js";
export type WorkTab = "chat" | "tasks" | "browser" | "code" | "chrome";
export declare const WORK_TABS: readonly WorkTab[];
export declare const WORK_TAB_LABELS: Record<WorkTab, string>;
/** What each room is for — shown in the tab panel, English only. */
export declare const WORK_TAB_HINTS: Record<WorkTab, string>;
export declare function tabForSurface(surface: RouteSurface): WorkTab;
/** Plan kinds the executors already emit -> room. Unknown kinds
 *  fall back to the request text, never to a guessed room. */
export declare function tabForPlan(plan: {
    kind?: string;
    target?: string;
    request?: string;
} | null | undefined, request?: string): WorkTab;
export declare function tabForRequest(request: string): WorkTab;
/** Self-healing is one engine for every room; only the safe
 *  first move differs. Hard stops never heal, in any tab. */
export declare const HEALING_BY_TAB: Record<WorkTab, string>;
export declare const HEALING_HARD_STOPS: readonly ["permission", "password", "otp", "captcha", "payment", "user-stop"];
