/**
 * Zain PC 2026-12-17: detailed Roman Urdu gym website prompt
 * failed on 3.20.65 — Kelik read the whole prompt back as the
 * task name ("confirm nahi ho saka ke London mein ek premium
 * gym ki website banao... ho gaya") and asked "Naam bata do".
 * Root causes: brief parser took the first clause as the name,
 * type stayed generic, page list/style/palette dropped
 * ("black white aur red" never matched the palette, plural
 * "Contact pages" substring-matched the contact page focus),
 * verify target was the whole prompt, and the reply was
 * naturalised twice. A detailed prompt must build in chat.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { parseChatWebsiteBrief } from "../src/agent/website-brief.js";
import { generateSite, buildProject } from "../src/engine/index.js";
import { naturalReply } from "../src/agent/reply-style.js";
import { parseVoiceIntent } from "../src/agent/voice-interface.js";

const require = createRequire(import.meta.url);
const { executePlan } = require("../desktop/execute.cjs");

const EXACT = "London mein ek premium gym ki website banao. Bold brutalist style, black white aur red colours. Home, Classes, Trainers, Pricing aur Contact pages hon. Hero mein bara headline, membership prices, class timetable, trainer cards, reviews aur free trial booking form ho. Mobile par bhi perfect design ho.";

describe("exact Zain gym prompt", () => {
  it("routes to create-website in chat, never search/Studio", () => {
    const plan = parseVoiceIntent(EXACT);
    expect(plan.kind).toBe("create-website");
  });

  it("brief derives name/type/city/pages/design, never the prompt as name", () => {
    const brief = parseChatWebsiteBrief(EXACT, EXACT);
    expect(brief.name).toBe("London Premium Gym");
    expect(brief.type).toBe("gym");
    expect(brief.location?.city).toBe("London");
    expect(brief.pages?.map((p) => (typeof p === "string" ? p : p.slug)))
      .toEqual(["home", "classes", "trainers", "pricing", "contact"]);
    expect(brief.design?.style).toMatch(/bold brutalist/);
    expect(brief.design?.palette).toMatch(/black and white with red/);
    expect(brief.hero?.headline).toBeTruthy();
    expect(brief.form?.subject).toMatch(/free trial/i);
    // No invented contact/prices/reviews.
    expect(brief.contact).toBeUndefined();
    expect(brief.reviews).toBeUndefined();
    expect(brief.services?.every((s) => !s.price)).toBe(true);
  });

  it("generates real .kelik, compiles all pages with proof/a11y", () => {
    const gen = generateSite(parseChatWebsiteBrief(EXACT, EXACT));
    expect(gen.ok).toBe(true);
    expect(gen.design?.requestedStyle).toBe("bold-brutalist");
    expect(gen.design?.requestedPalette).toBe("black and white with red");
    expect(gen.design?.pageFocus).toBeUndefined();
    const kelik = Object.keys(gen.files).filter((f) => f.endsWith(".kelik"));
    expect(kelik).toContain("classes.kelik");
    expect(kelik).toContain("trainers.kelik");
    expect(kelik).toContain("pricing.kelik");
    const build = buildProject(gen.files);
    expect(build.ok).toBe(true);
    expect(build.pages.map((p) => p.path).sort()).toEqual(
      ["404.html", "classes.html", "contact.html", "index.html", "pricing.html", "trainers.html"]);
    for (const page of build.pages) {
      expect(page.result.html, page.file).toBeTruthy();
      expect(page.result.proof, page.file).toBeTruthy();
      expect(page.result.proof?.a11y.contrast.every((c) => c[4] !== false), page.file).toBe(true);
      expect(page.result.diagnostics.filter((d) => d.severity === "error"), page.file).toEqual([]);
    }
    const home = build.pages.find((p) => p.path === "index.html")!.result.html!;
    expect(home).toMatch(/#D92323/i);
    expect(home).toMatch(/Train hard/i);
    expect(home).toMatch(/overflow-x/i); // mobile guard
  });

  it("executor builds in chat with concise verified report, no prompt echo", async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "kelik-gym-"));
    const r = await executePlan(
      { kind: "create-website", request: EXACT, target: EXACT, scope: "files.write" },
      { home, platform: "linux" });
    expect(r.ok).toBe(true);
    expect(r.verification?.verified).toBe(true);
    expect(r.message).toMatch(/London Premium Gym/);
    expect(r.message).toMatch(/Bold brutalist/);
    expect(r.message).toMatch(/classes/);
    expect(r.message).not.toMatch(/Naam bata do/);
    expect(r.message).not.toContain("Mobile par bhi perfect design ho");
    const site = path.join(home, "Documents", "Kelik Websites", "london-premium-gym");
    expect(fs.statSync(path.join(site, "index.html")).size).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(site, "index.kelik"))).toBe(true);
  });
});

describe("variants", () => {
  it("English detailed gym prompt with a real name keeps the name", () => {
    const brief = parseChatWebsiteBrief(
      "Create a website for IronWorks Gym in Manchester. Bold brutalist style, black and red colours. Home, Classes, Pricing and Contact pages. Free trial booking form.",
      "IronWorks Gym");
    expect(brief.name).toMatch(/IronWorks/);
    expect(brief.type).toBe("gym");
    expect(brief.location?.city).toBe("Manchester");
    expect(generateSite(brief).ok).toBe(true);
  });

  it("Roman Urdu salon prompt derives name and pages", () => {
    const brief = parseChatWebsiteBrief(
      "Birmingham mein ek salon ki website banao. Home, Treatments, Prices aur Contact pages hon. Booking form ho.",
      "");
    expect(brief.type).toBe("salon");
    expect(brief.name).toBe("Birmingham Salon");
    expect(brief.pages?.length).toBe(4);
  });

  it("bare create-a-website still has no invented facts", () => {
    const brief = parseChatWebsiteBrief("website banao", "");
    expect(brief.contact).toBeUndefined();
    expect(brief.pages).toBeUndefined();
  });
});

describe("reply never repeats the whole prompt or double-naturalises", () => {
  it("long unconfirmed target is shortened", () => {
    const r = naturalReply(EXACT, false,
      `I tried, but I couldn't confirm ${EXACT} worked — I don't want to claim it did.`,
      "create-website");
    expect(r).not.toContain("Mobile par bhi");
    expect(r).not.toMatch(/Naam bata do/);
    // Second pass (conversationalReply) must not append a tail.
    const r2 = naturalReply(EXACT, false, r, "create-website");
    expect(r2).toBe(r);
  });
});
