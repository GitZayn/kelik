import { describe, expect, it } from "vitest";
import { parseVoiceIntent, planFromMini } from "../src/agent/voice-interface.js";
describe("feelings never action", () => {
  it.each(["love you","I love you","miss you yar","tumse pyar hai","dil udaas hai"])("%s conversation only", (t) => {
    expect(parseVoiceIntent(t).kind).toBe("conversation");
    expect(planFromMini(t, "mouse_control", {})?.kind).toBe("conversation");
  });
  it("explicit action still works", () => {
    expect(parseVoiceIntent("open vercel and click kelik project").kind).not.toBe("conversation");
  });
});
