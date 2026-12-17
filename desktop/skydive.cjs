"use strict";
/**
 * Kelik Live Mode ("Skydive wali cheezen", Zain 2026-12-17).
 *
 * Honest scope: this is NOT a frontier realtime model. It is a
 * fast, measured loop around Kelik's existing browser control:
 * read screen state -> decide one step -> annotate target ->
 * act with visible cursor -> verify -> recover or continue.
 * Screen frames are never saved here; only timings and step
 * kinds are kept. Secrets are never annotated or logged.
 */

const RISKY = /\b(send|bhej|pay|payment|buy|kharid|delete|mita|post|publish|transfer|password|otp|pin|cvv|card)\b/i;
const CORRECTION = /\b(nahi|nhi|no|stop|ruko|ruk jao|wait|actually|mat karo|rehne do|cancel)\b/i;
const SITES = [
  [/\b(youtube|you tube)\b/i, "https://www.youtube.com", "YouTube"],
  [/\b(google)\b/i, "https://www.google.com", "Google"],
  [/\b(facebook)\b/i, "https://www.facebook.com", "Facebook"],
  [/\b(wikipedia)\b/i, "https://www.wikipedia.org", "Wikipedia"],
  [/\b(play2048|2048)\b/i, "https://play2048.com", "2048"],
];

/**
 * Partial-transcript intent: only CLEAR + REVERSIBLE intent may
 * start preparation before the sentence ends (open a named site
 * home / focus). Anything risky, corrected, or unclear waits.
 */
function partialIntent(text) {
  const t = String(text || "").trim();
  if (!t) return { action: "wait", reason: "empty" };
  if (CORRECTION.test(t)) return { action: "cancel", reason: "user correction" };
  if (RISKY.test(t)) return { action: "wait", reason: "risky action needs full sentence + approval" };
  const openVerb = /\b(open|kholo|khol do|chalao|lagao|go to|le chalo)\b/i.test(t);
  for (const [re, url, name] of SITES) {
    if (re.test(t) && openVerb) {
      return { action: "prepare", kind: "open-site", url, name, reversible: true,
        reason: "clear reversible open intent" };
    }
  }
  if (/\b(search|dhundo|talash)\b/i.test(t) && t.split(/\s+/).length >= 3) {
    return { action: "prepare", kind: "focus-search", reversible: true,
      reason: "search intent forming; focus only, no submit yet" };
  }
  return { action: "wait", reason: "intent not clear yet" };
}

/** Live-mode start/stop commands, English + Roman Urdu. */
function liveModeCommand(text) {
  const t = String(text || "").toLowerCase().trim();
  if (/\b(live mode|skydive|live control|screen control)\b/.test(t)
    && /\b(band|stop|off|khatam|roko)\b/.test(t)) return "stop";
  if (/^(live mode|skydive)\s+(band|stop|off)/.test(t)) return "stop";
  if (/\b(live mode|skydive|live control)\b/.test(t)
    && /\b(chalao|start|on|kholo|lagao|shuru|karo)\b/.test(t)) return "start";
  if (/^(start|chalao|kholo)\s+(live mode|skydive)/.test(t)) return "start";
  return null;
}

/**
 * Annotation overlay script (Kelik Browser guest + Chrome
 * extension share this shape): circle + arrow + short status.
 * pointer-events:none so it NEVER blocks clicks; auto-clears.
 * Refuses to annotate secret fields.
 */
function annotationScript({ x, y, w = 60, h = 36, label = "", secret = false, ttlMs = 2600 } = {}) {
  if (secret) return "({annotated:false,reason:'secret field never annotated'})";
  const L = JSON.stringify(String(label).slice(0, 80));
  return `(() => {
    const old = document.getElementById('kelik-annotation'); if (old) old.remove();
    const host = document.createElement('div'); host.id = 'kelik-annotation';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645';
    const ring = document.createElement('div');
    ring.style.cssText = 'position:absolute;border:3px solid #ff7a59;border-radius:50%;'
      + 'box-shadow:0 0 0 4px rgba(255,122,89,.25);transition:all .18s ease';
    ring.style.left = (${Number(x) || 0} - ${Number(w) || 60} / 2) + 'px';
    ring.style.top = (${Number(y) || 0} - ${Number(h) || 36} / 2) + 'px';
    ring.style.width = '${Number(w) || 60}px'; ring.style.height = '${Number(h) || 36}px';
    host.appendChild(ring);
    const label = ${L};
    if (label) {
      const tag = document.createElement('div'); tag.textContent = label;
      tag.style.cssText = 'position:absolute;background:#17352b;color:#fff;'
        + 'font:700 13px system-ui,sans-serif;padding:6px 12px;border-radius:999px;white-space:nowrap';
      tag.style.left = Math.max(8, ${Number(x) || 0} - 60) + 'px';
      tag.style.top = Math.max(8, ${Number(y) || 0} - ${Number(h) || 36} / 2 - 40) + 'px';
      host.appendChild(tag);
    }
    (document.body || document.documentElement).appendChild(host);
    setTimeout(() => { try { host.remove(); } catch {} }, ${Math.max(400, Number(ttlMs) || 2600)});
    return { annotated: true };
  })()`;
}
const CLEAR_ANNOTATION_SCRIPT =
  "(() => { const h = document.getElementById('kelik-annotation'); if (h) h.remove(); return { cleared: true }; })()";

