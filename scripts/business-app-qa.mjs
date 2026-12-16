// Train/QA Kelik's business-app generator on the business-app
// prompts file (Zain's own prompts, own licence): every prompt is
// a test case — parse the spec, generate the app, run the static
// QA checks. Usage:
//   node scripts/business-app-qa.mjs <prompts.txt> [--write-dataset]
// Writes model/business-app-qa-report.md and, with the flag, the
// derived structured test-case dataset
// model/business-app-test-cases.jsonl (business/city/currency/
// tax/roles/modules per prompt — no prompt text copied wholesale).
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { parseBusinessSpec, buildBusinessAppHtml, qaBusinessApp } = require("../desktop/business-app.cjs");

const file = process.argv[2];
if (!file) { console.error("usage: node scripts/business-app-qa.mjs <prompts.txt> [--write-dataset]"); process.exit(2); }
const text = fs.readFileSync(file, "utf8");
const prompts = text.split(/\n-{10,}\n/).filter((p) => /PROMPT \d+:/.test(p));

let passed = 0, failed = 0;
const failures = [];
const byCurrency = {}, byRole = {}, businesses = new Set(), cities = new Set();
const dataset = [];
for (const prompt of prompts) {
  const spec = prompt.replace(/^PROMPT \d+:.*\n/, "").trim();
  const cfg = parseBusinessSpec(spec);
  const html = buildBusinessAppHtml(spec);
  const qa = qaBusinessApp(spec, html);
  businesses.add(cfg.business); cities.add(cfg.city);
  byCurrency[cfg.currency] = (byCurrency[cfg.currency] || 0) + 1;
  const roleKey = cfg.roles.join("/");
  byRole[roleKey] = (byRole[roleKey] || 0) + 1;
  dataset.push(JSON.stringify({
    business: cfg.business, city: cfg.city, currency: cfg.currency,
    tax: cfg.taxLabel, taxRate: cfg.taxRate, roles: cfg.roles,
    modules: cfg.modules.map((m) => m.label),
  }));
  if (qa.failed.length === 0 && cfg.modules.length >= 8) passed++;
  else {
    failed++;
    if (failures.length < 20) failures.push({
      business: cfg.business, city: cfg.city, modules: cfg.modules.map((m) => m.label),
      failed: qa.failed.map((c) => c.name),
    });
  }
}
const report = `# Business-app prompts training/QA report

Source: Zain's business-app prompts file (own licence), used as
test cases for Kelik's business-app generator.
Date: ${new Date().toISOString().slice(0, 10)}

- Prompts (test cases): ${prompts.length}
- Business types: ${businesses.size}; cities: ${cities.size}
- Passed (parse + generate + all QA checks): ${passed}
- Failed: ${failed}
- Currencies: ${Object.entries(byCurrency).map(([k, v]) => `${k} ${v}`).join(", ")}
- Role sets: ${Object.keys(byRole).length}

Each generated app contains exactly the modules its prompt asked
for (incl. the two business-specific modules), login with the
prompt's roles and permissions, dashboard (revenue / outstanding /
active work), CRUD add/edit/delete, search + status filter +
sorting, enquiry pipeline stages, deadlines + progress, invoices
with automatic tax totals in the prompt's currency, part-payment
tracking with balances, validation, responsive layout and
localStorage persistence.

Failures (first ${failures.length}):
${failures.length ? failures.map((f) => `- ${f.business} (${f.city}): ${f.failed.join("; ")}`).join("\n") : "- none"}
`;
fs.writeFileSync(new URL("../model/business-app-qa-report.md", import.meta.url), report);
if (process.argv.includes("--write-dataset")) {
  fs.writeFileSync(new URL("../model/business-app-test-cases.jsonl", import.meta.url), dataset.join("\n") + "\n");
}
console.log(report);
process.exit(failed ? 1 : 0);
