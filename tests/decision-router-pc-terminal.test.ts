import { describe, it, expect } from "vitest";
import { routeDecision } from "../src/agent/decision-router.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import errorRecovery from "../desktop/error-recovery.cjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CASES: [string, string][] = [
  // chat
  ["transfer learning kya hai", "chat"],
  ["what is photosynthesis", "chat"],
  ["kaise ho", "chat"],
  ["clients chahiye plan banao", "chat"],
  ["chrome slow kyun hai", "chat"],
  // kelik browser
  ["youtube par pasoori chalao", "kelik-browser"],
  ["gaana badlo", "kelik-browser"],
  ["next song chalao", "kelik-browser"],
  ["google karo driving lessons prices", "kelik-browser"],
  ["subscribe karo", "kelik-browser"],
  ["unsubscribe karo", "kelik-browser"],
  // chrome
  ["gmail kholo", "chrome"],
  ["mere chrome pe form fill karo", "chrome"],
  ["google mein login karo", "chrome"],
  ["is tab mein subscribe karo", "chrome"],
  ["chrome kholo", "chrome"],
  ["facebook post karo", "chrome"],
  // pc terminal
  ["meri purani tasveeren dhundo", "pc-terminal"],
  ["downloads mein files dikhao", "pc-terminal"],
  ["disk space kitna hai", "pc-terminal"],
  ["computer slow hai ram check karo", "pc-terminal"],
  ["notepad kholo", "pc-terminal"],
  ["settings kholo", "pc-terminal"],
  ["konse program chal rahe hain", "pc-terminal"],
  ["calculator band karo", "pc-terminal"],
  // pc mouse
  ["desktop par icon click karo", "pc-mouse"],
  // website build
  ["London mein premium gym ki website banao, home classes trainers pricing contact pages hon", "website-build"],
  ["bakery ki website bana do", "website-build"],
  // robot / game
  ["hath hilao", "robot"],
  ["robot dance karo", "robot"],
  ["2048 game khelo", "game"],
  ["words of wonders khelo", "game"],
];

describe("decision routing", () => {
  it.each(CASES)("%s -> %s", (text, surface) => {
    expect(routeDecision(text).surface).toBe(surface);
  });
  it("accuracy on the regression set is reported", () => {
    const ok = CASES.filter(([t, s]) => routeDecision(t).surface === s).length;
    expect(ok / CASES.length).toBeGreaterThanOrEqual(0.95);
  });
  it("bare kholo asks instead of guessing", () => {
    const d = routeDecision("kholo");
    expect(d.ask).toBe(true);
  });
  it("plan carries the route stamp", () => {
    const plan = parseVoiceIntent("disk space kitna hai");
    expect(plan.route?.surface).toBe("pc-terminal");
    expect(plan.kind).toBe("pc-terminal");
  });
});

describe("pc terminal", () => {
  it("disk info runs and emits visible terminal events", async () => {
    const r = await pcTerminal.runPcTask("disk space kitna hai");
    expect(r.ok).toBe(true);
    const events = pcTerminal.terminalEvents(0).filter((e: any) => e.id === r.terminalId);
    expect(events[0].type).toBe("start");
    expect(events.some((e: any) => e.type === "output")).toBe(true);
    expect(events[events.length - 1].type).toBe("done");
  });
  it("system info answers plainly", async () => {
    const r = await pcTerminal.runPcTask("ram kitni hai");
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/RAM/);
  });
  it("dangerous delete asks permission, runs nothing", async () => {
    const r = await pcTerminal.runPcTask("meri file delete karo");
    expect(r.needsPermission).toBe(true);
    expect(r.ok).toBe(false);
  });
  it("password/registry refused", async () => {
    expect((await pcTerminal.runPcTask("mera password dhundo")).ok).toBe(false);
    expect((await pcTerminal.runPcTask("registry kholo")).ok).toBe(false);
  });
  it("find files in a temp home", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-home-"));
    fs.mkdirSync(path.join(home, "Pictures"));
    fs.writeFileSync(path.join(home, "Pictures", "a.jpg"), "x");
    const r = await pcTerminal.runPcTask("tasveeren dhundo", { home });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("a.jpg");
  });
});

describe("error recovery", () => {
  it("retries varied, searches hidden, learns the fix", async () => {
    const learnedFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kelik-learn-")), "learned.json");
    let calls = 0;
    const out = await errorRecovery.recover({
      request: "youtube par pasoori chalao",
      plan: { kind: "play-song" },
      firstResult: { ok: false, message: "Error: element not found xyz123" },
      learnedFile,
      search: async () => ({ answer: "click the search icon first" }),
      attempt: async () => (++calls >= 2 ? { ok: true, message: "Playing" } : { ok: false, message: "still no" }),
    });
    expect(out.recovered).toBe(true);
    expect(out.result.ok).toBe(true);
    expect(fs.existsSync(learnedFile)).toBe(true);
    expect(out.progress.join(" ")).not.toMatch(/xyz123|Error:/);
  });
  it("hard stop: permission/captcha never retried", async () => {
    let calls = 0;
    const out = await errorRecovery.recover({
      request: "form submit karo",
      plan: { kind: "fill-form" },
      firstResult: { ok: false, message: "captcha puzzle hai", needsPermission: true },
      attempt: async () => { calls++; return { ok: true }; },
    });
    expect(out.hardStop).toBe(true);
    expect(calls).toBe(0);
  });
  it("give-up message is plain, no raw error", async () => {
    const out = await errorRecovery.recover({
      request: "kuch karo",
      plan: { kind: "mouse" },
      firstResult: { ok: false, message: "TypeError: Cannot read properties of undefined at foo.js:123" },
      search: async () => ({ answer: "try again" }),
      attempt: async () => ({ ok: false, message: "TypeError: boom" }),
    });
    expect(out.result.ok).toBe(false);
    expect(out.result.message).not.toMatch(/TypeError|foo\.js/);
  });
});
