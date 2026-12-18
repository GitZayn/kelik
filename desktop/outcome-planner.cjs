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
 *
 * Verification honesty (audit P1 5/7/8): a criterion is met only
 * by typed evidence (verify-interface checkers) or a structured
 * observed flag on a verified result — never by the result's own
 * message/evidence wording ("opened", "playing", "sent" in prose
 * proves nothing). "Opened" must match the intended host/app.
 * Every non-done exit except user-stop is an `ask` carrying one
 * concrete question, never a silent blocked dead end. Guarded
 * click/button proposals (GUARDED) stop for approval here in the
 * planner, before downstream guardrails ever see them.
 */
const { verify: verifyTyped } = require("./verify-interface.cjs");

const IRREVERSIBLE = /\b(send|bhejo|bhej do|post|publish|delete|pay|payment|submit|upload|install|uninstall|checkout|order kar|buy)\b/i;
const GUARDED = /\b(delete|pay|payment|password|otp|install|uninstall|publish|send|bhejo|post karo|submit|upload|checkout)\b/i;

// Sites the goal can name; "opened" is checked against this host,
// not against any URL that happens to be on screen.
const KNOWN_HOSTS = {
  youtube: "youtube.com", spotify: "spotify.com", vercel: "vercel.com",
  github: "github.com", gmail: "mail.google.com", facebook: "facebook.com",
  instagram: "instagram.com", whatsapp: "web.whatsapp.com",
  netflix: "netflix.com", google: "google.com", amazon: "amazon.com",
  tiktok: "tiktok.com", twitter: "x.com", chatgpt: "chatgpt.com",
};
const GENERIC_OPEN = new Set(["the", "a", "an", "my", "app", "website", "site",
  "project", "video", "folder", "file", "page", "it", "this", "that", "new"]);

function norm(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }

/** Intended host/app named by the goal, if any. Earliest mention wins. */
function intendedTarget(goal) {
  const t = norm(goal);
  let host = null, hostAt = Infinity;
  const domain = t.match(/\b([a-z0-9-]+\.(?:com|co\.uk|io|net|org|app|dev))\b/);
  if (domain) { host = domain[1]; hostAt = domain.index; }
  for (const [name, h] of Object.entries(KNOWN_HOSTS)) {
    const m = new RegExp(`\\b${name}\\b`).exec(t);
    if (m && m.index < hostAt) { host = h; hostAt = m.index; }
  }
  let app = null;
  const m = String(goal || "").match(/\b(?:open|kholo|khol do|launch)\s+([A-Za-z][\w-]*)/i)
    || String(goal || "").match(/^([A-Za-z][\w-]*)\s+(?:open|kholo)\b/i);
  if (m && !GENERIC_OPEN.has(norm(m[1])) && !KNOWN_HOSTS[norm(m[1])]) app = m[1];
  return { host, app };
}

/** One typed verify-interface check; false on any doubt. */
function typed(type, criterion, evidence) {
  try { return verifyTyped([{ type, ...criterion }], evidence).verified; }
  catch { return false; }
}
/** Typed uiText over what is ON SCREEN (title/text/window/app),
 * never over the result's own message/evidence prose. */
function uiAny(terms, obs) {
  const pageText = `${obs.title || ""} ${obs.text || ""} ${obs.windowTitle || ""} ${obs.app || ""}`;
  return terms.some((term) => typed("uiText", { text: term }, { pageText }));
}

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
  if (/\b(open|kholo|khol do|launch|go to)\b/.test(t)) {
    const target = intendedTarget(goal);
    criteria.push({ id: "opened", check: "intended site/app is open on screen",
      ...(target.host ? { host: target.host } : {}),
      ...(target.app ? { app: target.app } : {}) });
  }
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

/** Is a criterion already satisfied by observed evidence?
 * Typed evidence (verify-interface) can satisfy on its own — an
 * observed URL on the intended host, playback time advancing, a
 * sent-list entry, a real file. Structured flags (playing,
 * clicked, exported…) count only on a verified result. The
 * result's own message/evidence wording never counts. */
