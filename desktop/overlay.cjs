"use strict";
/**
 * Top-center floating pill (Zain 2026-12-17, reference image):
 * while Kelik is using the PC, a small dark rounded pill floats
 * centered at the top of the primary display — mascot +
 * Listening / Working / Paused status + Stop. It never covers
 * the centre work area, never takes keyboard focus, and is
 * hidden when Kelik is idle or done.
 *
 * Clicks without a preload/IPC surface: the pill body and the
 * Stop button are links to kelik-overlay://open and
 * kelik-overlay://stop?... which this module intercepts on
 * will-navigate / window-open and turns into onOpen / onStop
 * callbacks. Stop carries THAT task's id (taskId and/or
 * clientTaskId) so cancelling one parallel task never touches
 * another. The page itself has no Node access and loads only
 * the mascot image file handed in by main.cjs.
 *
 * English UI only. Pure helpers (normalizeState, pillLabel,
 * buildOverlayHtml, overlayBounds) are exported for tests;
 * createOverlay takes injected { BrowserWindow, screen } so
 * tests can drive it with a fake window — no Electron needed.
 */

const PILL_HEIGHT = 56;
const PILL_TOP_GAP = 12;
const PILL_MIN_WIDTH = 250;
const PILL_MAX_WIDTH = 460;
const MODES = new Set(["listening", "working", "paused", "idle"]);

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Short single-line step text for the pill ("Opening Notepad"). */
function shortStep(step, max = 44) {
  let text = String(step == null ? "" : step).replace(/\s+/g, " ").trim();
  text = text.replace(/[.。…]+$/u, "").trim();
  if (text.length > max) text = text.slice(0, max - 1).trimEnd() + "…";
  return text;
}

function normalizeState(state) {
  const s = state && typeof state === "object" ? state : {};
  const mode = MODES.has(s.mode) ? s.mode : "working";
  const taskId = typeof s.taskId === "number" && Number.isFinite(s.taskId) ? s.taskId : null;
  const clientTaskId = s.clientTaskId == null || s.clientTaskId === ""
    ? null : String(s.clientTaskId).slice(0, 120);
  return { mode, step: shortStep(s.step), taskId, clientTaskId };
}

/** The one status line the pill shows. English only. */
function pillLabel(state) {
  const s = normalizeState(state);
  if (s.mode === "listening") return "Listening";
  if (s.mode === "paused") return s.step ? `Paused · ${s.step}` : "Paused · You have control";
  if (s.mode === "idle") return "";
  return s.step ? `Working · ${s.step}` : "Working";
}

/** Stop is offered only when there is a task to stop: while
 * working or paused. Listening has no task behind it, so no
 * Stop button that would pretend to cancel the microphone. */
function pillShowsStop(state) {
  const s = normalizeState(state);
  return s.mode === "working" || s.mode === "paused";
}

function pillWidth(state) {
  const label = pillLabel(state);
  // Mascot + gaps + label at ~7px/char + Stop button.
  const wanted = 58 + label.length * 7 + (pillShowsStop(state) ? 92 : 28);
  return Math.max(PILL_MIN_WIDTH, Math.min(PILL_MAX_WIDTH, Math.round(wanted)));
}

/** Top-center of the given work area; small height, never the
 * centre of the screen. Width clamps to the display. */
function overlayBounds(workArea, state) {
  const area = workArea && typeof workArea === "object"
    ? workArea : { x: 0, y: 0, width: 1280, height: 800 };
  const width = Math.max(200, Math.min(pillWidth(state), Math.max(200, area.width - 24)));
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + PILL_TOP_GAP),
    width,
    height: PILL_HEIGHT,
  };
}

function safeMascotUrl(url) {
  const value = String(url || "");
  // Only a local file or an inline image main.cjs handed us.
  return /^(file:|data:image\/)/i.test(value) ? value : "";
}

function stopHref(state) {
  const s = normalizeState(state);
  const params = new URLSearchParams();
  if (s.taskId != null) params.set("taskId", String(s.taskId));
  if (s.clientTaskId) params.set("clientTaskId", s.clientTaskId);
  const query = params.toString();
  return "kelik-overlay://stop" + (query ? `?${query}` : "");
}

