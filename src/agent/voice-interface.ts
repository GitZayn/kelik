/**
 * Kelik AI voice interface (3.20.28).
 *
 * A real interface, not a terminal: `kelik voice-app` opens a page
 * with one big microphone button. The browser listens in English
 * (Web Speech API, en-US), Kelik understands full spoken sentences
 * (not fixed commands), answers out loud (speech synthesis, en-US),
 * and — before it touches the PC — asks permission on screen and
 * by voice. Deny by default, exactly like the PC permission layer
 * it sits on (permissions.ts): nothing runs without a grant.
 *
 * This module is the deterministic brain: intent parsing, the
 * session state machine and the interface page itself. Speech
 * recognition/synthesis live in the page (browser APIs); executing
 * an approved PC action is the host/agent's job — the interface
 * returns an approved action plan and never fakes having run it.
 */

import { correctHeardCommand } from "./heard.js";
import { parseCorrection } from "./learning.js";
import { predictKelikIntent } from "./kelik-mini.js";
import {
  SCOPE_LABEL,
  SCOPE_RISK,
  activeGrants,
  consumeGrant,
  createPolicy,
  denyPermission,
  grantPermission,
  permissionPrompt,
  requestPermission,
  revokePermission,
  type GrantDuration,
  type PcScope,
  type PermissionDecision,
  type PermissionPolicy,
  type RiskLevel,
} from "./permissions.js";

export const VOICE_INTERFACE_LANG = "en-US";

export type VoiceIntentKind =
  | "greeting"
  | "help"
  | "stop"
  | "status"
  | "list-permissions"
  | "revoke-permissions"
  | "permission-answer"
  | "create-website"
  | "open-app"
  | "close-app"
  | "open-website"
  | "open-browser"
  | "search-web"
  | "read-file"
  | "write-file"
  | "delete-file"
  | "run-command"
  | "install-software"
  | "publish"
  | "use-login"
  | "make-payment"
  | "play-song"
  | "network-devices"
  | "see-screen"
  | "mouse"
  | "keyboard"
  | "open-and-type"
  | "unknown";

export interface VoiceActionPlan {
  kind: VoiceIntentKind;
  /** What the user asked, cleaned up. */
  request: string;
  /** Plain-English summary Kelik speaks back. */
  summary: string;
  /** PC scope needed, absent for talk-only intents. */
  scope?: PcScope;
  risk?: RiskLevel;
  /** App, site, file or command the grant is limited to. */
  target?: string;
  /** Why Kelik needs the scope — shown on the permission card. */
  reason?: string;
}

export interface VoiceSession {
  policy: PermissionPolicy;
  /** Action waiting for the user's yes/no. */
  pending?: VoiceActionPlan;
  /** Approved actions, newest last. The host executes these. */
  approved: VoiceActionPlan[];
  /** "Did you mean…?" waiting for yes/no (3.20.42). */
  pendingClarification?: { plan: VoiceActionPlan; heard: string };
  log: { at: number; heard: string; reply: string }[];
}

export interface VoiceTurn {
  /** Correction Kelik learned this turn (persist locally). */
  learnedCorrection?: { heard: string; meant: string };
  session: VoiceSession;
  /** What Kelik says out loud (and shows on screen). */
  reply: string;
  plan: VoiceActionPlan;
  decision?: PermissionDecision;
  /** True when the interface must show the permission card. */
  needsPermission: boolean;
  /** True when the action is approved and ready for the host to run. */
  readyToRun: boolean;
}

export function createVoiceSession(policy: PermissionPolicy = createPolicy()): VoiceSession {
  return { policy, approved: [], log: [] };
}

function clean(text: string): string {
  return correctHeardCommand(text)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(hey |hi |hello )?(kelik|kelic|kelick|kellik|ke lick|ke leak|kalik)[, ]*/i, "")
    .replace(/^(please |can you |could you |would you |will you |i want you to |i need you to |i would like you to |go ahead and )/i, "")
    .replace(/^please /i, "")
    .replace(/[.!?]+$/, "")
    .trim();
}

const TALK: [RegExp, VoiceIntentKind, string][] = [
  [/^(hi|hello|hey|good (morning|afternoon|evening))\b/i, "greeting", "Hello. I am Kelik. Tell me what you would like me to do."],
  [/^(stop|cancel|never mind|forget it|be quiet)\b(?!\s+(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel|song|music)\b)/i, "stop", "Okay, stopped. Nothing is running."],
  [/\b(what can you do|help|how do i|what should i say)\b/i, "help", "Speak naturally. For example: open Chrome, create a website for my bakery, read the file notes.txt, or publish my website. Everyday things run straight away; I only ask first for risky things like deleting, installing or payments."],
  [/\b(what are you doing|status|are you (working|busy))\b/i, "status", "I am listening. Say Kelik, then tell me what to do."],
  [/\b(what permissions|which permissions|show (my )?permissions|what have i allowed)\b/i, "list-permissions", ""],
  [/\b(revoke|remove|take back|cancel) (all )?(my )?permissions?\b/i, "revoke-permissions", "All permissions removed. I will ask again before using your PC."],
];

