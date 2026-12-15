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
import { KELIK_MINI_INTENTS, KELIK_MINI_META } from "./kelik-mini-weights.js";
export { KELIK_MINI_INTENTS, KELIK_MINI_META };
export type KelikMiniIntent = (typeof KELIK_MINI_INTENTS)[number];
export interface KelikMiniPrediction {
    /** Best-guess intent. */
    intent: KelikMiniIntent;
    /** Softmax confidence for the best guess, 0..1. */
    confidence: number;
    /** Top three intents with confidences, best first. */
    top: {
        intent: KelikMiniIntent;
        confidence: number;
    }[];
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
    model: Omit<typeof KELIK_MINI_META, "version"> & {
        version: string;
    };
}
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
    w1: number[][];
    b1: number[];
    w2: number[][];
    b2: number[];
}
export declare function kelikMiniActiveVersion(): string;
/** Validate + swap in downloaded weights. Same intents/dims only. */
export declare function setKelikMiniWeights(a: KelikMiniWeightsArtifact): boolean;
/** Same tokenisation as training: words plus adjacent bigrams. */
export declare function kelikMiniTokens(text: string): string[];
export interface KelikMiniSlots {
    app?: string;
    song?: string;
    query?: string;
    websiteType?: string;
    textToType?: string;
    url?: string;
    place?: string;
}
/** Slot extraction (Mini v3): the useful nouns inside a command. */
export declare function extractKelikSlots(text: string, intent?: string): KelikMiniSlots;
/**
 * Predict what the user wants Kelik to do. Offline, deterministic,
 * no network, no API key, no cost.
 */
export declare function predictKelikIntent(text: string): KelikMiniPrediction;
