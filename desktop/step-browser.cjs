"use strict";
/**
 * Step-by-step browser rule (Zain, 3.20.51):
 *
 * Direct navigation is ONLY for opening the named website
 * (its home page). Every action after that is visible, one
 * step at a time: cursor glides to the control, click, type
 * character by character, settle, verify, next step. No
 * direct-URL shortcuts to search results, a video, or a
 * compose window — those URLs may only ever be REACHED by
 * clicking/typing on the page, never navigated to.
 *
 * One engine, two adapters:
 *  - Kelik Browser (desktop/execute.cjs over browserPage)
 *  - the user's Chrome (desktop/extension-bridge.cjs)
 * Adapter contract (all async):
 *  open(url)                    named site home page only
 *  snapshot(taskHint)           unified snapshot (eIDs)
 *  clickElement(id, label)      cursor glide + click by eID
 *  clickLabel(label)            cursor glide + click finder
 *  typeElement(id, text, opts)  cursor glide + click + type
 *                               char-by-char + verify;
 *                               opts.submit: "enter"|"tab"
 *  narrate(text)                short natural narration
 *  askApproval(info) -> bool    draft/submit approval gate
 * Every step is recorded in result.steps with whether the
 * cursor moved and whether the step verified.
 */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** URLs Kelik must never navigate to directly. */
