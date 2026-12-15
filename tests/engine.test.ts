/**
 * AI Website Generation Engine (spec 3.6): brief validation,
 * deterministic generation, the repair loop, QA (static + browser)
 * and deploy plans.
 */

import { describe, expect, it } from "vitest";

import {
  buildProject,
  deployPlan,
  generateSite,
  qaProjectFiles,
  repairProjectFiles,
  validateBrief,
  type Brief,
  type ProjectFiles,
} from "../src/engine/index.js";
import { verifyDocument } from "../src/verify.js";

const DEMO_BRIEF: Brief = {
  name: "PassFirst Driving School",
  type: "driving-school",
  tagline: "Calm, patient driving lessons",
  location: { city: "Leeds", areas: ["Headingley", "Harehills", "Roundhay", "Morley"] },
  contact: { phone: "+44 7123 456789", whatsapp: "+447123456789", email: "hello@passfirst.example" },
  services: [
    { name: "Manual lessons", description: "One-to-one manual lessons in a dual-controlled car.", price: "£38 per hour", duration: "1 hour" },
    { name: "Automatic lessons", description: "Automatic lessons for a calmer start.", price: "£42 per hour", duration: "1 hour" },
    { name: "Intensive course", description: "A focused course for learners with a test booked.", price: "£650", duration: "20 hours" },
  ],
  hours: "Mo-Sa 08:00-20:00",
  hoursText: "Monday to Saturday, 8am to 8pm",
  photos: [
    { src: "assets/hero.svg", alt: "A PassFirst instructor and learner in a dual-controlled car", caption: "Your first lesson starts in a quiet area." },
    { src: "assets/pass.svg", alt: "A learner holding a pass certificate" },
  ],
  reviews: [
    { author: "Priya S.", text: "Passed first time. Calm, clear teaching from start to finish.", rating: 5, source: "Google" },
    { author: "Tom H.", text: "Booked an intensive course and passed in six weeks.", rating: 5 },
  ],
  brand: { primary: "#0B6E4F", ink: "#14213D" },
  form: { action: "web3forms", web3formsKey: "12345678-1234-1234-1234-123456789abc" },
  domain: "https://passfirst.example",
};