/** Pure state -> full HTML document for the pill window. */
function buildOverlayHtml(state, options = {}) {
  const s = normalizeState(state);
  const label = pillLabel(s);
  const mascot = safeMascotUrl(options.mascotUrl);
  const mascotHtml = mascot
    ? `<img class="mascot" src="${escapeHtml(mascot)}" alt="">`
    : `<span class="mascot mascot-fallback" aria-hidden="true">`
      + `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg></span>`;
  const indicator = s.mode === "listening"
    ? `<span class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`
    : `<span class="dot dot-${s.mode}" aria-hidden="true"></span>`;
  const stopHtml = pillShowsStop(s)
    ? `<a class="stop" href="${escapeHtml(stopHref(s))}" aria-label="Stop this task">`
      + `<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>`
      + `<span>Stop</span></a>`
    : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">`
    + `<title>Kelik</title><style>`
    + `*{box-sizing:border-box;margin:0;padding:0}`
    + `html,body{background:transparent;overflow:hidden;height:100%}`
    + `body{font-family:system-ui,"Segoe UI",sans-serif;-webkit-user-select:none;user-select:none}`
    + `.pill{display:flex;align-items:center;gap:10px;height:${PILL_HEIGHT - 8}px;margin:4px;`
    + `padding:6px 8px 6px 10px;background:rgba(17,26,22,.96);color:#fff;`
    + `border:1px solid rgba(255,255,255,.16);border-radius:999px;`
    + `box-shadow:0 8px 28px rgba(0,0,0,.45)}`
    + `.open{display:flex;align-items:center;gap:10px;flex:1;min-width:0;`
    + `color:inherit;text-decoration:none;cursor:pointer}`
    + `.mascot{width:36px;height:36px;border-radius:50%;object-fit:cover;object-position:top;`
    + `background:#17352b;flex:none}`
    + `.mascot-fallback{display:flex;align-items:center;justify-content:center;color:#9fd8bd}`
    + `.label{font-size:14px;font-weight:600;letter-spacing:.01em;white-space:nowrap;`
    + `overflow:hidden;text-overflow:ellipsis;min-width:0}`
    + `.dot{width:9px;height:9px;border-radius:50%;flex:none;background:#35d07f}`
    + `.dot-working{animation:pulse 1.4s ease-in-out infinite}`
    + `.dot-paused{background:#ffb020}`
    + `@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}`
    + `.bars{display:flex;align-items:flex-end;gap:2.5px;height:16px;flex:none}`
    + `.bars i{width:3px;border-radius:2px;background:#35d07f;animation:bar 1s ease-in-out infinite}`
    + `.bars i:nth-child(1){height:7px}.bars i:nth-child(2){height:14px;animation-delay:.15s}`
    + `.bars i:nth-child(3){height:10px;animation-delay:.3s}.bars i:nth-child(4){height:15px;animation-delay:.45s}`
    + `@keyframes bar{0%,100%{transform:scaleY(.55)}50%{transform:scaleY(1)}}`
    + `.stop{display:flex;align-items:center;gap:6px;flex:none;color:#fff;text-decoration:none;`
    + `font-size:13px;font-weight:700;background:rgba(255,90,90,.18);`
    + `border:1px solid rgba(255,120,120,.55);border-radius:999px;padding:7px 14px;cursor:pointer}`
    + `.stop:hover{background:rgba(255,90,90,.34)}`
    + `</style></head><body><div class="pill" role="status" aria-label="${escapeHtml(label)}">`
    + `<a class="open" href="kelik-overlay://open" aria-label="Open Kelik">${mascotHtml}`
    + `${indicator}<span class="label">${escapeHtml(label)}</span></a>`
    + `${stopHtml}</div></body></html>`;
}

/**
 * createOverlay({ BrowserWindow, screen, onStop, onOpen, mascotUrl })
 * -> { show(state), update(state), hide(), destroy(), isVisible(),
 *      currentState(), handleUrl(url) }
 * The window is created lazily on first show and reused.
 */
