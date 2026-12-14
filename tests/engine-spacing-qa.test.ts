/**
 * Engine spacing QA (spec 3.9 spacing audit, 2026-12-11): generated
 * sites must carry the spacing system by construction — flow
 * SPACING, section padding on every section, card padding, column
 * gaps, pill separation, callbar single-line labels and a wrapping
 * footer nav. Removing any piece must fail QA.
 */

import { describe, expect, it } from "vitest";

import { generateSite, qaProjectFiles, type Brief, type ProjectFiles } from "../src/engine/index.js";

const BRIEF: Brief = {
  name: "Aire Valley Plumbing",
  type: "trades",
  tagline: "Fast, reliable plumbers across Leeds",
  location: { city: "Leeds", areas: ["Headingley", "Roundhay"] },
  contact: { phone: "0113 496 0123", email: "hello@airevalleyplumbing.co.uk" },
  services: [
    { name: "Emergency callouts", description: "Burst pipes and no-heat emergencies, day or night." },
    { name: "Boiler repair", description: "Fault finding and annual servicing." },
  ],
  hoursText: "Mon–Sat 7am–8pm",
  reviews: [{ author: "Sarah M.", text: "Within the hour, fixed the same night.", rating: 5 }],
};

const SPACING_IDS = [
  "spacing-flow",
  "spacing-section",
  "spacing-card",
  "spacing-cols-gap",
  "spacing-pill",
  "spacing-callbar",
  "spacing-footer-nav",
];

describe("engine spacing QA", () => {
  it("generated sites pass every static spacing check", async () => {
    const generated = generateSite(BRIEF);
    expect(generated.ok).toBe(true);
    const report = await qaProjectFiles(generated.files, { browser: false });
    for (const id of SPACING_IDS) {
      const check = report.checks.find((c) => c.id === id);
      expect(check, `missing ${id}`).toBeDefined();
      expect(check?.status, `${id}: ${check?.detail}`).toBe("pass");
    }
  });

  it("fails when SPACING is removed from the layout", async () => {
    const generated = generateSite(BRIEF);
    const files: ProjectFiles = { ...generated.files };
    files["layouts/main.kelik"] = (files["layouts/main.kelik"] as string).replace('SPACING "16px"\n', "");
    const report = await qaProjectFiles(files, { browser: false });
    expect(report.checks.some((c) => c.id === "spacing-flow" && c.status === "fail")).toBe(true);
    expect(report.ok).toBe(false);
  });

  it("fails when section padding is stripped", async () => {
    const generated = generateSite(BRIEF);
    const files: ProjectFiles = { ...generated.files };
    files["styles.kelik"] = (files["styles.kelik"] as string).replace(/PADDING "\d+px 0"/g, 'PADDING "0px"');
    const report = await qaProjectFiles(files, { browser: false });
    expect(report.checks.some((c) => c.id === "spacing-section" && c.status === "fail")).toBe(true);
  });

  it("fails when a section loses the section class", async () => {
    const generated = generateSite(BRIEF);
    const files: ProjectFiles = { ...generated.files };
    files["index.kelik"] = (files["index.kelik"] as string).replace('CLASS "section"\n', "");
    const report = await qaProjectFiles(files, { browser: false });
    expect(report.checks.some((c) => c.id === "spacing-section" && c.status === "fail")).toBe(true);
  });

  it("browser spacing check passes the generated site at both viewports", async () => {
    const generated = generateSite(BRIEF);
    const report = await qaProjectFiles(generated.files, { browser: true, outDir: null });
    const spacing = report.checks.filter((c) => c.id === "spacing");
    if (spacing.length === 0) {
      // No Chromium here: browser checks must skip honestly.
      expect(report.checks.some((c) => c.id === "browser" && c.status === "skip")).toBe(true);
      return;
    }
    for (const check of spacing) {
      expect(check.status, `${check.page} ${check.viewport}: ${check.detail}`).toBe("pass");
    }
  }, 180000);
});
