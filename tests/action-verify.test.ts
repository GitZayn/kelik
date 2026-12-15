import { describe, expect, it } from "vitest";
import { cleanUserMessage, runVerified, verifyAction } from "../src/agent/action-verify.js";

describe("verifyAction — never fake done", () => {
  it("click verified only when page/DOM/state changes", () => {
    const before = { url: "https://google.com", domFingerprint: "a" };
    expect(verifyAction(before, { url: "https://accounts.google.com", domFingerprint: "b" }, { kind: "click", target: "Sign in" }).verified).toBe(true);
    const noChange = verifyAction(before, { ...before }, { kind: "click", target: "Sign in" });
    expect(noChange.verified).toBe(false);
    expect(noChange.userMessage).toContain("couldn't confirm");
    expect(noChange.userMessage).not.toContain("Clicked");
  });

  it("open/search/create/send need observable proof", () => {
    expect(verifyAction({}, { openWindows: ["Notepad"] }, { kind: "open", target: "Notepad" }).verified).toBe(true);
    expect(verifyAction({}, { openWindows: ["YouTube"] }, { kind: "open", target: "Facebook" }).verified).toBe(false);
    expect(verifyAction({}, { resultsCount: 8 }, { kind: "search", target: "Imran Khan" }).verified).toBe(true);
    expect(verifyAction({}, { resultsCount: 0 }, { kind: "search", target: "Imran Khan" }).verified).toBe(false);
    expect(verifyAction({}, { artifacts: ["site/index.html"] }, { kind: "create", target: "website", artifact: "site/index.html" }).verified).toBe(true);
    expect(verifyAction({}, { artifacts: [] }, { kind: "send", target: "message" }).verified).toBe(false);
  });

  it("mouse test needs visible cursor movement (Zain: cursor not seen)", () => {
    const before = { cursor: { x: 10, y: 10, visible: true } };
    expect(verifyAction(before, { cursor: { x: 600, y: 400, visible: true } }, { kind: "mouse-test" }).verified).toBe(true);
    expect(verifyAction(before, { cursor: { x: 600, y: 400, visible: false } }, { kind: "mouse-test" }).verified).toBe(false);
    expect(verifyAction(before, before, { kind: "mouse-test" }).verified).toBe(false);
  });

  it("strips internal model/provider/log details", () => {
    const cleaned = cleanUserMessage("Brain: groq openai/gpt-oss-120b. The model did not give a usable action, so I stopped. Last step: search_web. Ask me again.");
    expect(cleaned).not.toMatch(/groq|gpt-oss|Brain|search_web/i);
    expect(cleaned).toContain("Ask me again");
  });
});

describe("runVerified", () => {
  it("retries once by a different route, then succeeds honestly", async () => {
    let state = { url: "https://google.com", domFingerprint: "a" };
    let tries = 0;
    const result = await runVerified({
      expect: { kind: "click", target: "Sign in" },
      snapshot: () => state,
      attempt: () => { tries += 1; },
      retry: () => { tries += 1; state = { url: "https://accounts.google.com", domFingerprint: "b" }; },
    });
    expect(tries).toBe(2);
    expect(result.verified).toBe(true);
    expect(result.attempts).toBe(2);
  });

  it("failure after retry stays honest, logs evidence internally", async () => {
    const logs: unknown[] = [];
    const result = await runVerified({
      expect: { kind: "open", target: "Notepad" },
      snapshot: () => ({ openWindows: [] }),
      attempt: () => undefined,
      retry: () => undefined,
      log: (e) => logs.push(e),
    });
    expect(result.verified).toBe(false);
    expect(result.userMessage).toContain("couldn't confirm");
    expect(logs).toHaveLength(2);
  });
});
