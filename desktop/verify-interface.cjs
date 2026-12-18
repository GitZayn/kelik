"use strict";
/** Phase 3: common verification interface. Completion criteria are
 * typed checkers over evidence; generic page text can never satisfy a
 * specific criterion (homepage-text-as-answer impossible by construction).
 * Model self-pass is not evidence. */
const fs = require("node:fs");

const CHECKERS = {
  url: (c, e) => Boolean(e.url) && (!c.includes || String(e.url).includes(c.includes))
    // Exact host or a real subdomain only: evil-youtube.com must
    // not satisfy host youtube.com (plain endsWith allowed it).
    && (!c.host || (() => { try { const h = new URL(e.url).hostname.toLowerCase();
      const want = String(c.host).toLowerCase().replace(/^www\./, "");
      return h === want || h.endsWith(`.${want}`); } catch { return false; } })()),
  file: (c, e) => {
    const p = c.path || e.file; if (!p) return false;
    try { const s = fs.statSync(p); return s.size > 0 && (!c.minBytes || s.size >= c.minBytes); } catch { return false; }
  },
  uiText: (c, e) => Boolean(c.text) && String(e.pageText || e.text || "").toLowerCase().includes(String(c.text).toLowerCase()),
  playback: (c, e) => Number(e.currentTime) > Number(c.after ?? 0) && e.paused === false,
  sentList: (c, e) => Array.isArray(e.sent) && e.sent.some((m) =>
    (!c.to || String(m.to || "").includes(c.to)) && (!c.includes || String(m.text || m.subject || "").includes(c.includes))),
  confirmation: (c, e) => Boolean(e.confirmation) && (!c.includes || String(e.confirmation).includes(c.includes)),
  terminalOutput: (c, e) => Boolean(e.output) && (!c.includes || String(e.output).includes(c.includes))
    && (c.exitCode === undefined || e.exitCode === c.exitCode),
  deployment: (c, e) => Boolean(e.deploymentStatus)
    && (!c.status || String(e.deploymentStatus).toLowerCase() === String(c.status).toLowerCase())
    && (!c.project || String(e.project || e.url || "").toLowerCase().includes(String(c.project).toLowerCase())),
  release: (c, e) => Boolean(e.version) && Array.isArray(e.assets) && e.assets.length > 0
    && (!c.version || String(e.version).includes(c.version)),
  websiteQa: (c, e) => e.qa && e.qa.compiled === e.qa.pages && e.qa.proof === e.qa.pages && e.qa.pages > 0,
  researchSource: (c, e) => Array.isArray(e.sources) && e.sources.length >= (c.minSources || 1),
  skillSaved: (c, e) => Boolean(e.skill && e.skill.name),
};
function verify(criteria = [], evidence = {}) {
  const checks = (criteria || []).map((c) => {
    const fn = CHECKERS[c.type];
    let pass = false;
    try { pass = Boolean(fn && fn(c, evidence || {})); } catch { pass = false; }
    return { type: c.type, pass,
      evidence: pass ? `${c.type} criterion met` : `${c.type} criterion NOT met by evidence` };
  });
  return { verified: checks.length > 0 && checks.every((x) => x.pass), checks,
    evidence: checks.map((x) => x.evidence).join("; ") || "no criteria — cannot verify" };
}
// Criteria derived from a plan before execution (completion condition).
function criteriaFor(plan = {}) {
  const req = String(plan.request || "").toLowerCase();
  const out = [];
  if (/deployment status/.test(req)) out.push({ type: "deployment" });
  if (/latest release|attached/.test(req)) out.push({ type: "release" });
  if (plan.kind === "play-song") out.push({ type: "playback" });
  if (["open-website","open-browser"].includes(plan.kind)) out.push({ type: "url" });
  if (["write-file","create-website"].includes(plan.kind)) out.push({ type: "file" });
  if (plan.kind === "create-website") out.push({ type: "websiteQa" });
  if (["pc-terminal","run-command"].includes(plan.kind)) out.push({ type: "terminalOutput" });
  if (plan.kind === "gmail-compose") out.push({ type: "sentList" });
  return out;
}
module.exports = { CHECKERS, verify, criteriaFor };
