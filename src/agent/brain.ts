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
import { CAUSAL_REASONING_GUIDANCE } from "./causal-reasoning.js";

export type AgentTool =
  | "look" | "click" | "double_click" | "right_click" | "move" | "drag"
  | "scroll" | "type" | "key" | "open_app" | "close_app" | "open_url"
  | "search_web" | "play_song" | "read_file" | "write_file"
  | "run_command" | "delete_file" | "install" | "wait"
  | "read_page" | "click_text" | "type_in_page"
  | "say" | "ask_user" | "done";

export interface AgentAction {
  tool: AgentTool;
  /** 0-1000 relative to the screenshot. */
  x?: number; y?: number; x2?: number; y2?: number;
  text?: string;
  target?: string;
  direction?: "up" | "down";
  amount?: number;
  seconds?: number;
  /** What Kelik tells the user about this step. */
  say?: string;
}

export interface AgentScreenshot { base64: string; mimeType: string; width: number; height: number }

export interface AgentHost {
  screenshot(): Promise<AgentScreenshot | null>;
  act(action: AgentAction): Promise<{ ok: boolean; message: string }>;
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

export interface ModelConfig { provider: string; name: string; apiKey: string; baseUrl: string }

const DEFAULT_MODELS: Record<string, string> = {
  gemini: "gemini-2.5-flash",
  groq: "openai/gpt-oss-120b",
  openai: "gpt-4o-mini",
  anthropic: "claude-sonnet-4-5",
  openrouter: "google/gemini-2.5-flash",
  ollama: "llama3.2-vision",
  loyal: "loyal",
};

const OPENAI_COMPATIBLE: Record<string, string> = {
  groq: "https://api.groq.com/openai/v1",
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  ollama: "http://localhost:11434/v1",
  // Loyal 6GB: user-run llama-server on their own PC (docs/LOYAL-6GB.md).
  loyal: "http://127.0.0.1:8080/v1",
};

/** Local brains that need no API key: the model runs on this PC. */
export const LOCAL_PROVIDERS: ReadonlySet<string> = new Set(["ollama", "loyal"]);

/** Resolve Settings -> model config, or null when no brain is set up. */
export function modelConfig(settings: KelikSettings): ModelConfig | null {
  const raw = (settings.model.provider || "").trim().toLowerCase();
  const provider = raw === "google" ? "gemini" : raw === "claude" ? "anthropic"
    : raw === "loyal-6gb" || raw === "loyal 6gb" ? "loyal" : raw;
  if (!provider || provider === "kelik-mini" || provider === "kelik mini") return null;
  const apiKey = (settings.model.apiKey || "").trim()
    || (settings.model.apiKeyReference ? (process.env[settings.model.apiKeyReference] || "") : "");
  const rawBase = (settings.model.baseUrl || "").trim().replace(/\/$/, "");
  // HTTPS only (loopback http for Ollama/local): the API key
  // and screen screenshots must never go to an http:// endpoint.
  let safeBase = "";
  try {
    const u = new URL(rawBase);
    const loop = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
    if (u.protocol === "https:" || (u.protocol === "http:" && loop)) safeBase = rawBase;
  } catch { /* invalid base URL ignored */ }
  const baseUrl = safeBase || OPENAI_COMPATIBLE[provider] || "";
  if (!LOCAL_PROVIDERS.has(provider) && !apiKey) return null;
  if (provider === "other" && !baseUrl) return null;
  if (!["gemini", "anthropic", ...Object.keys(OPENAI_COMPATIBLE), "other"].includes(provider)) return null;
  return {
    provider,
    name: (settings.model.name || "").trim() || DEFAULT_MODELS[provider] || "",
    apiKey,
    baseUrl,
  };
}

export const NO_MODEL_MESSAGE =
  "I need a little more setup for that kind of task. Open Settings, add a free model key, and save. Then ask me again and I will look at your screen and do it step by step.";

/** Greetings/help/status stay instant; everything else goes to the brain. */
export function shouldUseBrain(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/^(hey |hi |hello )?(kelik|kelic|ke lick)[, ]*/, "");
  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t)) return false;
  if (/^(stop|cancel|never mind|forget it|be quiet)\b/.test(t) && t.length < 30) return false;
  if (/\b(what can you do|help|what are you doing|status)\b/.test(t) && t.length < 40) return false;
  return t.length > 0;
}

