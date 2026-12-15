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
let polling = false;
let stopped = false;

async function getState() {
  const s = await chrome.storage.local.get(["kelikToken", "kelikPaused"]);
  return { token: s.kelikToken || "", paused: Boolean(s.kelikPaused) };
}

async function bridgeFetch(path, options = {}) {
  const { token } = await getState();
  const res = await fetch(BRIDGE + path, {
    ...options,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  return res.json().catch(() => ({ ok: false }));
}

async function activeTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tabs[0] && /^https?:/.test(tabs[0].url || "")) return tabs[0];
  // Popup or a Chrome page is focused: use the most recent web tab.
  const web = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  web.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return web[0] || tabs[0] || null;
}

async function runInTab(command) {
  if (command.type === "open-url") {
    const tab = await activeTab();
    if (tab && tab.id != null && /^https?:/.test(tab.url || "")) {
      await chrome.tabs.update(tab.id, { url: command.url, active: true });
    } else {
      await chrome.tabs.create({ url: command.url, active: true });
    }
    await new Promise((r) => setTimeout(r, 1200));
    return { ok: true };
  }
  const tab = await activeTab();
  if (!tab || tab.id == null) return { ok: false, error: "No Chrome tab is open. Open a website first, then ask Kelik again." };
  if (!/^https?:/.test(tab.url || "")) {
    return { ok: false, error: "Kelik cannot work on this Chrome page. Open a normal website tab first." };
  }
  try {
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
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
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
    const { token, paused } = await getState();
    if (!token) { await new Promise((r) => setTimeout(r, 3000)); continue; }
    try {
      const next = await bridgeFetch("/next");
      if (next && next.id && next.command) {
        const result = paused
          ? { ok: false, paused: true, error: "You pressed Stop in the Kelik extension, so Kelik is paused in Chrome. Press Resume in the extension popup, then ask again." }
          : await runInTab(next.command);
        await bridgeFetch("/result", { method: "POST", body: JSON.stringify({ id: next.id, result }) });
      }
    } catch {
      // Kelik app not running: wait quietly, retry. Nothing leaves the PC.
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  polling = false;
}

chrome.runtime.onInstalled.addListener(() => { pollLoop(); });
chrome.runtime.onStartup.addListener(() => { pollLoop(); });
pollLoop();

// Popup messages: pair / status / stop / resume / disconnect.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === "kelik-status") {
        const { token, paused } = await getState();
        let connected = false;
        if (token) { try { connected = Boolean((await bridgeFetch("/ping")).ok); } catch {} }
        sendResponse({ paired: Boolean(token), connected, paused });
      } else if (msg.type === "kelik-pair") {
        const res = await fetch(`${BRIDGE}/pair`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: String(msg.code || "").trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.token) {
          await chrome.storage.local.set({ kelikToken: data.token, kelikPaused: false });
          pollLoop();
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false, error: data.error || "Pairing failed. Is the Kelik app open on this computer?" });
        }
      } else if (msg.type === "kelik-pause") {
        await chrome.storage.local.set({ kelikPaused: Boolean(msg.paused) });
        try { await bridgeFetch("/pause", { method: "POST", body: JSON.stringify({ paused: Boolean(msg.paused) }) }); } catch {}
        sendResponse({ ok: true, paused: Boolean(msg.paused) });
      } else if (msg.type === "kelik-disconnect") {
        await chrome.storage.local.remove(["kelikToken", "kelikPaused"]);
        sendResponse({ ok: true });
      }
    } catch (e) {
      sendResponse({ ok: false, error: "Kelik app is not reachable on this computer. Open Kelik first." });
    }
  })();
  return true;
});
