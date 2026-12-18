"use strict";
/**
 * Kelik Skill Learning (Zain, 2026-12-17, for 3.20.72):
 * after a VERIFIED completed task, Kelik saves it as a named
 * skill (steps, element names, completion proof — no personal
 * data/secrets), lists it in the Skills tab, and runs it again
 * from chat ("skill chalao <name>") through the same workflow
 * gates + proof check. A failed skill is marked failed and
 * relearned from the next verified run of the same task.
 *
 * Integration: every saved skill is also written to the
 * learned-solutions library (verified method only). Central
 * sharing is consent-ON + login only, masked, and a skill
 * from another user enters as a CANDIDATE until locally
 * verified. No central endpoint = no upload, ever (no fake).
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const learned = require("./learned-solutions.cjs");

const GUARDED_RE = /\b(delete|remove|pay|payment|send|bhejo|post|submit|upload|install|overwrite|move|rename|settings)\b/i;
const SKIP_KINDS = new Set(["greeting", "conversation", "question", "unknown", "stop", "game", "scene3d", "research", "skills", "library", "robot"]);

function defaultFile() {
  const home = process.env.KELIK_HOME || path.join(os.homedir(), ".kelik");
  return path.join(home, "skills.json");
}
function fileStore(file) {
  const target = file || defaultFile();
  return {
    file: target,
    read() { try { return JSON.parse(fs.readFileSync(target, "utf8")); } catch { return null; } },
    write(data) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const tmp = target + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
      fs.renameSync(tmp, target);
    },
  };
}
function memoryStore(initial) {
  let data = initial ? JSON.parse(JSON.stringify(initial)) : null;
  return {
    read: () => (data ? JSON.parse(JSON.stringify(data)) : null),
    write(next) { data = JSON.parse(JSON.stringify(next)); },
    dump: () => (data ? JSON.parse(JSON.stringify(data)) : null),
  };
}

function cleanName(name) {
  const c = learned.cleanField(String(name || "").replace(/\s+/g, " ").trim(), 60);
  return c.ok ? c.text.replace(/[^\p{L}\p{N} _-]/gu, "").trim() : "";
}
function autoName(request, plan) {
  const base = cleanName(request) || cleanName((plan && (plan.target || plan.kind)) || "");
  const words = base.split(/\s+/).filter(Boolean).slice(0, 6).join(" ");
  return words ? words[0].toUpperCase() + words.slice(1) : "Untitled skill";
}
function normName(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(); }

function createSkills(opts = {}) {
  const store = opts.store || fileStore(opts.file);
  const now = typeof opts.now === "function" ? opts.now : () => Date.now();
  const library = opts.library || null; // learned-solutions instance

  function load() {
    let data = null;
    try { data = store.read(); } catch { data = null; }
    if (!data || !Array.isArray(data.skills)) return { version: 1, skills: [] };
    return { version: 1, skills: data.skills.filter((s) => s && s.id && s.name) };
  }
  function persist(data) { try { store.write(data); return true; } catch { return false; } }
  const clone = (s) => (s ? JSON.parse(JSON.stringify(s)) : null);

  function list() { return load().skills.map(clone); }
  function find(query) {
    const q = normName(query);
    if (!q) return null;
    const skills = load().skills;
    return clone(
      skills.find((s) => s.id === query) ||
      skills.find((s) => normName(s.name) === q) ||
      skills.find((s) => normName(s.name).includes(q) || q.includes(normName(s.name))) ||
      null);
  }

  /**
   * Save a skill from a verified completed task only.
   * input: {request, plan, execution:{ok,verified?,message},
   *         name?, steps?, elements?, proof?}
   */
  function saveFromVerifiedTask(input = {}) {
    const plan = input.plan || {};
    const execution = input.execution || {};
    if (execution.ok !== true) return { saved: false, reason: "not-verified" };
    // Partial task (one half missing, e.g. online search
    // failed) is never a skill, even if ok was set wrongly.
    if (execution.partial || execution.verified === false)
      return { saved: false, reason: "partial" };
    if (SKIP_KINDS.has(plan.kind)) return { saved: false, reason: "not-a-task" };
    // Smalltalk / Kelik's own spoken phrases are never a skill,
    // even if some executor marked them ok (call echo bug).
    if (/^\s*(anytime|glad (that|it) helped|anything else|want anything else|you'?re welcome|no problem|my pleasure|happy to help|thank(s| you)|shukriya|koi baat nahi|khushi hui madad|aur kuch)[\s.!?]*$/i.test(String(input.request || plan.request || "")))
      return { saved: false, reason: "smalltalk" };
    // Small talk / personal-memory asks are never a skill, even
    // if a search executor marked them ok (Zain PC 3.20.76:
    // "How song you're going" and "whats my name?" were both
    // saved as skills).
    if (/\b(how are you|how'?s it going|hows it going|how is it going|how song (?:you'?re |you )?going|how you doing|what'?s up|whats up|what'?s my name|whats my name|what is my name|mera naam kya hai|what'?s my business|whats my business|what do you remember)\b/i.test(String(input.request || plan.request || "")))
      return { saved: false, reason: "smalltalk" };
    const proofRaw = input.proof || execution.proof || execution.message || "";
    const proof = learned.cleanField(proofRaw, 300);
    if (!proof.ok) return { saved: false, reason: "no-proof", reasons: proof.reasons };
    const stepsIn = Array.isArray(input.steps) && input.steps.length ? input.steps
      : [`${plan.kind || "task"}: ${plan.target || plan.request || input.request || ""}`.trim(),
         "Verify completion proof on screen"];
    const steps = [];
    for (const s of stepsIn.slice(0, 12)) {
      const c = learned.cleanField(s, 300);
      if (!c.ok) return { saved: false, reason: "personal-data", reasons: c.reasons };
      steps.push(c.text);
    }
    const elements = [];
    for (const e of (input.elements || []).slice(0, 12)) {
      const c = learned.cleanField(e, 120);
      if (!c.ok) return { saved: false, reason: "personal-data", reasons: c.reasons };
      elements.push(c.text);
    }
    // A backend-search method already learned for this task
    // must survive the skill save (Zain: "seekhta nahi" —
    // generic "kind: target" steps used to overwrite the
    // dxdiag/netsh method, so the next run changed nothing).
    let method = "";
    let learnedHit = null;
    if (input.method) {
      const mc = learned.cleanField(input.method, 900);
      if (mc.ok) method = mc.text;
    }
    if (library) {
      try {
        let hit = library.lookup({ request: input.request, plan });
        if (!hit) for (const kind of ["pc-terminal", "windows-search",
            "unknown", "mouse", "keyboard", "open-app", "search-web"]) {
          hit = library.lookup({ request: input.request, plan: { ...plan, kind } });
          if (hit) break;
        }
        if (hit && hit.method && !/^[a-z-]+: .*verify completion proof/i.test(hit.method)) {
          learnedHit = hit;
          if (!method) method = hit.method;
        }
      } catch {}
    }
    const name = cleanName(input.name) || autoName(input.request, plan);
    if (!name) return { saved: false, reason: "no-name" };
    const signature = (learnedHit && learnedHit.signature)
      || learned.taskSignature({ request: input.request, plan }) ||
      `skill:${crypto.createHash("sha256").update(normName(name)).digest("hex").slice(0, 24)}`;
    const data = load();
    const existing = data.skills.find((s) => s.signature === signature || normName(s.name) === normName(name));
    const ts = now();
    const skill = {
      id: existing ? existing.id : `skill-${crypto.createHash("sha256").update(signature + ts).digest("hex").slice(0, 12)}`,
      name: existing && !input.name ? existing.name : name,
      signature,
      kind: String(plan.kind || "task"),
      target: (learned.cleanField(plan.target || "", 200).text) || "",
      request: (learned.cleanField(input.request || plan.request || "", 200).text) || "",
      steps: method && (!input.steps || !input.steps.length)
        ? [method.slice(0, 300)] : steps,
      method, elements, proof: proof.text,
      status: "verified",
      source: existing && existing.source === "central" ? "central" : "local",
      successCount: (existing ? existing.successCount || 0 : 0) + 1,
      failureCount: existing ? existing.failureCount || 0 : 0,
      createdAt: existing ? existing.createdAt : ts,
      updatedAt: ts, lastVerifiedAt: ts, lastFailedAt: existing ? existing.lastFailedAt || null : null,
    };
    if (existing) data.skills[data.skills.indexOf(existing)] = skill;
    else data.skills.push(skill);
    if (!persist(data)) return { saved: false, reason: "store-error" };
    // Learned-solutions integration: verified method only.
    let learnedSaved = false;
    if (library) {
      try {
        if (learnedHit && method === learnedHit.method) {
          // Same learned entry: count the success, do not
          // create a duplicate under a new-kind signature.
          const r = library.recordOutcome(learnedHit.signature,
            { ok: true, verified: true, proof: proof.text });
          learnedSaved = Boolean(r && r.recorded);
        } else {
          const r = library.saveVerified({
            verified: true, request: input.request, plan, signature,
            method: method || steps.join(" -> "),
            steps: method ? [method.slice(0, 300)] : steps,
            elements, proof: proof.text,
            source: method ? "recovery" : "skill",
          });
          learnedSaved = Boolean(r && r.saved);
        }
      } catch { /* skill save must not fail on library */ }
    }
    return { saved: true, skill: clone(skill), relearned: Boolean(existing && existing.status === "failed"), learnedSaved };
  }

  /** Other-user skill: candidate until locally verified. */
  function addCandidateSkill(input = {}) {
    const name = cleanName(input.name);
    if (!name) return { saved: false, reason: "no-name" };
    const proof = learned.cleanField(input.proof || "", 300);
    if (!proof.ok) return { saved: false, reason: "no-proof" };
    const steps = [];
    for (const s of (input.steps || []).slice(0, 12)) {
      const c = learned.cleanField(s, 300);
      if (!c.ok) return { saved: false, reason: "personal-data" };
      steps.push(c.text);
    }
    if (!steps.length) return { saved: false, reason: "no-steps" };
    const data = load();
    if (data.skills.some((s) => normName(s.name) === normName(name) && s.status === "verified"))
      return { saved: false, reason: "already-verified" };
    const ts = now();
    const skill = {
      id: `skill-${crypto.createHash("sha256").update(normName(name) + ts).digest("hex").slice(0, 12)}`,
      name, signature: input.signature || `skill:${crypto.createHash("sha256").update(normName(name)).digest("hex").slice(0, 24)}`,
      kind: String(input.kind || "task"), target: "", request: "",
      steps, elements: [], proof: proof.text, status: "candidate", source: "central",
      successCount: 0, failureCount: 0, createdAt: ts, updatedAt: ts,
      lastVerifiedAt: null, lastFailedAt: null,
    };
    data.skills.push(skill);
    if (!persist(data)) return { saved: false, reason: "store-error" };
    if (library) {
      try { library.addCandidate({ signature: skill.signature, method: steps.join(" -> "), steps, proof: proof.text, source: "central" }); } catch {}
    }
    return { saved: true, skill: clone(skill) };
  }

  function rename(query, newName, opts2 = {}) {
    if (opts2.approved !== true) return { ok: false, needsApproval: true, action: "rename-skill" };
    const name = cleanName(newName);
    if (!name) return { ok: false, reason: "no-name" };
    const data = load();
    const skill = data.skills.find((s) => s.id === (find(query) || {}).id);
    if (!skill) return { ok: false, reason: "not-found" };
    skill.name = name; skill.updatedAt = now();
    return { ok: persist(data), skill: clone(skill) };
  }
  function remove(query, opts2 = {}) {
    if (opts2.approved !== true) return { ok: false, needsApproval: true, action: "delete-skill" };
    const found = find(query);
    if (!found) return { ok: false, reason: "not-found" };
    const data = load();
    data.skills = data.skills.filter((s) => s.id !== found.id);
    return { ok: persist(data), removed: found.name };
  }

  /** Plan to run a skill through workflow gates + proof. */
  function runPlan(query) {
    const skill = find(query);
    if (!skill) return null;
    const guarded = GUARDED_RE.test(`${skill.name} ${skill.steps.join(" ")} ${skill.target}`);
    // Learned method changes the run steps (dxdiag/netsh class
    // method -> pc-terminal), not just a label on the plan.
    let methodPlan = null;
    if (skill.method) {
      try {
        const applied = require("./error-recovery.cjs")
          .planWithLearnedMethod({ kind: skill.kind, target: skill.target,
            request: skill.request || skill.name }, skill.method, skill.request || skill.name);
        if (applied) methodPlan = applied.plan;
      } catch {}
    }
    return {
      skill,
      plan: {
        kind: skill.kind, target: skill.target, request: skill.request || skill.name,
        ...(methodPlan || {}),
        summary: `Skill: ${skill.name}`, __skillId: skill.id,
        __skillProof: skill.proof, __skillSteps: skill.steps,
        ...(skill.method ? { recoveryHint: skill.method, __learnedMethod: skill.method } : {}),
        needsPermission: guarded, scope: guarded ? `skill:${skill.id}` : undefined,
      },
      needsPermission: guarded,
    };
  }

  /** Record a skill run outcome; failure marks + relearn path. */
  function recordRun(query, outcome = {}) {
    const found = find(query);
    if (!found) return { recorded: false, reason: "not-found" };
    const data = load();
    const skill = data.skills.find((s) => s.id === found.id);
    if (outcome.ok === true && outcome.verified !== false) {
      skill.successCount = (skill.successCount || 0) + 1;
      skill.status = "verified"; // candidate promoted by local proof
      skill.lastVerifiedAt = now(); skill.updatedAt = now();
      persist(data);
      if (library) { try { library.recordOutcome(skill.signature, { ok: true, verified: true, proof: skill.proof }); } catch {} }
      return { recorded: true, skill: clone(skill) };
    }
    skill.failureCount = (skill.failureCount || 0) + 1;
    skill.status = "failed"; skill.lastFailedAt = now(); skill.updatedAt = now();
    persist(data);
    if (library) { try { library.recordOutcome(skill.signature, { ok: false }); } catch {} }
    return { recorded: true, skill: clone(skill), relearn: "Next verified run of this task will relearn the skill." };
  }

  /**
   * Central sharing payload: consent ON + login only, masked.
   * Returns null otherwise — caller must not upload anything.
   */
  function contribution(query, opts2 = {}) {
    const skill = find(query);
    if (!skill || skill.status !== "verified") return null;
    if (opts2.consent !== true) return null;
    if (opts2.loggedIn !== true && opts2.hasToken !== true) return null;
    const payload = {
      type: "kelik-skill", version: 1, name: skill.name, signature: skill.signature,
      kind: skill.kind, steps: skill.steps, elements: skill.elements, proof: skill.proof,
      successCount: skill.successCount || 0, failureCount: skill.failureCount || 0,
    };
    const text = [payload.name, payload.proof, ...payload.steps, ...payload.elements].join(" ");
    if (learned.findPersonalData(text).length) return null;
    return payload;
  }

  return { list, find, saveFromVerifiedTask, addCandidateSkill, rename, remove, runPlan, recordRun, contribution, store };
}

/* ---------------- chat commands ---------------- */

function isUrdu(t) { return false; }

function parseSkillCommand(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  let m;
  if (/^(meri\s+)?skills?\s+(dikhao|list|kholo|show)\b/i.test(t) ||
      /^(show|list|open)\s+(my\s+)?skills?\b/i.test(t) || /^skills?\s+kholo$/i.test(t))
    return { action: "list" };
  if ((m = t.match(/^skill\s+chalao\s+(.+)$/i)) || (m = t.match(/^run\s+skill\s+(.+)$/i)) ||
      (m = t.match(/^skill\s+run\s+(.+)$/i)))
    return { action: "run", name: m[1].trim() };
  if ((m = t.match(/^skill\s+(?:ka\s+)?naam\s+badlo\s+(.+?)\s+(?:se|to)\s+(.+)$/i)) ||
      (m = t.match(/^rename\s+skill\s+(.+?)\s+to\s+(.+)$/i)))
    return { action: "rename", name: m[1].trim(), newName: m[2].trim() };
  if ((m = t.match(/^skill\s+(?:delete|hatao|remove)\s+(.+)$/i)) ||
      (m = t.match(/^(?:delete|remove)\s+skill\s+(.+)$/i)))
    return { action: "delete", name: m[1].trim() };
  return null;
}

/**
 * Handle list/rename/delete chat commands. Run is returned
 * for the server to execute through onApproved + gates.
 * Rename/delete need approval: first ask, caller passes
 * approved:true only after the user's yes.
 */
function handleSkillCommand(skills, text, opts = {}) {
  const cmd = parseSkillCommand(text);
  if (!cmd) return null;
  const urdu = false;
  if (cmd.action === "list") {
    const all = skills.list();
    if (!all.length)
      return { action: "open", reply: urdu
        ? "Abhi koi skill nahi hai. Koi kaam karwao, ho jaye to Kelik usay skill bana kar yahan save kar lega."
        : "No skills yet. Ask Kelik to do a task — once it is verified done, Kelik saves it here as a skill." };
    const lines = all.map((s, i) => `${i + 1}. ${s.name} [${s.status}] — ${s.successCount || 0} ok, ${s.failureCount || 0} fail`);
    return { action: "open", reply: (urdu ? "Tumhari skills:\n" : "Your skills:\n") + lines.join("\n") +
      (urdu ? "\nChalane ke liye bolo: skill chalao <naam>" : "\nTo run one, say: run skill <name>") };
  }
  if (cmd.action === "run") {
    const r = skills.runPlan(cmd.name);
    if (!r) return { action: "run-missing", reply: urdu
      ? `"${cmd.name}" naam ki skill nahi mili. "Meri skills dikhao" bolo.`
      : `No skill named "${cmd.name}". Say "show my skills".` };
    return { action: "run", skill: r.skill, plan: r.plan, needsPermission: r.needsPermission };
  }
  if (cmd.action === "rename") {
    const r = skills.rename(cmd.name, cmd.newName, { approved: opts.approved === true });
    if (r.needsApproval) return { action: "rename-approval", needsApproval: true, cmd,
      reply: urdu ? `Skill "${cmd.name}" ka naam "${cmd.newName}" kar dun? Haan bolo to kar dunga.`
                  : `Rename skill "${cmd.name}" to "${cmd.newName}"? Say yes to confirm.` };
    return { action: "rename", reply: r.ok
      ? (urdu ? `Ho gaya, skill ka naam ab "${r.skill.name}" hai.` : `Done, the skill is now called "${r.skill.name}".`)
      : (urdu ? "Skill nahi mili." : "Skill not found.") };
  }
  if (cmd.action === "delete") {
    const r = skills.remove(cmd.name, { approved: opts.approved === true });
    if (r.needsApproval) return { action: "delete-approval", needsApproval: true, cmd,
      reply: urdu ? `Skill "${cmd.name}" delete kar dun? Haan bolo to kar dunga.`
                  : `Delete skill "${cmd.name}"? Say yes to confirm.` };
    return { action: "delete", reply: r.ok
      ? (urdu ? `Skill "${r.removed}" delete ho gayi.` : `Skill "${r.removed}" deleted.`)
      : (urdu ? "Skill nahi mili." : "Skill not found.") };
  }
  return null;
}

module.exports = { createSkills, fileStore, memoryStore, defaultFile, parseSkillCommand, handleSkillCommand, cleanName, autoName };
