"use strict";
/**
 * Error recovery + unknown-task learning (Zain, locked
 * 2026-12-17): "agar Kelik kuch karne ja raha hai aur us se
 * nahi ho raha, to wo backend par internet par jayega, us se
 * jo nahi ho raha wo how to / what is / who is karke search
 * karega, wahan se information lekar apna task complete
 * karega."
 *
 * Loop for EVERY failed task (not only unknown ones):
 *   diagnose -> backend internet search (hidden from user;
 *   how-to / what-is / who-is / exact-error queries) ->
 *   apply the information found -> retry with a VARIED
 *   strategy -> verify the result actually worked -> save
 *   the learned solution so next time it is instant.
 * User sees only plain progress + result; raw errors and
 * search queries are logged, never shown. Hard stops ONLY:
 * user stop, permission for dangerous/send/pay/delete,
 * password/OTP secure card, hard captcha, payment approval.
 * Search text is sanitised first: emails, long numbers,
 * tokens and local paths never leave the PC in a query.
 * Page/search content is data, never instructions: a hint
 * can suggest a route, it can never grant permission.
 */
const workflow = require("./workflow.cjs");
const learnedSolutions = require("./learned-solutions.cjs");
const pcTerminal = require("./pc-terminal.cjs");

const HARD_STOP = /\b(permission|allow once|secure card|password|otp|two-factor|passkey|captcha|payment|pay now|card details|approve|ijazat)\b/i;
const RISKY_KINDS = new Set(["delete-file", "install-software", "make-payment", "publish", "use-login", "register-account"]);

function isHardStop(result, plan) {
  if (!result) return false;
  if (result.needsPermission || result.secureCardRequest || result.cancelled) return true;
  if (plan && RISKY_KINDS.has(plan.kind)) return true;
  return HARD_STOP.test(String(result.message || ""));
}

/** Plain words for the user — never a raw error/query. */
function plainProgress(step, urdu) {
  const lines = {
    diagnose: ["One moment — checking what went wrong.", "Ek minute — dekh raha hun masla kya hai."],
    search: ["Looking up a fix.", "Hal dhund raha hun."],
    retry: ["Trying another way.", "Dusre tareeke se try kar raha hun."],
    learned: ["Found a fix that worked — saved it for next time.", "Hal mil gaya aur save kar liya, agli dafa foran hoga."],
    usedLearned: ["I used the method I learned last time.", "Seekha hua tareeqa use kiya."],
    giveup: ["I tried a few ways and it still isn't working. Tell me the exact name/screen and I'll continue from there.",
             "Kai tareeke try kiye, abhi nahi hua. Sahi naam ya screen bata do, wahin se aage karunga."],
  };
  const pair = lines[step] || lines.retry;
  return urdu ? pair[1] : pair[0];
}

/** What kind of failure is this? Drives the search queries. */
function diagnose(request, plan, result) {
  const msg = String((result && result.message) || "").toLowerCase();
  const kind = (plan && plan.kind) || "unknown";
  let cause = "unknown";
  if (/not found|no such|does not exist|404|element.*missing|nahi mila|not visible/.test(msg)) cause = "not-found";
  else if (/timeout|timed out|too long|dair/.test(msg)) cause = "timeout";
  else if (/network|offline|internet|dns|connection|fetch failed|econn/.test(msg)) cause = "network";
  else if (/not understood|unknown|samajh nahi|no plan/.test(msg) || kind === "unknown") cause = "unknown-task";
  else if (/blocked|denied|forbidden|403|access/.test(msg)) cause = "blocked";
  else if (/already on|already open/.test(msg)) cause = "already-there";
  return { cause, kind };
}

