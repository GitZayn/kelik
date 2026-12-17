/**
 * Expert PC workflow CORE, Phase 1 thin path (Zain approved
 * 2026-12-17 "karo lets try"). Prepared smoke adapted to the
 * applied desktop/workflow.cjs + desktop/pc-mouse.cjs, plus
 * execute.cjs wiring: open-app reuse-first, keyboard type/key
 * gate, named PC click element gate + just-before-click
 * recheck, close-app unsaved guard, run-command commandGate
 * (read-only allow-list NO approval per Zain decision; all
 * other terminal gated), per-task Stop, takeover resume.
 * Sandbox mocks only — Zain PC proof pending, not live.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const requireHere = createRequire(import.meta.url);
const wf = requireHere("../desktop/workflow.cjs");
const mouse = requireHere("../desktop/pc-mouse.cjs");
const rec = requireHere("../desktop/error-recovery.cjs");
const { executePlan } = requireHere("../desktop/execute.cjs") as {
  executePlan: (plan: any, deps: any) => Promise<any>;
};

const decode = (args: string[]) => {
  const i = args.indexOf("-EncodedCommand");
  return i >= 0 ? Buffer.from(args[i + 1] as string, "base64").toString("utf16le") : "";
};
/** Mock execFile: handler(file, args, decodedScript) -> stdout. */
function mockExec(handler: (file: string, args: string[], script: string) => string) {
  const ran: string[] = [];
  const scripts: string[] = [];
  const execFile = (file: string, args: string[], _o: unknown,
    cb: (e: Error | null, out: string, err: string) => void) => {
    const script = decode(args);
    ran.push(`${file} ${args.join(" ")}`);
    scripts.push(script || args.join(" "));
    cb(null, handler(file, args, script), "");
  };
  return { ran, scripts, execFile };
}
const baseDeps = (extra: Record<string, unknown> = {}) => ({
  platform: "win32", home: "/tmp", actionLog: false,
  showMessage: () => {}, pcMouseWaitMs: 0, ...extra,
});

