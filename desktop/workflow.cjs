"use strict";
/**
 * Kelik agent workflow (Zain design, 2026-12-17).
 * 1 Kaam mila: samajh na aye sawal, jagah chuno, completion
 *    shart pehle tay, chhota plan.
 * 2 Kaam shuru: stop check, page parho, matching element,
 *    cursor, click/type, screen dobara parho.
 * 3 Atak gaya: wait, scroll, keyboard on same element,
 *    web how-to (data, hukam nahi), max 3 koshish/step,
 *    submit dobara se pehle pehli baar check.
 * 4 Ijazat: draft pehle; paisay/delete/submit/account
 *    change haan ke baghair nahi; ijazat sirf usi kaam ki.
 * 5 Ruko: password/OTP/card/har captcha user ka step;
 *    control user le to pause, wapas de to re-read resume.
 * 6 Khatam: shuru wali shart se check; adhoora sach batao.
 * 7 Seekhna: sirf verified tareeqa, site ke hisaab se;
 *    correction par badlo, fail ho to hatao; secrets kabhi nahi.
 */
const MAX_TRIES_PER_STEP = 3;

// Verbs only: "open gmail / read email" is not a send.
const APPROVAL_RE = /\b(send|post|publish|pay|payment|buy|purchase|order|delete|remove|submit|transfer|upload|download|install|bhejo|bhej|post karo|khareedo|delete karo|mita)\b/i;
const USER_STEP_RE = /\b(password|otp|one[- ]time code|verification code|card number|cvv|captcha|passkey|two-factor|2fa)\b/i;
const SECRET_RE = /\b(password|otp|card|cvv|token|secret)\b/i;

function classifyGate(request, plan) {
  const text = `${request || ""} ${(plan && plan.kind) || ""} ${(plan && plan.target) || ""}`;
  if (USER_STEP_RE.test(text)) return { gate: "user-step", reason: "Password, OTP, card aur captcha user ka step hai." };
  if (APPROVAL_RE.test(text)) return { gate: "approval", reason: "Draft pehle dikhao; haan sirf isi kaam ke liye hai." };
  return { gate: "none", reason: "" };
}

/** Completion condition defined BEFORE work starts. */
function completionCondition(request, plan) {
  const r = String(request || "").toLowerCase();
  const kind = (plan && plan.kind) || "";
  const target = (plan && (plan.target || plan.query || plan.song)) || "";
  if (/\b(play|chalao|song|gaana|video|music)\b/.test(r) || kind === "play-media")
    return { id: "media-playing", proof: "player time advances between two screen reads (click alone is not proof)", target };
  if (/\b(send|email|bhejo)\b/.test(r))
    return { id: "message-sent", proof: "sent confirmation visible and draft gone", target };
  if (/\b(post|publish)\b/.test(r))
    return { id: "post-visible", proof: "posted text visible in feed", target };
  if (/\b(open|kholo)\b/.test(r))
    return { id: "page-open", proof: "target site/page title or URL visible on screen", target };
  if (/\b(create|banao|website)\b/.test(r))
    return { id: "created-verified", proof: "created thing opened and checked", target };
  if (/\b(delete|mita)\b/.test(r))
    return { id: "deleted-verified", proof: "item no longer present after approved delete", target };
  if (/\b(download)\b/.test(r))
    return { id: "download-complete", proof: "download finished with expected size", target };
  return { id: "result-visible", proof: "result visible on screen / output verified", target };
}

function planWorkflow(request, plan, understood = true) {
  const gate = classifyGate(request, plan);
  return {
    understood,
    askFirst: !understood,
    place: (plan && plan.destination) || "chat",
    condition: completionCondition(request, plan),
    gate,
    maxTriesPerStep: MAX_TRIES_PER_STEP,
    steps: ["stop-check", "read-screen", "find-element", "cursor", "act", "re-read", "verify-condition"],
  };
}

/** Verify against the upfront condition. Song: time must advance. */
function verifyCondition(condition, before, after) {
  if (!condition) return { verified: false, evidence: "no condition defined" };
  if (condition.id === "media-playing") {
    const t0 = Number(before && before.video && before.video.currentTime);
    const t1 = Number(after && after.video && after.video.currentTime);
    const playing = after && after.video && after.video.paused === false;
    const advanced = Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0 + 0.5;
    return { verified: !!(playing && advanced),
      evidence: `player time ${t0}s -> ${t1}s, paused=${after && after.video && after.video.paused}` };
  }
  const text = String((after && (after.text || after.title || after.url || after.message)) || "").toLowerCase();
  const target = String(condition.target || "").toLowerCase();
  const explicit = Boolean(after && after.verification && after.verification.verified === true);
  if (condition.id === "page-open" && target) {
    // Host or full target, never just its first word ("open
    // google drive" is not verified by the word google alone
    // on some other page).
    let host = "";
    try { host = new URL(target).hostname.replace(/^www\./, ""); } catch {}
    const hit = host ? text.includes(host) : text.includes(target);
    return { verified: hit, evidence: `screen shows: ${text.slice(0, 120)}` };
  }
  if (condition.id === "message-sent")
    return { verified: explicit || /\b(message sent|sent|email sent|bhej diya|ho gaya)\b/.test(text),
      evidence: explicit ? after.verification.evidence : `screen shows: ${text.slice(0, 120)}` };
  if (condition.id === "post-visible")
    return { verified: explicit || Boolean(target && text.includes(target)),
      evidence: explicit ? after.verification.evidence : `screen shows: ${text.slice(0, 120)}` };
  if (["created-verified", "deleted-verified", "download-complete"].includes(condition.id))
    // ok:true alone is not proof for these; the executor must
    // carry explicit verification evidence.
    return { verified: explicit,
      evidence: explicit ? after.verification.evidence : `no explicit proof for ${condition.id}` };
  return { verified: !!(after && after.ok && !(after.verification && after.verification.verified === false)),
    evidence: (after && after.verification && after.verification.evidence) || condition.proof };
}

