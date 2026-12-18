import { describe, it, expect } from "vitest";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
import { routeDecision } from "../src/agent/decision-router";
import { parseVoiceIntent } from "../src/agent/voice-interface";

// Zain PC 3.20.76 screenshot, out-of-box prompt never given
// before: "Mere PC ki wo apps batao jo 6 mahine se use nahi
// hui, internet par dekho unko band karne se PC tez hoga ya
// nahi" — Kelik gave up ("Ye nahi ho saka yar... checkpoint
// se aage karunga"). Now: read-only installed-apps + last-used
// evidence (prefetch/recent), startup-aware speed advice, and
// the online half via hidden backend search (generic query,
// app names never leave the PC). Nothing disabled/uninstalled.
const PROMPT =
  "Mere PC ki wo apps batao jo 6 mahine se use nahi hui, internet par dekho unko band karne se PC tez hoga ya nahi";
const NOW = Date.parse("2026-12-18T00:00:00Z");

// Simulated Windows read-only output (real Windows layer is
// mocked here; Zain PC proof after Thursday installer).
const APPS = [
  "APP|Old Photo Editor|20240115|204800|C:\\Program Files\\OldPhoto\\oldphoto.exe",
  "APP|Chatty Messenger|20230101|51200|C:\\Program Files\\Chatty\\chatty.exe",
  "APP|Daily Browser|20220101|409600|C:\\Program Files\\Daily\\daily.exe",
  "APP|Fresh Tool|20261101|10240|C:\\Program Files\\Fresh\\fresh.exe",
  "APP|Mystery App||0|",
  "APP|Ancient Game|20200601|1048576|C:\\Games\\Ancient\\ancient.exe",
].join("\n") + "\n";
const USAGE = [
  "PREFETCH|OLDPHOTO.EXE-1A2B3C4D.pf|2026-01-10",
  "PREFETCH|DAILY.EXE-9F8E7D6C.pf|2026-12-17",
  "RECENT|Chatty Messenger|2025-11-02",
].join("\n") + "\n";
const STARTUP = "STARTUP|Chatty Messenger\nSTARTUP|Daily Browser\n";

function mockExec() {
  const ran: string[] = [];
  const execFile = (file: string, args: string[], _o: unknown,
    cb: (e: Error | null, stdout: string, stderr: string) => void) => {
    const cmd = `${file} ${args.join(" ")}`;
    ran.push(cmd);
    if (file !== "powershell.exe") return cb(new Error("mock fail"), "", "");
    if (cmd.includes("Uninstall")) cb(null, APPS, "");
    else if (cmd.includes("Prefetch")) cb(null, USAGE, "");
    else if (cmd.includes("Win32_StartupCommand")) cb(null, STARTUP, "");
    else cb(new Error("mock fail"), "", "");
    return {};
  };
  return { ran, execFile };
}
const sourced = async () => ({
  ok: true,
  answer:
    "Uninstalling programs that never run only frees disk space; disabling programs that launch at startup is what makes Windows boot and feel faster.",
  sourceName: "example.com",
  sourceUrl: "https://example.com/unused-apps-speed",
});

describe("unused apps 6 months + online speed (Zain PC 3.20.76)", () => {
  it("exact prompt: routes pc-terminal, unused+likely listed, online half sourced, verified", async () => {
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
    expect(parseVoiceIntent(PROMPT).kind).toBe("pc-terminal");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("unused-apps");
    const { ran, execFile } = mockExec();
    const queries: string[] = [];
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile, now: NOW,
      webSearch: async (q: string) => { queries.push(q); return sourced(); },
    });
    expect(r.ok).toBe(true);
    expect(r.op).toBe("unused-apps");
    expect(r.verification.verified).toBe(true);
    // Evidence-based unused: prefetch + recent, oldest first.
    expect(r.apps.unused.map((a: { name: string }) => a.name))
      .toEqual(["Chatty Messenger", "Old Photo Editor"]);
    // Likely: old install, no usage evidence. Fresh/recent/
    // unknown excluded from both lists.
    expect(r.apps.likelyUnused.map((a: { name: string }) => a.name))
      .toEqual(["Ancient Game"]);
    expect(r.message).toContain("last used 2026-01-10");
    expect(r.message).toContain("Likely unused");
    expect(r.message).not.toContain("Daily Browser —");
    expect(r.message).not.toContain("Fresh Tool —");
    expect(r.message).not.toContain("Mystery App —");
    // Startup-aware advice: Chatty can affect boot, others
    // only free disk space. Nothing disabled/uninstalled.
    expect(r.message).toMatch(/starts with Windows/);
    expect(r.message).toMatch(/frees disk space/);
    expect(r.message).toContain("Nothing was disabled or uninstalled");
    // Online half ran, generic query only (no app names leave
    // the PC), sourced answer in the reply.
    expect(queries.length).toBe(1);
    expect(queries[0]).toMatch(/uninstalling unused programs speed up/);
    expect(queries[0]).not.toContain("Chatty");
    expect(queries[0]).not.toContain("Old Photo");
    expect(r.message).toContain("example.com");
    // Read-only scripts only: no uninstall/kill/registry edit.
    expect(ran.join("\n")).not.toMatch(/UninstallString|taskkill|Remove-Item|Set-ItemProperty/i);
  });

  it("search failure = partial, never done, local half still shown", async () => {
    const { execFile } = mockExec();
    const r = await pcTerminal.runPcTask(PROMPT, {
      platform: "win32", execFile, now: NOW,
      webSearch: async () => ({ ok: false, answer: "could not find" }),
    });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.verification.verified).toBe(false);
    expect(r.message).toContain("Old Photo Editor");
    expect(r.message).toMatch(/online part could not be done/);
  });

  it("paraphrases + window parsing; explicit uninstall stays dangerous", () => {
    expect(pcTerminal.classifyPcTask(
      "which apps have I not used in 3 months, will removing them make my PC faster").op)
      .toBe("unused-apps");
    expect(pcTerminal.unusedMonthsFrom("3 months se use nahi hui apps")).toBe(3);
    expect(pcTerminal.unusedMonthsFrom("ek saal se use nahi hui apps")).toBe(12);
    expect(pcTerminal.unusedMonthsFrom(PROMPT)).toBe(6);
    // Advice ask mentioning uninstall is still read-only...
    expect(pcTerminal.classifyPcTask(
      "6 mahine se use nahi hui apps batao, uninstall karne se PC tez hoga ya nahi").op)
      .toBe("unused-apps");
    // ...but a plain uninstall order is dangerous, gated.
    const order = pcTerminal.classifyPcTask("uninstall Old Photo Editor app");
    expect(order.op).toBe("install");
    expect(order.dangerous).toBe(true);
  });

  it("plain unused list without speed/internet ask does not search", async () => {
    const { execFile } = mockExec();
    let searched = false;
    const r = await pcTerminal.runPcTask(
      "Mere PC ki wo apps batao jo 6 mahine se use nahi hui",
      { platform: "win32", execFile, now: NOW,
        webSearch: async () => { searched = true; return sourced(); } });
    expect(r.ok).toBe(true);
    expect(searched).toBe(false);
    expect(r.message).toContain("Old Photo Editor");
  });
});
