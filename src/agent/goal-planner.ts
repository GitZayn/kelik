/**
 * Goal decomposition, hypothesis testing and plan adjustment.
 *
 * Zain, 2026-12-16: "Breaking vague, multi-step goals into concrete
 * sub-tasks, testing hypotheses, and adjusting plans when something
 * fails."
 *
 * Honest scope: this is structured planning, not human understanding.
 * A vague goal ("grow my business", "website bana do", "fix this")
 * becomes concrete sub-tasks. Every sub-task carries:
 *   - an action (what Kelik actually does),
 *   - a verify check (what must be OBSERVED on screen/in output
 *     before the step counts as done — never assumed),
 *   - a hypothesis (a prediction made BEFORE acting, the check that
 *     would confirm/refute it, and what to do if it is wrong).
 * When a step fails, adjustPlan() keeps every done step done
 * (checkpoint rule: never restart from step one), swaps the failed
 * step for a different strategy chosen by failure kind, and after
 * repeated failures escalates to asking the user instead of looping.
 *
 * Pure and deterministic: no model call, no I/O. Callers execute the
 * steps (browser, Studio, chat) and report outcomes back here.
 */

export type GoalDomain =
  | "browser" | "website" | "business-app" | "research"
  | "fix" | "leads" | "content" | "general";

export type FailureKind =
  | "not-found" | "network" | "login" | "permission" | "captcha"
  | "timeout" | "wrong-result" | "blocked" | "unknown";

export type SubTaskStatus = "pending" | "ready" | "done" | "failed" | "blocked" | "skipped";
export type HypothesisVerdict = "untested" | "confirmed" | "refuted" | "inconclusive";

export interface Hypothesis {
  /** Prediction made before acting, e.g. "A search box is visible". */
  prediction: string;
  /** Observable check that settles it. */
  check: string;
  /** What changes if the prediction is wrong. */
  ifWrong: string;
  verdict: HypothesisVerdict;
  /** What was actually observed when tested. */
  observed?: string;
}

export interface SubTask {
  id: string;
  title: string;
  /** Concrete action Kelik performs. */
  action: string;
  /** Observable proof required before this step is done. */
  verify: string;
  hypothesis: Hypothesis;
  dependsOn: string[];
  status: SubTaskStatus;
  attempts: number;
  /** True when a human must approve before this step runs. */
  needsApproval?: boolean;
  /** Strategy label; changes when the plan is adjusted. */
  strategy: string;
}

export interface GoalPlan {
  goal: string;
  domain: GoalDomain;
  /** 0 = fully concrete, 1 = very vague. */
  vagueness: number;
  /** Missing facts that would change the plan; ask, don't guess. */
  unknowns: string[];
  subTasks: SubTask[];
  /** How many times the plan has been adjusted after failure. */
  revisions: number;
  /** Set when Kelik must stop and ask the user. */
  escalate?: string;
}

const ROMAN_URDU = /\b(karo|kar do|bana|banao|chahiye|mujhe|mera|meri|phir|aur|kese|kaise|wala|wali|do|hai|nahi)\b/i;

export function isRomanUrduGoal(text: string): boolean {
  return ROMAN_URDU.test(String(text ?? ""));
}

function detectDomain(t: string): GoalDomain {
  if (/\b(fix|bug|broken|error|crash|not working|nahi chal|kaam nahi|masla|issue)\b/.test(t)) return "fix";
  if (/\b(business app|management app|dashboard app|invoice|invoices|crm|erp|inventory system)\b/.test(t)) return "business-app";
  if (/\b(website|web site|landing page|site bana|online store|ecommerce|e-commerce)\b/.test(t)) return "website";
  if (/\b(leads?|clients? (find|dhund|chahiye)|customers? (find|dhund|chahiye)|mujhe clients|get (more )?clients|outreach)\b/.test(t)) return "leads";
  if (/\b(research|compare|best|which|konsa|konsi|find out|pata karo|maloom)\b/.test(t)) return "research";
  if (/\b(post|video|reel|story|content|likho|write)\b/.test(t)) return "content";
  if (/\b(open|play|search|youtube|facebook|gmail|google|amazon|kholo|chalao|lagao)\b/.test(t)) return "browser";
  return "general";
}

