import { describe, it, expect } from "vitest";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import skills from "../desktop/skills.cjs";
import { routeDecision } from "../src/agent/decision-router";
import { parseVoiceIntent } from "../src/agent/voice-interface";

// Zain PC 3.20.77 screenshot, prompt never given before:
// "Check which apps on my PC start automatically, check
// online which ones are safe to turn off" — Kelik listed
// RUNNING programs (ApplicationFrameHost, chrome, Kelik…),
// never did the online half, and saved a skill on the
// wrong/partial task. Now: read-only Win32_StartupCommand
// list (startup, not running), per-app keep / usually-safe /
// check-first advice, online half via hidden backend search
// (generic query, app names never leave the PC), search
// failure = partial (skill gate refuses partial saves).
const PROMPT =
  "Check which apps on my PC start automatically, check online which ones are safe to turn off";

// Simulated Windows startup output (real Windows layer is
// mocked here; Zain PC proof after the 78 installer).
const STARTUP = [
  "STARTUP|SecurityHealth|HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
  "STARTUP|Realtek Audio Console|HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
  "STARTUP|Discord|HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
  "STARTUP|Adobe Creative Cloud|HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
  "STARTUP|Mystery Helper X|HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
  "STARTUP|Discord|HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run",
].join("\n") + "\n";

function mockExec() {
  const ran: string[] = [];
  const execFile = (file: string, args: string[], _o: unknown,
    cb: (e: Error | null, stdout: string, stderr: string) => void) => {
    const cmd = `${file} ${args.join(" ")}`;
    ran.push(cmd);
    if (file === "powershell.exe" && cmd.includes("Win32_StartupCommand"))
      cb(null, STARTUP, "");
    else cb(new Error("mock fail"), "", "");
    return {};
  };
  return { ran, execFile };
}
const sourced = async () => ({
  ok: true,
  answer:
    "Disabling updaters and chat or media launchers at startup is generally safe; keep security software and hardware drivers enabled.",
  sourceName: "example.com",
  sourceUrl: "https://example.com/startup-safe",
});

describe("startup apps + online safe-to-turn-off (Zain PC 3.20.77)", () => {
  it("exact prompt: startup list not running programs, advice, online half sourced, verified", async () => {
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
    expect(parseVoiceIntent(PROMPT).kind).toBe("pc-terminal");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("startup-apps");
    const { ran, execFile } = mockExec();
    const queries: string[] = [];
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile,
      webSearch: async (q: string) => { queries.push(q); return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(r.op).toBe("startup-apps");
    expect(r.partial).toBeFalsy();
    expect(r.verification.verified).toBe(true);
    // Startup list, deduped — never the running-programs list.
    expect(r.apps.map((a: { name: string }) => a.name)).toEqual([
      "SecurityHealth", "Realtek Audio Console", "Discord",
      "Adobe Creative Cloud", "Mystery Helper X"]);
    expect(r.message).toContain("start automatically");
    expect(r.message).toContain("not the programs running right now");
    expect(r.message).not.toContain("Running programs:");
    expect(r.message).not.toContain("ApplicationFrameHost");
    // Per-app advice: keep security/driver, launchers usually
    // safe, unknown check-first. Nothing turned off.
    expect(r.message).toMatch(/SecurityHealth — keep on/);
    expect(r.message).toMatch(/Discord — usually safe to turn off/);
    expect(r.message).toMatch(/Mystery Helper X — check first/);
    expect(r.message).toContain("Nothing was turned off");
    // Online half ran, generic query only (no app names leave
    // the PC), sourced answer in the reply.
    expect(queries.length).toBe(1);
    expect(queries[0]).toMatch(/startup programs are safe to disable/);
    expect(queries[0]).not.toContain("Discord");
    expect(queries[0]).not.toContain("SecurityHealth");
    expect(r.message).toContain("example.com");
    // Read-only script only: no disable/registry edit/kill.
    expect(ran.join("\n")).not.toMatch(/Set-ItemProperty|Remove-ItemProperty|taskkill|Disable/i);
  });

  it("search failure = partial, never done, no skill saved on partial", async () => {
    const { execFile } = mockExec();
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile,
      webSearch: async () => ({ ok: false, answer: "could not find" }),
    });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
    expect(r.message).toContain("Discord");
    expect(r.message).toMatch(/online part could not be done/);
    // Skill gate refuses partial executions outright.
    const gate = skills.skillSaveGate
      ? skills.skillSaveGate(PROMPT, { ok: r.ok, partial: r.partial, verified: r.verification.verified })
      : null;
    if (gate) expect(gate.saved ?? gate.ok ?? false).toBe(false);
  });

  it("paraphrases route startup; running ask stays running; plain disable order gated", () => {
    expect(pcTerminal.classifyPcTask("which startup apps can I disable safely").op)
      .toBe("startup-apps");
    expect(pcTerminal.classifyPcTask("apps jo khud start hoti hain batao").op)
      .toBe("startup-apps");
    expect(pcTerminal.classifyPcTask("which programs are running").op)
      .toBe("list-programs");
    const order = pcTerminal.classifyPcTask("turn off Discord app at startup");
    expect(order.op).toBe("startup-disable");
    expect(order.dangerous).toBe(true);
  });

  it("plain startup list without safe/online ask does not search; empty list honest", async () => {
    const { execFile } = mockExec();
    let searched = false;
    const r = await pcTerminal.runPcTask("list my startup apps", {
      platform: "win32", execFile,
      webSearch: async () => { searched = true; return sourced(); } });
    expect(r.ok).toBe(true);
    expect(searched).toBe(false);
    expect(r.message).toContain("Discord");
    expect(pcTerminal.startupAppsMessage([])).toMatch(/No apps start automatically/);
  });
});