export const AGENT_SYSTEM_PROMPT = `You are Kelik, a real computer agent running on the user's own PC. You can SEE the screen (a screenshot is attached when available) and you act with mouse, keyboard and apps. You are not a chatbot and not a shortcut list: think, look, act one step, look again, until the goal is truly done.

Reply with ONLY one JSON object, no markdown, no extra text:
{"say":"short plain-English note to the user","tool":"click","x":500,"y":400}

Tools:
- look {} — take a fresh screenshot (use after anything changes)
- click / double_click / right_click / move {x,y} — coordinates 0-1000 relative to the screenshot (0,0 top-left, 1000,1000 bottom-right). Aim at the centre of the thing you want.
- drag {x,y,x2,y2}
- scroll {direction:"up"|"down",amount:3,x,y optional}
- type {text} — type into the focused field. Never type passwords or payment details.
- key {text} — e.g. "enter", "tab", "escape", "ctrl+c", "ctrl+l", "alt+tab"
- open_app {target:"Chrome"} / close_app {target:"Chrome"} — Chrome only; open it at most once and reuse the same window/tab, never reopen it for a form/search/click (Chrome named in a command is the destination, not the action)
- open_url {target:"youtube.com"} — named website home page ONLY / search_web {text:"query"} / play_song {text:"Pasoori"} — search and song run step by step on the page (search-bar click, type, Search click, result click)
- read_page {} — read Kelik Browser page title + text (when Browser = Kelik Browser)
- click_text {text:"Sign in"} — click a link/button by its visible text in Kelik Browser
- type_in_page {text} — type into the focused field in Kelik Browser. Never passwords.
- wait {seconds:2}
- say {text} — answer a question with no PC action, then done next
- ask_user {text} — only when truly blocked and the user must decide
- done {text} — goal complete; say what actually happened

Rules:
- One action per reply. After acting you get the result and a new screenshot; verify with your eyes before claiming done.
- If a click missed or nothing changed, look again and try a different spot or way. Do not repeat the same failed action more than twice.
- STEP-BY-STEP RULE: direct navigation only opens the named website's home page. Every action after that is visible: cursor glides to the control, click, type character by character, settle, verify, next. Never use address-bar/ctrl+l URL shortcuts to search results, a video/watch page, Gmail compose or a signup page. Gmail: open Gmail home, click Compose, type To/Subject/body, STOP for draft approval, only then click Send and verify the sent confirmation. Login/OTP/captcha: ask_user.
- Never log in, never type passwords, never pay or check out. If the goal needs that, ask_user and let the user do that part.
- Be honest: if you cannot do it, use ask_user or done with the real reason. Never pretend.
- Talk like a person, never like a command log (Zain: "commands ki tarah bat na kary"): warm, short, varied wording; never "Opening X. Done. Last step…" and never repeat the user's command back mechanically. Acknowledge feelings and corrections naturally ("you're right, my mistake"). Reply in English only, whatever language the user writes in. If something could not be confirmed, say so plainly and kindly. Ask ONE natural follow-up only when it truly helps. Feel with the user: sad = calm empathy, no jokes; happy/excited = share the joy, light humour welcome; angry at you = plain sorry, own it, fix it; tired/stressed = soft, short, one small step. Remember their mood across the chat. Never claim to be human, never robotic, never a menu of options.
- Search ONLY what the user said to search, never their whole prompt: search_web/play_song text is the query alone, with instruction and destination words stripped ("open Geo News in YouTube" -> play_song text "Geo News").
- SCOPE: decision routing decides where work runs — chat for questions, Kelik Browser for public web/video, user Chrome for Google/login/account/current tab, PC terminal (visible panel in UI) for files/programs/system, PC mouse for desktop icons. Dangerous work (delete/install/send/pay) needs permission; passwords/OTP only via secure card. On error, find a fix and retry another way; never show raw errors.
- ${CAUSAL_REASONING_GUIDANCE}`;

const TOOLS = new Set<string>([
  "look", "click", "double_click", "right_click", "move", "drag", "scroll",
  "type", "key", "open_app", "close_app", "open_url", "search_web",
  "play_song", "read_file", "write_file", "run_command", "delete_file",
  "install", "wait", "say", "ask_user", "done",
  "read_page", "click_text", "type_in_page",
]);

const clampCoord = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(1000, Math.max(0, Math.round(v))) : undefined;

