import { describe, expect, it } from "vitest";
import {
  KELIK_MODEL_TIERS,
  kelikModelTier,
  planKelikModelDownload,
  validateKelikModelManifest,
} from "../src/agent/model-tiers.js";

describe("Kelik model tiers", () => {
  it("mini is bundled; larger tiers are optional downloads, never installer bloat", () => {
    expect(kelikModelTier("mini").bundled).toBe(true);
    for (const tier of KELIK_MODEL_TIERS.filter((t) => t.id !== "mini")) {
      expect(tier.bundled).toBe(false);
      expect(tier.optionalDownload).toBe(true);
    }
    expect(kelikModelTier("brain").downloadBytes).toBeLessThanOrEqual(1_100_000_000);
    expect(kelikModelTier("brain").kind).toBe("generative-brain");
  });

  it("unpublished tiers honestly say so instead of inventing a URL", () => {
    const plan = planKelikModelDownload("plus");
    expect(plan.action).toBe("not-published");
    expect(plan.url).toBeUndefined();
    expect(plan.message).toContain("Kelik Mini keeps working");
  });

  it("a real manifest becomes a verified, resumable first-run download plan", () => {
    const manifest = {
      tier: "plus" as const,
      version: "1.0.0",
      url: "https://example.com/kelik-plus-1.0.0.bin",
      bytes: 8_000_000,
      sha256: "a".repeat(64),
    };
    expect(validateKelikModelManifest(manifest)).toEqual([]);
    const plan = planKelikModelDownload("plus", manifest, 25);
    expect(plan.action).toBe("download");
    expect(plan.cacheRelativePath).toBe("models/kelik-plus-1.0.0.bin");
    expect(plan.partialRelativePath).toBe("models/kelik-plus-1.0.0.bin.part");
    expect(plan.estimatedMinutes).toBeGreaterThan(0);
  });

  it("rejects insecure, oversized or unverifiable manifests", () => {
    const base = { tier: "max" as const, version: "1.0.0", bytes: 10, sha256: "b".repeat(64) };
    expect(validateKelikModelManifest({ ...base, url: "http://example.com/x.bin" })).toContain("url must be https");
    expect(validateKelikModelManifest({ ...base, url: "https://example.com/x.bin", bytes: 2_000_000_000 }))
      .toContain("download exceeds the ~1 GB limit Zain approved");
    expect(validateKelikModelManifest({ ...base, url: "https://example.com/x.bin", sha256: "nope" }))
      .toContain("sha256 must be 64 hex characters");
  });
});
