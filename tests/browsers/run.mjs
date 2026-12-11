// Kelik cross-browser smoke tests.
//
// Serves two built sites with a tiny static server (node:http, no deps) and
// drives them with playwright-core across chromium / firefox / webkit at
// desktop (1300px) and mobile (390px) widths.
//
//   WH Driving School (canvas target)  — ../../wh-driving-kelik/dist
//   Kelik tutorial site (canvas)       — ../../zarvik/site-v2/dist
//
// Override locations with KELIK_WH_DIST / KELIK_SITE_DIST. A missing dist
// skips that site's checks with a clear message (not a failure). An engine
// whose browser binary/deps are missing is skipped the same way.
//
// Run: npm run test:browsers     (see docs/BROWSER-TESTS.md)
// Exit code: 1 if any check FAILs, else 0. Skips never fail the run.
// A machine-readable report is written to tests/browsers/last-run.json.

import http from "node:http";
import { readFile, writeFile, stat, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { join, extname, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as pw from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..");

const SITES = [
  {
    id: "wh",
    label: "WH Driving School",
    dist: process.env.KELIK_WH_DIST || resolve(repo, "..", "wh-driving-kelik", "dist"),
  },
  {
    id: "kelik",
    label: "Kelik tutorial site",
    dist: process.env.KELIK_SITE_DIST || resolve(repo, "..", "zarvik", "site-v2", "dist"),
  },
];

const ENGINES = ["chromium", "firefox", "webkit"];
const VIEWPORTS = [
  { id: "desktop", width: 1300, height: 900 },
  { id: "mobile", width: 390, height: 844 },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
};

// ---------------------------------------------------------------- results
const results = [];
function record(engine, viewport, page, check, status, detail = "") {
  results.push({ engine, viewport, page, check, status, detail });
  const mark = status === "PASS" ? "  ok " : status === "SKIP" ? " skip" : " FAIL";
  console.log(`[${mark}] ${engine} ${viewport} ${page} — ${check}${detail ? ` :: ${detail}` : ""}`);
}

// ---------------------------------------------------------------- server
async function exists(p) {
  try { return (await stat(p)).isDirectory(); } catch { return false; }
}

function startServer(available) {
  const mounts = new Map(available.map((s) => ["/" + s.id + "/", s.dist]));
  const server = http.createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      for (const [prefix, root] of mounts) {
        if (path.startsWith(prefix)) {
          let rel = path.slice(prefix.length) || "index.html";
          if (rel.endsWith("/")) rel += "index.html";
          const file = join(root, rel);
          if (!file.startsWith(root)) { res.writeHead(403); return res.end("forbidden"); }
          const data = await readFile(file);
          res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
          return res.end(data);
        }
      }
      res.writeHead(404); res.end("not found");
    } catch {
      res.writeHead(404); res.end("not found");
    }
  });
  return new Promise((res) => server.listen(0, "127.0.0.1", () => res({ server, port: server.address().port })));
}

// ---------------------------------------------------------------- helpers
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function openPage(browser, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  return { context, page, errors };
}

async function goto(page, url) {
  const resp = await page.goto(url, { waitUntil: "load", timeout: 20000 });
  await page.waitForTimeout(1200); // let the canvas runtime paint
  return resp;
}

function checkNoConsoleErrors(engine, vp, label, errors) {
  if (errors.length === 0) record(engine, vp, label, "no console errors", "PASS");
  else record(engine, vp, label, "no console errors", "FAIL", errors.slice(0, 3).join(" | ").slice(0, 300));
}

async function checkCanvasBasics(engine, vp, label, page) {
  const canvasCount = await page.locator("canvas").count();
  record(engine, vp, label, "canvas element present", canvasCount >= 1 ? "PASS" : "FAIL", `${canvasCount} canvas element(s)`);
  const reader = await page.locator("#kelik-reader").count();
  record(engine, vp, label, "Reader toggle present", reader >= 1 ? "PASS" : "FAIL");
}

