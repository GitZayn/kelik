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
import { KELIK_MINI_INTENTS, KELIK_MINI_META, predictKelikIntent, type KelikMiniIntent } from "./kelik-mini.js";
import { accountsUrl } from "./cloud-account.js";

export const LEARNING_CONSENT_VERSION = 1;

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

const SENSITIVE = [
  /[\w.+-]+@[\w-]+\.[\w.]+/, // email
  /https?:\/\/|www\./i, // url
  /\b(password|passwd|otp|pin code|api[_ -]?key|secret|token|credit card|card number|cvv|bank account|iban)\b/i,
  /(?:\d[\s-]?){7,}\d/, // phone / long numbers
];

/** Text safe to share as a learning signal, or null. */
export function sanitizeLearningText(raw: string): string | null {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (text.length < 3 || text.split(" ").length > 20) return null;
  if (SENSITIVE.some((re) => re.test(text))) return null;
  return text;
}

/**
 * A correction becomes a labelled example: the heard words
 * labelled with the intent of what was meant. No consent or
 * sensitive text -> no signal, nothing leaves the PC.
 */
export function buildCorrectionSignal(
  heard: string, meant: string, consent: boolean,
): LearningSignal | null {
  if (!consent) return null;
  const text = sanitizeLearningText(heard);
  const cleanMeant = sanitizeLearningText(meant);
  if (!text || !cleanMeant) return null;
  const prediction = predictKelikIntent(cleanMeant);
  if (prediction.unknown || prediction.confidence < 0.45) return null;
  return {
    kind: "correction", text, meant: cleanMeant,
    intent: prediction.intent, ok: true,
    consentVersion: LEARNING_CONSENT_VERSION,
    modelVersion: KELIK_MINI_META.version,
  };
}

/** Voice plan kind -> Mini intent. Talk kinds are excluded on
 * purpose: conversation/question/greeting content is private
 * chat and is never a learning signal. */
export const PLAN_KIND_TO_INTENT: Record<string, KelikMiniIntent> = {
  "open-app": "open_app", "close-app": "close_app",
  "open-website": "open_website", "open-browser": "open_browser",
  "search-web": "search_web", "windows-search": "search_web",
  "play-song": "play_music", "create-website": "create_website",
  "read-file": "read_file", "write-file": "write_file",
  "mouse": "mouse_control", "keyboard": "keyboard_type",
  "open-and-type": "open_and_type", "network-devices": "network_devices",
  "settings": "settings", "delete-file": "delete_file",
  // Voice plan kinds are "install-software" / "see-screen" —
  // mapping only the Mini names meant those successes never
  // became learning signals at all.
  "install-app": "install_app", "install-software": "install_app",
  "run-command": "run_command",
  "take-screenshot": "take_screenshot", "see-screen": "take_screenshot",
};

/** Only successful commands teach; failures are not labelled
 * as correct examples. The reply/result is never included. */
export function buildOutcomeSignal(
  text: string, planKind: string, ok: boolean, consent: boolean,
): LearningSignal | null {
  if (!consent || !ok) return null;
  const intent = PLAN_KIND_TO_INTENT[planKind];
  if (!intent) return null;
  const clean = sanitizeLearningText(text);
  if (!clean) return null;
  return {
    kind: "outcome", text: clean, intent, ok: true,
    consentVersion: LEARNING_CONSENT_VERSION,
    modelVersion: KELIK_MINI_META.version,
  };
}

export interface ModelMetrics {
  testAccuracy: number;
  externalAccuracy: number | null;
  centralHeldoutAccuracy: number | null;
}

export interface ShipDecision { ship: boolean; reason: string }

/**
 * Only ship if better: candidate must beat the shipped model
 * on held-out central signals, and must not regress on the
 * mixed test or external held-out (when measured).
 */
export function decideModelShip(candidate: ModelMetrics, baseline: ModelMetrics): ShipDecision {
  if (candidate.centralHeldoutAccuracy === null || baseline.centralHeldoutAccuracy === null) {
    return { ship: false, reason: "No held-out central evaluation — not shipping blind." };
  }
  if (candidate.centralHeldoutAccuracy <= baseline.centralHeldoutAccuracy) {
    return { ship: false, reason: `Candidate central held-out ${candidate.centralHeldoutAccuracy} does not beat shipped ${baseline.centralHeldoutAccuracy}.` };
  }
  if (candidate.testAccuracy < baseline.testAccuracy - 0.005) {
    return { ship: false, reason: `Candidate mixed test ${candidate.testAccuracy} regresses vs shipped ${baseline.testAccuracy}.` };
  }
  if (candidate.externalAccuracy !== null && baseline.externalAccuracy !== null
      && candidate.externalAccuracy < baseline.externalAccuracy - 0.001) {
    return { ship: false, reason: `Candidate external held-out ${candidate.externalAccuracy} regresses vs shipped ${baseline.externalAccuracy}.` };
  }
  return { ship: true, reason: "Candidate beats shipped model on held-out central signals with no regression." };
}

/** Periodic retrain is due with enough new signals, or weekly. */
export function isRetrainDue(
  lastRetrainAt: number, newSignals: number, now: number = Date.now(),
): boolean {
  if (newSignals >= 50) return true;
  return newSignals >= 10 && now - lastRetrainAt >= 7 * 24 * 3600 * 1000;
}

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
export async function submitLearningSignals(
  signals: LearningSignal[], token: string,
  env: Record<string, string | undefined> = process.env, settingsUrl = "",
): Promise<{ accepted: number }> {
  if (!signals.length) return { accepted: 0 };
  const res = await fetch(accountsUrl(env, settingsUrl) + "/learning/signals", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ signals }),
  });
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(data.error || `Learning service error (${res.status}).`));
  return { accepted: Number(data.accepted ?? 0) };
}

export async function setLearningConsent(
  enabled: boolean, token: string,
  env: Record<string, string | undefined> = process.env, settingsUrl = "",
): Promise<void> {
  const res = await fetch(accountsUrl(env, settingsUrl) + "/learning/consent", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ enabled, consentVersion: LEARNING_CONSENT_VERSION }),
  });
  if (!res.ok) throw new Error(`Learning consent could not be saved (${res.status}).`);
}

/** Latest shipped model online, or null when none is published
 * yet (bundled Mini keeps working — never a fake update). */
export async function fetchLatestModelManifest(
  env: Record<string, string | undefined> = process.env, settingsUrl = "",
): Promise<LatestModelManifest | null> {
  try {
    const res = await fetch(accountsUrl(env, settingsUrl) + "/model/latest");
    if (!res.ok) return null;
    const data = await res.json() as LatestModelManifest;
    if (!data.version || !/^https:\/\//.test(data.url) || !/^[a-f0-9]{64}$/i.test(data.sha256)) return null;
    return data;
  } catch { return null; }
}

export { KELIK_MINI_INTENTS };
