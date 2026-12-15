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
  it("unknown app searched in Start apps (Win10/11) before shell fallback", async () => {
    const ran: string[] = [];
    const r = await execute.executePlan({kind:"open-app",request:"open my app",target:"My App"},
      {platform:"win32",execFile:(f:string,a:string[],_o:unknown,cb:(e:null,o:string,e2:string)=>void)=>{ran.push(f+" "+a.join(" "));cb(null,"My App\n","");}});
    expect(r.ok).toBe(true);
    const script = Buffer.from(/-EncodedCommand\s+(\S+)/.exec(ran.join(" "))![1]!,"base64").toString("utf16le");
    expect(script).toContain("Get-StartApps");
    expect(script).toContain("shell:AppsFolder");
  });
  it("open-and-type executor opens then types", async () => {
    const ran: string[] = [];
    const r = await execute.executePlan({kind:"open-and-type",request:"notepad khol kar hello likh do",target:"notepad|hello"},
      {platform:"win32",typeDelayMs:0,execFile:(f:string,a:string[],_o:unknown,cb:(e:null,o:string,e2:string)=>void)=>{ran.push(f+" "+a.join(" "));cb(null,"","");}});
    expect(r.ok).toBe(true);
    expect(r.message).toBe("Notepad is open and I typed that in.");
    expect(ran.join(" ")).toContain("notepad");
    const scripts = ran.map((line) => { const m = /-EncodedCommand\s+(\S+)/.exec(line); return m ? Buffer.from(m[1]!, "base64").toString("utf16le") : line; }).join(" ");
    expect(scripts).toContain("SendWait('hello')");
  });
});
