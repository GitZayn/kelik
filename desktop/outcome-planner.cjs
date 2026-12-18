"use strict";
/**
 * Outcome planner (Zain 2026-12-18: "koi bhi kam do ye guess nhi
 * kar pata k agar kam ko complete karna hai to pichly step sy
 * aagy kya karna chayea").
 *
 * The old planner only recorded clauses; execution ran ONE plan
 * kind and stopped, even when the goal clearly needed a next
 * step. This module reasons from the GOAL + OBSERVED STATE:
 *   goal -> completion criteria -> observe -> choose next step
 *   -> execute one -> verify -> continue until outcome met,
 *   blocked, needs the user, or the step budget runs out.
 * It never guesses a click: a next step is chosen only from
 * what the goal asks and what the screen/result actually shows.
 * Irreversible steps are never repeated; guarded steps stop for
 * approval; login/captcha stops for the user.
 */

const IRREVERSIBLE = /\b(send|bhejo|bhej do|post|publish|delete|pay|payment|submit|upload|install|uninstall|checkout|order kar|buy)\b/i;
const GUARDED = /\b(delete|pay|payment|password|otp|install|uninstall|publish|send|bhejo|post karo|submit)\b/i;

function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }

/** Split goal into ordered clauses (EN + Roman Urdu connectors). */
function clausesOf(goal) {
  return String(goal || "")
    .split(/\s*(?:,|;|\band then\b|\bthen\b|\bphir\b|\baur phir\b|\bafter that\b|\buske baad\b|\band\b|\baur\b)\s*/i)
    .map((s) => s.trim()).filter((s) => s.length > 2);
}

/** What "done" observably means for this goal. */
function analyzeGoal(goal) {
  const t = norm(goal);
  const clauses = clausesOf(goal);
  const criteria = [];
  if (/\b(play|chalao|chala do|lagao|sunao)\b/.test(t)) criteria.push({ id: "playing", check: "video/song is playing (time advancing, title matches)" });
  if (/\b(open|kholo|khol do|launch|go to)\b/.test(t)) criteria.push({ id: "opened", check: "intended site/app is open on screen" });
  if (/\b(click|dabao)\b/.test(t)) criteria.push({ id: "clicked", check: "clicked control changed the screen as expected" });
  if (/\b(type|likho|likh do|fill|bhar)\b/.test(t)) criteria.push({ id: "typed", check: "exact text visible in the field/window" });
  if (/\b(search|dhundo|dhund|find|look for)\b/.test(t)) criteria.push({ id: "found", check: "matching result opened or named from the page" });
  if (/\b(tell me|batao|status|version|kitna|kitni|check karo|check kar|dekho)\b/.test(t)) criteria.push({ id: "answered", check: "answer read from the real page/PC, not a homepage" });
  if (/\b(download)\b/.test(t)) criteria.push({ id: "downloaded", check: "file exists in Downloads with size > 0" });
  if (/\b(send|bhejo|post|publish|submit)\b/.test(t)) criteria.push({ id: "sent", check: "sent list / confirmation visible" });
  if (/\b(create|banao|bana do|make|build)\b/.test(t)) criteria.push({ id: "created", check: "created thing visible/openable and verified" });
  if (/\b(edit|timeline)\b/.test(t) || (/\bproject\b/.test(t) && !/\b(find|dhundo|search|vercel|github)\b/.test(t))) criteria.push({ id: "project", check: "project/editor open on screen (timeline or project name visible)" });
  if (/\b(videos? folder|media|import)\b/.test(t)) criteria.push({ id: "media", check: "videos/media added or media panel verified" });
  if (/\b(export|save kar|save karo)\b/.test(t)) criteria.push({ id: "exported", check: "export/save finished, file verified" });
  // Video editing (taught 2026-12-18): effects matched to scene
  // and a preview checked before export counts as done.
  if (/\b(edit|effects?|transition|captions?)\b/.test(t) && /\b(video|capcut|reel|short|clip)\b/.test(t)) {
    criteria.push({ id: "effects", check: "effects matched to scenes with reasons, applied on timeline" });
    criteria.push({ id: "preview", check: "preview played and verified (duration/aspect/audio/captions/effects)" });
  }
  if (!criteria.length) criteria.push({ id: "outcome", check: "result verified against the goal, evidence named" });
  return {
    goal: String(goal || ""), clauses, criteria,
    multiStep: clauses.length > 1,
    irreversible: IRREVERSIBLE.test(t),
    needsOnline: /\b(online|internet|latest|search online|web par|internet par)\b/.test(t),
  };
}

