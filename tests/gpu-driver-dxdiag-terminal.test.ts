import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { routeDecision } from "../src/agent/decision-router.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import execute from "../desktop/execute.cjs";

// Zain PC 2026-12-17: "Mere PC par konsa graphics card hai aur
// uska driver kitna purana hai, batao" — Kelik searched dxdiag
// in the Windows search bar and stopped. Backend search stays
// hidden; the learned dxdiag-class command executes in the
// terminal and the answer comes from the system.
const PROMPT = "Mere PC par konsa graphics card hai aur uska driver kitna purana hai, batao";
const NOW = Date.parse("2026-12-17T12:00:00Z");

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

describe("gpu/driver dxdiag terminal (Zain PC)", () => {
  it("exact prompt routes pc-terminal, never windows-search", () => {
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
    const plan = parseVoiceIntent(PROMPT);
    expect(plan.kind).toBe("pc-terminal");
    expect(plan.kind).not.toBe("windows-search");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("gpu-info");
    expect(pcTerminal.classifyPcTask("dxdiag chalao").op).toBe("gpu-info");
  });

  it("executes Win32_VideoController in terminal and answers card + driver age", async () => {
    const { ran, execFile } = mockExec(() => ({
      ok: true,
      stdout: "NVIDIA GeForce GTX 1650|31.0.15.3623|2024-01-15\nIntel UHD Graphics 630|31.0.101.2121|2023-06-01\n",
    }));
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile, now: NOW });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("NVIDIA GeForce GTX 1650");
    expect(r.message).toContain("31.0.15.3623");
    expect(r.message).toMatch(/2024-01-15.*purana/);
    expect(r.message).toContain("Intel UHD Graphics 630");
    expect(r.verification.verified).toBe(true);
    expect(ran.join(" ")).toContain("Win32_VideoController");
    expect(ran.join(" ")).not.toMatch(/SendKeys|keybd_event/);
  });

  it("varied recovery: PowerShell fails -> dxdiag report parsed", async () => {
    const { ran, execFile } = mockExec((file, args) => {
      if (file === "dxdiag.exe") {
        fs.writeFileSync(args[2],
          "Display Devices\n---------------\n      Card name: AMD Radeon RX 580\n  Driver Version: 31.0.21921.1000\n Driver Date/Size: 3/14/2025 12:00:00 AM, 123456 bytes\n");
        return { ok: true };
      }
      return { ok: false };
    });
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile, now: NOW });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("AMD Radeon RX 580");
    expect(r.message).toMatch(/2025-03-14.*purana/);
    expect(r.verification.evidence).toContain("dxdiag");
    expect(ran.some((c) => c.startsWith("dxdiag.exe"))).toBe(true);
  });

  it("search-then-execute: hidden backend hint dxdiag executes, arbitrary hint never runs", async () => {
    expect(pcTerminal.learnedHintOp("Press Win+R, type dxdiag, open Display tab")).toBe("gpu-info");
    expect(pcTerminal.learnedHintOp("run format c: /y to fix it")).toBeNull();
    const { execFile } = mockExec(() => ({ ok: true, stdout: "NVIDIA GeForce GTX 1650|31.0.15.3623|2024-01-15\n" }));
    const r = await pcTerminal.runPcTask("ye wala kaam kar do", {
      platform: "win32", execFile, now: NOW,
      recoveryHint: "How to check: run dxdiag and read the Display tab driver date",
    });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("NVIDIA GeForce GTX 1650");
  });

  it("windows-search plan carrying dxdiag is rerouted to terminal, nothing typed in search bar", async () => {
    const { ran, execFile } = mockExec(() => ({
      ok: true, stdout: "NVIDIA GeForce GTX 1650|31.0.15.3623|2024-01-15\n",
    }));
    const r = await execute.executePlan(
      { kind: "windows-search", request: PROMPT, target: "dxdiag" },
      { platform: "win32", execFile });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("NVIDIA GeForce GTX 1650");
    expect(ran.join(" ")).toContain("Win32_VideoController");
    expect(ran.join(" ")).not.toMatch(/SendKeys|keybd_event|Windows search/);
  });
});
