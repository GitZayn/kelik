import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const wf = require("../desktop/workflow.cjs");
const guard = require("../desktop/guardrails.cjs");
const rec = require("../desktop/error-recovery.cjs");
const step = require("../desktop/step-browser.cjs");
const pc = require("../desktop/pc-terminal.cjs");
const execute = require("../desktop/execute.cjs");
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("final audit 2026-12-17", () => {
  it("workflow completion: ok alone is not proof; read-email is not approval", () => {
    expect(wf.classifyGate("open gmail and read email").gate).toBe("none");
    expect(wf.classifyGate("email bhejo ali ko").gate).toBe("approval");
    const del = wf.completionCondition("delete file x", {});
    expect(wf.verifyCondition(del, null, { ok: true }).verified).toBe(false);
    expect(wf.verifyCondition(del, null,
      { ok: true, verification: { verified: true, evidence: "gone" } }).verified).toBe(true);
    const open = wf.completionCondition("open google drive", { target: "https://drive.google.com/" });
    expect(wf.verifyCondition(open, null, { text: "google search" }).verified).toBe(false);
    expect(wf.verifyCondition(open, null, { url: "https://drive.google.com/" }).verified).toBe(true);
  });

  it("recovery never searches/retries around approval or user-step gates", async () => {
    let attempts = 0, searches = 0;
    const r = await rec.recover({ request: "delete karo file notes",
      plan: { kind: "pc-terminal" }, firstResult: { ok: false, message: "needs permission" },
      attempt: async () => { attempts++; return { ok: true }; },
      search: async () => { searches++; return { answer: "x".repeat(60) }; } });
    expect(r.hardStop).toBe(true);
    expect(attempts).toBe(0);
    expect(searches).toBe(0);
    expect(r.workflow.condition.id).toBe("deleted-verified");
  });

  it("guardrails: co.uk domains, exact-draft fingerprint, pc-terminal delete", async () => {
    expect(guard.registrable("evil.co.uk")).toBe("evil.co.uk");
    expect(guard.checkDomain({ url: "https://evil.co.uk/login", expectedHost: "bank.co.uk" }).allowed).toBe(false);
    expect(execute.sameSiteHost("https://evil.co.uk/", "https://bank.co.uk/")).toBe(false);
    expect(execute.sameSiteHost("https://mail.google.com/", "https://accounts.google.com/")).toBe(true);
    const a = { kind: "send-email", recipient: "a@b.c", body: "hello" };
    const token = guard.issueApproval(a);
    expect(guard.consumeApproval(token, { ...a, body: "changed" })).toBe(false);
    const gate = await guard.guardAction(
      { kind: "pc-terminal", request: "meri file delete karo", approved: true }, {});
    expect(gate.allowed).toBe(false);
    expect(gate.needsPermission).toBe(true);
  });

  it("named sites: google drive/calendar, gitlab, npm; email strip in bridge", () => {
    expect(execute.namedSiteFromRequest("open google drive")).toContain("drive.google.com");
    expect(execute.namedSiteFromRequest("open google calendar")).toContain("calendar.google.com");
    expect(execute.namedSiteFromRequest("open gitlab")).toContain("gitlab.com");
    expect(execute.namedSiteFromRequest("open canva in chrome")).toContain("canva.com");
    expect(execute.namedSiteFromRequest("open vercel in chrome")).toContain("vercel.com");
    expect(read("../desktop/extension-bridge.cjs")).toContain("useOpenedTab");
  });

  it("terminal: chrome sites hand off to browser, never terminal-launch", async () => {
    expect(pc.classifyPcTask("open canva in chrome").op).toBe("open-website");
    const r = await pc.runPcTask("open vercel in chrome", { platform: "win32" });
    expect(r.handoff).toBe("open-website");
    expect(r.url).toContain("vercel.com");
  });

  it("click verify: no baseline is not a verified change; paused player not playing", async () => {
    expect(step.screenChanged(null, { url: "https://x.com", title: "x" })).toBe(false);
    const adapter = { settleMs: 1,
      snapshot: async () => ({ url: "https://www.youtube.com/watch?v=x",
        title: "Song - YouTube", text: "Song",
        elements: [{ id: "e1", role: "button", name: "Pause" },
          { id: "e2", role: "button", name: "Play" }],
        video: { paused: true, muted: false } }),
      clickElement: async () => ({ clicked: true, verified: true }),
      clickLabel: async () => ({ clicked: true, verified: true }) };
    const r = await step.skipAdStepByStep(adapter);
    expect(r.ok).toBe(false);
  });

  it("extension: per-task stop, parallel dispatch, opened-tab, hold timer, version", () => {
    const bg = read("../extension/background.js");
    expect(bg).toContain('command.type === "cancel-task"');
    expect(bg).toContain("cancelledTasks");
    expect(bg).toContain("taskChains");
    expect(bg).toContain("useOpenedTab");
    expect(bg).toContain("holdMs = 10000");
    expect(read("../extension/content.js")).toContain('"stop-task"');
    expect(JSON.parse(read("../extension/manifest.json")).version).toBe("1.6.13");
    expect(read("../desktop/extension-bridge.cjs")).toContain('"1.6.13"');
  });

  it("max-3: persistent retry and decision-loop caps in code", () => {
    const s = read("../desktop/step-browser.cjs");
    expect(s).toContain("attempt <= 3");
    expect(s).not.toContain("retries > 8");
    expect(s).toContain("Math.min(60, Math.max(1, opts.maxSteps || 18))");
    expect(read("../desktop/error-recovery.cjs")).toContain("MAX_RECOVERY_STRATEGIES = 8");
  });
});