/** Is a criterion already satisfied by observed evidence? */
function criterionMet(criterion, obs) {
  const ev = norm(`${obs.evidence || ""} ${obs.message || ""} ${obs.title || ""} ${obs.text || ""}`);
  if (!obs.ok && !obs.verified) return false;
  switch (criterion.id) {
    case "playing": return obs.verified && /playing|chal raha|time|paused=false/.test(ev) || Boolean(obs.playing);
    // Prerequisite criteria are implied by a later verified
    // step (status read => site was opened and project clicked).
    case "opened": return Boolean(obs.url) || /opened|khul gaya|is open|deployment|playing|status:/.test(ev);
    case "clicked": return obs.verified && /clicked|click verified|changed|deployment|status:/.test(ev);
    case "typed": return obs.verified && /typed|likh diya|field|window text/.test(ev);
    case "found": return obs.verified && (/found|mil gaya|opened|result|clicked|deployment|online check|source:/.test(ev) || Boolean(obs.url));
    case "project": return obs.verified && /project|timeline|editor|draft/.test(ev);
    case "media": return obs.verified && /video|media|import|timeline/.test(ev);
    case "exported": return obs.verified && /export|saved|file exists/.test(ev);
    case "effects": return obs.verified && /effects? applied|effect.*scene|timeline.*effect/.test(ev);
    case "preview": return obs.verified && /preview (matches|verified|checked|pass)/.test(ev);
    case "answered": return obs.verified && Boolean(obs.answer || obs.message) && !/homepage|more:|anything else/.test(ev);
    case "downloaded": return obs.verified && /download|file exists|mb|kb/.test(ev);
    case "sent": return obs.verified && /sent|posted|confirmation|bhej diya/.test(ev);
    case "created": return obs.verified && /created|built|bana diya|ready|poster|website/.test(ev);
    default: return Boolean(obs.ok && obs.verified);
  }
}

function remainingCriteria(analysis, obs) {
  return analysis.criteria.filter((c) => !criterionMet(c, obs));
}

/**
 * Choose the NEXT step from goal + observation + history.
 * Returns {action:"done"|"next"|"ask"|"blocked", plan?, reason,
 * expectedEvidence}. plan is an executor plan {kind,target,request}.
 */