describe("brief validation", () => {
  it("accepts a complete brief", () => {
    const result = validateBrief(DEMO_BRIEF);
    expect(result.ok).toBe(true);
    expect(result.brief?.name).toBe("PassFirst Driving School");
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("reports structured errors for a bad brief", () => {
    const result = validateBrief({
      type: "spaceship",
      contact: { email: "not-an-email" },
      brand: { primary: "green" },
      services: [{ price: "£10" }],
      analytics: "UA-123",
    });
    expect(result.ok).toBe(false);
    const codes = result.diagnostics.map((d) => d.code);
    // Nothing is required: a missing name defaults to
    // "My Website" and a nameless service is dropped, so no
    // KB1003 — only the typed-wrong values below error.
    expect(codes).not.toContain("KB1003");
    expect(codes).toContain("KB1004"); // unknown type
    expect(codes).toContain("KB1006"); // bad email
    expect(codes).toContain("KB1012"); // bad colour
    expect(codes).toContain("KB1016"); // bad analytics id
    for (const d of result.diagnostics) expect(d.path).toBeTypeOf("string");
  });

  it("create-website wizard brief: blank optional contact fields are absent, not errors", () => {
    // Regression 2026-12-13: wizard sent whatsapp:"" (no field existed)
    // and creation failed even though a phone number was given.
    const result = validateBrief({
      name: "Quote Co", type: "trades", tagline: "", description: "  ", hoursText: "",
      contact: { phone: "07700 900123", email: "", whatsapp: "" },
      location: { city: "", areas: [] },
      services: [{ name: "Boiler repair", price: "", description: "" }],
    });
    expect(result.ok).toBe(true);
    expect(result.brief?.contact?.phone).toBe("07700900123");
    expect(result.brief?.contact?.whatsapp).toBeUndefined();
    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("normalises WhatsApp numbers: spaces, +, 00, dashes, brackets, plain number", () => {
    for (const [input, expected] of [
      ["+44 7482 795329", "+447482795329"],
      ["0044 7482 795329", "+447482795329"],
      ["(07700) 900-123", "07700900123"],
      [447482795329, "447482795329"],
      ["  +92 300 0000000 ", "+923000000000"],
    ] as const) {
      const result = validateBrief({ name: "X", type: "trades", contact: { whatsapp: input } });
      expect(result.ok).toBe(true);
      expect(result.brief?.contact?.whatsapp).toBe(expected);
    }
  });

  it("bad WhatsApp number gets a friendly error, not a schema message", () => {
    const result = validateBrief({ name: "X", type: "trades", contact: { whatsapp: "call me" } });
    expect(result.ok).toBe(false);
    const msg = result.diagnostics.find((d) => d.path === "contact.whatsapp")?.message ?? "";
    expect(msg).toContain("WhatsApp number");
    expect(msg).not.toContain("non-empty string");
  });

  it("warns (not errors) when prices are missing — prices are never invented", () => {
    const result = validateBrief({
      name: "Quote Co",
      type: "trades",
      contact: { phone: "07123456789" },
      services: [{ name: "Boiler repair" }],
    });
    expect(result.ok).toBe(true);
    expect(result.diagnostics.some((d) => d.code === "KB1009" && d.severity === "warning")).toBe(true);
  });
});

describe("generation", () => {
  it("generates a complete 6-page project (incl. 404) that compiles and verifies", () => {
    const result = generateSite(DEMO_BRIEF);
    expect(result.ok).toBe(true);
    expect(result.pages.map((p) => p.path)).toEqual([
      "index.html",
      "lessons.html",
      "prices.html",
      "about.html",
      "contact.html",
      "404.html",
    ]);
    for (const expected of [
      "kelik.json",
      "brief.json",
      "layouts/main.kelik",
      "styles.kelik",
      "partials/cta.kelik",
      "index.kelik",
      "contact.kelik",
      "sitemap.xml",
      "robots.txt",
      "TODO.md",
      "assets/hero.svg",
    ]) {
      expect(result.files[expected], expected).toBeDefined();
    }

    const build = buildProject(result.files);
    expect(build.ok).toBe(true);
    for (const page of build.pages) {
      expect(page.result.html).not.toBeNull();
      expect(verifyDocument(page.result.html as string).ok).toBe(true);
      expect(page.result.proof?.integrations?.business?.type).toBe("DrivingSchool");
    }
    const contact = build.pages.find((p) => p.path === "contact.html");
    expect(contact?.result.proof?.forms?.configured).toBe(1);
    expect(contact?.result.html).toContain("api.web3forms.com");
    const home = build.pages.find((p) => p.path === "index.html");
    expect(home?.result.html).toContain("Priya S.");
    expect(home?.result.html).toContain("wa.me/447123456789");
    const prices = build.pages.find((p) => p.path === "prices.html");
    expect(prices?.result.html).toContain("£38 per hour");
  });

  it("is deterministic: same brief → byte-identical project", () => {
    const a = generateSite(DEMO_BRIEF);
    const b = generateSite(JSON.parse(JSON.stringify(DEMO_BRIEF)) as Brief);
    expect(b.files).toEqual(a.files);
    expect(b.todos).toEqual(a.todos);
  });

  it("never invents prices: missing prices become TODOs and honest copy", () => {
    const result = generateSite({
      name: "Quote Co",
      type: "trades",
      contact: { phone: "07123456789" },
      services: [{ name: "Boiler repair" }],
    });
    expect(result.ok).toBe(true);
    expect(result.todos.some((t) => t.id === "price-boiler-repair" && t.severity === "needed")).toBe(true);
    const build = buildProject(result.files);
    const prices = build.pages.find((p) => p.path === "prices.html");
    expect(prices?.result.html).toContain("Ask for a quote");
    expect(prices?.result.html).not.toMatch(/£\d/);
  });

  it("every industry pack generates a compilable site", () => {
    for (const type of ["driving-school", "trades", "restaurant", "salon", "generic-business"]) {
      const result = generateSite({
        name: `Test ${type}`,
        type,
        location: { city: "Leeds", areas: ["Headingley"] },
        contact: { phone: "+44 7123 456789", email: "hi@example.co.uk" },
        services: [{ name: "Core service", description: "What we do.", price: "£50" }],
        hours: "Mo-Fr 09:00-17:00",
        hoursText: "Monday to Friday, 9am to 5pm",
        form: { action: "https://example.co.uk/hook" },
        domain: "https://example.co.uk",
      });
      expect(result.ok, type).toBe(true);
      const build = buildProject(result.files);
      expect(build.ok, type).toBe(true);
      for (const page of build.pages) {
        expect(verifyDocument(page.result.html as string).ok, `${type} ${page.path}`).toBe(true);
      }
    }
  });

  it("darkens a low-contrast brand colour and reports it", () => {
    const result = generateSite({
      name: "Pale Co",
      type: "generic-business",
      contact: { phone: "07123456789" },
      services: [{ name: "Thing", price: "£10" }],
      brand: { primary: "#808080" },
    });
    expect(result.ok).toBe(true);
    const kelikJson = JSON.parse(result.files["kelik.json"] as string) as { tokens: { brand: string } };
    expect(kelikJson.tokens.brand).not.toBe("#808080");
    expect(result.todos.some((t) => t.id === "brand-contrast")).toBe(true);
  });
});

describe("repair loop", () => {
  it("fixes five seeded errors across iterations", () => {
    const generated = generateSite(DEMO_BRIEF);
    expect(generated.ok).toBe(true);
    const files: ProjectFiles = { ...generated.files };

    // 1. Invalid TARGET (KL3024 fix)
    files["index.kelik"] = (files["index.kelik"] as string).replace(
      'TITLE "PassFirst Driving School | Driving Lessons in Leeds"',
      'TITLE "PassFirst Driving School | Driving Lessons in Leeds"\n    TARGET "htmll"',
    );
    // 2. Unknown class (KL3043 fix, did-you-mean)
    files["index.kelik"] = (files["index.kelik"] as string).replace('CLASS "card"', 'CLASS "crad"');
    // 3. Invalid INPUT TYPE (KL3008 fix)
    files["contact.kelik"] = (files["contact.kelik"] as string).replace('TYPE "EMAIL"', 'TYPE "EMIAL"');
    // 4. javascript: URL (KL3003 fix) — seeded in the shared CTA partial,
    //    so repair must edit the partial file via span.file mapping.
    files["partials/cta.kelik"] = (files["partials/cta.kelik"] as string).replace(
      'URL "contact.html"',
      'URL "javascript:alert(1)"',
    );
    // 5. Invalid BUTTON VARIANT (KL3010 fix)
    files["contact.kelik"] = (files["contact.kelik"] as string).replace(
      'ACTION "SUBMIT_FORM"',
      'ACTION "SUBMIT_FORM"\n        VARIANT "pil"',
    );

    const broken = buildProject(files);
    expect(broken.ok).toBe(false);

    const { files: repaired, report } = repairProjectFiles(files);
    expect(report.ok).toBe(true);
    expect(report.fixesApplied).toBeGreaterThanOrEqual(5);
    const codes = report.iterations.flatMap((i) => i.applied.map((f) => f.code));
    for (const code of ["KL3024", "KL3043", "KL3008", "KL3003", "KL3010"]) {
      expect(codes, code).toContain(code);
    }
    expect(buildProject(repaired).ok).toBe(true);
    expect(repaired["index.kelik"]).toContain('TARGET "html"');
    expect(repaired["contact.kelik"]).toContain('TYPE "EMAIL"');
    expect(repaired["partials/cta.kelik"]).not.toContain("javascript:");
    expect(report.changedFiles).toContain("partials/cta.kelik");
  });

  it("reports unfixable diagnostics instead of guessing", () => {
    const generated = generateSite(DEMO_BRIEF);
    const files: ProjectFiles = { ...generated.files };
    files["index.kelik"] = (files["index.kelik"] as string).replace(
      'H1 "Learn to drive in Leeds — calmly, at your pace"',
      'H1 "Learn to drive in Leeds — calmly, at your pace"\n    INCLUDE "partials/missing.kelik"',
    );
    const { report } = repairProjectFiles(files);
    expect(report.ok).toBe(false);
    expect(report.remaining.some((r) => r.diagnostic.code === "KL3038")).toBe(true);
  });

  it("dry-run reports fixes without applying them", () => {
    const generated = generateSite(DEMO_BRIEF);
    const files: ProjectFiles = { ...generated.files };
    files["contact.kelik"] = (files["contact.kelik"] as string).replace('TYPE "TEL"', 'TYPE "TLE"');
    const { files: after, report } = repairProjectFiles(files, { dryRun: true });
    expect(report.fixesApplied).toBeGreaterThanOrEqual(1);
    expect(after["contact.kelik"]).toContain('TYPE "TLE"');
  });
});

describe("QA", () => {
  it("passes the generated demo site (static checks)", async () => {
    const generated = generateSite(DEMO_BRIEF);
    const report = await qaProjectFiles(generated.files, { browser: false });
    const failures = report.checks.filter((c) => c.status === "fail");
    expect(failures).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.checks.some((c) => c.id === "form" && c.status === "pass")).toBe(true);
    expect(report.checks.some((c) => c.id === "schema" && c.status === "pass")).toBe(true);
  });

  it("catches a broken image and low contrast", async () => {
    const generated = generateSite(DEMO_BRIEF);
    const files: ProjectFiles = { ...generated.files };
    delete files["assets/hero.svg"];
    const broken = await qaProjectFiles(files, { browser: false });
    expect(broken.ok).toBe(false);
    expect(broken.checks.some((c) => c.id === "images-exist" && c.status === "fail")).toBe(true);

    const lowContrast: ProjectFiles = { ...generated.files };
    const kelikJson = JSON.parse(lowContrast["kelik.json"] as string) as { tokens: Record<string, string> };
    kelikJson.tokens.ink = "#E2E8F0";
    lowContrast["kelik.json"] = `${JSON.stringify(kelikJson, null, 2)}\n`;
    const contrast = await qaProjectFiles(lowContrast, { browser: false });
    expect(contrast.checks.some((c) => c.id === "contrast" && c.status === "fail")).toBe(true);
  });

  it("browser checks catch horizontal overflow", async () => {
    const generated = generateSite(DEMO_BRIEF);
    const files: ProjectFiles = { ...generated.files };
    files["index.kelik"] = (files["index.kelik"] as string).replace(
      'H2 "Driving lessons"',
      'H2 "Driving lessons"\n    DIV\n        WIDTH "2400px"\n        P "Wide"\n    END',
    );
    const report = await qaProjectFiles(files, { browser: true });
    const browserRan = report.checks.some((c) => c.id === "overflow");
    if (browserRan) {
      expect(report.checks.some((c) => c.id === "overflow" && c.status === "fail" && c.page === "index.html")).toBe(true);
    } else {
      // No Chromium in this environment: browser checks must skip honestly.
      expect(report.checks.some((c) => c.id === "browser" && c.status === "skip")).toBe(true);
    }
  }, 120000);

  it("browser QA passes the demo site with screenshots", async () => {
    const generated = generateSite(DEMO_BRIEF);
    const report = await qaProjectFiles(generated.files, { browser: true, outDir: null });
    const browserRan = report.checks.some((c) => c.id === "overflow");
    if (browserRan) {
      const failures = report.checks.filter((c) => c.status === "fail");
      expect(failures).toEqual([]);
    } else {
      expect(report.checks.some((c) => c.id === "browser" && c.status === "skip")).toBe(true);
    }
  }, 180000);
});

describe("deploy plans", () => {
  it("vercel plan builds, deploys via CLI and never embeds tokens", () => {
    const generated = generateSite(DEMO_BRIEF);
    const plan = deployPlan("vercel", generated.files);
    expect(plan.command).toEqual(["vercel", "deploy", "dist", "--prod", "--yes"]);
    expect(plan.steps.join(" ")).toContain("vercel login");
    expect(plan.files["vercel.json"]).toBeDefined();
    expect(JSON.stringify(plan)).not.toMatch(/ghp_|github_pat_|VERCEL_TOKEN\s*=/);
  });

  it("github-pages plan writes a workflow", () => {
    const generated = generateSite(DEMO_BRIEF);
    const plan = deployPlan("github-pages", generated.files);
    expect(plan.files[".github/workflows/kelik-pages.yml"]).toContain("actions/deploy-pages");
    expect(plan.steps.join(" ")).toContain("GitHub Actions");
  });
});
