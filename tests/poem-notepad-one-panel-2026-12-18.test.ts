import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";
// @ts-expect-error plain CJS executor
import execute from "../desktop/execute.cjs";
// @ts-expect-error plain CJS pc-mouse
import pcMouse from "../desktop/pc-mouse.cjs";
// @ts-expect-error plain CJS pc-terminal
import pcTerminal from "../desktop/pc-terminal.cjs";
import { EventEmitter } from "node:events";

// Zain PC 3.20.77 screenshot: "Write a poem about rain in
// Notepad" produced EIGHT "Terminal · PC task / Failed"
// panels and kept Working. Root cause: open-app handed the
// WHOLE request to the terminal classifier (unknown "PC
// task", failed), and recovery/self-heal reran the identical
// open-and-type plan strategy after strategy, one panel each.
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

describe("poem in Notepad: one panel, focus (Zain PC 3.20.77)", () => {
  it("launch classifies by app name, never the whole poem request", () => {
    expect(pcTerminal.classifyPcTask("Write a poem about rain in Notepad").op)
      .toBe("unknown");
    expect(pcTerminal.classifyPcTask("open notepad").op).toBe("open-app");
  });

  it("open-app with a poem request opens Notepad: exactly ONE terminal panel", async () => {
    const spawns: string[] = [];
    const execFile = (f: string, a: string[], _o: unknown,
      cb: (e: null, o: string, s: string) => void) => {
      if ((f + " " + a.join(" ")).includes("tasklist"))
        return cb(null, "notepad.exe 1234 Console 1 14,348 K", "");
      return cb(null, "", "");
    };
    const before = pcTerminal.terminalEvents(0).length
      ? Math.max(...pcTerminal.terminalEvents(0).map((e: any) => e.seq)) : 0;
    const r = await execute.executePlan(
      { kind: "open-app", target: "notepad",
        request: "Write a poem about rain in Notepad" },
      { platform: "win32", pcMouse: false, execFile,
        spawn: (cmd: string, args: string[]) => {
          spawns.push(cmd + " " + args.join(" ")); return spawnOk();
        } });
    expect(r.ok).toBe(true);
    expect(spawns).toHaveLength(1);
    expect(spawns.join(" ")).toContain("notepad");
    // One runPcTask = one terminal panel, labelled by the op.
    expect(r.terminalId).toBeTruthy();
    expect(r.terminalLabel).toBe("Open a PC program");
    const starts = pcTerminal.terminalEvents(before)
      .filter((e: any) => e.type === "start" && e.id === r.terminalId);
    expect(starts.length).toBeLessThanOrEqual(1);
  });

  it("focus never lands: nothing typed, noRetry, no panel storm", async () => {
    const scripts: string[] = [];
    const execFile = (f: string, a: string[], _o: unknown,
      cb: (e: null, o: string, s: string) => void) => {
      const script = decodeScript(a);
      scripts.push(script);
      if (script.includes("SendKeys")) return cb(null, "KELIK_TYPED", "");
      if (script.includes("KELIK_FOREGROUND|"))
        return cb(null, "KELIK_FOREGROUND|Kelik 3.20.77\nKELIK_FOREGROUND_PROCESS|Kelik", "");
      if (script.includes("KELIK_ELEMENT|"))
        return cb(null, "KELIK_ELEMENT|Untitled - Notepad|ControlType.TitleBar||100|100|800|28|Untitled - Notepad", "");
      if (script.includes("FindAll"))
        return cb(null, "KELIK_WINDOW|Untitled - Notepad|100|100|800|600", "");
      if (script.includes("Move-KelikMouse") || script.includes("KELIK_MOUSE_DONE"))
        return cb(null, "KELIK_MOUSE_DONE", "");
      if ((f + " " + a.join(" ")).includes("tasklist"))
        return cb(null, "notepad.exe 1234 Console 1 14,348 K", "");
      return cb(null, "", "");
    };
    const before = pcTerminal.terminalEvents(0).length
      ? Math.max(...pcTerminal.terminalEvents(0).map((e: any) => e.seq)) : 0;
    const plan = parseVoiceIntent("Write a poem about rain in Notepad");
    expect(plan.kind).toBe("open-and-type");
    const r = await execute.executePlan(plan,
      { platform: "win32", typeDelayMs: 0, execFile, spawn: spawnOk,
        readWindowText: async () => "" });
    expect(r.ok).toBe(false);
    expect(r.noRetry).toBe(true);
    expect(r.message).toContain("Nothing was typed");
    expect(scripts.some((s) => s.includes("SendKeys"))).toBe(false);
    const starts = pcTerminal.terminalEvents(before)
      .filter((e: any) => e.type === "start");
    expect(starts.length).toBeLessThanOrEqual(1);
  });

  it("focus proof by process: Untitled + notepad yes, Kelik/chrome never", () => {
    expect(pcMouse.foregroundMatchesApp("Untitled", ["notepad"], "notepad")).toBe(true);
    expect(pcMouse.foregroundMatchesApp("Untitled", ["notepad"], "chrome")).toBe(false);
    expect(pcMouse.foregroundMatchesApp("Untitled - Notepad", ["notepad"], "Kelik")).toBe(false);
    expect(pcMouse.foregroundMatchesApp("", ["word"], "WINWORD")).toBe(true);
    expect(pcMouse.parseForegroundProcess(
      "KELIK_FOREGROUND|Untitled\nKELIK_FOREGROUND_PROCESS|notepad")).toBe("notepad");
    const script = pcMouse.typeScript("rain\nfalls", ["notepad"]);
    expect(script).toContain("GetWindowThreadProcessId");
    expect(script).toContain("KELIK_WRONG_FOCUS");
  });

  it("server never recovery/self-heal retries open-and-type or an identical plan", () => {
    const server = readFileSync(
      new URL("../desktop/server.cjs", import.meta.url), "utf8");
    expect(server.match(/executedPlan\.kind !== "open-and-type"/g)?.length)
      .toBeGreaterThanOrEqual(2);
    expect(server).toContain("if (p === executedPlan) return execution;");
  });
});
