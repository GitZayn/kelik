"use strict";
const el = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

async function refresh() {
  const s = await send({ type: "kelik-status" }).catch(() => null);
  const status = el("status");
  if (s && s.needsRepair) {
    status.textContent = "Pairing needs repair — make a new code in Kelik Settings";
    status.className = "status warn";
    el("pairBox").classList.remove("hidden");
    el("pairedBox").classList.remove("hidden");
    return;
  }
  if (!s || !s.paired) {
    status.textContent = "Not paired yet";
    status.className = "status off";
    el("pairBox").classList.remove("hidden");
    el("pairedBox").classList.add("hidden");
    return;
  }
  el("pairBox").classList.add("hidden");
  el("pairedBox").classList.remove("hidden");
  if (s.paused) {
    status.textContent = "Paused — you have control";
    status.className = "status warn";
  } else if (s.connected) {
    status.textContent = "Connected to Kelik on this computer";
    status.className = "status ok";
  } else {
    status.textContent = "Paired — open the Kelik app to connect";
    status.className = "status warn";
  }
  el("stopBtn").classList.toggle("hidden", Boolean(s.paused));
  el("resumeBtn").classList.toggle("hidden", !s.paused);
}

async function ensureHostAccess() {
  // Injection into tabs opened before install needs host
  // access; ask once from this user click (pair/reconnect).
  try {
    const has = await chrome.permissions.contains({ origins: ["http://*/*", "https://*/*"] });
    if (!has) await chrome.permissions.request({ origins: ["http://*/*", "https://*/*"] });
  } catch { /* declared content script still works on new tabs */ }
}
el("pairBtn").addEventListener("click", async () => {
  await ensureHostAccess();
  el("pairError").textContent = "Pairing…";
  const r = await send({ type: "kelik-pair", code: el("code").value }).catch(() => null);
  if (r && r.ok) { el("pairError").textContent = ""; refresh(); }
  else el("pairError").textContent = (r && r.error) || "Pairing failed. Is the Kelik app open?";
});
el("code").addEventListener("keydown", (e) => { if (e.key === "Enter") el("pairBtn").click(); });
el("stopBtn").addEventListener("click", async () => { await send({ type: "kelik-pause", paused: true }); refresh(); });
el("resumeBtn").addEventListener("click", async () => { await send({ type: "kelik-pause", paused: false }); refresh(); });
el("reconnectBtn").addEventListener("click", async () => {
  await ensureHostAccess();
  el("reconnectResult").textContent = "Reconnecting…";
  const r = await send({ type: "kelik-reconnect" }).catch(() => null);
  el("reconnectResult").textContent = r && r.ok
    ? "Connected. Pairing is saved — no new code needed."
    : (r && r.error) || "Could not reconnect. Open the Kelik app, then try again.";
  refresh();
});
el("disconnectBtn").addEventListener("click", async () => { await send({ type: "kelik-disconnect" }); refresh(); });
refresh();