const PC_RULES: [RegExp, VoiceIntentKind, PcScope][] = [
  [/\bclick\b.*\b(button|link|video|thumbnail)\b/i, "mouse", "pc.mouse"],
  [/\b(open|play|watch|search|chalao|lagao)\b.+\b(in|on|inside|par|mein)\s+(youtube|you tube|spotify)\b/i, "play-song", "browser.use"],
  [/\b(youtube|you tube|spotify)\b.*\b(par|mein)\b/i, "play-song", "browser.use"],
  [/\b(open|play|search|watch)\b.+\b(in|on|inside)\s+(chrome|the browser|your browser|kelik browser)\b/i, "search-web", "browser.use"],
  [/\b(open|kholo)\b.*\b(and type|aur likho|type|likho)\b/i, "open-and-type", "pc.keyboard"],
  [/\b(notepad|chrome|edge|firefox|spotify|whatsapp|calculator|paint|word|excel)\b.*\b(kholo)\b/i, "open-app", "pc.apps.open"],
  [/\b(gaana|song|music|pasoori)\b.*\b(chalao|lagao|sunao)\b/i, "play-song", "browser.use"],
  [/\b(chalao|lagao)\b.*\b(gaana|song|pasoori)\b/i, "play-song", "browser.use"],
  [/\b(mouse)\b.*\b(le jao|click|centre|center)\b/i, "mouse", "pc.mouse"],
  [/\b(click karo|scroll karo)\b/i, "mouse", "pc.mouse"],
  [/\b(hello|assalam o alaikum|thank you)\s+likho\b/i, "keyboard", "pc.keyboard"],
  [/\bsettings\s+kholo\b/i, "open-app", "pc.apps.open"],
  [/\b(close|quit|shut( down)?|exit)\b/i, "close-app", "pc.apps.open"],
  [/\bstop\s+(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel|the song|song|music)\b/i, "close-app", "pc.apps.open"],
  [/\b(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\b.*\b(band karo|band kar do|band kro)\b/i, "close-app", "pc.apps.open"],
  [/\b(play|put on|listen to)\b.*\b(song|music|youtube)\b/i, "play-song", "browser.use"],
  [/^(play|put on)\s+.+/i, "play-song", "browser.use"],
  [/\b(devices?|who is|what is)\b.*\b(network|wifi|wi-fi|connected)\b/i, "network-devices", "network.access"],
  [/\b(delete|remove|erase|trash|wipe)\b.*\b(file|folder|document|photo|picture)\b/i, "delete-file", "files.delete"],
  [/\b(pay|payment|buy|purchase|checkout|transfer)\b/i, "make-payment", "payments.make"],
  [/\b(log ?in|sign ?in|password|my account)\b/i, "use-login", "credentials.use"],
  [/\b(install|set ?up)\b.*\b(app|software|program|tool|package)\b/i, "install-software", "install.software"],
  [/\b(run|execute)\b.*\b(command|terminal|script|powershell|cmd)\b/i, "run-command", "terminal.run"],
  [/\b(publish|deploy|go live|put .* online)\b/i, "publish", "publish.deploy"],
  [/\b(screenshot|look at (my|the) screen|see (my|the) screen|what is on (my|the) screen)\b/i, "see-screen", "pc.screen.view"],
  [/\btest (the )?mouse\b/i, "mouse", "pc.mouse"],
  [/\b(click|drag|scroll|move the mouse)\b/i, "mouse", "pc.mouse"],
  [/\b(type|write .* in the|press)\b.*\b(key|keyboard|enter|tab)\b/i, "keyboard", "pc.keyboard"],
  [/\b(create|make|build|design)\b.*\b(website|web site|site|page|shop|store)\b/i, "create-website", "files.write"],
  [/\b(search|google(?! chrome)|find online|look up)\b/i, "search-web", "browser.use"],
  [/\b(open|launch|start|kholo)\b.*\b(kelik browser|browser)\b/i, "open-browser", "browser.use"],
  [/\b(browser)\b.*\b(kholo)\b/i, "open-browser", "browser.use"],
  [/\b(open|go to|visit|browse)\b.*\b(website|site|page|www\.|https?:|\.com|\.co\.uk|\.org|\.net)\b/i, "open-website", "browser.use"],
  [/\b(open|launch|start|kholo)\b/i, "open-app", "pc.apps.open"],
  [/\b(read|show|open|list)\b.*\b(file|folder|document|notes)\b/i, "read-file", "files.read"],
  [/\b(write|save|create|edit|change|rename|move|copy)\b.*\b(file|folder|document|note)\b/i, "write-file", "files.write"],
  [/\btype\b/i, "keyboard", "pc.keyboard"],
];

/** Strip "in your browser / apne browser mein" — that phrase means
 * use Kelik Browser, it is never part of the search query. */
export function cleanSearchQuery(text: string): string {
  return text
    .replace(/^(search|google|find online|look up)(\s+for)?\s+/i, "")
    .replace(/\b(in|on|inside)\s+(your|the|kelik)\s+browser\b/gi, " ")
    .replace(/\b(apne|apnay|tumhare|kelik ke)\s+browser\s+(mein|main|me)\b/gi, " ")
    .replace(/\bbrowser\s+(mein|main|me)\b/gi, " ")
    .replace(/\s+/g, " ").trim().replace(/^(for|about)\s+/i, "");
}
function targetOf(kind: VoiceIntentKind, text: string): string | undefined {
  if (kind === "open-and-type") {
    const m = /\b(open|kholo)\s+(?:the\s+)?([a-z ]+?)\s+(?:and\s+)?(?:type|likho)\s+(.+)$/i.exec(text)
      || /\b([a-z]+)\s+kholo\s+(.+?)\s+likho\b/i.exec(text);
    if (m) return `${(m[2] ?? m[1] ?? "").trim()}|${(m[3] ?? m[2] ?? "").trim()}`.slice(0, 160);
    return "notepad|hello";
  }
  if (kind === "keyboard") {
    const m = /\btype\s+(.+)$/i.exec(text) || /\b(.+?)\s+likho\b/i.exec(text);
    if (m) return (m[1] as string).trim().slice(0, 200);
  }
  if (kind === "mouse") return text;
  if (kind === "play-song") {
    const song = text
      .replace(/^(play|put on|listen to)\s+/i, "")
      .replace(/\s+(song|music)\s*$/i, "")
      .replace(/\s+(in|on|inside)\s+(youtube|you tube|spotify|chrome|the browser|your browser)\s*$/i, "").replace(/^(open|watch|search)\s+/i, "").replace(/\s+(chalao|lagao|sunao)\s*$/i, "").replace(/^(gaana|song)\s+/i, "")
      .trim();
    return song && !/^(a|some|the)?\s*(song|music)$/i.test(song) ? song.slice(0, 80) : "Pakistani song";
  }
  if (kind === "search-web") return cleanSearchQuery(text);
  const url = /\b((?:https?:\/\/)?[\w-]+\.(?:com|co\.uk|org|net|io|dev)(?:\/\S*)?)\b/i.exec(text);
  if (url && kind === "open-website") return url[1];
  const file = /\b([\w][\w .-]*\.(?:txt|md|docx?|pdf|xlsx?|csv|kelik|html|css|js|json|png|jpe?g))\b/i.exec(text);
  if (file) return file[1].trim();
  const band = /\b(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\b.*\bband (karo|kar do|kro)\b/i.exec(text);
  if (band) return band[1];
  const after = /\b(?:open|close|quit|shut(?: down)?|exit|stop|launch|start|kholo|install|publish|deploy|search(?: for)?|google|delete|remove|read|create|make|build)\s+(?:the\s+|a\s+|my\s+)?(.+)$/i.exec(text) || /\b(chrome|edge|firefox|youtube|notepad|calculator|spotify|whatsapp|settings|terminal|paint|word|excel)\s+(?:kholo|band karo)\b/i.exec(text);
  if (after) return after[1].trim().slice(0, 80);
  return undefined;
}


/** Map a Kelik Mini intent+slots to an executable voice plan. */
export function planFromMini(
  request: string,
  intent: string,
  slots: { app?: string; song?: string; query?: string; websiteType?: string; textToType?: string; url?: string },
): VoiceActionPlan | null {
  const mk = (kind: VoiceIntentKind, scope: PcScope, target?: string): VoiceActionPlan => ({
    kind, request, target, scope, risk: SCOPE_RISK[scope],
    summary: `You asked me to ${request.charAt(0).toLowerCase()}${request.slice(1)}.`,
    reason: `You asked by voice: "${request}".`,
  });
  switch (intent) {
    case "open_app": {
      const app = slots.app ?? request.replace(/^(open|kholo)\s+/i, "");
      if (/\bbrowser\b/i.test(app) || /\bbrowser\b/i.test(request)) return mk("open-browser", "browser.use", "https://www.google.com");
      return mk("open-app", "pc.apps.open", app);
    }
    case "close_app": return mk("close-app", "pc.apps.open", slots.app ?? "chrome");
    case "play_music": return mk("play-song", "browser.use", slots.song ?? "Pakistani song");
    case "search_web": {
      const q = cleanSearchQuery(slots.query ?? request);
      if (!q) return { kind: "greeting", request, summary: "What should I search for? Say: search, then the words." };
      return mk("search-web", "browser.use", q);
    }
    case "open_browser": return mk("open-browser", "browser.use", slots.url ?? "https://www.google.com");
    case "open_website": return mk("open-website", "browser.use", slots.url ?? slots.app ?? "youtube.com");
    case "create_website": return mk("create-website", "files.write", slots.websiteType ?? request);
    case "mouse_control": return mk("mouse", "pc.mouse", request);
    case "keyboard_type": return slots.textToType || /\btype\b/i.test(request)
      ? mk("keyboard", "pc.keyboard", slots.textToType ?? request.replace(/^type\s+/i, "")) : null;
    case "read_file": return mk("read-file", "files.read", request);
    case "write_file": return mk("write-file", "files.write", request);
    case "settings": return mk("open-app", "pc.apps.open", "settings");
    case "greeting_help": return { kind: "greeting", request, summary: "Hello. I am Kelik. I can open and close apps, play songs, search, use the mouse, type, and create websites — no key needed. Tell me what to do." };
    case "test_mouse": return mk("mouse", "pc.mouse", "test mouse");
    case "test_microphone":
      return { kind: "greeting", request, summary: "Microphone test: I can hear you. Use the Test my microphone button to see the live level and what I heard." };
    case "network_devices": return mk("network-devices", "network.access", request);
    case "take_screenshot": return mk("see-screen", "pc.screen.view", request);
    case "delete_file": return mk("delete-file", "files.delete", request);
    case "install_app": return mk("install-software", "install.software", request);
    case "run_command": return mk("run-command", "terminal.run", request);
    case "open_and_type":
      return mk("open-and-type", "pc.keyboard", `${slots.app ?? "notepad"}|${slots.textToType ?? "hello"}`);
    case "stop_listening": return { kind: "stop", request, summary: "Okay, I will stop listening. Tap the microphone when you want me again." };
    default: return null;
  }
}

/**
 * Everyday command? Kelik Mini + executor handle these with no
 * external model key, so servers must NOT send them to a model
 * brain first (that delay/failure was "kar nhi raha").
 */
export function isEverydayCommand(raw: string): boolean {
  const plan = parseVoiceIntent(raw);
  if (plan.kind === "unknown") return false;
  if (/\b(and then|after that|book a|buy|order|fill the form|log ?in)\b/i.test(raw)) return false;
  return true;
}

/** Simple maths, answered locally and instantly: "what is 2+2". */
export function solveMath(raw: string): string | null {
  let text = raw.toLowerCase().replace(/^(kelik[, ]*)?(what is|what's|calculate|solve|kitna hota hai|kitne hote hain)\s+/i, "")
    .replace(/\?+$/, "").replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
    .replace(/\b(times|multiplied by|into)\b/g, "*").replace(/\b(divided by|over)\b/g, "/")
    .replace(/\bjama\b/g, "+").replace(/\btafreeq\b/g, "-").trim();
  if (!/^[0-9+\-*/(). ]+$/.test(text) || !/[+\-*/]/.test(text) || !/\d/.test(text)) return null;
  try {
    const tokens = text.match(/\d+(?:\.\d+)?|[+\-*/()]/g) ?? [];
    let pos = 0;
    const peek = () => tokens[pos];
    const eat = (t?: string) => { if (t && tokens[pos] !== t) throw new Error("bad"); return tokens[pos++]; };
    const factor = (): number => {
      if (peek() === "(") { eat("("); const v = expr(); eat(")"); return v; }
      if (peek() === "-") { eat("-"); return -factor(); }
      const n = Number(eat()); if (!Number.isFinite(n)) throw new Error("bad"); return n;
    };
    const term = (): number => { let v = factor(); while (peek() === "*" || peek() === "/") { const op = eat(); const r = factor(); v = op === "*" ? v * r : v / r; } return v; };
    const expr = (): number => { let v = term(); while (peek() === "+" || peek() === "-") { const op = eat(); const r = term(); v = op === "+" ? v + r : v - r; } return v; };
    const value = expr();
    if (pos !== tokens.length || !Number.isFinite(value)) return null;
    const shown = Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
    return `${text.replace(/\*/g, "×").replace(/\//g, "÷")} = ${shown}`;
  } catch { return null; }
}

/** Understand one full spoken English sentence. */
export function parseVoiceIntent(raw: string): VoiceActionPlan {
  const request = clean(raw);
  const text = request.toLowerCase();
  if (!request) return { kind: "greeting", request: raw, summary: "Hello. I am Kelik. Tell me what to do." };
  if (/\b(what (have|did) you learn|what you have learned|kya seekha|seekha hai|learning list|things learned)\b/i.test(text)) {
    return { kind: "greeting", request, summary: "__LEARNED__" };
  }
  const webService = /^(open|kholo|launch|go to)\s+(tiktok|youtube|facebook|instagram|whatsapp web|gmail|geo news|twitter|x|linkedin|netflix|spotify web)\b/i.exec(text);
  if (webService && !/\b(in|on)\s+(youtube|spotify)\b/i.test(text) && !/\b(pc|computer|installed|app on|desktop app)\b/i.test(text)) {
    const urls: Record<string,string> = { tiktok:"https://www.tiktok.com", youtube:"https://www.youtube.com", facebook:"https://www.facebook.com", instagram:"https://www.instagram.com", "whatsapp web":"https://web.whatsapp.com", gmail:"https://mail.google.com", "geo news":"https://www.geo.tv", twitter:"https://x.com", x:"https://x.com", linkedin:"https://www.linkedin.com", netflix:"https://www.netflix.com", "spotify web":"https://open.spotify.com" };
    return { kind: "open-website", request, target: urls[(webService[2] as string).toLowerCase()], scope: "browser.use", risk: SCOPE_RISK["browser.use"], summary: `Opening ${webService[2]} in Kelik Browser.`, reason: "Web service opens in Kelik Browser unless you say PC/installed app." };
  }
  const math = solveMath(request);
  if (math) return { kind: "greeting", request, summary: math };
  for (const [re, kind, reply] of TALK) {
    if (re.test(text)) return { kind, request, summary: reply };
  }
  if (/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it|no|nope|deny|don'?t|do not|not now)\b/i.test(text)) {
    return { kind: "permission-answer", request, summary: "" };
  }
  for (const [re, kind, scope] of PC_RULES) {
    if (re.test(text)) {
      const target = targetOf(kind, request);
      if (kind === "search-web" && !target) {
        return { kind: "greeting", request, summary: "What should I search for? Say: search, then the words. I will search in Kelik Browser." };
      }
      return {
        kind,
        request,
        summary: `You asked me to ${request.charAt(0).toLowerCase()}${request.slice(1)}.`,
        scope,
        risk: SCOPE_RISK[scope],
        target,
        reason: `You asked by voice: "${request}". To do that I need to ${SCOPE_LABEL[scope].toLowerCase()}.`,
      };
    }
  }
  // Kelik Mini v3 (free/offline) is the default brain for
  // everyday commands: no API key needed. Confident intent ->
  // real plan; unsure -> clarification, never silence.
  const mini = predictKelikIntent(request);
  if (mini.unknown) {
    return { kind: "unknown", request, summary: mini.clarification ?? `I heard: "${request}". I did not understand that. Say it again slowly, or say help.` };
  }
  // Questions go to web/API answers, never greeting/help.
  const isQuestion = /^(what|who|when|where|why|how|which|is|are|can|could|do|does|did|kya|kab|kahan|kyun|kaun|kitna|kitne)\b/i.test(text) || /\?$/.test(request);
  if (isQuestion && (mini.intent === "greeting_help" || mini.intent === "unknown_noise")) {
    return { kind: "unknown", request, summary: `Let me check that for you: ${request}` };
  }
  const miniPlan = planFromMini(request, mini.intent, mini.slots);
  if (miniPlan && !mini.needsClarification) return miniPlan;
  if (miniPlan && mini.clarification) {
    return { ...miniPlan, summary: mini.clarification };
  }
  return {
    kind: "unknown",
    request,
    summary: `I heard: "${request}". I did not understand that clearly. Did you mean open Chrome, close Chrome, play Pasoori, or create a website? Say one of those, or say help.`,
  };
}

/** Read a spoken yes/no (and for how long) from an answer. */
export function parsePermissionAnswer(raw: string): { answer: "allow" | "deny"; duration: GrantDuration } | null {
  const text = clean(raw).toLowerCase();
  // Permission is once only: even "always allow" / "yes for this
  // session" grant this single action, and Kelik asks again next
  // time. No standing permission from voice.
  if (/\b(always|every time|from now on|session|this time only)\b/.test(text) && /\b(yes|allow|approve|okay|ok|sure)\b/.test(text)) {
    return { answer: "allow", duration: "once" };
  }
  if (/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it)\b/.test(text)) {
    return { answer: "allow", duration: "once" };
  }
  if (/^(no|nope|deny|don'?t|do not|not now|never|stop|cancel)\b/.test(text)) {
    return { answer: "deny", duration: "once" };
  }
  return null;
}

function cloneSession(session: VoiceSession): VoiceSession {
  return { policy: session.policy, pending: session.pending, pendingClarification: session.pendingClarification, approved: [...session.approved], log: [...session.log] };
}

function finish(session: VoiceSession, heard: string, reply: string, plan: VoiceActionPlan, extra: Partial<VoiceTurn> = {}): VoiceTurn {
  session.log.push({ at: Date.now(), heard, reply });
  return { session, reply, plan, needsPermission: false, readyToRun: false, ...extra };
}

/**
 * One spoken turn. Everyday actions run straight away (Alexa
 * style, no permission card); risky actions end in a permission
 * question (card on screen + spoken) resolved by yes/no.
 */
/**
 * Alexa style: everyday actions run straight away, no permission
 * card. Kelik only asks first for risky actions (delete, run a
 * command, install, publish, screen, mouse/keyboard, logins,
 * payments) — and passwords/payments are still always refused
 * by the executor.
 */
export const NO_PERMISSION_KINDS: ReadonlySet<VoiceIntentKind> = new Set([
  "play-song", "open-app", "close-app", "open-website", "open-browser", "search-web",
  "create-website", "read-file", "write-file", "network-devices",
  "mouse", "keyboard", "open-and-type",
]);

export function handleVoiceUtterance(sessionIn: VoiceSession, raw: string, now: number = Date.now()): VoiceTurn {
  const session = cloneSession(sessionIn);
  const heard = raw.trim();

  // Local learning: "nahi, mera matlab X" / "no, I meant X"
  // teaches Kelik what the last heard words really meant,
  // then runs X. Servers persist it on this PC only.
  const meant = parseCorrection(heard);
  if (meant) {
    const last = session.log[session.log.length - 1];
    const turn = handleVoiceUtterance(session, meant, now);
    return {
      ...turn,
      reply: `Samajh gaya — I learned that. ${turn.reply}`,
      ...(last ? { learnedCorrection: { heard: last.heard, meant } } : {}),
    };
  }

  if (session.pendingClarification) {
    const answer = parsePermissionAnswer(heard);
    const pending = session.pendingClarification;
    session.pendingClarification = undefined;
    if (answer?.answer === "allow") {
      const plan = pending.plan;
      if (!plan.scope || NO_PERMISSION_KINDS.has(plan.kind)) {
        session.approved.push(plan);
        return finish(session, heard, `Okay. ${plan.summary}`, plan, {
          readyToRun: Boolean(plan.scope),
          learnedCorrection: { heard: pending.heard, meant: plan.request },
        });
      }
      session.pending = plan;
      return finish(session, heard, `${plan.summary} Say yes to allow this once, or no.`, plan, { needsPermission: true });
    }
    if (answer?.answer === "deny") {
      return finish(session, heard, `Okay, I will not do that. I heard: "${pending.heard}". Say it again slowly, or say help.`, pending.plan);
    }
    // Not yes/no: treat as a fresh command below.
  }
  if (session.pending) {
    const answer = parsePermissionAnswer(heard);
    if (answer) return answerVoicePermission(session, answer.answer, answer.duration, now, heard);
  }

  const plan = parseVoiceIntent(heard);
  if (/^I heard:.*Did you mean/i.test(plan.summary) && plan.kind !== "unknown") {
    session.pendingClarification = { plan, heard };
    return finish(session, heard, plan.summary, plan);
  }

  if (plan.kind === "list-permissions") {
    const grants = activeGrants(session.policy, now);
    const reply = grants.length === 0
      ? "You have not allowed me to use your PC yet. I will ask before every PC action."
      : `You have allowed: ${grants.map((g) => `${SCOPE_LABEL[g.scope]} (${g.duration}${g.target ? `, only ${g.target}` : ""})`).join("; ")}. Say revoke all permissions to remove them.`;
    return finish(session, heard, reply, { ...plan, summary: reply });
  }
  if (plan.kind === "revoke-permissions") {
    for (const g of activeGrants(session.policy, now)) session.policy = revokePermission(session.policy, g.id, now);
    session.pending = undefined;
    return finish(session, heard, plan.summary, plan);
  }
  if (plan.kind === "stop") session.pending = undefined;
  if (!plan.scope) return finish(session, heard, plan.summary, plan);
  if (NO_PERMISSION_KINDS.has(plan.kind)) {
    session.approved.push(plan);
    return finish(session, heard, plan.summary, plan, { readyToRun: true });
  }

  const { policy, decision } = requestPermission(
    session.policy,
    { scope: plan.scope, reason: plan.reason ?? plan.summary, target: plan.target, taskId: "voice" },
    now,
  );
  session.policy = policy;
  if (decision.decision === "allowed") {
    if (decision.grantId) session.policy = consumeGrant(session.policy, decision.grantId, now);
    session.approved.push(plan);
    return finish(session, heard, `Okay. ${plan.summary} You already allowed this, so I will do it now.`, plan, { decision, readyToRun: true });
  }
  if (decision.decision === "denied") {
    return finish(session, heard, `I cannot do that. ${decision.prompt}`, plan, { decision });
  }
  session.pending = plan;
  const reply = `${plan.summary} Before I use your PC, I need your permission. ${SCOPE_LABEL[plan.scope]}${plan.target ? `, only for ${plan.target}` : ""}. Say yes to allow this once only, or no. Kelik asks again next time.`;
  return finish(session, heard, reply, plan, { decision, needsPermission: true });
}

/** Resolve the pending permission question (voice or button). */
export function answerVoicePermission(
  sessionIn: VoiceSession,
  answer: "allow" | "deny",
  duration: GrantDuration = "once",
  now: number = Date.now(),
  heard = answer === "allow" ? "yes" : "no",
): VoiceTurn {
  const session = cloneSession(sessionIn);
  const plan = session.pending;
  if (!plan || !plan.scope) {
    const idle: VoiceActionPlan = { kind: "status", request: heard, summary: "There is nothing waiting for permission." };
    return finish(session, heard, idle.summary, idle);
  }
  session.pending = undefined;
  if (answer === "deny") {
    session.policy = denyPermission(session.policy, plan.scope, now);
    return finish(session, heard, `Okay, I will not do that. I have not touched your PC.`, plan);
  }
  // Once only, whatever duration was asked for.
  const granted = grantPermission(session.policy, plan.scope, { duration: "once", target: plan.target, taskId: "voice", now });
  // Spend the once grant immediately: the approved action runs
  // now, and the next action asks permission again.
  session.policy = consumeGrant(granted.policy, granted.grant.id, now);
  session.approved.push(plan);
  void duration;
  return finish(session, heard, `Thank you. Allowed this once only. ${plan.summary} I will do it now, and ask again next time.`, plan, { readyToRun: true });
}

/** The permission card text for the pending action, if any. */
export function pendingPermissionCard(session: VoiceSession): string | null {
  const plan = session.pending;
  if (!plan || !plan.scope) return null;
  return permissionPrompt({ scope: plan.scope, reason: plan.reason ?? plan.summary, target: plan.target, taskId: "voice" });
}

/**
 * The voice interface page: one microphone button, English speech
 * in and out, transcript, typed fallback, and a permission card
 * with Allow once / Deny only — permission is once only, Kelik asks again next time. It talks to the
 * local Kelik server (`POST /api/voice`); opened as a plain file it
 * still listens and speaks, and says plainly that PC actions need
 * the local Kelik app running.
 */
export function voiceInterfaceHtml(version = ""): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kelik Voice${version ? ` ${version}` : ""}</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0b1220;color:#eef2f7;height:100vh;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:24px 16px 96px}
  h1{font-size:28px;margin:8px 0 4px} .sub{color:#9fb0c3;margin:0 0 24px;text-align:center}
  #mic{width:48px;height:48px;flex:0 0 48px;border-radius:50%;border:0;background:#04aa6d;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(4,170,109,.35)}
  #mic svg{width:22px;height:22px} #mic.listening{background:#d92d20;box-shadow:0 4px 14px rgba(217,45,32,.4)} #micLabel{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  #status{margin:18px 0 6px;font-size:17px;min-height:24px;text-align:center}
  #heard{color:#9fb0c3;min-height:22px;text-align:center}
  #card{display:none;background:#16213a;border:1px solid #2b3d5f;border-radius:16px;padding:18px;max-width:560px;width:100%;margin:18px 0}
  #card h2{margin:0 0 8px;font-size:19px} #card p{white-space:pre-line;color:#c8d4e4;margin:0 0 14px}
  .row{display:flex;gap:10px;flex-wrap:wrap} button.act{flex:1;min-width:110px;padding:13px;border-radius:12px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:#04aa6d;color:#fff}
  button.act.alt{background:#24365a} button.act.deny{background:#5a2430}
  #log{width:100%;max-width:560px;margin-top:18px;display:flex;flex-direction:column;gap:10px}
  .turn{background:#111c31;border-radius:12px;padding:12px 14px} .turn b{color:#7ee2b8} .turn .k{color:#c8d4e4;margin-top:4px}
  form{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;gap:10px;align-items:center;padding:12px 16px;background:rgba(11,18,32,.97);border-top:1px solid #2b3d5f} form input{min-width:0}
  input{flex:1;padding:13px;border-radius:12px;border:1px solid #2b3d5f;background:#111c31;color:#eef2f7;font-size:16px}
  form button{padding:13px 20px;border-radius:12px;border:0;background:#04aa6d;color:#fff;font-weight:600;cursor:pointer}
  .hint{color:#7186a0;font-size:13px;margin-top:16px;text-align:center;max-width:560px}
  .topbar{width:100%;max-width:560px;display:flex;justify-content:flex-end}
  .topbar a{color:#7ee2b8;font-weight:600;text-decoration:none;padding:8px}
  #engineLine{color:#7ee2b8;font-size:14px;font-weight:600;text-align:center;margin:0 0 14px;max-width:560px}
  #testMic,#testMouse,#openBrowser,#testVoice{margin-top:14px;padding:11px 18px;border-radius:12px;border:1px solid #2b3d5f;background:#16213a;color:#eef2f7;font-weight:600;cursor:pointer}
  #levelWrap{display:none;width:100%;max-width:560px;height:14px;background:#16213a;border-radius:8px;overflow:hidden;margin-top:10px}
  #levelBar{height:100%;width:0%;background:#04aa6d;transition:width .08s}
</style>
</head>
<body>
<div class="topbar"><a href="/settings">Settings</a></div>
<h1>Kelik Voice</h1>
<p class="sub">Just say “Kelik, play a song” — always listening, no tap needed.<br>Everyday things run straight away. Kelik only asks first for risky things.</p>
<div id="brainLine" style="color:#c8d4e4;font-weight:600;margin-top:6px">Brain: checking…</div>
<div id="learnLine" style="color:#7ee2b8;font-weight:600;margin-top:6px">Learning: checking…</div>
<div id="engineLine">Kelik${version ? ` ${version}` : ""} · Listening engine: checking…</div>
<div id="stateLine" style="color:#7ee2b8;font-weight:700">● Listening</div>
<div id="status">Listening. Say “Kelik”, then tell me what to do.</div>
<div id="heard"></div>
<div id="stepLog" aria-live="polite" style="width:100%;max-width:560px;margin-top:10px;background:#111c31;border:1px solid #2b3d5f;border-radius:12px;padding:10px 14px;color:#c8d4e4;font-size:14px;text-align:left">Steps: waiting to hear you…</div>
<div class="row" style="justify-content:center"><button id="openBrowser" type="button">Open Kelik Browser</button><button id="testMic" type="button">Test my microphone</button><button id="testMouse" type="button">Test mouse</button><button id="testVoice" type="button">Test voice</button></div>
<div id="levelWrap"><div id="levelBar"></div></div>
<div id="screenLearnBar" style="display:none;background:#5a2430;border:1px solid #a33;border-radius:12px;padding:10px 14px;max-width:560px;width:100%;margin-top:12px;font-weight:700">● Kelik is learning from your whole screen — any app or website (this PC only). Ctrl+Shift+L or tray stops it. <button id="screenLearnStop" type="button" style="margin-left:8px;padding:6px 12px;border-radius:8px;border:0;background:#fff;color:#5a2430;font-weight:700;cursor:pointer">Stop</button></div>
<div class="row" style="justify-content:center"><button id="screenLearnToggle" type="button" style="margin-top:14px;padding:11px 18px;border-radius:12px;border:1px solid #2b3d5f;background:#16213a;color:#eef2f7;font-weight:600;cursor:pointer">Learn from my whole screen: OFF</button></div>
<section id="card" aria-live="polite">
  <h2>Kelik needs your permission</h2>
  <p id="cardText"></p>
  <div class="row">
    <button class="act" data-answer="once">Allow once</button>
    <button class="act deny" data-answer="deny">Deny</button>
  </div>
</section>
<section id="secureCard" style="display:none;background:#16213a;border:1px solid #2b3d5f;border-radius:16px;padding:18px;max-width:560px;width:100%;margin:18px 0" aria-live="polite">
  <h2 style="margin:0 0 8px">Secure entry — you type it yourself</h2>
  <p style="color:#c8d4e4;margin:0 0 12px">Kelik never types passwords into websites and never stores them. Type it here only to check what you are entering, then type it yourself in Kelik Browser on the login page. What you type in this card is not sent anywhere and is cleared when you close the card.</p>
  <input id="secureInput" type="password" autocomplete="off" placeholder="Type password here (masked)" style="width:100%;padding:12px;border-radius:10px;border:1px solid #2b3d5f;background:#111c31;color:#eef2f7;font-size:16px;margin-bottom:10px">
  <div class="row">
    <button class="act" id="secureBrowser" type="button">Open Kelik Browser — I will log in myself</button>
    <button class="act deny" id="secureClose" type="button">Clear and close</button>
  </div>
</section>
<form id="typeForm"><button id="mic" type="button" aria-label="Call Kelik" title="Call Kelik"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg><span id="micLabel">Listening for “Kelik”</span></button><input id="typeBox" placeholder="Or type here in English" autocomplete="off"><button type="submit">Send</button></form>
<div id="log"></div>
<p class="hint">Kelik by Zee Developers. Source-available: use it, keep the credit, do not copy it as your own product.</p>
<p class="hint">Examples: "Kelik, play Pasoori", "Kelik, open Chrome", "Kelik, create a website for my bakery". Say "Kelik, stop listening" to turn the microphone off.</p>
<script>
var statusEl=document.getElementById("status"),heardEl=document.getElementById("heard"),logEl=document.getElementById("log"),card=document.getElementById("card"),cardText=document.getElementById("cardText"),mic=document.getElementById("mic"),micLabel=document.getElementById("micLabel");
var voicePrefs={language:"${VOICE_INTERFACE_LANG}",rate:1,pitch:1,speakReplies:true,microphone:true,continuous:true,wakeWord:"Kelik"};
var continuous=true,busy=false,busySince=0,awaitingCommand=false,awaitingPermission=false,nativeMode=null,loopRunning=false,queuedHeard=null;
var stepLines=[];
function step(msg){var t=new Date().toLocaleTimeString();stepLines.push(t+" · "+msg);if(stepLines.length>6)stepLines.shift();var el=document.getElementById("stepLog");if(el)el.innerHTML=stepLines.map(function(x){return x.replace(/&/g,"&amp;").replace(/</g,"&lt;")}).join("<br>")}
function fetchTimeout(url,opts,ms){var c=(typeof AbortController!=="undefined")?new AbortController():null;var o=opts||{};if(c)o.signal=c.signal;var timer=c?setTimeout(function(){c.abort()},ms):null;return fetch(url,o).then(function(r){if(timer)clearTimeout(timer);return r},function(e){if(timer)clearTimeout(timer);throw e})}
function wakeWord(){return (voicePrefs.wakeWord||"Kelik").trim()||"Kelik"}
function setMicLabel(){mic.classList.toggle("listening",continuous);micLabel.textContent=continuous?("Listening for “"+wakeWord()+"” — tap to stop"):"Tap to start listening"}
var kelikSpeaking=false;
function setState(x){var el=document.getElementById("stateLine");if(el)el.textContent="● "+x}
function stopSpeakingNow(){kelikSpeaking=false;try{speechSynthesis.cancel()}catch(e){}fetch("/api/speak/stop",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(function(){})}
function speakNative(text){
  return fetchTimeout("/api/speak",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:text})},20000)
    .then(function(r){return r.json()}).then(function(d){return !!(d&&d.ok)}).catch(function(){return false});
}
function speak(text){
  if(!text)return Promise.resolve();
  if(voicePrefs.speakReplies===false){statusEl.textContent=text+" (voice replies are off in Settings)";return Promise.resolve()}
  // Desktop app: always Windows SAPI first. Electron speechSynthesis
  // can list voices yet stay silent (Zain 3.20.43: heard, no reply).
  if(window.kelikDesktop&&window.kelikDesktop.desktop){
    kelikSpeaking=true;setState("Speaking");
    var parts=String(text).match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[text];
    var chain=Promise.resolve(true);
    parts.forEach(function(part){chain=chain.then(function(ok){return kelikSpeaking?speakNative(part.trim()).then(function(o){return ok&&o}):ok})});
    return chain.then(function(ok){
      kelikSpeaking=false;setState(continuous?"Listening":"Idle");
      if(!ok)statusEl.textContent=text+" (I could not speak out loud — press Test voice, or check Windows sound)";
    });
  }
  var voices=[];try{voices=speechSynthesis.getVoices()}catch(e){}
  if(!voices.length)return speakNative(text);
  return new Promise(function(resolve){
    var done=false,started=false;
    function fin(){if(!done){done=true;resolve()}}
    try{
      var u=new SpeechSynthesisUtterance(text);u.lang=voicePrefs.language||"en-US";u.rate=voicePrefs.rate||1;u.pitch=voicePrefs.pitch||1;
      var v=voices.filter(function(x){return x.lang&&x.lang.indexOf((voicePrefs.language||"en").slice(0,2))===0})[0]||voices[0];if(v)u.voice=v;
      u.onstart=function(){started=true};
      u.onend=fin;
      u.onerror=function(){if(!done){done=true;speakNative(text).then(resolve)}};
      setTimeout(function(){if(!started&&!done){done=true;try{speechSynthesis.cancel()}catch(e){}speakNative(text).then(resolve)}},900);
      setTimeout(fin,Math.max(3000,text.length*110));
      speechSynthesis.cancel();speechSynthesis.speak(u);
    }catch(e){speakNative(text).then(resolve)}
  });
}
function show(heard,reply){var d=document.createElement("div");d.className="turn";var b=document.createElement("b");b.textContent="You: "+heard;var k=document.createElement("div");k.className="k";k.textContent="Kelik: "+reply;d.appendChild(b);d.appendChild(k);logEl.appendChild(d);window.scrollTo(0,document.body.scrollHeight);statusEl.textContent=reply}
function send(payload,heard,typed){
  busy=true;busySince=Date.now();statusEl.textContent="Working...";setState("Thinking / working");step("Doing: "+(payload.text||payload.answer||""));if(!typed){var ackAt=Date.now();speak("Ji, kar raha hun.");step("Acknowledged out loud immediately.");}
  return fetchTimeout("/api/voice",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)},90000)
    .then(function(r){return r.json()})
    .then(function(data){
      awaitingPermission=!!(data.needsPermission&&data.card);
      step("Understood: "+((data.plan&&data.plan.kind)||"reply"));step("Reply: "+String(data.reply||"").slice(0,120));
      show(heard,data.reply);
      if(awaitingPermission){cardText.textContent=data.card;card.style.display="block"}else{card.style.display="none"}
      if(/password|log ?in|sign ?in/i.test(data.reply||"")){document.getElementById("secureCard").style.display="block"}
      refreshLearnLine();return typed?Promise.resolve():speak(data.reply);
    })
    .catch(function(){
      var msg="I heard you, but the local Kelik app is not connected, so I cannot use your PC from this page alone. Start Kelik Voice on your PC and open this page from there.";
      show(heard,msg);return typed?Promise.resolve():speak(msg);
    })
    .then(function(){busy=false;if(queuedHeard){var q=queuedHeard;queuedHeard=null;step("Doing queued voice: "+q);return handleHeard(q)}if(continuous)statusEl.textContent="Listening. Say “"+wakeWord()+"”, then tell me what to do."});
}
function ask(text,typed){heardEl.textContent=(typed?"You typed: ":"You said: ")+text;return send({text:text},text,typed)}
function handleHeard(raw){
  var text=(raw||"").trim();if(!text)return Promise.resolve();
  step("Heard: "+text);
  if(busy&&Date.now()-busySince>95000){step("Previous job took too long — starting this one now.");busy=false}
  if(busy){queuedHeard=text;heardEl.textContent="You said: "+text+" (queued)";step("Queued — Kelik is still finishing the last job.");return Promise.resolve()}
  heardEl.textContent="You said: "+text;
  var lower=text.toLowerCase();
  if(awaitingPermission&&/^(yes|yeah|yep|allow|approve|okay|ok|sure|go ahead|do it|no|nope|deny|don'?t|do not|not now)\b/.test(lower)){
    card.style.display="none";
    return send({answer:/^(no|nope|deny|don|do not|not now)/.test(lower)?"deny":"once"},text);
  }
  var wake=wakeWord().toLowerCase();
  var wakeMatch=new RegExp("\\b("+wake.replace(/[^a-z0-9 ]/g,"")+"|kelic|kelick|kellik|kellick|ke lick|ke leak|kalik|keelik)\\b").exec(lower);
  var idx=wakeMatch?wakeMatch.index:-1;
  var wakeLen=wakeMatch?wakeMatch[0].length:wake.length;
  if(awaitingCommand){
    awaitingCommand=false;
    if(/stop listening|turn off|go to sleep/.test(lower)){stopContinuous();return Promise.resolve()}
    return ask(text);
  }
  if(idx===-1){
    // A clear Kelik command works even without the wake word —
    // silently ignoring "close Chrome" feels like not hearing.
    // Anything else is background speech: ignore, keep listening.
    if(/^(open|close|shut|quit|play|put on|search|google|create|make|build|click|scroll|type|press|move|hello|hi|salam|help|stop listening)\b/i.test(text)||/\b(kholo|band karo|chalao|likho)\b/i.test(text))return ask(text);
    // Noise gate: background/garbage speech with no wake word
    // and no clear command gets NO spoken reply and no log turn
    // (Zain's PC: every noise utterance was answered). It is
    // shown small as heard text only, and listening continues.
    statusEl.textContent="I heard that, but it did not sound like a Kelik command. Say “"+wakeWord()+", open Chrome”.";step("Not dispatched: no wake word and no clear command. Say Kelik first.");
    return Promise.resolve();
  }
  var command=text.slice(idx+wakeLen).replace(/^[\s,.:;!-]+/,"").trim();
  if(!command){awaitingCommand=true;statusEl.textContent="Yes? Tell me what to do.";return speak("Yes?")}
  if(/^(stop listening|turn off|go to sleep)\b/i.test(command)){stopContinuous();return Promise.resolve()}
  return ask(command);
}
document.querySelectorAll("[data-answer]").forEach(function(btn){btn.addEventListener("click",function(){var a=btn.getAttribute("data-answer");card.style.display="none";awaitingPermission=false;send({answer:a},a==="deny"?"Deny":"Allow "+a)})});
document.getElementById("typeForm").addEventListener("submit",function(e){e.preventDefault();var box=document.getElementById("typeBox");if(box.value.trim()){ask(box.value.trim(),true);box.value=""}});
var Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
var rec=null,recRunning=false;
function browserListenOnce(){
  return new Promise(function(resolve){
    if(!Recognition){resolve({unavailable:true,error:"This browser cannot listen. Use the Kelik desktop app on Windows, Chrome or Edge, or type below."});return}
    if(!rec){
      rec=new Recognition();rec.interimResults=true;rec.continuous=false;try{rec.maxAlternatives=5}catch(e){}
    }
    rec.lang=voicePrefs.language||"${VOICE_INTERFACE_LANG}";
    var finalText="";
    rec.onresult=function(e){var text="";for(var i=0;i<e.results.length;i++){var best=e.results[i][0],bestScore=-1;for(var j=0;j<e.results[i].length;j++){var alt=e.results[i][j],score=(alt.confidence||0)+(/\b(kelik|kelic|kelick|ke lick)\b/i.test(alt.transcript)?0.35:0)+(/\b(open|close|shut|play|chrome|crome|youtube|you tube|website|search|click|mouse|type|pasoori|stop listening|kholo|band karo|chalao)\b/i.test(alt.transcript)?0.2:0);if(score>bestScore){bestScore=score;best=alt}}text+=best.transcript}heardEl.textContent="You said: "+text;if(e.results[e.results.length-1].isFinal)finalText=text.trim()};
    rec.onend=function(){recRunning=false;resolve(finalText?{text:finalText}:{noSpeech:true})};
    rec.onerror=function(e){
      recRunning=false;
      if(e.error==="not-allowed"||e.error==="service-not-allowed")resolve({blocked:true,error:"Microphone is blocked. Allow the microphone for Kelik, then tap the microphone — or type below."});
      else if(e.error==="audio-capture")resolve({blocked:true,error:"No microphone was found. Plug one in or check Windows sound settings, then tap the microphone."});
      else if(e.error==="network")resolve({blocked:true,error:"This browser has no speech service, so Kelik cannot hear here. Use the Kelik desktop app on Windows (it hears with Whisper offline), or kelik voice-app in Chrome or Edge — or type below."});
      else resolve({noSpeech:true});
    };
    try{speechSynthesis.cancel();rec.start();recRunning=true}catch(e){resolve({noSpeech:true})}
  });
}
function nativeListenOnce(){
  return fetch("/api/listen",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})
    .then(function(r){return r.json().then(function(data){return{status:r.status,data:data}})})
    .then(function(out){
      if(out.data&&out.data.text)return{text:out.data.text};
      if(out.status===501||(out.data&&out.data.unavailable))return{unavailable:true};
      var err=(out.data&&out.data.error)||"";
      if(/did not hear/i.test(err))return{noSpeech:true};
      return{blocked:true,error:err||"Kelik could not listen on this PC. Check the microphone, or type below."};
    })
    .catch(function(){return{unavailable:true}});
}
function listenLoop(){
  if(loopRunning)return;loopRunning=true;var gen=loopGen;
  function step(){
    if(!continuous||gen!==loopGen){loopRunning=false;return}
    var next=nativeMode===false?browserListenOnce():nativeListenOnce();
    next.then(function(out){
      if(out.unavailable&&nativeMode!==false){nativeMode=false;return browserListenOnce()}
      if(out.text)nativeMode=nativeMode===null?true:nativeMode;
      return out;
    }).then(function(out){
      if(!continuous||gen!==loopGen){loopRunning=false;return}
      if(out.blocked){statusEl.textContent=out.error+" Kelik keeps trying — fix the microphone and just speak.";setTimeout(step,6000);return}
      var p=out.text?handleHeard(out.text):Promise.resolve();
      return p.then(function(){setTimeout(step,50)});
    }).catch(function(){setTimeout(step,600)});
  }
  step();
}
function startContinuous(){
  if(voicePrefs.microphone===false){statusEl.textContent="Microphone is off in Settings. Turn it on there, or type below.";return}
  continuous=true;setMicLabel();
  statusEl.textContent="Listening. Say “"+wakeWord()+"”, then tell me what to do.";
  if(whisperMode&&micStream)return;
  bootEngine();
}
function stopContinuous(){
  continuous=false;awaitingCommand=false;loopGen++;whisperMode=false;setMicLabel();
  if(!testMode)stopCapture();
  if(rec&&recRunning)try{rec.stop()}catch(e){}
  statusEl.textContent="Microphone off. Tap it to start listening again.";
}
mic.addEventListener("click",function(){continuous?stopContinuous():startContinuous()});
var engineLine=document.getElementById("engineLine"),levelWrap=document.getElementById("levelWrap"),levelBar=document.getElementById("levelBar");
var loopGen=0,whisperMode=false,testMode=false,micStream=null,audioCtx=null,analyser=null,processor=null;
var speaking=false,speechChunks=[],silenceMs=0,speechMs=0,noiseFloor=0.01,transcribing=false,lastHeardText="";
function setEngineLine(text){if(engineLine)engineLine.textContent=text}
function versionLabel(){var m=/Kelik Voice ([0-9.]+)/.exec(document.title);return m?("Kelik "+m[1]):"Kelik"}
function encodeWav(chunks,sampleRate){
  var total=0,i;for(i=0;i<chunks.length;i++)total+=chunks[i].length;
  var ratio=sampleRate/16000,outLen=Math.floor(total/ratio),pcm=new Int16Array(outLen),pos=0;
  var flat=new Float32Array(total),off=0;for(i=0;i<chunks.length;i++){flat.set(chunks[i],off);off+=chunks[i].length}
  for(i=0;i<outLen;i++){var v=flat[Math.floor(i*ratio)]||0;v=Math.max(-1,Math.min(1,v));pcm[i]=v<0?v*32768:v*32767}
  var buf=new ArrayBuffer(44+pcm.length*2),view=new DataView(buf);
  function wstr(o,t){for(var j=0;j<t.length;j++)view.setUint8(o+j,t.charCodeAt(j))}
  wstr(0,"RIFF");view.setUint32(4,36+pcm.length*2,true);wstr(8,"WAVEfmt ");view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);wstr(36,"data");view.setUint32(40,pcm.length*2,true);
  for(i=0;i<pcm.length;i++)view.setInt16(44+i*2,pcm[i],true);
  var bytes=new Uint8Array(buf),bin="";for(i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
  return btoa(bin);
}
function transcribeUtterance(chunks,sampleRate){
  if(transcribing||!chunks.length)return;
  transcribing=true;statusEl.textContent="Heard you — understanding…";
  fetchTimeout("/api/transcribe",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({wavBase64:encodeWav(chunks,sampleRate)})},45000)
    .then(function(r){return r.json()})
    .then(function(d){
      transcribing=false;
      if(d&&d.text){
        lastHeardText=d.text;heardEl.textContent="You said: "+d.text;step("Transcript: "+d.text);
        if(testMode){testMode=false;levelWrap.style.display="none";document.getElementById("testMic").textContent="Test my microphone";statusEl.textContent="Microphone test heard: "+d.text+" — test off, commands work again.";show(d.text,"Microphone test: I heard that clearly. Test is off now.");return}
        if(continuous)handleHeard(d.text);else step("Not dispatched: microphone is off. Tap the microphone.");
      }else if(testMode){
        statusEl.textContent="Microphone test: I did not hear words. Speak close to the microphone and try again.";
      }else if(continuous){
        statusEl.textContent="Listening. Say “"+wakeWord()+"”, then tell me what to do.";
      }
    })
    .catch(function(){transcribing=false;step("Transcription timed out or failed — speak again.");statusEl.textContent="I could not transcribe that. Speak again."});
}
function stopCapture(){
  if(processor){try{processor.disconnect()}catch(e){}processor=null}
  if(analyser){try{analyser.disconnect()}catch(e){}analyser=null}
  if(micStream){micStream.getTracks().forEach(function(t){t.stop()});micStream=null}
  if(audioCtx){try{audioCtx.close()}catch(e){}audioCtx=null}
  speaking=false;speechChunks=[];
}
function startCapture(){
  if(micStream)return Promise.resolve(true);
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return Promise.resolve(false);
  return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
    .then(function(stream){
      micStream=stream;
      audioCtx=new (window.AudioContext||window.webkitAudioContext)();
      var source=audioCtx.createMediaStreamSource(stream);
      analyser=audioCtx.createAnalyser();analyser.fftSize=512;source.connect(analyser);
      processor=audioCtx.createScriptProcessor(4096,1,1);
      source.connect(processor);processor.connect(audioCtx.destination);
      var rate=audioCtx.sampleRate;
      processor.onaudioprocess=function(e){
        var input=e.inputBuffer.getChannelData(0),sum=0,i;
        for(i=0;i<input.length;i++)sum+=input[i]*input[i];
        var rms=Math.sqrt(sum/input.length);
        if(levelBar)levelBar.style.width=Math.min(100,Math.round(rms*420))+"%";
        if(transcribing||(!continuous&&!testMode))return;
        var frameMs=input.length/rate*1000;
        if(!speaking){
          noiseFloor=noiseFloor*0.95+rms*0.05;
          if(rms>Math.max(0.018,noiseFloor*3.2)){if(kelikSpeaking){stopSpeakingNow();step("You interrupted — Kelik stopped speaking and is listening.");setState("Listening")}speaking=true;speechChunks=[new Float32Array(input)];speechMs=frameMs;silenceMs=0}
          return;
        }
        speechChunks.push(new Float32Array(input));speechMs+=frameMs;
        if(rms<Math.max(0.012,noiseFloor*2))silenceMs+=frameMs;else silenceMs=0;
        if((silenceMs>800&&speechMs>350)||speechMs>12000){
          var chunks=speechChunks;speaking=false;speechChunks=[];silenceMs=0;speechMs=0;
          transcribeUtterance(chunks,rate);
        }
      };
      return true;
    })
    .catch(function(){return false});
}
function startWhisper(){
  return startCapture().then(function(ok){
    if(!ok){
      setEngineLine(versionLabel()+" · Listening engine: Windows fallback (microphone capture was blocked)");
      statusEl.textContent="Microphone is blocked for Kelik. Allow it in Windows Settings, Privacy and security, Microphone — Kelik keeps trying with the fallback.";
      whisperMode=false;listenLoop();return false;
    }
    whisperMode=true;
    setEngineLine(versionLabel()+" · Listening engine: Whisper base.en (offline, on this PC)");
    statusEl.textContent="Listening. Say “"+wakeWord()+"”, then tell me what to do.";
    return true;
  });
}
function pollEngineInstall(){
  fetch("/api/engine").then(function(r){return r.json()}).then(function(d){
    if(d&&d.installed){
      loopGen++;whisperMode=false;
      if(continuous)startWhisper();
      return;
    }
    if(d&&d.installing){
      setEngineLine(versionLabel()+" · Downloading hearing engine… "+(d.percent||0)+"% · Windows fallback listening meanwhile");
      setTimeout(pollEngineInstall,1200);return;
    }
    if(d&&d.error){
      setEngineLine(versionLabel()+" · Listening engine: Windows fallback (hearing engine download failed: "+d.error+")");
      return;
    }
    setTimeout(pollEngineInstall,1200);
  }).catch(function(){setTimeout(pollEngineInstall,3000)});
}
function bootEngine(){
  fetch("/api/engine").then(function(r){return r.json()}).then(function(d){
    if(d&&d.installed){if(continuous)startWhisper();return}
    if(d&&d.available){
      setEngineLine(versionLabel()+" · Downloading hearing engine (about "+(d.downloadMb||69)+" MB, once)… Windows fallback listening meanwhile");
      fetch("/api/engine/install",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(function(){});
      listenLoop();pollEngineInstall();return;
    }
    setEngineLine(versionLabel()+" · Listening engine: browser speech");
    listenLoop();
  }).catch(function(){
    setEngineLine(versionLabel()+" · Listening engine: browser speech");
    listenLoop();
  });
}
function refreshScreenLearn(){fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  var on=!!(s.screenLearning&&s.screenLearning.enabled);
  document.getElementById("screenLearnBar").style.display=on?"block":"none";
  document.getElementById("screenLearnToggle").textContent="Learn from my whole screen: "+(on?"ON — tap to stop":"OFF");
}).catch(function(){})}
function setScreenLearn(on){fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  s.screenLearning=s.screenLearning||{enabled:false,notes:[]};s.screenLearning.enabled=on;
  return fetch("/api/settings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(s)});
}).then(refreshScreenLearn).catch(function(){})}
document.getElementById("screenLearnToggle").addEventListener("click",function(){
  var on=document.getElementById("screenLearnBar").style.display!=="block";setScreenLearn(on);});
document.getElementById("screenLearnStop").addEventListener("click",function(){setScreenLearn(false)});
refreshScreenLearn();
document.getElementById("secureClose").addEventListener("click",function(){var i=document.getElementById("secureInput");i.value="";document.getElementById("secureCard").style.display="none"});
document.getElementById("secureBrowser").addEventListener("click",function(){document.getElementById("secureInput").value="";window.open("/browser","_blank")});
document.getElementById("openBrowser").addEventListener("click",function(){ask("open browser")});
document.getElementById("testVoice").addEventListener("click",function(){
  statusEl.textContent="Testing voice…";
  speakNative("Hello, I am Kelik. I can speak.").then(function(ok){
    statusEl.textContent=ok?"Voice test sent to Windows. If you heard nothing, check Windows sound output and volume.":"Voice test failed: Windows voice could not speak. Check Windows sound, then try again.";
  });
});
document.getElementById("testMic").addEventListener("click",function(){
  testMode=!testMode;
  levelWrap.style.display=testMode?"block":"none";
  this.textContent=testMode?"Stop microphone test":"Test my microphone";
  if(testMode){
    statusEl.textContent="Microphone test: speak now. The bar should move, then Kelik shows what it heard.";
    heardEl.textContent=lastHeardText?("Last heard: "+lastHeardText):"";
    startCapture().then(function(ok){if(!ok)statusEl.textContent="Microphone is blocked or missing. Check Windows Settings, Privacy and security, Microphone."});
  }else{
    statusEl.textContent=continuous?("Listening. Say “"+wakeWord()+"”, then tell me what to do."):"Tap the microphone to start listening.";
    if(!continuous)stopCapture();
  }
});
document.getElementById("testMouse").addEventListener("click",function(){
  ask("test mouse");
});
function refreshLearnLine(){fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  var l=s&&s.learning;var n=l?((l.corrections||[]).length+(l.history||[]).length):0;
  var last=l&&l.history&&l.history[0]?(" · last: "+l.history[0].heard+" → "+l.history[0].understood):"";
  document.getElementById("learnLine").textContent="Learning: "+(l&&l.enabled===false?"off":"on")+" · "+n+" things learned (this PC only)"+last;
}).catch(function(){document.getElementById("learnLine").textContent="Learning: on (this PC only)"})}
refreshLearnLine();
fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  var m=s&&s.model;
  document.getElementById("brainLine").textContent=m&&m.provider?("Brain: "+m.provider+" "+(m.name||"default model")+" (open-ended work) · Kelik Mini for everyday commands"):"Brain: Kelik Mini (free, offline). Add a free Gemini/Groq key in Settings for open-ended work.";
}).catch(function(){});
fetch("/api/settings").then(function(r){return r.json()}).then(function(s){
  if(s&&s.voice)voicePrefs=s.voice;
  if(voicePrefs.continuous===false||voicePrefs.microphone===false){continuous=false;setMicLabel();statusEl.textContent="Tap the microphone and speak English.";return}
  startContinuous();
}).catch(function(){startContinuous()});
</script>
</body>
</html>`;
}
