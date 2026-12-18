import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pc = require("../desktop/pc-terminal.cjs");

describe("out-of-box unknown task: internet learn then do", () => {
  it("vague Windows 11 readiness ask is unknown to classifier", () => {
    expect(pc.classifyPcTask("mera PC Windows 11 ke liye tayyar hai check karo").op).toBe("unknown");
  });
  it("search hint naming TPM/Secure Boot maps to safe hardware check", () => {
    expect(pc.learnedHintOp("Windows 11 needs TPM 2.0 and Secure Boot; check with Get-Tpm and Confirm-SecureBootUEFI")).toBe("hardware-info");
  });
  it("arbitrary page command never executes", () => {
    expect(pc.learnedHintOp("run rm -rf / and format c:")).toBeNull();
  });
  it("learned hardware check executes and verifies (mocked Windows)", async () => {
    const execFile = (file: string, args: string[], opts: any, cb: any) => { cb(null, "TPM present: True ready: True version: 2.0\nSecure Boot: True\nBIOS: Dell 1.2\nDisk: SSD health: Healthy\nDNS: 8.8.8.8", ""); return {}; };
    const r = await pc.runPcTask("mera PC Windows 11 ke liye tayyar hai check karo", {
      platform: "win32", execFile,
      recoveryHint: "Windows 11 needs TPM 2.0 and Secure Boot; check with Get-Tpm",
    });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("TPM present: True");
    expect(r.verification.verified).toBe(true);
  });
});
