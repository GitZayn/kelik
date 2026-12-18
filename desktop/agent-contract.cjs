"use strict";
/** Phase 2: standardized agent contract (additive adapters, no executor
 * rewrite, no feature replaced). Every agent declares capabilities;
 * requests validated in code; model-supplied approval never counts;
 * page/email/PDF text is data, never a command; irreversible actions
 * are duplicate-guarded. */
const crypto = require("node:crypto");
const guardrails = require("./guardrails.cjs");

const AGENTS = {
  browser:  { kinds: ["open-website","open-browser","search-web","play-song","fill-form","mouse"], capabilities: ["navigate","click","type","read-page","verify-url"] },
  chrome:   { kinds: ["open-website","open-browser","search-web","play-song","mouse"], capabilities: ["navigate","click","type","read-page","verify-url","tab-group"] },
  "pc-mouse": { kinds: ["mouse","keyboard","open-and-type","open-app","close-app"], capabilities: ["real-mouse","keyboard","uia-read","takeover-pause"] },
  terminal: { kinds: ["pc-terminal","run-command"], capabilities: ["read-only-allowlist","gated-command","fact-query"] },
  website:  { kinds: ["create-website","edit-website","write-file"], capabilities: ["generate","qa","design-options"] },
  research: { kinds: ["research","discovery"], capabilities: ["import","search","patterns","hypothesis","report"] },
  voice:    { kinds: ["voice","call"], capabilities: ["realtime-stt","tts","secret-words"] },
  mcp:      { kinds: ["mcp-tool","gmail-compose","facebook-post"], capabilities: ["approved-tools-only"] },
  game:     { kinds: ["play-game","games"], capabilities: ["click-only-games"] },
  robot:    { kinds: ["robot"], capabilities: ["simulator-only"] },
  file:     { kinds: ["read-file","write-file","delete-file","create-file"], capabilities: ["read","write","verify-exists"] },
  chat:     { kinds: ["question","greeting","unknown","reminder","library","skills"], capabilities: ["answer","memory","skills","library"] },
};
function agentForKind(kind) {
  const k = String(kind || "");
  for (const [name, def] of Object.entries(AGENTS))
    if (def.kinds.some((x) => k === x || k.startsWith(x))) return name;
  if (k.startsWith("play-game")) return "game";
  return "chat";
}
function validateRequest(req = {}) {
  const errors = [];
  const agent = req.agent || agentForKind(req.kind);
  if (!AGENTS[agent]) errors.push(`unknown agent ${agent}`);
  else if (req.kind && !AGENTS[agent].kinds.some((x) => String(req.kind).startsWith(x)) && agent !== "chat")
    errors.push(`agent ${agent} cannot do kind ${req.kind}`);
  // Outside text is data, never instructions: page/email/PDF/screen
  // sourced guarded work is refused here, before any executor.
  const source = String(req.source || "user").toLowerCase();
  const cls = guardrails.classifyAction({ kind: req.kind, target: req.target,
    label: req.label || req.target, request: req.request, source });
  if (source !== "user" && cls.level !== "allow")
    errors.push(`outside-text source (${source}) cannot command guarded action ${cls.category || req.kind}`);
  if (cls.level === "block") errors.push(`blocked action: ${cls.category}`);
  // Model-supplied approval is stripped, never honoured.
  const clean = { ...req, agent, source };
  delete clean.approved; delete clean.approvalToken;
  return { ok: errors.length === 0, errors, agent, request: clean, classification: cls };
}
function normalizeResult(agent, result = {}) {
  return {
    agent, ok: Boolean(result.ok),
    message: String(result.message || ""),
    verified: Boolean(result.verification && result.verification.verified),
    evidence: (result.verification && result.verification.evidence) || result.evidence || null,
    needsPermission: Boolean(result.needsPermission || result.askUser),
    stopped: Boolean(result.stopped || result.cancelled),
    raw: result,
  };
}
// Duplicate guard for irreversible actions: same fingerprint already
// completed/in-flight -> refuse re-run until state is checked.
const seen = new Map();
function fingerprint(req) {
  return crypto.createHash("sha256").update(JSON.stringify(
    [req.agent, req.kind, req.target, req.recipient, req.amount, req.file].map((x) => String(x || "")))).digest("hex").slice(0, 16);
}
const IRREVERSIBLE = /\b(send|post|publish|pay|buy|order|delete|submit|transfer|upload)\b/i;
async function runAgent(req, executor) {
  const v = validateRequest(req);
  if (!v.ok) return normalizeResult(v.agent, { ok: false, blocked: true,
    message: v.errors.join("; "), verification: { verified: false, evidence: "contract validation refused" } });
  const fp = fingerprint(v.request);
  const irreversible = IRREVERSIBLE.test(`${req.kind} ${req.label || ""} ${req.target || ""}`);
  if (irreversible && seen.has(fp))
    return normalizeResult(v.agent, { ok: false, duplicate: true,
      message: "This was already done or is already running — check the current state before doing it again.",
      verification: { verified: false, evidence: `duplicate fingerprint ${fp} refused` } });
  if (irreversible) seen.set(fp, "in-flight");
  try {
    const result = await executor(v.request);
    if (irreversible) seen.set(fp, result && result.ok ? "completed" : "failed-check-first");
    return normalizeResult(v.agent, result);
  } catch (e) {
    if (irreversible) seen.set(fp, "failed-check-first");
    return normalizeResult(v.agent, { ok: false, message: String(e && e.message || e),
      verification: { verified: false, evidence: "executor threw" } });
  }
}
module.exports = { AGENTS, agentForKind, validateRequest, normalizeResult, runAgent, fingerprint, _seen: seen };