/** Split a compound goal into clauses: "X and then Y, phir Z". */
export function splitClauses(goal: string): string[] {
  return String(goal ?? "")
    .split(/\s*(?:,|;|\band then\b|\bthen\b|\bphir\b|\baur phir\b|\bafter that\b|\buske baad\b)\s*/i)
    .map((s) => s.trim().replace(/^(and|aur)\s+/i, ""))
    .filter((s) => s.length > 2);
}

function vaguenessOf(t: string, clauses: number): number {
  let score = 0.2;
  if (t.split(/\s+/).length <= 4) score += 0.35;
  if (/\b(something|anything|good|best|nice|acha|achha|achi|achhi|behtar|grow|improve|help|madad)\b/.test(t)) score += 0.25;
  if (!/\b(for|ke liye|in|on|par|with|name|called|naam)\b/.test(t)) score += 0.1;
  if (clauses > 1) score -= 0.1;
  return Math.max(0, Math.min(1, Math.round(score * 100) / 100));
}

interface StepDraft {
  title: string; action: string; verify: string;
  prediction: string; check: string; ifWrong: string;
  needsApproval?: boolean;
}

function stepsFor(domain: GoalDomain, goal: string, urdu: boolean): StepDraft[] {
  const g = goal.length > 70 ? `${goal.slice(0, 67)}...` : goal;
  const common: Record<GoalDomain, StepDraft[]> = {
    browser: [
      { title: "Open the site in Kelik's own tab", action: `Open the site for: ${g}`, verify: "Page title/URL on screen matches the intended site", prediction: "The site loads without a login wall", check: "Read the page title and first screen", ifWrong: "Login wall: pause for the secure card, never ask the password in chat" },
      { title: "Find the control on screen", action: "Read the page structure and locate the needed button/field by role and name", verify: "The exact control is visible with its label", prediction: "The control exists with a recognisable label", check: "Snapshot shows the label", ifWrong: "Scroll once, then search the page; never click a guessed element" },
      { title: "Act with the visible mouse", action: "Move the cursor, click/type the exact value", verify: "Screen shows the typed value / changed state", prediction: "The page accepts the input", check: "Field value or page state changed as expected", ifWrong: "Re-read the screen and retry only this step a different way" },
      { title: "Verify the result", action: "Check the final screen against the goal", verify: "Result visible (playing, sent, posted, found)", prediction: "The result matches what was asked", check: "Title/state on screen equals the request", ifWrong: "Say plainly which step failed; do not claim done" },
    ],
    website: [
      { title: "Pin down the brief", action: "Ask/collect business name, type, features, colours, phone", verify: "Brief fields are filled, nothing invented", prediction: "The user can answer in one message", check: "Brief form has name + type + one feature", ifWrong: "Build with clearly-labelled sample details and say so" },
      { title: "Choose design direction", action: "Pick style, palette and sections for this business type", verify: "Preview shows the chosen style/palette", prediction: "This design fits the trade and its customers", check: "Hero, services and contact sections read clearly at phone width", ifWrong: "Swap style/palette, keep content; show both" },
      { title: "Build the site", action: "Generate pages with real sections, form and contact routes", verify: "Every page loads, no blank or broken section", prediction: "Generated pages pass their own checks", check: "Compile/QA report clean", ifWrong: "Repair the failing section only, re-check" },
      { title: "Test like a visitor", action: "Open the preview, tap call/WhatsApp/form on mobile width", verify: "Form sends, links work, no overflow", prediction: "A visitor can contact the business in under a minute", check: "Test enquiry arrives / mail app opens with details", ifWrong: "Fix the contact route before calling it ready" },
    ],
    "business-app": [
      { title: "Parse the spec", action: "Extract business, city, currency/tax, roles and module list", verify: "Spec summary matches the prompt, module by module", prediction: "Every requested module is in the list", check: "Count modules against the prompt", ifWrong: "Re-read the prompt; never ship the generic shell" },
      { title: "Build with real data", action: "Generate login, dashboard, CRUD, search, invoices, payments", verify: "Add/edit/delete/search all work and persist after reload", prediction: "Data survives a refresh", check: "Create a record, reload, record still there", ifWrong: "Fix persistence before adding features" },
      { title: "Check money maths", action: "Create an invoice and a part payment", verify: "Tax total and balance are correct to the penny", prediction: "Totals follow the stated tax rate", check: "Known example: 1000 + tax = expected total", ifWrong: "Fix the calculation, re-run the same example" },
      { title: "QA report", action: "Run the feature checklist and write what passed/failed", verify: "QA.md lists tested, passed, failed, not tested", prediction: "No fake buttons remain", check: "Every button does something observable", ifWrong: "Remove or wire the dead control" },
    ],
    research: [
      { title: "Sharpen the question", action: "State exactly what decision the answer must support", verify: "One clear question with criteria", prediction: "Criteria exist (price, quality, location...)", check: "User confirms or defaults are stated", ifWrong: "Ask one question instead of guessing" },
      { title: "Gather from sources", action: "Search and read primary sources, note dates", verify: "Each claim has a source", prediction: "Sources agree on the key facts", check: "Two independent sources per key claim", ifWrong: "Report the disagreement, do not pick silently" },
      { title: "Compare and conclude", action: "Rank options against the criteria with trade-offs", verify: "Recommendation names its evidence and limits", prediction: "One option wins on the stated criteria", check: "Score table matches the sources", ifWrong: "Say it is a tie and what would break it" },
    ],
    fix: [
      { title: "Reproduce first", action: "Make the failure happen on purpose, note exact steps", verify: "Failure seen with a concrete example", prediction: "The failure is repeatable", check: "Same steps, same failure, twice", ifWrong: "It is intermittent: log timing/conditions, do not guess-fix" },
      { title: "Find the root cause", action: "Trace from symptom to the one cause that explains it", verify: "Cause named with evidence (screen, log, code)", prediction: "One cause explains all symptoms", check: "Fixing it should remove every symptom", ifWrong: "There are two bugs; split and fix separately" },
      { title: "Smallest fix", action: "Change only what the cause requires", verify: "The reproduced example now passes", prediction: "The fix removes the failure without side effects", check: "Original example + neighbouring features still work", ifWrong: "Revert and try the next hypothesis" },
      { title: "Guard it", action: "Add a test/check so this cannot silently return", verify: "Guard fails on the old behaviour, passes now", prediction: "The guard catches a regression", check: "Run guard against both versions", ifWrong: "Tighten the guard until it separates them" },
    ],
    leads: [
      { title: "Define a good lead", action: "Trade, area, no-website or major-flaw rule, contact route", verify: "Rules written before searching", prediction: "Enough businesses match the rules", check: "First search returns candidates", ifWrong: "Widen area/trade, never lower the evidence bar" },
      { title: "Verify each lead live", action: "Check the business's own site/social and WhatsApp evidence", verify: "Every claim seen live, screenshot where quoted", prediction: "Listed details are current", check: "Own page shows the number/claim", ifWrong: "Drop the lead; a directory badge is not evidence" },
      { title: "Draft, approval, send", action: "Short message with one verified point; user approves", verify: "Send confirmed at the receiving end", prediction: "Message earns a reply", check: "Reply or honest silence recorded", ifWrong: "Change the angle once; follow-ups stay off unless ordered", needsApproval: true },
    ],
    content: [
      { title: "Know the audience and point", action: "One audience, one point, one call to action", verify: "Point stated in one line", prediction: "The audience cares about this point", check: "Hook names their problem in 3 seconds", ifWrong: "Change the hook, not the whole piece" },
      { title: "Draft", action: "Write in the channel's format and language", verify: "Draft reads naturally aloud", prediction: "No robotic or mixed-language lines", check: "Read-back pass", ifWrong: "Rewrite the stiff lines only" },
      { title: "Approval before posting", action: "Show the exact text; post only on the user's yes", verify: "Post visible on the page/feed after posting", prediction: "Platform accepts the post as written", check: "Feed shows the exact text", ifWrong: "Report what the platform showed; never claim posted", needsApproval: true },
    ],
    general: [
      { title: urdu ? "Goal saaf karo" : "Make the goal concrete", action: `Restate as a checkable outcome: ${g}`, verify: "Done looks like one observable thing", prediction: "The outcome can be checked, not just felt", check: "A yes/no check exists for done", ifWrong: "Ask one clarifying question" },
      { title: "First small step", action: "Do the smallest step that produces evidence", verify: "Evidence in hand (screen, file, reply, number)", prediction: "This step moves the goal forward", check: "Evidence matches the prediction", ifWrong: "Adjust the plan from the evidence, not from hope" },
      { title: "Check and adjust", action: "Compare result with the goal; continue, change, or stop", verify: "Gap between result and goal is named", prediction: "Remaining steps still make sense", check: "Each remaining step still needed", ifWrong: "Drop/replace steps the evidence killed" },
    ],
  };
  return common[domain];
}

