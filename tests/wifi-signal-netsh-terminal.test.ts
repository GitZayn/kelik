import { describe, it, expect } from "vitest";
import { routeDecision } from "../src/agent/decision-router.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import execute from "../desktop/execute.cjs";

// Zain PC 2026-12-17: "Mere Wi-Fi ka signal kitna strong hai
// aur konsay channel par hai, batao" -> "I couldn't do that
// just now." The question never reached the terminal. Zain's
// rule: unknown task -> hidden backend search learns how ->
// learned safe command executes in the terminal -> answer.
const PROMPT = "Mere Wi-Fi ka signal kitna strong hai aur konsay channel par hai, batao";
const NETSH = [
  "There is 1 interface on the system:",
  "",
  "    Name                   : Wi-Fi",
  "    Description            : Intel(R) Wireless-AC 9560",
  "    State                  : connected",
  "    SSID                   : ZainHome",
  "    BSSID                  : aa:bb:cc:dd:ee:ff",
  "    Radio type             : 802.11ac",
  "    Channel                : 6",
  "    Signal                 : 82%",
  "",
].join("\n");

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

describe("wifi signal/channel netsh terminal (Zain PC)", () => {
  it("exact prompt routes pc-terminal, never chat/brain or windows-search", () => {
    expect(routeDecision(PROMPT).surface).toBe("pc-terminal");
    const plan = parseVoiceIntent(PROMPT);
    expect(plan.kind).toBe("pc-terminal");
    expect(pcTerminal.classifyPcTask(PROMPT).op).toBe("wifi-info");
    expect(pcTerminal.classifyPcTask("netsh wlan show interfaces").op).toBe("wifi-info");
    expect(pcTerminal.classifyPcTask("what is my wifi signal strength").op).toBe("wifi-info");
  });

  it("knowledge/toggle/password asks are not hijacked", () => {
    expect(routeDecision("wifi kya hai").surface).not.toBe("pc-terminal");
    expect(pcTerminal.classifyPcTask("wifi kya hai").op).toBe("unknown");
    expect(pcTerminal.classifyPcTask("wifi band karo").op).not.toBe("wifi-info");
    expect(pcTerminal.classifyPcTask("mera wifi ka password batao").op).toBe("refuse");
  });

  it("executes netsh in terminal and answers SSID + signal + channel in Roman Urdu", async () => {
    const { ran, execFile } = mockExec((file) =>
      file === "netsh.exe" ? { ok: true, stdout: NETSH } : { ok: false });
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("ZainHome");
    expect(r.message).toContain("82%");
    expect(r.message).toContain("strong");
    expect(r.message).toContain("channel 6");
    expect(r.verification.verified).toBe(true);
    expect(ran.join(" ")).toContain("netsh.exe wlan show interfaces");
    expect(ran.join(" ")).not.toMatch(/SendKeys|keybd_event/);
  });

  it("varied recovery: netsh fails -> PowerShell profile, partial said plainly", async () => {
    const { execFile } = mockExec((file) =>
      file === "powershell.exe" ? { ok: true, stdout: "ZainHome|Wi-Fi\n" } : { ok: false });
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("ZainHome");
    expect(r.message).toMatch(/could not read its signal or channel/);
    expect(r.verification.verified).toBe(false);
  });

  it("disconnected Wi-Fi is honest, no invented signal", async () => {
    const { execFile } = mockExec(() => ({
      ok: true,
      stdout: "    Name : Wi-Fi\n    State : disconnected\n",
    }));
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Wi-Fi is not connected/);
    expect(r.message).not.toMatch(/\d+%/);
  });

  it("search-then-execute general: netsh/ipconfig hints execute, arbitrary never runs", async () => {
    expect(pcTerminal.learnedHintOp("Run netsh wlan show interfaces and read Signal and Channel")).toBe("wifi-info");
    expect(pcTerminal.learnedHintOp("Open Command Prompt and type ipconfig")).toBe("ip-info");
    expect(pcTerminal.learnedHintOp("run format c: /y to fix it")).toBeNull();
    const { ran, execFile } = mockExec((file) =>
      file === "netsh.exe" ? { ok: true, stdout: NETSH } : { ok: false });
    const r = await pcTerminal.runPcTask("ye wala kaam kar do", {
      platform: "win32", execFile,
      recoveryHint: "How to check: netsh wlan show interfaces shows the Wi-Fi signal and channel",
    });
    expect(r.ok).toBe(true);
    expect(r.op).toBe("wifi-info");
    expect(r.message).toContain("82%");
    expect(ran.some((c: string) => c.startsWith("netsh.exe"))).toBe(true);
  });

  it("ip question executes ipconfig-class check", async () => {
    expect(routeDecision("mera IP address konsa hai").surface).toBe("pc-terminal");
    const { execFile } = mockExec(() => ({
      ok: true,
      stdout: "Wireless LAN adapter Wi-Fi:\n   IPv4 Address. . . . . . . . . . . : 192.168.1.42\n   Subnet Mask . . . . . . . . . . . : 255.255.255.0\n",
    }));
    const r = await pcTerminal.runPcTask("mera IP address konsa hai", { platform: "win32", execFile });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("192.168.1.42");
  });

  it("windows-search plan carrying wifi/netsh reroutes to terminal, nothing typed", async () => {
    const { ran, execFile } = mockExec((file) =>
      file === "netsh.exe" ? { ok: true, stdout: NETSH } : { ok: false });
    const r = await execute.executePlan(
      { kind: "windows-search", request: PROMPT, target: "netsh wlan show interfaces" },
      { platform: "win32", execFile, home: "/tmp" });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("82%");
    expect(ran.join(" ")).not.toMatch(/SendKeys|keybd_event/);
  });
});