// ---------------------------------------------------------------- WH home
async function testWhHome(engine, browser, vp, base) {
  const label = "wh/index.html";
  const { context, page, errors } = await openPage(browser, vp);
  try {
    const resp = await goto(page, `${base}/wh/index.html`);
    record(engine, vp.id, label, "loads (HTTP 200)", resp && resp.status() === 200 ? "PASS" : "FAIL", `status ${resp ? resp.status() : "none"}`);
    await checkCanvasBasics(engine, vp.id, label, page);

    const heroText = norm(await bodyText(page));
    record(engine, vp.id, label, "hero heading in mirror DOM", heroText.includes(norm("Learn. Drive. Succeed.")) ? "PASS" : "FAIL");

    const navCount = await page.locator(".kelik-mirror nav a").count().catch(() => 0);
    const linkCount = navCount || (await page.locator('a[href$=".html"]').count());
    record(engine, vp.id, label, "nav links present", linkCount >= 4 ? "PASS" : "FAIL", `${linkCount} nav link(s)`);

    if (vp.id === "mobile") {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      record(engine, vp.id, label, "no horizontal overflow", overflow <= 1 ? "PASS" : "FAIL", `scrollWidth-innerWidth=${overflow}`);

      // The hamburger is drawn on the canvas (no DOM node), so verify it
      // behaviourally: tapping the top-right corner must change the pixels
      // (menu opens).
      const before = await page.screenshot();
      await page.mouse.click(vp.width - 30, 34);
      await page.waitForTimeout(700);
      const after = await page.screenshot();
      record(engine, vp.id, label, "hamburger tap opens menu (canvas pixels change)", !before.equals(after) ? "PASS" : "FAIL");
    }
    checkNoConsoleErrors(engine, vp.id, label, errors);
  } catch (e) {
    record(engine, vp.id, label, "page test completed", "FAIL", String(e.message || e).slice(0, 300));
  } finally {
    await context.close();
  }
}

// ---------------------------------------------------------------- WH contact
const SUCCESS_RE = /thank you|message sent|enquiry sent|successfully|received your|we(?:'ll| will) be in touch/i;
const ERROR_RE = /something went wrong|failed|error|try again|sorry/i;

async function findFormEndpoint(page) {
  return page.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) return null;
    const action = (form.getAttribute("action") || "").trim();
    if (action && action !== "#" && !action.startsWith("javascript:")) return action;
    for (const attr of ["data-endpoint", "data-action", "data-submit-url", "data-form-endpoint"]) {
      const v = form.getAttribute(attr) || document.querySelector(`[${attr}]`)?.getAttribute(attr);
      if (v) return v;
    }
    const html = document.documentElement.innerHTML;
    const m = html.match(/https?:\/\/api\.web3forms\.com\/[^\s"'<>]+/);
    return m ? m[0] : null;
  });
}

async function formConfigured(page) {
  return page.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) return false;
    const c = form.getAttribute("data-configured");
    return c === null ? true : c !== "0" && c.toLowerCase() !== "false";
  });
}

// All user-visible text on a canvas page: drawn items (via the runtime's
// window.__kelik.items() hook) plus script-stripped DOM text.
async function visibleText(page) {
  const canvasText = await page.evaluate(() => {
    if (!window.__kelik || typeof window.__kelik.items !== "function") return "";
    const parts = [];
    for (const it of window.__kelik.items()) {
      if (it.txt) parts.push(it.txt);
      if (Array.isArray(it.lines)) for (const ln of it.lines) {
        if (ln.s) parts.push(ln.s);
        if (Array.isArray(ln.runs)) for (const r of ln.runs) if (r.s) parts.push(r.s);
      }
    }
    return parts.join(" ");
  }).catch(() => "");
  return canvasText + " " + (await bodyText(page));
}

// Canvas forms are filled the way a keyboard user fills them: Tab moves the
// runtime's focus through its hit list, typing goes into the focused input.
// Focus position is calibrated by probing: type a character and check whether
// input 0's pixels changed (tab counts drift across layouts/engines).
async function canvasFormGeometry(page) {
  return page.evaluate(() => {
    if (!window.__kelik || typeof window.__kelik.items !== "function") return null;
    const items = window.__kelik.items();
    const ins = items.filter((i) => i.k === "in").map((i) => ({ x: i.x, y: i.y, w: i.w, h: i.h }));
    if (!ins.length) return null;
    const lastInY = Math.max(...ins.map((i) => i.y));
    const btns = items.filter((i) => i.k === "btn" && i.y >= lastInY).sort((a, b) => a.y - b.y);
    const btn = btns[0] ? { x: btns[0].x, y: btns[0].y, w: btns[0].w, h: btns[0].h } : null;
    return { ins, btn };
  }).catch(() => null);
}

