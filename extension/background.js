"use strict";
/**
 * Kelik extension background worker.
 * Talks ONLY to the Kelik app on this computer
 * (http://127.0.0.1:47653) with the pairing token from
 * chrome.storage.local. Long-polls for commands, runs them in
 * the active tab, posts the result back. Stop (popup) pauses
 * everything; user takeover in the tab also pauses clicks.
 */
const BRIDGE = "http://127.0.0.1:47653";
// Sub-frame unified snapshots (all-frames effort): tabId ->
// Map(frameId -> page). Merged into read-page so the brain sees
// ONE eID list, same format as Kelik Browser.
const frameSnapshots = new Map();
function mergeFrameSnapshots(main, frames) {
  if (!main || !frames.length) return main;
  const all = [];
  const pushAll = (page, frameId) => {
    for (const el of page.elements || []) {
      all.push({ ...el, frame: frameId === 0 ? (el.frame || "main") : "iframe",
        frameId, frameElementId: el.id });
    }
  };
  pushAll(main, 0);
  for (const f of frames) pushAll(f.page, f.frameId);
  const elements = all.slice(0, 80).map((el, i) => ({ ...el, id: `e${i + 1}` }));
  return { ...main, elements, totalElements: all.length,
    truncated: all.length > elements.length };
}
let polling = false;
let stopped = false;

async function getState() {
  const s = await chrome.storage.local.get(["kelikToken", "kelikPaused", "kelikNeedsRepair"]);
  return { token: s.kelikToken || "", paused: Boolean(s.kelikPaused),
    needsRepair: Boolean(s.kelikNeedsRepair) };
}

async function bridgeFetch(path, options = {}) {
  const { token } = await getState();
  let hostAccess = false;
  try { hostAccess = await chrome.permissions.contains({ origins: ["http://*/*", "https://*/*"] }); } catch {}
  options.headers = { "x-kelik-extension-version": chrome.runtime.getManifest().version,
    "x-kelik-host-access": hostAccess ? "1" : "0", ...(options.headers || {}) };
  const res = await fetch(BRIDGE + path, {
    ...options,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({ ok: false }));
  // Token rejected (app data reset / disconnected in app):
  // stop pretending paired — popup shows Repair (new code).
  if (res.status === 401 && token) {
    await chrome.storage.local.set({ kelikNeedsRepair: true });
    return { ...data, ok: false, needsRepair: true };
  }
  if (res.ok) {
    // Write only on change: writing every fetch fired
    // storage.onChanged -> pollLoop churn (connect loop).
    const cur = await chrome.storage.local.get(["kelikNeedsRepair"]).catch(() => ({}));
    if (cur.kelikNeedsRepair) await chrome.storage.local.set({ kelikNeedsRepair: false });
  }
  return data;
}

async function activeTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tabs[0] && /^https?:/.test(tabs[0].url || "")) return tabs[0];
  // Popup or a Chrome page is focused: use the most recent web tab.
  const web = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  web.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return web[0] || tabs[0] || null;
}

