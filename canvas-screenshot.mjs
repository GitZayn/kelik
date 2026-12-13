#!/usr/bin/env node
/**
 * Builder canvas check (both Studios): the page must render at its
 * true device width (1280/768/390) scaled to fit the canvas —
 * full width visible, no clipping — with working zoom (fit/100%)
 * and a canvas that scrolls at 100%.
 *
 *   node canvas-screenshot.mjs
 *
 * Hosted Studio is served from studio/ source; editor Studio runs
 * on a copy of the Savaira test site (same pattern as
 * css-panel-screenshot.mjs). Screenshots land in
 * studio/screenshots/canvas/. Exits non-zero on any failed check
 * or console error.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import * as pw from "playwright-core";

const out = new URL("./studio/screenshots/canvas/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
let failed = false;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed = true;
};

/* Measure the canvas in-page: logical iframe width, scaled rect,
   stage position inside the scroll wrap, zoom label. */
const measure = (page, wrapSel, frameSel, labelSel) =>
  page.evaluate(
    ([wrapSel, frameSel, labelSel]) => {
      const wrap = document.querySelector(wrapSel);
      const frame = document.querySelector(frameSel);
      const stage = frame.parentElement;
      const wr = wrap.getBoundingClientRect();
      const fr = frame.getBoundingClientRect();
      return {
        logicalW: parseFloat(frame.style.width),
        scaledW: Math.round(fr.width),
        wrapW: wrap.clientWidth,
        wrapH: wrap.clientHeight,
        stageLeftGap: Math.round(stage.getBoundingClientRect().left - wr.left),
        stageRightGap: Math.round(wr.right - stage.getBoundingClientRect().right),
        scrollW: wrap.scrollWidth,
        label: document.querySelector(labelSel)?.textContent.trim(),
        innerW: frame.contentWindow?.innerWidth,
      };
    },
    [wrapSel, frameSel, labelSel],
  );

const browser = await pw.chromium.launch();

