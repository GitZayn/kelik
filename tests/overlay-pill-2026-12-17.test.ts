import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const overlay = require("../desktop/overlay.cjs");
const { createTaskManager } = require("../desktop/task-manager.cjs");
const {
  createOverlay, buildOverlayHtml, pillLabel, pillShowsStop,
  overlayBounds, normalizeState, PILL_HEIGHT,
} = overlay;

/** Fake Electron BrowserWindow + screen: records everything the
 * overlay asks for, no GUI. Sandbox proof only — the real pill
 * still needs Zain's PC check after the installer. */
function fakeElectron(workArea = { x: 0, y: 0, width: 1920, height: 1040 }) {
  const windows: any[] = [];
  class FakeBrowserWindow {
    opts: any; bounds: any; loaded: string[] = []; shown = 0;
    shownInactive = 0; hidden = 0; closed = false; alwaysOnTop: any = null;
    handlers: Record<string, Function> = {};
    windowOpenHandler: Function | null = null;
    webContents: any;
    constructor(opts: any) {
      this.opts = opts;
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      const self = this;
      this.webContents = {
        on: (name: string, fn: Function) => { self.handlers[name] = fn; },
        setWindowOpenHandler: (fn: Function) => { self.windowOpenHandler = fn; },
      };
      windows.push(this);
    }
    loadURL(url: string) { this.loaded.push(url); return Promise.resolve(); }
    setBounds(b: any) { this.bounds = b; }
    setAlwaysOnTop(flag: boolean, level: string) { this.alwaysOnTop = [flag, level]; }
    setVisibleOnAllWorkspaces() {}
    show() { this.shown += 1; }
    showInactive() { this.shownInactive += 1; }
    hide() { this.hidden += 1; }
    close() { this.closed = true; if (this.handlers.closed) this.handlers.closed(); }
    on(name: string, fn: Function) { this.handlers[name] = fn; }
    isDestroyed() { return this.closed; }
    html() {
      const last = this.loaded[this.loaded.length - 1] || "";
      return decodeURIComponent(last.replace(/^data:text\/html;charset=utf-8,/, ""));
    }
  }
  const screen = { getPrimaryDisplay: () => ({ workArea }) };
  return { BrowserWindow: FakeBrowserWindow, screen, windows };
}

describe("floating pill state -> html (English UI only)", () => {
  it("Listening: label, animated bars, mascot, no Stop (no task to stop)", () => {
    const html = buildOverlayHtml({ mode: "listening" });
    expect(pillLabel({ mode: "listening" })).toBe("Listening");
    expect(html).toContain(">Listening<");
    expect(html).toContain('class="bars"');
    expect(html).toContain('aria-label="Kelik"');
    expect(html).not.toContain("head.png");
    expect(html).not.toContain(">Stop<");
    expect(pillShowsStop({ mode: "listening" })).toBe(false);
  });

  it("Working with a short step, Stop carries that task's ids", () => {
    const state = { mode: "working", step: "Opening Notepad", taskId: 7, clientTaskId: "chat-abc" };
    expect(pillLabel(state)).toBe("Working · Opening Notepad");
    const html = buildOverlayHtml(state, {});
    expect(html).toContain("Working · Opening Notepad");
    expect(html).toContain(">Stop<");
    expect(html).toContain("kelik-overlay://stop?taskId=7&amp;clientTaskId=chat-abc");
    expect(html).toContain('href="kelik-overlay://open"');
    expect(pillShowsStop(state)).toBe(true);
  });

  it("Paused on user takeover, Stop still offered", () => {
    expect(pillLabel({ mode: "paused", step: "You have control" }))
      .toBe("Paused · You have control");
    expect(pillLabel({ mode: "paused" })).toBe("Paused · You have control");
    const html = buildOverlayHtml({ mode: "paused", taskId: 3 }, {});
    expect(html).toContain("Paused");
    expect(html).toContain(">Stop<");
  });

  it("step text is shortened and escaped; remote mascot URLs are dropped", () => {
    const html = buildOverlayHtml(
      { mode: "working", step: `<script>alert(1)</script> ${"x".repeat(80)}` },
      { mascotUrl: "https://evil.example/x.png" });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("evil.example");
    expect(normalizeState({ mode: "working", step: "y".repeat(90) }).step.length)
      .toBeLessThanOrEqual(44);
    expect(pillLabel({ mode: "idle" })).toBe("");
    expect(normalizeState({ mode: "nonsense" }).mode).toBe("working");
  });

  it("bounds: top-center of the primary work area, small height, never centre", () => {
    const area = { x: 1920, y: 0, width: 1920, height: 1040 }; // second monitor offset
    const b = overlayBounds(area, { mode: "working", step: "Opening Notepad" });
    expect(b.height).toBe(PILL_HEIGHT);
    expect(b.y).toBe(area.y + 12);
    expect(Math.abs(b.x + b.width / 2 - (area.x + area.width / 2))).toBeLessThanOrEqual(1);
    expect(b.y + b.height).toBeLessThan(area.height / 4);
    const narrow = overlayBounds({ x: 0, y: 0, width: 320, height: 600 },
      { mode: "working", step: "A very long step label that keeps going on" });
    expect(narrow.width).toBeLessThanOrEqual(320 - 24);
    expect(narrow.x).toBeGreaterThanOrEqual(0);
  });
});

