/**
 * Kelik Mini v6 (next after 3.20.45, first trained 3.20.32) — Kelik's own small model, trained from scratch.
 *
 * A tiny neural network (word+bigram embeddings -> mean pooling -> one
 * tanh hidden layer -> softmax) trained locally on CPU with NumPy only:
 * no paid API, no GPU, no downloaded pretrained weights. Training code
 * and dataset: model/train_kelik_mini.py; metrics:
 * model/kelik-mini-metrics.json. It understands English and Roman Urdu
 * Kelik requests and predicts the intent, fully offline, in
 * milliseconds, at zero cost per use.
 *
 * Honest limits: Kelik Mini is an intent classifier, not a large
 * language model. It does not write text or code and has no world
 * knowledge. A user-chosen big model (Settings -> Model) still does
 * the heavy reasoning; Kelik Mini is the free, private first step
 * that understands what was asked before anything leaves the computer.
 */

import {
  KELIK_MINI_B1,
  KELIK_MINI_B2,
  KELIK_MINI_EMBEDDINGS,
  KELIK_MINI_EMBED_DIM,
  KELIK_MINI_HIDDEN_DIM,
  KELIK_MINI_INTENTS,
  KELIK_MINI_META,
  KELIK_MINI_VOCAB,
  KELIK_MINI_W1,
  KELIK_MINI_W2,
} from "./kelik-mini-weights.js";

export { KELIK_MINI_INTENTS, KELIK_MINI_META };
export type KelikMiniIntent = (typeof KELIK_MINI_INTENTS)[number];

export interface KelikMiniPrediction {
  /** Best-guess intent. */
  intent: KelikMiniIntent;
  /** Softmax confidence for the best guess, 0..1. */
  confidence: number;
  /** Top three intents with confidences, best first. */
  top: { intent: KelikMiniIntent; confidence: number }[];
  /** Plain-English next step Kelik would take for this intent. */
  nextStep: string;
  /** Tokens the model recognised (unknown words are ignored). */
  knownTokens: string[];
  /** True when nothing was recognised — ask, never guess silently. */
  unknown: boolean;
  /** Extracted slots: app, song, query, website type, text to type. */
  slots: KelikMiniSlots;
  /** True when Kelik should ask "did you mean…?" instead of acting. */
  needsClarification: boolean;
  /** Spoken clarification question when needsClarification. */
  clarification?: string;
  model: Omit<typeof KELIK_MINI_META, "version"> & { version: string };
}

const NEXT_STEPS: Record<KelikMiniIntent, string> = {
  add_booking: "Add online booking: calendar, time slots and a booking form.",
  add_form: "Add a form so visitors can send enquiries from the website.",
  add_page: "Add the new page and put it in the menu.",
  add_shop: "Add a shop: products, cart and checkout.",
  backup_restore: "Back up or restore the website and settings.",
  change_design: "Change the design: theme, colours, fonts or layout.",
  check_status: "Check the website status, visitors and new enquiries.",
  create_website: "Start Create Website: answer a few questions, add photos, Kelik builds it.",
  fix_problem: "Find the problem, fix it, and re-check the website.",
  greeting_help: "Show what Kelik can do and how to start.",
  open_app: "Open the app on your PC straight away.",
  permissions: "Show or change what Kelik is allowed to do on your PC.",
  play_music: "Play the song in your browser straight away.",
  publish_site: "Publish the website so everyone can see it live.",
  seo_help: "Check Google visibility and fix the SEO problems found.",
  settings: "Open Settings: voice, model, language, theme and privacy.",
  close_app: "Close the app gracefully, with no permission card.",
  keyboard_type: "Type the words / press the key on your PC.",
  mouse_control: "Move the mouse smoothly, click, drag or scroll.",
  open_website: "Open the website in your browser.",
  read_file: "Find and show the file.",
  search_web: "Search the web in your browser.",
  stop_listening: "Turn the microphone off until you tap it again.",
  write_file: "Write and save the note/file without overwriting.",
  open_and_type: "Open the app, then type/draw in it.",
  test_mouse: "Glide the mouse to the centre and back to prove it works.",
  test_microphone: "Show the live microphone level and what was heard.",
  network_devices: "List devices on your own network.",
  take_screenshot: "Take a screenshot (asks first, every time).",
  delete_file: "Move the file to the Recycle Bin (asks first).",
  install_app: "Install the app (asks first).",
  run_command: "Run the command (asks first).",
  unknown_noise: "That sounded like background noise, not a command.",
  open_browser: "Open Kelik Browser in the side panel.",
  conversation_chat: "Talk naturally: chat, feelings, opinions and follow-ups, not only commands.",
  robot_wave: "Robot Simulator: wave hand.",
  robot_raise_hand: "Robot Simulator: raise hand.",
  robot_nod: "Robot Simulator: nod head.",
  robot_walk: "Robot Simulator: walk forward.",
  robot_step: "Robot Simulator: take one step.",
  robot_turn: "Robot Simulator: turn around.",
  robot_look: "Robot Simulator: look around.",
  robot_sit: "Robot Simulator: sit down.",
  robot_stand: "Robot Simulator: stand up.",
  robot_stop: "Robot Simulator: stop moving.",
  robot_learn: "Robot Simulator: watch and learn the action.",
};