function criterionMet(criterion, obs = {}, goal = "") {
  const verified = Boolean(obs && obs.verified);
  const target = { host: criterion.host, app: criterion.app };
  if (!target.host && !target.app && goal) Object.assign(target, intendedTarget(goal));
  switch (criterion.id) {
    case "playing":
      // Unverified "playing" never counts (audit P1-5 precedence
      // bug), and an observed paused state beats any flag/prose.
      const video = obs.video || {};
      if (obs.paused === true || video.paused === true || obs.playing === false) return false;
      return typed("playback", {}, { currentTime: obs.currentTime ?? video.currentTime,
        paused: obs.paused ?? video.paused })
        || (verified && obs.playing === true);
    case "opened": {
      if (target.host) return typed("url", { host: target.host }, obs);
      if (target.app) return verified && uiAny([target.app], obs);
      // No intended host/app named: a verified result plus a real
      // observed URL or on-screen app/window title. Prose alone no.
      return verified && (typed("url", {}, obs)
        || Boolean(String(obs.app || obs.windowTitle || "").trim()));
    }
    case "clicked":
      return verified && (obs.clicked === true || obs.screenChanged === true);
    case "typed": {
      const quoted = String(goal || "").match(/"([^"]+)"/);
      if (quoted) return verified && uiAny([quoted[1]],
        { text: `${obs.text || ""} ${obs.fieldValue || ""} ${obs.typedText || ""}` });
      return verified && (Boolean(String(obs.typedText || obs.fieldValue || "").trim())
        || (Array.isArray(obs.filledFields) && obs.filledFields.length > 0));
    }
    case "found":
      // A found result may legitimately live on another host
      // (search engine -> result); host matching is "opened"'s job.
      return typed("researchSource", {}, obs)
        || (verified && (Boolean(String(obs.answer || "").trim())
          || typed("url", {}, obs)));
    case "project":
      return verified && uiAny(["timeline", "editor", "draft", "project"], obs);
    case "media":
      return verified && uiAny(["media", "import", "timeline", "videos"], obs);
    case "exported":
      return typed("file", {}, obs) || (verified && obs.exported === true);
    case "effects":
      return verified && (Number(obs.effectsApplied) > 0
        || uiAny(["effects applied", "effect applied"], obs));
    case "preview":
      return verified && (obs.previewVerified === true
        || uiAny(["preview matches", "preview verified", "preview checked"], obs));
    case "answered": {
      if (obs.deploymentStatus) return typed("deployment", {}, obs);
      if (Array.isArray(obs.sources) && obs.sources.length)
        return typed("researchSource", {}, obs);
      // Negative guard only: homepage/nav boilerplate is not an answer.
      const ev = norm(`${obs.title || ""} ${obs.text || ""} ${obs.message || ""}`);
      return verified && Boolean(String(obs.answer || obs.message || "").trim())
        && !/homepage|more:|anything else/.test(ev);
    }
    case "downloaded":
      return typed("file", {}, obs);
    case "sent":
      return typed("sentList", {}, obs) || typed("confirmation", {}, obs);
    case "created":
      return typed("file", {}, obs) || typed("websiteQa", {}, obs)
        || (verified && obs.created === true);
    default:
      return Boolean(obs && obs.ok && verified);
  }
}

function remainingCriteria(analysis, obs) {
  return analysis.criteria.filter((c) => !criterionMet(c, obs, analysis.goal));
}

/** Typed evidence present but failing: a verified prose claim must
 * not override it (wrong host open, paused, empty sent list…). */
function typedContradiction(remaining, obs) {
  return remaining.some((c) => {
    if (c.id === "opened" && c.host && obs.url) return true;
    if (c.id === "playing" && (obs.paused === true || obs.playing === false)) return true;
    if (c.id === "sent" && (Array.isArray(obs.sent) || obs.confirmation)) return true;
    if ((c.id === "downloaded" || c.id === "exported" || c.id === "created") && obs.file) return true;
    return false;
  });
}

/**
 * Choose the NEXT step from goal + observation + history.
 * Returns {action:"done"|"next"|"ask"|"blocked", plan?, reason,
 * question? (every ask), expectedEvidence}. "blocked" is only
 * user-stop; every other dead end is an ask with one concrete
 * question. plan is an executor plan {kind,target,request}.
 */
