import { describe, expect, it } from "vitest";
import { cleanSearchQuery, conversationalReply, parseVoiceIntent, parseWindowsSearchQuery } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";
import { makeFakeStepPage } from "./helpers/step-page.js";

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
  it("executor: Windows search runs via Win+S (scope lock lifted 2026-12-17), no browser", async () => {
    const opened: string[] = []; const ran: string[] = [];
    const r = await execute.executePlan(
      { kind: "windows-search", request: "search windows in search bar", target: "windows" },
      { platform: "win32", openExternal: async (u: string) => { opened.push(u); },
        execFile: (f: string, a: string[], _o: unknown, cb: (e: null, o: string, e2: string) => void) => { ran.push(`${f} ${a.join(" ")}`); cb(null, "", ""); } },
    );
    expect(r.message).not.toMatch(/next update/i);
    expect(opened).toEqual([]); // taskbar search, never a browser search
    expect(ran.length).toBeGreaterThan(0);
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
    const fake = makeFakeStepPage();
    await execute.executePlan(
      { kind: "search-web", request: "search driving lessons in your browser", target: "search driving lessons in your browser" },
      { platform: "win32", stepSettleMs: 0, openExternal: fake.openExternal, browserPage: fake.browserPage },
    );
    // Step-by-step: Google home opened, cleaned query typed in
    // its search bar — never a direct results URL.
    expect(fake.opened).toEqual(["https://www.google.com/"]);
    expect(fake.commands).toContainEqual(
      expect.objectContaining({ type: "type", text: "driving lessons" }));
    expect(execute.cleanQuery("play song pasoori on youtube")).toBe("pasoori");
  });
});

describe("talks like a person", () => {
  it("warm, short, English reply to Roman Urdu, follow-up, no templates", () => {
    const ok = conversationalReply("chrome kholo", true, "Opening Chrome.", "open-app");
    expect(ok).toContain("Chrome is open");
    expect(ok).not.toMatch(/^Done\./);
    const bad = conversationalReply("sign in button click karo", false, "Sign in was not found.", "mouse");
    expect(bad).not.toContain("I could not do that");
    expect(bad).toContain("Sign in was not found");
    expect(conversationalReply("open Chrome", true, "Opening Chrome.", "open-app")).not.toMatch(/^Opening/);
    expect(parseVoiceIntent("hello").summary).toContain("What would you like to do?"); // English greeting by default
    expect(parseVoiceIntent("hello").summary).not.toContain("bolo");
  });
});
