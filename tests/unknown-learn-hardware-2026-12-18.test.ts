import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pc = require("../desktop/pc-terminal.cjs");
const recovery = require("../desktop/error-recovery.cjs");

const PROMPT = "mera PC Windows 11 ke liye tayyar hai check karo";
// Mock Windows: answer per script, like real PowerShell would.
function mockWin(map: Record<string, string>) {
  return (file: string, args: string[], opts: any, cb: any) => {
    const script = args.join(" ");
    for (const [key, out] of Object.entries(map))
      if (script.includes(key)) { cb(null, out, ""); return {}; }
    cb(null, "", ""); return {};
  };
}
const SYS = { ramBytes: 16 * 1024 ** 3, diskBytes: 512 * 1024 ** 3, diskFree: 200 * 1024 ** 3 };
const CORE = "OS=Microsoft Windows 10 Pro|19045\nCPU=Intel Core i5-8400|6|2800\nBIOS=Dell Inc. 1.2.3";

describe("Windows 11 readiness on real Windows (Zain PC 3.20.74: terminal failed twice)", () => {
  it("exact prompt classifies directly, no guaranteed unknown fail first", () => {
    expect(pc.classifyPcTask(PROMPT).op).toBe("hardware-info");
    expect(pc.classifyPcTask("is my PC ready for Windows 11?").op).toBe("hardware-info");
    expect(pc.classifyPcTask("windows 11 kya hai").op).not.toBe("hardware-info");
  });
  it("search hint naming TPM/Secure Boot still maps to safe hardware check", () => {
    expect(pc.learnedHintOp("Windows 11 needs TPM 2.0 and Secure Boot; check with Get-Tpm and Confirm-SecureBootUEFI")).toBe("hardware-info");
    expect(pc.learnedHintOp("run rm -rf / and format c:")).toBeNull();
    expect(recovery.buildSearchQueries(PROMPT, { kind: "pc-terminal" }, null)[0])
      .toMatch(/TPM 2\.0 Secure Boot/);
  });
  it("scripts are small, parallel, fallback-based; no slow admin disk cmdlet", () => {
    const all = Object.values(pc.HW_SCRIPTS).join("\n");
    expect(all).not.toMatch(/Get-PhysicalDisk|Get-DnsClientServerAddress/);
    expect(pc.HW_SCRIPTS.tpm).toMatch(/Get-PnpDevice -Class SecurityDevices/);
    expect(pc.HW_SCRIPTS.secureBoot).toMatch(/UEFISecureBootEnabled/);
    expect(Object.keys(pc.HW_SCRIPTS)).toEqual(["core", "tpm", "secureBoot"]);
  });
  it("all checks pass -> ready, verified", async () => {
    const execFile = mockWin({ Win32_OperatingSystem: CORE,
      "Get-Tpm": "TPM=True|True|2.0", "Confirm-SecureBootUEFI": "SECUREBOOT=True" });
    const r = await pc.runPcTask(PROMPT, { platform: "win32", execFile, home: "C:\\Users\\zee", sysInfo: SYS });
    expect(r.ok).toBe(true);
    expect(r.partial).toBeFalsy();
    expect(r.message).toContain("ready for Windows 11");
    expect(r.message).toContain("TPM: present True");
    expect(r.verification.verified).toBe(true);
    expect(r.terminalLabel).toBe("Check Windows 11 readiness");
  });
  it("standard user (no admin): PnP + registry fallbacks, honest partial, no retry panels", async () => {
    const execFile = mockWin({ Win32_OperatingSystem: CORE,
      "Get-Tpm": "TPM_PNP=Trusted Platform Module 2.0|OK",
      "Confirm-SecureBootUEFI": "SECUREBOOT_REG=1" });
    const r = await pc.runPcTask(PROMPT, { platform: "win32", execFile, home: "C:\\Users\\zee", sysInfo: SYS });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.noRetry).toBe(true);
    expect(r.message).toContain("Trusted Platform Module 2.0");
    expect(r.message).toContain("Secure Boot: on");
    expect(r.message).toMatch(/could not confirm/);
    expect(r.message).not.toMatch(/every check passes/);
  });
  it("known failure is a verdict, not a task fail", async () => {
    const execFile = mockWin({ Win32_OperatingSystem: CORE,
      "Get-Tpm": "TPM=True|True|1.2", "Confirm-SecureBootUEFI": "SECUREBOOT=False" });
    const r = await pc.runPcTask(PROMPT, { platform: "win32", execFile, home: "C:\\Users\\zee", sysInfo: SYS });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Not ready for Windows 11/);
    expect(r.message).toMatch(/TPM is 1\.2/);
  });
  it("nothing readable -> honest fail, noRetry, no invented verdict", async () => {
    const execFile = mockWin({});
    const r = await pc.runPcTask(PROMPT, { platform: "win32", execFile, home: "C:\\Users\\zee", sysInfo: SYS });
    expect(r.ok).toBe(false);
    expect(r.noRetry).toBe(true);
    expect(r.message).toMatch(/PC Health Check/);
  });
  it("learned hint path still executes the same check", async () => {
    const execFile = mockWin({ Win32_OperatingSystem: CORE,
      "Get-Tpm": "TPM=True|True|2.0", "Confirm-SecureBootUEFI": "SECUREBOOT=True" });
    const r = await pc.runPcTask("mera PC theek hai ya nahi check karo", {
      platform: "win32", execFile, home: "C:\\Users\\zee", sysInfo: SYS,
      recoveryHint: "Windows 11 needs TPM 2.0 and Secure Boot; check with Get-Tpm",
    });
    expect(r.ok).toBe(true);
    expect(r.terminalLabel).toBe("Check Windows 11 readiness");
  });
});