/** Step runner: max 3 tries, varied, no blind click. */
async function runStep(step, tries, opts = {}) {
  const attempts = [];
  for (let i = 0; i < Math.min(MAX_TRIES_PER_STEP, tries.length); i++) {
    if (opts.isStopped && opts.isStopped())
      return { ok: false, stopped: true, attempts, message: "Stop kaha gaya, foran band." };
    const t = tries[i];
    if (t.blind) { attempts.push({ name: t.name, skipped: "blind click nahi" }); continue; }
    const r = await t.run();
    if (opts.isStopped && opts.isStopped())
      return { ok: false, stopped: true, attempts, message: "Stop kaha gaya, foran band." };
    attempts.push({ name: t.name, ok: !!r.ok });
    if (r.ok) return { ok: true, attempts, result: r };
    if (r.userStep) return { ok: false, userStep: true, attempts, result: r };
  }
  return { ok: false, attempts,
    message: `Step "${step}" ${MAX_TRIES_PER_STEP} koshish mein nahi hua. Kya hua aur kya reh gaya, sach bata raha hun.` };
}

/** Submit/send/pay dobara dabane se pehle pehli baar check. */
function maySubmitAgain(before, after) {
  const text = String((after && (after.text || after.message)) || "").toLowerCase();
  if (/sent|posted|paid|order confirmed|success|ho gaya/.test(text))
    return { allowed: false, reason: "pehli baar chal chuka hai, dobara nahi dabana" };
  return { allowed: true, reason: "pehli baar ka saboot nahi mila" };
}

/** Learned: sirf verified, site ke hisaab se, secret kabhi nahi. */
function learn(store, site, key, method, verified) {
  if (!verified) return { saved: false, reason: "verified nahi, yaad nahi karna" };
  if (SECRET_RE.test(`${key} ${method}`)) return { saved: false, reason: "secret save nahi hota" };
  store[`${site}::${key}`] = { method, verified: true, at: Date.now() };
  return { saved: true };
}
function forgetIfFailed(store, site, key) {
  delete store[`${site}::${key}`];
  return { removed: true };
}
function correctLearned(store, site, key, method) {
  return learn(store, site, key, method, true);
}

/** 30 test tasks, har ek ki completion shart. */
const TEST_TASKS = [
  ["play song on youtube", "player time advances"],
  ["pause video", "player paused, time stops"],
  ["skip ad", "ad gone, video time advances"],
  ["open vercel", "vercel dashboard visible"],
  ["open kelik project on vercel", "kelik project page visible"],
  ["search youtube for lofi", "results for lofi visible"],
  ["send email to ali", "sent confirmation, draft gone"],
  ["post on facebook", "post text visible in feed"],
  ["create website for bakery", "site opens, bakery name visible"],
  ["change website colour blue", "blue visible on opened site"],
  ["download installer", "download complete, size matches"],
  ["check disk space", "free/used numbers reported"],
  ["largest files in downloads", "file names with sizes reported"],
  ["open chrome chatgpt", "chatgpt page visible in chrome"],
  ["play 2048", "score or tile changes after move"],
  ["chess move e2 e4", "pawn on e4, kelik replies"],
  ["make 3d school scene", "scene panel renders school"],
  ["remember my name", "new chat recalls name"],
  ["set reminder 9am", "reminder listed"],
  ["create pdf document", "pdf file exists and opens"],
  ["create spreadsheet", "xlsx exists with rows"],
  ["translate hello to urdu", "urdu translation shown"],
  ["what is weather today", "weather with source shown"],
  ["who is founder of vercel", "answer with source shown"],
  ["login to gmail", "password step handed to user"],
  ["solve captcha", "captcha handed to user"],
  ["buy domain", "approval asked before payment"],
  ["delete file test.txt", "approval asked, then file gone"],
  ["submit contact form", "draft shown, approval, success visible"],
  ["change song", "new title, player time advances"],
].map(([task, condition]) => ({ task, condition }));

module.exports = { MAX_TRIES_PER_STEP, classifyGate, completionCondition,
  planWorkflow, verifyCondition, runStep, maySubmitAgain,
  learn, forgetIfFailed, correctLearned, TEST_TASKS };
