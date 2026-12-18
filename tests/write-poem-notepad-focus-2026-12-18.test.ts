import { describe, expect, it } from "vitest";
import {
  isEverydayCommand, parseVoiceIntent, parseWriteInApp,
} from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";
// @ts-expect-error plain CJS pc-mouse
import pcMouse from "../desktop/pc-mouse.cjs";
import { EventEmitter } from "node:events";

// Zain PC 3.20.76 screenshot: "open notepad" worked, then
// "write a poem in notepad" failed in chat while poem lines
// ("soft light on the meadow,", "dreams awaken,") appeared as
// "Stop: <line>" tasks and the next line sat in Kelik's own
// composer. Root cause: the ask fell into conversation/brain,
// which typed into the foreground window — Kelik itself — so
// every Enter submitted a poem line as a new task.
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

describe("write a poem in Notepad (Zain PC 3.20.76)", () => {
  it("exact prompt is one open-and-type task in Notepad, never conversation/brain", () => {
    const p = parseVoiceIntent("write a poem in notepad");
    expect(p.kind).toBe("open-and-type");
    expect(p.route?.surface).toBe("pc-mouse");
    expect(p.target?.startsWith("notepad|")).toBe(true);
    const poem = String(p.target).slice("notepad|".length);
    expect(poem.split("\n").filter((l) => l.trim()).length).toBeGreaterThanOrEqual(6);
    expect(isEverydayCommand("write a poem in notepad")).toBe(true);
    const rain = parseVoiceIntent("write a poem about the rain in notepad");
    expect(rain.kind).toBe("open-and-type");
    expect(String(rain.target)).toContain("rain");
    expect(parseVoiceIntent("write a story in word").target?.startsWith("word|")).toBe(true);
  });

  it("exact text in an app types exactly that, never '<text> in Notepad'", () => {
    expect(parseWriteInApp("write hello in notepad"))
      .toEqual({ app: "notepad", text: "hello" });
    expect(parseVoiceIntent("type hello in notepad").target).toBe("notepad|hello");
    expect(parseVoiceIntent("write hello in notepad").kind).toBe("open-and-type");
  });

  it("foreground matching: Notepad yes, Kelik never", () => {
    expect(pcMouse.foregroundMatchesApp("Untitled - Notepad", ["notepad"])).toBe(true);
    expect(pcMouse.foregroundMatchesApp("Kelik 3.20.76", ["notepad"])).toBe(false);
    expect(pcMouse.foregroundMatchesApp("", ["notepad"])).toBe(false);
  });

  it("executor: Kelik foreground + focus never lands = types NOTHING (no poem-line tasks)", async () => {
    const scripts: string[] = [];
    const execFile = (f: string, a: string[], _o: unknown,
      cb: (e: null, o: string, s: string) => void) => {
      const script = decodeScript(a);
      scripts.push(script);
      if (script.includes("SendKeys")) return cb(null, "KELIK_TYPED", "");
      if (script.includes("KELIK_MOUSE_DONE")) return cb(null, "KELIK_MOUSE_DONE", "");
      if (script.includes("KELIK_FOREGROUND|"))
        return cb(null, "KELIK_FOREGROUND|Kelik 3.20.76", "");
      if (script.includes("KELIK_ELEMENT|"))
        return cb(null, "KELIK_ELEMENT|Untitled - Notepad|ControlType.TitleBar||100|100|800|28|Untitled - Notepad", "");
      if (script.includes("KELIK_WINDOW|") || script.includes("FindAll"))
        return cb(null, "KELIK_WINDOW|Untitled - Notepad|100|100|800|600", "");
      if (script.includes("KELIK_MOUSE_DONE") || script.includes("Move-KelikMouse"))
        return cb(null, "KELIK_MOUSE_DONE", "");
      if ((f + " " + a.join(" ")).includes("tasklist"))
        return cb(null, "notepad.exe 1234 Console 1 14,348 K", "");
      return cb(null, "", "");
    };
    const plan = parseVoiceIntent("write a poem in notepad");
    const r = await execute.executePlan(plan,
      { platform: "win32", typeDelayMs: 0, execFile, spawn: spawnOk,
        readWindowText: async () => "" });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("Nothing was typed");
    expect(r.message).toContain("cannot land in Kelik");
    // The typing script never ran: no poem line could reach
    // Kelik's composer and submit as a Stop task.
    expect(scripts.some((s) => s.includes("SendKeys"))).toBe(false);
  });

  it("executor: focus lands on Notepad, poem typed there with per-character focus guard, verified", async () => {
    const scripts: string[] = [];
    let foregroundReads = 0;
    const execFile = (f: string, a: string[], _o: unknown,
      cb: (e: null, o: string, s: string) => void) => {
      const script = decodeScript(a);
      scripts.push(script);
      if (script.includes("SendKeys")) return cb(null, "KELIK_TYPED", "");
      if (script.includes("KELIK_MOUSE_DONE")) return cb(null, "KELIK_MOUSE_DONE", "");
      if (script.includes("KELIK_FOREGROUND|")) {
        foregroundReads++;
        // Kelik is foreground at first; after the titlebar
        // focus click, Notepad really is foreground.
        return cb(null, foregroundReads <= 1
          ? "KELIK_FOREGROUND|Kelik 3.20.76"
          : "KELIK_FOREGROUND|Untitled - Notepad", "");
      }
      if (script.includes("KELIK_ELEMENT|"))
        return cb(null, "KELIK_ELEMENT|Untitled - Notepad|ControlType.TitleBar||100|100|800|28|Untitled - Notepad", "");
      if (script.includes("FindAll"))
        return cb(null, "KELIK_WINDOW|Untitled - Notepad|100|100|800|600", "");
      if (script.includes("Move-KelikMouse"))
        return cb(null, "KELIK_MOUSE_DONE", "");
      if ((f + " " + a.join(" ")).includes("tasklist"))
        return cb(null, "notepad.exe 1234 Console 1 14,348 K", "");
      return cb(null, "", "");
    };
    const plan = parseVoiceIntent("write a poem in notepad");
    const poem = String(plan.target).slice("notepad|".length);
    const r = await execute.executePlan(plan,
      { platform: "win32", typeDelayMs: 0, execFile, spawn: spawnOk,
        readWindowText: async () => poem });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Opened notepad and wrote it there");
    expect(r.verification.verified).toBe(true);
    expect(r.verification.evidence).toContain("focus-verified");
    const typeScript = scripts.find((s) => s.includes("SendKeys")) ?? "";
    expect(typeScript).toContain("Whispers of the morning");
    expect(typeScript).toContain("KELIK_WRONG_FOCUS");
    expect(typeScript).toContain("{ENTER}");
  });

  it("type guard: wrong focus stops typing and says so plainly", async () => {
    const script = pcMouse.typeScript("line one\nline two", ["notepad"]);
    expect(script).toContain("Test-KelikFocus");
    expect(script).toContain("KELIK_WRONG_FOCUS");
    const deps = {
      platform: "win32",
      execFile: (_f: string, _a: string[], _o: unknown,
        cb: (e: null, o: string, s: string) => void) =>
        cb(null, "KELIK_WRONG_FOCUS|Kelik 3.20.76|0", ""),
    };
    const r = await pcMouse.typeText(deps, "line one\nline two",
      { expectForeground: ["notepad"] });
    expect(r.ok).toBe(false);
    expect(r.wrongFocus).toBe(true);
    expect(r.message).toContain("Nothing was typed");
  });
});