// Zain rule: Kelik opens its OWN tab in a coloured "Kelik"
// tab group and works only there. User tabs are never
// touched/refreshed/navigated unless the command explicitly
// says current/this tab (useCurrentTab).
let kelikTabId = null;
// Parallel tasks: each taskId is bound to its OWN Kelik tab.
// Commands for a task only ever touch that tab; mirror tab
// strip switching changes only what is streamed, never a
// task's tab. Old tabs are left untouched (not closed).
const taskTabs = new Map(); // taskId -> tabId
// Tab ownership must survive MV3 worker sleep (Zain: kaam kar
// ke us tab ka access chor deta hai): bindings persist in
// storage and restore on wake, so a follow-up command always
// reaches the SAME Kelik tab until the task ends or the user
// takes control / closes the tab.
let taskTabsRestored = null;
function persistTaskTabs() {
  chrome.storage.local.set({ kelikTaskTabs: [...taskTabs.entries()] }).catch(() => {});
}
function restoreTaskTabs() {
  if (!taskTabsRestored) {
    taskTabsRestored = chrome.storage.local.get(["kelikTaskTabs"])
      .then((stored) => {
        for (const [taskId, tabId] of (stored && stored.kelikTaskTabs) || [])
          if (!taskTabs.has(taskId)) taskTabs.set(taskId, tabId);
      }).catch(() => {});
  }
  return taskTabsRestored;
}
function bindTaskTab(taskId, tabId) { taskTabs.set(taskId, tabId); persistTaskTabs(); }
function unbindTaskTab(taskId) { if (taskTabs.delete(taskId)) persistTaskTabs(); }
// Mouse press state per tab: a press is ALWAYS released —
// on up/click, on error, on tab switch/stop, and by a safety
// timer if the matching up never arrives (click hold fix).
const pressedTabs = new Map(); // tabId -> {x, y, timer}
async function releasePress(tabId) {
  const held = pressedTabs.get(tabId);
  if (!held) return;
  pressedTabs.delete(tabId);
  if (held.timer) clearTimeout(held.timer);
  try {
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent",
      { type: "mouseReleased", x: held.x, y: held.y, button: "left", clickCount: 1 });
  } catch { /* tab/debugger already gone: nothing held */ }
}
function notePress(tabId, x, y, holdMs = 10000) {
  const old = pressedTabs.get(tabId);
  if (old && old.timer) clearTimeout(old.timer);
  // Safety release only: long enough for a real drag/hold
  // (1.5s cut word-game drags mid-path), still never forever.
  const timer = setTimeout(() => { releasePress(tabId).catch(() => {}); }, holdMs);
  pressedTabs.set(tabId, { x, y, timer });
}
// Zain rule (2026-12-18): ONE "Kelik" tab group in Chrome,
// reused for every task — never a new group per task/tab.
// The canonical group id persists across MV3 worker sleep;
// duplicate "Kelik" groups left by the old create-every-time
// behaviour are merged into it (Kelik tabs only, user tabs
// and user groups are never touched).
let kelikGroupId = null;
async function findKelikGroup(windowId) {
  if (!chrome.tabGroups) return null;
  const groups = await chrome.tabGroups.query({ title: "Kelik" }).catch(() => []);
  if (!groups.length) return null;
  if (kelikGroupId == null) {
    const stored = await chrome.storage.local.get(["kelikGroupId"]).catch(() => ({}));
    if (stored && stored.kelikGroupId != null) kelikGroupId = stored.kelikGroupId;
  }
  const inWindow = windowId != null ? groups.filter((g) => g.windowId === windowId) : groups;
  const pool = inWindow.length ? inWindow : groups;
  return pool.find((g) => g.id === kelikGroupId) || pool[0];
}
async function groupKelikTab(tab) {
  try {
    if (!chrome.tabs.group || !chrome.tabGroups || !tab || tab.id == null) return;
    const existing = await findKelikGroup(tab.windowId);
    if (existing && existing.windowId === tab.windowId) {
      // Reuse the one group; merge any duplicate Kelik groups
      // in this window into it so only one remains.
      const dupes = (await chrome.tabGroups.query({ title: "Kelik" }).catch(() => []))
        .filter((g) => g.windowId === tab.windowId && g.id !== existing.id);
      for (const dupe of dupes) {
        const dupeTabs = await chrome.tabs.query({ groupId: dupe.id }).catch(() => []);
        if (dupeTabs.length)
          await chrome.tabs.group({ groupId: existing.id, tabIds: dupeTabs.map((t) => t.id) }).catch(() => {});
      }
      if (tab.groupId !== existing.id)
        await chrome.tabs.group({ groupId: existing.id, tabIds: [tab.id] });
      kelikGroupId = existing.id;
    } else {
      kelikGroupId = await chrome.tabs.group({ tabIds: [tab.id] });
      await chrome.tabGroups.update(kelikGroupId, { title: "Kelik", color: "orange", collapsed: false });
    }
    await chrome.storage.local.set({ kelikGroupId }).catch(() => {});
  } catch { /* grouping best-effort */ }
}
// New Kelik tabs open in the window that already holds the
// one Kelik group, so tasks never spawn a second group in
// another window.
async function kelikGroupWindowId() {
  try {
    const group = await findKelikGroup(null);
    return group ? group.windowId : null;
  } catch { return null; }
}
async function kelikTab(createUrl) {
  if (kelikTabId != null) {
    const t = await chrome.tabs.get(kelikTabId).catch(() => null);
    if (t) return t;
    kelikTabId = null;
  }
  const stored = await chrome.storage.local.get(["kelikTabId"]).catch(() => ({}));
  if (stored && stored.kelikTabId != null) {
    const t = await chrome.tabs.get(stored.kelikTabId).catch(() => null);
    if (t) { kelikTabId = t.id; return t; }
  }
  if (!createUrl) return null;
  const groupWindowId = await kelikGroupWindowId();
  const tab = await chrome.tabs.create({ url: createUrl, active: true, ...(groupWindowId != null ? { windowId: groupWindowId } : {}) });
  kelikTabId = tab.id;
  await chrome.storage.local.set({ kelikTabId }).catch(() => {});
  await groupKelikTab(tab);
  return tab;
}
// Bring Chrome to front WITHOUT touching its size/state
// (Zain 2026-12-17, again 2026-12-18: "chrome ko maximize
// abhi bhi kar raha hai"). NEVER send a state — not normal,
// not maximized, not even for a minimized window: any state
// value makes Chrome resize/restore the window to a size the
// user did not choose. Focus only; size, position and state
// stay exactly as the user left them on every path (fresh
// task tab, mirror, word game, open-url).
async function focusChromeWindow(windowId) {
  if (windowId == null) return;
  try {
    await chrome.windows.update(windowId, { focused: true });
  } catch { /* focus is best-effort; size is never touched */ }
}
async function freshTaskTab(command, url) {
  const groupWindowId = await kelikGroupWindowId();
  const tab = await chrome.tabs.create({ url: url || "about:blank", active: true, ...(groupWindowId != null ? { windowId: groupWindowId } : {}) });
  if (command && typeof command.taskId === "number") bindTaskTab(command.taskId, tab.id);
  kelikTabId = tab.id;
  await chrome.storage.local.set({ kelikTabId }).catch(() => {});
  await groupKelikTab(tab);
  await focusChromeWindow(tab.windowId);
  postMirrorTabs().catch(() => {});
  return tab;
}
const cancelledTasks = new Set();
async function workTab(command, createUrl) {
  await restoreTaskTabs();
  if (command && command.useCurrentTab) return activeTab();
  if (command && command.useOpenedTab) {
    // Tab-choice "same": the already-opened Kelik tab (mirror
    // selected / bound), never the user's active tab.
    const existing = (mirrorTabId != null
        ? await chrome.tabs.get(mirrorTabId).catch(() => null) : null)
      || await kelikTab(null).catch(() => null);
    if (existing) {
      if (typeof command.taskId === "number") bindTaskTab(command.taskId, existing.id);
      return existing;
    }
    return createUrl ? freshTaskTab(command, createUrl) : null;
  }
  if (command && typeof command.taskId === "number") {
    const boundId = taskTabs.get(command.taskId);
    if (boundId != null) {
      const t = await chrome.tabs.get(boundId).catch(() => null);
      if (t) return t;
      unbindTaskTab(command.taskId);
    }
    // New task that OPENS a site: always a fresh Kelik tab
    // (parallel tasks never share/redo each other's tab).
    if (createUrl) return freshTaskTab(command, createUrl);
    // Current-page follow-up ("click subscribe", "change
    // song", "skip ad") names no site: it means the Kelik
    // page already open. Bind this task to that page —
    // returning null made subscribe say "couldn't read this
    // page" while the video was right there (Zain PC
    // 2026-12-16). Mirror-selected Kelik tab first.
    const existing = (mirrorTabId != null
        ? await chrome.tabs.get(mirrorTabId).catch(() => null) : null)
      || await kelikTab(null).catch(() => null);
    if (existing) { bindTaskTab(command.taskId, existing.id); return existing; }
    return null;
  }
  return kelikTab(createUrl || "about:blank");
}
async function captureMirror() {
  try {
    const tab = (mirrorTabId != null ? await chrome.tabs.get(mirrorTabId).catch(() => null) : null) || await kelikTab(null).catch(() => null);
    if (!tab || tab.windowId == null) return;
    // captureVisibleTab only captures the ACTIVE tab: make the
    // Kelik tab active in its window first (user tabs untouched).
    if (!tab.active) { await chrome.tabs.update(tab.id, { active: true }).catch(() => {}); await new Promise((r) => setTimeout(r, 350)); }
    const image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 55 });
    await bridgeFetch("/mirror", { method: "POST",
      body: JSON.stringify({ image, url: tab.url || "", title: tab.title || "" }) });
  } catch { /* mirror is best-effort; commands still work */ }
}
let workingTimer = null;
async function setWorking(tabId, on) {
  try {
    await chrome.action.setBadgeText({ tabId, text: on ? "●" : "" });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#ff7a59" });
  } catch {}
  if (tabId != null) {
    try { await chrome.tabs.sendMessage(tabId, { kelikCommand: true,
      command: { type: on ? "working-start" : "working-stop", label: "working here" } }); } catch {}
  }
}

// ---- Realtime mirror (Zain 2026-12-16) ----
// captureVisibleTab is capped at 2 calls/sec by Chrome, so the
// old mirror was ~1fps still images. Realtime = CDP screencast
// (Page.startScreencast JPEG frames, ack each) streamed over a
// localhost WebSocket to the Kelik app. Chrome shows its own
// "started debugging" banner while attached — honest, and the
// user can cancel it; then we fall back to 2fps stills and SAY
// so (mode:"fallback") instead of pretending realtime.
// Only Kelik-group tabs are listed/streamed; user tabs untouched.
let mirrorOn = false;
let mirrorTabId = null;
let mirrorWs = null;
let mirrorAttached = false;
let mirrorFallbackTimer = null;
let mirrorFrameCount = 0;
let mirrorStatsTimer = null;

