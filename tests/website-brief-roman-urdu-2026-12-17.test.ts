/**
 * Zain PC 2026-12-17 screenshot: a detailed Roman Urdu website
 * brief ("Karachi Biryani House London ki website banao. Phone
 * 020 7946 0958. Chicken biryani 9 pound… Pages: Home, Menu,
 * About, Gallery, Contact. Laal aur sunahra rang, online order
 * wala button.") reached the model brain, which replied "Please
 * open a text editor (like Notepad)…", and "opened" then died
 * with "I could not work out a safe next step".
 *
 * Root causes: Roman Urdu puts the noun first ("website
 * banao") and every build rule wanted verb-first English;
 * fuzzy heard-correction turned "House" into "Mouse"; the brief
 * parser dropped the name/city/phone/pound prices/red-gold
 * colours. A website brief builds in chat — never Notepad,
 * never Studio, never the brain.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { parseChatWebsiteBrief } from "../src/agent/website-brief.js";
import { generateSite, buildProject } from "../src/engine/index.js";
import {
  parseVoiceIntent, isEverydayCommand, isExplicitActionCommand,
  isWebsiteBuildRequest, createVoiceSession, handleVoiceUtterance,
} from "../src/agent/voice-interface.js";
import { correctHeardCommand } from "../src/agent/heard.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs");

const EXACT = "Karachi Biryani House London ki website banao. Phone 020 7946 0958. Chicken biryani 9 pound, kebab roll 7 pound, lassi 4 pound. Pages: Home, Menu, About, Gallery, Contact. Laal aur sunahra rang, online order wala button.";

describe("exact Zain biryani brief", () => {
  it("routes to create-website in chat, never brain/Notepad", () => {
    const plan = parseVoiceIntent(EXACT);
    expect(plan.kind).toBe("create-website");
    expect(plan.target).toContain("Karachi Biryani House");
    expect(plan.summary).toMatch(/no Studio will open/);
    // Everyday + explicit: desktop server must not send it to
    // the model brain first (that asked for Notepad).
    expect(isEverydayCommand(EXACT)).toBe(true);
    expect(isExplicitActionCommand(EXACT)).toBe(true);
    expect(isWebsiteBuildRequest(EXACT)).toBe(true);
  });

  it("heard-correction never rewrites the business name", () => {
    expect(correctHeardCommand(EXACT)).toContain("Biryani House");
    expect(correctHeardCommand(EXACT)).not.toContain("Mouse");
    expect(parseVoiceIntent(EXACT).request).toContain("Biryani House");
  });

  it("brief keeps name/city/phone/prices/pages/colours/order", () => {
    const brief = parseChatWebsiteBrief(EXACT, EXACT);
    expect(brief.name).toBe("Karachi Biryani House");
    expect(brief.type).toBe("restaurant");
    expect(brief.location?.city).toBe("London");
    expect(brief.contact?.phoneDisplay).toBe("020 7946 0958");
    expect(brief.pages?.map((p) => (typeof p === "string" ? p : p.slug)))
      .toEqual(["home", "menu", "about", "gallery", "contact"]);
    expect(brief.pricingPlans).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Chicken Biryani", price: "£9" }),
      expect.objectContaining({ name: "Kebab Roll", price: "£7" }),
      expect.objectContaining({ name: "Lassi", price: "£4" }),
    ]));
    expect(brief.services?.map((s) => s.name)).toContain("Chicken Biryani");
    expect(brief.services?.find((s) => s.name === "Chicken Biryani")?.price).toBe("£9");
    expect(brief.design?.palette).toMatch(/red and gold/);
    expect(brief.brand?.primary).toBe("#B91C1C");
    expect(brief.hero?.primaryCta).toBe("Order online");
    expect(brief.reviews).toBeUndefined();
  });

  it("generates and compiles every page with the stated facts", () => {
    const gen = generateSite(parseChatWebsiteBrief(EXACT, EXACT));
    expect(gen.ok).toBe(true);
    expect(gen.design?.requestedPalette).toBe("red and gold");
    const build = buildProject(gen.files);
    expect(build.ok).toBe(true);
    expect(build.pages.map((p) => p.path).sort()).toEqual(
      ["404.html", "about.html", "contact.html", "gallery.html", "index.html", "menu.html"]);
    const all = build.pages.map((p) => p.result.html ?? "").join("\n");
    expect(all).toContain("Karachi Biryani House");
    expect(all).toContain("020 7946 0958");
    expect(all).toContain("Chicken Biryani");
    expect(all).toContain("£9");
    expect(all).toContain("Order online");
    expect(all.toUpperCase()).toContain("#B91C1C");
    for (const page of build.pages) {
      expect(page.result.diagnostics.filter((d) => d.severity === "error"), page.file).toEqual([]);
    }
  });

  it("executor builds in chat, no Notepad/Studio ask", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-biryani-"));
    const r = await executePlan(
      { kind: "create-website", request: EXACT, target: EXACT, scope: "files.write" },
      { home, platform: "linux" });
    expect(r.ok).toBe(true);
    expect(r.verification?.verified).toBe(true);
    expect(r.message).toMatch(/Karachi Biryani House/);
    expect(r.message).not.toMatch(/Notepad|text editor/i);
    const site = path.join(home, "Documents", "Kelik Websites", "karachi-biryani-house");
    expect(fs.statSync(path.join(site, "index.html")).size).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(site, "menu.html"))).toBe(true);
  });

  it("one chat turn is ready to run, not a brief question", () => {
    const turn = handleVoiceUtterance(createVoiceSession(), EXACT);
    expect(turn.plan.kind).toBe("create-website");
    expect(turn.readyToRun).toBe(true);
    expect(turn.reply).not.toMatch(/Notepad|text editor/i);
  });
});

describe("word-order variants", () => {
  it.each([
    "Chai Wala dhaba ki website banao, Lahore, chai 100 rupay, paratha 150",
    "meri bakery ki website bana do",
    "ek salon ki website chahiye Birmingham mein",
    "landing page banao mere gym ke liye",
    "build a website for my bakery",
    "website bana do",
  ])("build: %s", (text) => {
    expect(parseVoiceIntent(text).kind).toBe("create-website");
    expect(isEverydayCommand(text)).toBe(true);
  });

  it.each([
    "website kholo",
    "meri website search karo",
    "website kaise banti hai",
    "website mat banao",
    "website ka rang badlo",
  ])("not a build: %s", (text) => {
    expect(isWebsiteBuildRequest(text)).toBe(false);
    expect(parseVoiceIntent(text).kind).not.toBe("create-website");
  });

  it("chai dhaba brief keeps name and rupay price", () => {
    const brief = parseChatWebsiteBrief(
      "Chai Wala dhaba ki website banao, Lahore, chai 100 rupay, paratha 150 rupay", "");
    expect(brief.name).toBe("Chai Wala Dhaba");
    expect(brief.type).toBe("restaurant");
    expect(brief.location?.city).toBe("Lahore");
    expect(brief.pricingPlans).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Chai", price: "Rs 100" }),
      expect.objectContaining({ name: "Paratha", price: "Rs 150" }),
    ]));
  });
});