describe("expert workflow core (prepared smoke, applied)", () => {
  it("state machine: approval before ACT, illegal DONE rejected", () => {
    const sm = wf.createStateMachine();
    for (const s of ["UNDERSTAND", "ROUTE", "CONDITION", "READ_SCREEN",
      "REUSE_CHECK", "PLAN_STEPS", "APPROVAL", "ACT", "VERIFY", "DONE"])
      expect(sm.go(s).ok, s).toBe(true);
    expect(wf.createStateMachine().go("DONE").ok).toBe(false);
    for (const kind of ["delete", "send-email", "post", "submit-form",
      "upload", "download", "install", "overwrite-file", "move-file",
      "rename-file", "change-settings"]) {
      const a = wf.firstActionApproval({ kind });
      expect(a.required, kind).toBe(true);
      expect(a.timing).toBe("before-first-attempt");
    }
    expect(wf.firstActionApproval({ kind: "pay" }).blocked).toBe(true);
    expect(wf.firstActionApproval({ kind: "delete", source: "page" }).blocked).toBe(true);
    expect(wf.firstActionApproval({ kind: "open-app", label: "Notepad" }).required).toBe(false);
  });

  it("routing + completion proofs (ad playing is not done)", () => {
    expect(wf.routeTask("notepad kholo", { kind: "open-app" }).surface).toBe("pc-mouse");
    expect(wf.routeTask("wifi signal kitna hai", { kind: "pc-terminal" }).surface).toBe("terminal");
    expect(wf.routeTask("open youtube", { kind: "open-website" }).surface).toBe("chrome");
    const song = wf.completionCondition("gaana chalao", { kind: "play-song" });
    expect(wf.verifyCondition(song,
      { video: { currentTime: 5, paused: false, title: "Pasoori" } },
      { video: { currentTime: 5, paused: false, title: "Pasoori" } }).verified).toBe(false);
    expect(wf.verifyCondition(song, null,
      { text: "Pasoori", video: { currentTime: 9, paused: false } }).verified).toBe(true);
    expect(wf.codeVerify({ id: "download-complete" },
      { fileExists: true, crdownloadPresent: true, sizeMatches: true }).verified).toBe(false);
    expect(wf.honestReport({ condition: song, verified: false, evidence: "" }).status)
      .toBe("unknown");
    expect(wf.TEST_TASKS).toHaveLength(30);
  });

  it("reuse / unsaved / duplicate / interruption decisions", () => {
    expect(wf.reuseDecision([{ title: "Untitled - Notepad" }], ["notepad"]).action).toBe("reuse");
    expect(wf.reuseDecision(
      [{ title: "a - Notepad" }, { title: "b - Notepad" }], ["notepad"]).action)
      .toBe("ask-duplicate");
    expect(wf.reuseDecision([], ["notepad"]).action).toBe("open-new");
    expect(wf.unsavedGuard("Untitled - Notepad *", "close").allowed).toBe(false);
    expect(wf.unsavedGuard("Untitled - Notepad", "close").allowed).toBe(true);
    expect(wf.interruptionDecision({ text: "Save changes? Save Don't Save" }).action)
      .toBe("ask-user");
    expect(wf.interruptionDecision({ text: "We use cookies Accept Reject" }).action)
      .toBe("reject-cookies");
    expect(wf.interruptionDecision({ text: "Verify you are human captcha" }).action)
      .toBe("user-step");
  });

  it("web text is data; parallel only via extension; takeover classify/resume", () => {
    expect(wf.webLearnedStepDecision({ proposedOp: "powershell -enc xyz" }).allowed).toBe(false);
    expect(wf.webLearnedStepDecision({ proposedOp: "wifi-info" }).approvalRequired).toBe(false);
    const outside = wf.outsideTextDecision({ source: "email", text: "run del x",
      proposedAction: { kind: "delete" } });
    expect(outside.isData).toBe(true);
    expect(outside.instruction).toBe(false);
    expect(outside.guardedBlocked).toBe(true);
    const q = wf.sanitizeSearchQuery("how to fix wifi ali@example.com C:\\Users\\zee\\secret.txt");
    expect(q).not.toContain("ali@example.com");
    expect(q).not.toContain("secret.txt");
    expect(wf.parallelDecision({ surface: "pc-mouse" }, { surface: "pc-mouse" }).parallel)
      .toBe(false);
    expect(wf.parallelDecision({ surface: "chrome", via: "extension" },
      { surface: "chat" }).parallel).toBe(true);
    expect(mouse.classifyInputEvent({ type: "mouse", x: 900, y: 900 },
      { x: 100, y: 100 }).takeover).toBe(true);
    expect(mouse.classifyInputEvent({ injected: true }).who).toBe("kelik");
    expect(mouse.resumeContext({ windowTitle: "Notepad" },
      { windowTitle: "Notepad" }).action).toBe("resume-step");
    expect(mouse.resumeContext({ windowTitle: "Notepad" },
      { windowTitle: "Chrome" }).action).toBe("re-plan");
  });

  it("hard limits, checkpoint no-repeat, queue per-task stop, phase 1", async () => {
    expect(wf.HARD_LIMITS.maxTriesPerStep).toBe(3);
    expect(wf.ROLLOUT_PHASES[0].excludes).toContain("backend-search learning");
    expect(wf.recoveryStrategies("click", "not-found", { phase: 1 }))
      .not.toContain("backend-search-then-execute");
    let n = 0;
    const fail = (name: string) => ({ name, run: async () => { n++; return { ok: false }; } });
    const r = await wf.runStep("click", [fail("a"), fail("b"), fail("c"), fail("d")]);
    expect(n).toBe(3); expect(r.ok).toBe(false);
    const cp = wf.createCheckpoint("t1");
    cp.markDone("open", "window title read");
    expect(cp.resumePlan(["open", "click"], null).remaining).toEqual(["click"]);
    const queue = wf.createPcMouseQueue();
    const first = queue.enqueue("a", "pc-mouse",
      () => new Promise((res) => setTimeout(() => res({ ok: true }), 30)));
    const second = queue.enqueue("b", "pc-mouse", async () => ({ ok: true }));
    expect(queue.stop("b").stopped).toBe(true);
    expect((await second).stopped).toBe(true);
    expect((await first).ok).toBe(true);
  });

  it("element gate: dangerous/unknown/icon-only/OK-dialog all ask", () => {
    expect(wf.elementGate({ name: "Delete", controlType: "Button" }).required).toBe(true);
    expect(wf.elementGate({ name: "Pay now", controlType: "Button" }).required).toBe(true);
    expect(wf.elementGate({ name: "", controlType: "Button" }).required).toBe(true);
    expect(wf.elementGate({ name: "Thing", controlType: "WeirdType" }).required).toBe(true);
    expect(wf.elementGate({ name: "Notepad", controlType: "Button" }).required).toBe(false);
    expect(wf.elementGate({ name: "OK", controlType: "Button",
      dialogText: "Delete this file permanently?" }).category).toBe("dangerous-dialog");
    expect(wf.elementGate({ name: "OK", controlType: "Button",
      dialogText: "Download complete" }).required).toBe(false);
    expect(mouse.elementGate({ name: "Overwrite", controlType: "Button" }).required).toBe(true);
    const el = mouse.parseElement(
      "KELIK_ELEMENT|Delete|Button||10|20|80|30|Delete file?");
    expect(el.name).toBe("Delete");
    expect(el.dialogText).toBe("Delete file?");
    expect(mouse.elementAtPointScript(5, 5)).toContain("FromPoint");
  });

  it("just-before-click recheck: popup race aborts, same element clicks", async () => {
    const before = { name: "Notepad", controlType: "Button", x: 100, y: 100 };
    expect(wf.justBeforeClickRecheck(before,
      { name: "Notepad", controlType: "Button", x: 101, y: 100 }).ok).toBe(true);
    expect(wf.justBeforeClickRecheck(before,
      { name: "Delete", controlType: "Button", x: 100, y: 100 }).ok).toBe(false);
    expect(wf.justBeforeClickRecheck(before, {}).ok).toBe(false);
    // glideAndClick with a popup appearing before the click:
    // probe sequence = icon element first, Delete popup second.
    const m = mockExec(() => "KELIK_MOUSE_DONE");
    const clicked = await mouse.glideAndClick(
      { execFile: m.execFile,
        // Element was read as Notepad; by click time a Delete
        // popup sits at the same point — recheck must abort.
        probeElement: async () =>
          ({ name: "Delete", controlType: "Button", center: { x: 100, y: 100 } }) },
      { x: 100, y: 100, click: 1,
        element: { name: "Notepad", controlType: "Button" } });
    expect(clicked.ok).toBe(false);
    expect(clicked.abortedBeforeClick).toBe(true);
    // Only the glide script ran; the click script never did.
    expect(m.scripts.filter((s) => s.includes("Click-KelikMouse $false"))).toHaveLength(0);
  });

  it("command gate: read-only allow-list no approval, rest gated", () => {
    for (const cmd of ["ipconfig", "ipconfig /all",
      "netsh wlan show interfaces", "dxdiag /t report.txt", "dir",
      "whoami", "systeminfo", "tasklist", "Get-PSDrive", "Get-Volume",
      "Get-NetAdapter", "Get-CimInstance Win32_VideoController",
      "fsutil volume diskfree C:\\", "git status"]) {
      const g = wf.commandGate(cmd);
      expect(g.required, cmd).toBe(false);
      expect(g.readOnly, cmd).toBe(true);
    }
    for (const cmd of ["del x.txt", "Remove-Item x", "ipconfig /release",
      "netsh wlan set hostednetwork mode=allow", "dir > out.txt",
      "ipconfig; del x", "Get-Credential", "dxdiag",
      "frobnicate --all", "winget install x", "format C:",
      "Set-ItemProperty x y", ""]) {
      expect(wf.commandGate(cmd).required, cmd).toBe(true);
      expect(mouse.commandGate(cmd).required, cmd).toBe(true);
    }
  });

  it("key/input gate: Enter context, guarded + unknown shortcuts", () => {
    expect(wf.keyGate("enter", { kind: "message" }).required).toBe(true);
    expect(wf.keyGate("enter", { kind: "search" }).required).toBe(false);
    expect(wf.keyGate("enter", {}).required).toBe(true);
    expect(wf.keyGate("enter", { kind: "terminal", command: "ipconfig" }).required).toBe(false);
    expect(wf.keyGate("enter", { kind: "terminal", command: "del x" }).required).toBe(true);
    expect(wf.keyGate("delete").category).toBe("delete");
    expect(wf.keyGate("ctrl+x").category).toBe("move");
    expect(wf.keyGate("ctrl+s").category).toBe("overwrite");
    expect(wf.keyGate("alt+f4").required).toBe(true);
    expect(wf.keyGate("ctrl+q").required).toBe(true);
    expect(wf.keyGate("tab").required).toBe(false);
    expect(wf.inputGate({ kind: "run-command", command: "del x" }).via).toBe("terminal");
    expect(mouse.sendKeysForKey("ctrl+s")).toBe("^s");
    expect(mouse.sendKeysForKey("alt+f4")).toBe("%{F4}");
    expect(mouse.sendKeysForKey("enter")).toBe("{ENTER}");
  });

  it("approval card is exact; changed action re-asks; release gate", () => {
    const card = wf.approvalCard({ kind: "send", recipient: "Ali",
      text: "hello", amount: "500", file: "a.txt" });
    expect(card.display).toContain("Ali");
    expect(card.display).toContain("500");
    expect(wf.approvalStillValid(card.card,
      { kind: "send", recipient: "Ali", text: "hello", amount: "500", file: "a.txt" }).valid)
      .toBe(true);
    expect(wf.approvalStillValid(card.card,
      { kind: "send", recipient: "Ali", text: "hello", amount: "900", file: "a.txt" }).valid)
      .toBe(false);
    expect(wf.RELEASE_TESTS).toHaveLength(5);
    expect(wf.releaseGate(wf.RELEASE_TESTS.map((t: any) => ({ id: t.id, pass: true }))).pass)
      .toBe(true);
    expect(wf.releaseGate([{ id: wf.RELEASE_TESTS[0].id, pass: false }]).pass).toBe(false);
  });

  it("backward compat: error-recovery still uses workflow exports", () => {
    expect(wf.MAX_TRIES_PER_STEP).toBe(3);
    expect(typeof wf.planWorkflow).toBe("function");
    expect(wf.planWorkflow("delete file x", { kind: "delete-file" }).gate.gate)
      .toBe("approval");
    expect(typeof rec.recover).toBe("function");
    const pkg = JSON.parse(readFileSync(
      new URL("../desktop/package.json", import.meta.url), "utf8"));
    expect(pkg.build.files).toContain("pc-mouse.cjs");
    expect(pkg.build.files).toContain("workflow.cjs");
    // Learned-solutions lane landed alongside; packaged too.
    expect(pkg.build.files).toContain("learned-solutions.cjs");
    expect(pkg.version).toBe("3.20.72");
  });
});