function chooseNextStep({ goal, observation = {}, history = [] } = {}) {
  const analysis = analyzeGoal(goal);
  const obs = observation || {};
  const text = norm(`${obs.title || ""} ${obs.text || ""} ${obs.message || ""}`);
  const doneKinds = history.map((h) => `${h.kind}:${norm(h.target || h.request)}`);

  if (obs.stopped || obs.cancelled) return { action: "blocked", reason: "user stopped this task", analysis };
  if (obs.needsPermission || obs.blocked) return { action: "ask", reason: "guarded step needs the user's approval first", analysis };
  if (/captcha|verify you are human|not a robot/.test(text)) return { action: "ask", reason: "captcha is the user's step; resume after", analysis };
  if (/\b(sign in|log in|login|password)\b/.test(text) && !obs.verified
      && /\b(open|kholo|check|tell|batao|find|dhundo)\b/.test(norm(goal))) {
    return { action: "ask", reason: "login wall observed; secure card / user step, never guess credentials", analysis };
  }

  const remaining = remainingCriteria(analysis, obs);
  if (obs.ok && obs.verified && remaining.length === 0) {
    return { action: "done", reason: "all completion criteria verified from observed state", analysis };
  }
  // Single-clause goal already verified: done even if wording differs.
  if (obs.ok && obs.verified && !analysis.multiStep) {
    return { action: "done", reason: "single-step goal verified", analysis };
  }

  const t = norm(goal);
  // A combined step already tried and honestly failed (status
  // not readable etc.): do not re-run a generic read and turn
  // it into fake success.
  if (!obs.ok && history.length && /could not|not readable|not-done|nahi ho saka|status nahi|not claiming it done|didn.t open|does not show|exactly what to type/.test(text)
      && !/not found|nahi mila/.test(text)) {
    return { action: "blocked", reason: "step already tried and honestly failed; repeating it would fake success", analysis, remaining };
  }
  // Unknown app workflow (e.g. CapCut: open, project edit,
  // videos folder): learn the UI from observed buttons, choose
  // the button whose label matches the goal, observe again.
  const buttons = Array.isArray(obs.buttons) ? obs.buttons.map((b) => String(b.label || b)) : [];
  if (buttons.length && remaining.length) {
    const words = t.split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    let best = null, bestScore = 0;
    for (const label of buttons) {
      const score = words.filter((w) => norm(label).includes(w)).length
        + (/project/.test(t) && /project|recent|draft/.test(norm(label)) ? 2 : 0)
        + (/video|folder|media|import/.test(t) && /video|media|import|folder|file/.test(norm(label)) ? 2 : 0)
        + (/edit/.test(t) && /edit|timeline|create/.test(norm(label)) ? 1 : 0)
        + (/export|save/.test(t) && /export|save|share/.test(norm(label)) ? 2 : 0)
        + (/effect|transition/.test(t) && /effects|transitions|filters/.test(norm(label)) ? 2 : 0)
        + (/caption|text/.test(t) && /text|captions|subtitles/.test(norm(label)) ? 2 : 0)
        + (/preview|check/.test(t) && /preview|play/.test(norm(label)) ? 2 : 0);
      if (score > bestScore) { best = label; bestScore = score; }
    }
    if (best && bestScore >= 2) {
      const key = `mouse:click ${norm(best)}`;
      if (!doneKinds.includes(key)) return { action: "next",
        plan: { kind: "mouse", target: `click ${best}`, request: goal, source: "user" },
        reason: `learned UI from screen: "${best}" matches the goal; click it, then observe again`,
        expectedEvidence: "screen changed to the next stage (project/editor/media)", analysis };
    }
  }
  if (!history.length && /\b(open|kholo)\b/.test(t) && /\b(project|edit|video|folder|app)\b/.test(t)
      && !/\b(youtube|vercel|github|gmail|facebook|website|site)\b/.test(t)) {
    const app = (goal.match(/\b(?:open|kholo)\s+([A-Z][\w-]*)/) || goal.match(/^([A-Z][\w-]*)\s+(?:open|kholo)/) || [])[1] || "app";
    return { action: "next", plan: { kind: "open-app", target: app, request: goal, source: "user" },
      reason: `unknown app workflow: open ${app} first, learn its UI from the screen, then plan the next step from what is actually there`,
      expectedEvidence: "app window open with readable UI/buttons", analysis };
  }
  const next = (kind, target, reason, expectedEvidence) => {
    const key = `${kind}:${norm(target)}`;
    if (doneKinds.includes(key)) return null; // never repeat same step
    if (IRREVERSIBLE.test(target) && history.some((h) => IRREVERSIBLE.test(h.target || h.request || ""))) {
      return { action: "ask", reason: "irreversible step may already have run; check before repeating", analysis };
    }
    return { action: "next", plan: { kind, target, request: goal, source: "user" }, reason, expectedEvidence, analysis };
  };

  // Observed: search results page, goal wants a thing played/found.
  if (/search results|results for/.test(text) || /\/results|search\?/.test(String(obs.url || ""))) {
    const q = (goal.match(/\b(?:play|search|dhundo|find|chalao)\s+(.+?)(?:\s+song|\s+video|,|$)/i) || [])[1];
    const step = next("mouse", `click ${q ? q.trim() : "first result"}`, "results are on screen; next step is opening the matching result, not stopping at search", "result page/title matches the goal");
    if (step) return step;
  }
  // Observed: site/app open, goal still has a play/search/click clause.
  if (obs.url || /opened|khul gaya/.test(text)) {
    if (/\b(play|chalao|chala do|lagao|sunao)\b/.test(t)) {
      const step = next("play-song", goal, "site is open but nothing is playing yet; play is the next step", "playing verified, title matches");
      if (step) return step;
    }
    const clickM = goal.match(/\bclick\s+(?:on\s+)?(.+?)(?:,| and | aur | phir |$)/i)
      || goal.match(/(.+?)\s+(?:par\s+)?(?:click|dabao)\b/i);
    if (clickM) {
      const step = next("mouse", `click ${clickM[1].trim()}`, "page is open; the named control is the next step", "screen changed after click");
      if (step) return step;
    }
    if (/\b(search|dhundo|dhund|find)\b/.test(t)) {
      const step = next("search-web", goal, "site open, search clause still unmet", "results for the exact query");
      if (step) return step;
    }
    if (/\b(tell me|batao|status|version)\b/.test(t) && remaining.some((c) => c.id === "answered")) {
      const step = next("read-page", goal, "page open but the asked fact not read yet; read it from this page", "answer quoted from the page itself");
      if (step) return step;
    }
  }
  // Observed: element not found -> varied strategy, bounded.
  if (!obs.ok && /not found|nahi mila|no .* (button|element|form)|couldn't find/.test(text)) {
    // Persistent: scroll/search, keyboard find, backend/official
    // route — ask only after every safe route is exhausted.
    const routes = [
      ["mouse", `scroll and search page then ${goal}`, "control not on first screen; scroll/search before giving up"],
      ["keyboard", goal, "mouse route failed; keyboard find/navigation is a different route"],
      ["search-web", goal, "page routes failed; backend/official route search before asking"],
      ["mouse", `re-read screen buttons then ${goal}`, "re-observe the screen and choose from what is actually there"],
    ];
    for (const [kind, target, reason] of routes) {
      const step = next(kind, target, reason, "control found by exact label / official route opened");
      if (step) return step;
    }
    return { action: "ask", reason: "control not found after scroll, keyboard, backend and re-observe routes; checkpoint saved, ask what the user sees", analysis };
  }
  // Partial: local half done, online half missing (or reverse).
  if (obs.partial && analysis.needsOnline) {
    const step = next("search-web", goal, "local half done, online half still missing; search backend next", "sourced online answer joined with local facts");
    if (step) return step;
  }
  // Unknown task, nothing observed yet: learn first, then do.
  if (!history.length && !obs.ok && analysis.criteria.some((c) => c.id === "outcome")) {
    return { action: "next", plan: { kind: "pc-terminal", target: goal, request: goal, source: "user" },
      reason: "unknown outcome: observe/learn the method first, then execute and verify", expectedEvidence: "method applied and result verified", analysis };
  }
  if (obs.ok && remaining.length) {
    return { action: "blocked", reason: `step done but goal not complete; remaining: ${remaining.map((c) => c.id).join(", ")} — no safe next step inferred from observed state`, analysis, remaining };
  }
  return { action: "blocked", reason: "no next step can be inferred safely from the observed state", analysis, remaining };
}