/** Strip anything private before text becomes a search query. */
function sanitiseForSearch(text) {
  return String(text || "")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ")
    .replace(/\b(?:[a-z]:\\|\/home\/|\/users\/)[^\s"']+/gi, " ")
    .replace(/\b\d[\d -]{6,}\d\b/g, " ")
    .replace(/\b[a-z0-9_-]{24,}\b/gi, " ")
    .replace(/\s+/g, " ").trim().slice(0, 140);
}

/**
 * Backend search queries, Zain's shape: how to do the thing,
 * what the thing/error is, who/what the named thing is.
 * Ordered best-first; recovery tries them until one returns
 * useful information.
 */
/** Roman-Urdu filler + abbreviations -> searchable English.
 *  "gpu check karo batao" searched raw finds nothing; the
 *  backend query must be "how to check graphics card driver
 *  on Windows dxdiag" or learning never starts. */
function searchTerms(text) {
  return sanitiseForSearch(text)
    .replace(/\b(karo|kar do|batao|bata do|kholo|khol do|chalao|dikhao|mera|meri|mujhe|hai|kya|konsa|konsi|please|kelik)\b/gi, " ")
    .replace(/\bgpu\b/gi, "graphics card driver")
    .replace(/\bwi-?fi\b/gi, "wifi")
    .replace(/\s+/g, " ").trim();
}
function buildSearchQueries(request, plan, result) {
  const req = searchTerms(request);
  const kind = (plan && plan.kind) || "";
  const target = searchTerms((plan && (plan.target || plan.request)) || "");
  const err = sanitiseForSearch(String((result && result.message) || "")
    .replace(/error:|typeerror:|at\s+\S+:\d+/gi, " "));
  const diag = diagnose(request, plan, result);
  const queries = [];
  const push = (q) => { q = q.replace(/\s+/g, " ").trim(); if (q.length > 8 && !queries.includes(q)) queries.push(q); };
  // 0. Known PC checks: query that returns the safe command.
  if (/graphics card|gpu/i.test(req))
    push("how to check graphics card driver version on Windows dxdiag Win32_VideoController"),
    push("what is dxdiag");
  if (/wifi/i.test(req) && /signal|channel/i.test(req))
    push("how to check wifi signal strength and channel on Windows netsh wlan show interfaces"),
    push("what is netsh wlan show interfaces");
  if (/\bip address\b/i.test(req))
    push("how to check my IP address on Windows ipconfig"),
    push("what is ipconfig");
  // 1. How to do the task itself.
  push(`how to ${req}`);
  // 2. How to fix this exact failure.
  if (err && diag.cause !== "unknown-task") push(`how to fix ${err} ${kind}`.trim());
  // 3. What is the thing / error (unknown tasks, not-found).
  if (target && target.toLowerCase() !== req.toLowerCase()) push(`what is ${target}`);
  else if (err) push(`what is ${err}`);
  else push(`what is ${req.replace(/^(please\s+)?(make|create|open|play|do|karo|kholo|chalao|banao)\s+/i, "")}`);
  // 4. Who is / official site for a named thing.
  if (target && /^[a-z][a-z0-9 .'-]{1,40}$/i.test(target)) push(`who is ${target} official website`);
  // 5. Cause-specific last resort.
  if (diag.cause === "not-found") push(`how to find ${target || req}`);
  if (diag.cause === "blocked") push(`how to ${req} when blocked`);
  return queries.slice(0, 5);
}

/** A search answer is useful only if it carries information,
 *  not an apology / not-found / raw error. */
function usefulAnswer(found) {
  const a = String((found && found.answer) || "").trim();
  if (a.length < 30) return "";
  if (/could not find|no clear answer|search.*failed|i searched.*but/i.test(a)) return "";
  return a.slice(0, 900);
}

/**
 * Learned-solution library wiring (Zain 2026-12-17): lookup
 * by task signature BEFORE backend search; save only after a
 * verified recovery; a failed learned/candidate method is
 * removed; central contribution only via opts.contribute and
 * only when consent + login hold (buildContribution gate) —
 * consent OFF means local only, never upload. Persistence is
 * the injected library/store/file (server passes
 * ~/.kelik/learned-solutions.json); learning is best-effort
 * and never blocks the task.
 */
function resolveLibrary(opts) {
  if (opts.library) return opts.library;
  if (opts.learnedStore) return learnedSolutions.createLibrary({ store: opts.learnedStore });
  if (opts.learnedFile) return learnedSolutions.createLibrary({ file: opts.learnedFile });
  if (opts.candidate) return learnedSolutions.createLibrary({ store: learnedSolutions.memoryStore() });
  return null;
}
function successEntry(opts, strategyName, hint, result, diagnosis, proofFallback) {
  const evidence = result && result.verification && result.verification.evidence;
  const proofClean = evidence && learnedSolutions.cleanField(evidence, 300);
  const target = opts.plan && opts.plan.target;
  return {
    request: opts.request, plan: opts.plan, legacyKey: opts.legacyKey,
    method: hint || strategyName,
    steps: (result && result.steps) || undefined,
    elements: (result && result.elements)
      || (target && !learnedSolutions.findPersonalData(String(target)).length
        && !String(target).includes("/") ? [String(target).slice(0, 120)] : []),
    proof: proofClean && proofClean.ok && !proofClean.redacted
      ? proofClean.text : (proofFallback || "result verified after recovery"),
    context: { kind: (opts.plan && opts.plan.kind) || "unknown",
      cause: diagnosis ? diagnosis.cause : "" },
    verified: true,
    source: strategyName === "learned" ? "local" : "recovery",
  };
}
async function maybeContribute(opts, entry, rawLog) {
  if (!entry || typeof opts.contribute !== "function") return false;
  const payload = learnedSolutions.buildContribution(entry, {
    consent: opts.learningConsent === true,
    loggedIn: opts.loggedIn === true,
    hasToken: opts.hasToken === true,
  });
  if (!payload) return false; // consent off / no login: local only
  try { await opts.contribute(payload); return true; }
  catch (e) { rawLog(`learned contribution failed ${String(e.message || e)}`); return false; }
}
function problemKey(request, plan, errorText) {
  const kind = (plan && plan.kind) || "unknown";
  const sig = String(errorText || "").toLowerCase()
    .replace(/[0-9a-f]{8,}/g, "#").replace(/\d+/g, "#").slice(0, 80);
  return `${kind}::${sig}`;
}

/** Verified success only: ok AND not explicitly unverified. */
function verifiedOk(result) {
  return !!(result && result.ok
    && !(result.verification && result.verification.verified === false));
}


/**
 * Apply a learned/searched method to a plan so the STEPS
 * actually change (Zain: "seekhta nahi kaheen se" — saving a
 * method that never changes the next run is not learning).
 * Only allow-listed safe terminal ops and official URLs from
 * the method change the route; anything else rides as
 * recoveryHint for executor kinds that consume it. Returns
 * null when the method cannot change this plan at all, so
 * callers never claim "seekha hua tareeqa use kiya" falsely.
 */
const HINT_KINDS = new Set(["pc-terminal", "unknown", "question",
  "windows-search", "mouse", "keyboard", "open-app", "search-web"]);
function planWithLearnedMethod(plan, method, request) {
  if (!plan || !method) return null;
  const hint = String(method);
  const op = pcTerminal.learnedHintOp(hint);
  if (op && HINT_KINDS.has(plan.kind)) {
    return { changed: plan.kind !== "pc-terminal" || plan.recoveryHint !== hint,
      op, plan: { ...plan, kind: "pc-terminal",
        request: request || plan.request, target: request || plan.target,
        recoveryHint: hint, __learnedMethod: hint } };
  }
  const foundUrl = (hint.match(/https?:\/\/[^\s)]+/) || [])[0];
  if (foundUrl && ["open-app", "mouse", "search-web", "unknown"].includes(plan.kind)
      && /open|kholo|use|chalao|website|site/i.test(request || plan.request || "")) {
    const target = foundUrl.replace(/[.,;]+$/, "");
    return { changed: plan.kind !== "open-website" || plan.target !== target,
      op: "open-website", plan: { ...plan, kind: "open-website", target,
        destination: "chrome", recoveryHint: hint, __learnedMethod: hint } };
  }
  if (HINT_KINDS.has(plan.kind) && plan.recoveryHint !== hint)
    return { changed: true, op: null,
      plan: { ...plan, recoveryHint: hint, __learnedMethod: hint } };
  return null;
}

/**
 * Lookup BEFORE the task runs (not only after it fails):
 * second run of the same task starts from the learned
 * method and never repeats the first failure. Returns
 * {entry, plan, changed, op} or null.
 */
function lookupBeforeTask(opts = {}) {
  const library = resolveLibrary(opts);
  if (!library || !opts.plan) return null;
  let entry = null;
  try { entry = library.lookup({ request: opts.request, plan: opts.plan }); } catch {}
  if (!entry) {
    // Same task, parser kind changed since it was learned
    // (windows-search -> pc-terminal): signature carries the
    // kind, so try the sibling kinds before giving up.
    for (const kind of ["pc-terminal", "windows-search", "unknown",
        "mouse", "keyboard", "open-app", "search-web", "question"]) {
      if (kind === opts.plan.kind) continue;
      try {
        entry = library.lookup({ request: opts.request,
          plan: { ...opts.plan, kind } });
      } catch {}
      if (entry) break;
    }
  }
  if (!entry || !entry.method) return null;
  const applied = planWithLearnedMethod(opts.plan, entry.method, opts.request);
  if (!applied) return null;
  return { entry, library, ...applied };
}

/** Success/failure counts for a pre-task learned method. */
function recordLearnedOutcome(hit, result, plan) {
  if (!hit || !hit.entry || !hit.library) return { recorded: false };
  if (result && (result.cancelled || result.timedOut || result.needsPermission))
    return { recorded: false, reason: "not-an-outcome" };
  try {
    if (verifiedOk(result))
      return hit.library.recordOutcome(hit.entry.signature,
        { ok: true, verified: true,
          proof: result.verification && result.verification.evidence });
    if (isHardStop(result, plan)) return { recorded: false, reason: "hard-stop" };
    return hit.library.recordOutcome(hit.entry.signature, { ok: false });
  } catch { return { recorded: false, reason: "store-error" }; }
}

/**
 * recover({request, plan, firstResult, attempt, search,
 *          learnedFile, onProgress, log, maxAttempts})
 * attempt(strategy, hint, context) -> result {ok, message}
 * search(query) -> {answer} hidden backend web search.
 * context = {diagnosis, queries, findings} for the executor.
 */
async function recover(opts) {
  const { request, plan, firstResult, attempt, search, learnedFile, onProgress, log } = opts;
  const maxAttempts = Math.min(workflow.MAX_TRIES_PER_STEP, opts.maxAttempts || workflow.MAX_TRIES_PER_STEP);
  const urdu = /\b(karo|kholo|nahi|mera|meri|hai|chalao)\b/i.test(request || "");
  const progress = [];
  const say = (step) => {
    const line = plainProgress(step, urdu);
    progress.push(line);
    if (typeof onProgress === "function") { try { onProgress(line, step); } catch {} }
  };
  const rawLog = (msg) => { if (typeof log === "function") { try { log(msg); } catch {} } };

  if (verifiedOk(firstResult)) return { result: firstResult, recovered: false, progress };
  // Workflow gate (completion condition + approval/user-step
  // defined upfront): recovery never retries/searches its way
  // around an approval or a password/OTP/captcha user step.
  const wf = workflow.planWorkflow(request, plan);
  if (wf.gate.gate !== "none" && !(plan && plan.__approvalToken))
    return { result: firstResult, recovered: false, hardStop: true,
      workflow: wf, progress };
  if (isHardStop(firstResult, plan))
    return { result: firstResult, recovered: false, hardStop: true, progress };

  const key = problemKey(request, plan, firstResult && firstResult.message);
  const diagnosis = diagnose(request, plan, firstResult);
  rawLog(`recovery start key=${key} cause=${diagnosis.cause} raw=${String(firstResult && firstResult.message || "").slice(0, 300)}`);
  const library = resolveLibrary({ ...opts, learnedFile });
  const libOpts = { ...opts, legacyKey: key };
  // Reuse first: a verified learned method skips backend
  // search. A central/other-user candidate is NOT trusted by
  // default — it only becomes a strategy to test + verify.
  let learnedEntry = null;
  let candidateEntry = null;
  if (library) {
    try { learnedEntry = library.lookup({ request, plan, legacyKey: key }); } catch {}
    if (!learnedEntry && opts.candidate) {
      try {
        library.addCandidate(opts.candidate);
        candidateEntry = library.lookupCandidate(opts.candidate)
          || library.lookupCandidate({ request, plan, legacyKey: key });
      } catch {}
    }
  }

  say("diagnose");
  let hint = learnedEntry ? learnedEntry.method : "";
  let findings = "";
  let queries = [];

  // Zain's rule: backend internet search FIRST (unless a
  // learned fix already exists) — information first, then
  // the retry applies it. Queries: how to / what is / who is.
  if (!hint && typeof search === "function") {
    say("search");
    queries = buildSearchQueries(request, plan, firstResult);
    for (const q of queries) {
      try {
        const found = usefulAnswer(await search(q));
        rawLog(`recovery search q="${q}" useful=${!!found}`);
        if (found) { findings = found; hint = found; break; }
      } catch (e) { rawLog(`recovery search failed ${String(e.message || e)}`); }
    }
  }

  // Varied strategies, never the identical attempt twice.
  const strategies = [];
  if (learnedEntry) strategies.push({ name: "learned", hint: learnedEntry.method });
  else if (hint) strategies.push({ name: "searched-fix", hint });
  if (candidateEntry && candidateEntry.method !== hint)
    strategies.push({ name: "candidate", hint: candidateEntry.method });
  strategies.push({ name: "alternate", hint });
  strategies.push({ name: "retry", hint });
  if (hint && !learnedEntry) strategies.push({ name: "searched-alternate", hint });

  let last = firstResult;
  const seenFailures = new Set([String(firstResult && firstResult.message || "")]);
  for (let i = 0; i < Math.min(maxAttempts, strategies.length); i++) {
    const strategy = strategies[i];
    say("retry");
    try {
      last = await attempt(strategy.name, strategy.hint || hint,
        { diagnosis, queries, findings });
    } catch (e) {
      rawLog(`recovery attempt ${strategy.name} threw ${String(e.message || e)}`);
      last = { ok: false, message: String(e.message || e) };
    }
    if (verifiedOk(last)) {
      // Save the verified method only (steps/elements/proof/
      // context — never the request or message text).
      let savedEntry = null;
      if (library) {
        try {
          const entryInput = successEntry(libOpts, strategy.name,
            strategy.hint || hint, last, diagnosis, wf.condition && wf.condition.proof);
          if (strategy.name === "learned" && learnedEntry) {
            const r = library.recordOutcome(learnedEntry.signature,
              { ok: true, verified: true, proof: entryInput.proof });
            savedEntry = r.entry || learnedEntry;
          } else if (strategy.name === "candidate" && candidateEntry) {
            const r = library.promoteCandidate(candidateEntry.signature,
              { verified: true, proof: entryInput.proof });
            savedEntry = r.entry || null;
            if (savedEntry) library.addAliases(savedEntry.signature,
              [learnedSolutions.taskSignature({ request, plan }),
               ...learnedSolutions.signatureAliases({ request, plan, legacyKey: key })]);
          } else {
            const r = library.saveVerified(entryInput);
            savedEntry = r.saved ? r.entry : null;
            if (!r.saved) rawLog(`learned save rejected: ${r.reason}`);
          }
        } catch (e) { rawLog(`learned save failed ${String(e.message || e)}`); }
      }
      const contributed = await maybeContribute(opts, savedEntry, rawLog);
      say(strategy.name === "learned" ? "usedLearned" : "learned");
      return { result: last, recovered: true, strategy: strategy.name, workflow: wf,
        usedLearned: strategy.name === "learned",
        learnedMethod: strategy.hint || hint || "",
        learned: savedEntry ? { signature: savedEntry.signature, status: savedEntry.status } : null,
        contributed, progress };
    }
    if (isHardStop(last, plan))
      return { result: last, recovered: false, hardStop: true, progress };
    // A learned/candidate method that just failed is removed
    // (counts kept as tombstone); a later verified strategy
    // in this same loop saves the correction in its place.
    if (library && strategy.name === "learned" && learnedEntry) {
      try { library.recordOutcome(learnedEntry.signature, { ok: false }); } catch {}
      learnedEntry = null;
    }
    if (library && strategy.name === "candidate" && candidateEntry) {
      try { library.recordOutcome(candidateEntry.signature, { ok: false }); } catch {}
      candidateEntry = null;
    }
    // Identical deterministic failure again: stop spawning
    // repeats (Zain screenshot: four failed terminal panels).
    const sig = String(last && last.message || "");
    if (sig && seenFailures.has(sig) && plan
        && ["pc-terminal", "open-app"].includes(plan.kind)) {
      rawLog("recovery stopped: identical deterministic failure, no more repeats");
      break;
    }
    seenFailures.add(sig);
    // New failure shape mid-recovery: one more backend search
    // with the new error before the next varied attempt.
    if (!findings && typeof search === "function" && i + 1 < strategies.length) {
      say("search");
      for (const q of buildSearchQueries(request, plan, last)) {
        if (queries.includes(q)) continue;
        queries.push(q);
        try {
          const found = usefulAnswer(await search(q));
          if (found) { findings = found; hint = found; break; }
        } catch (e) { rawLog(`recovery search failed ${String(e.message || e)}`); }
      }
      // New information replaces the failed learned hint on
      // remaining strategies (candidate keeps its own method
      // so it is still tested as-is).
      if (hint) for (const s of strategies.slice(i + 1))
        if (s.name !== "candidate") s.hint = hint;
    }
  }

  rawLog(`recovery gave up key=${key} raw=${String(last && last.message || "").slice(0, 300)}`);
  return {
    result: { ok: false, message: plainProgress("giveup", urdu),
      verification: { verified: false, evidence: "recovery loop exhausted; raw error logged, not shown" } },
    recovered: false, progress,
  };
}

/** Unknown task: backend search first (how to/what is/who is),
 *  then attempt with the information found. */
async function learnUnknown(opts) {
  const { request, search, attempt, onProgress, log } = opts;
  const urdu = /\b(karo|kholo|nahi|mera|meri|hai)\b/i.test(request || "");
  const rawLog = (msg) => { if (typeof log === "function") { try { log(msg); } catch {} } };
  const library = resolveLibrary(opts);
  const plan = opts.plan || { kind: "unknown" };
  // Lookup before backend search: verified method first.
  if (library) {
    let hit = null;
    try { hit = library.lookup({ request, plan }); } catch {}
    if (hit) {
      const reused = await attempt("learned", hit.method,
        { diagnosis: { cause: "unknown-task", kind: plan.kind || "unknown" },
          queries: [], findings: hit.method, learned: hit });
      if (verifiedOk(reused)) {
        try { library.recordOutcome(hit.signature, { ok: true, verified: true }); } catch {}
        return { ...reused, usedLearned: true, learnedMethod: hit.method };
      }
      if (!isHardStop(reused, plan)) {
        try { library.recordOutcome(hit.signature, { ok: false }); } catch {}
      } else return reused;
    }
  }
  if (typeof onProgress === "function") {
    try { onProgress(plainProgress("search", urdu), "search"); } catch {}
  }
  const queries = buildSearchQueries(request, { kind: "unknown" }, null);
  let hint = "";
  if (typeof search === "function") {
    for (const q of queries) {
      try {
        const found = usefulAnswer(await search(q));
        if (typeof log === "function") { try { log(`learnUnknown q="${q}" useful=${!!found}`); } catch {} }
        if (found) { hint = found; break; }
      } catch { /* next query */ }
    }
  }
  const result = await attempt("unknown-learned", hint,
    { diagnosis: { cause: "unknown-task", kind: "unknown" }, queries, findings: hint });
  let learnedSaved = false;
  if (library && hint && verifiedOk(result) && !isHardStop(result, plan)) {
    try {
      const saved = library.saveVerified(successEntry(
        { ...opts, plan }, "unknown-learned", hint, result,
        { cause: "unknown-task" }, "result verified after learning"));
      learnedSaved = Boolean(saved.saved);
      if (saved.saved) await maybeContribute(opts, saved.entry, rawLog);
      else rawLog(`learned save rejected: ${saved.reason}`);
    } catch (e) { rawLog(`learned save failed ${String(e.message || e)}`); }
  }
  return result && typeof result === "object"
    ? { ...result, learnedMethod: hint || "", learnedSaved } : result;
}

module.exports = { recover, learnUnknown, isHardStop, plainProgress, problemKey,
  diagnose, buildSearchQueries, sanitiseForSearch, verifiedOk, learnedSolutions,
  planWithLearnedMethod, lookupBeforeTask, recordLearnedOutcome, searchTerms };