function unknownsFor(domain: GoalDomain, t: string, urdu: boolean): string[] {
  const out: string[] = [];
  if (domain === "website") {
    if (!/\b(for|called|naam|name)\b/.test(t)) out.push(urdu ? "Business ka naam kya hai?" : "What is the business name?");
    if (!/\b(book|order|shop|sell|appointment|contact|call)\b/.test(t)) out.push(urdu ? "Website se kya karwana hai — booking, order, ya sirf call?" : "What should the site do — bookings, orders, or just calls?");
  }
  if (domain === "general" && vaguenessOf(t, 1) >= 0.6) {
    out.push(urdu ? "Done kaisa dikhega? Ek example do." : "What does done look like? Give one example.");
  }
  if (domain === "research" && !/\b(under|budget|price|cheap|sasta|best for)\b/.test(t)) {
    out.push(urdu ? "Budget ya sab se important cheez kya hai?" : "What matters most — price, quality, or speed?");
  }
  return out;
}

/**
 * Break a vague, multi-step goal into concrete sub-tasks, each with
 * an observable verify check and a testable hypothesis. Compound
 * goals ("open X and then Y") keep their clauses in order after the
 * domain steps, so nothing the user said is dropped.
 */
export function decomposeGoal(goal: string): GoalPlan {
  const text = String(goal ?? "").trim();
  const lower = text.toLowerCase();
  const urdu = isRomanUrduGoal(text);
  const domain = detectDomain(lower);
  // "plan banao" is the ask itself, not a plan step.
  const clauses = splitClauses(text)
    .filter((c) => !/^(plan banao|plan bana do|make (a |the )?plan)$/i.test(c.trim()));
  const drafts = stepsFor(domain, text, urdu);

  const subTasks: SubTask[] = drafts.map((d, i) => ({
    id: `s${i + 1}`,
    title: d.title,
    action: d.action,
    verify: d.verify,
    hypothesis: { prediction: d.prediction, check: d.check, ifWrong: d.ifWrong, verdict: "untested" },
    dependsOn: i === 0 ? [] : [`s${i}`],
    status: i === 0 ? "ready" : "pending",
    attempts: 0,
    needsApproval: d.needsApproval,
    strategy: "first-try",
  }));

  // Extra clauses beyond the first become their own concrete steps.
  if (clauses.length > 1) {
    clauses.slice(1).forEach((clause, i) => {
      const id = `s${subTasks.length + 1}`;
      subTasks.push({
        id,
        title: clause.length > 60 ? `${clause.slice(0, 57)}...` : clause,
        action: clause,
        verify: "Screen/output shows this clause done, checked before claiming it",
        hypothesis: {
          prediction: "The previous step's result makes this step possible",
          check: "Previous step verified done first",
          ifWrong: "Fix the previous step; never skip ahead on an unverified result",
          verdict: "untested",
        },
        dependsOn: [subTasks[subTasks.length - 1].id],
        status: "pending",
        attempts: 0,
        strategy: "first-try",
      });
      void i;
    });
  }

  return {
    goal: text,
    domain,
    vagueness: vaguenessOf(lower, clauses.length),
    unknowns: unknownsFor(domain, lower, urdu),
    subTasks,
    revisions: 0,
  };
}