/**
 * Run the outcome loop: execute one step, observe, choose next,
 * verify, continue. execute(plan)->result, observe(result)->obs.
 * Bounded, deduped, irreversible-safe. Returns final result with
 * outcomeSteps trail. Partial is honest, never claimed done.
 */
async function runOutcomeLoop({ goal, initialPlan, execute, observe, maxSteps = 10, isStopped } = {}) {
  const history = [];
  let plan = initialPlan;
  let last = null;
  for (let i = 0; i < maxSteps; i++) {
    if (typeof isStopped === "function" && isStopped()) {
      return { ...(last || { ok: false }), ok: false, stopped: true, partial: history.length > 0,
        message: "Stopped — task ended there, nothing more was done.", outcomeSteps: history };
    }
    let result, decision, recorded = false;
    try {
      result = await execute(plan);
      last = result;
      history.push({ kind: plan.kind, target: plan.target || "", request: plan.request || goal,
        ok: Boolean(result && result.ok), verified: Boolean(result && result.verification && result.verification.verified) });
      recorded = true;
      const obs = observe ? await observe(result, plan) : {
        ok: Boolean(result && result.ok), verified: Boolean(result && result.verification && result.verification.verified),
        message: result && result.message, evidence: result && result.verification && result.verification.evidence,
        url: result && result.url, title: result && result.title, text: result && result.text,
        partial: Boolean(result && result.partial), needsPermission: Boolean(result && result.needsPermission),
        blocked: Boolean(result && result.blocked), stopped: Boolean(result && result.stopped),
        answer: result && result.answer, playing: result && result.playing,
      };
      decision = chooseNextStep({ goal, observation: obs, history });
    } catch {
      // Phase 1 (no dead ends): a step that throws must not kill
      // the loop and lose the trail — the caller would only see a
      // raw error, finished steps could be repeated by recovery,
      // and partial work would vanish. Return the same honest
      // structured failure as every other exit: not done, not
      // verified, finished steps named so they are never repeated.
      // The raw error is never shown (it can carry paths/secrets);
      // recovery upstream still runs its varied strategies on
      // this ok:false result.
      if (!recorded) history.push({ kind: (plan && plan.kind) || "unknown",
        target: (plan && plan.target) || "", request: (plan && plan.request) || goal,
        ok: false, verified: false, threw: true });
      const partial = history.some((h) => h.ok);
      return { ok: false, partial, outcomeComplete: false, outcomeSteps: history,
        completedSteps: history.filter((h) => h.ok).map((h) => `${h.kind}:${h.target}`),
        message: partial
          ? "Partly done, not fully — a step hit an unexpected error, so I stopped there instead of guessing. The finished steps are saved and will not be repeated."
          : "A step hit an unexpected error, so I stopped there instead of guessing. Nothing is claimed done.",
        verification: { verified: false,
          evidence: `step ${(plan && plan.kind) || "unknown"} threw before verification; outcome not claimed, trail kept` } };
    }
    if (decision.action === "done") {
      return { ...result, ok: true, outcomeComplete: true, outcomeSteps: history,
        verification: { verified: true, evidence: (result.verification && result.verification.evidence) || decision.reason } };
    }
    if (decision.action !== "next") {
      const partial = Boolean(result && result.partial) || history.some((h) => h.ok);
      return { ...result, ok: false, partial, outcomeComplete: false, outcomeSteps: history,
        needsPermission: decision.action === "ask" ? Boolean(result && result.needsPermission) : result && result.needsPermission,
        askUser: decision.action === "ask" || Boolean(result && result.askUser),
        message: result && result.message ? result.message
          : `${partial ? "Partly done, not fully. " : ""}${decision.reason}.`,
        verification: { verified: false, evidence: decision.reason } };
    }
    plan = { ...decision.plan, request: goal };
  }
  return { ...(last || { ok: false }), ok: false, partial: history.some((h) => h.ok),
    outcomeComplete: false, outcomeSteps: history,
    message: "I reached the step limit and the goal is not fully verified yet — I will not claim half-done work as done.",
    verification: { verified: false, evidence: `outcome loop hit ${maxSteps} steps without verified completion` } };
}

module.exports = { analyzeGoal, clausesOf, criterionMet, remainingCriteria, chooseNextStep, runOutcomeLoop };
