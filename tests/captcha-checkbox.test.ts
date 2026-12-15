import { describe, it, expect } from "vitest";
// @ts-ignore CJS desktop modules
import captchaMod from "../desktop/captcha.cjs";
// @ts-ignore CJS desktop modules
import stepMod from "../desktop/step-browser.cjs";

describe("captcha checkbox (Zain: user watches Kelik)", () => {
  it("script ticks simple checkbox, verifies, never puzzles", () => {
    const s = captchaMod.buildCaptchaScript();
    expect(s).toContain("not a robot");
    expect(s).toContain("puzzle: true");
    expect(s).toContain("aria-checked");
    expect(s).toContain("g-recaptcha-response");
    expect(s).not.toContain("console.log");
  });
  it("decision tries checkbox once, then asks user", () => {
    const snap = { url: "https://example.com", title: "Check",
      text: "verify you are human", elements: [],
      blockers: { captcha: true } };
    const first = stepMod.unexpectedScreenDecision(snap, {});
    expect(first.type).toBe("captcha");
    const second = stepMod.unexpectedScreenDecision(snap,
      { captchaTried: true, adWaits: 0 });
    expect(second.type).toBe("fail");
    expect(second.askUser).toBe(true);
    expect(second.message).toContain("puzzle");
  });
});
