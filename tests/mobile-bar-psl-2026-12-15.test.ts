import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { entityAnswer } from "../src/agent/web-answer.js";
describe("mobile message bar + PSL correction", () => {
  it("desktop bar compact icons, input room", () => {
    const s = readFileSync("src/agent/voice-interface.ts", "utf8");
    expect(s).toContain("#mic,#attachBtn,#cameraBtn{width:44px;height:44px");
    expect(s).toContain("#typeBox{flex:1 1 auto;min-width:72px}");
    expect(s).toContain("#micLabel{display:none}");
  });
  it("web bar compact icons, input room, PSL deterministic", () => {
    if (!existsSync("../zarvik/site-v2/keep/agent.html")) return; // sibling absent in CI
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
import { ambiguousNameQuestion, cleanWebQuery } from "../src/agent/web-answer.js";
describe("whoi typo + search follow-up", () => {
  it("whoi is Zain or asks which", () => {
    expect(ambiguousNameQuestion("Whoi is Zain or")).toContain("Which Zain");
  });
  it("strip on internet suffix", () => {
    expect(cleanWebQuery("who is imran khan search on internet")).not.toContain("on internet");
  });
  it("web/worker search follow-up refers previous", () => {
    const worker = readFileSync("cloud/accounts/src/index.js", "utf8");
    expect(worker).toContain("return lastUser.content");
    expect(worker).toContain("whoi|who is");
    if (!existsSync("../zarvik/site-v2/keep/agent.html")) return; // sibling absent in CI
    const web = readFileSync("../zarvik/site-v2/keep/agent.html", "utf8");
    expect(web).toContain("ambiguousAnswer(text)");
    expect(web).toContain("chatText=prev.content");
  });
});
