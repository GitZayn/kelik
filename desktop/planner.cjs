"use strict";
/** Phase 4: planner — decomposition, dependencies, capability
 * validation, parent/child completion, cancellation. Additive:
 * existing combined plans still run; this validates and records. */
const contract = require("./agent-contract.cjs");

function decompose(request) {
  const text = String(request || "").trim();
  const clauses = text.split(/\s*,\s*(?:and\s+)?|\s+and then\s+|\s+then\s+|\s+phir\s+/i)
    .map((s) => s.trim()).filter(Boolean);
  const parts = clauses.length ? clauses : [text];
  return parts.map((clause, i) => {
    const kind = kindOf(clause);
    const agent = contract.agentForKind(kind);
    // Sequential by default; only independent read-only/browser
    // clauses may run parallel. Real mouse/keyboard never parallel.
    const parallelSafe = ["browser","chrome","research","chat"].includes(agent)
      && !/\b(click|type|likho|submit|send|delete|pay|tell me|batao|status)\b/i.test(clause);
    return { index: i, clause, kind, agent,
      dependsOn: i === 0 || parallelSafe ? [] : [i - 1],
      parallelSafe };
  });
}
function kindOf(clause) {
  const r = clause.toLowerCase();
  if (/^(open|kholo).*(vercel|github|youtube|chrome|website|site)/.test(r) || /\b(vercel|github|youtube)\b/.test(r)) return "open-website";
  if (/\b(click|dabao)\b/.test(r)) return "mouse";
  if (/\b(type|likho)\b/.test(r)) return "keyboard";
  if (/\b(disk|gpu|wi-?fi|battery|driver|signal)\b/.test(r)) return "pc-terminal";
  if (/website banao|create.*website|build.*website/.test(r)) return "create-website";
  if (/research/.test(r)) return "research";
  if (/tell me|batao|status|version|files/.test(r)) return "question";
  return "unknown";
}
function validatePlan(subtasks, available = null) {
  const errors = [];
  for (const s of subtasks) {
    const v = contract.validateRequest({ kind: s.kind, agent: s.agent, request: s.clause, source: "user" });
    if (!v.ok) errors.push(...v.errors);
    if (available && !available.includes(s.agent)) errors.push(`agent ${s.agent} not available for: ${s.clause}`);
    for (const d of s.dependsOn) if (d >= s.index) errors.push(`bad dependency ${d} -> ${s.index}`);
  }
  return { ok: errors.length === 0, errors };
}
function readySubtasks(subtasks, doneIndexes) {
  const done = new Set(doneIndexes);
  return subtasks.filter((s) => !done.has(s.index) && s.dependsOn.every((d) => done.has(d)));
}
function parentComplete(childStates) {
  return childStates.length > 0 && childStates.every((s) => s === "COMPLETED");
}
module.exports = { decompose, kindOf, validatePlan, readySubtasks, parentComplete };
