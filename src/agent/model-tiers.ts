/**
 * Kelik model tiers.
 *
 * Zain approved a model as large as ~1 GB, but only as an optional
 * first-run download: the installer must stay small, and a bigger
 * intent classifier is not automatically a better one (see
 * model/model-tier-benchmark.json and docs/KELIK-MODEL-TIERS.md).
 *
 * - mini: bundled with Kelik, works offline immediately.
 * - plus / max: larger intent/conversation heads, downloaded only
 *   when the user chooses them, checksum-verified, cached locally.
 * - brain: a future ~1 GB generative local brain. That size only
 *   makes sense for generation, not for 35-way intent classification;
 *   it needs a training corpus/compute budget Kelik does not claim yet.
 *
 * No download URL is invented here. A tier becomes downloadable only
 * when a release manifest with a real HTTPS URL, byte size and
 * SHA-256 is published; until then the plan honestly says so and
 * Kelik keeps using bundled Mini.
 */

export type KelikModelTierId = "mini" | "plus" | "max" | "brain";

export interface KelikModelTier {
  id: KelikModelTierId;
  label: string;
  kind: "intent-classifier" | "generative-brain";
  bundled: boolean;
  optionalDownload: boolean;
  /** Architecture the tier is designed around. */
  architecture: string;
  vocabulary: number;
  embedDim: number;
  hiddenDim: number;
  /** Approximate parameter count for the designed architecture. */
  parameters: number;
  /** Approximate on-disk size at the shipped precision. */
  downloadBytes: number;
  precision: "fp16" | "int8";
  /** Plain-English truth about what this tier can and cannot do. */
  honestNote: string;
}

const MB = 1_000_000;

export const KELIK_MODEL_TIERS: readonly KelikModelTier[] = [
  {
    id: "mini",
    label: "Kelik Mini (bundled)",
    kind: "intent-classifier",
    bundled: true,
    optionalDownload: false,
    architecture: "word+bigram+char-trigram embeddings -> mean pool -> tanh hidden -> softmax",
    vocabulary: 9_148,
    embedDim: 64,
    hiddenDim: 128,
    parameters: 598_307,
    downloadBytes: 0,
    precision: "fp16",
    honestNote: "Ships inside Kelik. Understands commands and conversation routing offline; not a language model.",
  },
  {
    id: "plus",
    label: "Kelik Plus (optional download)",
    kind: "intent-classifier",
    bundled: false,
    optionalDownload: true,
    architecture: "word+bigram+char-trigram embeddings -> mean pool -> tanh hidden -> softmax, wider vocab",
    vocabulary: 15_633,
    embedDim: 128,
    hiddenDim: 256,
    parameters: 2_043_043,
    downloadBytes: 4 * MB,
    precision: "fp16",
    honestNote: "Only worth shipping if it beats Mini on held-out real data; width alone is not intelligence.",
  },
  {
    id: "max",
    label: "Kelik Max (optional download)",
    kind: "intent-classifier",
    bundled: false,
    optionalDownload: true,
    architecture: "subword+char embeddings -> mean pool -> two tanh layers -> softmax",
    vocabulary: 60_000,
    embedDim: 256,
    hiddenDim: 512,
    parameters: 15_700_000,
    downloadBytes: 32 * MB,
    precision: "fp16",
    honestNote: "Largest sensible intent head. Past this, extra size mostly memorises training phrasing.",
  },
  {
    id: "brain",
    label: "Kelik Brain (future, up to ~1 GB)",
    kind: "generative-brain",
    bundled: false,
    optionalDownload: true,
    architecture: "small transformer language model, int8-quantised, local inference",
    vocabulary: 32_000,
    embedDim: 2_048,
    hiddenDim: 5_632,
    parameters: 1_000_000_000,
    downloadBytes: 1_000 * MB,
    precision: "int8",
    honestNote: "Future tier only. A useful 1B model needs a large licence-clear training corpus and serious compute; Kelik does not claim to have trained one yet.",
  },
];

export function kelikModelTier(id: KelikModelTierId): KelikModelTier {
  const tier = KELIK_MODEL_TIERS.find((t) => t.id === id);
  if (!tier) throw new Error(`unknown Kelik model tier: ${id}`);
  return tier;
}

/** A published downloadable model. All fields must be real. */
export interface KelikModelManifest {
  tier: KelikModelTierId;
  version: string;
  url: string;
  bytes: number;
  sha256: string;
}

export interface KelikModelDownloadPlan {
  tier: KelikModelTierId;
  action: "use-bundled" | "download" | "not-published";
  /** Cache-relative path; the desktop app joins it to userData. */
  cacheRelativePath?: string;
  /** Download to this first, verify, then rename atomically. */
  partialRelativePath?: string;
  bytes?: number;
  sha256?: string;
  url?: string;
  /** Estimated minutes at the given connection speed. */
  estimatedMinutes?: number;
  message: string;
}

const MAX_DOWNLOAD_BYTES = 1_100 * MB;

export function validateKelikModelManifest(manifest: KelikModelManifest): string[] {
  const problems: string[] = [];
  const tier = KELIK_MODEL_TIERS.find((t) => t.id === manifest.tier);
  if (!tier) problems.push("unknown tier");
  if (tier?.bundled) problems.push("bundled tier needs no download manifest");
  if (!manifest.version.trim()) problems.push("version is empty");
  let url: URL | undefined;
  try {
    url = new URL(manifest.url);
  } catch {
    problems.push("url is not a valid URL");
  }
  if (url && url.protocol !== "https:") problems.push("url must be https");
  if (!Number.isSafeInteger(manifest.bytes) || manifest.bytes <= 0) problems.push("bytes must be a positive integer");
  if (manifest.bytes > MAX_DOWNLOAD_BYTES) problems.push("download exceeds the ~1 GB limit Zain approved");
  if (!/^[a-f0-9]{64}$/i.test(manifest.sha256)) problems.push("sha256 must be 64 hex characters");
  return problems;
}

/**
 * Decide what first run should do. Never downloads silently: the
 * desktop app shows this plan, the user taps Download, the file lands
 * as `.part`, its SHA-256 is checked, then it is renamed into place.
 * Any failure leaves bundled Mini working.
 */
export function planKelikModelDownload(
  tierId: KelikModelTierId,
  manifest?: KelikModelManifest,
  connectionMbps = 25,
): KelikModelDownloadPlan {
  const tier = kelikModelTier(tierId);
  if (tier.bundled) {
    return { tier: tierId, action: "use-bundled", message: "Kelik Mini is already inside the app. Nothing to download." };
  }
  if (!manifest || manifest.tier !== tierId || validateKelikModelManifest(manifest).length > 0) {
    return {
      tier: tierId,
      action: "not-published",
      message: `${tier.label} is designed but not published yet, so there is nothing honest to download. Kelik Mini keeps working.`,
    };
  }
  const cacheRelativePath = `models/kelik-${tierId}-${manifest.version}.bin`;
  const mbps = Math.max(1, connectionMbps);
  return {
    tier: tierId,
    action: "download",
    cacheRelativePath,
    partialRelativePath: `${cacheRelativePath}.part`,
    bytes: manifest.bytes,
    sha256: manifest.sha256.toLowerCase(),
    url: manifest.url,
    estimatedMinutes: Math.round(((manifest.bytes * 8) / (mbps * MB) / 60) * 100) / 100,
    message: `Download ${tier.label} (${Math.round(manifest.bytes / MB)} MB) once, verify it, then use it offline. Kelik Mini stays as the fallback.`,
  };
}
