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
const recoveryCheckpoint = require("./recovery-checkpoint.cjs");
const MAX_RECOVERY_STRATEGIES = 8;
/** Checkpoints store only the redacted form (P0.2), so every
 * dedupe comparison against checkpoint data — tried sigs,
 * queries, findings — must compare redacted-to-redacted, or
 * resume would repeat strategies already tried. */
const redactCp = recoveryCheckpoint.redact;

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
    checkpoint: ["Saved where I got to — say continue and I will resume from there, not from the start.",
                 "Jahan tak pahuncha tha save kar liya hai — continue bolo, wahin se aage karunga, shuru se nahi."],
    giveup: ["I exhausted the safe ways I can try on my own. Tell me the exact name/screen and I'll continue from the checkpoint.",
             "Jo safe tareeke main khud try kar sakta tha, sab kar liye. Sahi naam ya screen bata do, checkpoint se aage karunga."],
    giveupNoCheckpoint: ["I exhausted the safe ways I can try on my own, and I could not save a checkpoint, so a resume may restart. Tell me the exact name/screen and I'll try again.",
             "Jo safe tareeke main khud try kar sakta tha, sab kar liye, aur checkpoint save nahi ho saka. Sahi naam ya screen bata do, dobara try karunga."],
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
  if (/windows 11|win ?11/i.test(req))
    push("how to check Windows 11 readiness TPM 2.0 Secure Boot Get-Tpm Confirm-SecureBootUEFI"),
    push("what are Windows 11 system requirements TPM Secure Boot CPU RAM storage");
  if (/\bip address\b/i.test(req))
    push("how to check my IP address on Windows ipconfig"),
    push("what is ipconfig");
  // 1. How to do the task itself. PC/Windows context in the
  // query or results answer for phones/Mac and the method
  // maps to nothing Kelik can run.
  const pcContext = /\b(pc|computer|laptop|windows|chrome|downloads?|folder|files?|apps?)\b/i.test(req)
    && !/\bwindows\b/i.test(req);
  push(`how to ${req}${pcContext ? " on Windows" : ""}`);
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
  const op = pcTerminal.learnedHintOp(hint, request || plan.request);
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
  // Hint-only is NOT a change: no executor consumes a bare
  // recoveryHint (unknown kind falls to "does not know how
  // to run that yet"), so claiming changed:true made search
  // look like learning while nothing performed (Zain:
  // "searches wala kam bekar"). Null = try the next method.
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
  // Persistent recovery (Zain: har man leta hai): up to 8 DISTINCT
  // safe strategies. The 3-try cap is per identical step, not per
  // goal — a different route is a different step.
  const maxAttempts = Math.max(1, Math.min(MAX_RECOVERY_STRATEGIES, opts.maxAttempts || MAX_RECOVERY_STRATEGIES));
  const urdu = false;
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
  const checkpointStore = opts.checkpointStore || recoveryCheckpoint.createStore(
    opts.checkpointFile === null ? { file: null, memory: opts.checkpointMemory || {} }
      : opts.checkpointFile ? { file: opts.checkpointFile } : {});
  let checkpoint = null;
  try { checkpoint = checkpointStore.get(request, plan); } catch {}
  const alreadyTried = new Set((checkpoint ? checkpoint.tried || [] : []).map(redactCp));
  let checkpointSaved = false;
  let hint = learnedEntry ? learnedEntry.method : "";
  let findingsList = checkpoint ? [...(checkpoint.findings || [])] : [];
  let findings = findingsList.join("\n");
  let queries = checkpoint ? [...(checkpoint.queries || [])] : [];
  const seenQueries = new Set(queries.map(redactCp));

  // Zain's rule: backend internet search FIRST (unless a
  // learned fix already exists) — information first, then
  // the retry applies it. Queries: how to / what is / who is.
  const searchMore = async (resultForQueries) => {
    if (typeof search !== "function") return 0;
    say("search");
    let added = 0;
    for (const q of buildSearchQueries(request, plan, resultForQueries)) {
      if (seenQueries.has(redactCp(q))) continue;
      seenQueries.add(redactCp(q));
      queries.push(q);
      try {
        const found = usefulAnswer(await search(q));
        rawLog(`recovery search q="${q}" useful=${!!found}`);
        // Do not stop at the first method: collect distinct
        // methods so a failed one is followed by another.
        if (found && !findingsList.some((f) => redactCp(f) === redactCp(found))) {
          findingsList.push(found); added++;
          if (findingsList.length >= 4) break;
        }
      } catch (e) { rawLog(`recovery search failed ${String(e.message || e)}`); }
    }
    findings = findingsList.join("\n");
    if (!hint && findingsList.length) hint = findingsList[0];
    return added;
  };
  if (!hint) await searchMore(firstResult);

  // Varied strategies, never the identical attempt twice.
  const strategies = [];
  const addStrategy = (name, strategyHint) => {
    const sig = `${name}:${String(strategyHint || "").slice(0, 160)}`;
    if (alreadyTried.has(redactCp(sig))) return;
    if (strategies.some((x) => redactCp(x.sig) === redactCp(sig))) return;
    strategies.push({ name, hint: strategyHint || "", sig });
  };
  if (learnedEntry) addStrategy("learned", learnedEntry.method);
  findingsList.forEach((f, i) => addStrategy(i === 0 ? "searched-fix" : `searched-fix-${i + 1}`, f));
  if (candidateEntry) addStrategy("candidate", candidateEntry.method);
  addStrategy("alternate", hint);
  addStrategy("observe-replan", hint);
  addStrategy("keyboard-find", hint);
  addStrategy("official-route", hint);
  addStrategy("subtask", hint);

  let last = firstResult;
  const seenFailures = new Set([String(firstResult && firstResult.message || "")]);
  for (let i = 0; i < Math.min(maxAttempts, strategies.length); i++) {
    const strategy = strategies[i];
    say("retry");
    try {
      last = await attempt(strategy.name, strategy.hint || hint,
        { diagnosis, queries, findings, findingsList, checkpoint,
          attemptIndex: i, strategy: strategy.name,
          completedSteps: checkpoint ? checkpoint.completedSteps || [] : [] });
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
      try { checkpointStore.clear(request, plan); } catch {}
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
    if (sig && seenFailures.has(sig))
      rawLog("identical failure shape: that route is dead, moving to a different strategy (not giving up)");
    seenFailures.add(sig);
    try {
      checkpoint = checkpointStore.save(request, plan, {
        tried: [strategy.sig], findings: findingsList, queries,
        failures: [sig], lastStrategy: strategy.name, attempt: true,
        completedSteps: last && last.completedSteps ? last.completedSteps : [],
      });
      checkpointSaved = checkpoint.checkpointSaved === true;
      if (!checkpointSaved) rawLog(`checkpoint save failed: ${checkpoint.checkpointError || "unknown"}`);
    } catch { checkpointSaved = false; }
    // Checkpoint resume across calls: strategies already tried
    // in an earlier run are skipped via alreadyTried above.
    // New failure shape mid-recovery: one more backend search
    // with the new error before the next varied attempt.
    // New failure shape OR methods running low: search again
    // with the new error and append any NEW method as its own
    // strategy — only ask the user after safe options exhaust.
    if (typeof search === "function" && strategies.length < MAX_RECOVERY_STRATEGIES) {
      const before = findingsList.length;
      await searchMore(last);
      findingsList.slice(before).forEach((f, j) =>
        addStrategy(`searched-fix-${before + j + 1}`, f));
      if (hint) for (const s of strategies.slice(i + 1))
        if (!s.hint && s.name !== "candidate") s.hint = hint;
    }
  }

  try {
    checkpoint = checkpointStore.save(request, plan, {
      findings: findingsList, queries, exhausted: true,
      failures: [String(last && last.message || "")],
    });
    checkpointSaved = checkpoint.checkpointSaved === true;
    if (!checkpointSaved) rawLog(`checkpoint save failed: ${checkpoint.checkpointError || "unknown"}`);
  } catch { checkpointSaved = false; }
  if (checkpointSaved) say("checkpoint");
  rawLog(`recovery exhausted safe strategies key=${key} tried=${checkpoint ? (checkpoint.tried || []).length : 0} checkpointSaved=${checkpointSaved}`);
  return {
    result: { ok: false, askUser: true, checkpointSaved,
      checkpoint: checkpointSaved && checkpoint
        ? { tried: checkpoint.tried, lastStrategy: checkpoint.lastStrategy,
            attempts: checkpoint.attempts, exhausted: checkpoint.exhausted }
        : null,
      message: plainProgress(checkpointSaved ? "giveup" : "giveupNoCheckpoint", urdu),
      verification: { verified: false, evidence: checkpointSaved
        ? "all safe recovery strategies exhausted; checkpoint saved for resume; raw error logged, not shown"
        : "all safe recovery strategies exhausted; checkpoint could NOT be saved, resume may restart; raw error logged, not shown" } },
    recovered: false, exhausted: true, checkpointSaved, checkpoint, progress,
  };
}