describe("floating pill window show/hide with a fake BrowserWindow", () => {
  it("creates one frameless always-on-top non-focusable window, reuses it, hides when idle", () => {
    const fake = fakeElectron();
    const pill = createOverlay({
      BrowserWindow: fake.BrowserWindow, screen: fake.screen,
      mascotUrl: "file:///kelik/head.png", onStop: () => {}, onOpen: () => {},
    });
    expect(pill.isVisible()).toBe(false);
    expect(fake.windows.length).toBe(0); // lazy: no window while idle

    expect(pill.show({ mode: "working", step: "Opening Notepad", taskId: 1 })).toBe(true);
    expect(fake.windows.length).toBe(1);
    const win = fake.windows[0];
    expect(win.opts.frame).toBe(false);
    expect(win.opts.transparent).toBe(true);
    expect(win.opts.alwaysOnTop).toBe(true);
    expect(win.opts.skipTaskbar).toBe(true);
    expect(win.opts.focusable).toBe(false);
    expect(win.opts.show).toBe(false);
    expect(win.opts.webPreferences.nodeIntegration).toBe(false);
    expect(win.opts.webPreferences.contextIsolation).toBe(true);
    expect(win.alwaysOnTop).toEqual([true, "screen-saver"]);
    expect(win.shownInactive).toBe(1); // appears without stealing focus
    expect(win.shown).toBe(0);
    expect(win.html()).toContain("Working · Opening Notepad");
    expect(pill.isVisible()).toBe(true);

    // Update in place: same window, new label, still top-center.
    pill.update({ mode: "paused", step: "You have control" });
    expect(fake.windows.length).toBe(1);
    expect(win.html()).toContain("Paused · You have control");
    expect(win.bounds.y).toBe(12);
    expect(Math.abs(win.bounds.x + win.bounds.width / 2 - 960)).toBeLessThanOrEqual(1);
    // Task identity survives a status tick that omits it.
    expect(pill.currentState().taskId).toBe(1);

    // Identical update does not reload (no flicker).
    const loads = win.loaded.length;
    pill.update({ mode: "paused", step: "You have control", taskId: 1 });
    expect(win.loaded.length).toBe(loads);

    pill.hide();
    expect(pill.isVisible()).toBe(false);
    expect(win.hidden).toBeGreaterThan(0);
    expect(pill.currentState().mode).toBe("idle");

    // Idle show stays hidden; listening shows again on same window.
    expect(pill.show({ mode: "idle" })).toBe(false);
    expect(pill.isVisible()).toBe(false);
    pill.show({ mode: "listening" });
    expect(fake.windows.length).toBe(1);
    expect(win.html()).toContain(">Listening<");

    pill.destroy();
    expect(win.closed).toBe(true);
    expect(pill.isVisible()).toBe(false);
  });
});