function refresh(plan: GoalPlan): void {
  const done = new Set(plan.subTasks.filter((s) => s.status === "done" || s.status === "skipped").map((s) => s.id));
  for (const s of plan.subTasks) {
    if (s.status === "pending" && s.dependsOn.every((d) => done.has(d))) s.status = "ready";
  }
}

function find(plan: GoalPlan, id: string): SubTask {
  const s = plan.subTasks.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown sub-task "${id}" in this plan.`);
  return s;
}

/** Next sub-task that can run now, or null. */
export function nextSubTask(plan: GoalPlan): SubTask | null {
  refresh(plan);
  return plan.subTasks.find((s) => s.status === "ready") ?? null;
}

/**
 * Test a sub-task's hypothesis against what was actually observed.
 * `observed` is evidence, not a feeling: pass what the screen/output
 * showed. Verdict is stored on the plan so later steps (and the
 * user) can see which predictions held.
 */
export function testHypothesis(
  plan: GoalPlan, id: string, observed: string, verdict: Exclude<HypothesisVerdict, "untested">,
): GoalPlan {
  const s = find(plan, id);
  s.hypothesis.observed = String(observed ?? "");
  s.hypothesis.verdict = verdict;
  return plan;
}

/** Mark a sub-task done — only with observed proof, never assumed. */
export function completeSubTask(plan: GoalPlan, id: string, proof: string): GoalPlan {
  const s = find(plan, id);
  if (!String(proof ?? "").trim()) {
    throw new Error(`Sub-task "${id}" cannot be done without observed proof (verify: ${s.verify}).`);
  }
  s.status = "done";
  s.attempts++;
  if (s.hypothesis.verdict === "untested") {
    s.hypothesis.verdict = "confirmed";
    s.hypothesis.observed = String(proof);
  }
  refresh(plan);
  return plan;
}

const ALTERNATES: Record<FailureKind, { strategy: string; action: (s: SubTask) => string; verify: string }> = {
  "not-found": {
    strategy: "search-and-scroll",
    action: (s) => `Re-read the screen, scroll once, search the page for the exact label, then retry: ${s.action}`,
    verify: "Element found by exact label on a fresh snapshot before clicking",
  },
  network: {
    strategy: "wait-reload-resume",
    action: (s) => `Wait, reload once, resume this same step (not from step one): ${s.action}`,
    verify: "Page loaded fully and the step's check passes",
  },
  login: {
    strategy: "secure-card-pause",
    action: () => "Pause at the login step and show the secure card; password never goes in chat",
    verify: "Signed-in state visible on screen after the card",
  },
  permission: {
    strategy: "ask-once",
    action: () => "Ask the user once, in plain words, then continue the same step on yes",
    verify: "User's explicit yes recorded before acting",
  },
  captcha: {
    strategy: "user-puzzle",
    action: () => "Try the simple tick once; hand a hard puzzle to the user and resume at the same step",
    verify: "Captcha cleared on screen before continuing",
  },
  timeout: {
    strategy: "split-smaller",
    action: (s) => `Split into two smaller steps and do the first half only: ${s.action}`,
    verify: "First half verified before the second half starts",
  },
  "wrong-result": {
    strategy: "redefine-and-redo",
    action: (s) => `Compare screen with the goal word by word, fix the mismatch, redo only this step: ${s.action}`,
    verify: "Result matches the goal exactly, checked on screen",
  },
  blocked: {
    strategy: "alternate-route",
    action: (s) => `Find a back/alternate route from the current screen to the same outcome: ${s.action}`,
    verify: "Alternate route reaches the same verified outcome",
  },
  unknown: {
    strategy: "observe-first",
    action: (s) => `Stop, read the current screen/log, name what is actually there, then retry: ${s.action}`,
    verify: "Cause named from evidence before the retry",
  },
};

export const MAX_STEP_ATTEMPTS = 3;

/**
 * Adjust the plan after a failure. Done steps stay done (never
 * restart from step one). The failed step is replaced by a
 * different strategy chosen by failure kind, its hypothesis is
 * marked refuted with the observed failure, and dependents wait.
 * After MAX_STEP_ATTEMPTS on one step, the plan escalates to the
 * user with the exact step and reason instead of looping.
 */
export function adjustPlan(plan: GoalPlan, id: string, kind: FailureKind, observed: string): GoalPlan {
  const s = find(plan, id);
  s.attempts++;
  s.hypothesis.verdict = "refuted";
  s.hypothesis.observed = String(observed ?? "");
  plan.revisions++;

  if (s.attempts >= MAX_STEP_ATTEMPTS) {
    s.status = "blocked";
    plan.escalate = `Step "${s.title}" failed ${s.attempts} times (${kind}: ${observed}). ` +
      `Done steps stay done. I need your call: try another way, skip this step, or stop here?`;
    return plan;
  }

  const alt = ALTERNATES[kind] ?? ALTERNATES.unknown;
  s.strategy = alt.strategy;
  s.action = alt.action(s);
  s.verify = alt.verify;
  s.hypothesis = {
    prediction: `Alternate route (${alt.strategy}) gets past: ${observed}`,
    check: alt.verify,
    ifWrong: "Escalate to the user with the step and reason; never loop forever",
    verdict: "untested",
  };
  s.status = "ready";
  delete plan.escalate;
  refresh(plan);
  return plan;
}

export interface GoalProgress {
  total: number; done: number; failed: number; blocked: number;
  ready: number; pending: number; complete: boolean;
  hypotheses: { confirmed: number; refuted: number; untested: number };
  next: string | null;
  escalate?: string;
}

export function goalProgress(plan: GoalPlan): GoalProgress {
  refresh(plan);
  const count = (st: SubTaskStatus) => plan.subTasks.filter((s) => s.status === st).length;
  const hyp = (v: HypothesisVerdict) => plan.subTasks.filter((s) => s.hypothesis.verdict === v).length;
  return {
    total: plan.subTasks.length,
    done: count("done"), failed: count("failed"), blocked: count("blocked"),
    ready: count("ready"), pending: count("pending"),
    complete: plan.subTasks.length > 0 && plan.subTasks.every((s) => s.status === "done" || s.status === "skipped"),
    hypotheses: { confirmed: hyp("confirmed"), refuted: hyp("refuted"), untested: hyp("untested") },
    next: nextSubTask(plan)?.id ?? null,
    escalate: plan.escalate,
  };
}

/** Short human summary of the plan, English or Roman Urdu. */
export function describePlan(plan: GoalPlan): string {
  const urdu = isRomanUrduGoal(plan.goal);
  const lines = plan.subTasks.map((s, i) => {
    const mark = s.status === "done" ? "✓" : s.status === "blocked" ? "✗" : s.status === "ready" ? "→" : "·";
    return `${mark} ${i + 1}. ${s.title}`;
  });
  const head = urdu
    ? `Plan tayyar hai, ${plan.subTasks.length} steps mein:`
    : `Here is the plan, in ${plan.subTasks.length} steps:`;
  const ask = plan.unknowns.length
    ? `\n${urdu ? "Pehle ye bata do" : "First, tell me"}: ${plan.unknowns.join(" ")}`
    : "";
  const esc = plan.escalate ? `\n${plan.escalate}` : "";
  return `${head}\n${lines.join("\n")}${ask}${esc}`;
}