/* ---------------- hosted Studio (studio/ source) ---------------- */
{
  const root = new URL("./studio/", import.meta.url).pathname;
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
  const http = createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = join(root, p);
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => http.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${http.address().port}`;

  for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(base + "/index.html");
    await page.evaluate(() => document.querySelector('[data-nav="builder"]')?.click());
    await page.waitForTimeout(900);

    let m = await measure(page, "#previewWrap", "#preview", ".canvas-zoom-label");
    console.log(`hosted ${name} fit:`, JSON.stringify(m));
    check(`hosted ${name}: desktop page is true 1280 wide`, m.logicalW === 1280 && m.innerW >= 1278 && m.innerW <= 1280);
    check(`hosted ${name}: full width visible (scaled fits wrap, no clip)`,
      m.scaledW <= m.wrapW && m.stageLeftGap >= 0 && m.stageRightGap >= 0);
    check(`hosted ${name}: zoom label shows Fit`, /^Fit \d+%$/.test(m.label ?? ""), m.label);
    await page.screenshot({ path: `${out}hosted-canvas-${name}-fit.png` });

    if (name === "desktop" && (await page.locator('[data-zoom="100"]').count())) {
      await page.locator('[data-zoom="100"]').click();
      await page.waitForTimeout(300);
      m = await measure(page, "#previewWrap", "#preview", ".canvas-zoom-label");
      console.log("hosted desktop 100%:", JSON.stringify(m));
      check("hosted: 100% is true size and canvas scrolls sideways",
        m.scaledW === 1280 && m.scrollW > m.wrapW && m.label === "100%");
      const reach = await page.evaluate(() => {
        const wrap = document.querySelector("#previewWrap");
        wrap.scrollLeft = wrap.scrollWidth;
        const stage = document.querySelector(".canvas-stage").getBoundingClientRect();
        return Math.round(wrap.getBoundingClientRect().right - stage.right);
      });
      check("hosted: right edge reachable by scrolling", reach >= 0, `gap ${reach}px`);
      await page.screenshot({ path: `${out}hosted-canvas-desktop-100.png` });

      await page.locator('.seg-btn[data-bp="tablet"]').click();
      await page.waitForTimeout(300);
      m = await measure(page, "#previewWrap", "#preview", ".canvas-zoom-label");
      check("hosted: tablet is true 768, back to Fit", m.logicalW === 768 && /^Fit/.test(m.label ?? ""), JSON.stringify(m));
      await page.locator('.seg-btn[data-bp="mobile"]').click();
      await page.waitForTimeout(300);
      m = await measure(page, "#previewWrap", "#preview", ".canvas-zoom-label");
      check("hosted: mobile is true 390, back to Fit", m.logicalW === 390 && m.scaledW === 390, JSON.stringify(m));
      await page.screenshot({ path: `${out}hosted-canvas-desktop-phone390.png` });
    }
    check(`hosted ${name}: no console errors`, errors.length === 0, errors.slice(0, 3).join(" | "));
    await ctx.close();
  }
  http.close();
}

/* ---------------- editor Studio (Savaira copy) ---------------- */
{
  const fixture = "/home/hatch/workspace/kelik-savaira-test/site";
  if (!existsSync(fixture)) {
    console.log("editor: Savaira fixture missing — skipped (hosted checks above still ran)");
  } else {
    const { startStudioServer } = await import("./dist/editor/server.js");
    const { totpCode } = await import("./dist/editor/totp.js");
    const root = "/tmp/canvas-audit";
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    cpSync(fixture, `${root}/savaira`, { recursive: true });
    rmSync(`${root}/savaira/dist`, { recursive: true, force: true });
    rmSync(`${root}/savaira/qa`, { recursive: true, force: true });
    const server = await startStudioServer(root, { port: 0 });
    const base = server.url.replace(/\/$/, "");
    let res = await fetch(`${base}/api/auth/setup`, {
      method: "POST", headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ username: "zain", password: "velvet compass harvest 42", database: { backend: "local", permanentConfirmed: true, localOnlyConfirmed: true } }),
    });
    const secret = (await res.json()).totpSecret;
    res = await fetch(`${base}/api/auth/setup/confirm`, {
      method: "POST", headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ code: totpCode(secret) }),
    });
    const cookie = res.headers.get("set-cookie").split(";")[0];

    for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width, height } });
      const [cName, cValue] = cookie.split("=");
      await ctx.addCookies([{ name: cName, value: cValue, domain: "localhost", path: "/" }]);
      const page = await ctx.newPage();
      const errors = [];
      page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("response", (r) => { if (r.status() >= 400) console.log(`editor ${name} http ${r.status()} ${r.url()}`); });
      await page.goto(base + "/");
      await page.waitForTimeout(900);
      await page.evaluate(async () => {
        const st = await (await fetch("/api/auth/state")).json();
        const sites = await (await fetch("/api/sites")).json();
        const id = sites.sites[0].id;
        await fetch(`/api/site/${id}/database/install`, { method: "POST", headers: { "content-type": "application/json", "x-kelik-csrf": st.csrf }, body: JSON.stringify({ backend: "local", riskConfirmed: true }) });
      });
      await page.reload();
      await page.waitForTimeout(900);
      await page.evaluate(() => {
        const b = [...document.querySelectorAll("button")].find((e) => e.textContent.trim().endsWith("Builder"));
        b?.click();
      });
      await page.waitForSelector(".builder-canvas-wrap .builder-preview", { timeout: 15000 });
      await page.waitForTimeout(900);

      let m = await measure(page, ".builder-canvas-wrap", ".builder-canvas-wrap .builder-preview", ".builder-zoom-label");
      console.log(`editor ${name} fit:`, JSON.stringify(m));
      check(`editor ${name}: desktop page is true 1280 wide`, m.logicalW === 1280 && m.innerW >= 1278 && m.innerW <= 1280);
      check(`editor ${name}: full width visible (scaled fits wrap, no clip)`,
        m.scaledW <= m.wrapW && m.stageLeftGap >= 0 && m.stageRightGap >= 0);
      check(`editor ${name}: zoom label shows Fit`, /^Fit \d+%$/.test(m.label ?? ""), m.label);
      await page.screenshot({ path: `${out}editor-canvas-${name}-fit.png` });

      if (name === "desktop") {
        await page.evaluate(() => {
          const b = [...document.querySelectorAll(".builder-toolbar button")].find((e) => e.textContent.trim() === "100%");
          b?.click();
        });
        await page.waitForTimeout(300);
        m = await measure(page, ".builder-canvas-wrap", ".builder-canvas-wrap .builder-preview", ".builder-zoom-label");
        console.log("editor desktop 100%:", JSON.stringify(m));
        check("editor: 100% is true size and canvas scrolls sideways",
          m.scaledW === 1280 && m.scrollW > m.wrapW && m.label === "100%");
        await page.screenshot({ path: `${out}editor-canvas-desktop-100.png` });
        await page.evaluate(() => {
          const b = [...document.querySelectorAll(".builder-toolbar button")].find((e) => e.textContent.trim() === "Phone");
          b?.click();
        });
        await page.waitForTimeout(600);
        m = await measure(page, ".builder-canvas-wrap", ".builder-canvas-wrap .builder-preview", ".builder-zoom-label");
        check("editor: phone is true 390, back to Fit", m.logicalW === 390 && /^Fit/.test(m.label ?? ""), JSON.stringify(m));
      }
      check(`editor ${name}: no console errors`, errors.length === 0, errors.slice(0, 3).join(" | "));
      await ctx.close();
    }
    await server.close?.();
  }
}

await browser.close();
console.log(failed ? "CANVAS CHECK FAILED" : "CANVAS CHECK PASSED");
process.exit(failed ? 1 : 0);