describe("floating pill clicks: Stop is per-task, body opens Kelik", () => {
  it("Stop click cancels only that task (clientTaskId), the parallel task keeps running", () => {
    const tasks = createTaskManager();
    const a = tasks.begin("open notepad", "chat-1", "", "client-a");
    const b = tasks.begin("play a song", "chat-2", "", "client-b");
    const fake = fakeElectron();
    const stops: any[] = [];
    const pill = createOverlay({
      BrowserWindow: fake.BrowserWindow, screen: fake.screen,
      // Same wiring shape as main.cjs stopOverlayTask.
      onStop: ({ taskId, clientTaskId }: any) => {
        stops.push({ taskId, clientTaskId });
        if (clientTaskId) tasks.cancelByClientId(clientTaskId, "stop");
        else if (taskId != null) tasks.cancel(taskId, "stop");
      },
      onOpen: () => {},
    });
    pill.show({ mode: "working", step: "Opening Notepad", taskId: a.id, clientTaskId: "client-a" });

    // Simulate the Stop link navigation the window intercepts.
    const win = fake.windows[0];
    let prevented = false;
    win.handlers["will-navigate"](
      { preventDefault: () => { prevented = true; } },
      `kelik-overlay://stop?taskId=${a.id}&clientTaskId=client-a`);
    expect(prevented).toBe(true);
    expect(stops).toEqual([{ taskId: a.id, clientTaskId: "client-a" }]);
    expect(a.cancelled()).toBe(true);
    expect(b.cancelled()).toBe(false); // other parallel task untouched
  });

  it("pill body click opens Kelik; unknown URLs are not overlay actions", () => {
    const fake = fakeElectron();
    let opens = 0;
    const pill = createOverlay({
      BrowserWindow: fake.BrowserWindow, screen: fake.screen,
      onStop: () => { throw new Error("stop must not fire on open"); },
      onOpen: () => { opens += 1; },
    });
    pill.show({ mode: "working", step: "Searching the web", taskId: 9 });
    const win = fake.windows[0];
    expect(win.windowOpenHandler({ url: "kelik-overlay://open" }))
      .toEqual({ action: "deny" });
    expect(opens).toBe(1);
    expect(pill.handleUrl("https://example.com/")).toBe(false);
    expect(pill.handleUrl("kelik-overlay://bogus")).toBe(false);
    expect(opens).toBe(1);
  });

  it("Stop with no ids in the URL falls back to the pill's current task only", () => {
    const stops: any[] = [];
    const fake = fakeElectron();
    const pill = createOverlay({
      BrowserWindow: fake.BrowserWindow, screen: fake.screen,
      onStop: (info: any) => stops.push(info), onOpen: () => {},
    });
    pill.show({ mode: "paused", step: "You have control", taskId: 42, clientTaskId: "c-42" });
    expect(pill.handleUrl("kelik-overlay://stop")).toBe(true);
    expect(stops[0].taskId).toBe(42);
    expect(stops[0].clientTaskId).toBe("c-42");
  });
});

describe("floating pill wiring in main.cjs (source check)", () => {
  const main = readFileSync(join(process.cwd(), "desktop", "main.cjs"), "utf8");

  it("main creates the pill from overlay.cjs; Kelik icon is inline SVG", () => {
    expect(main).toContain('require("./overlay.cjs")');
    expect(main).not.toContain("avatar/head.png");
    const overlay = readFileSync(join(process.cwd(), "desktop", "overlay.cjs"), "utf8");
    expect(overlay).toContain("kelikIconSvg");
    expect(overlay).not.toContain("head.png");
  });

  it("server and pill share one task manager; Stop cancels by clientTaskId/taskId", () => {
    expect(main).toContain("tasks: overlayTasks");
    expect(main).toContain("overlayTasks.cancelByClientId(clientTaskId");
    expect(main).toContain("overlayTasks.cancel(taskId");
  });

  it("working/listening/paused hooks and hide-on-finish are wired", () => {
    expect(main).toContain('overlayShow({ mode: "listening" })');
    expect(main).toContain('mode: owner === "user" ? "paused" : "working"');
    expect(main).toContain("overlayRefreshAfterTask(task ? task.id : null)");
    expect(main).toContain("planStepLabel(plan)");
  });
});
