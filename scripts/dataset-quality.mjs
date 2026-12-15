#!/usr/bin/env node
/** Dataset quality engine: dedupe, licence, contamination, leakage, versioning.
 * Usage: node scripts/dataset-quality.mjs <file.jsonl> [--heldout <file>] */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error("usage: dataset-quality.mjs <file.jsonl> [--heldout <file>]"); process.exit(2); }
const heldoutIdx = rest.indexOf("--heldout");
const norm = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
const load = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const rows = load(file);
const seen = new Map(); let duplicates = 0; const licences = new Set(); let missingLicence = 0;
for (const r of rows) {
  const key = (r.kind??"")+"|"+norm(r.program ?? r.text ?? r.task ?? JSON.stringify(r));
  if (seen.has(key)) duplicates++; else seen.set(key, r);
  if (r.licence || r.license) licences.add(r.licence ?? r.license); else if (!String(r.source ?? "").startsWith("examples/") && r.source !== "docs/SPEC.md") missingLicence++;
}
let leakage = 0;
if (heldoutIdx >= 0) {
  const held = new Set(load(rest[heldoutIdx + 1]).map((r) => norm(r.program ?? r.text ?? r.task ?? "")));
  leakage = rows.filter((r) => held.has(norm(r.program ?? r.text ?? r.task ?? ""))).length;
}
const version = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12);
const report = { file, rows: rows.length, duplicates, missingLicence, licences: [...licences], leakage, datasetVersion: version,
  verdict: duplicates === 0 && leakage === 0 ? "clean" : "needs-cleaning" };
console.log(JSON.stringify(report, null, 2));
if (leakage > 0) process.exit(1);