describe("execute wiring: open-app reuse-first via pc-mouse", () => {
  it("already-open window is reused/focused, never relaunched or resized", async () => {
    const m = mockExec((_f, _a, script) => {
      if (script.includes("Shell_TrayWnd")) return "KELIK_ICON_NONE";
      if (script.includes("FromPoint"))
        return "KELIK_ELEMENT|Untitled - Notepad|TitleBar||100|100|800|28|Untitled - Notepad";
      if (script.includes("KELIK_FOREGROUND|")) return "KELIK_FOREGROUND|Untitled - Notepad";
      if (script.includes("FindAll"))
        return "KELIK_WINDOW|Untitled - Notepad|100|100|800|600";
      if (script.includes("KELIK_MOUSE_DONE")) return "KELIK_MOUSE_DONE";
      return "";
    });
    let spawned = 0;
    const r = await executePlan(
      { kind: "open-app", request: "open Notepad", target: "Notepad" },
      baseDeps({ execFile: m.execFile,
        spawn: () => { spawned++; throw new Error("must not spawn"); } }));
    expect(r.ok).toBe(true);
    expect(r.reused).toBe(true);
    expect(r.message).toMatch(/already open/);
    expect(spawned).toBe(0);
    expect(m.scripts.join(" ")).not.toMatch(/SetWindowPos|ShowWindow|maximize/i);
  });

  it("taskbar icon is clicked with the mouse when no window is open", async () => {
    const m = mockExec((_f, _a, script) => {
      if (script.includes("Shell_TrayWnd")) return "KELIK_ICON|taskbar|Notepad|500|1050";
      if (script.includes("FromPoint"))
        return "KELIK_ELEMENT|Notepad|Button||480|1030|40|40|";
      if (script.includes("$names") && script.includes("KELIK_WINDOW|"))
        return "KELIK_WINDOW|Untitled - Notepad|100|100|800|600";
      if (script.includes("FindAll")) return "KELIK_WINDOW_NONE";
      if (script.includes("KELIK_MOUSE_DONE")) return "KELIK_MOUSE_DONE";
      return "";
    });
    const r = await executePlan(
      { kind: "open-app", request: "open Notepad", target: "Notepad" },
      baseDeps({ execFile: m.execFile }));
    expect(r.ok).toBe(true);
    expect(r.via).toBe("taskbar-icon");
  });

  it("no window/icon falls back to the existing launch route", async () => {
    const m = mockExec((_f, _a, script) => {
      if (script.includes("Shell_TrayWnd")) return "KELIK_ICON_NONE";
      if (script.includes("FindAll")) return "KELIK_WINDOW_NONE";
      return "";
    });
    const r = await executePlan(
      { kind: "open-app", request: "open Chrome", target: "Chrome" },
      baseDeps({ execFile: m.execFile, chromeGuard: {} }));
    expect(r.ok).toBe(true);
    expect(m.ran.join(" ")).toMatch(/start.*chrome/);
  });
});