async function inputRectHash(page, idx) {
  return page.evaluate((idx) => {
    const cvs = [...document.querySelectorAll("canvas")];
    const cv = cvs.reduce((a, c) => (c.width * c.height > (a ? a.width * a.height : 0) ? c : a), null);
    if (!cv) return 0;
    const it = window.__kelik.items().filter((i) => i.k === "in")[idx];
    if (!it) return 0;
    const rect = cv.getBoundingClientRect();
    const sx = cv.width / rect.width, sy = cv.height / rect.height;
    const ctx = cv.getContext("2d");
    const x = Math.max(0, Math.floor(it.x * sx)), y = Math.max(0, Math.floor((it.y - window.scrollY) * sy));
    const w = Math.min(cv.width - x, Math.ceil(it.w * sx)), h = Math.min(cv.height - y, Math.ceil(it.h * sy));
    if (w <= 0 || h <= 0) return 0;
    const d = ctx.getImageData(x, y, w, h).data;
    let hash = 0;
    for (let i = 0; i < d.length; i += 16) hash = (hash * 31 + d[i]) >>> 0;
    return hash;
  }, idx).catch(() => 0);
}

async function fillCanvasForm(page) {
  const geo = await canvasFormGeometry(page);
  if (!geo) return null;
  const types = await page.evaluate(() => {
    const form = document.querySelector("form");
    if (!form) return [];
    return [...form.querySelectorAll("input, textarea, select")]
      .filter((el) => !["submit", "button", "hidden", "checkbox", "radio"].includes((el.getAttribute("type") || "").toLowerCase()))
      .map((el) => (el.tagName === "SELECT" ? "select" : (el.getAttribute("type") || "text").toLowerCase()));
  }).catch(() => []);
  const valueFor = (t) => (t === "tel" ? "07700900000" : t === "email" ? "test@example.com" : t === "number" ? "42" : "Test");

  await page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), geo.ins[0].y - 140);
  await page.waitForTimeout(400);

  // Empty-state pixel hashes, captured before any focus outline is drawn.
  const emptyHashes = [];
  for (let n = 0; n < geo.ins.length; n++) emptyHashes.push(await inputRectHash(page, n));

  // Calibrate: Tab until a probe keystroke lands in input 0.
  let focused = false;
  for (let t = 0; t < 60 && !focused; t++) {
    const h0 = await inputRectHash(page, 0);
    await page.keyboard.type("x");
    await page.waitForTimeout(110);
    if ((await inputRectHash(page, 0)) !== h0) {
      await page.keyboard.press("Backspace");
      focused = true;
    } else {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(110);
    }
  }
  if (!focused) return null;

  for (let n = 0; n < geo.ins.length; n++) {
    if (n > 0) { await page.keyboard.press("Tab"); await page.waitForTimeout(140); }
    const t = types[n] || "text";
    if (t === "select") await page.keyboard.press("ArrowDown");
    else await page.keyboard.type(valueFor(t));
    await page.waitForTimeout(110);
    if ((await inputRectHash(page, n)) === emptyHashes[n]) {
      // Focus may have drifted: Tab once and retry.
      await page.keyboard.press("Tab");
      await page.waitForTimeout(140);
      if (t === "select") await page.keyboard.press("ArrowDown");
      else await page.keyboard.type(valueFor(t));
      await page.waitForTimeout(110);
    }
  }
  return { geo, emptyHashes };
}

async function submitCanvasForm(page, geo) {
  await page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), geo.btn.y - 320);
  await page.waitForTimeout(350);
  const sy = await page.evaluate(() => window.scrollY);
  await page.mouse.click(geo.btn.x + geo.btn.w / 2, geo.btn.y + geo.btn.h / 2 - sy);
  await page.waitForTimeout(1800);
}

