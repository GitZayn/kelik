import { describe, expect, it } from "vitest";
import { cleanSearchQuery, conversationalReply, parseVoiceIntent, parseWindowsSearchQuery } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";

describe("Windows taskbar search, not browser", () => {
  it("routes search-bar phrases to windows-search with query only", () => {
    const p = parseVoiceIntent("search windows in search bar");
    expect(p.kind).toBe("windows-search");
    expect(p.target).toBe("windows");
    expect(parseVoiceIntent("search paint in windows search bar").target).toBe("paint");
    expect(parseVoiceIntent("windows search bar mein paint search karo").kind).toBe("windows-search");
    expect(parseVoiceIntent("search in the taskbar search box for notepad").target?.toLowerCase()).toBe("notepad");
    expect(parseWindowsSearchQuery("search pasoori in your browser")).toBeNull();
    expect(parseVoiceIntent("search pasoori in your browser").kind).toBe("search-web");
  });
  it("executor presses Win+S and types only the query, opens no browser", async () => {
    const opened: string[] = []; const ran: string[] = [];
    const r = await execute.executePlan(
      { kind: "windows-search", request: "search windows in search bar", target: "windows" },
      { platform: "win32", openExternal: async (u: string) => { opened.push(u); },
        execFile: (f: string, a: string[], _o: unknown, cb: (e: null, o: string, e2: string) => void) => { ran.push(`${f} ${a.join(" ")}`); cb(null, "", ""); } },
    );
    expect(r.ok).toBe(true);
    expect(opened).toEqual([]);
    const script = Buffer.from(/-EncodedCommand\s+(\S+)/.exec(ran.join(" "))![1]!, "base64").toString("utf16le");
    expect(script).toContain("keybd_event(0x5B");
    expect(script).toContain("keybd_event(0x53");
    expect(script).toContain("SendWait('windows')");
    expect(script).not.toContain("google");
  });
});

describe("search only what he said, never the whole prompt", () => {
  it("strips instruction + destination in all phrasings", () => {
    expect(cleanSearchQuery("search windows in search bar")).toBe("windows");
    expect(cleanSearchQuery("open geo news in youtube")).toBe("geo news");
    expect(cleanSearchQuery("play pasoori on youtube")).toBe("pasoori");
    expect(cleanSearchQuery("search karo cricket score")).toBe("cricket score");
    expect(cleanSearchQuery("cricket score search karo")).toBe("cricket score");
    expect(cleanSearchQuery("apne browser mein pasoori search karo")).toBe("pasoori");
    expect(cleanSearchQuery("search how to open paint in youtube")).toBe("how to open paint");
    expect(parseVoiceIntent("open geo news in youtube").target?.toLowerCase()).toBe("geo news");
  });
  it("executor last gate cleans a whole-prompt target", async () => {
    const opened: string[] = [];
    await execute.executePlan(
      { kind: "search-web", request: "search driving lessons in your browser", target: "search driving lessons in your browser" },
      { platform: "win32", openExternal: async (u: string) => { opened.push(u); } },
    );
    expect(opened[0]).toContain("q=driving%20lessons");
    expect(execute.cleanQuery("play song pasoori on youtube")).toBe("pasoori");
  });
});

describe("talks like a person", () => {
  it("warm, short, matches Roman Urdu, follow-up, no templates", () => {
    const ok = conversationalReply("chrome kholo", true, "Opening Chrome.", "open-app");
    expect(ok).toContain("khol diya hai");
    expect(ok).not.toMatch(/^Done\./);
    const bad = conversationalReply("sign in button click karo", false, "Sign in nahi mila.", "mouse");
    expect(bad).not.toContain("I could not do that");
    expect(bad).toContain("Naam bata do");
    expect(conversationalReply("open Chrome", true, "Opening Chrome.", "open-app")).toBe("Opening Chrome. Anything else?");
    expect(parseVoiceIntent("hello").summary).toContain("what shall we do today"); // English greeting by default
    expect(parseVoiceIntent("hello").summary).not.toContain("bolo");
  });
});
