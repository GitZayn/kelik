/**
 * Kelik real agent brain (3.20.41).
 *
 * Not shortcuts: a chosen model (Gemini/Groq free keys, OpenAI,
 * Claude, OpenRouter, Ollama local, Loyal 6GB local (text-only,
 * on the user's own PC via patched llama.cpp), or any OpenAI-compatible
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
    /** User pressed Stop: never fall through to another route. */
    cancelled?: boolean;
}
export interface ModelConfig {
    provider: string;
    name: string;
    apiKey: string;
    baseUrl: string;
}
/** Local brains that need no API key: the model runs on this PC. */
export declare const LOCAL_PROVIDERS: ReadonlySet<string>;
/** Resolve Settings -> model config, or null when no brain is set up. */
export declare function modelConfig(settings: KelikSettings): ModelConfig | null;
export declare const NO_MODEL_MESSAGE = "I need a little more setup for that kind of task. Open Settings, add a free model key, and save. Then ask me again and I will look at your screen and do it step by step.";
/** Greetings/help/status stay instant; everything else goes to the brain. */
export declare function shouldUseBrain(text: string): boolean;
export declare const AGENT_SYSTEM_PROMPT: string;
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
    signal?: AbortSignal;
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
    signal?: AbortSignal;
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
