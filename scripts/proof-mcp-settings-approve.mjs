import { createRequire } from "node:module";
import fs from "node:fs";
import { chromium } from "playwright-core";
const require = createRequire(import.meta.url);
const voice = require("/home/hatch/workspace/kelik/dist/agent/voice-interface.js");
const { settingsHtml } = require("/home/hatch/workspace/kelik/dist/agent/settings-page.js");
const { createKelikDesktopServer, listenLocal } = require("/home/hatch/workspace/kelik/desktop/server.cjs");
const outDir = process.env.HOME + "/workspace/your_files/kelik-mcp-approve-proof";
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync("/tmp/kelik-mcp-approve-home", { recursive: true });
const store = "/tmp/kelik-mcp-approve-home/servers.json";
fs.writeFileSync(store, JSON.stringify([{
  id: "canva", name: "canva", url: "https://mcp.canva.com/mcp",
  approvedTools: ["create-design"], enabled: true,
}]));
// Actual Kelik desktop server + Settings page; the MCP server
// tool list is supplied locally (no Canva login here).
const server = createKelikDesktopServer(voice, "3.20.72", undefined, {
  settingsHtml, mcpStorePath: store,
  mcpClient: {
    discoverMcpTools: async () => [
      { name: "create-design", description: "Create a design" },
      { name: "get-design-pages", description: "Get design pages" },
      { name: "export-design", description: "Export a design" },
    ],
    callMcpTool: async () => ({}),
  },
});
const url = await listenLocal(server);
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("PAGEERROR", String(e).slice(0, 200)); });
await page.goto(url + "settings", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => document.body.innerText.includes("Discover tools"), null, { timeout: 30000 });
await page.getByRole("button", { name: "Discover tools" }).click();
await page.waitForFunction(() => document.body.innerText.includes("get-design-pages"), null, { timeout: 30000 });
const before = await page.evaluate(() => document.body.innerText);
console.log("already-approved shows Approved:", before.includes("Approved ✓"));
// Approve one tool; the list must stay open.
await page.locator('[data-mcp-approve-tool="get-design-pages"]').click();
await page.waitForFunction(
  () => document.querySelector('[data-mcp-approved="get-design-pages"]') !== null,
  null, { timeout: 30000 });
const mid = await page.evaluate(() => document.body.innerText);
console.log("list stayed open after approve:", mid.includes("export-design"));
console.log("summary refreshed:", mid.includes("Approved: create-design, get-design-pages"));
// Approve the next tool without pressing Discover again.
await page.locator('[data-mcp-approve-tool="export-design"]').click();
await page.waitForFunction(
  () => document.querySelector('[data-mcp-approved="export-design"]') !== null,
  null, { timeout: 30000 });
const after = await page.evaluate(() => document.body.innerText);
console.log("second approve without rediscover:", after.includes("Approved: create-design, get-design-pages, export-design"));
console.log("no Approve tool buttons left:", await page.locator("[data-mcp-approve-tool]").count() === 0);
await page.locator("#mcpList").scrollIntoViewIfNeeded();
await page.waitForTimeout(500);
await page.screenshot({ path: outDir + "/01-mcp-approve-list-open.png" });
console.log("page errors:", errors);
await browser.close(); server.close();
