// Full QA gate (Zain perfect required): real Chromium + real
// extension + real bridge. Parallel tasks separate tabs,
// mouse ack, mirror switch, input lock, connection status.
// Sandbox proof only — Zain PC proof still required.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { createExtensionBridge } = require("../desktop/extension-bridge.cjs");
const { createTaskManager } = require("../desktop/task-manager.cjs");

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
};

const site = createServer((req, res) => {
  const name = req.url === "/b" ? "Beta" : "Alpha";
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<!doctype html><title>${name}</title><body style="font-family:sans-serif;background:#fff6ea;padding:50px">
    <h1>${name} page</h1>
    <button style="font-size:19px;padding:14px 24px" onclick="document.getElementById('out').textContent='${name} clicked'">Play ${name}</button>
    <p><input placeholder="Search ${name}" style="font-size:17px;padding:11px;width:300px"></p><p id="out"></p></body>`);
});
await new Promise((r) => site.listen(8899, "127.0.0.1", r));

const bridge = createExtensionBridge({ bundledExtensionVersion: "1.6.1" });
await bridge.listen(47653);
const { code } = bridge.startPairing();

const ext = "/home/hatch/workspace/kelik/extension";
const ctx = await chromium.launchPersistentContext("/tmp/kelik-qa-profile", {
  executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-sandbox", "--headless=new"],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 15000 });
const paired = await sw.evaluate(async (pairCode) => {
  const res = await fetch("http://127.0.0.1:47653/pair", { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ code: pairCode }) });
  const data = await res.json();
  if (data.ok) await chrome.storage.local.set({ kelikToken: data.token, kelikPaused: false, kelikNeedsRepair: false });
  return data.ok;
}, code);
check("pair extension", paired);
await new Promise((r) => setTimeout(r, 2500));
check("connection connected+stable", bridge.status().connected && bridge.status().state === "connected",
  JSON.stringify(bridge.status().state));
check("extension version current", bridge.status().needsExtensionUpdate === false,
  `ext=${bridge.status().extensionVersion} bundled=${bridge.status().bundledExtensionVersion}`);

const tasks = createTaskManager();
const a = tasks.begin("alpha task");
const b = tasks.begin("beta task");
// Parallel: both open fresh tabs at once
const [openA, openB] = await Promise.all([
  bridge.command({ type: "open-url", url: "http://127.0.0.1:8899/a", freshTab: true, taskId: a.id, __signal: a.signal }, 30000),
  bridge.command({ type: "open-url", url: "http://127.0.0.1:8899/b", freshTab: true, taskId: b.id, __signal: b.signal }, 30000),
]);
check("parallel fresh tabs open", openA.ok && openB.ok);
await new Promise((r) => setTimeout(r, 1200));
const pages = ctx.pages().filter((p) => p.url().includes("8899"));
check("two separate tabs exist", pages.length >= 2, `pages=${pages.map((p) => p.url()).join(",")}`);

// Each task clicks/types only in its own tab, parallel
const [clickA, clickB] = await Promise.all([
  bridge.command({ type: "click", label: "Play Alpha", taskId: a.id, __signal: a.signal }, 30000),
  bridge.command({ type: "click", label: "Play Beta", taskId: b.id, __signal: b.signal }, 30000),
]);
check("mouse ack A visible+moved", clickA.cursorVisible && clickA.cursorMoved, JSON.stringify(clickA.cursor));
check("mouse ack B visible+moved", clickB.cursorVisible && clickB.cursorMoved, JSON.stringify(clickB.cursor));
const [typeA, typeB] = await Promise.all([
  bridge.command({ type: "type", field: "Search Alpha", text: "alpha song", taskId: a.id, __signal: a.signal }, 30000),
  bridge.command({ type: "type", field: "Search Beta", text: "beta song", taskId: b.id, __signal: b.signal }, 30000),
]);
check("type verified A", typeA.valueMatches && typeA.cursorVisible);
check("type verified B", typeB.valueMatches && typeB.cursorVisible);
for (const p of pages) {
  const name = p.url().endsWith("/b") ? "beta" : "alpha";
  await p.screenshot({ path: `/home/hatch/workspace/your_files/kelik-3.20.61-proof/qa-tab-${name}.png` });
  const val = await p.inputValue("input");
  check(`tab ${name} own text only`, val === `${name} song`, val);
}

// Independent cancel: cancel A, B still works
tasks.cancel(a.id, "stop");
const afterCancelA = await bridge.command({ type: "read-page", taskId: a.id, __signal: a.signal }, 5000);
check("cancelled task A refused", afterCancelA.cancelled === true);
const readB = await bridge.command({ type: "read-page", taskId: b.id, __signal: b.signal }, 15000);
check("task B unaffected by A cancel", readB.ok && /Beta/.test(readB.page.title));

// Mirror: start, tab strip, switch
bridge.setMirrorWanted(true);
await new Promise((r) => setTimeout(r, 3000));
const mirrorState = bridge.getMirror();
check("mirror start streaming/frame", mirrorState.streaming || mirrorState.frame || mirrorState.stats,
  JSON.stringify(mirrorState.stats || {}));
check("mirror tabs listed (Kelik group)", (mirrorState.tabs || []).length >= 2,
  `tabs=${(mirrorState.tabs || []).map((t) => t.title).join(",")}`);
if ((mirrorState.tabs || []).length >= 2) {
  const other = mirrorState.tabs.find((t) => t.id !== mirrorState.selectedId) || mirrorState.tabs[0];
  const sel = await bridge.command({ type: "mirror-select", tabId: other.id }, 30000);
  check("mirror tab switch", sel.ok, `mode=${sel.mode || ""}`);
}
// Input lock: locked until Take control
const locked = await bridge.mirrorInput({ kind: "click", x: 0.5, y: 0.5 });
check("input lock blocks user click", locked.locked === true);
bridge.setUserControl(true);
const unlocked = await bridge.mirrorInput({ kind: "move", x: 0.4, y: 0.4 });
check("take control unlocks input", unlocked.ok === true);
bridge.setUserControl(false);
bridge.setMirrorWanted(false);

// Connection still stable after all that
check("connection still connected", bridge.status().connected);

await ctx.close();
site.close();
bridge.server.close();
const failed = results.filter((r) => !r.ok);
console.log(`QA GATE: ${results.length - failed.length}/${results.length} pass`);
if (failed.length) { console.error("FAILED:", failed.map((f) => f.name).join("; ")); process.exit(1); }
console.log("QA GATE PASS");