// Page text with <script>/<style>/<noscript> stripped: raw textContent
// includes JS source, whose string literals (e.g. "Thank you") would poison
// before/after comparisons for form success/error detection.
async function bodyText(page) {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true);
    clone.querySelectorAll("script, style, noscript").forEach((el) => el.remove());
    return clone.textContent || "";
  }).catch(() => "");
}

async function testWhContact(engine, browser, vp, base) {
  const label = "wh/contact.html";
  const { context, page, errors } = await openPage(browser, vp);
  try {
    const resp = await goto(page, `${base}/wh/contact.html`);
    record(engine, vp.id, label, "loads (HTTP 200)", resp && resp.status() === 200 ? "PASS" : "FAIL", `status ${resp ? resp.status() : "none"}`);
    await checkCanvasBasics(engine, vp.id, label, page);

    const formCount = await page.locator("form").count();
    record(engine, vp.id, label, "form present", formCount >= 1 ? "PASS" : "FAIL");
    const inputCount = await page.locator("form input, form textarea, form select").count();
    record(engine, vp.id, label, "form fields present", inputCount >= 4 ? "PASS" : "FAIL", `${inputCount} field(s)`);
    const submitCount = await page.locator('form button[type="submit"], form input[type="submit"], form button:not([type])').count();
    record(engine, vp.id, label, "submit button present", submitCount >= 1 ? "PASS" : "FAIL");

    const endpoint = formCount ? await findFormEndpoint(page) : null;
    const configured = endpoint ? await formConfigured(page) : false;

    // One canvas submit attempt in a fresh page. Returns observations, or
    // null when the canvas form cannot be driven (no __kelik hooks).
    async function attemptSubmit(mockStatus) {
      const m = await openPage(browser, vp);
      try {
        let posts = 0;
        m.page.on("request", (r) => { if (r.method() === "POST") posts++; });
        if (mockStatus) {
          await m.page.route(/submit|web3forms|\/api\//i, (route) =>
            route.fulfill({ status: mockStatus, contentType: "application/json", body: JSON.stringify({ success: mockStatus === 200 }) })
          );
        }
        await goto(m.page, `${base}/wh/contact.html`);
        const filled = await fillCanvasForm(m.page);
        if (!filled || !filled.geo.btn) return null;
        const baseline = await visibleText(m.page);
        await submitCanvasForm(m.page, filled.geo);
        const after = await visibleText(m.page);
        // Restore the fill-time scroll position so rect hashes compare like-for-like.
        await m.page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), filled.geo.ins[0].y - 140);
        await m.page.waitForTimeout(350);
        const cleared = [];
        for (let n = 0; n < filled.geo.ins.length; n++) {
          cleared.push((await inputRectHash(m.page, n)) === filled.emptyHashes[n]);
        }
        return {
          posts,
          newSuccess: SUCCESS_RE.test(after) && !SUCCESS_RE.test(baseline),
          newError: ERROR_RE.test(after) && !ERROR_RE.test(baseline),
          newNotConnected: /not connected|not sent|inbox yet/i.test(after) && !/not connected|not sent|inbox yet/i.test(baseline),
          inputsCleared: cleared.length > 0 && cleared.every(Boolean),
          consoleErrors: m.errors,
        };
      } finally {
        await m.context.close();
      }
    }

    if (!endpoint) {
      const r = await attemptSubmit(null);
      if (!r) {
        record(engine, vp.id, label, "submit attempt produces no console errors", "SKIP", "canvas form hooks (window.__kelik) unavailable");
      } else {
        record(engine, vp.id, label, "submit attempt produces no console errors", r.consoleErrors.length === 0 ? "PASS" : "FAIL", r.consoleErrors.join(" | ").slice(0, 200));
      }
      record(engine, vp.id, label, "mocked-endpoint submit (200 → success message)", "SKIP", "no form action/data-endpoint yet — activates automatically when the form gains an endpoint");
      record(engine, vp.id, label, "mocked-endpoint submit (500 → error, no success)", "SKIP", "no form action/data-endpoint yet");
    } else if (!configured) {
      record(engine, vp.id, label, "form endpoint detected", "PASS", `${endpoint.slice(0, 120)} (data-configured=0: no access key yet)`);
      const r = await attemptSubmit(null);
      if (!r) {
        record(engine, vp.id, label, "unconfigured submit sends nothing and tells the user", "SKIP", "canvas form hooks (window.__kelik) unavailable");
      } else {
        record(engine, vp.id, label, "unconfigured submit fires no POST", r.posts === 0 ? "PASS" : "FAIL", `${r.posts} POST(s) observed`);
        record(engine, vp.id, label, "unconfigured submit shows a 'not sent' message", r.newNotConnected ? "PASS" : "FAIL", r.newNotConnected ? "" : "no user-visible status text appeared after submit (canvas items + DOM checked)");
        record(engine, vp.id, label, "submit attempt produces no console errors", r.consoleErrors.length === 0 ? "PASS" : "FAIL", r.consoleErrors.join(" | ").slice(0, 200));
      }
      record(engine, vp.id, label, "mocked-endpoint submit (200 → success message)", "SKIP", "endpoint present but form unconfigured (data-configured=0) — activates when an access key is set");
      record(engine, vp.id, label, "mocked-endpoint submit (500 → error, no success)", "SKIP", "endpoint present but form unconfigured (data-configured=0)");
    } else {
      record(engine, vp.id, label, "form endpoint detected", "PASS", endpoint.slice(0, 120));
      for (const mock of [{ status: 200, name: "200 → success message" }, { status: 500, name: "500 → error, no success" }]) {
        try {
          const r = await attemptSubmit(mock.status);
          if (!r) {
            record(engine, vp.id, label, `mocked-endpoint submit (${mock.name})`, "SKIP", "canvas form hooks (window.__kelik) unavailable");
            continue;
          }
          record(engine, vp.id, label, `mocked-endpoint submit (${mock.status}: POST reaches endpoint)`, r.posts >= 1 ? "PASS" : "FAIL", `${r.posts} POST(s) intercepted`);
          if (mock.status === 200) {
            record(engine, vp.id, label, `mocked-endpoint submit (${mock.name})`, r.newSuccess ? "PASS" : "FAIL", r.newSuccess ? "" : `no success text appeared (canvas items + DOM checked); inputsCleared=${r.inputsCleared}`);
          } else {
            record(engine, vp.id, label, `mocked-endpoint submit (${mock.name})`, r.newError && !r.newSuccess ? "PASS" : "FAIL", `errorText=${r.newError} successText=${r.newSuccess} inputsCleared=${r.inputsCleared}`);
          }
        } catch (e) {
          record(engine, vp.id, label, `mocked-endpoint submit (${mock.name})`, "FAIL", String(e.message || e).slice(0, 300));
        }
      }
    }
    checkNoConsoleErrors(engine, vp.id, label, errors);
  } catch (e) {
    record(engine, vp.id, label, "page test completed", "FAIL", String(e.message || e).slice(0, 300));
  } finally {
    await context.close();
  }
}