/** Is this unknown plan a TASK (search hidden, learn, perform)
 *  or a question/conversation (answer only)? The old server
 *  gate allowed only check/open/run/karo... verbs, so most
 *  unknown tasks ("make my PC faster", "clean my downloads",
 *  "how to turn off bluetooth") never searched at all and
 *  fell through to a web answer that only TOLD, never did. */
function isUnknownTaskRequest(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return false;
  if (/^(hi|hello|hey|salam|assalam|thanks|thank you|shukriya|bye|ok|okay|yes|no|haan|nahi)\b/.test(t)) return false;
  if (/what'?s my name|what is my name|how are you|how'?s it going|mera naam/.test(t)) return false;
  // Entertainment/knowledge asks are conversation, never a
  // PC task to search-learn-perform (out-of-box 2026-12-18:
  // "tell me a joke" and "how do I make biryani" passed the
  // gate on tell/make alone).
  if (/\b(joke|story|poem|song|shayari|kahani)\b/.test(t)
      && !/\b(pc|computer|windows|file|folder|download|save|write|type|notepad)\b/.test(t))
    return false;
  const techObject = /\b(pc|computer|laptop|windows|chrome|browser|app|apps|program|software|settings|bluetooth|wifi|wi-fi|internet|disk|drive|storage|file|files|folder|download|downloads|printer|screen|monitor|display|keyboard|mouse|camera|webcam|microphone|mic|speaker|headphones|battery|usb|pdf|photo|photos|email|taskbar|startup|usb drive)\b/.test(t);
  // How-to + a tech action/object = a task to perform, not
  // just explain. A food/life how-to with no tech object is
  // a question to answer, not a task to perform on the PC.
  if (/^how (to|do i|can i)\b/.test(t)) {
    if (techObject) return true;
    if (/\b(turn|switch|enable|disable|check|free|speed|fix|update|uninstall|install)\b/.test(t)
        && !/\b(cook|bake|make|prepare)\b/.test(t)) return true;
    return false;
  }
  if (/^(what|who|why|when|where|which|kya|kaun|kyun|kab|kahan)\b/.test(t)) return false;
  // Problem statements are tasks even with no command verb:
  // "the screen keeps flickering, sort it out", "the taskbar
  // disappeared, bring it back", "my camera is not working",
  // "the PDF is too big for email", "she cannot read the
  // small text" (out-of-box 2026-12-18 — all missed before,
  // so no hidden search, no learning, no attempt).
  if (/\b(not working|isn'?t working|stopped working|not detected|disappeared|flickering|keeps? (disconnecting|dropping|crashing|freezing|restarting)|double clicks? by itself|sort it out|bring it back|get it working|make it work|speed that up|too big for|too small to|cannot read|can'?t read|sounds muffled|fan is (very )?loud|clock .*always wrong|help (her|him|me|us))\b/.test(t))
    return true;
  if (/\b(check|find|show|list|open|close|run|start|stop|turn|switch|enable|disable|clean|clear|free|fix|repair|update|upgrade|change|set|make|speed|remove|delete|move|copy|rename|compress|convert|download|install|uninstall|print|scan|search|look|batao|dikhao|kholo|chalao|karo|dhundo|lagao|band|theek)\b/.test(t))
    return true;
  // "tell me ..." only earns a task search with a tech object.
  if (/\btell\b/.test(t) && techObject) return true;
  // PC-object ask with no verb we know still earns a search.
  return /\b(my pc|mera pc|my computer|windows|chrome|downloads folder|startup|bluetooth|wifi|wi-fi|battery|disk space|duplicate files)\b/.test(t);
}

