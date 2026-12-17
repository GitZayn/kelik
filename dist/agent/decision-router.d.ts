/**
 * Decision routing (Zain 2026-12-17): "esko pata nhi chalta
 * konsa kam browser ka hai konsa chrome browser ka konsa pc ka".
 * One classifier decides WHERE a request runs, with a reason
 * and confidence, logged by the host. Ask only when truly
 * ambiguous. Rules:
 *  - Google / login / account work        -> Chrome
 *  - public web / search / video          -> Kelik Browser
 *    (unless user says Chrome / current tab -> Chrome)
 *  - files / programs / system            -> PC terminal
 *  - screen icon / desktop click          -> PC mouse
 *  - questions / talk                     -> chat, no browser
 *  - website create                       -> chat details + engine
 *  - robot / game commands                -> robot / game
 */
export type RouteSurface = "chat" | "kelik-browser" | "chrome" | "pc-terminal" | "pc-mouse" | "website-build" | "robot" | "game";
export interface RouteDecision {
    surface: RouteSurface;
    confidence: number;
    reason: string;
    /** True only when truly ambiguous — host asks one question. */
    ask: boolean;
    question?: string;
}
export declare function routeDecision(raw: string, context?: {
    chromeConnected?: boolean;
    currentTab?: boolean;
}): RouteDecision;
/** One-line log for host/task log (no raw secrets). */
export declare function routeLogLine(d: RouteDecision): string;