function chooseNextStep({ goal, observation = {}, history = [] } = {}) {
  const analysis = analyzeGoal(goal);
  const obs = observation || {};
  const text = norm(`${obs.title || ""} ${obs.text || ""} ${obs.message || ""}`);
  const doneKinds = history.map((h) => `${h.kind}:${norm(h.target || h.request)}`);
  const remaining = remainingCriteria(analysis, obs);
  const remainingIds = remaining.map((c) => c.id).join(", ");
  // Audit P1-7: no silent dead ends. Every ask carries exactly
  // one concrete question the user can answer to unblock this.
  const ask = (reason, question, extra = {}) =>
    ({ action: "ask", reason, question, analysis, remaining, ...extra });
  const askGuarded = (label) => ask(
    `guarded step "${label}" stops for the user's approval in the planner`,
    `Shall I click "${label}" now?`, { needsPermission: true });

  if (obs.stopped || obs.cancelled) return { action: "blocked", reason: "user stopped this task", analysis };
  if (obs.needsPermission || obs.blocked) return ask(
    "guarded step needs the user's approval first",
    String(obs.question || "Shall I go ahead with this guarded step?"),
    { needsPermission: true });
  if (/captcha|verify you are human|not a robot/.test(text)) return ask(
    "captcha is the user's step; resume after",
    "Can you complete the captcha on screen, then tell me to continue?");
  if (/\b(sign in|log in|login|password)\b/.test(text) && !obs.verified
      && /\b(open|kholo|check|tell|batao|find|dhundo)\b/.test(norm(goal))) {
    return ask("login wall observed; secure card / user step, never guess credentials",
      "Can you sign in yourself, then tell me to continue?");
  }
  if (obs.ok && obs.verified && remaining.length === 0) {
    return { action: "done", reason: "all completion criteria verified from observed state", analysis };
  }
  // Single-clause goal already verified: done even if wording
  // differs — unless typed evidence contradicts it (wrong host
  // open, paused, empty sent list), which prose cannot override.
  if (obs.ok && obs.verified && !analysis.multiStep
      && !typedContradiction(remaining, obs)) {
    return { action: "done", reason: "single-step goal verified", analysis };
  }

  const t = norm(goal);
  // A combined step already tried and honestly failed (status
  // not readable etc.): do not re-run a generic read and turn
  // it into fake success.
  if (!obs.ok && history.length && /could not|not readable|not-done|nahi ho saka|status nahi|not claiming it done|didn.t open|does not show|exactly what to type/.test(text)
      && !/not found|nahi mila/.test(text)) {
    return ask("step already tried and honestly failed; repeating it would fake success",
      `Shall I try a different way to finish (${remainingIds || "the goal"}), or will you tell me what you see on screen?`);
  }
  // Wrong page open: a URL is on screen but it is not the
  // intended host. Open the intended site, or ask if that was
  // already tried — never continue the goal on the wrong site.
  const intended = intendedTarget(goal);
  if (obs.url && intended.host && !typed("url", { host: intended.host }, obs)
      && remaining.some((c) => c.id === "opened")) {
    const seenHost = (() => { try { return new URL(obs.url).hostname; } catch { return "another page"; } })();
    const triedOpen = history.some((h) => ["open-website", "open-browser"].includes(h.kind)
      && norm(`${h.target || ""} ${h.request || ""}`).includes(intended.host.split(".")[0]));
    if (!triedOpen && !doneKinds.includes(`open-website:${intended.host}`)) {
      return { action: "next",
        plan: { kind: "open-website", target: intended.host, request: goal, source: "user" },
        reason: `${seenHost} is open, not the intended ${intended.host}; open the intended site first`,
        expectedEvidence: `${intended.host} open on screen`, analysis };
    }
    return ask(`${seenHost} is open, not the intended ${intended.host}, and opening it was already tried`,
      `I can see ${seenHost} open, not ${intended.host} — shall I open ${intended.host} instead?`);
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
    if (best && (bestScore >= 2 || (bestScore >= 1 && GUARDED.test(best)))) {
      const key = `mouse:click ${norm(best)}`;
      if (!doneKinds.includes(key) && GUARDED.test(best)) return askGuarded(best);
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
    // Audit P1-8: GUARDED is wired — the planner itself stops
    // before proposing a guarded click (send/delete/pay/…),
    // instead of relying only on downstream guardrails.
    const clickLabel = kind === "mouse" && /^click\s+/i.test(String(target))
      ? String(target).replace(/^click\s+/i, "") : null;
    if (clickLabel && GUARDED.test(clickLabel)) return askGuarded(clickLabel);
    if (IRREVERSIBLE.test(target) && history.some((h) => IRREVERSIBLE.test(h.target || h.request || ""))) {
      return ask("irreversible step may already have run; check before repeating",
        "Has this already been done, or shall I run it once more?");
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
    return ask("control not found after scroll, keyboard, backend and re-observe routes",
      "What exact label do you see on screen for the control I should use?");
  }
  // Partial: local half done, online half missing (or reverse).
  if (obs.partial && analysis.needsOnline) {
    const step = next("search-web", goal, "local half done, online half still missing; search backend next", "sourced online answer joined with local facts");
    if (step) return step;
  }
  // Unknown task, nothing observed yet: learn first, then do.
  // A guarded unknown goal stops for approval instead of being
  // handed to the terminal as a learn-and-do plan.
  if (!history.length && !obs.ok && GUARDED.test(t)
      && analysis.criteria.some((c) => c.id === "outcome")) {
    return ask("guarded unknown task stops for the user's approval in the planner",
      "Shall I go ahead with this guarded step?", { needsPermission: true });
  }
  if (!history.length && !obs.ok && analysis.criteria.some((c) => c.id === "outcome")) {
    return { action: "next", plan: { kind: "pc-terminal", target: goal, request: goal, source: "user" },
      reason: "unknown outcome: observe/learn the method first, then execute and verify", expectedEvidence: "method applied and result verified", analysis };
  }
  if (obs.ok && remaining.length) {
    return ask(`step done but goal not complete; remaining: ${remainingIds} — no safe next step inferred from observed state`,
      `The step worked but ${remainingIds} is not verified yet — what do you see on screen now?`);
  }
  return ask("no next step can be inferred safely from the observed state",
    `I cannot safely infer the next step for ${remainingIds || "this goal"} — what do you see on screen now?`);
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
        currentTime: result && result.currentTime, paused: result && result.paused,
        app: result && result.app, windowTitle: result && result.windowTitle,
        file: result && result.file, sent: result && result.sent,
        confirmation: result && result.confirmation, sources: result && result.sources,
        deploymentStatus: result && result.deploymentStatus,
        typedText: result && result.typedText, fieldValue: result && result.fieldValue,
        clicked: result && result.clicked, screenChanged: result && result.screenChanged,
        effectsApplied: result && result.effectsApplied,
        previewVerified: result && result.previewVerified,
        exported: result && result.exported, created: result && result.created,
        question: result && result.question,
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
      const base = result && result.message ? result.message
        : `${partial ? "Partly done, not fully. " : ""}${decision.reason}.`;
      const question = decision.action === "ask" ? decision.question : null;
      return { ...result, ok: false, partial, outcomeComplete: false, outcomeSteps: history,
        completedSteps: history.filter((h) => h.ok).map((h) => `${h.kind}:${h.target}`),
        needsPermission: Boolean(decision.needsPermission || (result && result.needsPermission)),
        askUser: decision.action === "ask" || Boolean(result && result.askUser),
        ...(question ? { question } : {}),
        message: question && !base.includes(question) ? `${base} ${question}` : base,
        verification: { verified: false, evidence: decision.reason } };
    }
    plan = { ...decision.plan, request: goal };
  }
  return { ...(last || { ok: false }), ok: false, partial: history.some((h) => h.ok),
    outcomeComplete: false, outcomeSteps: history, askUser: true,
    completedSteps: history.filter((h) => h.ok).map((h) => `${h.kind}:${h.target}`),
    question: "Shall I keep going from where I stopped?",
    message: "I reached the step limit and the goal is not fully verified yet — I will not claim half-done work as done. Shall I keep going from where I stopped?",
    verification: { verified: false, evidence: `outcome loop hit ${maxSteps} steps without verified completion` } };
}

module.exports = { analyzeGoal, clausesOf, criterionMet, remainingCriteria, chooseNextStep, runOutcomeLoop, intendedTarget };
