import { describe, expect, it } from "vitest";
import { parseVoiceIntent, parseWindowsSearchQuery } from "../src/agent/voice-interface.js";
import { predictKelikIntent } from "../src/agent/kelik-mini.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";

describe("Windows 10/11 PC routing", () => {
  it("open-and-type variants, not keyboard-only", () => {
    for (const t of ["notepad khol kar hello likh do","notepad khol ke hello likh do","open notepad and type hello"]) {
      expect(parseVoiceIntent(t).kind).toBe("open-and-type");
      expect(predictKelikIntent(t).intent).toBe("open_and_type");
    }
    expect(parseVoiceIntent("notepad khol kar hello likh do").target).toBe("notepad|hello");
    expect(predictKelikIntent("notepad khol kar hello likh do").slots.textToType).toBe("hello");
  });
  it("network question is PC action, not web question", () => {
    expect(parseVoiceIntent("what devices are connected to my network").kind).toBe("network-devices");
    expect(predictKelikIntent("what devices are connected to my network").intent).toBe("network_devices");
  });
  it("PC search uses Windows search, never browser", () => {
    expect(parseWindowsSearchQuery("pc mein notepad search karo")).toBe("notepad");
    expect(parseVoiceIntent("computer mein calculator dhundo").kind).toBe("windows-search");
    expect(parseVoiceIntent("search pasoori in your browser").kind).toBe("search-web");
  });
  it("mouse commands route to mouse", () => {
    expect(parseVoiceIntent("mouse centre le jao aur click karo").kind).toBe("mouse");
    expect(predictKelikIntent("scroll down karo").intent).toBe("mouse_control");
  });
  it("unknown PC app fails honestly via terminal route (Zain 2026-12-17)", async () => {
    const ran: string[] = [];
    const r = await execute.executePlan({kind:"open-app",request:"open my app",target:"My App"},
      {platform:"win32",execFile:(f:string,a:string[],_o:unknown,cb:(e:null,o:string,e2:string)=>void)=>{ran.push(f+" "+a.join(" "));cb(null,"My App\n","");}});
    expect(r.ok).toBe(false);
    expect(r.message).not.toMatch(/next update/i);
  });
  it("open-and-type (Notepad) runs on PC (Zain 2026-12-17)", async () => {
    const ran: string[] = [];
    const r = await execute.executePlan({kind:"open-and-type",request:"notepad khol kar hello likh do",target:"notepad|hello"},
      {platform:"win32",typeDelayMs:0,execFile:(f:string,a:string[],_o:unknown,cb:(e:null,o:string,e2:string)=>void)=>{ran.push(f+" "+a.join(" "));cb(null,"","");}});
    expect(r.message).not.toContain("next update");
  });
});

describe("Zain PC 3.20.70 screenshot regressions", () => {
  it("disk + Downloads largest routes pc-terminal, not open-app/search", () => {
    const p = parseVoiceIntent("Terminal se batao meri disk mein kitni jagah khaali hai, aur Downloads mein sab se bari 5 files konsi hain");
    expect(p.kind).toBe("pc-terminal");
    expect(parseVoiceIntent("Downloads mein sab se bari 5 files konsi hain").kind).toBe("pc-terminal");
  });
  it("open chrome and use chatgpt opens ChatGPT in Chrome", async () => {
    const p = parseVoiceIntent("open chrome and use chatgpt");
    expect(p.kind).toBe("open-website");
    expect(p.target).toContain("chatgpt.com");
    expect(p.destination).toBe("chrome");
    const opened: string[] = [];
    const r = await execute.executePlan(p, { platform: "win32", openExternal: async (u: string) => { opened.push(u); } });
    expect(r.ok).toBe(true);
    expect(opened[0]).toContain("chatgpt.com");
  });
  it("Windows compound: PowerShell disk + largest Downloads in one run", async () => {
    const fs2 = await import("node:fs"); const os2 = await import("node:os"); const path2 = await import("node:path");
    const home = fs2.mkdtempSync(path2.join(os2.tmpdir(), "kelik-win-"));
    fs2.mkdirSync(path2.join(home, "Downloads"));
    const cmds: string[] = [];
    const execFile = (f: string, a: string[], _o: unknown, cb: (e: null, o: string, e2: string) => void) => {
      cmds.push(f + " " + a.join(" "));
      if (a.join(" ").includes("Get-PSDrive")) cb(null, "C: free=6.5GB used=73.1GB\nD: free=36.5GB used=2.4GB\n", "");
      else if (a.join(" ").includes("Get-ChildItem")) cb(null, "Kelik-Setup-3.20.70.exe|101711872\nbig.zip|52428800\n", "");
      else cb(null, "", "");
    };
    const r = await execute.executePlan(
      { kind: "pc-terminal", request: "Terminal se batao meri disk mein kitni jagah khaali hai, aur Downloads mein sab se bari 5 files konsi hain", target: "x" },
      { platform: "win32", home, execFile });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("C: free=6.5GB");
    expect(r.message).toContain("Kelik-Setup-3.20.70.exe");
    expect(cmds.some((c) => c.includes("powershell.exe") && c.includes("Get-ChildItem"))).toBe(true);
    expect(cmds.join(" ")).not.toMatch(/Open a PC program|chrome\.exe/);
  });
  it("real Linux largest Downloads scan", async () => {
    const fs2 = await import("node:fs"); const os2 = await import("node:os"); const path2 = await import("node:path");
    const home = fs2.mkdtempSync(path2.join(os2.tmpdir(), "kelik-linux-"));
    fs2.mkdirSync(path2.join(home, "Downloads"));
    fs2.writeFileSync(path2.join(home, "Downloads", "small.txt"), "x");
    fs2.writeFileSync(path2.join(home, "Downloads", "big.bin"), Buffer.alloc(4096));
    const r = await execute.executePlan(
      { kind: "pc-terminal", request: "Downloads mein sab se bari 5 files konsi hain", target: "x" },
      { platform: "linux", home });
    expect(r.ok).toBe(true);
    expect(r.message.indexOf("big.bin")).toBeLessThan(r.message.indexOf("small.txt"));
  });
});
