import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { entityAnswer } from "../src/agent/web-answer.js";
describe("mobile message bar + PSL correction", () => {
  it("desktop bar compact icons, input room", () => {
    const s = readFileSync("src/agent/voice-interface.ts", "utf8");
    expect(s).toContain("#mic,#attachBtn,#cameraBtn{width:44px;height:44px");
    expect(s).toContain("#typeBox{flex:1 1 auto;min-width:72px}");
    expect(s).toContain("#micLabel{display:none}");
  });
  it("web bar compact icons, input room, PSL deterministic", () => {
    const s = readFileSync("../zarvik/site-v2/keep/agent.html", "utf8");
    expect(s).toContain("#attachBtn,#cameraBtn,#callBtn{flex:0 0 auto;width:44px;height:44px");
    expect(s).toContain(".bar textarea{flex:1 1 auto;min-width:72px");
    expect(s).toContain("entityAnswer(text)");
    expect(s).toContain("Pakistan Super League");
  });
  it("PSL Pakistan, correction, ambiguous acronym asks", () => {
    expect(entityAnswer("What is psl")).toContain("Pakistan Super League");
    expect(entityAnswer("Pakistan super league", "what is psl party")).toContain("You're right");
    expect(entityAnswer("What is XYZ")).toContain("can mean several");
  });
});
