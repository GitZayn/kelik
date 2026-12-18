import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseDesignEditCommand } from "../src/agent/design-edit.js";
import { applyDesignEditCommand, applyDesignEditToProject, findKelikProject } from "../src/agent/design-edit-fs.js";
import { createVoiceSession, handleVoiceUtterance, isEverydayCommand, parseVoiceIntent } from "../src/agent/voice-interface.js";
import { generateSite, type Brief } from "../src/engine/generate.js";
import { buildProject } from "../src/engine/project-io.js";

/**
 * Chat iteration editing (design upgrade part C): a real generated
 * project is the fixture; every chat command (English + Roman
 * Urdu) edits design.json/styles in place, content is preserved,
 * and the project still compiles after each edit.
 */

// No reviews/faqs/pricingPlans and nothing for the FAQ deriver, so
// the generated home page starts without those three sections.
const BRIEF: Brief = {
  name: "Aire Valley Plumbing", type: "trades",
  tagline: "Fast, reliable plumbers across Leeds",
  hero: { headline: "Plumbers Leeds can rely on", subtext: "Same-day callouts, honest prices." },
  contact: { phone: "0113 496 0123", email: "hello@airevalleyplumbing.co.uk" },
  services: [
    { name: "Emergency callouts", description: "Burst pipes fixed day or night." },
    { name: "Boiler servicing", description: "Annual service with safety checks." },
  ],
};