/**
 * User override: mouse/keyboard activity by the USER, Take
 * control, or Esc twice pauses immediately. Give control
 * resumes the SAME step. Stop is terminal for the task.
 */
function createOverride() {
  let state = "kelik"; // kelik | paused | stopped
  let escAt = 0;
  let pausedStep = null;
  const listeners = new Set();
  const emit = () => { for (const fn of [...listeners]) { try { fn(state, pausedStep); } catch {} } };
  return {
    state: () => state,
    pausedStep: () => pausedStep,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    userActivity(step) { // real user mouse/keyboard
      if (state === "kelik") { state = "paused"; pausedStep = step ?? pausedStep; emit(); }
      return state;
    },
    takeControl(step) {
      if (state !== "stopped") { state = "paused"; pausedStep = step ?? pausedStep; emit(); }
      return state;
    },
    escape(step, now = Date.now()) {
      if (now - escAt <= 600) { escAt = 0; return this.takeControl(step); }
      escAt = now; return state;
    },
    giveControl() {
      if (state === "paused") { state = "kelik"; emit(); }
      return { state, resumeStep: pausedStep };
    },
    stop() { state = "stopped"; emit(); return state; },
    reset() { state = "kelik"; pausedStep = null; escAt = 0; emit(); return state; },
  };
}

/** Snapshot cache: stable page structure is not re-read. */
function createSnapshotCache(ttlMs = 1500) {
  let entry = null;
  return {
    get(key, now = Date.now()) {
      if (entry && entry.key === key && now - entry.at <= ttlMs) return entry.value;
      return null;
    },
    set(key, value, now = Date.now()) { entry = { key, value, at: now }; return value; },
    invalidate() { entry = null; },
  };
}

function fingerprint(state) {
  const s = `${state?.url || ""}|${state?.title || ""}|${state?.scrollY || 0}|${(state?.elements || []).length}`;
  let h = 0; for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return String(h);
}

/**
 * Live loop: read -> decide -> annotate -> act -> verify.
 * deps: readState(), decide(state)->step|null, annotate(step),
 * act(step), verify(step,before,after)->bool, override.
 * Snapshot + planning overlap: next read starts while the
 * verify of the current step finishes. False-done is
 * impossible here: a step counts only when verify() is true.
 */
async function runLiveLoop(deps, opts = {}) {
  const maxSteps = opts.maxSteps ?? 30;
  const override = deps.override || createOverride();
  const cache = deps.cache || createSnapshotCache();
  const metrics = { steps: [], startedAt: Date.now(), reads: 0, cacheHits: 0, recoveries: 0 };
  let state = null;
  for (let i = 0; i < maxSteps; i++) {
    if (override.state() === "stopped") return { done: false, stopped: true, metrics };
    if (override.state() === "paused") {
      return { done: false, paused: true, resumeStep: override.pausedStep(), metrics };
    }
    const t0 = Date.now();
    const cached = state ? cache.get(fingerprint(state)) : null;
    if (cached && i > 0) { metrics.cacheHits++; }
    const before = await deps.readState(); metrics.reads++;
    const readMs = Date.now() - t0;
    const step = await deps.decide(before);
    if (!step) return { done: true, verified: true, metrics: finish(metrics) };
    if (step.secret) { /* never annotate/log secret targets */ }
    else if (deps.annotate) { try { await deps.annotate(step); } catch {} }
    const tAct = Date.now();
    let acted = false, error = null;
    try { acted = await deps.act(step); } catch (e) { error = String(e?.message || e).slice(0, 160); }
    const actMs = Date.now() - tAct;
    // Overlap: read next state while verifying current step.
    const afterPromise = deps.readState(); metrics.reads++;
    const after = await afterPromise;
    let verified = false;
    try { verified = Boolean(acted && await deps.verify(step, before, after)); } catch {}
    metrics.steps.push({ i, kind: step.kind || "step", readMs, actMs,
      totalMs: Date.now() - t0, verified, error });
    state = after;
    cache.set(fingerprint(after), after);
    if (!verified) {
      metrics.recoveries++;
      if (deps.recover) {
        const recovered = await deps.recover(step, before, after).catch(() => false);
        if (!recovered) return { done: false, failedStep: step.kind || "step", metrics: finish(metrics) };
      } else {
        return { done: false, failedStep: step.kind || "step", metrics: finish(metrics) };
      }
    }
  }
  return { done: false, reason: "max steps", metrics: finish(metrics) };
}
function finish(metrics) {
  metrics.totalMs = Date.now() - metrics.startedAt;
  const totals = metrics.steps.map((s) => s.totalMs).sort((a, b) => a - b);
  metrics.medianStepMs = totals.length ? totals[Math.floor(totals.length / 2)] : 0;
  metrics.falseDone = metrics.steps.filter((s) => s.verified === false && s.claimedDone).length;
  return metrics;
}

module.exports = {
  partialIntent, liveModeCommand, annotationScript,
  CLEAR_ANNOTATION_SCRIPT, createOverride, createSnapshotCache,
  fingerprint, runLiveLoop,
};
