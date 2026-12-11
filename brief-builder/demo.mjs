/**
 * Brief Builder demo (spec 3.11): drives the real wizard in a
 * headless browser with a sample gym brief + photos, screenshots
 * every step, generates the site, and screenshots the result.
 *
 * Run: node brief-builder/demo.mjs   (after `npm run build`)
 * Output: brief-builder/demo/pulse-fitness/ + brief-builder/screenshots/
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const shotsDir = path.join(here, "screenshots");
const demoDir = path.join(here, "demo");
mkdirSync(shotsDir, { recursive: true });
mkdirSync(demoDir, { recursive: true });

const sharp = (await import("sharp")).default;
const { startBriefServer } = await import(path.join(root, "dist/brief-builder/index.js"));
const { chromium } = await import("playwright-core");

/* Demo photos: photo-like scenes rendered from SVG (no stock needed). */
function scene(title, from, to, shapes) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
  <rect width="1200" height="800" fill="url(#g)"/>${shapes}
  <text x="60" y="720" font-family="Arial" font-size="54" font-weight="bold" fill="#FFFFFF">${title}</text></svg>`);
}
const photos = [
  { name: "gym-floor.jpg", svg: scene("Pulse Fitness — gym floor", "#0B6E4F", "#14213D", '<rect x="120" y="420" width="960" height="26" rx="13" fill="#FFFFFF" opacity="0.35"/><circle cx="300" cy="300" r="90" fill="#FFFFFF" opacity="0.25"/><circle cx="820" cy="260" r="130" fill="#FFFFFF" opacity="0.18"/>') },
  { name: "weights-area.jpg", svg: scene("Free weights area", "#14213D", "#0B57D0", '<rect x="180" y="300" width="840" height="34" rx="17" fill="#FFFFFF" opacity="0.4"/><rect x="240" y="380" width="120" height="200" rx="16" fill="#FFFFFF" opacity="0.25"/><rect x="840" y="380" width="120" height="200" rx="16" fill="#FFFFFF" opacity="0.25"/>') },
  { name: "spin-class.jpg", svg: scene("Morning spin class", "#B45309", "#14213D", '<circle cx="360" cy="380" r="110" fill="#FFFFFF" opacity="0.22"/><circle cx="640" cy="380" r="110" fill="#FFFFFF" opacity="0.3"/><circle cx="920" cy="380" r="110" fill="#FFFFFF" opacity="0.22"/>') },
];
const photoPaths = [];
for (const p of photos) {
  const file = path.join(demoDir, p.name);
  await sharp(p.svg).jpeg({ quality: 88 }).toFile(file);
  photoPaths.push(file);
}
const logoPath = path.join(demoDir, "pulse-logo.png");
await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" rx="24" fill="#0B6E4F"/><text x="200" y="102" font-family="Arial" font-size="56" font-weight="bold" fill="#FFFFFF" text-anchor="middle">PULSE</text></svg>')).png().toFile(logoPath);

const { server, url } = await startBriefServer({ port: 4318, outBase: demoDir });
console.log(`wizard: ${url}`);
const browser = await chromium.launch();

async function runViewport(label, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: "networkidle" });
  const shot = async (name) => {
    await page.screenshot({ path: path.join(shotsDir, `${label}-${name}.png`), fullPage: true });
    console.log(`shot ${label}-${name}`);
  };
  await shot("step2-business-empty");
  await page.fill("#f-name", "Pulse Fitness");
  await page.fill("#f-tagline", "Stronger every week — friendly coaching for every level");
  await page.fill("#f-city", "Leeds");
  await page.fill("#f-areas", "Headingley\nRoundhay\nMorley");
  await page.fill("#f-phone", "07700 900456");
  await page.fill("#f-whatsapp", "07700 900456");
  await page.fill("#f-email", "hello@pulsefitness.example");
  await page.fill("#f-hoursText", "Monday to Saturday, 6am to 10pm");
  await shot("step2-business");
  await page.click("#next");
  await page.fill('[data-svc="0"][data-k="name"]', "Monthly membership");
  await page.fill('[data-svc="0"][data-k="price"]', "£30 per month");
  await page.fill('[data-svc="0"][data-k="description"]', "Full gym access, no contract");
  await page.click("#addSvc");
  await page.fill('[data-svc="1"][data-k="name"]', "Personal training");
  await page.fill('[data-svc="1"][data-k="price"]', "£35 per session");
  await page.fill('[data-svc="1"][data-k="description"]', "One-to-one coaching and a plan that fits your life");
  await page.click("#addSvc");
  await page.fill('[data-svc="2"][data-k="name"]', "Spin classes");
  await page.fill('[data-svc="2"][data-k="price"]', "£8 per class");
  await shot("step3-services");
  await page.click("#next");
  await page.setInputFiles("#fileInput", photoPaths);
  await page.waitForTimeout(600);
  await page.setInputFiles("#logoInput", logoPath);
  await page.waitForTimeout(300);
  await page.click("#addRev");
  await page.fill('[data-rev="0"][data-k="author"]', "Sarah, Leeds");
  await page.fill('[data-rev="0"][data-k="text"]', "Brilliant gym — the coaches actually care and I have stuck with it for a year.");
  await shot("step4-photos-reviews");
  await page.click("#next");
  await page.waitForTimeout(500);
  await shot("step5-look");
  await page.check("#force");
  await page.click("#generate");
  await page.waitForSelector("iframe.preview", { timeout: 60000 });
  await page.waitForTimeout(800);
  await shot("step5-created");
  const result = await page.evaluate(() => document.querySelector(".alert.good")?.textContent ?? "");
  console.log(`result: ${result.trim()}`);
  await page.goto(`${url}/preview/pulse-fitness/index.html`, { waitUntil: "networkidle" });
  // Scroll through so reveal-on-scroll sections become visible.
  await page.evaluate(async () => {
    const step = Math.floor(window.innerHeight * 0.8);
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 180));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(600);
  await shot("site-home");
  await page.goto(`${url}/preview/pulse-fitness/prices.html`, { waitUntil: "networkidle" });
  await shot("site-prices");
  await page.close();
}

await runViewport("desktop-1300", 1300, 900);
await runViewport("mobile-390", 390, 844);
await runViewport("small-320", 320, 700);

await browser.close();
server.close();

const brief = JSON.parse((await import("node:fs")).readFileSync(path.join(demoDir, "pulse-fitness", "brief.json"), "utf8"));
writeFileSync(path.join(here, "demo-result.json"), JSON.stringify({ ok: true, slug: "pulse-fitness", briefName: brief.name, photos: brief.photos?.length ?? 0, effects: brief.effects ?? null }, null, 2));
console.log("demo complete");
