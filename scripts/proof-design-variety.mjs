import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import * as engine from "../dist/engine/index.js";
import { parseChatWebsiteBrief } from "../dist/agent/website-brief.js";

const outDir = process.env.HOME + "/workspace/your_files/kelik-design-variety-proof";
fs.mkdirSync(outDir, { recursive: true });
const prompts = [
  ["01-biryani", "Karachi Biryani House ki website banao, London mein hai, laal aur sunahra rang, Order online button"],
  ["02-spice", "Smash Burger street food restaurant website banao, Manchester mein hai, loaded burgers aur takeaway"],
  ["03-langar", "Noor fine dining restaurant website banao, Leeds mein hai, tasting menu, chef aur wine, evening booking"],
];
const sites = [];
for (const [slug, prompt] of prompts) {
  const brief = parseChatWebsiteBrief(prompt);
  const generated = engine.generateSite(brief);
  const build = engine.buildProject(generated.files);
  const index = build.pages.find((p) => p.path === "index.html");
  const dir = path.join(outDir, slug); fs.mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(generated.files)) {
    const out = path.join(dir, rel); fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, content);
  }
  const file = path.join(dir, "index.html");
  fs.writeFileSync(file, index.result.html);
  console.log(slug, "options", JSON.stringify(engine.designOptions(brief)));
  sites.push({ slug, file, type: brief.type, design: generated.design?.layoutArchetype,
    hero: generated.design?.layout?.hero, brand: generated.design?.palette?.brand,
    font: generated.design?.typography?.heading, bytes: index.result.html.length });
  console.log(slug, JSON.stringify(sites[sites.length - 1]));
}
const exe = process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
for (const s of sites) {
  for (const [label, w, h] of [["desktop", 1280, 900], ["390", 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    let errors = 0; page.on("pageerror", () => errors++);
    await page.goto("file://" + s.file, { waitUntil: "load" });
    await page.waitForTimeout(1200);
    const info = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      h1: document.querySelector("h1")?.textContent?.trim().slice(0, 60),
      headerBg: getComputedStyle(document.querySelector("header") || document.body).backgroundColor,
    }));
    console.log(s.slug, label, JSON.stringify(info), "errors", errors);
    await page.screenshot({ path: path.join(outDir, `${s.slug}-${label}.png`) });
    await ctx.close();
  }
}
await browser.close();
console.log("done");
