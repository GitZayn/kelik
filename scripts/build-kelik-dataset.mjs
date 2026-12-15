#!/usr/bin/env node
/** Build Kelik's own dataset from the repo: valid examples, invalid
 * mutations with real compiler diagnostics + fixes, website tasks.
 * Output: model/kelik-own-dataset.jsonl (licence: Kelik's own repo). */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "../dist/compiler.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rows = [];
const errors = (src) => compile(src).diagnostics.filter((d) => d.severity === "error" || d.level === "error");

for (const file of readdirSync(join(root, "examples")).filter((f) => f.endsWith(".kelik"))) {
  const source = readFileSync(join(root, "examples", file), "utf8");
  const diags = errors(source);
  const compiled = compile(source);
  rows.push({ kind: "valid_program", source: `examples/${file}`, licence: "Kelik repo (source-available)", program: source, valid: diags.length === 0, diagnostics: diags.map((d) => d.message), expected: { compiles: diags.length === 0, htmlBytes: (compiled.html ?? compiled.output ?? "").length }, validation: "compile() diagnostics must be error-free" });
  // Invalid mutations with real diagnostics and the fix (the original).
  const mutations = [
    ["remove END PAGE", source.replace(/END PAGE\s*$/, "")],
    ["unknown keyword", source.replace(/BODY/, "BODYY")],
    ["unclosed quote", source.replace(/"([^"]*)"/, '"$1')],
  ];
  for (const [name, mutated] of mutations) {
    if (mutated === source) continue;
    const md = errors(mutated);
    if (!md.length) continue;
    rows.push({ kind: "compiler_error_fix", source: `examples/${file}`, licence: "Kelik repo (source-available)", mutation: name, program: mutated, valid: false, diagnostics: md.map((d) => d.message), fix: source, expected: { compiles: false, fixCompiles: errors(source).length === 0 }, validation: "mutated program errors; fix compiles clean" });
  }
  rows.push({ kind: "website_task", source: `examples/${file}`, task: `Build the website described by ${file} with Kelik, verify it compiles with no errors, and check mobile layout.`, program: source });
}
// Syntax snippets from SPEC headings
const spec = readFileSync(join(root, "docs/SPEC.md"), "utf8");
for (const m of spec.matchAll(/^#{2,3}\s+(.+)$/gm)) {
  rows.push({ kind: "syntax_topic", source: "docs/SPEC.md", topic: m[1].trim() });
}
writeFileSync(join(root, "model/kelik-own-dataset.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const by = {};
for (const r of rows) by[r.kind] = (by[r.kind] ?? 0) + 1;
console.log(`kelik-own-dataset: ${rows.length} rows`, by);
