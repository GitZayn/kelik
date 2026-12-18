import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import {
  parseVoiceIntent, parseLibraryCommand, planFromMini,
  isEverydayCommand, isExplicitActionCommand, voiceInterfaceHtml,
} from "../src/agent/voice-interface.js";
import { routeDecision } from "../src/agent/decision-router.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs") as {
  executePlan: (
    plan: { kind: string; request: string; target?: string },
    deps: Record<string, unknown>,
  ) => Promise<{ ok: boolean; message: string }>;
};
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("Library kholo opens Kelik's in-app tab, never Chrome/a site", () => {
  it("exact Zain screenshot phrase -> kind library, chat route, brain bypass", () => {
    const plan = parseVoiceIntent("Library kholo");
    expect(plan.kind).toBe("library");
    expect(plan.target).toBe("library");
    expect(plan.scope).toBeUndefined();
    expect(plan.destination).toBeUndefined();
    expect(plan.summary).toMatch(/Opening Library/);
    expect(plan.route?.surface).toBe("chat");
    expect(isEverydayCommand("Library kholo")).toBe(true);
    expect(isExplicitActionCommand("Library kholo")).toBe(true);
    expect(routeDecision("Library kholo").surface).toBe("chat");
  });

  it("variants open the same in-app tab (EN + Roman Urdu + Mini)", () => {
    for (const phrase of [
      "open library", "library open karo", "meri library kholo",
      "library tab kholo", "Library", "library mein tasveerein dikhao",
      "show my library", "tasveeron ki library kholo",
    ]) {
      expect(parseVoiceIntent(phrase).kind, phrase).toBe("library");
    }
    expect(planFromMini("Library kholo", "open_app", { app: "library" })?.kind).toBe("library");
  });

  it("external/question/negated library asks are not hijacked", () => {
    for (const phrase of [
      "Library kholo Chrome mein", "public library kholo",
      "library ki website kholo", "school library kholo",
      "library kya hai", "how to open library", "library mat kholo",
    ]) {
      expect(parseLibraryCommand(phrase), phrase).toBeNull();
      expect(parseVoiceIntent(phrase).kind, phrase).not.toBe("library");
    }
  });

  it("chat page opens the gallery itself from the library plan", () => {
    const html = voiceInterfaceHtml("3.20.71");
    expect(html).toContain('data.plan.kind==="library"');
    expect(html).toContain("window.kelikOpenLibrary()");
    expect(html).toContain('statusEl.textContent="Library is open."');
    expect(html).toContain('id="kelikLibrary"');
    // desktop bundle copy stays in sync with the source page
    expect(read("desktop/voice-interface.js")).toContain('data.plan.kind==="library"');
  });

  it("executor gate: legacy open-app library never launches Chrome/terminal", async () => {
    const opened: string[] = [];
    const ran: string[] = [];
    const deps = {
      platform: "win32", chromeGuard: {}, stepSettleMs: 0,
      openExternal: async (url: string) => { opened.push(url); },
      execFile: (file: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
        ran.push(`${file} ${args.join(" ")}`);
        cb(null, "done-output", "");
      },
      spawn: () => { ran.push("spawn"); throw new Error("must not spawn"); },
      showMessage: () => {}, trashItem: async () => {},
    };
    const legacy = await executePlan(
      { kind: "open-app", request: "Library kholo", target: "library" }, deps);
    expect(legacy.ok).toBe(true);
    expect(legacy.message).toMatch(/Library — your sent and received images/);
    const direct = await executePlan(
      { kind: "library", request: "Library kholo", target: "library" }, deps);
    expect(direct.ok).toBe(true);
    expect(opened).toEqual([]);
    expect(ran).toEqual([]);
  });
});
