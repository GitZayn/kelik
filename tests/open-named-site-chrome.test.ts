import { describe, expect, it } from "vitest";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

// Zain PC 3.20.69: "open vercel in chrome" only Googled vercel.
describe("open named site in Chrome", () => {
  it.each([
    ["open vercel in chrome", "https://vercel.com"],
    ["open youtube in chrome", "https://www.youtube.com"],
    ["open github in chrome", "https://github.com"],
    ["vercel kholo chrome mein", "https://vercel.com"],
  ])("%s opens the site itself", (cmd, url) => {
    const plan = parseVoiceIntent(cmd);
    expect(plan.kind).toBe("open-website");
    expect(plan.target).toBe(url);
    expect(plan.destination).toBe("chrome");
    expect(plan.summary.length).toBeLessThan(60);
  });
});