/** Unknown task: backend search first (how to/what is/who is),
 *  then attempt with the information found. */
async function learnUnknown(opts) {
  const { request, search, attempt, onProgress, log } = opts;
  const urdu = false;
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
  const checkpointStore = opts.checkpointStore || recoveryCheckpoint.createStore(
    opts.checkpointFile === null ? { file: null, memory: opts.checkpointMemory || {} }
      : opts.checkpointFile ? { file: opts.checkpointFile } : {});
  let checkpoint = null;
  try { checkpoint = checkpointStore.get(request, plan); } catch {}
  const alreadyTried = new Set((checkpoint ? checkpoint.tried || [] : []).map(redactCp));
  let checkpointSaved = false;
  const queries = [...(checkpoint ? checkpoint.queries || [] : [])];
  const seenQueries = new Set(queries.map(redactCp));
  const findingsList = [...(checkpoint ? checkpoint.findings || [] : [])];
  if (typeof search === "function") {
    for (const q of buildSearchQueries(request, { kind: "unknown" }, null)) {
      if (seenQueries.has(redactCp(q))) continue;
      seenQueries.add(redactCp(q));
      queries.push(q);
      try {
        const found = usefulAnswer(await search(q));
        rawLog(`learnUnknown q="${q}" useful=${!!found}`);
        if (found && !findingsList.some((f) => redactCp(f) === redactCp(found))) findingsList.push(found);
        if (findingsList.length >= 4) break;
      } catch { /* next query: one dead search never ends learning */ }
    }
  }
  // Every distinct method gets its own attempt, then varied
  // routes; only exhausting all of them may ask the user.
  const attempts = [];
  findingsList.forEach((f, i) => attempts.push({ name: i ? `unknown-learned-${i + 1}` : "unknown-learned", hint: f }));
  if (!attempts.length) attempts.push({ name: "unknown-learned", hint: "" });
  attempts.push({ name: "observe-replan", hint: findingsList[0] || "" });
  attempts.push({ name: "official-route", hint: findingsList[0] || "" });
  let result = null; let hint = "";
  const seenHints = new Set();
  for (const a of attempts.slice(0, MAX_RECOVERY_STRATEGIES)) {
    const sig = `${a.name}:${String(a.hint || "").slice(0, 160)}`;
    if (alreadyTried.has(redactCp(sig))) continue;
    // Same hint under a new strategy name performs the same
    // plan again — panels repeat, nothing new is learned.
    const hintKey = redactCp(String(a.hint || "").slice(0, 200));
    if (hintKey && seenHints.has(hintKey)) continue;
    seenHints.add(hintKey);
    hint = a.hint;
    try {
      result = await attempt(a.name, a.hint,
        { diagnosis: { cause: "unknown-task", kind: "unknown" }, queries,
          findings: findingsList.join("\n"), findingsList, checkpoint });
    } catch (e) { result = { ok: false, message: String(e.message || e) }; }
    if (verifiedOk(result)) break;
    if (isHardStop(result, plan)) return result;
    try {
      checkpoint = checkpointStore.save(request, plan, {
        tried: [sig], findings: findingsList, queries, attempt: true,
        failures: [String(result && result.message || "")], lastStrategy: a.name });
      checkpointSaved = checkpoint.checkpointSaved === true;
      if (!checkpointSaved) rawLog(`checkpoint save failed: ${checkpoint.checkpointError || "unknown"}`);
    } catch { checkpointSaved = false; }
    // A new failure shape earns a fresh backend search.
    if (typeof search === "function" && result && result.message) {
      for (const q of buildSearchQueries(request, plan, result)) {
        if (seenQueries.has(redactCp(q))) continue;
        seenQueries.add(redactCp(q));
        queries.push(q);
        try {
          const found = usefulAnswer(await search(q));
          if (found && !findingsList.some((f) => redactCp(f) === redactCp(found))) {
            findingsList.push(found);
            attempts.push({ name: `unknown-learned-${findingsList.length}`, hint: found });
          }
        } catch {}
      }
    }
  }
  if (!verifiedOk(result)) {
    try {
      checkpoint = checkpointStore.save(request, plan, {
        findings: findingsList, queries, exhausted: true,
        failures: [String((result && result.message) || "")] });
      checkpointSaved = checkpoint.checkpointSaved === true;
      if (!checkpointSaved) rawLog(`checkpoint save failed: ${checkpoint.checkpointError || "unknown"}`);
    } catch { checkpointSaved = false; }
  }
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
  if (verifiedOk(result)) { try { checkpointStore.clear(request, plan); } catch {} }
  return result && typeof result === "object"
    ? { ...result, learnedMethod: hint || "", learnedSaved,
        ...(verifiedOk(result) ? {} : { askUser: true, checkpointSaved,
          checkpoint: checkpointSaved ? checkpoint : null }) }
    : result;
}

module.exports = { recover, learnUnknown, isHardStop, plainProgress, problemKey,
  diagnose, buildSearchQueries, sanitiseForSearch, verifiedOk, learnedSolutions,
  planWithLearnedMethod, lookupBeforeTask, recordLearnedOutcome, searchTerms, isUnknownTaskRequest,
  MAX_RECOVERY_STRATEGIES, recoveryCheckpoint };
