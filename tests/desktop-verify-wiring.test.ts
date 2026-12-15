import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const requireHere = createRequire(import.meta.url);
const { executePlan } = requireHere("../desktop/execute.cjs") as {
  executePlan: (plan: any, deps: any) => Promise<{ ok: boolean; message: string; verification?: any }>;
};

describe("Phase 3 verify wiring in desktop executePlan", () => {
  it("downgrades an open claim when the page does not change, with NO retry (one open only)", async () => {
    let opens = 0;
    const r = await executePlan(
      { kind: "open-website", request: "open youtube.com", target: "youtube.com" },
      { openExternal: async () => { opens++; }, verifyDelayMs: 0,
        actionSnapshot: async () => ({ url: "https://www.google.com/", title: "Google" }) },
    );
    expect(opens).toBe(1); // retry was a second Chrome launch (3.20.51 bug)
    expect(r.ok).toBe(false);
    expect(r.message).toContain("couldn't confirm");
    expect(r.verification.verified).toBe(false);
  });
  it("keeps a verified open claim and cleans internal wording", async () => {
    let url = "https://www.google.com/";
    const r = await executePlan(
      { kind: "open-website", request: "open youtube.com", target: "youtube.com" },
      { openExternal: async (u: string) => { url = u; }, verifyDelayMs: 0,
        actionSnapshot: async () => ({ url, title: "YouTube" }) },
    );
    expect(r.ok).toBe(true);
    expect(r.verification.verified).toBe(true);
    expect(r.message).not.toMatch(/groq|Brain:/i);
  });
  it("click claim with unchanged page is not claimed done", async () => {
    const r = await executePlan(
      { kind: "mouse", request: "click sign in button", target: "sign in" },
      { platform: "linux", verifyDelayMs: 0,
        browserPage: { ensureOpen: async () => ({ open: true, url: "https://www.google.com/" }),
          clickText: async () => ({ clicked: true, verified: false, found: true }),
          snapshot: async () => ({ url: "https://www.google.com/", title: "Google", domFingerprint: "same" }) } },
    );
    expect(r.ok).toBe(false);
    expect(r.message).toContain("couldn't confirm");
  });
});
