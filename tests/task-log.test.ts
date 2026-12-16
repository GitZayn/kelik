import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appendTaskLog, buildTaskEvent, readTaskLog, reportTaskCentral,
  sanitizeSteps, targetHost, taskReason,
} from "../src/agent/task-log.js";

describe("task outcome/step logging", () => {
  it("logs a successful browser task with verified steps, host only", () => {
    const e = buildTaskEvent({
      kind: "play-song", surface: "chrome",
      target: "https://www.youtube.com/watch?v=secret123",
      result: { ok: true, message: "Playing Pasoori", steps: [
        { action: "open", ok: true }, { action: "type", ok: true, target: "search box" },
        { action: "verify", ok: true, detail: "video playing" }] },
      durationMs: 4200, appVersion: "3.20.59", platform: "win32",
    });
    expect(e.ok).toBe(true);
    expect(e.reason).toBe("done");
    expect(e.host).toBe("youtube.com");
    expect(e.steps).toHaveLength(3);
    expect(JSON.stringify(e)).not.toContain("secret123");
  });

  it("logs a logic failure with the step it died on and a reason", () => {
    const e = buildTaskEvent({
      kind: "fill-form", surface: "kelik-browser", target: "facebook.com",
      result: { ok: false, message: "Unknown Kelik command: fill-form",
        steps: [{ action: "open", ok: true }, { action: "fill", ok: false, detail: "email box not found" }] },
    });
    expect(e.ok).toBe(false);
    expect(e.reason).toBe("not-found");
    expect(e.steps[1]).toMatchObject({ action: "fill", ok: false });
  });

  it("never logs emails, passwords, tokens or typed text", () => {
    const e = buildTaskEvent({
      kind: "fill-form", surface: "chrome", target: "https://facebook.com/login?next=/x",
      result: { ok: false, message: "login misterali164@gmail.com password=hunter2 Bearer abc.def-123",
        steps: [{ action: "type", ok: false, detail: "typed misterali164@gmail.com" }] },
    });
    const raw = JSON.stringify(e);
    expect(raw).not.toContain("misterali164");
    expect(raw).not.toContain("hunter2");
    expect(raw).not.toContain("abc.def");
    expect(e.host).toBe("facebook.com");
    expect(e.reason).toBe("secure-card");
  });

  it("classifies pairing, captcha, unverified and ask-user stops", () => {
    expect(taskReason({ ok: false, pairingCard: true, message: "pair extension" })).toBe("pairing");
    expect(taskReason({ ok: false, message: "captcha picture puzzle" })).toBe("captcha");
    expect(taskReason({ ok: false, message: "couldn't confirm results loaded" })).toBe("unverified");
    expect(taskReason({ ok: false, askUser: true, message: "which one?" })).toBe("ask-user");
    expect(taskReason({ ok: true })).toBe("done");
  });

  it("a bare failure still names an outcome step; narration is fallback", () => {
    const bare = buildTaskEvent({ kind: "play-song", result: { ok: false, message: "couldn't open YouTube" } });
    expect(bare.steps.at(-1)).toMatchObject({ action: "outcome", ok: false });
    const narrated = buildTaskEvent({
      kind: "search-web", result: { ok: true },
      narratedSteps: ["Opening Google.", "Typing the search."],
    });
    expect(narrated.steps).toHaveLength(2);
    expect(sanitizeSteps("nope")).toEqual([]);
    expect(targetHost("not a url")).toBe("");
  });

  it("appends and reads back the local log file", () => {
    const file = join(mkdtempSync(join(tmpdir(), "kelik-tasks-")), "kelik-tasks.log");
    appendTaskLog(file, buildTaskEvent({ kind: "open-website", result: { ok: true } }));
    appendTaskLog(file, buildTaskEvent({ kind: "play-song", result: { ok: false, message: "timeout" } }));
    const rows = readTaskLog(file);
    expect(rows.map((r) => [r.kind, r.ok, r.reason])).toEqual([
      ["open-website", true, "done"], ["play-song", false, "timeout"]]);
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(2);
  });

  it("central copy is consent-gated: no consent or no token sends nothing", async () => {
    const e = buildTaskEvent({ kind: "play-song", result: { ok: true } });
    expect(await reportTaskCentral([e], "token", false)).toBe(false);
    expect(await reportTaskCentral([e], "", true)).toBe(false);
    expect(await reportTaskCentral([], "token", true)).toBe(false);
  });
});
