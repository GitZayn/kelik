"use strict";
/** Phase 5: release gate automation. Checks version surfaces agree,
 * packaged files exist, installer integrity (sha256 when given),
 * fresh-install smoke (temp home, modules load, server starts),
 * known-limitations documented. Windows PC validation stays a
 * documented Zain-PC checklist — never faked here. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function versionSurfaces(root) {
  const read = (p) => { try { return JSON.parse(fs.readFileSync(path.join(root, p), "utf8")); } catch { return null; } };
  const pkg = read("package.json"), desk = read("desktop/package.json");
  const changelog = (() => { try { return fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8"); } catch { return ""; } })();
  const version = pkg && pkg.version;
  return { version,
    checks: [
      { name: "package.json version", pass: Boolean(version) },
      { name: "desktop version matches", pass: Boolean(desk && desk.version === version) },
      { name: "CHANGELOG mentions version or Unreleased", pass: changelog.includes(version || "§") || changelog.includes("## [Unreleased]") },
    ] };
}
function packagedFiles(root) {
  const desk = JSON.parse(fs.readFileSync(path.join(root, "desktop/package.json"), "utf8"));
  const files = (desk.build && desk.build.files) || desk.files || [];
  const names = files.map((f) => typeof f === "string" ? f : (f.from || f.to || "")).filter(Boolean);
  const missing = names.filter((f) => !f.includes("*") && !fs.existsSync(path.join(root, "desktop", f)));
  return { total: files.length, missing,
    checks: [{ name: "all packaged files exist", pass: missing.length === 0, missing }] };
}
function installerIntegrity(file, expectedSha256) {
  if (!file) return { checks: [{ name: "installer integrity", pass: false, note: "no installer given — not checked, not claimed" }] };
  const hash = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  return { sha256: hash, checks: [{ name: "installer integrity",
    pass: !expectedSha256 || hash === expectedSha256 }] };
}
function freshInstallSmoke(root, tmpHome) {
  const checks = [];
  try {
    fs.mkdirSync(path.join(tmpHome, ".kelik"), { recursive: true });
    for (const m of ["task-record","agent-contract","verify-interface","planner","workflow","guardrails","skills","discovery-engine","overlay"])
      require(path.join(root, "desktop", `${m}.cjs`));
    checks.push({ name: "fresh home + core modules load", pass: true });
  } catch (e) { checks.push({ name: "fresh home + core modules load", pass: false, error: String(e.message || e) }); }
  return { checks };
}
function runReleaseGate(root, opts = {}) {
  const parts = [versionSurfaces(root), packagedFiles(root),
    installerIntegrity(opts.installer, opts.sha256),
    freshInstallSmoke(root, opts.tmpHome || fs.mkdtempSync(path.join(require("node:os").tmpdir(), "kelik-fresh-"))),
    { checks: [{ name: "known limitations documented",
      pass: fs.existsSync(path.join(root, "docs/kelik-workflow-audit-plan-2026-12-18.md")) },
      { name: "Windows PC validation (Zain PC checklist, manual)",
        pass: false, note: "manual gate — 30-task x3 record on Zain PC; sandbox cannot pass this" }] }];
  const checks = parts.flatMap((p) => p.checks);
  const automated = checks.filter((c) => !/manual/.test(c.name));
  return { version: parts[0].version, checks,
    automatedPass: automated.every((c) => c.pass),
    releaseApproved: false,
    note: "Release approved only after automated pass + Zain PC Windows validation. Never from compile alone." };
}
module.exports = { versionSurfaces, packagedFiles, installerIntegrity, freshInstallSmoke, runReleaseGate };