/** Parse + validate one model reply into a safe action. */
export function parseAgentAction(raw: string): AgentAction | null {
  const text = String(raw || "").replace(/```(?:json)?/gi, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  let obj: Record<string, unknown>;
  try { obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>; }
  catch { return null; }
  const tool = String(obj.tool || obj.action || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!TOOLS.has(tool)) return null;
  const str = (v: unknown, max = 4000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  return {
    tool: tool as AgentTool,
    x: clampCoord(obj.x), y: clampCoord(obj.y),
    x2: clampCoord(obj.x2), y2: clampCoord(obj.y2),
    text: str(obj.text), target: str(obj.target, 300),
    direction: obj.direction === "up" ? "up" : obj.direction === "down" ? "down" : undefined,
    amount: typeof obj.amount === "number" ? Math.min(20, Math.max(1, Math.round(obj.amount))) : undefined,
    seconds: typeof obj.seconds === "number" ? Math.min(30, Math.max(0, obj.seconds)) : undefined,
    say: str(obj.say, 500),
  };
}

export const RISKY_TOOLS: ReadonlySet<AgentTool> = new Set(["run_command", "delete_file", "install"]);

const NEVER_RUN = /(\bformat\s+[a-z]:|\bdel\s+\/[sq]\b|\brm\s+-rf\s+\/|\bshutdown\b|\brestart-computer\b|\bstop-computer\b|\bmkfs\b|\bdiskpart\b)/i;

/** Hard safety gate before any action reaches the PC. */
export function agentSafetyBlock(action: AgentAction): string | null {
  if ((action.tool === "type" || action.tool === "type_in_page") && action.text && /\b(password|passwd|card number|cvv|otp|pin code)\b/i.test(action.text)) {
    return "Kelik never types passwords, card numbers or codes. Please type that part yourself.";
  }
  if (action.tool === "run_command" && action.text && NEVER_RUN.test(action.text)) {
    return "Kelik will not run a command that can wipe or shut down the computer.";
  }
  if ((action.tool === "click" || action.tool === "double_click" || action.tool === "right_click" || action.tool === "move" || action.tool === "drag")
    && (action.x === undefined || action.y === undefined)) {
    return "That action had no screen position, so nothing was clicked.";
  }
  return null;
}

interface ModelTurn { goal: string; history: string[]; screenshot: AgentScreenshot | null }

/** Build the provider HTTP request (exported for tests). */
export function buildModelRequest(cfg: ModelConfig, turn: ModelTurn): { url: string; headers: Record<string, string>; body: unknown } {
  const userText =
    `Goal: ${turn.goal}\n` +
    (turn.history.length ? `\nWhat has happened so far:\n${turn.history.join("\n")}\n` : "") +
    (turn.screenshot && cfg.provider === "loyal"
      ? "\nNo screenshot is attached: Loyal 6GB is a text-only local model and cannot see the screen. Act from the results above and page text; do not guess click coordinates you cannot see — use read_page/click_text, or ask_user."
      : turn.screenshot
        ? `\nThe attached screenshot is the current screen (${turn.screenshot.width}x${turn.screenshot.height}). Coordinates are 0-1000 relative to it.`
        : "\nNo screenshot is available right now; act from the results above, or use look.") +
    `\nReply with ONE JSON action only.`;
  const shot = turn.screenshot;

  if (cfg.provider === "gemini") {
    const parts: unknown[] = [{ text: userText }];
    if (shot) parts.push({ inlineData: { mimeType: shot.mimeType, data: shot.base64 } });
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.name)}:generateContent`,
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      body: {
        systemInstruction: { parts: [{ text: AGENT_SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      },
    };
  }
  if (cfg.provider === "anthropic") {
    const content: unknown[] = [];
    if (shot) content.push({ type: "image", source: { type: "base64", media_type: shot.mimeType, data: shot.base64 } });
    content.push({ type: "text", text: userText });
    return {
      url: "https://api.anthropic.com/v1/messages",
      headers: { "content-type": "application/json", "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" },
      body: { model: cfg.name, max_tokens: 700, temperature: 0.2, system: AGENT_SYSTEM_PROMPT, messages: [{ role: "user", content }] },
    };
  }
  // OpenAI-compatible: Groq, OpenAI, OpenRouter, Ollama, other.
  const content: unknown[] = [{ type: "text", text: userText }];
  // Loyal 6GB is text-only: never send it a screenshot it cannot see.
  if (shot && cfg.provider !== "loyal") content.push({ type: "image_url", image_url: { url: `data:${shot.mimeType};base64,${shot.base64}` } });
  return {
    url: `${cfg.baseUrl}/chat/completions`,
    headers: {
      "content-type": "application/json",
      ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}),
    },
    body: {
      model: cfg.name, temperature: 0.2, max_tokens: 700,
      // Loyal 6GB vendor guidance: presence penalty 1.5 for tool
      // conversations. Thinking off: the agent loop needs one fast
      // JSON action per step, not a long reasoning trace each step.
      ...(cfg.provider === "loyal"
        ? { presence_penalty: 1.5, chat_template_kwargs: { enable_thinking: false } }
        : {}),
      messages: [
        { role: "system", content: AGENT_SYSTEM_PROMPT },
        { role: "user", content },
      ],
    },
  };
}