function createOverlay(deps = {}) {
  const { BrowserWindow, screen, onStop, onOpen } = deps;
  const mascotUrl = safeMascotUrl(deps.mascotUrl);
  let win = null;
  let state = normalizeState({ mode: "idle" });
  let lastHtml = "";
  let visible = false;

  function workArea() {
    try {
      const display = screen && screen.getPrimaryDisplay
        ? screen.getPrimaryDisplay() : null;
      if (display && display.workArea) return display.workArea;
      if (display && display.bounds) return display.bounds;
    } catch { /* fall through to the default area */ }
    return { x: 0, y: 0, width: 1280, height: 800 };
  }

  function ensureWindow() {
    if (win && !(win.isDestroyed && win.isDestroyed())) return win;
    if (typeof BrowserWindow !== "function") return null;
    win = new BrowserWindow({
      ...overlayBounds(workArea(), state),
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      alwaysOnTop: true,
      skipTaskbar: true,
      // Not focusable: the pill never steals the keyboard from
      // the app Kelik is working in. Stop/open are mouse clicks
      // on links, which still land on a non-focusable window.
      focusable: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      hasShadow: false,
      show: false,
      title: "Kelik",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    try { if (win.setAlwaysOnTop) win.setAlwaysOnTop(true, "screen-saver"); } catch {}
    try {
      if (win.setVisibleOnAllWorkspaces) {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      }
    } catch {}
    const contents = win.webContents;
    if (contents && contents.on) {
      contents.on("will-navigate", (event, url) => {
        if (handleUrl(url) && event && event.preventDefault) event.preventDefault();
      });
      if (contents.setWindowOpenHandler) {
        contents.setWindowOpenHandler(({ url }) => {
          handleUrl(url);
          return { action: "deny" };
        });
      }
    }
    if (win.on) win.on("closed", () => { win = null; visible = false; lastHtml = ""; });
    return win;
  }

  function render() {
    const html = buildOverlayHtml(state, { mascotUrl });
    if (html === lastHtml) return;
    lastHtml = html;
    try {
      const loaded = win.loadURL(
        "data:text/html;charset=utf-8," + encodeURIComponent(html));
      if (loaded && loaded.catch) loaded.catch(() => {});
    } catch { /* a failed paint must never break the task */ }
  }

  function show(nextState) {
    state = normalizeState(nextState);
    if (state.mode === "idle") { hide(); return false; }
    if (!ensureWindow()) return false;
    try { if (win.setBounds) win.setBounds(overlayBounds(workArea(), state)); } catch {}
    render();
    try {
      // showInactive: appear without taking focus.
      if (win.showInactive) win.showInactive(); else if (win.show) win.show();
    } catch {}
    visible = true;
    return true;
  }

  function update(nextState) {
    const next = normalizeState(nextState);
    if (next.mode === "idle") { hide(); return false; }
    // Keep the task identity when a status tick omits it, so
    // Stop always names the task the pill is showing.
    if (next.taskId == null) next.taskId = state.taskId;
    if (!next.clientTaskId) next.clientTaskId = state.clientTaskId;
    if (!visible || !win) return show(next);
    state = next;
    try { if (win.setBounds) win.setBounds(overlayBounds(workArea(), state)); } catch {}
    render();
    return true;
  }

  function hide() {
    state = normalizeState({ mode: "idle" });
    visible = false;
    if (win && !(win.isDestroyed && win.isDestroyed())) {
      try { if (win.hide) win.hide(); } catch {}
    }
    return true;
  }

  function destroy() {
    hide();
    if (win && !(win.isDestroyed && win.isDestroyed())) {
      try { if (win.close) win.close(); else if (win.destroy) win.destroy(); } catch {}
    }
    win = null;
    lastHtml = "";
  }

  /** kelik-overlay://open | kelik-overlay://stop?taskId=&clientTaskId=
   * Returns true when the URL was an overlay action. */
  function handleUrl(url) {
    let parsed;
    try { parsed = new URL(String(url || "")); } catch { return false; }
    if (parsed.protocol !== "kelik-overlay:") return false;
    const action = (parsed.hostname || parsed.pathname.replace(/^\//, "")).toLowerCase();
    if (action === "open") {
      if (typeof onOpen === "function") { try { onOpen({ ...state }); } catch {} }
      return true;
    }
    if (action === "stop") {
      const rawTaskId = parsed.searchParams.get("taskId");
      const taskId = rawTaskId != null && rawTaskId !== "" && Number.isFinite(Number(rawTaskId))
        ? Number(rawTaskId) : state.taskId;
      const clientTaskId = parsed.searchParams.get("clientTaskId") || state.clientTaskId;
      if (typeof onStop === "function") {
        try { onStop({ taskId, clientTaskId, state: { ...state } }); } catch {}
      }
      return true;
    }
    return false;
  }

  return {
    show,
    update,
    hide,
    destroy,
    handleUrl,
    isVisible: () => visible,
    currentState: () => ({ ...state }),
  };
}

module.exports = {
  createOverlay,
  buildOverlayHtml,
  normalizeState,
  pillLabel,
  pillShowsStop,
  pillWidth,
  overlayBounds,
  shortStep,
  escapeHtml,
  PILL_HEIGHT,
};
