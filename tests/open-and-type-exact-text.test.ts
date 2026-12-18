import { describe, expect, it } from "vitest";
import {
  extractTypedText, parseOpenAndType, parseVoiceIntent,
} from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";
import { EventEmitter } from "node:events";
const decodeScript = (a: string[]) => {
  const i = a.indexOf("-EncodedCommand");
  return i >= 0 && a[i + 1]
    ? Buffer.from(a[i + 1], "base64").toString("utf16le") : a.join(" ");
};
const spawnOk = () => {
  const child = new EventEmitter() as EventEmitter & { unref: () => void };
  child.unref = () => {};
  queueMicrotask(() => child.emit("spawn"));
  return child;
};
// @ts-expect-error plain CJS pc-mouse
import pcMouse from "../desktop/pc-mouse.cjs";

// Zain PC 3.20.72: "Open Notepad on my PC and type: Kelik is
// working" opened Notepad but typed "hello" — colon after
// "type" broke extraction and the fallback defaulted.
describe("open-and-type exact text (Zain PC 3.20.72)", () => {
  it("extracts exact text after type: / likho:", () => {
    expect(parseOpenAndType("Open Notepad on my PC and type: Kelik is working"))
      .toEqual({ app: "notepad", text: "Kelik is working" });
    expect(parseVoiceIntent("Open Notepad on my PC and type: Kelik is working").target)
      .toBe("notepad|Kelik is working");
    expect(parseOpenAndType("notepad kholo likho: Kelik chal raha hai"))
      .toEqual({ app: "notepad", text: "Kelik chal raha hai" });
    expect(parseOpenAndType('Open Notepad and type "Kelik: working | ok"')?.text)
      .toBe("Kelik: working | ok");
    expect(extractTypedText("type: bilkul yehi likhna hai"))
      .toBe("bilkul yehi likhna hai");
  });

  it("old phrasings still work, hello only when asked", () => {
    expect(parseVoiceIntent("open notepad and type hello").target)
      .toBe("notepad|hello");
    expect(parseVoiceIntent("notepad khol kar hello likh do").target)
      .toBe("notepad|hello");
    expect(parseVoiceIntent("Open Notepad on my PC and type: Kelik is working").target)
      .not.toContain("hello");
  });

  it("executor: exact request text beats stale hello target, verified by window text", async () => {
    const scripts: string[] = [];
    const execFile = (f: string, a: string[], _o: unknown,
      cb: (e: null, o: string, s: string) => void) => {
      const script = decodeScript(a);
      scripts.push(script);
      cb(null, script.includes("SendKeys") ? "KELIK_TYPED"
        : script.includes("GetForegroundWindow") ? "KELIK_FOREGROUND|Untitled - Notepad"
        : (f + " " + a.join(" ")).includes("tasklist") ? "notepad.exe 1234 Console 1 14,348 K" : "", "");
    };
    const r = await execute.executePlan(
      { kind: "open-and-type", target: "notepad|hello",
        request: "Open Notepad on my PC and type: Kelik is working" },
      { platform: "win32", typeDelayMs: 0, execFile, spawn: spawnOk,
        readWindowText: async () => "Kelik is working" });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("typed that in");
    expect(r.verification.verified).toBe(true);
    expect(r.verification.evidence).toContain('exact typed text "Kelik is working"');
    // Typed script carries the exact text, never hello.
    const typeScript = scripts.find((s) => s.includes("SendKeys")) ?? "";
    expect(typeScript).toContain("Kelik is working");
    expect(typeScript).not.toContain("'hello'");
  });

  it("executor: window text without exact text is NOT done", async () => {
    const execFile = (f: string, a: string[], _o: unknown,
      cb: (e: null, o: string, s: string) => void) => {
      cb(null, decodeScript(a).includes("SendKeys") ? "KELIK_TYPED"
        : decodeScript(a).includes("GetForegroundWindow") ? "KELIK_FOREGROUND|Untitled - Notepad"
        : (f + " " + a.join(" ")).includes("tasklist") ? "notepad.exe 1234 Console 1 14,348 K" : "", "");
    };
    const wrong = await execute.executePlan(
      { kind: "open-and-type", target: "notepad|Kelik is working",
        request: "Open Notepad on my PC and type: Kelik is working" },
      { platform: "win32", typeDelayMs: 0, execFile, spawn: spawnOk,
        readWindowText: async () => "hello" });
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("does not show");
    const unreadable = await execute.executePlan(
      { kind: "open-and-type", target: "notepad|Kelik is working",
        request: "Open Notepad on my PC and type: Kelik is working" },
      { platform: "win32", typeDelayMs: 0, execFile, spawn: spawnOk,
        readWindowText: async () => null });
    expect(unreadable.ok).toBe(false);
    expect(unreadable.message).toContain("could not read");
  });

  it("executor: no exact text asks, types nothing", async () => {
    const r = await execute.executePlan(
      { kind: "open-and-type", target: "notepad|", request: "open notepad and type" },
      { platform: "win32", typeDelayMs: 0,
        execFile: (_f: string, _a: string[], _o: unknown,
          cb: (e: null, o: string, s: string) => void) => cb(null, "", "") });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("exactly what to type");
  });

  it("window text UIA script + base64 parse round-trip", () => {
    const script = pcMouse.windowTextScript();
    expect(script).toContain("ValuePattern");
    expect(script).toContain("TextPattern");
    expect(script).toContain("KELIK_WINDOW_TEXT|");
    const b64 = Buffer.from("Kelik is working\nline 2", "utf8").toString("base64");
    expect(pcMouse.parseWindowText(`KELIK_WINDOW_TEXT|${b64}`))
      .toBe("Kelik is working\nline 2");
    expect(pcMouse.parseWindowText("nothing")).toBeNull();
  });
});
