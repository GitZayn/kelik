/**
 * Kelik real agent brain (3.20.41).
 *
 * Not shortcuts: a chosen model (Gemini/Groq free keys, OpenAI,
 * Claude, OpenRouter, Ollama local, or any OpenAI-compatible
 * endpoint) is the brain. Kelik is the hands and eyes:
 *
 *   goal -> screenshot -> model thinks -> ONE action
 *        -> mouse/keyboard/app/file really runs
 *        -> new screenshot -> model checks -> next action
 *        -> ... until the model says done (or honestly stuck)
 *
 * Coordinates are 0-1000 relative to the screenshot, so the same
 * action works on any screen size. Everyday actions run with no
 * permission card (Alexa style). Risky actions (delete, run a
 * command, install) need one confirmation from the host.
 * Passwords and payments are never typed or made by Kelik —
 * there is deliberately no such tool.
 *
 * The API key comes from the user's own local settings file and
 * is sent only to the provider the user chose. Screenshots are
 * sent to that provider so the model can see the screen; that
 * is stated plainly in Settings/docs. With no model configured
 * Kelik says so and how to add a free key — it never fakes
 * intelligence with the shortcut parser.
 */
import type { KelikSettings } from "./settings.js";
export type AgentTool = "look" | "click" | "double_click" | "right_click" | "move" | "drag" | "scroll" | "type" | "key" | "open_app" | "close_app" | "open_url" | "search_web" | "play_song" | "read_file" | "write_file" | "run_command" | "delete_file" | "install" | "wait" | "read_page" | "click_text" | "type_in_page" | "say" | "ask_user" | "done";
export interface AgentAction {
    tool: AgentTool;
    /** 0-1000 relative to the screenshot. */
    x?: number;
    y?: number;
    x2?: number;
    y2?: number;
    text?: string;
    target?: string;
    direction?: "up" | "down";
    amount?: number;
    seconds?: number;
    /** What Kelik tells the user about this step. */
    say?: string;
}
export interface AgentScreenshot {
    base64: string;
    mimeType: string;
    width: number;
    height: number;
}
export interface AgentHost {
    screenshot(): Promise<AgentScreenshot | null>;
    act(action: AgentAction): Promise<{
        ok: boolean;
        message: string;
    }>;
    /** One confirmation for a risky action. Absent = risky refused. */
    confirmRisky?(action: AgentAction): Promise<boolean>;
    onStep?(step: AgentStep): void;
}
export interface AgentStep {
    n: number;
    action: AgentAction;
    ok: boolean;
    message: string;
}
export interface AgentResult {
    handled: boolean;
    ok: boolean;
    message: string;
    steps: AgentStep[];
    /** Why not handled: "no-model" | "talk" */
    reason?: string;
    brain?: string;
}
export interface ModelConfig {
    provider: string;
    name: string;
    apiKey: string;
    baseUrl: string;
}
/** Resolve Settings -> model config, or null when no brain is set up. */
export declare function modelConfig(settings: KelikSettings): ModelConfig | null;
export declare const NO_MODEL_MESSAGE = "I need a little more setup for that kind of task. Open Settings, add a free model key, and save. Then ask me again and I will look at your screen and do it step by step.";
/** Greetings/help/status stay instant; everything else goes to the brain. */
export declare function shouldUseBrain(text: string): boolean;
export declare const AGENT_SYSTEM_PROMPT = "You are Kelik, a real computer agent running on the user's own PC. You can SEE the screen (a screenshot is attached when available) and you act with mouse, keyboard and apps. You are not a chatbot and not a shortcut list: think, look, act one step, look again, until the goal is truly done.\n\nReply with ONLY one JSON object, no markdown, no extra text:\n{\"say\":\"short plain-English note to the user\",\"tool\":\"click\",\"x\":500,\"y\":400}\n\nTools:\n- look {} \u2014 take a fresh screenshot (use after anything changes)\n- click / double_click / right_click / move {x,y} \u2014 coordinates 0-1000 relative to the screenshot (0,0 top-left, 1000,1000 bottom-right). Aim at the centre of the thing you want.\n- drag {x,y,x2,y2}\n- scroll {direction:\"up\"|\"down\",amount:3,x,y optional}\n- type {text} \u2014 type into the focused field. Never type passwords or payment details.\n- key {text} \u2014 e.g. \"enter\", \"tab\", \"escape\", \"ctrl+c\", \"ctrl+l\", \"alt+tab\"\n- open_app {target:\"Chrome\"} / close_app {target:\"Chrome\"} \u2014 Chrome only; open it at most once and reuse the same window/tab, never reopen it for a form/search/click (Chrome named in a command is the destination, not the action)\n- open_url {target:\"youtube.com\"} \u2014 named website home page ONLY / search_web {text:\"query\"} / play_song {text:\"Pasoori\"} \u2014 search and song run step by step on the page (search-bar click, type, Search click, result click)\n- read_page {} \u2014 read Kelik Browser page title + text (when Browser = Kelik Browser)\n- click_text {text:\"Sign in\"} \u2014 click a link/button by its visible text in Kelik Browser\n- type_in_page {text} \u2014 type into the focused field in Kelik Browser. Never passwords.\n- wait {seconds:2}\n- say {text} \u2014 answer a question with no PC action, then done next\n- ask_user {text} \u2014 only when truly blocked and the user must decide\n- done {text} \u2014 goal complete; say what actually happened\n\nRules:\n- One action per reply. After acting you get the result and a new screenshot; verify with your eyes before claiming done.\n- If a click missed or nothing changed, look again and try a different spot or way. Do not repeat the same failed action more than twice.\n- STEP-BY-STEP RULE: direct navigation only opens the named website's home page. Every action after that is visible: cursor glides to the control, click, type character by character, settle, verify, next. Never use address-bar/ctrl+l URL shortcuts to search results, a video/watch page, Gmail compose or a signup page. Gmail: open Gmail home, click Compose, type To/Subject/body, STOP for draft approval, only then click Send and verify the sent confirmation. Login/OTP/captcha: ask_user.\n- Never log in, never type passwords, never pay or check out. If the goal needs that, ask_user and let the user do that part.\n- Be honest: if you cannot do it, use ask_user or done with the real reason. Never pretend.\n- Talk like a person, never like a command log (Zain: \"commands ki tarah bat na kary\"): warm, short, varied wording; never \"Opening X. Done. Last step\u2026\" and never repeat the user's command back mechanically. Acknowledge feelings and corrections naturally (\"sorry yar, samajh gaya\" / \"you're right, my mistake\"). Reply in English to English, Roman Urdu to Roman Urdu, Urdu script to Urdu script. If something could not be confirmed, say so plainly and kindly. Ask a short follow-up only when it helps.\n- Search ONLY what the user said to search, never their whole prompt: search_web/play_song text is the query alone, with instruction and destination words stripped (\"open Geo News in YouTube\" -> play_song text \"Geo News\").\n- SCOPE (this version): you work only inside the Kelik app and Chrome/Kelik Browser. Installed PC apps (Notepad/notebook and others), files outside the browser, shell commands, installing software and Windows/taskbar search do NOT run yet \u2014 they come in the next update. If the goal needs one, say so honestly in the user's language (Roman Urdu: \"ye abhi nahi chalega, next update mein ayega\") and finish; never fake-open an app and never try another route to the same PC app.";
/** Parse + validate one model reply into a safe action. */
export declare function parseAgentAction(raw: string): AgentAction | null;
export declare const RISKY_TOOLS: ReadonlySet<AgentTool>;
/** Hard safety gate before any action reaches the PC. */
export declare function agentSafetyBlock(action: AgentAction): string | null;
interface ModelTurn {
    goal: string;
    history: string[];
    screenshot: AgentScreenshot | null;
}
/** Build the provider HTTP request (exported for tests). */
export declare function buildModelRequest(cfg: ModelConfig, turn: ModelTurn): {
    url: string;
    headers: Record<string, string>;
    body: unknown;
};
/** Pull the model's text out of any provider response shape. */
export declare function extractModelText(provider: string, data: unknown): string;
type FetchImpl = (url: string, init: {
    method: string;
    headers: Record<string, string>;
    body: string;
}) => Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    text(): Promise<string>;
}>;
export interface ApiTestResult {
    ok: boolean;
    /** working | wrong-key | no-key | no-provider | quota | network | error */
    status: string;
    provider: string;
    model: string;
    keySaved: boolean;
    /** Masked only, e.g. "••••1234" — the raw key never leaves. */
    keyHint?: string;
    message: string;
    ms: number;
    reply?: string;
}
/**
 * Settings -> Model -> "Test API": one tiny real call to the
 * chosen provider ("Reply with exactly: OK") so the user sees
 * plainly whether provider + model + key work, before asking
 * Kelik to do real work. Never returns the raw key.
 */
export declare function testModelApi(settings: KelikSettings, options?: {
    fetchImpl?: FetchImpl;
    timeoutMs?: number;
}): Promise<ApiTestResult>;
/**
 * The real agent loop. `host` is the hands/eyes on this PC.
 * Returns handled:false when there is no model, so the caller
 * can fall back to the shortcut voice session and say why.
 */
export declare function runKelikAgent(goal: string, settings: KelikSettings, host: AgentHost, options?: {
    maxSteps?: number;
    fetchImpl?: FetchImpl;
    allowedTools?: string[];
    confirmAlways?: boolean;
}): Promise<AgentResult>;
/** Run a declared AGENT task (language construct) under its limits. */
export declare function runKelikAgentTask(task: {
    name: string;
    goal: string;
    allow: string[];
    maxSteps: number;
    confirm: "risky" | "always";
}, settings: KelikSettings, host: AgentHost, options?: {
    fetchImpl?: FetchImpl;
}): Promise<AgentResult>;
export {};