const SHORTCUT_RE = [
  /[?&]search_query=/i,                       // YouTube results
  /youtube\.com\/results\b/i,
  /youtube\.com\/watch\b/i, /youtu\.be\//i,   // a video
  /\/search\?[^#]*\bq=/i,                     // Google/Bing/DDG results
  /(google|bing|duckduckgo|yahoo|ecosia)\.[^/]+\/search\b/i,
  /mail\.google\.com\/[^#]*#.*compose/i,      // Gmail compose
  /[?&]compose=/i, /\/mail\/[^?]*[?&]view=cm\b/i,
  /\/(signup|sign-up|register|registration|emailsignup|r\.php)\b/i,
];
function isShortcutUrl(url) {
  const u = String(url || "");
  return SHORTCUT_RE.some((re) => re.test(u));
}

/**
 * The only direct navigation allowed: the named website's
 * home page. Any deeper path/query/hash (results, watch,
 * compose, signup, an article) is stripped to the origin —
 * Kelik reaches deeper pages by clicking, step by step.
 * Returns null when the input is not a website at all.
 */
function namedSiteUrl(input) {
  let text = String(input || "").trim();
  if (!text || /\s/.test(text)) return null;
  if (!/^https?:\/\//i.test(text)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text)) return null;
    text = `https://${text}`;
  }
  let u;
  try { u = new URL(text); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
  return `${u.protocol}//${u.hostname}/`;
}

/** Pure step plans (narration + order), for tests and prompts. */
function songSteps(song) {
  const q = /\bsong\b/i.test(song) ? song : `${song} song`;
  return [
    { action: "open", url: "https://www.youtube.com/", narration: "Opening YouTube." },
    { action: "snapshot", narration: "Looking at the page." },
    { action: "cursor+click", target: "search box", narration: "Moving to the search bar." },
    { action: "type", target: "search box", text: q, narration: `Typing “${q}”.` },
    { action: "cursor+click", target: "Search button", narration: "Searching." },
    { action: "snapshot", narration: "Checking the results." },
    { action: "cursor+click", target: "best matching video", narration: "Opening the best match." },
    { action: "verify", target: "video playing", narration: "Making sure it's playing." },
  ];
}
function searchSteps(query, siteName = "Google", siteUrl = "https://www.google.com/") {
  return [
    { action: "open", url: siteUrl, narration: `Opening ${siteName}.` },
    { action: "snapshot", narration: "Looking at the page." },
    { action: "cursor+click", target: "search box", narration: "Moving to the search bar." },
    { action: "type", target: "search box", text: query, narration: `Typing “${query}”.` },
    { action: "cursor+click", target: "Search button", narration: "Searching." },
    { action: "verify", target: "results", narration: "Checking the results." },
  ];
}
function gmailSteps(draft = {}) {
  return [
    { action: "open", url: "https://mail.google.com/", narration: "Opening Gmail." },
    { action: "snapshot", narration: "Looking at your inbox." },
    { action: "cursor+click", target: "Compose", narration: "Clicking Compose." },
    { action: "cursor+click", target: "To", narration: "Moving to the To field." },
    { action: "type", target: "To", text: draft.to || "", narration: "Typing the address." },
    { action: "cursor+click", target: "Subject", narration: "Moving to Subject." },
    { action: "type", target: "Subject", text: draft.subject || "", narration: "Typing the subject." },
    { action: "cursor+click", target: "message body", narration: "Moving to the message." },
    { action: "type", target: "message body", text: draft.body || "", narration: "Writing your message." },
    { action: "ask_user", target: "draft approval", narration: "Draft is ready — I won't send until you approve it." },
    { action: "cursor+click", target: "Send", narration: "Sending, as you approved." },
    { action: "verify", target: "sent confirmation", narration: "Checking it sent." },
  ];
}
function subscribeSteps() {
  return [
    { action: "snapshot", narration: "Looking at the page." },
    { action: "cursor+click", target: "Subscribe", narration: "Moving to Subscribe." },
    { action: "verify", target: "subscribed state", narration: "Checking it subscribed." },
  ];
}
function registrationSteps(siteName = "the site", siteUrl = "") {
  return [
    { action: "open", url: siteUrl, narration: `Opening ${siteName}.` },
    { action: "snapshot", narration: "Looking at the page." },
    { action: "cursor+click", target: "Sign up / Register", narration: "Clicking Sign up." },
    { action: "snapshot", narration: "Looking at the form." },
    { action: "type", target: "safe fields", narration: "Filling the details I have, one field at a time." },
    { action: "ask_user", target: "password / code / submit approval", narration: "Password and the final step are yours to approve." },
  ];
}

const norm = (s) => String(s || "").toLowerCase().replace(/[-_]+/g, " ")
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const elName = (e) => norm(e && (e.name ?? e.text));
const isTextbox = (e) => ["textbox", "searchbox", "combobox"].includes(e.role)
  || ["input", "textarea"].includes(e.tag);
const isClickable = (e) => ["button", "link", "menuitem", "tab"].includes(e.role)
  || ["button", "a"].includes(e.tag);

/** Find a snapshot element by name patterns; never a guess. */
function findElement(snap, patterns, opts = {}) {
  const els = (snap && snap.elements) || [];
  let best = null; let bestScore = -1;
  for (const e of els) {
    if (e.state && e.state.disabled) continue;
    if (opts.textbox && !isTextbox(e)) continue;
    if (opts.clickable && !isClickable(e)) continue;
    if (opts.roles && !opts.roles.includes(e.role)) continue;
    const name = elName(e);
    let score = -1;
    for (const p of patterns) {
      if (p instanceof RegExp) { if (p.test(name)) score = Math.max(score, 80); }
      else if (name === p) score = Math.max(score, 100);
      else if (name.startsWith(`${p} `)) score = Math.max(score, 88);
      else if (name.includes(p)) score = Math.max(score, 60);
    }
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return bestScore >= 60 ? best : null;
}

const SEARCH_BOX = [/^search( youtube| google| the web)?$/, "search", "search youtube"];
const SEARCH_BUTTON = [/^search$/, "search"];
const LOGIN_RE = /\b(sign in|log in|login|create account|forgot (your )?password|enter your password|verification code)\b/i;

function looksLikeLogin(snap) {
  if (!snap) return false;
  if (snap.blockers && (snap.blockers.login || snap.blockers.captcha)) return true;
  const url = String(snap.url || "");
  if (/accounts\.google\.com|login|signin|sign-in/i.test(url)
    && ((snap.elements || []).some((e) => e.type === "password")
      || LOGIN_RE.test(`${snap.title || ""} ${snap.text || ""}`))) return true;
  return (snap.elements || []).some((e) => e.type === "password")
    && LOGIN_RE.test(`${snap.title || ""} ${String(snap.text || "").slice(0, 600)}`);
}

/** Title-match score for a video result element. */
function titleScore(name, song) {
  const want = norm(song).split(" ").filter((w) => w.length > 2 && w !== "song");
  const t = norm(name);
  if (!t || !want.length) return -1;
  const matched = want.filter((w) => t.includes(w)).length;
  if (!matched) return -1; // official/video bonus never invents a match
  let score = matched;
  if (!/\b(kids|children|nursery|rhyme|phonics|baby)\b/.test(norm(song))
    && /\b(kids|nursery|rhyme|phonics|abc song|baby shark|children)\b/.test(t)) score -= 3;
  if (/\b(official|audio|video|song)\b/.test(t)) score += 0.5;
  // Channel / nav links that merely contain a word are not videos.
  if (/^(home|shorts|subscriptions|library|history|trending|music|gaming|news|sports)$/.test(t)) return -1;
  return score;
}
function bestVideoElement(snap, song) {
  let best = null; let bestScore = 0; // require >=1 requested word
  for (const e of (snap && snap.elements) || []) {
    if (!isClickable(e)) continue;
    const score = titleScore(e.name ?? e.text, song);
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

/** Step recorder + narration, shared by every flow. */
function makeRunner(adapter) {
  const steps = [];
  const narrate = async (text) => {
    if (text && typeof adapter.narrate === "function") {
      try { await adapter.narrate(text); } catch { /* narration never blocks */ }
    }
  };
  const record = async (step) => {
    steps.push(step);
    await narrate(step.narration);
    return step;
  };
  return {
    steps,
    async open(url, narration) {
      const root = namedSiteUrl(url);
      if (!root) return { ok: false, error: `“${url}” is not a named website Kelik can open directly.` };
      const r = await adapter.open(root);
      await record({ action: "open", url: root, narration, cursorMoved: false,
        verified: Boolean(r && r.ok !== false) });
      return r && r.ok === false ? r : { ok: true, url: root };
    },
    async snapshot(hint, narration) {
      const snap = await adapter.snapshot(hint || "");
      await record({ action: "snapshot", narration: narration || "Looking at the page.",
        cursorMoved: false, verified: Boolean(snap),
        url: snap ? String(snap.url || "") : "" });
      return snap;
    },
    /** Snapshot until the page settles on the expected host. */
    async settle(hint, hostPart, narration) {
      let snap = null; let nulls = 0;
      for (let i = 0; i < 16; i++) {
        snap = await adapter.snapshot(hint || "");
        if (!snap) { if (++nulls >= 3) break; }
        const url = String((snap && snap.url) || "");
        if (snap && (!hostPart || url.includes(hostPart))
          && ((snap.elements || []).length || snap.text || snap.title)) break;
        await sleep(adapter.settleMs ?? 500);
      }
      await record({ action: "snapshot", narration: narration || "Looking at the page.",
        cursorMoved: false, verified: Boolean(snap),
        url: snap ? String(snap.url || "") : "" });
      return snap;
    },
    async click(el, label, narration) {
      let r = null;
      if (el && el.id && typeof adapter.clickElement === "function")
        r = await adapter.clickElement(el.id, label);
      if ((!r || !r.clicked) && typeof adapter.clickLabel === "function")
        r = await adapter.clickLabel(label);
      const clicked = Boolean(r && (r.clicked || r.ok));
      await record({ action: "cursor+click", target: label,
        elementId: el ? el.id : undefined, narration,
        cursorMoved: Boolean(r && (r.cursorMoved !== false) && clicked),
        verified: Boolean(r && r.verified) });
      return { ...(r || {}), clicked };
    },
    async type(el, label, text, narration, opts = {}) {
      let r = null;
      if (el && el.id && typeof adapter.typeElement === "function")
        r = await adapter.typeElement(el.id, text, opts);
      if ((!r || !(r.typed || r.ok)) && typeof adapter.typeLabel === "function")
        r = await adapter.typeLabel(label, text, opts);
      const typed = Boolean(r && (r.typed || r.ok));
      await record({ action: "type", target: label,
        elementId: el ? el.id : undefined, text: opts.secret ? "[masked]" : text,
        narration, cursorMoved: Boolean(r && (r.cursorMoved !== false) && typed),
        charByChar: Boolean(r && r.charByChar !== false && typed),
        verified: Boolean(r && (r.verified || r.valueMatches)) });
      return { ...(r || {}), typed, verified: Boolean(r && (r.verified || r.valueMatches)) };
    },
    async verify(label, ok, narration) {
      await record({ action: "verify", target: label, narration,
        cursorMoved: false, verified: Boolean(ok) });
      return Boolean(ok);
    },
    async ask(label, narration) {
      await record({ action: "ask_user", target: label, narration,
        cursorMoved: false, verified: false });
    },
  };
}

function loginStop(run, where) {
  return { ok: false, askUser: true, steps: run.steps,
    message: `${where} is asking you to sign in. Please sign in yourself (password and any code are always yours), then ask me again and I'll continue step by step from there.`,
    verification: { verified: false, evidence: "login/OTP boundary reached; stopped for the user" } };
}

/** Shared: on the current page, click the search box, type, search. */
async function searchOnPage(run, adapter, snap, query, siteName) {
  const box = findElement(snap, SEARCH_BOX, { textbox: true })
    || findElement(snap, [/search/], { textbox: true });
  if (!box) {
    // Click-finder fallback (page search box the snapshot
    // slice missed): still cursor glide + char-by-char type.
    if (typeof adapter.typeLabel === "function") {
      const typed = await run.type(null, "search box", query,
        `Typing \u201c${query}\u201d.`, { submit: "enter" });
      if (typed.typed && typed.verified) {
        const results = await run.settle(query, "", "Checking the results.");
        return { ok: true, results };
      }
    }
    return { ok: false, error: `I opened ${siteName} but couldn't find its search bar, so I didn't type or click anything else.` };
  }
  const clicked = await run.click(box, "search box", "Moving to the search bar.");
  if (!clicked.clicked) return { ok: false, error: `I couldn't click the ${siteName} search bar. Nothing was searched.` };
  const typed = await run.type(box, "search box", query, `Typing “${query}”.`);
  if (!typed.typed || !typed.verified)
    return { ok: false, error: `I typed in the ${siteName} search bar but couldn't confirm “${query}” is in it. Nothing was searched.` };
  // Fresh snapshot: the Search button, clicked visibly; Enter
  // only when the page has no search button to click.
  const afterType = await run.snapshot(query, "Checking what I typed.");
  const button = findElement(afterType, SEARCH_BUTTON, { clickable: true });
  if (button) {
    const r = await run.click(button, "Search button", "Searching.");
    if (!r.clicked) return { ok: false, error: "I couldn't click the Search button. Nothing was searched." };
  } else {
    const r = await run.type(box, "search box", "", "Pressing Enter to search.", { submit: "enter", keepValue: true });
    if (!r.typed && !r.verified) return { ok: false, error: "There was no Search button and Enter didn't submit. Nothing was searched." };
  }
  const results = await run.settle(query, "", "Checking the results.");
  return { ok: true, results };
}

/** Song: YouTube home -> search bar -> type -> search -> click best -> verify playing. */
async function playSongStepByStep(adapter, song) {
  const run = makeRunner(adapter);
  const query = /\bsong\b/i.test(song) ? song : `${song} song`;
  const opened = await run.open("https://www.youtube.com/", "Opening YouTube.");
  if (!opened.ok) return { ok: false, steps: run.steps, message: "I couldn't open YouTube. Nothing was played." };
  const home = await run.settle(query, "youtube.com", "Looking at YouTube.");
  if (!home) return { ok: false, steps: run.steps, message: "YouTube didn't load, so I couldn't search step by step. Nothing was played." };
  const searched = await searchOnPage(run, adapter, home, query, "YouTube");
  if (!searched.ok) return { ok: false, steps: run.steps, message: searched.error };
  const results = searched.results;
  const best = bestVideoElement(results, song);
  if (!best) {
    await run.verify("matching result", false, "No result title matched.");
    return { ok: false, steps: run.steps,
      message: `I searched YouTube for “${query}” step by step, but no result title matched “${song}”, so I didn't click a wrong video. The results are on screen — tell me which one.` };
  }
  const title = String(best.name ?? best.text).trim();
  const clicked = await run.click(best, title, "Opening the best match.");
  if (!clicked.clicked)
    return { ok: false, steps: run.steps, message: `I found “${title}” but couldn't click it. Nothing was played.` };
  let watch = await run.settle(title, "", "Checking it's playing.");
  const playing = (s) => Boolean(s) && (
    /youtube\.com\/watch/.test(String(s.url || ""))
    || norm(s.title).includes(norm(song).split(" ").filter((w) => w.length > 2)[0] || ""))
    && !findElement(s, [/^play( video)?$/], { clickable: true });
  if (!playing(watch)) {
    const playBtn = findElement(watch, [/^play( video)?$/], { clickable: true });
    if (playBtn) {
      await run.click(playBtn, "Play", "Pressing Play.");
      watch = await run.settle(title, "", "Checking it's playing.");
    }
  }
  const ok = await run.verify("video playing", playing(watch),
    playing(watch) ? "It's playing." : "I couldn't confirm it's playing.");
  return ok
    ? { ok: true, steps: run.steps, title,
        message: `Playing ${title} on YouTube now.`,
        verification: { verified: true, evidence: `step-by-step: YouTube home, search bar click, typed “${query}”, Search click, title-matched result click, playing verified` } }
    : { ok: false, steps: run.steps, title,
        message: `I opened “${title}” step by step but couldn't confirm it's playing. It is on screen — press Play if it hasn't started.`,
        verification: { verified: false, evidence: "watch page reached by click; playing state not confirmed" } };
}

/** Web/site search: named site home -> search bar -> type -> search -> verify results. */
async function searchStepByStep(adapter, query, opts = {}) {
  const run = makeRunner(adapter);
  const siteName = opts.siteName || "Google";
  const siteUrl = opts.siteUrl || "https://www.google.com/";
  const host = (() => { try { return new URL(siteUrl).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  if (!opts.currentPage) {
    const opened = await run.open(siteUrl, `Opening ${siteName}.`);
    if (!opened.ok) return { ok: false, steps: run.steps, message: `I couldn't open ${siteName}. Nothing was searched.` };
  }
  const home = await run.settle(query, opts.currentPage ? "" : host, `Looking at ${siteName}.`);
  if (!home) return { ok: false, steps: run.steps, message: `${siteName} didn't load, so I couldn't search step by step.` };
  const searched = await searchOnPage(run, adapter, home, query, siteName);
  if (!searched.ok) return { ok: false, steps: run.steps, message: searched.error };
  const results = searched.results;
  const words = norm(query).split(" ").filter((w) => w.length > 2);
  const verified = Boolean(results) && words.some((w) =>
    norm(`${results.title || ""} ${results.text || ""}`).includes(w));
  await run.verify("results", verified, verified ? "Results are on screen." : "I couldn't confirm the results.");
  return verified
    ? { ok: true, steps: run.steps, message: `Searching for ${query} in ${opts.where || "Kelik Browser"} — results are on screen.`,
        verification: { verified: true, evidence: `step-by-step search on ${siteName}: search bar click, typed query, Search click, results verified` } }
    : { ok: false, steps: run.steps, message: `I searched ${siteName} for “${query}” step by step but couldn't confirm results loaded.`,
        verification: { verified: false, evidence: "search submitted by click; results not confirmed" } };
}

/**
 * Gmail: Gmail home -> Compose click -> To -> Subject -> body
 * -> STOP for draft approval -> (approved) Send click ->
 * verify the sent confirmation. Login/OTP = ask_user.
 */
async function gmailComposeStepByStep(adapter, draft = {}) {
  const run = makeRunner(adapter);
  const to = String(draft.to || "").trim();
  const subject = String(draft.subject || "").trim();
  const body = String(draft.body || "").trim();
  if (!to) return { ok: false, askUser: true, steps: run.steps,
    message: "Who should the email go to? Tell me the email address and I'll compose it step by step in Gmail — I won't send until you approve the draft." };
  const opened = await run.open("https://mail.google.com/", "Opening Gmail.");
  if (!opened.ok) return { ok: false, steps: run.steps, message: "I couldn't open Gmail. Nothing was composed or sent." };
  const inbox = await run.settle("compose", "google.com", "Looking at your inbox.");
  if (!inbox || looksLikeLogin(inbox)) return loginStop(run, "Gmail");
  const compose = findElement(inbox, [/^compose$/], { clickable: true });
  if (!compose) return { ok: false, steps: run.steps,
    message: "I opened Gmail but couldn't find the Compose button, so I didn't click anything else. Nothing was sent." };
  const clicked = await run.click(compose, "Compose", "Clicking Compose.");
  if (!clicked.clicked) return { ok: false, steps: run.steps, message: "I couldn't click Compose in Gmail. Nothing was sent." };
  let snap = await run.settle("recipients subject", "", "Looking at the new message.");
  if (looksLikeLogin(snap)) return loginStop(run, "Gmail");
  const fields = [
    { label: "To", text: to, patterns: [/recipients?/, /^to$/, /to recipients/], narration: "Typing the address.", submit: "tab" },
    { label: "Subject", text: subject, patterns: [/^subject$/, "subject"], narration: "Typing the subject." },
    { label: "message body", text: body, patterns: [/message body/, /^message$/, /body/], narration: "Writing your message." },
  ];
  for (const f of fields) {
    if (!f.text) continue;
    const el = findElement(snap, f.patterns, { textbox: true })
      || findElement(snap, f.patterns);
    if (!el) return { ok: false, steps: run.steps,
      message: `The Gmail draft is open but I couldn't find the ${f.label} field, so I stopped there. Nothing was sent.` };
    const typed = await run.type(el, f.label, f.text, f.narration,
      f.submit ? { submit: f.submit } : {});
    if (!typed.typed || !typed.verified)
      return { ok: false, steps: run.steps,
        message: `I couldn't confirm the ${f.label} text is in the Gmail draft, so I stopped. Nothing was sent.` };
    snap = await run.snapshot(f.label, "Checking the draft.");
  }
  // STOP before Send: draft approval is the user's.
  await run.ask("draft approval", "Draft is ready — I won't send until you approve it.");
  const approved = typeof adapter.askApproval === "function"
    ? await adapter.askApproval({
        title: "Send this Gmail draft?",
        message: `To: ${to}${subject ? `\nSubject: ${subject}` : ""}`,
        detail: body || "(no message body)",
        draft: { to, subject, body },
      }).catch(() => false)
    : false;
  if (!approved) {
    return { ok: true, askUser: true, stoppedBeforeSend: true, steps: run.steps,
      draft: { to, subject, body },
      message: `Your Gmail draft to ${to} is ready on screen — I stopped before Send. Check it, then tell me to send it or press Send yourself.`,
      verification: { verified: true, evidence: "draft composed step by step (Compose click, To/Subject/body typed and verified); stopped before Send for approval" } };
  }
  snap = await run.snapshot("send", "You approved — looking for Send.");
  const send = findElement(snap, [/^send$/], { clickable: true });
  if (!send) return { ok: false, steps: run.steps,
    message: "You approved, but I couldn't find the Send button. The draft is still on screen — nothing was sent." };
  const sentClick = await run.click(send, "Send", "Sending, as you approved.");
  if (!sentClick.clicked) return { ok: false, steps: run.steps, message: "I couldn't click Send. The draft is still on screen." };
  const after = await run.settle("message sent", "", "Checking it sent.");
  const toast = Boolean(after) && /message sent|email sent|sent\.|undo/i.test(
    `${after.title || ""} ${after.text || ""}`);
  await run.verify("sent confirmation", toast, toast ? "Sent." : "I couldn't see the sent confirmation.");
  return toast
    ? { ok: true, steps: run.steps, message: `Sent your email to ${to}.`,
        verification: { verified: true, evidence: "approved draft sent by Send click; sent confirmation seen" } }
    : { ok: false, steps: run.steps,
        message: "I clicked Send after your approval but couldn't see Gmail's sent confirmation, so I can't confirm it sent. Check Sent in Gmail.",
        verification: { verified: false, evidence: "Send clicked after approval; no sent toast observed" } };
}

/** Subscribe on the current page: snapshot -> cursor click -> verify state. */
async function subscribeStepByStep(adapter) {
  const run = makeRunner(adapter);
  const snap = await run.settle("subscribe", "", "Looking at the page.");
  if (!snap) return { ok: false, steps: run.steps, message: "I couldn't read this page, so I didn't click anything." };
  if (looksLikeLogin(snap)) return loginStop(run, "This page");
  const already = findElement(snap, [/^subscribed/], { clickable: true });
  if (already) return { ok: true, steps: run.steps, message: "You're already subscribed here.",
    verification: { verified: true, evidence: "Subscribed state already showing" } };
  const btn = findElement(snap, [/^subscribe( to .*)?$/], { clickable: true });
  if (!btn) return { ok: false, steps: run.steps,
    message: "I looked on this page but couldn't find a Subscribe button. Nothing was clicked." };
  const clicked = await run.click(btn, "Subscribe", "Moving to Subscribe.");
  if (!clicked.clicked) return { ok: false, steps: run.steps, message: "I couldn't click Subscribe. Nothing else was clicked." };
  const after = await run.settle("subscribed", "", "Checking it subscribed.");
  const verified = Boolean(after) && (Boolean(findElement(after, [/^subscribed/], { clickable: true }))
    || clicked.verified);
  await run.verify("subscribed state", verified, verified ? "Subscribed." : "I couldn't confirm it subscribed.");
  return verified
    ? { ok: true, steps: run.steps, message: "Subscribed — checked on the page.",
        verification: { verified: true, evidence: "Subscribe clicked with visible cursor; subscribed state verified" } }
    : { ok: false, steps: run.steps, message: "I clicked Subscribe but the page didn't show a subscribed state, so I can't confirm it worked.",
        verification: { verified: false, evidence: "Subscribe clicked; no subscribed state observed" } };
}

const SAFE_FIELD_PATTERNS = [
  ["email", [/e ?mail/], "email"],
  ["name", [/full name/, /^name$/, /your name/], "name"],
  ["phone", [/phone/, /mobile/], "phone number"],
  ["username", [/user ?name/], "username"],
];

/**
 * Registration: site home -> Sign up click -> safe fields one
 * by one -> STOP at password/OTP/captcha and before the final
 * submit (approval). Never a direct signup URL.
 */
async function registrationStepByStep(adapter, opts = {}) {
  const run = makeRunner(adapter);
  const siteName = opts.siteName || "the site";
  const root = namedSiteUrl(opts.siteUrl || "");
  if (!root) return { ok: false, steps: run.steps, message: `Tell me which website to register on, like facebook.com — I'll open it and click Sign up step by step.` };
  const opened = await run.open(root, `Opening ${siteName}.`);
  if (!opened.ok) return { ok: false, steps: run.steps, message: `I couldn't open ${siteName}. Nothing was registered.` };
  const host = new URL(root).hostname.replace(/^www\./, "");
  let snap = await run.settle("sign up register", host, "Looking at the page.");
  if (!snap) return { ok: false, steps: run.steps, message: `${siteName} didn't load, so I couldn't start registration.` };
  if (snap.blockers && snap.blockers.captcha) {
    await run.ask("captcha", "There's a human check — that step is yours.");
    return { ok: false, askUser: true, steps: run.steps,
      message: `${siteName} is showing a captcha/human check. Please complete it yourself, then ask me again.` };
  }
  const hasForm = (s) => (s.elements || []).some((e) => isTextbox(e)
    && /e ?mail|name|user ?name|phone/.test(elName(e)));
  if (!hasForm(snap)) {
    const signUp = findElement(snap,
      [/^sign up/, /^register/, /create (an? )?account/, /^join( now)?$/, /create new account/],
      { clickable: true });
    if (!signUp) return { ok: false, steps: run.steps,
      message: `I opened ${siteName} but couldn't find a Sign up or Register button, so I didn't click anything else.` };
    const clicked = await run.click(signUp, "Sign up", "Clicking Sign up.");
    if (!clicked.clicked) return { ok: false, steps: run.steps, message: `I couldn't click Sign up on ${siteName}.` };
    snap = await run.settle("email name password", "", "Looking at the form.");
    if (!snap) return { ok: false, steps: run.steps, message: "The sign-up form didn't load, so I stopped there." };
  }
  const details = opts.details || {};
  const filled = [];
  for (const [key, patterns, pretty] of SAFE_FIELD_PATTERNS) {
    const value = String(details[key] || "").trim();
    if (!value) continue;
    const el = findElement(snap, patterns, { textbox: true });
    if (!el || el.type === "password") continue;
    const typed = await run.type(el, pretty, value, `Typing your ${pretty}.`);
    if (typed.typed && typed.verified) filled.push(pretty);
    snap = await run.snapshot(pretty, "Checking the form.");
  }
  const sensitive = (snap.elements || []).some((e) => e.type === "password")
    || /verification code|one time code|\botp\b/i.test(String(snap.text || ""));
  await run.ask("password / submit approval",
    "Password and the final step are yours to approve.");
  const approved = !sensitive && typeof adapter.askApproval === "function"
    ? await adapter.askApproval({
        title: `Finish registering on ${siteName}?`,
        message: filled.length ? `Filled: ${filled.join(", ")}.` : "The sign-up form is open.",
        detail: "Kelik will click the final Register/Sign up button only if you approve.",
      }).catch(() => false)
    : false;
  if (!approved) {
    return { ok: true, askUser: true, stoppedBeforeSubmit: true, steps: run.steps,
      message: `The ${siteName} sign-up form is open${filled.length ? ` and I filled your ${filled.join(", ")} step by step` : ""}. ${sensitive
        ? "Now type your password (and any code) yourself — I never type those — then press the final button."
        : "I stopped before the final button — check the form, then approve or press it yourself."}`,
      verification: { verified: true, evidence: "registration reached by Sign up click; safe fields typed/verified; stopped before password/submit" } };
  }
  const submit = findElement(snap,
    [/^sign up/, /^register/, /create (an? )?account/, /^join/], { clickable: true });
  if (!submit) return { ok: false, steps: run.steps, message: "You approved, but I couldn't find the final Register button. The form is still on screen." };
  const clicked = await run.click(submit, "Register", "Submitting, as you approved.");
  const after = await run.settle("welcome verify", "", "Checking registration.");
  const verified = clicked.clicked && Boolean(after)
    && String(after.url || "") !== String(snap.url || "");
  await run.verify("registration submitted", verified, verified ? "Submitted." : "I couldn't confirm it submitted.");
  return verified
    ? { ok: true, steps: run.steps, message: `Registered on ${siteName} — the page moved on after submitting.`,
        verification: { verified: true, evidence: "approved submit clicked; page changed" } }
    : { ok: false, steps: run.steps, message: `I clicked the final button on ${siteName} after your approval but couldn't confirm registration finished. Check the page.`,
        verification: { verified: false, evidence: "submit clicked after approval; no page change observed" } };
}

module.exports = {
  isShortcutUrl, namedSiteUrl,
  songSteps, searchSteps, gmailSteps, subscribeSteps, registrationSteps,
  findElement, bestVideoElement, titleScore, looksLikeLogin,
  playSongStepByStep, searchStepByStep, gmailComposeStepByStep,
  subscribeStepByStep, registrationStepByStep,
};
