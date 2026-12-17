import { describe, it, expect } from "vitest";
import { routeDecision } from "../src/agent/decision-router.js";
import { parseVoiceIntent, parseWindowsSearchQuery } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import execute from "../desktop/execute.cjs";
// @ts-expect-error plain CJS desktop module
import errorRecovery from "../desktop/error-recovery.cjs";
// @ts-expect-error plain CJS desktop module
import learnedSolutions from "../desktop/learned-solutions.cjs";

// Zain PC 2026-12-18 screenshot: "Find how to check my
// Windows battery health report, do it on my PC, and tell me
// the battery capacity" — Kelik typed the whole query into
// the Windows taskbar search bar and stuck there. Backend
// search stays hidden, the terminal executes, the method is
// learned and reused without searching again.
const PROMPT = "Find how to check my Windows battery health report, do it on my PC, and tell me the battery capacity";

function mockExec(handler: (file: string, args: string[]) => { ok: boolean; stdout?: string }) {
  const ran: string[] = [];
  const execFile = (file: string, args: string[], _o: unknown,
    cb: (e: Error | null, stdout: string, stderr: string) => void) => {
    ran.push(`${file} ${args.join(" ")}`);
    const r = handler(file, args);
    cb(r.ok ? null : new Error("mock fail"), r.stdout || "", "");
    return {};
  };
  return { ran, execFile };
}
const WMI_OK = (file: string) =>
  file === "powershell.exe" ? { ok: true, stdout: "50000|42000|87\n" } : { ok: false };

describe("battery health hidden-search terminal (Zain PC)", () => {
  it("exact prompt routes pc-terminal, never windows-search", () => {
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
    expect(parseWindowsSearchQuery(PROMPT)).toBeNull();
    const plan = parseVoiceIntent(PROMPT);
    expect(plan.kind).toBe("pc-terminal");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("battery-health");
    expect(pcTerminal.classifyPcTask("meri battery ki health batao").op).toBe("battery-health");
    expect(pcTerminal.classifyPcTask("battery kya hai").op).toBe("unknown");
    // Explicit Windows search still works for apps.
    expect(parseVoiceIntent("search paint in search bar").kind).toBe("windows-search");
  });

  it("hidden backend search learns how, terminal executes, capacity answered", async () => {
    const queries: string[] = [];
    const { ran, execFile } = mockExec(WMI_OK);
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile,
      webSearch: async (q: string) => {
        queries.push(q);
        return { ok: true, answer: "Run powercfg /batteryreport and read Design Capacity and Full Charge Capacity." };
      },
    });
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("powercfg");
    expect(r.ok).toBe(true);
    expect(r.op).toBe("battery-health");
    expect(r.message).toContain("84%");
    expect(r.message).toContain("50.0 Wh");
    expect(r.message).toContain("42.0 Wh");
    expect(r.message).toContain("87%");
    expect(r.learnedMethod).toContain("powercfg /batteryreport");
    expect(r.verification.verified).toBe(true);
    expect(ran.join(" ")).toContain("BatteryStaticData");
    expect(ran.join(" ")).not.toMatch(/SendKeys|keybd_event/);
  });

  it("second run reuses learned method, no search again", async () => {
    const library = learnedSolutions.createLibrary({ store: learnedSolutions.memoryStore() });
    const plan = { kind: "pc-terminal", request: PROMPT, target: PROMPT };
    const saved = library.saveVerified({
      request: PROMPT, plan, verified: true,
      method: "powercfg /batteryreport: read Design Capacity and Full Charge Capacity, health = full / design",
      proof: "design 50000 mWh full 42000 mWh health 84%",
    });
    expect(saved.saved).toBe(true);
    const hit = errorRecovery.lookupBeforeTask({ request: PROMPT, plan, library });
    expect(hit).toBeTruthy();
    expect(hit.plan.kind).toBe("pc-terminal");
    let searches = 0;
    const { execFile } = mockExec(WMI_OK);
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile, recoveryHint: hit.plan.recoveryHint,
      webSearch: async () => { searches++; return { ok: true, answer: "powercfg /batteryreport" }; },
    });
    expect(searches).toBe(0);
    expect(r.ok).toBe(true);
    expect(r.usedLearned).toBe(true);
    expect(r.message).toContain("84%");
  });

  it("windows-search plan carrying battery reroutes to terminal, nothing typed", async () => {
    const { ran, execFile } = mockExec(WMI_OK);
    const r = await execute.executePlan(
      { kind: "windows-search", request: PROMPT, target: "how to check my battery health report" },
      { platform: "win32", execFile, home: "/tmp",
        webSearch: async () => ({ ok: true, answer: "powercfg /batteryreport gives Design Capacity and Full Charge Capacity" }) });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("84%");
    expect(r.learnedMethod).toContain("powercfg");
    expect(ran.join(" ")).not.toMatch(/SendKeys|keybd_event/);
  });

  it("powercfg report fallback parses design/full capacity", () => {
    const html = "<td>Design Capacity</td><td>51,000 mWh</td><td>Full Charge Capacity</td><td>45,900 mWh</td>";
    const b = pcTerminal.parseBatteryReport(html);
    expect(b).toEqual({ designMwh: 51000, fullMwh: 45900, chargePercent: null });
    expect(pcTerminal.batteryMessage(b, false)).toContain("90%");
    expect(pcTerminal.learnedHintOp("use powercfg /batteryreport")).toBe("battery-health");
    expect(pcTerminal.learnedHintOp("run format c: /y")).toBeNull();
  });

  it("no battery is honest, no invented capacity", async () => {
    const { execFile } = mockExec(() => ({ ok: false }));
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile,
      webSearch: async () => ({ ok: true, answer: "powercfg /batteryreport" }),
    });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/could not read a battery/);
    expect(r.message).not.toMatch(/\d+%/);
  });
});