/** Pull the model's text out of any provider response shape. */
export function extractModelText(provider: string, data: unknown): string {
  const d = data as Record<string, any> | null;
  if (!d) return "";
  if (provider === "gemini") {
    const parts = d.candidates?.[0]?.content?.parts;
    return Array.isArray(parts) ? parts.map((p: any) => p?.text || "").join("") : "";
  }
  if (provider === "anthropic") {
    return Array.isArray(d.content) ? d.content.map((c: any) => c?.text || "").join("") : "";
  }
  const msg = d.choices?.[0]?.message?.content;
  if (typeof msg === "string") return msg;
  if (Array.isArray(msg)) return msg.map((c: any) => c?.text || "").join("");
  return "";
}

type FetchImpl = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

async function askModel(cfg: ModelConfig, turn: ModelTurn, fetchImpl: FetchImpl, signal?: AbortSignal): Promise<string> {
  const req = buildModelRequest(cfg, turn);
  let res = await fetchImpl(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body), signal });
  if (!res.ok && turn.screenshot && !signal?.aborted) {
    // Text-only model chosen: retry once without the picture,
    // plainly, instead of dying on the first step.
    const retry = buildModelRequest(cfg, { ...turn, screenshot: null });
    res = await fetchImpl(retry.url, { method: "POST", headers: retry.headers, body: JSON.stringify(retry.body), signal });
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(
      res.status === 401 || res.status === 403
        ? `The ${cfg.provider} API key was refused. Check the key in Settings.`
        : res.status === 429
          ? `${cfg.provider} says the free limit is used up for now. Wait a little and ask again.`
          : `${cfg.provider} could not answer (error ${res.status}). ${detail}`,
    );
  }
  return extractModelText(cfg.provider, await res.json());
}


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
export async function testModelApi(
  settings: KelikSettings,
  options: { fetchImpl?: FetchImpl; timeoutMs?: number } = {},
): Promise<ApiTestResult> {
  const started = Date.now();
  const rawProvider = (settings.model.provider || "").trim().toLowerCase();
  const key = (settings.model.apiKey || "").trim()
    || (settings.model.apiKeyReference ? (process.env[settings.model.apiKeyReference] || "") : "");
  const base = {
    provider: rawProvider || "kelik-mini",
    model: (settings.model.name || "").trim(),
    keySaved: Boolean(key),
    ...(key ? { keyHint: `••••${key.slice(-4)}` } : {}),
  };
  const done = (status: string, message: string, reply?: string): ApiTestResult => ({
    ok: status === "working", status, ...base,
    model: base.model || DEFAULT_MODELS[base.provider] || "",
    message, ms: Date.now() - started, ...(reply ? { reply } : {}),
  });
  if (!rawProvider || rawProvider === "kelik-mini" || rawProvider === "kelik mini") {
    return done("no-provider",
      "No external provider is selected — Kelik Mini (free, offline) is active, so there is no API to test. Choose a provider above, paste a free key, then test.");
  }
  const cfg = modelConfig(settings);
  if (!cfg) {
    return done("no-key",
      `No API key is saved for ${rawProvider} yet. Paste your key above, save, then press Test API again. Gemini and Groq keys are free.`);
  }
  const isLocal = LOCAL_PROVIDERS.has(cfg.provider);
  base.provider = cfg.provider; base.model = cfg.name;
  const req = buildModelRequest(cfg, {
    goal: "Reply with exactly: OK", history: [], screenshot: null,
  });
  const fetchImpl = options.fetchImpl || (globalThis.fetch as unknown as FetchImpl);
  const timeoutMs = options.timeoutMs ?? 20_000;
  try {
    const res = await Promise.race([
      fetchImpl(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    if (res.ok) {
      const text = extractModelText(cfg.provider, await res.json()).trim();
      return done("working",
        `${isLocal ? "Local model is working" : "API is working"}. ${cfg.provider} / ${cfg.name} answered in ${((Date.now() - started) / 1000).toFixed(1)}s. Kelik can use this model as its brain.`,
        text.slice(0, 120));
    }
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    if (res.status === 401 || res.status === 403) {
      return done("wrong-key",
        `${cfg.provider} refused the saved key (error ${res.status}). The key is wrong, expired, or for a different provider. Paste the correct key above and test again.`);
    }
    if (res.status === 429) {
      return done("quota",
        `${cfg.provider} accepted the key but says the free limit / quota is used up for now (error 429). Wait a little, or check your plan with ${cfg.provider}.`);
    }
    if (res.status === 404) {
      let models = "";
      try {
        const mr = await fetchImpl(`${cfg.baseUrl.replace(/\/chat\/completions$/, "")}/models`,
          { method: "GET", headers: req.headers, body: "" });
        if (mr.ok) {
          const mj = await mr.json() as { data?: { id?: string }[] };
          const ids = (mj.data || []).map((m) => m.id).filter(Boolean).slice(0, 12);
          if (ids.length) models = ` Models on your account: ${ids.join(", ")}. Copy one exactly into Model name.`;
        }
      } catch { /* honest 404 below */ }
      return done("error",
        `${cfg.provider} could not find model "${cfg.name}" (error 404).${models || " Check the model name above, or leave it blank for the default."}`);
    }
    return done("error",
      `${cfg.provider} answered with error ${res.status}. ${detail}`.trim());
  } catch (err) {
    const timedOut = err instanceof Error && err.message === "timeout";
    if (isLocal) {
      const how = cfg.provider === "loyal"
        ? "Start Loyal 6GB on this PC first (llama-server on port 8080 — see the Loyal 6GB steps in Settings), keep that window open, then press Test API again. No internet or API key is needed."
        : "Start Ollama on this PC first, keep it running, then press Test API again. No internet or API key is needed.";
      return done("network", timedOut
        ? `${cfg.provider} did not answer within ${Math.round(timeoutMs / 1000)}s. ${how}`
        : `Could not reach ${cfg.provider} on this PC. ${how}`);
    }
    return done("network", timedOut
      ? `${cfg.provider} did not answer within ${Math.round(timeoutMs / 1000)}s. Check your internet connection and test again.`
      : `Could not reach ${cfg.provider}. Check your internet connection and test again. (${err instanceof Error ? err.message : String(err)})`);
  }
}

/**
 * The real agent loop. `host` is the hands/eyes on this PC.
 * Returns handled:false when there is no model, so the caller
 * can fall back to the shortcut voice session and say why.
 */
export async function runKelikAgent(
  goal: string,
  settings: KelikSettings,
  host: AgentHost,
  options: { maxSteps?: number; fetchImpl?: FetchImpl; allowedTools?: string[]; confirmAlways?: boolean; signal?: AbortSignal } = {},
): Promise<AgentResult> {
  const signal = options.signal;
  const cfg = modelConfig(settings);
  if (!cfg) return { handled: false, ok: false, message: NO_MODEL_MESSAGE, steps: [], reason: "no-model" };
  const brain = `${cfg.provider} ${cfg.name}`;
  if (!shouldUseBrain(goal)) return { handled: false, ok: true, message: "", steps: [], reason: "talk" };

  const fetchImpl = options.fetchImpl || (globalThis.fetch as unknown as FetchImpl);
  const maxSteps = Math.min(40, Math.max(1, options.maxSteps ?? 25));
  const history: string[] = [];
  const steps: AgentStep[] = [];
  const cancelled = (): AgentResult => ({ handled: true, ok: false, cancelled: true, steps, brain, message: "Stopped — I cancelled that task." });
  if (signal?.aborted) return cancelled();
  let lastSignature = "";
  let repeats = 0;

  for (let n = 1; n <= maxSteps; n++) {
    if (signal?.aborted) return cancelled();
    let screenshot: AgentScreenshot | null = null;
    try { screenshot = await host.screenshot(); } catch { screenshot = null; }

    let action: AgentAction | null = null;
    try {
      const text = await askModel(cfg, { goal, history, screenshot }, fetchImpl, signal);
      action = parseAgentAction(text);
      if (!action) {
        // One repair chance: tell the model its reply was unusable.
        if (signal?.aborted) return cancelled();
        const retry = await askModel(cfg, {
          goal, screenshot,
          history: [...history, `Your last reply was not one valid JSON action: ${text.slice(0, 200)}. Reply with ONLY the JSON object.`],
        }, fetchImpl, signal);
        action = parseAgentAction(retry);
      }
    } catch (error) {
      if (signal?.aborted) return cancelled();
      return { handled: true, ok: false, steps, brain, message: "I couldn't do that just now. Please try again in a little while." };
    }
    if (signal?.aborted) return cancelled();
    if (!action) {
      return { handled: true, ok: false, steps, brain, message: "I could not work out a safe next step, so I stopped instead of guessing. Ask me again." };
    }

    if (action.tool === "done" || action.tool === "say" || action.tool === "ask_user") {
      const message = action.text || action.say || (action.tool === "done" ? "All set." : "");
      const step = { n, action, ok: action.tool !== "ask_user", message };
      steps.push(step); host.onStep?.(step);
      return { handled: true, ok: action.tool === "done" || action.tool === "say", message, steps, brain };
    }

    const signature = JSON.stringify(action);
    repeats = signature === lastSignature ? repeats + 1 : 0;
    lastSignature = signature;
    if (repeats >= 2) {
      return { handled: true, ok: false, steps, brain, message: "I tried the same step three times and the screen did not change, so I stopped. Tell me what you see and I will try another way." };
    }

    if (options.allowedTools && !["look", "wait", "say", "ask_user", "done"].includes(action.tool)
      && !options.allowedTools.includes(action.tool)) {
      const message = "That step is not allowed for this task, so it was not run.";
      const step = { n, action, ok: false, message };
      steps.push(step); host.onStep?.(step);
      history.push(`Step ${n}: ${message} Use only: ${options.allowedTools.join(", ")}.`);
      continue;
    }
    const blocked = agentSafetyBlock(action);
    if (blocked) {
      const step = { n, action, ok: false, message: blocked };
      steps.push(step); host.onStep?.(step);
      history.push(`Step ${n}: ${action.tool} was refused: ${blocked}`);
      continue;
    }

    if (RISKY_TOOLS.has(action.tool) || options.confirmAlways) {
      const allowed = host.confirmRisky ? await host.confirmRisky(action).catch(() => false) : false;
      if (signal?.aborted) return cancelled();
      if (!allowed) {
        const message = `I did not ${action.tool.replace(/_/g, " ")} — that needs your one-time yes, and it was not given. Nothing risky was done.`;
        const step = { n, action, ok: false, message };
        steps.push(step); host.onStep?.(step);
        return { handled: true, ok: false, message, steps };
      }
    }

    let result: { ok: boolean; message: string };
    if (action.tool === "look") {
      result = { ok: Boolean(screenshot), message: screenshot ? "Looked at the screen." : "Screenshot was not available on this PC." };
    } else if (action.tool === "wait") {
      await new Promise<void>((r) => {
        const timer = setTimeout(r, Math.min(30, action.seconds ?? 2) * 1000);
        signal?.addEventListener("abort", () => { clearTimeout(timer); r(); }, { once: true });
      });
      if (signal?.aborted) return cancelled();
      result = { ok: true, message: `Waited ${action.seconds ?? 2} seconds.` };
    } else {
      if (signal?.aborted) return cancelled();
      try { result = await host.act(action); }
      catch { result = { ok: false, message: "That step did not work. Nothing was claimed as done." }; }
    }
    const step = { n, action, ok: result.ok, message: result.message };
    steps.push(step); host.onStep?.(step);
    history.push(`Step ${n}: ${action.tool}${action.target ? ` ${action.target}` : ""}${action.x !== undefined ? ` at ${action.x},${action.y}` : ""}${action.text && action.tool !== "type" ? ` "${action.text.slice(0, 120)}"` : ""} -> ${result.ok ? "ok" : "FAILED"}: ${result.message.slice(0, 300)}`);
  }
  return {
    handled: true, ok: false, steps, brain,
    message: `I did ${steps.length} steps but the goal is not finished yet, so I stopped instead of running forever. Ask me to continue and I will pick it up from the screen as it is now.`,
  };
}

/** Run a declared AGENT task (language construct) under its limits. */
export async function runKelikAgentTask(
  task: { name: string; goal: string; allow: string[]; maxSteps: number; confirm: "risky" | "always" },
  settings: KelikSettings,
  host: AgentHost,
  options: { fetchImpl?: FetchImpl } = {},
): Promise<AgentResult> {
  return runKelikAgent(task.goal, settings, host, {
    maxSteps: task.maxSteps,
    allowedTools: task.allow,
    confirmAlways: task.confirm === "always",
    fetchImpl: options.fetchImpl,
  });
}
