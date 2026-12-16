import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseBusinessSpec, buildBusinessAppHtml, qaBusinessApp } = require("../desktop/business-app.cjs");

// Zain 2026-12-16: train Kelik on the business-app prompts file
// (own licence). Representative prompts across business types,
// cities, currencies and role sets — the full 10,000-prompt run is
// scripts/business-app-qa.mjs (report: model/business-app-qa-report.md).
const PROMPTS: Record<string, string> = {
  agencyLondon: `Build a complete, production-quality business management web application for a small web development agency in London, UK.
The system must include:
1. Client management (create, view, edit, delete).
2. Enquiry management with pipeline stages.
3. Project management with deadlines and progress.
4. Invoices with automatic totals and VAT calculations in GBP (configurable rate).
5. Payment tracking, including part payments.
6. Task management.
7. Dashboard with revenue, outstanding invoices and active projects.
8. Search, filters and sorting.
9. User authentication with Admin, Manager and Developer roles, each with defined permissions.
10. Responsive mobile-friendly interface.
11. Hosting and domain renewals.
12. Support ticketing.`,
  plumbingKarachi: `Build a complete, production-quality business management web application for a small plumbing company in Karachi, Pakistan.
The system must include:
1. Client management (create, view, edit, delete).
2. Enquiry management with pipeline stages.
3. Job management with deadlines and progress.
4. Invoices with automatic totals and sales tax calculations in PKR (configurable rate).
5. Payment tracking, including part payments.
6. Task management.
7. Dashboard with revenue, outstanding invoices and active jobs.
8. Search, filters and sorting.
9. User authentication with Admin, Manager and Technician roles, each with defined permissions.
10. Responsive mobile-friendly interface.
11. Engineer dispatch.
12. Parts stock.`,
  dentalNewYork: `Build a complete, production-quality business management web application for a small dental practice in New York, USA.
The system must include:
1. Patient management (create, view, edit, delete).
2. Enquiry management with pipeline stages.
3. Treatment plan management with deadlines and progress.
4. Invoices with automatic totals and sales tax calculations in USD (configurable rate).
5. Payment tracking, including part payments.
6. Task management.
7. Dashboard with revenue, outstanding invoices and active treatment plans.
8. Search, filters and sorting.
9. User authentication with Admin, Manager and Clinician roles, each with defined permissions.
10. Responsive mobile-friendly interface.
11. Tooth charting.
12. Recall reminders.`,
};

describe("business-app prompts training", () => {
  it("parses business, city, currency, tax and roles from the spec", () => {
    const cfg = parseBusinessSpec(PROMPTS.agencyLondon);
    expect(cfg.business).toBe("web development agency");
    expect(cfg.city).toBe("London");
    expect(cfg.currency).toBe("GBP");
    expect(cfg.taxLabel).toBe("VAT");
    expect(cfg.taxRate).toBe(20);
    expect(cfg.roles).toEqual(["Admin", "Manager", "Developer"]);
    const pk = parseBusinessSpec(PROMPTS.plumbingKarachi);
    expect(pk.currency).toBe("PKR");
    expect(pk.taxRate).toBe(18);
    expect(pk.roles).toContain("Technician");
  });

  it("builds exactly the requested modules, incl. business-specific ones", () => {
    const cfg = parseBusinessSpec(PROMPTS.dentalNewYork);
    const labels = cfg.modules.map((m: { label: string }) => m.label);
    expect(labels).toContain("Patient Management");
    expect(labels).toContain("Treatment Plan Management");
    expect(labels).toContain("Tooth Charting");
    expect(labels).toContain("Recall Reminders");
    expect(labels).toContain("Invoices");
    expect(labels).toContain("Payments");
    expect(cfg.modules.length).toBe(8);
  });

  it("generated app passes every QA check for each prompt", () => {
    for (const spec of Object.values(PROMPTS)) {
      const qa = qaBusinessApp(spec, buildBusinessAppHtml(spec));
      expect(qa.failed).toEqual([]);
      expect(qa.passed).toBe(qa.checks.length);
    }
  });

  it("login handler does not collide with the login section id", () => {
    // Browser QA 2026-12-16: onclick="login()" resolved to the
    // <section id="login"> element, so login never ran.
    const html = buildBusinessAppHtml(PROMPTS.agencyLondon);
    expect(html).toContain('onclick="doLogin()"');
    expect(html).not.toContain('onclick="login()"');
  });

  it("free-form spec without a numbered list still gets core modules", () => {
    const cfg = parseBusinessSpec("Build a business management app with invoices, payments and tasks for my shop");
    const labels = cfg.modules.map((m: { label: string }) => m.label);
    expect(labels).toContain("Invoices");
    expect(labels).toContain("Payments");
    expect(labels).toContain("Tasks");
  });

  it("escapes spec text in the generated title", () => {
    const html = buildBusinessAppHtml('Build a business management web application for a small <script>alert(1)</script> agency in London, UK.\n1. Client management (create, view, edit, delete).');
    expect(html).not.toContain("<script>alert(1)</script> agency");
  });
});