const dirs: string[] = [];
function fixtureProject(): string {
  const generated = generateSite(BRIEF);
  expect(generated.ok).toBe(true);
  const dir = mkdtempSync(join(tmpdir(), "kelik-design-edit-"));
  dirs.push(dir);
  for (const [rel, content] of Object.entries(generated.files)) {
    const target = join(dir, rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
  // The owner later adds real data to brief.json (Studio) without
  // regenerating: added sections must seed from THIS, never invent.
  // Simulate a site built without the three addable sections
  // (whatever the generator chose to include): drop each such
  // SECTION block (indent-4 SECTION .. its indent-4 END).
  let home = readFileSync(join(dir, "index.kelik"), "utf8");
  for (const heading of ["What customers say", "Frequently asked questions", "Pricing"]) {
    const lines = home.split("\n");
    const h2 = lines.findIndex((l) => l.includes(`H2 "${heading}"`));
    if (h2 < 0) continue;
    let start = h2;
    while (start > 0 && !/^ {4}SECTION\b/.test(lines[start] as string)) start -= 1;
    let end = h2;
    while (end < lines.length && lines[end] !== "    END") end += 1;
    lines.splice(start, end - start + 1);
    home = lines.join("\n");
  }
  writeFileSync(join(dir, "index.kelik"), home, "utf8");
  const brief = JSON.parse(readFileSync(join(dir, "brief.json"), "utf8")) as Record<string, unknown>;
  brief.reviews = [{ author: "Sarah M.", text: "Within the hour, leak fixed.", rating: 5 }];
  brief.faqs = [{ question: "Do you guarantee your work?", answer: "Yes — 12 months on parts and labour." }];
  brief.pricingPlans = [{ name: "Care plan", price: "£12/month", details: "Annual service included." }];
  writeFileSync(join(dir, "brief.json"), `${JSON.stringify(brief, null, 2)}\n`, "utf8");
  baselines.set(dir, new Set(projectErrors(dir)));
  return dir;
}
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const read = (dir: string, rel: string): string => readFileSync(join(dir, rel), "utf8");
const readJson = (dir: string, rel: string): any => JSON.parse(read(dir, rel));

function expectContentPreserved(dir: string, briefBefore: string): void {
  const home = read(dir, "index.kelik");
  expect(home).toContain('H1 "Plumbers Leeds can rely on"');
  expect(home).toContain("Emergency callouts");
  expect(home).toContain("Burst pipes fixed day or night.");
  expect(read(dir, "brief.json")).toBe(briefBefore);
}
function projectErrors(dir: string): string[] {
  const files: Record<string, string> = {};
  for (const rel of ["kelik.json", "design.json", "brief.json", "styles.kelik",
    "layouts/main.kelik", "partials/cta.kelik", "index.kelik"]) {
    try { files[rel] = read(dir, rel); } catch { /* optional */ }
  }
  const kelik = readJson(dir, "kelik.json") as { pages?: { file: string }[] };
  for (const page of kelik.pages ?? []) {
    try { files[page.file] = read(dir, page.file); } catch { /* optional */ }
  }
  return buildProject(files).pages
    .flatMap((p) => p.result.diagnostics.filter((d) => d.severity === "error"))
    .map((d) => `${d.code}: ${d.message}`);
}
// Baseline compile errors of the freshly generated fixture, so an
// edit is judged on errors IT introduces, not pre-existing ones.
const baselines = new Map<string, Set<string>>();
function expectCompiles(dir: string): void {
  const baseline = baselines.get(dir) ?? new Set<string>();
  const fresh = projectErrors(dir).filter((e) => !baseline.has(e));
  expect(fresh).toEqual([]);
}

describe("design-edit command parsing (English + Roman Urdu)", () => {
  it("understands every command in both languages", () => {
    expect(parseDesignEditCommand("hero bara karo")).toMatchObject({ kind: "hero-size", direction: 1, urdu: false });
    expect(parseDesignEditCommand("make the hero bigger")).toMatchObject({ kind: "hero-size", direction: 1 });
    expect(parseDesignEditCommand("hero chota karo")).toMatchObject({ kind: "hero-size", direction: -1 });
    expect(parseDesignEditCommand("rang badlo, neela kar do")).toMatchObject({ kind: "colour", slot: "brand", colour: { name: "neela" } });
    expect(parseDesignEditCommand("change the colour to blue")).toMatchObject({ kind: "colour", colour: { hex: "#1D4ED8" } });
    expect(parseDesignEditCommand("button colour red karo")).toMatchObject({ kind: "colour", slot: "accent" });
    expect(parseDesignEditCommand("testimonials section add karo")).toMatchObject({ kind: "add-section", section: "reviews" });
    expect(parseDesignEditCommand("add a pricing section")).toMatchObject({ kind: "add-section", section: "pricing" });
    expect(parseDesignEditCommand("faq section lagao")).toMatchObject({ kind: "add-section", section: "faq" });
    expect(parseDesignEditCommand("font badlo, Poppins kar do")).toMatchObject({ kind: "font", font: "Poppins" });
    expect(parseDesignEditCommand("change the font to Playfair Display")).toMatchObject({ kind: "font", font: "Playfair Display" });
    expect(parseDesignEditCommand("dark karo")).toMatchObject({ kind: "mode", mode: "dark" });
    expect(parseDesignEditCommand("light karo")).toMatchObject({ kind: "mode", mode: "light" });
    expect(parseDesignEditCommand("make the website dark")).toMatchObject({ kind: "mode", mode: "dark" });
  });

  it("missing slots ask instead of guessing; non-edits stay null", () => {
    expect(parseDesignEditCommand("rang badlo")).toMatchObject({ kind: "colour", colour: undefined });
    expect(parseDesignEditCommand("font badlo")).toMatchObject({ kind: "font", font: undefined });
    expect(parseDesignEditCommand("section add karo")).toMatchObject({ kind: "add-section", section: undefined });
    expect(parseDesignEditCommand("create a website for my bakery")).toBeNull();
    expect(parseDesignEditCommand("make a dark website for my bakery")).toBeNull();
    expect(parseDesignEditCommand("play a song")).toBeNull();
    expect(parseDesignEditCommand("dark blue colour karo")).toMatchObject({ kind: "colour" });
  });

  it("chat route: edit-website plan, everyday, no permission card", () => {
    const plan = parseVoiceIntent("hero bara karo");
    expect(plan.kind).toBe("edit-website");
    expect(plan.scope).toBe("files.write");
    expect(JSON.parse(plan.target ?? "{}")).toMatchObject({ kind: "hero-size", direction: 1 });
    expect(isEverydayCommand("rang badlo, neela kar do")).toBe(true);
    const turn = handleVoiceUtterance(createVoiceSession(), "dark karo");
    expect(turn.plan.kind).toBe("edit-website");
    expect(turn.needsPermission).toBe(false);
    expect(turn.readyToRun).toBe(true);
    const ask = handleVoiceUtterance(createVoiceSession(), "rang badlo");
    expect(ask.readyToRun).toBe(false);
    expect(ask.reply).toContain("Which colour?");
    expect(parseVoiceIntent("create a website for my bakery").kind).toBe("create-website");
  });
});

describe("design edits on a fixture project (content preserved)", () => {
  it("hero bara karo / make hero smaller: heading + padding only", () => {
    const dir = fixtureProject();
    const briefBefore = read(dir, "brief.json");
    const before = readJson(dir, "design.json");
    const start = parseInt(before.typography.h1Size, 10) as number;
    const r = applyDesignEditToProject(dir, "hero bara karo");
    expect(r.ok).toBe(true);
    expect(r.changedFiles).toEqual(expect.arrayContaining(["design.json", "index.kelik", "layouts/main.kelik"]));
    expect(r.changedFiles).not.toContain("brief.json");
    expect(readJson(dir, "design.json").typography.h1Size).toBe(`${start + 8}px`);
    expect(read(dir, "layouts/main.kelik")).toContain(`SIZE "${start + 8}px"`);
    expect(read(dir, "index.kelik")).toMatch(/SECTION\n\s+CLASS "section"\n\s+PADDING "\d+px 0"/);
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);
    const back = applyDesignEditToProject(dir, "make the hero smaller");
    expect(back.ok).toBe(true);
    expect(readJson(dir, "design.json").typography.h1Size).toBe(`${start}px`);
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);
  });

  it("rang badlo / change colour: palette, tokens and baked hexes", () => {
    const dir = fixtureProject();
    const briefBefore = read(dir, "brief.json");
    const oldBrand = readJson(dir, "design.json").palette.brand as string;
    const r = applyDesignEditToProject(dir, "rang badlo, gulabi kar do");
    expect(r.ok).toBe(true);
    expect(readJson(dir, "design.json").palette.brand).toBe("#DB2777");
    expect(readJson(dir, "kelik.json").tokens.brand).toBe("#DB2777");
    for (const rel of ["index.kelik", "layouts/main.kelik", "styles.kelik"]) {
      expect(read(dir, rel).toUpperCase()).not.toContain(oldBrand.toUpperCase());
    }
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);
    const again = applyDesignEditToProject(dir, "change the colour to pink");
    expect(again.alreadyDone).toBe(true);
    expect(again.changedFiles).toEqual([]);
    const ask = applyDesignEditToProject(dir, "rang badlo");
    expect(ask.ok).toBe(false);
    expect(ask.needsClarification).toBe(true);
    expect(ask.changedFiles).toEqual([]);
  });

  it("section add karo: testimonials, faq, pricing seeded from brief.json, no duplicates", () => {
    const dir = fixtureProject();
    const briefBefore = read(dir, "brief.json");
    expect(read(dir, "index.kelik")).not.toContain("What customers say");

    const reviews = applyDesignEditToProject(dir, "testimonials section add karo");
    expect(reviews.ok).toBe(true);
    expect(read(dir, "index.kelik")).toContain('H2 "What customers say"');
    expect(read(dir, "index.kelik")).toContain("Within the hour, leak fixed.");
    expect(read(dir, "index.kelik")).toContain("Sarah M.");
    expect(readJson(dir, "design.json").layout.sectionOrder).toContain("reviews");
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);

    const faq = applyDesignEditToProject(dir, "add an faq section");
    expect(faq.ok).toBe(true);
    expect(read(dir, "index.kelik")).toContain('H2 "Frequently asked questions"');
    expect(read(dir, "index.kelik")).toContain("Do you guarantee your work?");
    expectCompiles(dir);

    const pricing = applyDesignEditToProject(dir, "pricing section add karo");
    expect(pricing.ok).toBe(true);
    expect(read(dir, "index.kelik")).toContain('H2 "Pricing"');
    expect(read(dir, "index.kelik")).toContain("Care plan");
    expect(read(dir, "index.kelik")).toContain("£12/month");
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);

    const dupe = applyDesignEditToProject(dir, "add a testimonials section");
    expect(dupe.alreadyDone).toBe(true);
    expect(dupe.changedFiles).toEqual([]);
    expect(read(dir, "index.kelik").match(/What customers say/g)).toHaveLength(1);
  });

  it("font badlo: heading + body in design.json and layout STYLE", () => {
    const dir = fixtureProject();
    const briefBefore = read(dir, "brief.json");
    const r = applyDesignEditToProject(dir, "font badlo, Poppins kar do");
    expect(r.ok).toBe(true);
    const design = readJson(dir, "design.json");
    expect(design.typography.heading).toBe("Poppins");
    expect(design.typography.body).toBe("Poppins");
    const layout = read(dir, "layouts/main.kelik");
    expect(layout).toContain('FONT "Poppins, system-ui');
    expect(layout.match(/FONT "Poppins/g)?.length).toBeGreaterThanOrEqual(3);
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);
    const serif = applyDesignEditToProject(dir, "change the heading font to Playfair Display");
    expect(serif.ok).toBe(true);
    expect(readJson(dir, "design.json").typography.heading).toBe("Playfair Display");
    expect(readJson(dir, "design.json").typography.body).toBe("Poppins");
    expectCompiles(dir);
  });

  it("dark karo then light karo restores the exact light palette", () => {
    const dir = fixtureProject();
    const briefBefore = read(dir, "brief.json");
    const lightPalette = readJson(dir, "design.json").palette;
    const dark = applyDesignEditToProject(dir, "dark karo");
    expect(dark.ok).toBe(true);
    const darkDesign = readJson(dir, "design.json");
    expect(darkDesign.mode).toBe("dark");
    expect(darkDesign.palette.paper).toBe("#0F172A");
    expect(darkDesign.palette.ink).toBe("#F1F5F9");
    expect(darkDesign.palette.brand).toBe(lightPalette.brand);
    expect(readJson(dir, "kelik.json").tokens.paper).toBe("#0F172A");
    expect(read(dir, "styles.kelik")).toContain('BACKGROUND "#1E293B"');
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);

    const light = applyDesignEditToProject(dir, "light karo");
    expect(light.ok).toBe(true);
    expect(readJson(dir, "design.json").mode).toBe("light");
    expect(readJson(dir, "design.json").palette).toEqual(lightPalette);
    expect(readJson(dir, "kelik.json").tokens.paper).toBe(lightPalette.paper);
    expectContentPreserved(dir, briefBefore);
    expectCompiles(dir);
  });

  it("finds the project under Documents/Kelik Websites; honest when none", () => {
    const dir = fixtureProject();
    const home = mkdtempSync(join(tmpdir(), "kelik-home-"));
    dirs.push(home);
    const siteDir = join(home, "Documents", "Kelik Websites", "aire-valley");
    mkdirSync(siteDir, { recursive: true });
    for (const rel of ["design.json", "kelik.json", "brief.json", "styles.kelik", "index.kelik"]) {
      writeFileSync(join(siteDir, rel), read(dir, rel), "utf8");
    }
    mkdirSync(join(siteDir, "layouts"), { recursive: true });
    writeFileSync(join(siteDir, "layouts/main.kelik"), read(dir, "layouts/main.kelik"), "utf8");
    expect(findKelikProject({ home, cwd: home })).toBe(siteDir);
    const r = applyDesignEditCommand("dark karo", { home, cwd: home });
    expect(r.ok).toBe(true);
    expect(r.projectDir).toBe(siteDir);

    const emptyHome = mkdtempSync(join(tmpdir(), "kelik-empty-"));
    dirs.push(emptyHome);
    const none = applyDesignEditCommand("dark karo", { home: emptyHome, cwd: emptyHome });
    expect(none.ok).toBe(false);
    expect(none.message).toContain("I could not find an existing website project");
    expect(none.changedFiles).toEqual([]);
  });
});
