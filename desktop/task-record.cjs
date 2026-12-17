"use strict";
/** Phase 1: unified Task record + redacted audit (ChatGPT workflow spec).
 * One record per task: id, request, intent, goal, subtasks (parent/child),
 * plan, agent, completion criteria, permissions, checkpoints, evidence,
 * errors, retries, final status. State transitions enforced in code;
 * COMPLETED only via VERIFYING. Audit entries redacted before storage. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const guardrails = require("./guardrails.cjs");

const STATES = ["CREATED","UNDERSTANDING","PLANNING","POLICY_CHECK","READY",
  "EXECUTING","OBSERVING","RECOVERING","VERIFYING","LEARNING","COMPLETED",
  "PAUSED","BLOCKED","FAILED","PARTIAL","NEEDS_USER_ACTION","STOPPED","CANCELLED"];
const TERMINAL = ["COMPLETED","FAILED","PARTIAL","STOPPED","CANCELLED"];
const TRANSITIONS = {
  CREATED: ["UNDERSTANDING","PLANNING","POLICY_CHECK","CANCELLED","STOPPED"],
  UNDERSTANDING: ["PLANNING","NEEDS_USER_ACTION","BLOCKED","CANCELLED","STOPPED"],
  PLANNING: ["POLICY_CHECK","READY","NEEDS_USER_ACTION","BLOCKED","CANCELLED","STOPPED"],
  POLICY_CHECK: ["READY","BLOCKED","NEEDS_USER_ACTION","CANCELLED","STOPPED"],
  READY: ["EXECUTING","PAUSED","CANCELLED","STOPPED"],
  EXECUTING: ["OBSERVING","VERIFYING","RECOVERING","PAUSED","BLOCKED","NEEDS_USER_ACTION","FAILED","PARTIAL","STOPPED","CANCELLED"],
  OBSERVING: ["EXECUTING","VERIFYING","RECOVERING","PAUSED","STOPPED"],
  RECOVERING: ["EXECUTING","VERIFYING","FAILED","PARTIAL","NEEDS_USER_ACTION","STOPPED"],
  VERIFYING: ["LEARNING","COMPLETED","RECOVERING","FAILED","PARTIAL","STOPPED"],
  LEARNING: ["COMPLETED","PARTIAL"],
  PAUSED: ["EXECUTING","OBSERVING","STOPPED","CANCELLED"],
  BLOCKED: ["POLICY_CHECK","NEEDS_USER_ACTION","FAILED","PARTIAL","STOPPED","CANCELLED"],
  NEEDS_USER_ACTION: ["POLICY_CHECK","EXECUTING","PARTIAL","STOPPED","CANCELLED"],
  COMPLETED: [], FAILED: [], PARTIAL: [], STOPPED: [], CANCELLED: [],
};
const redact = (v) => {
  if (typeof v === "string") return guardrails.redactText(v).slice(0, 500);
  if (Array.isArray(v)) return v.slice(0, 20).map(redact);
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, val] of Object.entries(v).slice(0, 30)) {
      if (/password|otp|secret|token|card|api[-_]?key/i.test(k)) { out[k] = "[redacted]"; continue; }
      out[k] = redact(val);
    }
    return out;
  }
  return v;
};

function createTaskStore(opts = {}) {
  const file = opts.file || null; // null = memory only
  const tasks = new Map();
  const persist = () => {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const all = [...tasks.values()].slice(-200);
      fs.writeFileSync(file, JSON.stringify(all, null, 1));
    } catch {}
  };
  if (file) { try { for (const t of JSON.parse(fs.readFileSync(file, "utf8"))) tasks.set(t.id, t); } catch {} }

  function audit(task, type, detail) {
    task.audit.push({ at: new Date().toISOString(), type, detail: redact(detail ?? null) });
    if (task.audit.length > 200) task.audit.splice(0, task.audit.length - 200);
  }
  function create(input = {}) {
    const task = {
      id: input.id || `task-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      parentId: input.parentId || null,
      request: redact(String(input.request || "")),
      intent: input.intent || null, goal: redact(input.goal || input.request || ""),
      kind: input.kind || null, agent: input.agent || null,
      state: "CREATED", subtasks: [], dependencies: input.dependencies || [],
      plan: redact(input.plan || null),
      completionCriteria: redact(input.completionCriteria || []),
      permissions: [], checkpoints: [], evidence: [], errors: [],
      retryCount: 0, finalStatus: null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      audit: [],
    };
    tasks.set(task.id, task);
    if (task.parentId && tasks.has(task.parentId)) tasks.get(task.parentId).subtasks.push(task.id);
    audit(task, "created", { kind: task.kind, agent: task.agent, parentId: task.parentId });
    persist();
    return task;
  }
  function transition(task, next, detail) {
    if (!STATES.includes(next)) return { ok: false, reason: `unknown state ${next}` };
    if (!(TRANSITIONS[task.state] || []).includes(next))
      return { ok: false, from: task.state, to: next, reason: `illegal transition ${task.state} -> ${next}; COMPLETED sirf VERIFYING se` };
    const from = task.state; task.state = next;
    task.updatedAt = new Date().toISOString();
    if (TERMINAL.includes(next)) task.finalStatus = next;
    audit(task, "transition", { from, to: next, ...(detail ? { detail } : {}) });
    persist();
    return { ok: true, state: next };
  }
  // Walk legally to a target through intermediate states (record-only paths).
  function advance(task, target, detail) {
    const pathTo = { UNDERSTANDING:["UNDERSTANDING"], PLANNING:["PLANNING"],
      POLICY_CHECK:["POLICY_CHECK"], READY:["POLICY_CHECK","READY"],
      EXECUTING:["POLICY_CHECK","READY","EXECUTING"],
      VERIFYING:["VERIFYING"], LEARNING:["VERIFYING","LEARNING"],
      COMPLETED:["VERIFYING","COMPLETED"] };
    for (const step of pathTo[target] || [target]) {
      if (task.state === step) continue;
      const r = transition(task, step, detail);
      if (!r.ok) return r;
    }
    return { ok: true, state: task.state };
  }
  const api = {
    create, transition, advance, audit: (t, ty, d) => { audit(t, ty, d); persist(); },
    get: (id) => tasks.get(id) || null,
    list: () => [...tasks.values()],
    children: (task) => task.subtasks.map((id) => tasks.get(id)).filter(Boolean),
    checkpoint(task, label, data) {
      task.checkpoints.push({ at: new Date().toISOString(), label, data: redact(data ?? null) });
      audit(task, "checkpoint", { label }); persist();
    },
    evidence(task, ev) { task.evidence.push(redact(ev)); audit(task, "evidence", ev); persist(); },
    error(task, err) { task.errors.push(redact(String(err))); audit(task, "error", String(err)); persist(); },
    permission(task, p) { task.permissions.push(redact(p)); audit(task, "permission", p); persist(); },
    retry(task) { task.retryCount += 1; audit(task, "retry", { count: task.retryCount }); persist(); },
    // Parent completes only when every required child completed.
    parentCompletable(task) {
      const kids = api.children(task);
      return kids.every((k) => k.state === "COMPLETED");
    },
    cancelTree(task) {
      for (const kid of api.children(task)) if (!TERMINAL.includes(kid.state)) api.cancelTree(kid);
      if (!TERMINAL.includes(task.state)) transition(task, "CANCELLED");
      return task;
    },
  };
  return api;
}
module.exports = { STATES, TRANSITIONS, TERMINAL, createTaskStore, redact };