// ---------------------------------------------------------------- form fixture
// A configured canvas form compiled fresh from source, so the mock-endpoint
// submit path is exercised in real browsers even while the WH site's real
// Web3Forms key is still a placeholder. Requires dist/cli.js (npm run build);
// without it the fixture checks SKIP.
const FIXTURE_SOURCE = `// kelik: 3.7
PAGE "Form Fixture"
HEAD
    TITLE "Form Fixture"
    TARGET "canvas"
END HEAD
BODY
    MAIN
        H1 "Form fixture"
        FORM "Enquiry"
            ACTION "web3forms"
            KEY "test-access-key"
            SUBJECT "Fixture enquiry"
            INPUT
                TYPE "TEXT"
                NAME "name"
                PLACEHOLDER "Your name"
                REQUIRED TRUE
            END
            INPUT
                TYPE "EMAIL"
                NAME "email"
                PLACEHOLDER "you@example.com"
                REQUIRED TRUE
            END
            INPUT
                TYPE "TEXTAREA"
                NAME "message"
                PLACEHOLDER "Message"
            END
            BUTTON
                TEXT "Send enquiry"
                ACTION "SUBMIT_FORM"
            END
        END
    END
END BODY
END PAGE
`;

async function buildFixture() {
  const cli = join(repo, "dist", "cli.js");
  try {
    await stat(cli);
  } catch {
    record("-", "-", "fixture", "configured form fixture builds", "SKIP", "dist/cli.js missing — run npm run build first");
    return null;
  }
  const dir = await mkdtemp(join(tmpdir(), "kelik-fixture-"));
  try {
    const src = join(dir, "form-fixture.kelik");
    const out = join(dir, "form.html");
    await writeFile(src, FIXTURE_SOURCE);
    execFileSync(process.execPath, [cli, "compile", src, "-o", out], { stdio: "pipe" });
    return { id: "fixture", label: "Configured form fixture", dist: dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
  } catch (e) {
    record("-", "-", "fixture", "configured form fixture builds", "FAIL", String(e.message || e).slice(0, 300));
    await rm(dir, { recursive: true, force: true });
    return null;
  }
}

async function testFixtureForm(engine, browser, vp, base) {
  const label = "fixture/form.html";
  for (const mock of [{ status: 200, name: "200 → success" }, { status: 500, name: "500 → error, no success" }]) {
    const m = await openPage(browser, vp);
    try {
      let posts = 0;
      let lastBody = "";
      await m.page.route(/api\.web3forms\.com/, (route) => {
        posts++;
        lastBody = route.request().postData() || "";
        return route.fulfill({ status: mock.status, contentType: "application/json", body: JSON.stringify({ success: mock.status === 200 }) });
      });
      const resp = await goto(m.page, `${base}/fixture/form.html`);
      if (mock.status === 200) {
        record(engine, vp.id, label, "loads (HTTP 200)", resp && resp.status() === 200 ? "PASS" : "FAIL", `status ${resp ? resp.status() : "none"}`);
      }
      const filled = await fillCanvasForm(m.page);
      if (!filled || !filled.geo.btn) {
        record(engine, vp.id, label, `mocked submit (${mock.name})`, "SKIP", "canvas form hooks (window.__kelik) unavailable");
        continue;
      }
      const baseline = await visibleText(m.page);
      await submitCanvasForm(m.page, filled.geo);
      const after = await visibleText(m.page);
      const statusState = await m.page.evaluate(() => document.querySelector("[data-kelik-form-status]")?.getAttribute("data-kelik-state") || "").catch(() => "");
      const newSuccess = SUCCESS_RE.test(after) && !SUCCESS_RE.test(baseline);
      const newError = ERROR_RE.test(after) && !ERROR_RE.test(baseline);
      record(engine, vp.id, label, `mocked submit (${mock.status}: POST reaches endpoint)`, posts >= 1 ? "PASS" : "FAIL", `${posts} POST(s) intercepted`);
      let bodyOk = false;
      try {
        const data = JSON.parse(lastBody);
        bodyOk = data.access_key === "test-access-key" && data.botcheck === "" && String(data.name || "").length > 0 && String(data.email || "").includes("@");
      } catch { bodyOk = false; }
      record(engine, vp.id, label, `mocked submit (${mock.status}: payload carries key, honeypot, fields)`, bodyOk ? "PASS" : "FAIL", bodyOk ? "" : `body: ${lastBody.slice(0, 160)}`);
      if (mock.status === 200) {
        record(engine, vp.id, label, `mocked submit (${mock.name})`, newSuccess && statusState === "ok" ? "PASS" : "FAIL", `successText=${newSuccess} statusState=${statusState || "none"}`);
      } else {
        record(engine, vp.id, label, `mocked submit (${mock.name})`, newError && !newSuccess && statusState === "error" ? "PASS" : "FAIL", `errorText=${newError} successText=${newSuccess} statusState=${statusState || "none"}`);
      }
      // A mocked 500 makes the browser log a resource-load error for
      // the endpoint itself — that is the mock working, not a page
      // defect. Everything else still counts.
      const realErrors = mock.status === 500
        ? m.errors.filter((e) => !/Failed to load resource.*500/.test(e))
        : m.errors;
      checkNoConsoleErrors(engine, vp.id, label, realErrors);
    } catch (e) {
      record(engine, vp.id, label, `mocked submit (${mock.name})`, "FAIL", String(e.message || e).slice(0, 300));
    } finally {
      await m.context.close();
    }
  }
}

// ---------------------------------------------------------------- Kelik site
async function testKelikPage(engine, browser, vp, base, file, expectText) {
  const label = `kelik/${file}`;
  const { context, page, errors } = await openPage(browser, vp);
  try {
    const resp = await goto(page, `${base}/kelik/${file}`);
    record(engine, vp.id, label, "loads (HTTP 200)", resp && resp.status() === 200 ? "PASS" : "FAIL", `status ${resp ? resp.status() : "none"}`);
    await checkCanvasBasics(engine, vp.id, label, page);
    const h1 = await page.locator(".kelik-mirror h1").first().textContent().catch(() => "");
    const bodyTextNorm = norm(await bodyText(page));
    record(engine, vp.id, label, "heading present", h1 && h1.trim() ? "PASS" : "FAIL", (h1 || "").trim().slice(0, 80));
    if (expectText) {
      record(engine, vp.id, label, `expected text "${expectText}"`, bodyTextNorm.includes(norm(expectText)) ? "PASS" : "FAIL");
    }
    checkNoConsoleErrors(engine, vp.id, label, errors);
  } catch (e) {
    record(engine, vp.id, label, "page test completed", "FAIL", String(e.message || e).slice(0, 300));
  } finally {
    await context.close();
  }
}

// ---------------------------------------------------------------- main
async function main() {
  const available = [];
  for (const site of SITES) {
    if (await exists(site.dist)) available.push(site);
    else record("-", "-", site.id, "dist available", "SKIP", `missing: ${site.dist} (build the site or set KELIK_${site.id.toUpperCase()}_DIST)`);
  }
  const fixture = await buildFixture();
  if (fixture) available.push(fixture);
  if (available.length === 0) {
    console.log("\nNo site dists available — nothing to test.");
    await writeReport();
    process.exit(0);
  }

  const { server, port } = await startServer(available);
  const base = `http://127.0.0.1:${port}`;
  console.log(`Serving ${available.map((s) => `${s.label} at /${s.id}/`).join(", ")} on ${base}\n`);

  const only = process.env.KELIK_BROWSERS ? process.env.KELIK_BROWSERS.split(",").map((s) => s.trim()) : ENGINES;
  for (const engine of ENGINES.filter((e) => only.includes(e))) {
    let browser;
    try {
      browser = await pw[engine].launch();
    } catch (e) {
      const reason = String(e.message || e).split("\n").find((l) => l.trim()) || "launch failed";
      record(engine, "-", "-", "browser launches", "SKIP", reason.slice(0, 200));
      continue;
    }
    console.log(`\n=== ${engine} ===`);
    try {
      for (const vp of VIEWPORTS) {
        if (available.some((s) => s.id === "wh")) {
          await testWhHome(engine, browser, vp, base);
          await testWhContact(engine, browser, vp, base);
        }
        if (fixture) {
          await testFixtureForm(engine, browser, vp, base);
        }
        if (available.some((s) => s.id === "kelik")) {
          await testKelikPage(engine, browser, vp, base, "index.html", "Build websites without HTML");
          await testKelikPage(engine, browser, vp, base, "intro.html", "Kelik Introduction");
        }
      }
    } finally {
      await browser.close();
    }
  }

  server.close();
  if (fixture) await fixture.cleanup();
  await writeReport();

  const fails = results.filter((r) => r.status === "FAIL");
  const passes = results.filter((r) => r.status === "PASS").length;
  const skips = results.filter((r) => r.status === "SKIP").length;
  console.log(`\n=== Summary: ${passes} passed, ${fails.length} failed, ${skips} skipped ===`);
  for (const f of fails) console.log(`  FAIL ${f.engine} ${f.viewport} ${f.page} — ${f.check}${f.detail ? ` :: ${f.detail}` : ""}`);
  process.exit(fails.length ? 1 : 0);
}

async function writeReport() {
  await writeFile(join(here, "last-run.json"), JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
}

main().catch((e) => {
  console.error("Browser smoke run crashed:", e);
  process.exit(1);
});