/** Online-updated weights (central learning loop): the app may
 * download a newer verified Mini artifact from Zee Developers
 * Cloudflare and swap it in at runtime. Bundled weights remain
 * the fallback; a bad artifact is rejected, never half-applied. */
export interface KelikMiniWeightsArtifact {
  version: string;
  intents: string[];
  vocab: string[];
  embedDim: number;
  hiddenDim: number;
  embeddings: number[][];
  w1: number[][]; b1: number[];
  w2: number[][]; b2: number[];
}
interface ActiveWeights {
  version: string;
  vocabIndex: Map<string, number>;
  embeddings: readonly (readonly number[])[];
  w1: readonly (readonly number[])[]; b1: readonly number[];
  w2: readonly (readonly number[])[]; b2: readonly number[];
}
let active: ActiveWeights = {
  version: KELIK_MINI_META.version,
  vocabIndex: new Map(KELIK_MINI_VOCAB.map((t, i) => [t, i])),
  embeddings: KELIK_MINI_EMBEDDINGS, w1: KELIK_MINI_W1, b1: KELIK_MINI_B1,
  w2: KELIK_MINI_W2, b2: KELIK_MINI_B2,
};
export function kelikMiniActiveVersion(): string { return active.version; }
/** Validate + swap in downloaded weights. Same intents/dims only. */
export function setKelikMiniWeights(a: KelikMiniWeightsArtifact): boolean {
  try {
    if (!a || typeof a.version !== "string" || !a.version) return false;
    if (JSON.stringify(a.intents) !== JSON.stringify([...KELIK_MINI_INTENTS])) return false;
    if (a.embedDim !== KELIK_MINI_EMBED_DIM || a.hiddenDim !== KELIK_MINI_HIDDEN_DIM) return false;
    if (!Array.isArray(a.vocab) || a.vocab.length < 100) return false;
    if (a.embeddings.length !== a.vocab.length) return false;
    if (a.w1.length !== a.embedDim || a.b1.length !== a.hiddenDim) return false;
    if (a.w2.length !== a.hiddenDim || a.b2.length !== KELIK_MINI_INTENTS.length) return false;
    if (!a.embeddings.every((r) => Array.isArray(r) && r.length === a.embedDim && r.every(Number.isFinite))) return false;
    if (!a.w1.every((r) => Array.isArray(r) && r.length === a.hiddenDim && r.every(Number.isFinite))) return false;
    if (!a.w2.every((r) => Array.isArray(r) && r.length === KELIK_MINI_INTENTS.length && r.every(Number.isFinite))) return false;
    if (!a.b1.every(Number.isFinite) || !a.b2.every(Number.isFinite)) return false;
    active = {
      version: a.version,
      vocabIndex: new Map(a.vocab.map((t, i) => [t, i])),
      embeddings: a.embeddings, w1: a.w1, b1: a.b1, w2: a.w2, b2: a.b2,
    };
    return true;
  } catch { return false; }
}


/** Same tokenisation as training: words plus adjacent bigrams. */
export function kelikMiniTokens(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const bigrams = words.slice(1).map((w, i) => `${words[i]}_${w}`);
  const chars: string[] = [];
  for (const w of words) {
    const padded = `#${w}#`;
    for (let i = 0; i + 3 <= padded.length; i += 1) chars.push(padded.slice(i, i + 3));
  }
  return [...words, ...bigrams, ...chars];
}


export interface KelikMiniSlots {
  app?: string; song?: string; query?: string;
  websiteType?: string; textToType?: string; url?: string; place?: string;
}

