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
  if (res.ok) await chrome.storage.local.set({ kelikNeedsRepair: false });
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
async function groupKelikTab(tab) {
  try {
    if (!chrome.tabs.group || !chrome.tabGroups) return;
    const groupId = await chrome.tabs.group({ tabIds: [tab.id] });
    await chrome.tabGroups.update(groupId, { title: "Kelik", color: "orange", collapsed: false });
  } catch { /* grouping best-effort */ }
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
  const tab = await chrome.tabs.create({ url: createUrl, active: true });
  kelikTabId = tab.id;
  await chrome.storage.local.set({ kelikTabId }).catch(() => {});
  await groupKelikTab(tab);
  return tab;
}
async function workTab(command, createUrl) {
  if (command && command.useCurrentTab) return activeTab();
  return kelikTab(createUrl || "about:blank");
}
async function captureMirror() {
  try {
    const tab = await kelikTab(null).catch(() => null) || await activeTab();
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
async function runInTab(command) {
  const wt = await workTab(command, null).catch(() => null);
  if (wt && wt.id != null && command.type !== "working-stop") {
    if (workingTimer) clearTimeout(workingTimer);
    setWorking(wt.id, true);
    workingTimer = setTimeout(() => setWorking(wt.id, false), 4000);
  }
  if (command.type === "reload") {
    const tab = await workTab(command, null);
    if (!tab || tab.id == null) return { ok: false, error: "No Chrome tab to reload." };
    await chrome.tabs.reload(tab.id);
    await new Promise((r) => setTimeout(r, 1800));
    try { await chrome.tabs.sendMessage(tab.id, { kelikCommand: true, command: { type: "show-cursor", label: "reloaded" } }); } catch {}
    return { ok: true, reloaded: true };
  }
  if (command.type === "open-url") {
    // Own Kelik tab (grouped, highlighted); user tabs untouched.
    const tab = command.useCurrentTab ? await activeTab() : await kelikTab(command.url);
    if (tab && tab.id != null) {
      if (tab.url !== command.url)
        await chrome.tabs.update(tab.id, { url: command.url, active: true });
      if (!command.useCurrentTab) await groupKelikTab(tab);
      // Chrome FRONT (Zain: Kelik upar rehta hai, tab dab jata
      // hai): focus Chrome window on every open.
      if (tab.windowId != null)
        await chrome.windows.update(tab.windowId, { focused: true, state: "normal" }).catch(() => {});
    } else {
      await chrome.tabs.create({ url: command.url, active: true });
    }
    // Wait for load, make sure the content script is in the
    // tab (tabs opened before install/reload have none), then
    // SHOW the mouse — Zain: cursor Chrome mein nahi aata tha.
    const opened = command.useCurrentTab ? await activeTab() : await kelikTab(null);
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
    if (command.type === "click" && command.frameId) {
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

async function pollLoop() {
  if (polling) return;
  polling = true;
  while (!stopped) {
    const { token, paused, needsRepair } = await getState();
    if (!token || needsRepair) { await new Promise((r) => setTimeout(r, 3000)); continue; }
    try {
      const next = await bridgeFetch("/next");
      if (next && next.mirrorWanted && !(next.id && next.command)) captureMirror();
      if (next && next.id && next.command) {
        const result = paused
          ? { ok: false, paused: true, error: "You pressed Stop in the Kelik extension, so Kelik is paused in Chrome. Press Resume in the extension popup, then ask again." }
          : await runInTab(next.command);
        await bridgeFetch("/result", { method: "POST", body: JSON.stringify({ id: next.id, result }) });
        if (next.mirrorWanted) captureMirror();
      }
    } catch {
      // Kelik app not running: wait quietly, retry. Nothing leaves the PC.
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  polling = false;
}

chrome.tabs.onRemoved.addListener((tabId) => { frameSnapshots.delete(tabId); if (tabId === kelikTabId) kelikTabId = null; });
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
  if (alarm.name === "kelik-keepalive") { polling = false; pollLoop(); }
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
        polling = false; ensureKeepalive(); pollLoop();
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
