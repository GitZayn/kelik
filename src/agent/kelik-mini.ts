/**
 * Kelik Mini v5 (3.20.45, first trained 3.20.32) — Kelik's own small model, trained from scratch.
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
  model: typeof KELIK_MINI_META;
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
};

const VOCAB_INDEX = new Map(KELIK_MINI_VOCAB.map((t, i) => [t, i]));

/** Same tokenisation as training: words plus adjacent bigrams. */
export function kelikMiniTokens(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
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
    const song = text.replace(/^(kelik[, ]*)?(play|put on|listen to)\s+/i, "")
      .replace(/\s+(song|music|gaana)\s*$/i, "").replace(/\s+chalao\s*$/i, "").trim();
    if (song && !/^(a|some|the)?\s*(song|music|gaana)$/i.test(song)) slots.song = song.slice(0, 80);
    if (/pasoori/i.test(text)) slots.song = "Pasoori";
  }
  if (intent === "search_web") {
    const q = text.replace(/^(kelik[, ]*)?(search( for)?|google|look up|find online)\s+/i, "").replace(/^karo\s+/i, "").replace(/\s+karo\s*$/i, "").trim();
    if (q) slots.query = q.slice(0, 120);
  }
  if (intent === "create_website" || /\bwebsite\b/i.test(text)) {
    const m = /\b(?:for (?:my|a|the)|ke liye|for)\s+([a-z][a-z ]{2,40}?)(?:\s+ke liye|\s+website|\s*$)/i.exec(text)
      || /\b(driving school|bakery|restaurant|salon|clinic|gym|cafe|barber shop|plumber|electrician|dentist|florist|tailor|coffee shop)\b/i.exec(text);
    if (m) slots.websiteType = (m[1] as string).trim().slice(0, 60);
  }
  const placeM = /\b(centre|center|top left|top right|bottom left|bottom right|left side|right side)\b/i.exec(text);
  if (placeM) slots.place = (placeM[1] as string).toLowerCase();
  const typeM = /\bkholo\s+(.+?)\s+likho\b/i.exec(text) || /\b(?:type|likho)\s+(.+)$/i.exec(text) || /\b(.+?)\s+likho\b/i.exec(text);
  if (typeM && intent === "keyboard_type") slots.textToType = (typeM[1] as string).trim().slice(0, 200);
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
  const knownTokens = kelikMiniTokens(text).filter((t) => VOCAB_INDEX.has(t));
  const pooled = new Array<number>(KELIK_MINI_EMBED_DIM).fill(0);
  for (const token of knownTokens) {
    const row = KELIK_MINI_EMBEDDINGS[VOCAB_INDEX.get(token) as number] as readonly number[];
    for (let d = 0; d < KELIK_MINI_EMBED_DIM; d += 1) {
      pooled[d] = (pooled[d] as number) + (row[d] as number) / knownTokens.length;
    }
  }
  const hidden = new Array<number>(KELIK_MINI_HIDDEN_DIM).fill(0);
  for (let h = 0; h < KELIK_MINI_HIDDEN_DIM; h += 1) {
    let sum = KELIK_MINI_B1[h] as number;
    for (let d = 0; d < KELIK_MINI_EMBED_DIM; d += 1) {
      sum += (pooled[d] as number) * ((KELIK_MINI_W1[d] as readonly number[])[h] as number);
    }
    hidden[h] = Math.tanh(sum);
  }
  const logits = KELIK_MINI_INTENTS.map((_, c) => {
    let sum = KELIK_MINI_B2[c] as number;
    for (let h = 0; h < KELIK_MINI_HIDDEN_DIM; h += 1) {
      sum += (hidden[h] as number) * ((KELIK_MINI_W2[h] as readonly number[])[c] as number);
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
  const best = scored[0] as { intent: KelikMiniIntent; confidence: number };
  return {
    intent: best.intent,
    confidence: best.confidence,
    top: scored.slice(0, 3),
    nextStep: NEXT_STEPS[best.intent],
    knownTokens,
    unknown: knownTokens.filter((t) => !t.includes("_") && !t.includes("#")).length < Math.max(1, Math.ceil((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).length / 2)),
    slots: extractKelikSlots(text, best.intent),
    needsClarification: knownTokens.filter((t) => !t.includes("_") && !t.includes("#")).length < Math.max(1, Math.ceil((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).length / 2)) || best.confidence < 0.45,
    ...(knownTokens.length > 0 && best.confidence < 0.45
      ? { clarification: `I heard: "${text.trim()}". Did you mean ${CLARIFY_LABEL[best.intent] ?? best.intent.replace(/_/g, " ")}? Say yes or no.` }
      : knownTokens.filter((t) => !t.includes("_") && !t.includes("#")).length < Math.max(1, Math.ceil((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).length / 2))
        ? { clarification: `I heard: "${text.trim()}". I did not understand that. Say it again slowly, or say help.` }
        : {}),
    model: KELIK_MINI_META,
  };
}
