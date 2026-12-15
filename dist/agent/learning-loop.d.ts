/**
 * Central learning loop (Zain, 2026-12-15): the training
 * dataset does NOT live on the user's PC. With explicit
 * consent (Settings -> Learning, off by default) Kelik sends
 * only small learning signals — a correction ("heard X, meant
 * Y, intent Z") or a successful command outcome (text +
 * intent, never the reply) — to the Zee Developers
 * Cloudflare dataset (cloud/accounts, D1). Private chat
 * content, conversation turns, replies, results, screen
 * notes and sensitive text are never sent.
 *
 * Periodically the trainer (model/retrain_central.py, weekly
 * workflow) trains a candidate Mini from that central
 * dataset, evaluates it against the shipped model, and
 * publishes it online ONLY if it is better. The app fetches
 * the latest-model manifest, downloads the verified artifact
 * and uses it; any failure keeps the bundled Mini.
 */
import { KELIK_MINI_INTENTS, type KelikMiniIntent } from "./kelik-mini.js";
export declare const LEARNING_CONSENT_VERSION = 1;
export interface LearningSignal {
    kind: "correction" | "outcome";
    /** The command/correction text only — never chat context. */
    text: string;
    intent: KelikMiniIntent;
    /** Corrections only: what the user actually meant. */
    meant?: string;
    ok: boolean;
    consentVersion: number;
    modelVersion: string;
}
/** Text safe to share as a learning signal, or null. */
export declare function sanitizeLearningText(raw: string): string | null;
/**
 * A correction becomes a labelled example: the heard words
 * labelled with the intent of what was meant. No consent or
 * sensitive text -> no signal, nothing leaves the PC.
 */
export declare function buildCorrectionSignal(heard: string, meant: string, consent: boolean): LearningSignal | null;
/** Voice plan kind -> Mini intent. Talk kinds are excluded on
 * purpose: conversation/question/greeting content is private
 * chat and is never a learning signal. */
export declare const PLAN_KIND_TO_INTENT: Record<string, KelikMiniIntent>;
/** Only successful commands teach; failures are not labelled
 * as correct examples. The reply/result is never included. */
export declare function buildOutcomeSignal(text: string, planKind: string, ok: boolean, consent: boolean): LearningSignal | null;
export interface ModelMetrics {
    testAccuracy: number;
    externalAccuracy: number | null;
    centralHeldoutAccuracy: number | null;
}
export interface ShipDecision {
    ship: boolean;
    reason: string;
}
/**
 * Only ship if better: candidate must beat the shipped model
 * on held-out central signals, and must not regress on the
 * mixed test or external held-out (when measured).
 */
export declare function decideModelShip(candidate: ModelMetrics, baseline: ModelMetrics): ShipDecision;
/** Periodic retrain is due with enough new signals, or weekly. */
export declare function isRetrainDue(lastRetrainAt: number, newSignals: number, now?: number): boolean;
export interface LatestModelManifest {
    version: string;
    url: string;
    sha256: string;
    bytes: number;
    metrics: ModelMetrics;
}
/** Send consented signals to the central Cloudflare dataset.
 * Requires the user's Kelik account token; the server also
 * checks the stored consent row. */
export declare function submitLearningSignals(signals: LearningSignal[], token: string, env?: Record<string, string | undefined>, settingsUrl?: string): Promise<{
    accepted: number;
}>;
export declare function setLearningConsent(enabled: boolean, token: string, env?: Record<string, string | undefined>, settingsUrl?: string): Promise<void>;
/** Latest shipped model online, or null when none is published
 * yet (bundled Mini keeps working — never a fake update). */
export declare function fetchLatestModelManifest(env?: Record<string, string | undefined>, settingsUrl?: string): Promise<LatestModelManifest | null>;
export { KELIK_MINI_INTENTS };
