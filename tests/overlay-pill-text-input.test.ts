import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const overlay = require("../desktop/overlay.cjs");
const { createOverlay, buildOverlayHtml, overlayBounds } = overlay;

function fakeElectron() {
  const windows: any[] = [];
  class FakeBrowserWindow {
    opts: any; bounds: any; loaded: string[] = [];
    focusableLog: boolean[] = []; focused = 0; blurred = 0;
    handlers: Record<string, Function> = {};
    webContents: any;
    constructor(opts: any) {
      this.opts = opts;
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      const self = this;
      this.webContents = {
        on: (n: string, f: Function) => { self.handlers[n] = f; },
        setWindowOpenHandler: () => {},
      };
      windows.push(this);
    }
    loadURL(u: string) { this.loaded.push(u); return Promise.resolve(); }
    setBounds(b: any) { this.bounds = b; }
    setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {}
    setFocusable(v: boolean) { this.focusableLog.push(v); }
    focus() { this.focused += 1; }
    blur() { this.blurred += 1; }
    showInactive() {} show() {} hide() {} close() {}
    on(n: string, f: Function) { this.handlers[n] = f; }
    isDestroyed() { return false; }
    html() {
      const last = this.loaded[this.loaded.length - 1] || "";
      return decodeURIComponent(last.replace(/^data:text\/html;charset=utf-8,/, ""));
    }
  }
  return { BrowserWindow: FakeBrowserWindow,
    screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
    windows };
}

describe("floating pill text input (Zain 2026-12-18)", () => {
  it("closed pill shows Type + Stop + Kelik icon, English only, no input", () => {
    const html = buildOverlayHtml({ mode: "working", step: "Opening YouTube", taskId: 7, clientTaskId: "a" });
    expect(html).toContain(">Type<");
    expect(html).toContain('href="kelik-overlay://type"');
    expect(html).toContain(">Stop<");
    expect(html).toContain('aria-label="Kelik"');
    expect(html).not.toContain("id=\"pill-input\"");
  });

  it("open input: text bar + Send + Stop for that task, wider bounds", () => {
    const state = { mode: "working", step: "Opening YouTube", taskId: 7, clientTaskId: "a", inputOpen: true };
    const html = buildOverlayHtml(state);
    expect(html).toContain('id="pill-input"');
    expect(html).toContain('placeholder="Type a command for Kelik"');
    expect(html).toContain(">Send<");
    expect(html).toContain("kelik-overlay://stop?taskId=7");
    expect(html).toContain("Escape");
    expect(html).toContain("kelik-overlay://close-input");
    expect(overlayBounds({ x: 0, y: 0, width: 1920, height: 1040 }, state).width).toBe(620);
  });

  it("focus is taken only after Type click; Esc returns it", () => {
    const fake = fakeElectron();
    const pill = createOverlay({ ...fake, onStop: () => {}, onOpen: () => {}, onSend: () => {} });
    pill.show({ mode: "working", step: "Opening YouTube", taskId: 7 });
    const win = fake.windows[0];
    expect(win.opts.focusable).toBe(false);
    expect(win.focused).toBe(0);
    pill.handleUrl("kelik-overlay://type");
    expect(win.focusableLog).toEqual([true]);
    expect(win.focused).toBe(1);
    expect(win.html()).toContain("pill-input");
    pill.handleUrl("kelik-overlay://close-input");
    expect(win.focusableLog).toEqual([true, false]);
    expect(win.blurred).toBe(1);
    expect(win.html()).not.toContain("id=\"pill-input\"");
    expect(win.html()).toContain(">Type<");
  });

  it("send delivers exact text, closes input, empty send does nothing", () => {
    const fake = fakeElectron();
    const sent: string[] = [];
    const pill = createOverlay({ ...fake, onSend: (t: string) => sent.push(t) });
    pill.show({ mode: "working", taskId: 7 });
    pill.handleUrl("kelik-overlay://type");
    pill.handleUrl("kelik-overlay://send?text=" + encodeURIComponent("song change kardo"));
    expect(sent).toEqual(["song change kardo"]);
    expect(pill.currentState().inputOpen).toBe(false);
    pill.handleUrl("kelik-overlay://send?text=%20%20");
    expect(sent).toEqual(["song change kardo"]);
  });

  it("status tick while typing does not wipe the input", () => {
    const fake = fakeElectron();
    const pill = createOverlay({ ...fake, onSend: () => {} });
    pill.show({ mode: "working", step: "Opening YouTube", taskId: 7 });
    pill.handleUrl("kelik-overlay://type");
    const loads = fake.windows[0].loaded.length;
    pill.update({ mode: "working", step: "Playing video", taskId: 7 });
    expect(fake.windows[0].loaded.length).toBe(loads);
    expect(pill.currentState().inputOpen).toBe(true);
  });

  it("main wires onSend through /api/voice as its own task", () => {
    const main = readFileSync(join(process.cwd(), "desktop/main.cjs"), "utf8");
    expect(main).toContain("onSend:");
    expect(main).toContain("sendPillCommand");
    expect(main).toContain('localUrl + "api/voice"');
    expect(main).toContain("Needs approval in Kelik");
  });
});
