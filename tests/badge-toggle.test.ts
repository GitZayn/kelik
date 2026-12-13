import { describe, expect, it } from "vitest";
import { applyBadgeToSource, badgeFromSource } from "../src/studio/badge-pure.js";
import { compile } from "../src/index.js";

const PAGE = `// kelik: 3.20\nPAGE "Home"\nHEAD\n    TITLE "Home page title here"\n    DESCRIPTION "A test page for the badge toggle checks."\nEND HEAD\nBODY\n    MAIN\n        H1 "Hi there"\n        P "Welcome to the test page."\n    END\nEND BODY\nEND PAGE\n`;
const WITH_BADGE = PAGE.replace('    TITLE "Home page title here"', '    TITLE "Home page title here"\n    BADGE TRUE');

describe("verified badge toggle (3.20.7)", () => {
  it("new source has badge off by default", () => {
    expect(badgeFromSource(PAGE)).toBe(false);
  });
  it("toggle on writes BADGE TRUE into HEAD, off removes it", () => {
    const on = applyBadgeToSource(PAGE, true);
    expect(badgeFromSource(on)).toBe(true);
    expect(on).toContain("    BADGE TRUE\nEND HEAD");
    const off = applyBadgeToSource(on, false);
    expect(badgeFromSource(off)).toBe(false);
    expect(off).not.toContain("BADGE");
  });
  it("existing badge is kept until toggled off; idempotent", () => {
    expect(badgeFromSource(WITH_BADGE)).toBe(true);
    expect(applyBadgeToSource(WITH_BADGE, true).match(/BADGE TRUE/g)).toHaveLength(1);
    expect(applyBadgeToSource(PAGE, false)).toBe(PAGE);
  });
  it("creates HEAD when missing", () => {
    const bare = `PAGE "Home"\nBODY\n    MAIN\n        H1 "Hi there"\n    END\nEND BODY\nEND PAGE\n`;
    const on = applyBadgeToSource(bare, true);
    expect(on).toContain("HEAD\n    BADGE TRUE\nEND HEAD");
  });
  it("badge renders only when on", () => {
    const offHtml = compile(PAGE).html ?? "";
    const onHtml = compile(applyBadgeToSource(PAGE, true)).html ?? "";
    expect(offHtml).not.toContain("Built with Kelik");
    expect(onHtml).toContain("Built with Kelik");
  });
});

import { generateSite, qaProjectFiles, type Brief } from "../src/engine/index.js";

const BRIEF: Brief = {
  name: "Aire Valley Plumbing", type: "trades",
  tagline: "Fast, reliable plumbers across Leeds",
  location: { city: "Leeds", areas: ["Headingley"] },
  contact: { phone: "0113 496 0123", email: "hello@airevalleyplumbing.co.uk" },
  services: [{ name: "Emergency callouts", description: "Burst pipes fixed day or night." }],
  hoursText: "Mon–Sat 7am–8pm",
  reviews: [{ author: "Sarah M.", text: "Within the hour.", rating: 5 }],
};

describe("badge default off + QA respects off (3.20.7)", () => {
  it("generated new websites carry no BADGE TRUE", () => {
    const generated = generateSite(BRIEF);
    expect(generated.ok).toBe(true);
    for (const [file, source] of Object.entries(generated.files)) {
      expect(source, file).not.toContain("BADGE TRUE");
    }
  });
  it("QA badge checks pass when the badge is off", async () => {
    const generated = generateSite(BRIEF);
    const report = await qaProjectFiles(generated.files, { browser: false });
    for (const id of ["badge-bytes", "badge-seam", "credit-single"]) {
      const checks = report.checks.filter((c) => c.id === id);
      expect(checks.length, id).toBeGreaterThan(0);
      for (const c of checks) expect(c.status, `${id}: ${c.detail}`).toBe("pass");
    }
  });
  it("QA badge checks still pass when toggled on", async () => {
    const generated = generateSite(BRIEF);
    const files = { ...generated.files };
    for (const file of Object.keys(files)) {
      if (file.endsWith(".kelik") && (files[file] ?? "").includes('PAGE "')) {
        files[file] = applyBadgeToSource(files[file] as string, true);
      }
    }
    const report = await qaProjectFiles(files, { browser: false });
    for (const id of ["badge-bytes", "badge-seam"]) {
      for (const c of report.checks.filter((x) => x.id === id)) {
        expect(c.status, `${id}: ${c.detail}`).toBe("pass");
      }
    }
  });
});