const SLOT_APPS = ["paint 3d","google chrome","chrome","edge","firefox","youtube","notepad","calculator","spotify","whatsapp","settings","terminal","file explorer","paint","word","excel","powerpoint","gmail","visual studio code","vscode"];

/** Slot extraction (Mini v3): the useful nouns inside a command. */
export function extractKelikSlots(text: string, intent?: string): KelikMiniSlots {
  const t = ` ${text.toLowerCase().trim()} `;
  const slots: KelikMiniSlots = {};
  for (const app of SLOT_APPS) if (t.includes(` ${app} `) || t.includes(` ${app}`)) { slots.app = app; break; }
  const url = /\b((?:https?:\/\/)?[\w-]+\.(?:com|co\.uk|org|net|io|dev)(?:\/\S*)?)\b/i.exec(text);
  if (url) slots.url = url[1];
  if (intent === "play_music" || /\b(play|chalao|gaana|song)\b/i.test(text)) {
    const song = text.replace(/^(kelik[, ]*)?(open|play|watch|search|put on|listen to)(\s+(song|music|gaana))?\s+/i, "")
      .replace(/\b(in|on|inside)\s+(youtube|you tube|spotify|chrome|your browser|the browser)\b/gi, " ")
      .replace(/\b(youtube|spotify)\s+(par|mein)\b/gi, " ")
      .replace(/\s+(song|music|gaana)\s*$/i, "").replace(/\s+(chalao|lagao|sunao)\s*$/i, "").replace(/\s+/g, " ").trim();
    if (song && !/^(a|some|the)?\s*(song|music|gaana)$/i.test(song)) slots.song = song.slice(0, 80);
    if (/pasoori/i.test(text)) slots.song = "Pasoori";
  }
  if (intent === "search_web") {
    const q = text.replace(/\b(in|on|inside)\s+(your|the|kelik)\s+browser\b/gi, " ")
      .replace(/\b(in|on|inside)\s+(youtube|spotify|chrome|google)\b/gi, " ")
      .replace(/\b(in|on|inside)\s+(the\s+)?(windows\s+|taskbar\s+)?search\s+(bar|box)\b/gi, " ")
      .replace(/^(kelik[, ]*)?(search( for)?|google|look up|find online|open|play)\s+/i, "")
      .replace(/^karo\s+/i, "").replace(/\s+(search karo|karo)\s*$/i, "").replace(/\s+/g, " ").trim();
    if (q) slots.query = q.slice(0, 120);
  }
  if (intent === "create_website" || /\bwebsite\b/i.test(text)) {
    const m = /\b(?:for (?:my|a|the)|ke liye|for)\s+([a-z][a-z ]{2,40}?)(?:\s+ke liye|\s+website|\s*$)/i.exec(text)
      || /\b(driving school|bakery|restaurant|salon|clinic|gym|cafe|barber shop|plumber|electrician|dentist|florist|tailor|coffee shop)\b/i.exec(text);
    if (m) slots.websiteType = (m[1] as string).trim().slice(0, 60);
  }
  const placeM = /\b(centre|center|top left|top right|bottom left|bottom right|left side|right side)\b/i.exec(text);
  if (placeM) slots.place = (placeM[1] as string).toLowerCase();
  const typeM = /\b(?:kholo|khol kar|khol ke)\s+(.+?)\s+(?:likho|likh do)\b/i.exec(text)
    || /\b[a-z]+\s+(?:khol kar|khol ke)\s+(.+?)\s+(?:likh do|likho)\b/i.exec(text)
    || /\b(?:type|likho)\s+(.+)$/i.exec(text) || /\b(.+?)\s+(?:likho|likh do)\b/i.exec(text);
  if (typeM && (intent === "keyboard_type" || intent === "open_and_type")) slots.textToType = (typeM[1] as string).trim().slice(0, 200);
  return slots;
}

const CLARIFY_LABEL: Partial<Record<KelikMiniIntent, string>> = {
  open_app: "open an app", close_app: "close an app", play_music: "play a song",
  search_web: "search the web", create_website: "create a website",
  mouse_control: "use the mouse", keyboard_type: "type for you",
  settings: "open Settings", greeting_help: "say hello / help",
};

/**
 * Predict what the user wants Kelik to do. Offline, deterministic,
 * no network, no API key, no cost.
 */