async function kelikGroupTabs() {
  const out = new Map();
  try {
    const groups = chrome.tabGroups ? await chrome.tabGroups.query({ title: "Kelik" }) : [];
    for (const g of groups) {
      const tabs = await chrome.tabs.query({ groupId: g.id });
      for (const t of tabs) out.set(t.id, t);
    }
  } catch { /* tabGroups unavailable */ }
  const own = await kelikTab(null).catch(() => null);
  if (own && own.id != null) out.set(own.id, own);
  for (const tabId of taskTabs.values()) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (t) out.set(t.id, t);
  }
  return [...out.values()].filter((t) => /^https?:/.test(t.url || ""));
}
async function postMirrorTabs() {
  const tabs = await kelikGroupTabs();
  await bridgeFetch("/mirror-tabs", { method: "POST", body: JSON.stringify({
    tabs: tabs.map((t) => ({ id: t.id, title: t.title || "", url: t.url || "",
      active: t.id === mirrorTabId })),
    selectedId: mirrorTabId }) }).catch(() => {});
  return tabs;
}
let mirrorWsConnecting = null;
let mirrorWsBackoffMs = 1000;
function mirrorWsConnect() {
  // Single socket: concurrent callers share one connect attempt.
  if (mirrorWs && mirrorWs.readyState === 1) return Promise.resolve(true);
  if (mirrorWsConnecting) return mirrorWsConnecting;
  mirrorWsConnecting = new Promise(async (resolve) => {
    const { token } = await getState();
    try {
      const ws = new WebSocket("ws://127.0.0.1:47653/mirror-producer");
      ws.binaryType = "arraybuffer";
      const timer = setTimeout(() => resolve(false), 4000);
      ws.onopen = () => { ws.send(JSON.stringify({ token })); mirrorWs = ws;
        mirrorWsBackoffMs = 1000;
        clearTimeout(timer); resolve(true); };
      ws.onerror = () => { clearTimeout(timer); resolve(false); };
      ws.onclose = () => { if (mirrorWs === ws) mirrorWs = null;
        // Reconnect with backoff while mirror is wanted; one
        // timer only, never a socket storm.
        if (mirrorOn && !mirrorWsReconnectTimer) {
          mirrorWsReconnectTimer = setTimeout(() => {
            mirrorWsReconnectTimer = null;
            if (mirrorOn) mirrorWsConnect().catch(() => {});
          }, mirrorWsBackoffMs);
          mirrorWsBackoffMs = Math.min(mirrorWsBackoffMs * 2, 30000);
        } };
    } catch { resolve(false); }
  }).finally(() => { mirrorWsConnecting = null; });
  return mirrorWsConnecting;
}
let mirrorWsReconnectTimer = null;
function mirrorStatsLoop(mode, reason) {
  if (mirrorStatsTimer) clearInterval(mirrorStatsTimer);
  let last = mirrorFrameCount;
  mirrorStatsTimer = setInterval(() => {
    const fps = mirrorFrameCount - last; last = mirrorFrameCount;
    const payload = { fps, mode, reason: reason || "" };
    if (mirrorWs && mirrorWs.readyState === 1)
      mirrorWs.send(JSON.stringify({ type: "stats", ...payload }));
    bridgeFetch("/mirror-stats", { method: "POST", body: JSON.stringify(payload) }).catch(() => {});
    postMirrorTabs().catch(() => {});
  }, 1000);
}
async function stopScreencast() {
  if (mirrorFallbackTimer) { clearInterval(mirrorFallbackTimer); mirrorFallbackTimer = null; }
  if (mirrorStatsTimer) { clearInterval(mirrorStatsTimer); mirrorStatsTimer = null; }
  if (mirrorAttached && mirrorTabId != null) {
    try { await chrome.debugger.sendCommand({ tabId: mirrorTabId }, "Page.stopScreencast"); } catch {}
    try { await chrome.debugger.detach({ tabId: mirrorTabId }); } catch {}
  }
  mirrorAttached = false;
}
chrome.debugger?.onEvent.addListener((source, method, params) => {
  if (method !== "Page.screencastFrame" || source.tabId !== mirrorTabId) return;
  // Ack first so Chrome keeps sending; drop the frame itself if
  // the socket is backed up (latency over completeness).
  chrome.debugger.sendCommand({ tabId: mirrorTabId },
    "Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => {});
  mirrorFrameCount += 1;
  if (!mirrorWs || mirrorWs.readyState !== 1 || mirrorWs.bufferedAmount > 400000) return;
  const bin = atob(params.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  mirrorWs.send(bytes.buffer);
});
chrome.debugger?.onDetach.addListener((source, reason) => {
  if (source.tabId !== mirrorTabId) return;
  mirrorAttached = false;
  if (mirrorOn) startMirrorFallback(`Chrome stopped the live stream (${reason || "cancelled"})`);
});
async function startMirrorFallback(reason) {
  await stopScreencast();
  mirrorStatsLoop("fallback", reason || "Live stream unavailable — still pictures, about 2 per second.");
  const tick = async () => {
    if (!mirrorOn) return;
    await captureMirror();
    mirrorFrameCount += 1;
  };
  tick();
  mirrorFallbackTimer = setInterval(tick, 500); // Chrome cap: 2/sec
}
async function startMirror(tabId) {
  mirrorOn = true;
  const tabs = await postMirrorTabs();
  let tab = null;
  if (tabId != null) tab = tabs.find((t) => t.id === Number(tabId)) || null;
  if (!tab) tab = tabs.find((t) => t.id === kelikTabId) || tabs[0] || null;
  if (!tab) { // no Kelik tab yet: open one in the Kelik group
    tab = await kelikTab("https://www.google.com/");
  }
  if (!tab || tab.id == null) return { ok: false, error: "No Kelik tab in Chrome yet." };
  if (mirrorTabId != null && mirrorTabId !== tab.id)
    await releasePress(mirrorTabId).catch(() => {});
  await stopScreencast();
  // Mirror switch only: task tab bindings unchanged, parallel
  // tasks keep working in their own tabs undisturbed.
  mirrorTabId = tab.id;
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  await focusChromeWindow(tab.windowId);
  await postMirrorTabs();
  const wsOk = await mirrorWsConnect();
  if (!wsOk) { await startMirrorFallback("Kelik app stream not reachable — still pictures."); return { ok: true, mode: "fallback" }; }
  try {
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    mirrorAttached = true;
    await chrome.debugger.sendCommand({ tabId: tab.id }, "Page.enable");
    await chrome.debugger.sendCommand({ tabId: tab.id }, "Page.startScreencast",
      { format: "jpeg", quality: 55, maxWidth: 1280, maxHeight: 900, everyNthFrame: 1 });
    mirrorStatsLoop("realtime", "");
    try { await chrome.tabs.sendMessage(tab.id, { kelikCommand: true,
      command: { type: "working-start", label: "live in Kelik" } }); } catch {}
    return { ok: true, mode: "realtime", tabId: tab.id };
  } catch (e) {
    mirrorAttached = false;
    await startMirrorFallback(`Live stream could not start (${String((e && e.message) || e).slice(0, 80)}) — still pictures, about 2 per second.`);
    return { ok: true, mode: "fallback", tabId: tab.id };
  }
}
async function stopMirror() {
  if (mirrorTabId != null) await releasePress(mirrorTabId).catch(() => {});
  mirrorOn = false;
  await stopScreencast();
  if (mirrorWs) { try { mirrorWs.close(); } catch {} mirrorWs = null; }
  return { ok: true };
}
async function mirrorInput(input) {
  const tabId = mirrorTabId != null ? mirrorTabId : kelikTabId;
  if (tabId == null) return { ok: false, error: "No Kelik tab to control." };
  const kind = input && input.kind;
  if (mirrorAttached && chrome.debugger) {
    try {
      const size = await chrome.debugger.sendCommand({ tabId }, "Runtime.evaluate",
        { expression: "({w:innerWidth,h:innerHeight})", returnByValue: true });
      const { w, h } = size.result.value;
      const x = Math.round((input.x || 0) * w); const y = Math.round((input.y || 0) * h);
      if (kind === "move" || kind === "down" || kind === "up" || kind === "click") {
        const type = kind === "move" ? "mouseMoved" : kind === "down" ? "mousePressed"
          : kind === "up" ? "mouseReleased" : "mousePressed";
        try {
          await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent",
            { type, x, y, button: kind === "move" ? "none" : "left",
              clickCount: kind === "move" ? 0 : 1 });
          if (kind === "down") notePress(tabId, x, y);
          if (kind === "up") { const h = pressedTabs.get(tabId);
            if (h && h.timer) clearTimeout(h.timer); pressedTabs.delete(tabId); }
        } finally {
          // Click = press + release, even if press throws.
          if (kind === "click")
            await chrome.debugger.sendCommand({ tabId },
              "Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }).catch(() => {});
        }
      } else if (kind === "wheel") {
        await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent",
          { type: "mouseWheel", x, y, deltaX: input.deltaX || 0, deltaY: input.deltaY || 0 });
      } else if (kind === "text" && input.text) {
        await chrome.debugger.sendCommand({ tabId }, "Input.insertText", { text: String(input.text) });
      } else if (kind === "key" && input.key) {
        const key = String(input.key);
        await chrome.debugger.sendCommand({ tabId }, "Input.dispatchKeyEvent",
          { type: "keyDown", key, code: input.code || key, windowsVirtualKeyCode: input.keyCode || 0 });
        await chrome.debugger.sendCommand({ tabId }, "Input.dispatchKeyEvent",
          { type: "keyUp", key, code: input.code || key, windowsVirtualKeyCode: input.keyCode || 0 });
      }
      return { ok: true };
    } catch { /* fall through to content script */ }
  }
  try {
    return await chrome.tabs.sendMessage(tabId, { kelikCommand: true,
      command: { type: "input-at", input } });
  } catch { return { ok: false, error: "Could not reach the Kelik tab." }; }
}
chrome.tabs.onRemoved.addListener((tabId) => {
  if (!mirrorOn) return;
  if (tabId === mirrorTabId) { mirrorAttached = false; mirrorTabId = null;
    startMirror(null).catch(() => {}); }
  else postMirrorTabs().catch(() => {});
});
chrome.tabs.onUpdated.addListener(() => { if (mirrorOn) postMirrorTabs().catch(() => {}); });

// Parallel tasks (Zain): commands carry a taskId and only
// touch that task's own tab (taskTabs). Older tasks remain
// valid while newer ones run — no interference.
async function runInTab(command) {
  if (command.type === "cancel-task") {
    // Per-task Stop reaches Chrome: mark it, release any held
    // press on its tab, tell the page to stop. Other tasks
    // (other tabs) are untouched.
    if (typeof command.taskId === "number") {
      cancelledTasks.add(command.taskId);
      if (cancelledTasks.size > 200) cancelledTasks.delete(cancelledTasks.values().next().value);
      const bound = taskTabs.get(command.taskId);
      if (bound != null) {
        await releasePress(bound).catch(() => {});
        try { await chrome.tabs.sendMessage(bound, { kelikCommand: true,
          command: { type: "stop-task" } }); } catch {}
      }
    }
    return { ok: true, cancelled: true };
  }
  if (typeof command.taskId === "number" && cancelledTasks.has(command.taskId))
    return { ok: false, cancelled: true, error: "Task cancelled — rok diya hai." };
  if (command.type === "mirror-start") return startMirror(command.tabId);
  if (command.type === "mirror-stop") return stopMirror();
  if (command.type === "mirror-select") return startMirror(command.tabId);
  if (command.type === "mirror-input") return mirrorInput(command.input || {});
  if (command.type === "close-tab") {
    // Close ONLY the named site's tab (e.g. YouTube) — never
    // the whole Chrome window/process. Prefer Kelik's own
    // task/group tab, then the active tab, then any match.
    const host = String(command.host || "").replace(/^www\./, "");
    if (!host) return { ok: false, error: "No site named for close-tab." };
    const matches = (t) => {
      try { const h = new URL(t.url || "").hostname.replace(/^www\./, "");
        return h === host || h.endsWith(`.${host}`); } catch { return false; }
    };
    const all = await chrome.tabs.query({}).catch(() => []);
    const candidates = all.filter(matches);
    if (!candidates.length)
      return { ok: true, closed: false, notOpen: true,
        message: `No ${host} tab is open in Chrome, so there was nothing to close. Chrome itself was not touched.` };
    const boundId = typeof command.taskId === "number" ? taskTabs.get(command.taskId) : null;
    const kelikTabs = await kelikGroupTabs().catch(() => new Map());
    const pick = candidates.find((t) => t.id === boundId)
      || candidates.find((t) => t.id === kelikTabId)
      || candidates.find((t) => kelikTabs.has(t.id))
      || candidates.find((t) => t.active)
      || candidates[0];
    const title = pick.title || pick.url || host;
    await chrome.tabs.remove(pick.id);
    const stillThere = await chrome.tabs.get(pick.id).catch(() => null);
    if (stillThere) return { ok: false, closed: false,
      error: `The ${host} tab is still open, so I am not claiming it closed.` };
    if (pick.id === kelikTabId) kelikTabId = null;
    for (const [tid, bound] of taskTabs) if (bound === pick.id) unbindTaskTab(tid);
    postMirrorTabs().catch(() => {});
    return { ok: true, closed: true, title,
      message: `Closed the ${host} tab (“${title}”) only — Chrome and your other tabs are untouched.` };
  }

  if (command.type === "skip-ad") {
    // YouTube ad skip in the user's Chrome (Zain PC: still not
    // skipping). Content script WAITS out the countdown and
    // reports the real Skip button coords (multiple selectors);
    // here a TRUSTED CDP mouse click lands on it (synthetic
    // el.click() can be ignored by the player), then synthetic
    // click, then keyboard (focus + Enter, then Space) as
    // varied fallbacks. Every attempt is verified from the
    // player state (ad-showing gone) before claiming skipped;
    // a second ad in the pod gets its own round. Only
    // YouTube's own Skip button — no adblock bypass/seeking.
    const all = await chrome.tabs.query({}).catch(() => []);
    const isYt = (t) => { try { return /(^|\.)youtube\.com$/.test(new URL(t.url || "").hostname); } catch { return false; } };
    const boundId = typeof command.taskId === "number" ? taskTabs.get(command.taskId) : null;
    const pick = all.find((t) => t.id === boundId && isYt(t))
      || all.find((t) => isYt(t) && t.audible)
      || all.find((t) => isYt(t) && t.active)
      || all.find((t) => isYt(t)) || null;
    if (!pick) return { ok: false, verified: false, noAd: true,
      message: "No YouTube tab is open in Chrome, so there was no ad to skip.",
      evidence: "no youtube.com tab found" };
    await chrome.tabs.update(pick.id, { active: true }).catch(() => {});
    await focusChromeWindow(pick.windowId);
    const send = async (cmd) => {
      try { return await chrome.tabs.sendMessage(pick.id, { kelikCommand: true, command: cmd }); }
      catch { return null; }
    };
    let loc = await send({ type: "skip-ad-locate", waitMs: 20000 });
    if (!loc) { // content script not injected yet (old tab)
      try {
        await chrome.scripting.executeScript(
          { target: { tabId: pick.id, allFrames: true }, files: ["content.js"] });
        loc = await send({ type: "skip-ad-locate", waitMs: 20000 });
      } catch {}
    }
    if (!loc) return { ok: false, verified: false,
      message: "I could not reach the YouTube page in Chrome to skip the ad. Reload the extension and the page, then ask again.",
      evidence: "content script unreachable on youtube tab" };
    if (loc.noAd) return { ok: false, verified: false, noAd: true,
      message: "No ad was showing on the YouTube tab.",
      evidence: "player state: no ad-showing, no Skip button, no countdown" };
    if (loc.ended) return { ok: true, verified: true, skipped: false, ended: true,
      message: "The ad ended on its own — your video is back.",
      evidence: "ad-showing cleared while waiting for Skip" };
    if (loc.stopped) return { ok: false, verified: false, cancelled: true,
      message: "Stopped — the ad was not skipped.", evidence: "user stop during countdown wait" };
    const attempts = [];
    let adsSkipped = 0;
    const cdp = async (method, params) => {
      try { await chrome.debugger.attach({ tabId: pick.id }, "1.3"); } catch { /* already attached */ }
      return chrome.debugger.sendCommand({ tabId: pick.id }, method, params);
    };
    const verifyGone = async () => {
      await new Promise((r) => setTimeout(r, 900));
      const st = await send({ type: "skip-ad-locate", waitMs: 0 });
      return st && (st.ended || st.noAd) ? st : null;
    };
    for (let adRound = 0; adRound < 3 && loc && loc.found; adRound += 1) {
      let gone = null;
      // 1) Trusted CDP mouse click at the button centre.
      try {
        await cdp("Input.dispatchMouseEvent",
          { type: "mouseMoved", x: loc.x, y: loc.y, button: "none", clickCount: 0 });
        await new Promise((r) => setTimeout(r, 120));
        await cdp("Input.dispatchMouseEvent",
          { type: "mousePressed", x: loc.x, y: loc.y, button: "left", clickCount: 1 });
        notePress(pick.id, loc.x, loc.y, 10000);
        await cdp("Input.dispatchMouseEvent",
          { type: "mouseReleased", x: loc.x, y: loc.y, button: "left", clickCount: 1 });
        const held = pressedTabs.get(pick.id);
        if (held && held.timer) clearTimeout(held.timer);
        pressedTabs.delete(pick.id);
        attempts.push("trusted-mouse");
        gone = await verifyGone();
      } catch (e) { attempts.push("trusted-mouse-failed"); await releasePress(pick.id).catch(() => {}); }
      // 2) Synthetic pointer sequence + click in the page.
      if (!gone) {
        const r = await send({ type: "skip-ad-click" });
        attempts.push("synthetic");
        if (r && r.verified) gone = r; else gone = await verifyGone();
      }
      // 3) Keyboard: focus the Skip button, trusted Enter/Space.
      for (const key of ["Enter", " "]) {
        if (gone) break;
        const f = await send({ type: "skip-ad-focus" });
        if (!f || !f.found) break;
        try {
          const code = key === "Enter" ? "Enter" : "Space";
          const vk = key === "Enter" ? 13 : 32;
          await cdp("Input.dispatchKeyEvent",
            { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
          await cdp("Input.dispatchKeyEvent",
            { type: "keyUp", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
          attempts.push(key === "Enter" ? "keyboard-enter" : "keyboard-space");
        } catch { attempts.push("keyboard-failed"); break; }
        gone = await verifyGone();
      }
      if (!gone) return { ok: false, verified: false, attempts,
        message: "I clicked YouTube's Skip button three ways (real mouse, page click, keyboard) but the ad is still showing, so I am not claiming it skipped. The ad will end on its own — or tap Skip yourself.",
        evidence: `ad still showing after attempts: ${attempts.join(", ")}` };
      adsSkipped += 1;
      // Second ad in the pod? Wait briefly for its Skip/countdown.
      loc = await send({ type: "skip-ad-locate", waitMs: 6000 });
      if (!loc || loc.noAd || loc.ended) break;
      if (!loc.found) break; // countdown longer than wait: desktop loop keeps watching
    }
    return { ok: true, verified: true, skipped: adsSkipped > 0, adsSkipped, attempts,
      message: adsSkipped > 1 ? `Skipped ${adsSkipped} ads — your video is back.`
        : "Ad skipped — your video is back.",
      evidence: `ad-showing cleared after attempts: ${attempts.join(", ")}` };
  }
  if (command.type === "media-control") {
    // Mute/unmute/pause the playing tab (Zain PC 2026-12-18).
    // Prefer the named host's audible tab, then any audible tab,
    // then the named host's active tab. Verify real state:
    // tab mutedInfo for mute, video.paused for pause.
    const action = command.action;
    const host = String(command.host || "").replace(/^www\./, "");
    const all = await chrome.tabs.query({}).catch(() => []);
    const hostMatch = (t) => { if (!host) return false;
      try { const h = new URL(t.url || "").hostname.replace(/^www\./, "");
        return h === host || h.endsWith(`.${host}`); } catch { return false; } };
    const pick = all.find((t) => hostMatch(t) && t.audible)
      || all.find((t) => t.audible)
      || all.find((t) => hostMatch(t) && t.active)
      || all.find((t) => hostMatch(t)) || null;
    if (!pick) return { ok: false, verified: false,
      message: host ? `No ${host} tab is playing in Chrome, so there was nothing to ${action}.`
        : `No playing tab found in Chrome, so there was nothing to ${action}.`,
      evidence: "no audible/host tab found" };
    if (action === "mute" || action === "unmute") {
      await chrome.tabs.update(pick.id, { muted: action === "mute" });
      // Also set the video element so YouTube's own UI agrees.
      try { await chrome.tabs.sendMessage(pick.id, { kelikCommand: true,
        command: { type: "media-control", action } }); } catch {}
      const now = await chrome.tabs.get(pick.id).catch(() => null);
      const muted = Boolean(now && now.mutedInfo && now.mutedInfo.muted);
      const verified = action === "mute" ? muted : !muted;
      return { ok: verified, verified, muted,
        message: verified
          ? (action === "mute" ? `Muted the ${host || "playing"} tab in your Chrome — verified muted.`
                               : `Unmuted the ${host || "playing"} tab in your Chrome — verified.`)
          : `I could not verify the tab was ${action}d, so I am not claiming it done.`,
        evidence: `tab ${pick.id} mutedInfo.muted=${muted}` };
    }
    // pause: content script pauses the video and reports state.
    let r = null;
    try { r = await chrome.tabs.sendMessage(pick.id, { kelikCommand: true,
      command: { type: "media-control", action } }); } catch {}
    if (!r) {
      try {
        await chrome.scripting.executeScript(
          { target: { tabId: pick.id, allFrames: true }, files: ["content.js"] });
        r = await chrome.tabs.sendMessage(pick.id, { kelikCommand: true,
          command: { type: "media-control", action } });
      } catch {}
    }
    const verified = Boolean(r && r.verified && r.paused);
    return { ok: verified, verified, paused: Boolean(r && r.paused),
      message: verified ? `Paused the ${host || "playing"} video in your Chrome — verified paused.`
        : "I could not verify the video paused, so I am not claiming it done.",
      evidence: r ? `video paused=${Boolean(r.paused)}` : "content script unreachable" };
  }
  if (command.type === "word-game-screenshot" || command.type === "word-game-drag") {
    // Words of Wonders in the user's Chrome, Kelik cursor:
    // screenshot the Kelik tab for Kelik's vision route, then
    // real CDP mouse drag through the wheel letters while the
    // content script glides Kelik's visible cursor along.
    const tab = await workTab(command, null);
    if (!tab || tab.id == null) return { ok: false, error: "No Kelik tab in Chrome yet." };
    await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
    await focusChromeWindow(tab.windowId);
    if (command.type === "word-game-screenshot") {
      try {
        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
        const size = await chrome.tabs.sendMessage(tab.id, { kelikCommand: true,
          command: { type: "show-cursor", label: "word game" } }).catch(() => null);
        return { ok: true, dataUrl, cursorShown: Boolean(size && size.cursor && size.cursor.visible),
          url: tab.url || "", title: tab.title || "" };
      } catch (e) {
        return { ok: false, error: `Screenshot nahi le saka (${String((e && e.message) || e).slice(0, 100)})` };
      }
    }
    const points = Array.isArray(command.points) ? command.points : [];
    if (points.length < 2) return { ok: false, error: "Drag path khali hai." };
    // Visible cursor first (content script), real input via CDP.
    const cursorPromise = chrome.tabs.sendMessage(tab.id, { kelikCommand: true,
      command: { type: "word-game-cursor-path", points } }).catch(() => null);
    let attachedHere = false;
    let pressed = false;
    let lastPoint = points[points.length - 1];
    try {
      try { await chrome.debugger.attach({ tabId: tab.id }, "1.3"); attachedHere = true; }
      catch { /* already attached (mirror) — reuse */ }
      const send = (type, p, button) => chrome.debugger.sendCommand({ tabId: tab.id },
        "Input.dispatchMouseEvent",
        { type, x: Math.round(p.x), y: Math.round(p.y), button, clickCount: button === "none" ? 0 : 1 });
      await send("mouseMoved", points[0], "none");
      await new Promise((r) => setTimeout(r, 500));
      await send("mousePressed", points[0], "left");
      pressed = true; notePress(tab.id, Math.round(points[0].x), Math.round(points[0].y), 60000);
      for (const p of points.slice(1)) { lastPoint = p;
        await send("mouseMoved", p, "left");
        await new Promise((r) => setTimeout(r, p.ch ? 240 : 40));
      }
      await new Promise((r) => setTimeout(r, 200));
      await send("mouseReleased", points[points.length - 1], "left");
      pressed = false;
      const held = pressedTabs.get(tab.id);
      if (held && held.timer) clearTimeout(held.timer);
      pressedTabs.delete(tab.id);
      const ack = await cursorPromise;
      return { ok: true, dragged: true,
        cursorVisible: Boolean(ack && ack.cursorVisible) };
    } catch (e) {
      return { ok: false, dragged: false,
        error: `Chrome mein drag nahi ho saka (${String((e && e.message) || e).slice(0, 100)})` };
    } finally {
      // Never leave the button held, even on error/timeout.
      if (pressed) await releasePress(tab.id).catch(() => {});
      // Keep debugger access on Kelik's own task tab until the
      // task ends or the user takes control — detaching after
      // every drag dropped access to the tab (Zain). The
      // attachment ends on tab close / Chrome detach / mirror
      // stop, not after each piece of work.
      void attachedHere; void lastPoint;
    }
  }
  const wt = await workTab(command, null).catch(() => null);
  if (wt && wt.id != null && command.type !== "working-stop") {
    if (workingTimer) clearTimeout(workingTimer);
    setWorking(wt.id, true);
    workingTimer = setTimeout(() => setWorking(wt.id, false), 4000);
  }
  if (command.type === "back") {
    // Stuck recovery: browser Back/history from current screen,
    // then the task resumes from its checkpoint (no restart).
    const tab = await workTab(command, null);
    if (!tab || tab.id == null) return { ok: false, error: "No Kelik tab to go back in." };
    try { await chrome.tabs.goBack(tab.id); } catch (e) {
      return { ok: false, error: "Back history nahi hai is tab mein." };
    }
    await new Promise((r) => setTimeout(r, 1200));
    const now = await chrome.tabs.get(tab.id).catch(() => null);
    return { ok: true, url: now ? now.url : "", title: now ? now.title : "" };
  }
  if (command.type === "reload") {
    const tab = await workTab(command, null);
    if (!tab || tab.id == null) return { ok: false, error: "No Chrome tab to reload." };
    await chrome.tabs.reload(tab.id);
    await new Promise((r) => setTimeout(r, 1800));
    try { await chrome.tabs.sendMessage(tab.id, { kelikCommand: true, command: { type: "show-cursor", label: "reloaded" } }); } catch {}
    return { ok: true, reloaded: true };
  }
  if (command.type === "downloads-state") {
    // Real Chrome downloads list (Zain PC 3.20.78: "check
    // what is on downloading in chrome" got a web lookup).
    // Read-only: name/state/size only, no URL, no control.
    if (!chrome.downloads || !chrome.downloads.search)
      return { ok: false, error: "This extension cannot read Chrome downloads yet — reload Kelik at chrome://extensions (1.6.14), then ask again." };
    const items = await chrome.downloads.search(
      { orderBy: ["-startTime"], limit: 20 }).catch(() => null);
    if (!items) return { ok: false, error: "Chrome did not return its downloads list. Ask again in a moment." };
    return { ok: true, downloads: items.map((d) => ({
      name: String(d.filename || "").split(/[\\/]/).pop() || "download",
      state: d.state || "", paused: Boolean(d.paused),
      bytesReceived: Number(d.bytesReceived) || 0,
      totalBytes: Number(d.totalBytes) || 0,
      error: d.error || "", startTime: d.startTime || "",
    })) };
  }
  if (command.type === "open-url") {
    // http/https ONLY: a command must never navigate a tab to
    // file:, javascript:, data:, chrome:, extension or any other
    // scheme. Parse (not prefix-match) so whitespace/control-char
    // smuggling is normalised before the protocol check, and use
    // the normalised URL from here on.
    let parsedUrl = null;
    try { parsedUrl = new URL(String(command.url || "")); } catch {}
    if (!parsedUrl || (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:")) {
      return { ok: false, error: "Kelik only opens http/https websites in Chrome." };
    }
    command = { ...command, url: parsedUrl.href };
    // Own Kelik tab (grouped, highlighted); user tabs untouched.
    // Fresh task = FRESH tab: the previous task's tab is left
    // exactly as it was, never navigated/redone.
    let tab;
    const boundId = typeof command.taskId === "number" ? taskTabs.get(command.taskId) : null;
    if (command.useOpenedTab) {
      tab = await workTab(command, command.url);
    } else if (!command.useCurrentTab && (command.freshTab || (typeof command.taskId === "number" && boundId == null))) {
      // New task always opens its own fresh tab in the Kelik
      // group and switches to it; old tab untouched, not closed.
      tab = await freshTaskTab(command, command.url);
    } else if (!command.useCurrentTab && boundId != null) {
      tab = await chrome.tabs.get(boundId).catch(() => null) || await freshTaskTab(command, command.url);
    } else {
      tab = command.useCurrentTab ? await activeTab() : await kelikTab(command.url);
    }
    if (tab && tab.id != null) {
      if (tab.url !== command.url)
        await chrome.tabs.update(tab.id, { url: command.url, active: true });
      if (!command.useCurrentTab && !command.useOpenedTab) await groupKelikTab(tab);
      // Chrome FRONT (Zain: Kelik upar rehta hai, tab dab jata
      // hai): focus Chrome window on every open.
      await focusChromeWindow(tab.windowId);
    } else {
      const fallbackTab = await chrome.tabs.create({ url: command.url, active: true });
      await groupKelikTab(fallbackTab);
    }
    // Wait for load, make sure the content script is in the
    // tab (tabs opened before install/reload have none), then
    // SHOW the mouse — Zain: cursor Chrome mein nahi aata tha.
    const opened = command.useOpenedTab ? tab
      : command.useCurrentTab ? await activeTab()
      : (typeof command.taskId === "number" && taskTabs.get(command.taskId) != null
        ? await chrome.tabs.get(taskTabs.get(command.taskId)).catch(() => null)
        : await kelikTab(null));
    if (opened && opened.id != null && /^https?:/.test(opened.url || command.url || "")) {
      for (let i = 0; i < 20; i += 1) {
        const t = await chrome.tabs.get(opened.id).catch(() => null);
        if (!t || t.status === "complete") break;
        await new Promise((r) => setTimeout(r, 400));
      }
      let ack = null;
      try {
        ack = await chrome.tabs.sendMessage(opened.id,
          { kelikCommand: true, command: { type: "show-cursor", label: "here" } });
      } catch {
        try {
          await chrome.scripting.executeScript(
            { target: { tabId: opened.id, allFrames: true }, files: ["content.js"] });
          ack = await chrome.tabs.sendMessage(opened.id,
            { kelikCommand: true, command: { type: "show-cursor", label: "here" } });
        } catch { /* page still loading / restricted; next command retries */ }
      }
      return { ok: true, cursorShown: Boolean(ack && ack.cursor && ack.cursor.visible),
        cursorAck: ack && ack.cursor ? ack.cursor : null };
    }
    return { ok: true, cursorShown: false };
  }
  const tab = await workTab(command, null);
  if (!tab || tab.id == null) return { ok: false, error: "Kelik tab is not open yet. Ask Kelik to open a website first." };
  if (!/^https?:/.test(tab.url || "")) {
    return { ok: false, error: "Kelik cannot work on this Chrome page. Open a normal website tab first." };
  }
  try {
    if (command.type === "read-page") {
      // Ask sub-frames to refresh, give them a moment, then merge.
      try { await chrome.tabs.sendMessage(tab.id, { kelikRefreshFrame: true }); } catch {}
      await new Promise((r) => setTimeout(r, 450));
      const main = await chrome.tabs.sendMessage(tab.id, { kelikCommand: true, command });
      if (main && main.ok && main.page) {
        const frames = [...(frameSnapshots.get(tab.id) || new Map()).entries()]
          .map(([frameId, page]) => ({ frameId, page }));
        main.page = mergeFrameSnapshots(main.page, frames);
      }
      return main;
    }
    if (command.type === "fill-form") {
      // Top frame first (it also covers shadow + same-origin
      // iframes); a form in a CROSS-origin iframe is answered
      // by that frame's own content script, per-frame.
      const top = await chrome.tabs.sendMessage(tab.id, { kelikCommand: true, command });
      if (top && top.fieldsFound) return top;
      const frameIds = [...(frameSnapshots.get(tab.id) || new Map()).keys()];
      for (const frameId of frameIds) {
        try {
          const r = await chrome.tabs.sendMessage(tab.id,
            { kelikCommand: true, command: { ...command, __frameTargeted: true } },
            { frameId });
          if (r && r.fieldsFound) return r;
        } catch { /* frame gone */ }
      }
      return top;
    }
    if ((command.type === "click"||command.type==="type") && command.frameId) {
      return await chrome.tabs.sendMessage(tab.id,
        { kelikCommand: true, command: { ...command, __frameTargeted: true } },
        { frameId: command.frameId });
    }
    return await chrome.tabs.sendMessage(tab.id, { kelikCommand: true, command });
  } catch (e) {
    // A navigating click closes the message port before replying.
    // Never re-send the click (double click); the bridge verifies
    // the page change with its own snapshot.
    if (command.type === "click" && /port closed|Receiving end does not exist/i.test(String((e && e.message) || e))) {
      await new Promise((r) => setTimeout(r, 900));
      return { ok: true, navigated: true };
    }
    // Content script not in this tab yet (opened before install):
    // inject once, then retry.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] });
      return await chrome.tabs.sendMessage(tab.id, { kelikCommand: true, command });
    } catch {
      return { ok: false, error: `Kelik could not reach this tab. Reload the page once, then ask again. (${String((e && e.message) || e).slice(0, 120)})` };
    }
  }
}

// Single poll loop + heartbeat + backoff (drop/connect loop
// fix): the keepalive alarm used to reset `polling` and spawn
// a SECOND long-poll loop every 30s; competing pollers split
// commands and flapped status. Now: one loop ever, a 10s
// heartbeat ping (so a long task never looks disconnected),
// and exponential backoff with jitter when the app is down.
let heartbeatTimer = null;
const taskChains = new Map(); // taskId -> promise (same-task order)
function startHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(async () => {
    const { token, needsRepair } = await getState().catch(() => ({}));
    if (token && !needsRepair) bridgeFetch("/ping").catch(() => {});
  }, 10000);
}
async function pollLoop() {
  if (polling) return; // single socket, always
  polling = true;
  startHeartbeat();
  let backoffMs = 1000;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  while (!stopped) {
    const { token, paused, needsRepair } = await getState();
    if (!token || needsRepair) { await wait(15000); continue; }
    try {
      const next = await bridgeFetch("/next");
      if (next && next.needsRepair) { await wait(15000); continue; }
      backoffMs = 1000; // success resets backoff
      if (next && next.mirrorWanted && !mirrorOn) startMirror(null).catch(() => {});
      if (next && !next.mirrorWanted && mirrorOn) stopMirror().catch(() => {});
      if (next && next.id && next.command) {
        // Parallel tasks really run parallel: dispatch without
        // blocking the poll loop (a busy task used to serialise
        // every other task and delay its Stop). Commands of
        // the SAME task stay ordered via a per-task chain;
        // cancel-task bypasses the chain so Stop lands now.
        const cmd = next.command;
        const id = next.id;
        const run = async () => {
          const result = paused && cmd.type !== "cancel-task"
            ? { ok: false, paused: true, error: "You pressed Stop in the Kelik extension, so Kelik is paused in Chrome. Press Resume in the extension popup, then ask again." }
            : await runInTab(cmd).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
          await bridgeFetch("/result", { method: "POST", body: JSON.stringify({ id, result }) }).catch(() => {});
        };
        if (cmd.type === "cancel-task" || typeof cmd.taskId !== "number") {
          run();
        } else {
          const prev = taskChains.get(cmd.taskId) || Promise.resolve();
          const chained = prev.then(run, run);
          taskChains.set(cmd.taskId, chained);
          chained.finally(() => {
            if (taskChains.get(cmd.taskId) === chained) taskChains.delete(cmd.taskId);
          });
        }
      }
    } catch {
      // Kelik app not running: back off 1s -> 30s cap + jitter,
      // quietly. Nothing leaves the PC.
      await wait(backoffMs + Math.floor(Math.random() * 500));
      backoffMs = Math.min(backoffMs * 2, 30000);
    }
  }
  polling = false;
}

chrome.tabs.onRemoved.addListener((tabId) => { frameSnapshots.delete(tabId); if (tabId === kelikTabId) kelikTabId = null;
  for (const [tid, bound] of taskTabs) if (bound === tabId) unbindTaskTab(tid); });
// Pairing persistence: token in chrome.storage.local survives
// Chrome restart + extension update. MV3 workers sleep, so an
// alarm wakes us to reconnect by itself — no new code, ever,
// unless the user disconnects or app data is reset.
function ensureKeepalive() {
  try {
    chrome.alarms.create("kelik-keepalive", { periodInMinutes: 0.5 });
  } catch { /* alarms optional in older Chrome */ }
}
chrome.alarms?.onAlarm.addListener((alarm) => {
  // Wake only: never spawn a second poll loop. If the loop is
  // alive, the alarm just proves the worker is awake.
  if (alarm.name === "kelik-keepalive") { startHeartbeat(); pollLoop(); }
});
chrome.runtime.onInstalled.addListener(() => { ensureKeepalive(); pollLoop(); });
chrome.runtime.onStartup.addListener(() => { ensureKeepalive(); pollLoop(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.kelikToken || changes.kelikNeedsRepair)) pollLoop();
});
ensureKeepalive();
pollLoop();

// Popup messages: pair / status / stop / resume / disconnect.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.kelikFrameSnapshot === true && sender.tab && sender.frameId) {
    if (!frameSnapshots.has(sender.tab.id)) frameSnapshots.set(sender.tab.id, new Map());
    frameSnapshots.get(sender.tab.id).set(sender.frameId, msg.page);
    return false;
  }
  (async () => {
    try {
      if (msg.type === "kelik-status") {
        const { token, paused, needsRepair } = await getState();
        let connected = false;
        if (token && !needsRepair) { try { connected = Boolean((await bridgeFetch("/ping")).ok); } catch {} }
        const st = await getState();
        sendResponse({ paired: Boolean(token), connected, paused,
          needsRepair: st.needsRepair,
          state: !token ? "not-paired" : st.needsRepair ? "needs-repair"
            : paused ? "paused" : connected ? "connected" : "paired-offline" });
      } else if (msg.type === "kelik-pair") {
        const res = await fetch(`${BRIDGE}/pair`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: String(msg.code || "").trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.token) {
          await chrome.storage.local.set({ kelikToken: data.token, kelikPaused: false, kelikNeedsRepair: false });
          pollLoop();
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false, error: data.error || "Pairing failed. Is the Kelik app open on this computer?" });
        }
      } else if (msg.type === "kelik-pause") {
        await chrome.storage.local.set({ kelikPaused: Boolean(msg.paused) });
        try { await bridgeFetch("/pause", { method: "POST", body: JSON.stringify({ paused: Boolean(msg.paused) }) }); } catch {}
        sendResponse({ ok: true, paused: Boolean(msg.paused) });
      } else if (msg.type === "kelik-reconnect") {
        // One-tap repair from popup: wake worker, ping bridge.
        // Single loop: pollLoop() no-ops if already polling.
        ensureKeepalive(); startHeartbeat(); pollLoop();
        const { token } = await getState();
        let connected = false;
        if (token) { try { connected = Boolean((await bridgeFetch("/ping")).ok); } catch {} }
        const st = await getState();
        sendResponse({ ok: connected, connected, needsRepair: st.needsRepair,
          error: connected ? "" : st.needsRepair
            ? "Pairing needs repair: make a new code in Kelik Settings and type it here."
            : "Kelik app is not reachable. Open Kelik, then press Reconnect again." });
      } else if (msg.type === "kelik-disconnect") {
        await chrome.storage.local.remove(["kelikToken", "kelikPaused", "kelikNeedsRepair"]);
        sendResponse({ ok: true });
      }
    } catch (e) {
      sendResponse({ ok: false, error: "Kelik app is not reachable on this computer. Open Kelik first." });
    }
  })();
  return true;
});
