/**
 * Kelik Mini (3.20.32) — Kelik's own small model, trained from scratch.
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
  open_app: "Ask permission, then open the app on your PC.",
  permissions: "Show or change what Kelik is allowed to do on your PC.",
  play_music: "Ask permission, then play the song in your browser.",
  publish_site: "Publish the website so everyone can see it live.",
  seo_help: "Check Google visibility and fix the SEO problems found.",
  settings: "Open Settings: voice, model, language, theme and privacy.",
};

const VOCAB_INDEX = new Map(KELIK_MINI_VOCAB.map((t, i) => [t, i]));

/** Same tokenisation as training: words plus adjacent bigrams. */
export function kelikMiniTokens(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const bigrams = words.slice(1).map((w, i) => `${words[i]}_${w}`);
  return [...words, ...bigrams];
}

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
    unknown: knownTokens.length === 0,
    model: KELIK_MINI_META,
  };
}