export function predictKelikIntent(text: string): KelikMiniPrediction {
  const knownTokens = kelikMiniTokens(text).filter((t) => active.vocabIndex.has(t));
  const pooled = new Array<number>(KELIK_MINI_EMBED_DIM).fill(0);
  for (const token of knownTokens) {
    const row = active.embeddings[active.vocabIndex.get(token) as number] as readonly number[];
    for (let d = 0; d < KELIK_MINI_EMBED_DIM; d += 1) {
      pooled[d] = (pooled[d] as number) + (row[d] as number) / knownTokens.length;
    }
  }
  const hidden = new Array<number>(KELIK_MINI_HIDDEN_DIM).fill(0);
  for (let h = 0; h < KELIK_MINI_HIDDEN_DIM; h += 1) {
    let sum = active.b1[h] as number;
    for (let d = 0; d < KELIK_MINI_EMBED_DIM; d += 1) {
      sum += (pooled[d] as number) * ((active.w1[d] as readonly number[])[h] as number);
    }
    hidden[h] = Math.tanh(sum);
  }
  const logits = KELIK_MINI_INTENTS.map((_, c) => {
    let sum = active.b2[c] as number;
    for (let h = 0; h < KELIK_MINI_HIDDEN_DIM; h += 1) {
      sum += (hidden[h] as number) * ((active.w2[h] as readonly number[])[c] as number);
    }
    return sum;
  });
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const total = exps.reduce((a, b) => a + b, 0);
  const scored = KELIK_MINI_INTENTS.map((intent, c) => ({
    intent,
    confidence: (exps[c] as number) / total,
  })).sort((a, b) => b.confidence - a.confidence);
  let best = scored[0] as { intent: KelikMiniIntent; confidence: number };
  // Windows 10/11 PC guard: explicit PC commands must never be
  // guessed as web/question/keyboard-only by the small model.
  const pcText = text.toLowerCase();
  const guard: KelikMiniIntent | null =
    /\b(devices?|who is|what is)\b.*\b(network|wifi|wi-fi|connected)\b/.test(pcText) ? "network_devices"
    : /\b(open|kholo|khol kar|khol ke)\b.*\b(type|likho|likh do)\b|\b(notepad|word|excel|paint)\b.*\b(khol kar|khol ke|kholo)\b.*\b(likho|likh do|type)\b/.test(pcText) ? "open_and_type"
    : /\bpage\b.*\b(add|lagao|shamil|bana do|banao)\b|\b(add|lagao|shamil karo)\b.*\bpage\b/.test(pcText) ? "add_page"
    : /\btest (the )?mouse\b/.test(pcText) ? "test_mouse"
    : /\b(mouse|click|scroll|drag)\b.*\b(click|karo|centre|center|down|up|left|right|move|le jao)\b|\b(click karo|scroll karo)\b/.test(pcText) ? "mouse_control"
    : /\b(pc|computer|windows|taskbar|start menu)\b.*\b(open|kholo|search|dhundo|find)\b|\b(open|kholo)\b.*\b(pc|computer|windows)\b/.test(pcText) ? "open_app"
    : null;
  if (guard && guard !== best.intent) {
    best = { intent: guard, confidence: Math.max(best.confidence, 0.99) };
    scored.sort((a, b) => (a.intent === guard ? -1 : b.intent === guard ? 1 : b.confidence - a.confidence));
    const g = scored.find((x) => x.intent === guard); if (g) g.confidence = best.confidence;
  }
  return {
    intent: best.intent,
    confidence: best.confidence,
    top: scored.slice(0, 3),
    nextStep: NEXT_STEPS[best.intent],
    knownTokens,
    unknown: knownTokens.filter((t) => !t.includes("_") && !t.includes("#")).length < Math.max(1, Math.ceil((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).length / 2)),
    slots: extractKelikSlots(text, best.intent),
    needsClarification: knownTokens.filter((t) => !t.includes("_") && !t.includes("#")).length < Math.max(1, Math.ceil((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).length / 2)) || best.confidence < 0.45,
    ...(knownTokens.length > 0 && best.confidence < 0.45
      ? { clarification: `I heard: "${text.trim()}". Did you mean ${CLARIFY_LABEL[best.intent] ?? best.intent.replace(/_/g, " ")}? Say yes or no.` }
      : knownTokens.filter((t) => !t.includes("_") && !t.includes("#")).length < Math.max(1, Math.ceil((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).length / 2))
        ? { clarification: `I heard: "${text.trim()}". I did not understand that. Say it again slowly, or say help.` }
        : {}),
    model: { ...KELIK_MINI_META, version: active.version },
  };
}
