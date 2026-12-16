import { chromium } from "playwright-core";
import { createServer } from "node:http";

const page = `<!doctype html><html><head><title>Cursor Proof</title></head>
<body style="font-family:sans-serif;background:#fff6ea;padding:60px">
<h1>Cursor proof page</h1>
<button id="b" style="font-size:20px;padding:16px 28px" onclick="document.getElementById('out').textContent='clicked'">Play Pasoori</button>
<p><input id="q" placeholder="Search" style="font-size:18px;padding:12px;width:320px"></p>
<p id="out"></p></body></html>`;
const srv = createServer((req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end(page); });
await new Promise((r) => srv.listen(8899, "127.0.0.1", r));

const ext = "/home/hatch/workspace/kelik/extension";
const ctx = await chromium.launchPersistentContext("/tmp/kelik-cursor-profile", {
  executablePath: "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-sandbox", "--headless=new"],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent("serviceworker", { timeout: 15000 });
const p = await ctx.newPage();
await p.goto("http://127.0.0.1:8899/");
await p.waitForTimeout(800);

const send = (command) => sw.evaluate(async (cmd) => {
  const tabs = await chrome.tabs.query({ url: "http://127.0.0.1:8899/*" });
  return chrome.tabs.sendMessage(tabs[0].id, { kelikCommand: true, command: cmd });
}, command);

const click = await send({ type: "click", label: "Play Pasoori" });
console.log("CLICK ACK", JSON.stringify(click));
await p.screenshot({ path: "/home/hatch/workspace/your_files/kelik-3.20.61-proof/cursor-click.png" });
const type = await send({ type: "type", field: "Search", text: "pasoori song" });
console.log("TYPE ACK", JSON.stringify(type));
await p.screenshot({ path: "/home/hatch/workspace/your_files/kelik-3.20.61-proof/cursor-type.png" });
const out = await p.textContent("#out");
const val = await p.inputValue("#q");
console.log("PAGE STATE", JSON.stringify({ out, val }));
await ctx.close();
srv.close();
if (!click.cursorVisible || !click.cursorMoved) { console.error("FAIL click cursor ack"); process.exit(1); }
if (!type.cursorVisible || val !== "pasoori song") { console.error("FAIL type cursor ack"); process.exit(1); }
console.log("CURSOR PROOF PASS");
