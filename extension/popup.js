"use strict";
const el = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

async function refresh() {
  const s = await send({ type: "kelik-status" }).catch(() => null);
  const status = el("status");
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

el("pairBtn").addEventListener("click", async () => {
  el("pairError").textContent = "Pairing…";
  const r = await send({ type: "kelik-pair", code: el("code").value }).catch(() => null);
  if (r && r.ok) { el("pairError").textContent = ""; refresh(); }
  else el("pairError").textContent = (r && r.error) || "Pairing failed. Is the Kelik app open?";
});
el("code").addEventListener("keydown", (e) => { if (e.key === "Enter") el("pairBtn").click(); });
el("stopBtn").addEventListener("click", async () => { await send({ type: "kelik-pause", paused: true }); refresh(); });
el("resumeBtn").addEventListener("click", async () => { await send({ type: "kelik-pause", paused: false }); refresh(); });
el("disconnectBtn").addEventListener("click", async () => { await send({ type: "kelik-disconnect" }); refresh(); });
refresh();
