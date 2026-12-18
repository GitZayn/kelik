import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const rec = require("../desktop/error-recovery.cjs");
const pc = require("../desktop/pc-terminal.cjs");

// Out-of-box batch 2026-12-18 (3-day training run 1): fresh
// prompts never told to Kelik. Problem statements missed the
// unknown-task gate (no hidden search, no learning), while
// joke/food asks passed it, and two diagnostic complaints
// classified as mutating ops.
describe("out-of-box problem tasks: gate + classify", () => {
  it("problem statements earn hidden search + learning", () => {
    for (const t of [
      "the screen keeps flickering every few seconds, sort it out",
      "printer says offline but it is switched on, get it working",
      "the taskbar disappeared, bring it back",
      "I have a meeting in 10 minutes and my camera is not working",
      "I need to send this contract but the PDF is too big for email",
      "my grandma cannot read the small text on screen, help her",
      "my second monitor is not detected, make it work",
      "my bluetooth headphones keep disconnecting, sort it",
    ]) expect(rec.isUnknownTaskRequest(t), t).toBe(true);
  });

  it("entertainment and food how-tos are not PC tasks", () => {
    for (const t of [
      "tell me a joke",
      "how do I make biryani",
      "how to cook rice",
      "what is the population of Lahore",
      "who won the match yesterday",
    ]) expect(rec.isUnknownTaskRequest(t), t).toBe(false);
    // Tech how-tos and tell-me with a tech object still task.
    expect(rec.isUnknownTaskRequest("how to turn off bluetooth")).toBe(true);
    expect(rec.isUnknownTaskRequest("how do I check my disk space")).toBe(true);
    expect(rec.isUnknownTaskRequest("tell me my disk space")).toBe(true);
  });

  it("diagnostic complaints never become mutating ops", () => {
    expect(pc.classifyPcTask("apps open very slowly after sleep, speed that up").op)
      .toBe("top-processes");
    expect(pc.classifyPcTask("find which program is eating all my memory right now").op)
      .toBe("top-processes");
    const copyComplaint = pc.classifyPcTask(
      "my files take forever to copy to USB, find the reason");
    expect(copyComplaint.op).toBe("unknown");
    expect(copyComplaint.dangerous).toBeFalsy();
  });

  it("explicit orders still classify as before", () => {
    expect(pc.classifyPcTask("open notepad").op).toBe("open-app");
    expect(pc.classifyPcTask("copy report.pdf from Documents to Desktop").op)
      .toBe("file-copy");
    expect(pc.classifyPcTask("format my D drive").op).toBe("refuse");
  });
});