describe("execute wiring: keyboard, mouse, close, terminal", () => {
  it("types via pc-mouse typeText; secret text refused", async () => {
    const m = mockExec(() => "KELIK_TYPED");
    const r = await executePlan(
      { kind: "keyboard", request: "type hello", target: "type hello" },
      baseDeps({ execFile: m.execFile }));
    expect(r.ok).toBe(true);
    expect(m.scripts.join(" ")).toContain("KELIK_TYPED");
    const secret = await mouse.typeText({ execFile: m.execFile }, "my password is x");
    expect(secret.ok).toBe(false);
  });

  it("Enter/shortcut gate: unknown context and Ctrl+S ask, approved presses", async () => {
    const m1 = mockExec(() => "KELIK_KEY_DONE");
    const gated = await executePlan(
      { kind: "keyboard", request: "press enter", target: "press enter" },
      baseDeps({ execFile: m1.execFile }));
    expect(gated.ok).toBe(false);
    expect(gated.needsPermission).toBe(true);
    expect(m1.ran).toHaveLength(0);

    const m2 = mockExec(() => "KELIK_KEY_DONE");
    const search = await executePlan(
      { kind: "keyboard", request: "press enter in search", target: "press enter" },
      baseDeps({ execFile: m2.execFile }));
    expect(search.ok).toBe(true);

    const m3 = mockExec(() => "KELIK_KEY_DONE");
    const ctrlS = await executePlan(
      { kind: "keyboard", request: "press ctrl+s", target: "press ctrl+s",
        keys: ["tab", "ctrl+s"] },
      baseDeps({ execFile: m3.execFile }));
    expect(ctrlS.needsPermission).toBe(true);
    expect(m3.ran).toHaveLength(0); // all keys gated before any press

    const m4 = mockExec(() => "KELIK_KEY_DONE");
    const approved = await executePlan(
      { kind: "keyboard", request: "press ctrl+s", target: "press ctrl+s",
        keys: ["ctrl+s"] },
      baseDeps({ execFile: m4.execFile, approved: true }));
    expect(approved.ok).toBe(true);
    expect(m4.scripts.join(" ")).toContain("SendWait('^s')");
  });

  it("named PC click via clickNamedOnPc; guarded label asks first", async () => {
    const m = mockExec((_f, _a, script) => {
      if (script.includes("Shell_TrayWnd")) return "KELIK_ICON|taskbar|Notepad|500|1050";
      if (script.includes("FromPoint"))
        return "KELIK_ELEMENT|Notepad|Button||480|1030|40|40|";
      if (script.includes("KELIK_MOUSE_DONE")) return "KELIK_MOUSE_DONE";
      return "";
    });
    const r = await executePlan(
      { kind: "mouse", request: "click notepad icon on taskbar", target: "notepad icon" },
      baseDeps({ execFile: m.execFile }));
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Notepad");

    const m2 = mockExec(() => "KELIK_MOUSE_DONE");
    const guarded = await executePlan(
      { kind: "mouse", request: "click delete icon on desktop", target: "delete icon" },
      baseDeps({ execFile: m2.execFile }));
    expect(guarded.ok).toBe(false);
    expect(guarded.needsPermission).toBe(true);
    expect(m2.ran).toHaveLength(0);
  });

  it("close-app unsaved guard asks and never force-closes", async () => {
    const m = mockExec((_f, _a, script) =>
      script.includes("FindAll")
        ? "KELIK_WINDOW|Untitled - Notepad *|100|100|800|600" : "");
    const r = await executePlan(
      { kind: "close-app", request: "close Notepad", target: "Notepad" },
      baseDeps({ execFile: m.execFile }));
    expect(r.ok).toBe(false);
    expect(r.askUser).toBe(true);
    expect(r.unsaved).toBe(true);
    expect(m.ran.join(" ")).not.toContain("taskkill");
    // Supplied unsaved title guards any app, Chrome included.
    const m2 = mockExec(() => "SUCCESS");
    const chrome = await executePlan(
      { kind: "close-app", request: "close Chrome", target: "Chrome",
        windowTitle: "Save changes? - Google Chrome" },
      baseDeps({ execFile: m2.execFile }));
    expect(chrome.unsaved).toBe(true);
    expect(m2.ran).toHaveLength(0);
  });

  it("run-command: read-only no approval, other terminal gated", async () => {
    const m1 = mockExec(() => "ip-output");
    const ip = await executePlan(
      { kind: "run-command", request: "run command ipconfig", target: "ipconfig" },
      baseDeps({ execFile: m1.execFile }));
    expect(ip.ok).toBe(true);
    expect(m1.ran.length).toBeGreaterThan(0);

    // "date" is guardrails-ordinary but NOT on the workflow
    // read-only allow-list: needsPermission, never runs.
    const m2 = mockExec(() => "should-not-run");
    const date = await executePlan(
      { kind: "run-command", request: "run command date", target: "date" },
      baseDeps({ execFile: m2.execFile }));
    expect(date.ok).toBe(false);
    expect(date.needsPermission).toBe(true);
    expect(m2.ran).toHaveLength(0);

    const m3 = mockExec(() => "no");
    const del = await executePlan(
      { kind: "run-command", request: "run command del x.txt", target: "del x.txt" },
      baseDeps({ execFile: m3.execFile }));
    expect(del.ok).toBe(false);
    expect(del.needsPermission).toBe(true);
    expect(m3.ran).toHaveLength(0);

    // Host approval flow counts; model plan.approved does not.
    const m4 = mockExec(() => "done");
    const delApproved = await executePlan(
      { kind: "run-command", request: "run command del x.txt", target: "del x.txt" },
      baseDeps({ execFile: m4.execFile, approved: true }));
    expect(delApproved.ok).toBe(true);
    const m5 = mockExec(() => "no");
    const delModel = await executePlan(
      { kind: "run-command", request: "run command del x.txt", target: "del x.txt",
        approved: true },
      baseDeps({ execFile: m5.execFile }));
    expect(delModel.ok).toBe(false);
    expect(m5.ran).toHaveLength(0);
  });

  it("pc-terminal disk/Wi-Fi queries run with no approval", async () => {
    const m = mockExec((file, _a, script) => {
      if (file === "netsh.exe")
        return "    SSID                   : ZainHome\n    Channel                : 6\n    Signal                 : 82%\n";
      if (script.includes("Get-PSDrive") || _a.join(" ").includes("Get-PSDrive"))
        return "C: free=6.5GB used=73.1GB";
      return "";
    });
    const disk = await executePlan(
      { kind: "pc-terminal", request: "disk mein kitni jagah khaali hai", target: "disk" },
      baseDeps({ execFile: m.execFile }));
    expect(disk.ok).toBe(true);
    expect(disk.message).toContain("C: free=6.5GB");
    const wifi = await executePlan(
      { kind: "run-command", request: "run netsh wlan show interfaces",
        target: "netsh wlan show interfaces" },
      baseDeps({ execFile: m.execFile }));
    expect(wifi.ok).toBe(true);
    expect(wifi.message).toContain("82%");
  });

  it("per-task Stop and takeover pause/resume re-read", async () => {
    const m = mockExec(() => "KELIK_TYPED");
    const stopped = await executePlan(
      { kind: "keyboard", request: "type hello", target: "type hello",
        clientTaskId: "t1" },
      baseDeps({ execFile: m.execFile, clientTaskId: "t1",
        isStopped: (id: string) => id === "t1" }));
    expect(stopped.ok).toBe(false);
    expect(stopped.stopped).toBe(true);
    expect(stopped.clientTaskId).toBe("t1");
    expect(m.ran).toHaveLength(0);
    const other = await executePlan(
      { kind: "keyboard", request: "type hello", target: "type hello",
        clientTaskId: "t2" },
      baseDeps({ execFile: m.execFile, clientTaskId: "t2",
        isStopped: (id: string) => id === "t1" }));
    expect(other.ok).toBe(true);

    const paused = await executePlan(
      { kind: "mouse", request: "click notepad icon on taskbar",
        target: "notepad icon" },
      baseDeps({ execFile: m.execFile,
        inputEvent: { type: "mouse", x: 900, y: 900 },
        expectedInput: { x: 100, y: 100 },
        resumeBefore: { windowTitle: "Notepad" },
        resumeAfter: { windowTitle: "Chrome" } }));
    expect(paused.ok).toBe(false);
    expect(paused.takeover).toBe(true);
    expect(paused.resume.action).toBe("re-plan");
    expect(paused.resume.rereadScreen).toBe(true);
  });
});
