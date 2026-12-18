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


/** Multi-clause long task (Zain PC 2026-12-18): "Open Chrome,
 * go to YouTube, search Pasoori, play the first video, skip
 * the ad if it comes, then tell me the video title" searched
 * the whole command starting "Chrome..." and clicked a news
 * video. The media query is ONLY the search/play clause. */
function extractMediaQuery(text) {
  const t = String(text || "").trim();
  const stop = String.raw`(?=\s*[,;]|\s+(?:and|then|phir|aur)\s+(?:play|watch|skip|tell|click|open)\b|\s+play\s+(?:the\s+)?first\b|\s+skip\s+(?:the\s+)?ad\b|$)`;
  const search = new RegExp(String.raw`\bsearch(?:\s+for)?\s+(.+?)` + stop, "i").exec(t);
  if (search && search[1].trim()
      && !/^(karo|kar do|karna|mein|main|browser|youtube|chrome)\b/i.test(search[1].trim()))
    return search[1].trim();
  const play = new RegExp(String.raw`\b(?:play|watch|chalao|lagao|sunao)\s+(?:the\s+)?(.+?)` + stop, "i").exec(t);
  if (play && !/^(first|video|song|music)$/i.test(play[1].trim())
      && !/\b(browser|youtube|chrome|mein|main)\b/i.test(play[1])) return play[1].trim();
  return "";
}

/** Last gate: destination phrases never reach the search box
 * ("pasoori in kelik browser" -> "pasoori"). */
function cleanSongQuery(song) {
  let q = String(song || "").trim();
  // Long multi-clause command: only its search/play clause.
  if (/[,;]/.test(q) || /\bopen chrome\b/i.test(q)) {
    const clause = extractMediaQuery(q);
    if (clause) q = clause;
  }
  // Last gate, full command strip (Zain PC: search bar showed
  // "be and play odnogo song"): destination, open clause and
  // play verb never reach the search box, any order.
  q = q
    .replace(/\b(in|on|inside)\s+((your|the|my)\s+)?(kelik\s+)?browser\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(the\s+|your\s+|my\s+)?kelik\b/gi, " ")
    .replace(/\bkelik(\s+browser)?\s+(mein|main|me|par|pe)\b/gi, " ")
    .replace(/\b(in|on|inside)\s+(my\s+|the\s+)?(youtube|you tube|spotify|facebook|chrome|google)\b/gi, " ")
    .replace(/\b(youtube|you tube|spotify|facebook|chrome)\s+(par|pe|mein|main|me)\b/gi, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/^(kelik[, ]*)?(please\s+)?(open|kholo|khol do|launch|go to)\s+(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(and|aur|phir|then)\s+/i, "")
    .replace(/^(kelik[, ]*)?(please\s+)?(youtube|you tube|spotify|google|facebook|gmail|instagram|tiktok|twitter|linkedin|netflix|whatsapp)\s+(kholo|khol do|open karo|open)?\s*(aur|and|phir|then)\s+/i, "")
    .replace(/^(play|put on|listen to|watch|search|chalao|lagao|sunao)(\s+(song|music|gaana))?\s+/i, "")
    .replace(/\s+(chalao|lagao|sunao)\s*$/i, "")
    .replace(/\s+(song|music|gaana)\s*$/i, "")
    .replace(/\s+/g, " ").trim();
  return q || "Pasoori Ali Sethi Shae Gill";
}

/** Pure step plans (narration + order), for tests and prompts. */
function songSteps(song) {
  song = cleanSongQuery(song);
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
/** Play destination named by the user. Spotify/Facebook play
 * must NEVER silently become YouTube (the old flow ignored the
 * named site and always opened youtube.com). */
const PLAY_SITES = {
  youtube: { key: "youtube", name: "YouTube", url: "https://www.youtube.com/", host: "youtube.com" },
  spotify: { key: "spotify", name: "Spotify", url: "https://open.spotify.com/", host: "spotify.com" },
  facebook: { key: "facebook", name: "Facebook", url: "https://www.facebook.com/", host: "facebook.com" },
};
function playSiteFromRequest(text) {
  const t = String(text || "");
  if (/\bspotify\b/i.test(t)) return PLAY_SITES.spotify;
  if (/\bfacebook\b/i.test(t)) return PLAY_SITES.facebook;
  if (/\b(youtube|you tube)\b/i.test(t)) return PLAY_SITES.youtube;
  return null;
}
function playSteps(song, siteKey = "youtube") {
  const site = PLAY_SITES[siteKey] || PLAY_SITES.youtube;
  if (site.key === "youtube") return songSteps(song);
  const q = cleanSongQuery(song);
  return [
    { action: "open", url: site.url, narration: `Opening ${site.name}.` },
    { action: "snapshot", narration: "Looking at the page." },
    { action: "cursor+click", target: "search box", narration: "Moving to the search bar." },
    { action: "type", target: "search box", text: q, narration: `Typing “${q}”.` },
    { action: "snapshot", narration: "Checking the results." },
    { action: "cursor+click", target: "best matching result", narration: "Opening the best match." },
    { action: "verify", target: "playing", narration: "Making sure it's playing." },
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

const CYRILLIC = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"ts",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
const norm = (s) => String(s || "").toLowerCase()
  .replace(/[а-яё]/g, (c) => CYRILLIC[c] || c)
  .replace(/[-_]+/g, " ")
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
const SEARCH_BUTTON = [/^search$/, /^google search$/, "search"];
/** Real Search button, never "Search for Images/by voice". */
function findSearchButton(snap) {
  const els = ((snap && snap.elements) || []).filter((e) =>
    isClickable(e) && !/^search (for|by)\b/.test(elName(e)));
  return findElement({ elements: els }, SEARCH_BUTTON, { clickable: true });
}
/** Typed value ok even if a suggestion rewrote it (Zain PC:
 * suggestion selected, value no longer exact, Kelik never
 * clicked Search). Accept exact, superset, or subset words. */
function searchValueOk(query, value) {
  const q = norm(query).split(" ").filter(Boolean);
  const v = norm(value).split(" ").filter(Boolean);
  if (!q.length || !v.length) return false;
  if (norm(value).length < Math.min(3, norm(query).length)) return false;
  return q.every((w) => v.includes(w)) || v.every((w) => q.includes(w));
}
/** Search submit decision (Zain PC 2026-12-16: name typed,
 * search icon never clicked / click did nothing). searched is
 * ONLY set once results are seen on screen — never when the
 * click is merely sent. Click icon (fresh snapshot coords),
 * click again if page did not move, then Enter fallback. */
function searchSubmitDecision(snap, ctx, query, box) {
  const button = findSearchButton(snap);
  if (button && (ctx.searchClicks || 0) < 2)
    return { type: "click", element: button, label: "Search button",
      ctx: { searchClicks: (ctx.searchClicks || 0) + 1 },
      reason: (ctx.searchClicks || 0) === 0
        ? `Search bar mein "${query}" likha dikh raha hai, ab search icon par click kar raha hun.`
        : "Search icon click ke baad page nahi badla, fresh screen parh kar icon par dobara click kar raha hun." };
  if (!ctx.enterRetry)
    return { type: "type", element: box, label: "search box", text: "",
      opts: { submit: "enter", keepValue: true },
      ctx: { enterRetry: true, searched: true },
      reason: button
        ? "Search icon do dafa click kiya, page phir bhi nahi badla — ab Enter dabaa kar search kar raha hun."
        : "Search icon nahi dikha, Enter dabaa kar search kar raha hun." };
  return null;
}
const LOGIN_RE = /\b(sign in|log in|login|create account|forgot (your )?password|enter your password|verification code)\b/i;

function looksLikeLogin(snap) {
  if (!snap) return false;
  if (snap.blockers && (snap.blockers.login || snap.blockers.captcha)) return true;
  const url = String(snap.url || "");
  if (/accounts\.google\.com|login|signin|sign-in/i.test(url)
    && ((snap.elements || []).some((e) => e.type === "password")
      || /choose an account|use another account|passkey|2-step verification|verification code|tap yes/i.test(`${snap.title || ""} ${snap.text || ""}`)
      || LOGIN_RE.test(`${snap.title || ""} ${snap.text || ""}`))) return true;
  return (snap.elements || []).some((e) => e.type === "password")
    && LOGIN_RE.test(`${snap.title || ""} ${String(snap.text || "").slice(0, 600)}`);
}


function originOf(url) {
  try { return new URL(String(url || "")).origin; } catch { return ""; }
}
const elLabel = (e) => String((e && (e.name ?? e.text)) || "");
/**
 * Signup form vs login form — they are NOT interchangeable.
 * A homepage login form (email + current-password + Log in,
 * with a separate "Create new account" button beside it, e.g.
 * Facebook) is a LOGIN form: registration must click Sign up,
 * never fill the login form and call it registration. A signup
 * form has new-password/confirm-password, 2+ password fields,
 * or a create-account submit with name fields and no login
 * submit. Autocomplete (current- vs new-password) is decisive
 * when the snapshot carries it.
 */
function classifyAuthForm(snap) {
  const els = (snap && snap.elements) || [];
  const text = `${(snap && snap.title) || ""} ${String((snap && snap.text) || "").slice(0, 1200)}`;
  const url = String((snap && snap.url) || "");
  const pws = els.filter((e) => e.type === "password");
  const auto = (e) => String(e.autocomplete || "").toLowerCase().replace(/[-_]+/g, " ");
  const newPw = pws.some((e) => auto(e) === "new password"
    || /create (a )?password|choose (a )?password|new password/i.test(elLabel(e)));
  const confirmPw = pws.some((e) => /confirm|repeat|re enter|retype/i.test(elLabel(e)));
  const currentPw = pws.some((e) => auto(e) === "current password"
    || /current password|enter your password/i.test(elLabel(e)));
  const clickables = els.filter((e) => isClickable(e)).map((e) => norm(elLabel(e)));
  const signupSubmit = clickables.some((n) => /^(sign up|register|create( new| an| your)? account|join now|get started)$/.test(n));
  const loginSubmit = clickables.some((n) => /^(log in|sign in|login)$/.test(n));
  const nameFields = els.some((e) => isTextbox(e)
    && /first name|last name|full name|your name/.test(norm(elLabel(e))));
  const signupUrl = /\/(signup|sign-up|register|registration|r\.php)\b/i.test(url);
  const loginUrl = /\/(login|signin|sign-in)\b/i.test(url) || /accounts\.google\./i.test(url);
  let kind = "unknown";
  if (newPw || confirmPw || pws.length >= 2) kind = "signup";
  else if (currentPw) kind = "login";
  else if (pws.length === 1 && signupSubmit && !loginSubmit) kind = "signup";
  else if (pws.length === 1 && loginSubmit) kind = "login";
  else if (signupUrl && (pws.length || nameFields)) kind = "signup";
  else if (loginUrl && pws.length) kind = "login";
  else if (!pws.length && signupSubmit && nameFields && !loginSubmit) kind = "signup";
  else if (/create (your|an|a new) account|sign up for/i.test(text) && pws.length && !loginSubmit) kind = "signup";
  return { kind, passwordFields: pws.length, newPassword: newPw,
    confirmPassword: confirmPw, currentPassword: currentPw,
    signupSubmit, loginSubmit, origin: originOf(url) };
}
/**
 * What auth screen is actually showing? Account chooser,
 * passkey and 2FA screens used to fall through to "couldn't
 * find the email box" — or worse, a "Welcome" passkey/2FA page
 * was treated as the password page and the secure card asked.
 * Order matters: a real password field beats a passkey mention
 * (passkey offered as an option beside the password), and
 * chooser/passkey/2FA beat the generic login/email reading.
 */
function classifyAuthScreen(snap) {
  if (!snap) return { kind: "unknown", accounts: [], origin: "" };
  const els = snap.elements || [];
  const text = `${snap.title || ""} ${String(snap.text || "").slice(0, 1500)}`;
  const url = String(snap.url || "");
  const authForm = classifyAuthForm(snap);
  const hasPw = els.some((e) => e.type === "password");
  const accounts = [...new Set(
    (`${text} ${els.map(elLabel).join(" ")}`.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [])
      .map((a) => a.toLowerCase()))].slice(0, 8);
  const base = { accounts, origin: originOf(url), authForm };
  if (/couldn.t sign you in|browser or app may not be secure|signin\/rejected/i.test(text))
    return { ...base, kind: "blocked" };
  if ((snap.blockers && snap.blockers.captcha)
      || /verify you are human|i'?m not a robot|complete the captcha/i.test(text))
    return { ...base, kind: "captcha" };
  const chooser = /choose an account|choose account|use another account/i.test(text)
    || (/accounts\.google\./i.test(url) && accounts.length >= 1
      && els.some((e) => isClickable(e) && /use another account/i.test(elLabel(e))));
  if (chooser && !hasPw) return { ...base, kind: "chooser" };
  const twoFactor = /2-step verification|two[- ]factor|authenticator|verification code|enter (the )?(code|6-digit)|tap yes|check your phone|security code|one[- ]time code|sms code/i.test(text)
    && !hasPw;
  if (twoFactor) return { ...base, kind: "two-factor" };
  const passkey = /passkey|windows hello|security key|use your fingerprint|use face id|touch id/i.test(text);
  if (passkey && !hasPw) return { ...base, kind: "passkey" };
  if (hasPw) return { ...base, kind: authForm.kind === "signup" ? "signup" : "password" };
  if (authForm.kind === "signup") return { ...base, kind: "signup" };
  if (els.some((e) => isTextbox(e) && (/e ?mail|user ?name|phone/.test(norm(elLabel(e))) || e.type === "email")))
    return { ...base, kind: "email" };
  if (looksLikeLogin(snap)) return { ...base, kind: "login" };
  return { ...base, kind: "unknown" };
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
  // News/about-the-song videos are not the song (Zain PC:
  // "Pasoori Makes History! First Pakistani Video Hits 1B
  // Views" clicked instead of Pasoori). Penalise unless the
  // user actually asked for that kind of video.
  if (!/\b(news|history|tutorial|reaction|interview|documentary)\b/.test(norm(song))
      && /\b(makes history|hits? \d|billion views|million views|news|tutorial|how to|reaction|interview|explained|story behind|behind the song|disable|settings)\b/.test(t))
    score -= 4;
  if (/\b(coke studio|official audio|official video|official music video)\b/.test(t)) score += 1;
  if (t.startsWith(want[0])) score += 0.5;
  // Channel / nav links that merely contain a word are not videos.
  if (/^(home|shorts|subscriptions|library|history|trending|music|gaming|news|sports)$/.test(t)) return -1;
  return score;
}
function bestVideoElement(snap, song) {
  let best = null; let bestScore = 0; // require >=1 requested word
  for (const e of (snap && snap.elements) || []) {
    if (!isClickable(e)) continue;
    if (/youtube\.com\/shorts\//.test(String(e.href || ""))) continue;
    const score = titleScore(e.name ?? e.text, song);
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

/** Visible text/link partial match (Zain screenshot: "Pal Pal"
 * Afusic visible in right playlist, Kelik said not found).
 * Playlist/sidebar items may show only part of the title and
 * no channel name — accept >=half the requested words on a
 * clickable watch link / titled item, never the current video,
 * never nav/search controls. */
function visibleSongElement(snap, song) {
  const want = [...new Set(norm(song).split(" ").filter((w) => w.length > 2 && w !== "song"))];
  if (!want.length) return null;
  const curV = (() => { try { return new URL(String(snap.url || "")).searchParams.get("v"); } catch { return null; } })();
  let best = null; let bestScore = -1;
  for (const e of (snap && snap.elements) || []) {
    if (!isClickable(e)) continue;
    const name = norm(e.name ?? e.text);
    if (!name || /^(search|home|shorts|subscriptions|library|history|sign in|pause|play|skip ad|subscribe|subscribed)$/.test(name)) continue;
    if (/youtube\.com\/shorts\//.test(String(e.href || ""))) continue;
    if (curV && String(e.href || "").includes(`v=${curV}`)) continue;
    const matched = want.filter((w) => name.includes(w)).length;
    if (!matched || matched / want.length < 0.5) continue;
    let score = matched * 10 + (matched / want.length) * 5;
    if (/youtube\.com\/watch|[?&]v=/.test(String(e.href || ""))) score += 4;
    if (e.inViewport !== false) score += 2;
    if (/\b(official|audio|video|song)\b/.test(name)) score += 1;
    if (name.length > 120) score -= 3; // description blob, not a title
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
    steps, narrate,
    async open(url, narration) {
      const root = namedSiteUrl(url);
      if (!root) return { ok: false, error: `“${url}” is not a named website Kelik can open directly.` };
      let r = null;
      try { r = await adapter.open(root); }
      catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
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
      let snap = null; let nulls = 0; let same = 0; let lastFp = "";
      for (let i = 0; i < 16; i++) {
        if (adapter.signal && adapter.signal.aborted) break;
        snap = await adapter.snapshot(hint || "");
        if (!snap) { if (++nulls >= 3) break; }
        const fp = snap ? String(snap.fingerprint || snap.domFingerprint || snap.title || "") : "";
        if (fp && fp === lastFp && ++same >= 3 && snap && (!hostPart || hostMatches(snap.url,hostPart)) && ((snap.elements||[]).length>0||String(snap.text||"").length>20||(snap.url&&snap.title))) break;
        if (fp !== lastFp) { lastFp = fp; same = 0; }
        const url = String((snap && snap.url) || "");
        if (snap && (!hostPart || hostMatches(url,hostPart))
          && ((snap.elements || []).length > 3
            || String(snap.text || "").length > 80)) break;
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
        r = await adapter.clickElement(el.id, label, el);
      if ((!r || !r.clicked) && !(r && (r.timedOut || r.cancelled)) && el && typeof adapter.snapshot === "function") {
        // Dynamic page: stale eID -> fresh snapshot, same name, retry once.
        const fresh = await adapter.snapshot(label).catch(() => null);
        const again = fresh && findElement(fresh, [norm(el.name ?? el.text ?? label)], { clickable: true });
        if (again && again.id !== el.id) r = await adapter.clickElement(again.id, label, again);
      }
      if ((!r || !r.clicked) && !(r && (r.timedOut || r.cancelled)) && typeof adapter.clickLabel === "function")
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
        r = await adapter.typeElement(el.id, text, opts, el);
      if ((!r || !(r.typed || r.ok)) && !(r && (r.timedOut || r.cancelled)) && el && typeof adapter.snapshot === "function") {
        const fresh = await adapter.snapshot(label).catch(() => null);
        const again = fresh && findElement(fresh, [norm(el.name ?? el.text ?? label)], { textbox: true });
        if (again && again.id !== el.id) r = await adapter.typeElement(again.id, text, opts, again);
      }
      if ((!r || !(r.typed || r.ok)) && !(r && (r.timedOut || r.cancelled)) && typeof adapter.typeLabel === "function")
        r = await adapter.typeLabel(label, text, opts);
      const typed = Boolean(r && (r.typed || r.ok));
      await record({ action: "type", target: label,
        elementId: el ? el.id : undefined, text: opts.secret ? "[masked]" : text,
        narration, cursorMoved: Boolean(r && (r.cursorMoved !== false) && typed),
        charByChar: Boolean(r && r.charByChar !== false && typed),
        verified: Boolean(r && (r.verified || r.valueMatches)) });
      return { ...(r || {}), typed, verified: Boolean(r && (r.verified || r.valueMatches)) };
    },
    async decide(decision) {
      await record({ ...decision, action: "decision", decisionAction: decision.action,
        narration: decision.reason, cursorMoved: false,
        verified: true });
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
  let box = findElement(snap, SEARCH_BOX, { textbox: true })
    || findElement(snap, [/search/], { textbox: true });
  // Slow page (real app: YouTube/Google blank for seconds):
  // keep looking for the search bar before giving up — a
  // snapshot taken mid-load is not "no search bar".
  for (let i = 0; !box && i < 20; i++) {
    await sleep(adapter.settleMs ?? 700);
    const again = await adapter.snapshot(query).catch(() => null);
    if (!again) continue;
    snap = again;
    box = findElement(snap, SEARCH_BOX, { textbox: true })
      || findElement(snap, [/search/], { textbox: true });
  }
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
  const button = findSearchButton(afterType);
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


/** Screen summary the decision was made from (structure layer). */
function screenSummary(snap) {
  if (!snap) return { url: "", title: "", elements: 0, names: [] };
  return {
    url: String(snap.url || "").slice(0, 160),
    title: String(snap.title || "").slice(0, 120),
    elements: (snap.elements || []).length,
    names: (snap.elements || []).slice(0, 8)
      .map((e) => String(e.name ?? e.text ?? "").slice(0, 60)),
    blockers: snap.blockers || {},
  };
}
/** Element-state signature: a toggle/menu/tab click often
 * changes ONLY aria-pressed/checked/expanded/selected (or the
 * URL hash) — no title/text change. That IS a verified change;
 * ignoring it reported working toggles as "page did not change". */
function elementStateSignature(snap) {
  return ((snap && snap.elements) || []).map((e) => {
    const st = e.state || {};
    return [e.name ?? e.text ?? "", st.checked ? 1 : 0, st.pressed ? 1 : 0,
      st.expanded ? 1 : 0, st.selected ? 1 : 0, st.disabled ? 1 : 0].join(":");
  }).join(";");
}
function urlHash(u) { try { return new URL(String(u || "")).hash; } catch { return ""; } }
function screenChanged(a, b) {
  if (!a || !b) return false; // no baseline = no verified change
  return String(a.url || "") !== String(b.url || "")
    || urlHash(a.url) !== urlHash(b.url)
    || String(a.fingerprint || "") !== String(b.fingerprint || "")
    || String(a.title || "") !== String(b.title || "")
    || String(a.text || "").slice(0, 400) !== String(b.text || "").slice(0, 400)
    || elementStateSignature(a) !== elementStateSignature(b);
}
/**
 * Decision loop (Zain: "screen parhy apny browser ki" — apna
 * mind use kare ke ye hogaya, ab is ke baad kya karna chahiye).
 * Not a fixed script: read own browser screen (structure
 * snapshot role/name/state), decide next step from what is
 * actually on screen, act with visible cursor, verify the
 * screen changed, repeat until goal or honest fail. Every
 * decision is recorded with the screen it was made from.
 * decide(snap, ctx) -> {type:"click"|"type"|"scroll"|"wait"|
 *   "done"|"fail", element, label, text, reason, message}
 */
function hostMatches(u,w){try{const h=new URL(u).hostname.replace(/^www\./,"");const x=String(w).replace(/^www\./,"");return h===x||h.endsWith("."+x);}catch{return false;}}
function taskCancelled(adapter) {
  return Boolean(adapter && adapter.signal && adapter.signal.aborted);
}
function cancelledStepResult(run, decisions, ctx) {
  return { ok: false, cancelled: true, snap: null, decisions: decisions || [], ctx: ctx || {},
    message: "Rok diya — naya kaam shuru hai, purana wala dobara nahi karunga." };
}
async function runDecisionLoop(run, adapter, decide, opts = {}) {
  const maxSteps = Math.min(60, Math.max(1, opts.maxSteps || 18)); // caller cap honoured
  const deadline = Date.now() + (opts.maxMs || 5*60*1000);
  const decisions = [];
  // Checkpoint (Zain): completed steps survive a failed
  // attempt — retry resumes at the FAILED step only, never
  // restarts from step one. adapter.checkpoint is shared
  // across persistentRetry attempts of the same task.
  const checkpoint = adapter.checkpoint || (adapter.checkpoint = {});
  const ctx = { waits: 0, scrolls: 0, typed: false, searched: false,
    clickedResult: false, adWaits: 0, history: [], ...checkpoint };
  const saveCheckpoint = () => {
    for (const k of ["typed", "searched", "boxClicked", "clickedResult", "enterRetry", "opened", "searchClicks", "captchaTried"])
      checkpoint[k] = ctx[k] || false;
  };
  let snap = await run.settle(opts.hint || "", opts.host || "",
    opts.narration || "Looking at the screen.");
  // Failed site-open: the tab is still on the OLD site (or no
  // page at all). NEVER click/type/search there — that acted on
  // the wrong website. Stop; retry may reopen, never act here.
  if (opts.host && (!snap || !hostMatches(snap.url, opts.host))) {
    return { ok: false, siteOpenFailed: true, snap, decisions, ctx,
      message: `The site didn't open — the tab is still on ${snap && snap.url ? snap.url : "the previous page"}, so I didn't click or type anything there.` };
  }
  const seen = new Map();
  // Ad countdown/unskippable waits are time passing, not work
  // steps: they must not eat the step budget (a 30s ad used to
  // exhaust play-song's 30 steps, then retry reloaded the ad).
  // Bounded instead by adWaits + deadline; hard iteration cap.
  let stepsUsed = 0;
  for (let i = 0; stepsUsed < maxSteps && i < maxSteps + 120; i++) {
    // New command / Stop cancels THIS task at the next step;
    // persistent retry belongs to the current task only.
    if (taskCancelled(adapter)) return cancelledStepResult(run, decisions, ctx);
    if (Date.now() > deadline) return { ok:false, snap, decisions, ctx, message:"I tried different ways reading the screen each time and this is genuinely blocked — time limit reached without verification." };
    const decision = decide(snap, ctx) || { type: "fail",
      reason: "Screen parh kar agla step samajh nahi aaya.",
      message: "I read the screen but couldn't decide the next step, so I stopped instead of guessing." };
    saveCheckpoint();
    const record = { step: i + 1, screen: screenSummary(snap),
      action: decision.type, label: decision.label || "",
      reason: decision.reason || "" };
    decisions.push(record);
    if (!(decision.type === "wait" && decision.ad)) stepsUsed++;
    await run.decide(record);
    if (decision.type === "done")
      return { ok: true, snap, decisions, ctx, message: decision.message || "" };
    if (decision.type === "fail") {
      // Zain rule: until the task is completely performed,
      // Kelik does not stop trying. Only verified done, user
      // stop, permission, hard captcha, login secure card or
      // payment approval stops it. Varied strategies, screen
      // re-read every attempt, progress narrated.
      const blocked = decision.askUser || /captcha|password|secure card|payment|permission|log ?in|sign ?in/i.test(`${decision.reason||""} ${decision.message||""}`);
      ctx.retries = (ctx.retries || 0) + 1;
      if (blocked || ctx.retries > 3 || Date.now() > deadline)
        return { ok: false, snap, decisions, ctx,
          resumeState: decision.resumeState || undefined,
          message: (decision.message || "I stopped instead of guessing.")
            + (blocked ? "" : ` I tried ${ctx.retries} different ways, reading the screen each time, and this is genuinely blocked: ${decision.reason || "the page did not change"}.`),
          askUser: Boolean(decision.askUser) };
      // Stuck: alternate route from current screen first —
      // scroll to other elements, browser Back/history, then
      // resume from checkpoint (completed steps never redo).
      // Zain PC: ad-skip recovery scrolled the page away from
      // the player. Flows that pass noScroll (skip ad) recover
      // by wait/reload only — never scroll, never Back.
      const strategies = opts.noScroll
        ? ["wait", "reload", "wait"]
        : ["wait", "scroll", "back"];
      const strategy = strategies[(ctx.retries - 1) % strategies.length];
      await run.narrate(`Abhi pura nahi hua, ruk nahi raha — doosra tareeqa try kar raha hun (${ctx.retries}). Screen phir parh raha hun.`);
      if (strategy === "scroll" && typeof adapter.scroll === "function") await adapter.scroll("down").catch(() => null);
      if (strategy === "scroll-up" && typeof adapter.scroll === "function") await adapter.scroll("up").catch(() => null);
      if (strategy === "reload" && typeof adapter.reload === "function") { await adapter.reload().catch(() => null); await sleep(1200); }
      if (strategy === "back" && typeof adapter.back === "function") {
        await run.narrate("Yahan atak gaya hun — Back ja kar doosre raste se wahi step resume kar raha hun, shuru se nahi.");
        await adapter.back().catch(() => null); await sleep(900);
      }
      // Never reset completed steps: resume at the failed
      // step only (checkpoint). Only wait counters refresh.
      ctx.waits = 0; ctx.scrolls = 0;
      await sleep(adapter.settleMs ?? 700);
      snap = await run.snapshot(opts.hint || "", "Checking what changed.");
      continue;
    }
    const key = `${decision.type}:${decision.label || ""}`;
    const repeats = (seen.get(key) || 0) + 1;
    seen.set(key, repeats);
    if (repeats > 3 && decision.type !== "wait") {
      ctx.retries = (ctx.retries || 0) + 1;
      if (ctx.retries > 3 || Date.now() > deadline)
        return { ok: false, snap, decisions, ctx,
          message: `I tried "${decision.label}" and other ways ${ctx.retries} times, reading the screen each time, and it is genuinely blocked — the screen did not change.` };
      await run.narrate(`Ye tareeqa kaam nahi kiya, ruk nahi raha — screen parh kar doosra tareeqa try kar raha hun (${ctx.retries}).`);
      ctx.waits = 0; // completed steps stay checkpointed
      if (!/skip/i.test(decision.label || "") && typeof adapter.scroll === "function") await adapter.scroll("down").catch(() => null);
      await sleep(adapter.settleMs ?? 700);
      snap = await run.snapshot(opts.hint || "", "Checking what changed.");
      continue;
    }
    const before = snap;
    let acted = true;
    if (decision.type === "click") {
      const r = await run.click(decision.element, decision.label,
        decision.reason);
      acted = r.clicked;
      if (acted && decision.ctx) Object.assign(ctx, decision.ctx);
      if (!acted) { ctx.retries = (ctx.retries || 0) + 1; ctx.boxClicked = false;
        await run.narrate(`Click confirm nahi hua, ruk nahi raha — screen parh kar phir try kar raha hun (${ctx.retries}).`); }
    } else if (decision.type === "type") {
      const r = await run.type(decision.element, decision.label,
        decision.text, decision.reason, decision.opts || {});
      acted = r.typed && r.verified;
      if (acted && decision.ctx) Object.assign(ctx, decision.ctx);
      if (!acted) { ctx.retries = (ctx.retries || 0) + 1; ctx.typed = false;
        await run.narrate(`Likha confirm nahi hua, ruk nahi raha — screen parh kar phir likh raha hun (${ctx.retries}).`); }
    } else if (decision.type === "typeLabel") {
      const r = await run.type(null, decision.label, decision.text,
        decision.reason, decision.opts || {});
      acted = r.typed && r.verified;
      if (acted && decision.ctx) Object.assign(ctx, decision.ctx);
      if (!acted) { ctx.retries = (ctx.retries || 0) + 1; ctx.typed = false;
        await run.narrate(`Likha confirm nahi hua, ruk nahi raha — screen parh kar phir try kar raha hun (${ctx.retries}).`); }
    } else if (decision.type === "scroll") {
      if (decision.ctx) Object.assign(ctx, decision.ctx);
      ctx.scrolls++;
      if (typeof adapter.scroll === "function")
        await adapter.scroll(decision.direction || "down").catch(() => null);
      else if (typeof adapter.clickLabel === "function") { /* no scroll route: wait instead */ }
    } else if (decision.type === "captcha") {
      ctx.captchaTried = true;
      const r = typeof adapter.tryCaptchaCheckbox === "function"
        ? await adapter.tryCaptchaCheckbox().catch(() => null) : null;
      record.captcha = r || { attempted: false, solved: false };
      if (!r || !r.solved)
        return { ok: false, snap, decisions, ctx, askUser: true,
          resumeState: { type: "captcha", flow: "decision-loop",
            origin: originOf(snap && snap.url), captchaTried: true },
          message: r && r.puzzle
            ? "The captcha turned into a picture puzzle — I won't guess those. Please solve it yourself, then ask me again and I'll continue from here."
            : "I tried ticking the captcha checkbox, but it didn't verify, so I won't claim it's solved. Please complete it yourself, then ask me again and I'll continue." };
    } else if (decision.type === "reload") {
      if (decision.ctx) Object.assign(ctx, decision.ctx);
      ctx.reloads = (ctx.reloads || 0) + 1;
      if (typeof adapter.reload === "function")
        await adapter.reload().catch(() => null);
      await sleep(1500);
    } else if (decision.type === "wait") {
      if (decision.ctx) Object.assign(ctx, decision.ctx);
      ctx.waits++;
      if (decision.ad) ctx.adWaits++;
      await sleep(adapter.settleMs ?? 700);
    }
    ctx.history.push(record);
    snap = await run.snapshot(opts.hint || "", "Checking what changed.");
    record.changed = screenChanged(before, snap);
    if (record.changed && decision.type !== "wait") ctx.waits = 0;
    if (!snap && i > 2)
      return { ok: false, snap, decisions, ctx,
        message: "The page stopped responding, so I stopped instead of guessing." };
  }
  return { ok: false, snap, decisions, ctx,
    message: "I kept reading the screen and trying, but couldn't finish this step by step. The page is on screen — tell me what you see." };
}

/** YouTube ad state from the snapshot (Zain: "ad skip nh kar
 * sakta video main"). Sources, strongest first: semantic
 * blockers.ad from the page (player ad-showing + visible
 * Skip/countdown/overlay), then visible element names, then
 * page text on a watch page. A Sponsored listing on results
 * is NOT a playing ad. Only YouTube's own Skip button is
 * ever clicked — no adblock bypass, no seek past an ad. */
function youtubeAdState(snap) {
  const els = (snap && snap.elements) || [];
  const blocker = (snap && snap.blockers && snap.blockers.ad) || null;
  const text = `${(snap && snap.title) || ""} ${(snap && snap.text) || ""}`;
  const onWatch = /youtube\.com\/(watch|shorts\/)/.test(String((snap && snap.url) || ""));
  const skip = findElement(snap,
    [/^skip( ad| ads)?$/, /^skip intro$/], { clickable: true });
  const countdownEl = els.find((e) => /^skip (ads? )?in \d+/i.test(String(e.name ?? e.text ?? "").trim()));
  const cdText = text.match(/\b(?:skip (?:ads? )?in|video will begin in|ad ends in) (\d{1,2})\b/i);
  const countdownSeconds = blocker && blocker.skipInSeconds != null
    ? blocker.skipInSeconds
    : countdownEl ? Number(String(countdownEl.name ?? countdownEl.text).match(/\d+/)[0])
    : cdText ? Number(cdText[1]) : null;
  const overlayClose = findElement(snap, [/^close ad$/], { clickable: true });
  const overlay = Boolean((blocker && blocker.overlay) || overlayClose);
  const mute = findElement(snap, [/^mute\b/], { clickable: true });
  const unmute = findElement(snap, [/^unmute\b/], { clickable: true });
  const textAd = onWatch
    && /\b(sponsored|ad\s*·|advertisement|skip ad|your video will begin|video will play after ad|ad ends in)\b/i.test(text);
  const showing = Boolean((blocker && blocker.showing) || skip
    || countdownSeconds != null || textAd);
  return { showing, overlay, overlayClose, skip,
    // Semantic blocker says Skip is on screen even when the
    // element slice missed the button itself: the label finder
    // then clicks it directly in the DOM (Zain PC fail).
    blockerSkipAvailable: Boolean(blocker && blocker.skipAvailable),
    blockerOverlayClose: Boolean(blocker && blocker.overlayClose),
    skipAvailable: Boolean((skip || (blocker && blocker.skipAvailable))
      && countdownSeconds == null),
    countdownSeconds, mute, unmute,
    muted: snap && snap.video && snap.video.muted != null
      ? Boolean(snap.video.muted)
      : blocker && blocker.muted != null ? Boolean(blocker.muted) : null,
    remainingSeconds: blocker ? blocker.remainingSeconds : undefined };
}

/** Common unexpected-screen decisions: cookie/popup/captcha/login/ad. */
function unexpectedScreenDecision(snap, ctx) {
  if (!snap) return { type: "wait", reason: "Page abhi load ho raha hai, screen phir parhta hun." };
  if (/^chrome-error:/.test(String(snap.url || ""))
    || /\bERR_[A-Z_]+\b|no internet|site can.t be reached|page isn.t working/i.test(`${snap.title || ""} ${snap.text || ""}`))
    return { type: "fail",
      reason: "Screen par page load error hai, website khuli hi nahi — search bar ka jhooth nahi bolunga.",
      message: "The page didn't load (browser load error on screen), so I couldn't search or play anything. Check the connection and ask me again." };
  if (snap.blockers && snap.blockers.captcha) {
    // Zain: user watches Kelik work — tick a simple checkbox
    // first; puzzle/unverified stops and asks the user.
    if (!ctx.captchaTried)
      return { type: "captcha", label: "captcha checkbox",
        reason: "Screen par captcha hai, simple checkbox hai to main tick kar raha hun, tum dekh rahe ho." };
    return { type: "fail", askUser: true,
      resumeState: { type: "captcha", flow: "decision-loop",
        origin: originOf(snap && snap.url), captchaTried: true },
      reason: "Captcha checkbox se hal nahi hua, puzzle tumhara step hai.",
      message: "I tried the captcha checkbox, but it needs a puzzle solved — please solve it yourself, then ask me again and I'll continue step by step." };
  }
  const cookie = snap.blockers && snap.blockers.cookie;
  if (cookie) {
    // Bottom/top cookie BAR (fixed strip, not a modal) counts
    // too: it covers controls and intercepts clicks, so dismiss
    // it first whenever a reject/dismiss choice exists — even
    // when the snapshot did not mark it "blocking". Accept-only
    // non-blocking bar: leave it, never accept silently.
    const reject = findElement(snap,
      [/^reject( all)?$/, /^decline( all)?$/, /^refuse( all)?$/,
        /^only (necessary|essential)$/, /^(necessary|essential) only$/,
        /^continue without accepting$/, /^dismiss$/, /^no thanks$/],
      { clickable: true });
    if (reject) return { type: "click", element: reject, label: String(reject.name),
      reason: "Cookie banner screen rok raha hai, reject click kar raha hun (accept kabhi chupke se nahi)." };
    if (cookie.blocking) return { type: "fail", askUser: true,
      reason: "Cookie banner hai lekin reject ka button nahi dikha.",
      message: "A cookie banner is blocking the page and I couldn't find a Reject button, so I stopped instead of accepting tracking for you." };
  }
  // Ad handling (YouTube): overlay close, Skip button,
  // countdown wait (muted), verify ad gone before any
  // "playing" claim. Only the visible Skip button YouTube
  // itself offers is clicked — never an adblock bypass.
  const ad = youtubeAdState(snap);
  if (!ad.overlay) ctx.overlayClosed = false;
  if (ad.overlay && (ad.overlayClose || ad.blockerOverlayClose) && !ctx.overlayClosed)
    return { type: "click", element: ad.overlayClose || null, label: "Close ad",
      ctx: { overlayClosed: true },
      reason: "Video par ad ka overlay hai, uska Close button click kar raha hun." };
  if (ad.showing && ad.skipAvailable && (ad.skip || ad.blockerSkipAvailable)) {
    // One click, then WAIT for ad to clear — repeated clicks
    // + scrollIntoView scrolled page and held skip (Zain PC).
    if ((ctx.skipClicks || 0) >= 1 && (ctx.skipWaits || 0) < 3)
      return { type: "wait", ad: true, ctx: { skipWaits: (ctx.skipWaits || 0) + 1 },
        reason: "Skip click kar diya, ad clear honay ka wait kar raha hun — scroll ya hold nahi karunga." };
    if ((ctx.skipClicks || 0) >= 3)
      return { type: "wait", ad: true, reason: "Skip teen dafa try kiya, ab ad khatam honay ka wait hai." };
    // Varied retry: first click by snapshot element, a repeat
    // click goes through the label finder (fresh DOM search) —
    // never the identical route that already failed to clear it.
    return { type: "click",
      element: (ctx.skipClicks || 0) >= 1 ? null : (ad.skip || null),
      label: "Skip ad",
      ctx: { skipClicks: (ctx.skipClicks || 0) + 1, skipWaits: 0 },
      reason: "Ad chal raha hai aur Skip button dikh raha hai, ek click kar raha hun." };
  }
  if (ad.showing) {
    if (ctx.adWaits >= 45) return { type: "fail",
      reason: "Ad khatam nahi ho raha, video confirm nahi kar sakta.",
      message: "An ad is still playing and I couldn't skip it, so I can't confirm your video is playing yet. It is on screen." };
    // Countdown / unskippable: mute the ad (only if sound is
    // on and we have not muted already); unmuted again below
    // once the ad clears — user's own mute is never touched.
    if ((ad.mute || ad.muted === false) && ad.muted === false && !ctx.adMuted)
      return { type: "click", element: ad.mute || null, label: "Mute",
        ctx: { adMuted: true },
        reason: ad.countdownSeconds != null
          ? `Ad hai, Skip ${ad.countdownSeconds} second mein ayega — tab tak ad ki awaz band kar raha hun.`
          : "Ad chal raha hai, Skip abhi nahi — ad ki awaz band karke wait kar raha hun." };
    return { type: "wait", ad: true,
      // A fresh countdown means a NEW ad (double ad): the
      // next Skip gets its own click budget.
      ctx: ad.countdownSeconds != null ? { skipClicks: 0, skipWaits: 0 } : undefined,
      reason: ad.countdownSeconds != null
        ? `Ad chal raha hai, Skip ${ad.countdownSeconds} second mein ayega, wait kar raha hun.`
        : ad.remainingSeconds != null
          ? `Ad chal raha hai, takreeban ${ad.remainingSeconds} second bache hain — khatam honay ka wait hai, video abhi confirm nahi karunga.`
          : "Ad chal raha hai, Skip nahi dikha — khatam honay ka wait kar raha hun, video abhi confirm nahi karunga." };
  }
  if (!ad.showing && ctx.adMuted && (ad.unmute || ad.muted === true))
    return { type: "click", element: ad.unmute || null, label: "Unmute",
      ctx: { adMuted: false },
      reason: "Ad khatam ho gaya, awaz wapas on kar raha hun." };
  const popup = findElement(snap,
    [/^no thanks$/, /^not now$/, /^dismiss$/, /^close$/, /^got it$/],
    { clickable: true });
  if (popup && /\b(sign in|notifications|cookies|premium|try|get the app)\b/i.test(text))
    return { type: "click", element: popup, label: String(popup.name),
      reason: "Popup screen rok raha hai, band kar raha hun." };
  return null;
}

/** Song via decision loop: read screen, decide, act, verify. */
async function playSongOnce(adapter, song) {
  song = cleanSongQuery(song);
  const run = makeRunner(adapter);
  const query = /\bsong\b/i.test(song) ? song : `${song} song`;
  // Current-tab context: already on YouTube -> work there,
  // NO reload/navigation (form/video state preserved).
  const cur = await adapter.snapshot("youtube").catch(() => null);
  // Resume checkpoint from the actual screen: already on
  // results/watch means those steps are done, never redo them.
  adapter.checkpoint = adapter.checkpoint || {};
  if (cur && /youtube\.com\/results/.test(String(cur.url || ""))) {
    adapter.checkpoint.opened = true; adapter.checkpoint.typed = true; adapter.checkpoint.searched = true;
  }
  if (cur && !/youtube\.com\/(results|watch|shorts\/)/.test(String(cur.url || ""))) {
    // Typed but search never landed: resume at the search
    // icon step, never claim searched from a stale checkpoint.
    delete adapter.checkpoint.searched; delete adapter.checkpoint.enterRetry;
    delete adapter.checkpoint.searchClicks;
  }
  if (cur && /youtube\.com\/(watch|shorts\/)/.test(String(cur.url || ""))) {
    const words = norm(song).split(" ").filter((w) => w.length > 2 && w !== "song");
    if (words.some((w) => norm(cur.title || "").includes(w))) {
      adapter.checkpoint.opened = true; adapter.checkpoint.searched = true; adapter.checkpoint.clickedResult = true;
    } else {
      // Different video playing (playlist on the right): new
      // song starts from the visible screen, stale steps cleared.
      delete adapter.checkpoint.searched; delete adapter.checkpoint.clickedResult;
      delete adapter.checkpoint.typed; delete adapter.checkpoint.enterRetry;
      delete adapter.checkpoint.searchClicks; delete adapter.checkpoint.boxClicked;
    }
  }
  if (!cur || !/youtube\.com/.test(String(cur.url || ""))) {
    const opened = await run.open("https://www.youtube.com/", "Opening YouTube.");
    if (!opened.ok) return { ok: false, steps: run.steps, decisions: [],
      message: "I couldn't open YouTube. Nothing was played." };
  } else {
    await run.verify("current tab", true, `Kelik tab already on YouTube (${cur.title || cur.url}) — working there, your tabs untouched.`);
  }
  let resultTitle = "";
  const decide = (snap, ctx) => {
    const unexpected = unexpectedScreenDecision(snap, ctx);
    if (unexpected) return unexpected;
    const url = String(snap.url || "");
    const title = String(snap.title || "");
    const songWord = norm(song).split(" ").filter((w) => w.length > 2 && w !== "song")[0] || "";
    const onWatch = /youtube\.com\/(watch|shorts\/) /.test(url) || /youtube\.com\/watch/.test(url) || /youtube\.com\/shorts\//.test(url);
    const songWords = [...new Set(norm(song).split(" ").filter((w) => w.length > 2 && w !== "song"))];
    const titleMatches = songWords.length
      && songWords.filter((w) => norm(title).includes(w)).length / songWords.length >= 0.5;
    // YouTube player died ("Something went wrong. Refresh or
    // try again later." Zain PC): reload the page once/twice,
    // then Play + verify. Never claim playing over the error.
    if (/something went wrong/i.test(`${snap.title||""} ${snap.text||""}`) && (ctx.reloads || 0) < 2
        && typeof adapter.reload === "function")
      return { type: "reload",
        reason: "Video band ho gaya hai, page reload karke phir play kar raha hun." };
    const pause = findElement(snap, [/^pause( video)?$/], { clickable: true });
    const play = findElement(snap, [/^play( video)?$/], { clickable: true });
    if (onWatch || ctx.clickedResult) {
      if (titleMatches && snap.video && snap.video.paused === false) {
        const t = Number(snap.video.currentTime || 0);
        if (ctx.playTimeAt == null || t <= ctx.playTimeAt)
          return { type: "wait", ctx: { playTimeAt: ctx.playTimeAt == null ? t : ctx.playTimeAt },
            reason: "Video chal raha dikh raha hai, time aage barh raha hai ya nahi confirm kar raha hun." };
        return { type: "done", reason: `Screen par "${title}" chal raha hai, time ${ctx.playTimeAt}s se ${t}s tak aage barha — playing confirm.`,
          message: `Playing ${resultTitle || title} on YouTube now.` };
      }
      if (titleMatches && pause && !(snap.video && snap.video.paused === true))
        return { type: "done", reason: `Screen par "${title}" chal raha hai, Pause button dikh raha hai — gaana confirm ho gaya.`,
          message: `Playing ${resultTitle || title} on YouTube now.` };
      if (titleMatches && play)
        return { type: "click", element: play, label: "Play",
          reason: "Gaana screen par hai lekin ruka hua hai, Play click kar raha hun." };
      if (titleMatches)
        return ctx.waits < 6
          ? { type: "wait", reason: "Gaana khul gaya hai, playing confirm karne ke liye screen phir parhta hun." }
          : { type: "fail", reason: "Gaana khula hai lekin playing confirm nahi hua.",
              message: `I opened "${resultTitle || title}" step by step but couldn't confirm it's playing. It is on screen — press Play if it hasn't started.` };
      if (ctx.clickedResult && ctx.waits < 2)
        return { type: "wait", reason: "Result click ho gaya, screen par jo khula hai wo parh raha hun (ad bhi ho sakta hai)." };
      if (ctx.clickedResult) {
        // Wrong/other video: fall through to visible playlist
        // item, then search fallback — never just "not found".
        ctx.clickedResult = false; ctx.searched = false; ctx.typed = false;
        ctx.boxClicked = false; ctx.searchClicks = 0; ctx.enterRetry = false; ctx.waits = 0;
      }
    }
    if (/youtube\.com\/results/.test(url)) ctx.searched = true;
    if (!ctx.visibleTried && !ctx.typed) {
      const visible = visibleSongElement(snap, song);
      if (visible) {
        resultTitle = String(visible.name ?? visible.text).trim();
        return { type: "click", element: visible, label: resultTitle,
          ctx: { clickedResult: true, visibleTried: true },
          reason: `Screen par "${resultTitle}" dikh raha hai, usi par click kar raha hun — search ki zaroorat nahi.` };
      }
      ctx.visibleTried = true; // not visible: search fallback below
    }
    const best = ctx.searched ? bestVideoElement(snap, song) : null;
    if (best) {
      resultTitle = String(best.name ?? best.text).trim();
      return { type: "click", element: best, label: resultTitle,
        ctx: { clickedResult: true },
        reason: `Results screen par hain, "${resultTitle}" title se match karta hai, usi par click kar raha hun.` };
    }
    if (ctx.searched && !best) {
      if (!/youtube\.com\/results/.test(url) && !ctx.enterRetry) {
        const bx = findElement(snap, SEARCH_BOX, { textbox: true });
        if (bx) return { type: "type", element: bx, label: "search box", text: "",
          opts: { submit: "enter", keepValue: true }, ctx: { enterRetry: true },
          reason: "Results page load nahi hua, search box mein Enter dabaa kar phir confirm kar raha hun." };
      }
      if (ctx.scrolls < 1 && typeof adapter.scroll === "function")
        return { type: "scroll", direction: "down",
          reason: "Results mein match nahi dikha, neeche scroll karke phir screen parhta hun." };
      if (ctx.waits < 3)
        return { type: "wait", reason: "Results load ho rahe hain, screen phir parhta hun." };
      return { type: "fail", reason: "Results mein title match nahi mila, galat video click nahi karunga.",
        message: `I searched YouTube for "${query}" step by step, but no result title matched "${song}", so I didn't click a wrong video. The results are on screen — tell me which one.` };
    }
    const box = findElement(snap, SEARCH_BOX, { textbox: true })
      || findElement(snap, [/search/], { textbox: true });
    if (box) {
      const value = norm(box.value || "");
      if (ctx.typed && searchValueOk(query, box.value || "")) {
        const submit = searchSubmitDecision(snap, ctx, query, box);
        if (submit) return submit;
        ctx.searched = true; // icon x2 + Enter sent; verify below
      }
      if (!ctx.boxClicked)
        return { type: "click", element: box, label: "search box",
          ctx: { boxClicked: true },
          reason: "Screen par search bar dikh raha hai, mouse wahan le ja kar click kar raha hun." };
      return { type: "type", element: box, label: "search box", text: query,
        ctx: { typed: true, typeTries: (ctx.typeTries || 0) + 1 },
        reason: ctx.typed
          ? `Search bar mein sahi words nahi dikhe ("${box.value || ""}"), dobara "${query}" likh raha hun.`
          : `Search bar click ho gaya, ab us mein "${query}" likh raha hun.` };
    }
    if (ctx.waits < 12)
      return { type: "wait", reason: "Search bar abhi screen par nahi dikha, page load honay ka wait karke phir parhta hun." };
    return { type: "fail", reason: "Search bar screen par nahi mila.",
      message: "I opened YouTube but couldn't find its search bar, so I didn't type or click anything else." };
  };
  const out = await runDecisionLoop(run, adapter, decide,
    { hint: query, host: "youtube.com", narration: "Looking at YouTube.", maxSteps: 30 });
  await run.verify("video playing", out.ok,
    out.ok ? "It's playing." : "I couldn't confirm it's playing.");
  return { ok: out.ok, cancelled: Boolean(out.cancelled), steps: run.steps, decisions: out.decisions,
    title: resultTitle || undefined, message: out.message,
    verification: { verified: out.ok,
      evidence: out.ok
        ? `decision loop: screen read before every step, ad/skip handled, "${query}" searched by typing+click, title-matched result, playing verified on screen`
        : "decision loop stopped honestly; playing not confirmed on screen" } };
}

/** Web/site search via decision loop. */
async function searchOnce(adapter, query, opts = {}) {
  const run = makeRunner(adapter);
  const siteName = opts.siteName || "Google";
  const siteUrl = opts.siteUrl || "https://www.google.com/";
  const host = (() => { try { return new URL(siteUrl).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  const curPage = opts.currentPage ? null : await adapter.snapshot(siteName).catch(() => null);
  const alreadyThere = Boolean(curPage && host && String(curPage.url || "").includes(host));
  if (alreadyThere)
    await run.verify("current tab", true, `Kelik tab already on ${siteName} — working there, your tabs untouched.`);
  if (!opts.currentPage && !alreadyThere) {
    const opened = await run.open(siteUrl, `Opening ${siteName}.`);
    if (!opened.ok) return { ok: false, steps: run.steps, decisions: [],
      message: `I couldn't open ${siteName}. Nothing was searched.` };
  }
  const decide = (snap, ctx) => {
    const unexpected = unexpectedScreenDecision(snap, ctx);
    if (unexpected) return unexpected;
    const words = norm(query).split(" ").filter((w) => w.length > 2);
    // Results seen on screen = searched, even if the icon
    // click that got us here was never marked searched.
    if ((ctx.searchClicks || ctx.enterRetry)
      && (/[?&](q|search_query)=|\/results\b|\/search\b/.test(String(snap.url || ""))
        || (norm(query) && norm(snap.title || "").includes(norm(query)))))
      ctx.searched = true;
    if (ctx.searched) {
      const verified = /[?&](q|search_query)=|\/results\b|\/search\b/.test(String(snap.url || ""))
        || (norm(query) && norm(snap.title || "").includes(norm(query)));
      if (verified) return { type: "done",
        reason: `Results screen par dikh rahe hain ("${String(snap.title || "").slice(0, 80)}"), search confirm ho gaya.`,
        message: `Searching for ${query} in ${opts.where || "Kelik Browser"} — results are on screen.` };
      if (!ctx.enterRetry) {
        const bx = findElement(snap, SEARCH_BOX, { textbox: true });
        if (bx && searchValueOk(query, bx.value || ""))
          return { type: "type", element: bx, label: "search box", text: "",
            opts: { submit: "enter", keepValue: true }, ctx: { enterRetry: true },
            reason: "Results load nahi hue, search box mein Enter dabaa kar phir confirm kar raha hun." };
      }
      if (ctx.waits < 6) return { type: "wait",
        reason: "Search ho gaya hai, results load honay ka wait karke screen phir parhta hun." };
      return { type: "fail", reason: "Results screen par confirm nahi hue.",
        message: `I searched ${siteName} for "${query}" step by step but couldn't confirm results loaded.` };
    }
    const box = findElement(snap, SEARCH_BOX, { textbox: true })
      || findElement(snap, [/search/], { textbox: true });
    if (box) {
      const value = norm(box.value || "");
      if (ctx.typed && searchValueOk(query, box.value || "")) {
        const submit = searchSubmitDecision(snap, ctx, query, box);
        if (submit) return submit;
        ctx.searched = true; // icon x2 + Enter sent; verify below
      }
      if (!ctx.boxClicked)
        return { type: "click", element: box, label: "search box",
          ctx: { boxClicked: true },
          reason: "Screen par search bar dikh raha hai, mouse wahan le ja kar click kar raha hun." };
      return { type: "type", element: box, label: "search box", text: query,
        ctx: { typed: true, typeTries: (ctx.typeTries || 0) + 1 },
        reason: ctx.typed
          ? `Search bar mein sahi words nahi dikhe ("${box.value || ""}"), dobara "${query}" likh raha hun.`
          : `Search bar click ho gaya, ab us mein "${query}" likh raha hun.` };
    }
    if (ctx.waits >= 2 && typeof adapter.typeLabel === "function" && !ctx.typed)
      return { type: "typeLabel", label: "search box", text: query,
        opts: { submit: "enter" }, ctx: { typed: true, searched: true },
        reason: "Screen snapshot mein search bar nahi aaya, page ke search finder se likh raha hun aur phir screen parh kar verify karunga." };
    if (ctx.waits < 12)
      return { type: "wait", reason: "Search bar abhi screen par nahi dikha, page load honay ka wait karke phir parhta hun." };
    return { type: "fail", reason: "Search bar screen par nahi mila.",
      message: `I opened ${siteName} but couldn't find its search bar, so I didn't type or click anything else.` };
  };
  const out = await runDecisionLoop(run, adapter, decide,
    { hint: query, host: opts.currentPage ? "" : host,
      narration: `Looking at ${siteName}.`, maxSteps: 24 });
  await run.verify("results", out.ok,
    out.ok ? "Results are on screen." : "I couldn't confirm the results.");
  return { ok: out.ok, cancelled: Boolean(out.cancelled), steps: run.steps, decisions: out.decisions,
    message: out.message,
    verification: { verified: out.ok,
      evidence: out.ok
        ? `decision loop search on ${siteName}: screen read before every step, typed query, Search click, results verified on screen`
        : "decision loop stopped honestly; results not confirmed" } };
}

/** "search icon py click karo": click Search on current tab,
 * verify page/results actually changed; Enter fallback. */
async function clickSearchStepByStep(adapter) {
  const run = makeRunner(adapter);
  const before = await adapter.snapshot("search").catch(() => null);
  if (!before) return { ok: false, steps: run.steps,
    message: "I couldn't read the current tab, so I didn't click anything." };
  const decide = (snap, ctx) => {
    const changed = String(snap.url || "") !== String(before.url || "")
      || /results|search_query|[?&]q=/.test(String(snap.url || ""));
    if (ctx.clicked && changed) return { type: "done",
      reason: `Search click ke baad page badal gaya (${snap.title || snap.url}), results load confirm.`,
      message: "Clicked the Search icon — the results page loaded." };
    if (ctx.clicked && (ctx.searchClicks || 0) < 2 && !changed) {
      const b2 = findSearchButton(snap);
      if (b2) return { type: "click", element: b2, label: "Search button",
        ctx: { searchClicks: (ctx.searchClicks || 0) + 1 },
        reason: "Search icon click ke baad page nahi badla, fresh screen parh kar icon par dobara click kar raha hun." };
    }
    if (ctx.clicked && ctx.waits < 2) return { type: "wait",
      reason: "Search click ho gaya, results load honay ka wait karke screen phir parhta hun." };
    if (ctx.clicked && !ctx.enterRetry) {
      const bx = findElement(snap, SEARCH_BOX, { textbox: true });
      if (bx) return { type: "type", element: bx, label: "search box", text: "",
        opts: { submit: "enter", keepValue: true }, ctx: { enterRetry: true },
        reason: "Search click se page load nahi hua, Enter dabaa kar phir confirm kar raha hun." };
    }
    if (ctx.clicked) return { type: "fail",
      reason: "Search click aur Enter ke baad bhi results load confirm nahi hue.",
      message: "I clicked Search and pressed Enter, but the results page didn't load. The page is on screen — tell me what you see." };
    const button = findSearchButton(snap);
    if (button) return { type: "click", element: button, label: "Search button",
      ctx: { clicked: true, searchClicks: 1 }, reason: "Screen par Search icon dikh raha hai, mouse wahan le ja kar click kar raha hun." };
    const bx = findElement(snap, SEARCH_BOX, { textbox: true });
    if (bx) return { type: "type", element: bx, label: "search box", text: "",
      opts: { submit: "enter", keepValue: true }, ctx: { clicked: true, enterRetry: true },
      reason: "Search icon nahi dikha, search box mein Enter dabaa raha hun." };
    return { type: "fail", reason: "Screen par search icon ya search box nahi mila.",
      message: "I couldn't find a Search icon or search box on this tab. Nothing was clicked." };
  };
  const out = await runDecisionLoop(run, adapter, decide,
    { hint: "search", host: "", narration: "Looking at this tab.", maxSteps: 14 });
  return { ok: out.ok, cancelled: Boolean(out.cancelled), steps: run.steps, decisions: out.decisions, message: out.message,
    verification: { verified: out.ok, evidence: out.ok
      ? "Search clicked on current tab, results page change verified on screen"
      : "search click not confirmed on screen" } };
}

/** Gmail sent evidence from one snapshot. Strong toast only —
 * bare "Sent"/"Undo" in the folder list is NOT proof (the old
 * regex matched the Sent folder itself). Compose-closed (Send
 * button + draft fields gone) is supporting evidence; an error
 * banner is negative evidence. `beforeText` guards a stale
 * toast from a previous send. */
function gmailSentEvidence(snap, draft = {}, beforeText = "") {
  if (!snap) return { toast: false, composeClosed: false, error: false, inSentList: false };
  const text = `${snap.title || ""} ${snap.text || ""}`;
  const toastRe = /\b(message sent|email sent|your message has been sent|message has been sent)\b/i;
  const toast = toastRe.test(text) && !toastRe.test(String(beforeText || ""));
  const els = snap.elements || [];
  const composeOpen = Boolean(findElement(snap, [/^send$/], { clickable: true }))
    || els.some((e) => /recipients|message body/i.test(String(e.name ?? e.text ?? "")));
  const error = /\b(couldn'?t send|failed to send|error sending|please specify at least one recipient|address not found|delivery (failed|incomplete))\b/i.test(text);
  const subject = norm(draft.subject || "");
  const to = norm(String(draft.to || "").split("@")[0]);
  const inSentList = /#sent\b|\/sent\b/i.test(String(snap.url || ""))
    && Boolean((subject && norm(text).includes(subject)) || (to && norm(text).includes(to)));
  return { toast, composeClosed: !composeOpen, error, inSentList };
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
  if (inbox && !hostMatches(inbox.url, "google.com"))
    return { ok: false, siteOpenFailed: true, steps: run.steps,
      message: `Gmail didn't open — the tab is still on ${inbox.url || "the previous page"}, so I didn't click or type anything there. Nothing was sent.` };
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
  const beforeText = `${snap.title || ""} ${snap.text || ""}`;
  const sentClick = await run.click(send, "Send", "Sending, as you approved.");
  if (!sentClick.clicked) return { ok: false, steps: run.steps, message: "I couldn't click Send. The draft is still on screen." };
  // Poll for the toast: one settle snapshot can land before it
  // appears or after it fades. Toast + compose closed = sent.
  let evidence = { toast: false, composeClosed: false, error: false, inSentList: false };
  let after = null;
  for (let i = 0; i < 10; i++) {
    after = i === 0
      ? await run.snapshot("message sent", "Checking it sent.")
      : await adapter.snapshot("message sent").catch(() => null);
    evidence = gmailSentEvidence(after, { to, subject, body }, beforeText);
    if (evidence.error) break;
    if (evidence.toast && evidence.composeClosed) break;
    if (evidence.composeClosed && i >= 3) break; // toast may have faded; Sent check below
    await sleep(adapter.settleMs ?? 600);
  }
  let verified = Boolean(evidence.toast && evidence.composeClosed && !evidence.error);
  let how = verified ? "Gmail 'Message sent' toast seen and compose closed" : "";
  if (!verified && !evidence.error && evidence.composeClosed && after) {
    // Toast missed/faded: open Sent (visible click) and look
    // for this subject/recipient in the list — real evidence,
    // not a guess. Only when compose actually closed.
    const sentLink = findElement(after, [/^sent$/], { clickable: true });
    if (sentLink) {
      const c = await run.click(sentLink, "Sent", "Checking the Sent folder.");
      if (c.clicked) {
        for (let i = 0; i < 6 && !verified; i++) {
          const list = await adapter.snapshot("sent").catch(() => null);
          const ev = gmailSentEvidence(list, { to, subject, body }, beforeText);
          if (ev.inSentList) { verified = true; how = "message found in Gmail Sent list (subject/recipient match)"; }
          else await sleep(adapter.settleMs ?? 600);
        }
      }
    }
  }
  await run.verify("sent confirmation", verified,
    verified ? "Sent — confirmed in Gmail." : "I couldn't confirm it sent.");
  return verified
    ? { ok: true, steps: run.steps, message: `Sent your email to ${to} — confirmed in Gmail.`,
        verification: { verified: true, evidence: `approved draft sent by Send click; ${how}` } }
    : { ok: false, steps: run.steps,
        message: evidence.error
          ? "I clicked Send after your approval, but Gmail showed a sending error, so it did not send. The draft/error is on screen — check it there."
          : "I clicked Send after your approval but couldn't confirm it sent (no sent toast, and it wasn't confirmed in Sent), so I won't claim it sent. Check Sent in Gmail.",
        verification: { verified: false, evidence: `Send clicked after approval; evidence=${JSON.stringify(evidence)}` } };
}


/** Facebook post evidence: posted text visible in feed and
 * composer closed (Post button gone), or a posted toast. */
function facebookPostEvidence(snap, text) {
  if (!snap) return { posted: false, composerOpen: false, error: false };
  const body = norm(`${snap.title || ""} ${snap.text || ""}`);
  const want = norm(text);
  const els = snap.elements || [];
  const composerOpen = Boolean(findElement(snap, [/^post$/], { clickable: true }))
    && els.some((e) => /create post|what s on your mind/i.test(String(e.name ?? e.text ?? "")));
  const error = /\b(couldn t post|failed to post|something went wrong|try again later)\b/.test(body);
  const toast = /\b(your post is now|post published|posted to)\b/.test(body);
  return { posted: Boolean(!error && ((want && body.includes(want) && !composerOpen) || toast)),
    composerOpen, error };
}

/**
 * Facebook post (Zain PC 2026-12-16): open Facebook home,
 * click "What's on your mind", type the quoted text, STOP
 * for approval, click Post, verify the text in the feed.
 * Never open-only, never ask the user what they see.
 */
async function facebookPostStepByStep(adapter, post = {}) {
  const run = makeRunner(adapter);
  const text = String(post.text || "").trim();
  if (!text) return { ok: false, askUser: true, steps: run.steps,
    message: "Post mein kya likhun? Text bata do, main Facebook khol kar likh dunga aur post karne se pehle tumhari approval lunga." };
  const opened = await run.open("https://www.facebook.com/", "Opening Facebook.");
  if (!opened.ok) return { ok: false, steps: run.steps, message: "I couldn't open Facebook. Nothing was posted." };
  let snap = await run.settle("what's on your mind", "facebook.com", "Looking at Facebook.");
  if (snap && !hostMatches(snap.url, "facebook.com"))
    return { ok: false, siteOpenFailed: true, steps: run.steps,
      message: `Facebook didn't open — the tab is still on ${snap.url || "the previous page"}, so I didn't click or type anything there. Nothing was posted.` };
  if (!snap || looksLikeLogin(snap)) return loginStop(run, "Facebook");
  const composer = findElement(snap, [/what s on your mind/, /create post/, /write something/])
    || findElement(snap, [/what s on your mind/], { clickable: true });
  if (!composer) return { ok: false, steps: run.steps,
    message: "I opened Facebook but couldn't find the post box (\"What's on your mind\"), so I didn't click anything else. Nothing was posted." };
  const clicked = await run.click(composer, "What's on your mind", "Clicking the post box.");
  if (!clicked.clicked) return { ok: false, steps: run.steps, message: "I couldn't click the Facebook post box. Nothing was posted." };
  snap = await run.settle("create post", "facebook.com", "Looking at the post box.");
  if (looksLikeLogin(snap)) return loginStop(run, "Facebook");
  const box = findElement(snap, [/what s on your mind/, /create post/, /write something/, /post/], { textbox: true })
    || findElement(snap, [/what s on your mind/, /create post/]);
  if (!box) return { ok: false, steps: run.steps,
    message: "The Facebook post box opened but I couldn't find where to type, so I stopped. Nothing was posted." };
  const typed = await run.type(box, "post text", text, "Writing your post.");
  if (!typed.typed || !typed.verified)
    return { ok: false, steps: run.steps,
      message: "I couldn't confirm your text is in the Facebook post box, so I stopped. Nothing was posted." };
  await run.ask("post approval", "Post is ready — I won't post until you approve it.");
  const approved = typeof adapter.askApproval === "function"
    ? await adapter.askApproval({
        title: "Post this on Facebook?",
        message: "Your Facebook post is written and ready.",
        detail: text, draft: { text },
      }).catch(() => false)
    : false;
  if (!approved) {
    return { ok: true, askUser: true, stoppedBeforeSend: true, steps: run.steps,
      draft: { text },
      message: "Your Facebook post is written on screen — I stopped before Post. Check it, then tell me to post it or press Post yourself.",
      verification: { verified: true, evidence: "composer clicked, quoted text typed and verified; stopped before Post for approval" } };
  }
  snap = await run.snapshot("post", "You approved — looking for Post.");
  const postBtn = findElement(snap, [/^post$/], { clickable: true });
  if (!postBtn) return { ok: false, steps: run.steps,
    message: "You approved, but I couldn't find the Post button. Your text is still in the box — nothing was posted." };
  const postClick = await run.click(postBtn, "Post", "Posting, as you approved.");
  if (!postClick.clicked) return { ok: false, steps: run.steps, message: "I couldn't click Post. Your text is still in the box." };
  let evidence = { posted: false, composerOpen: true, error: false };
  for (let i = 0; i < 10; i++) {
    const after = i === 0
      ? await run.snapshot("post", "Checking it posted.")
      : await adapter.snapshot("post").catch(() => null);
    evidence = facebookPostEvidence(after, text);
    if (evidence.posted || evidence.error) break;
    await sleep(adapter.settleMs ?? 600);
  }
  await run.verify("posted", evidence.posted,
    evidence.posted ? "Posted — confirmed on Facebook." : "I couldn't confirm it posted.");
  return evidence.posted
    ? { ok: true, steps: run.steps, message: "Posted on Facebook — confirmed, your text is showing in the feed.",
        verification: { verified: true, evidence: "approved post clicked; posted text visible and composer closed" } }
    : { ok: false, steps: run.steps,
        message: evidence.error
          ? "I clicked Post after your approval, but Facebook showed an error, so it did not post. Check the page."
          : "I clicked Post after your approval but couldn't confirm it posted, so I won't claim it did. Check your Facebook feed.",
        verification: { verified: false, evidence: `Post clicked after approval; evidence=${JSON.stringify(evidence)}` } };
}

/** Read the current page: snapshot and report title + text. */
async function readPageStepByStep(adapter) {
  const run = makeRunner(adapter);
  const snap = await run.settle("", "", "Reading the page.");
  if (!snap) return { ok: false, steps: run.steps,
    message: "I couldn't read this page — no browser page is open that I can see. Open a site first, then ask me to read it." };
  const title = String(snap.title || "").trim();
  const url = String(snap.url || "").trim();
  const text = String(snap.text || "").replace(/\s+/g, " ").trim().slice(0, 900);
  const names = [...new Set((snap.elements || [])
    .map((e) => String(e.name ?? e.text ?? "").trim()).filter((n) => n.length > 2))]
    .slice(0, 12);
  const verified = Boolean(title || text || names.length);
  await run.verify("page read", verified, verified ? "Page read." : "Nothing readable on the page.");
  if (!verified) return { ok: false, steps: run.steps,
    message: `The page ${url || ""} looks blank — no title or text I can read.`.trim(),
    verification: { verified: false, evidence: "snapshot had no title/text/elements" } };
  const parts = [];
  if (title) parts.push(`Page: ${title}${url ? ` (${url})` : ""}`);
  if (text) parts.push(text);
  else if (names.length) parts.push(`On it: ${names.join(", ")}`);
  return { ok: true, steps: run.steps, message: parts.join("\n"),
    verification: { verified: true, evidence: `snapshot read: title=${title ? "yes" : "no"}, textChars=${text.length}, elements=${(snap.elements || []).length}` } };
}

/** Subscribe on the current page: snapshot -> cursor click -> verify state. */
async function subscribeStepByStep(adapter) {
  const run = makeRunner(adapter);
  const snap = await run.settle("subscribe", "", "Looking at the page.");
  if (!snap) return { ok: false, steps: run.steps, message: "No Kelik page is open to subscribe on yet — open the video first (say \"open YouTube\"), then say \"click subscribe\" and I'll click it on that page." };
  if (looksLikeLogin(snap)) return loginStop(run, "This page");
  const already = findElement(snap, [/^subscribed/], { clickable: true });
  if (already) return { ok: true, steps: run.steps, message: "You're already subscribed here.",
    verification: { verified: true, evidence: "Subscribed state already showing" } };
  const btn = findElement(snap, [/^subscribe( to .*)?$/], { clickable: true });
  // Snapshot slice can miss Subscribe below the fold: the
  // click-finder scans the whole page (and refuses Subscribed/
  // Unsubscribe). Only when no subscribed state was seen.
  const clicked = btn
    ? await run.click(btn, "Subscribe", "Moving to Subscribe.")
    : await run.click(null, "Subscribe", "Moving to Subscribe.");
  if (!btn && !clicked.clicked) return { ok: false, steps: run.steps,
    message: `I looked on this page (${snap.title || snap.url || "current page"}) but couldn't find a Subscribe button. Open the video/channel page first, then say "click subscribe". Nothing was clicked.` };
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


/** "change song" / "next song" on the page already playing
 * (Zain PC 2026-12-16: it searched for a song called
 * "change"). Current-page only: Next button first, else the
 * first up-next/related watch item that is not the current
 * video. Verify the video actually changed. Never searches. */
async function nextSongStepByStep(adapter) {
  const run = makeRunner(adapter);
  const snap = await run.settle("next song", "", "Looking at the playing page.");
  if (!snap) return { ok: false, steps: run.steps,
    message: "No song page is open yet — open a song first, then say \"change song\" and I'll move to the next one on that page." };
  const curV = (String(snap.url || "").match(/[?&]v=([\w-]+)/) || [])[1] || "";
  const nextBtn = findElement(snap, [/^next( video| track| song)?$/], { clickable: true });
  let target = nextBtn; let label = "Next";
  if (!target) {
    const items = (snap.elements || []).filter((e) => {
      if (!isClickable(e)) return false;
      const href = String(e.href || "");
      const name = elName(e);
      if (!/youtube\.com\/watch|[?&]v=/.test(href)) return false;
      if (/youtube\.com\/shorts\//.test(href)) return false;
      if (curV && href.includes(`v=${curV}`)) return false;
      if (name.length < 4) return false;
      if (/^(home|shorts|subscriptions|library|history|search|subscribe|sign in|menu|settings|notifications)$/.test(name)) return false;
      if (/sponsored|\bad\b/.test(name)) return false;
      return true;
    });
    target = items.find((e) => e.inViewport !== false) || items[0] || null;
    label = target ? String(target.name ?? target.text ?? "next video").slice(0, 80) : "Next";
  }
  if (!target) return { ok: false, steps: run.steps,
    message: `I looked on this page (${snap.title || snap.url || "current page"}) but couldn't see a Next button or an up-next song. Open a song first, or tell me the next song's name and I'll play that.` };
  const clicked = await run.click(target, label, "Changing to the next song.");
  if (!clicked.clicked) return { ok: false, steps: run.steps,
    message: "I found the next song but couldn't click it. Nothing else was clicked." };
  const after = await run.settle("pause", "", "Checking the song changed.");
  const afterV = after ? (String(after.url || "").match(/[?&]v=([\w-]+)/) || [])[1] || "" : "";
  const changed = Boolean(after) && ((curV && afterV && afterV !== curV)
    || (after.title && snap.title && after.title !== snap.title)
    || clicked.verified);
  const playing = Boolean(after) && ((after.video && after.video.paused === false)
    || Boolean(findElement(after, [/^pause( video)?$/], { clickable: true })));
  await run.verify("song changed", changed, changed ? "Song changed." : "Song change not confirmed.");
  if (!changed) return { ok: false, steps: run.steps,
    message: "I clicked for the next song but the page didn't show a different song, so I can't confirm it changed. It is on screen — tell me what you see.",
    verification: { verified: false, evidence: "next clicked; video/title change not observed" } };
  return { ok: true, steps: run.steps,
    message: playing ? `Changed — now playing: ${after.title || label}` : `Changed to the next song: ${after.title || label}`,
    verification: { verified: true, evidence: `video changed on screen${playing ? "; playing verified" : ""}` } };
}

const SAFE_FIELD_PATTERNS = [
  ["email", [/e ?mail/], "email"],
  ["name", [/full name/, /^name$/, /your name/], "name"],
  ["phone", [/phone/, /mobile/], "phone number"],
  ["username", [/user ?name/], "username"],
];

/** Shared user-step stops: captcha puzzle, passkey, 2FA.
 * Each carries resumeState so "continue" after the user does
 * their step resumes THIS page/flow — never a fresh tab, never
 * retyping what is already filled. Kelik never types codes and
 * never asks for a password on these screens. */
async function authUserStop(run, adapter, snap, cls, resumeBase, where) {
  const resumeState = { ...resumeBase, type: cls.kind,
    origin: cls.origin || originOf(snap && snap.url), stage: cls.kind };
  if (cls.kind === "captcha") {
    const cap = typeof adapter.tryCaptchaCheckbox === "function"
      ? await adapter.tryCaptchaCheckbox().catch(() => null) : null;
    if (cap && cap.solved) return null; // caller re-reads screen
    await run.ask("captcha", "Captcha puzzle tumhara step hai.");
    return { ok: false, askUser: true, steps: run.steps,
      resumeState: { ...resumeState, captchaTried: true },
      message: `A captcha is showing ${where}. I tried the simple checkbox; please solve the puzzle yourself, then say continue and I'll resume from this same page — nothing will be retyped.`,
      verification: { verified: false, evidence: "captcha puzzle is the user's step; resume state saved" } };
  }
  if (cls.kind === "passkey") {
    await run.ask("passkey", "Passkey wala step tumhara hai.");
    return { ok: false, askUser: true, steps: run.steps, resumeState,
      message: `This is a passkey screen ${where} — that step is yours (fingerprint, face, Windows Hello or security key), so I won't ask for a password here. Complete it yourself, or choose "Try another way" to reach the password page, then say continue and I'll resume from this same page.`,
      verification: { verified: false, evidence: "passkey screen detected; secure card not asked; resume state saved" } };
  }
  if (cls.kind === "two-factor") {
    await run.ask("two-factor", "Verification code tumhara step hai.");
    return { ok: false, askUser: true, steps: run.steps, resumeState,
      message: `Two-factor verification is showing ${where} — enter the code or tap Yes on your phone yourself; I never type verification codes. Then say continue and I'll resume from this same page.`,
      verification: { verified: false, evidence: "2FA screen detected; code stays the user's; resume state saved" } };
  }
  return undefined; // not a user-stop screen
}
function secureCardResult(run, snap, opts, message, evidence) {
  const cls = classifyAuthScreen(snap);
  return { ok: true, askUser: true, secureCard: true, sensitive: ["password"],
    steps: run.steps, message,
    secureOrigin: cls.origin || originOf(snap && snap.url),
    secureDestination: opts.destination || "chrome",
    secureSubmit: opts.submit === true,
    secureService: opts.serviceName || opts.siteName || "",
    authForm: "login",
    verification: { verified: true, evidence } };
}

/**
 * Registration: site home -> Sign up click -> safe fields one
 * by one -> STOP at the new password/OTP/captcha and before
 * the final submit (approval). Never a direct signup URL.
 * A login form already on the homepage is NOT the signup form:
 * Sign up / Create account is clicked first (Google: Sign in
 * -> Create account). Resume reuses the page the user left
 * (captcha solved) instead of reopening home.
 */
async function registrationStepByStep(adapter, opts = {}) {
  const run = makeRunner(adapter);
  const siteName = opts.siteName || "the site";
  const root = namedSiteUrl(opts.siteUrl || "");
  if (!root && !opts.resume) return { ok: false, steps: run.steps, message: `Tell me which website to register on, like facebook.com — I'll open it and click Sign up step by step.` };
  const resumeBase = { flow: "register-account", siteName,
    siteUrl: root || opts.siteUrl || "", destination: opts.destination || "" };
  let snap;
  if (opts.resume) {
    snap = await run.settle("sign up register", "", "Resuming on the same page.");
  } else {
    const opened = await run.open(root, `Opening ${siteName}.`);
    if (!opened.ok) return { ok: false, steps: run.steps, message: `I couldn't open ${siteName}. Nothing was registered.` };
    const host = new URL(root).hostname.replace(/^www\./, "");
    snap = await run.settle("sign up register", host, "Looking at the page.");
  }
  if (!snap) return { ok: false, steps: run.steps, message: `${siteName} didn't load, so I couldn't start registration.` };
  for (let hop = 0; hop < 4; hop += 1) {
    const cls = classifyAuthScreen(snap);
    if (["captcha", "passkey", "two-factor"].includes(cls.kind)) {
      const stop = await authUserStop(run, adapter, snap, cls, resumeBase, `on ${siteName}`);
      if (stop) return stop;
      snap = await run.settle("sign up register", "", "Checking after captcha.");
      if (!snap) break;
      continue;
    }
    if (cls.authForm.kind === "signup") break;
    // Not a signup form yet (login form / homepage / chooser):
    // click Sign up / Create account — never fill a login form
    // and call it registration.
    const signUp = findElement(snap,
      [/^sign up/, /^register/, /create (an? |a new |your )?account/, /^create new account$/, /^join now$/],
      { clickable: true });
    if (signUp) {
      const clicked = await run.click(signUp, "Sign up", "Clicking Sign up.");
      if (!clicked.clicked) return { ok: false, steps: run.steps, message: `I couldn't click Sign up on ${siteName}.` };
      snap = await run.settle("email name password", "", "Looking at the form.");
      if (!snap) return { ok: false, steps: run.steps, message: "The sign-up form didn't load, so I stopped there." };
      continue;
    }
    // Google shape: no Sign up on the home page — Sign in first,
    // then Create account on the sign-in/chooser screen.
    const signIn = findElement(snap, [/^sign in$/, /^log in$/, /sign in/], { clickable: true });
    if (signIn && hop === 0) {
      const clicked = await run.click(signIn, "Sign in", "Clicking Sign in to reach Create account.");
      if (!clicked.clicked) break;
      snap = await run.settle("create account", "", "Looking for Create account.");
      if (!snap) break;
      continue;
    }
    break;
  }
  if (!snap) return { ok: false, steps: run.steps, message: "The sign-up form didn't load, so I stopped there." };
  const form = classifyAuthForm(snap);
  if (form.kind === "login")
    return { ok: false, askUser: true, steps: run.steps,
      message: `I opened ${siteName} but only found its login form, not a sign-up form, so I didn't fill anything — filling a login form would not create an account. Point me at the Sign up / Create account button and I'll continue.`,
      verification: { verified: false, evidence: "login form distinguished from signup form; nothing filled" } };
  const details = opts.details || {};
  const filled = [];
  for (const [key, patterns, pretty] of SAFE_FIELD_PATTERNS) {
    const value = String(details[key] || "").trim();
    if (!value) continue;
    const el = findElement(snap, patterns, { textbox: true });
    if (!el || el.type === "password") continue;
    if (String(el.value || "") === value) { filled.push(pretty); continue; }
    const typed = await run.type(el, pretty, value, `Typing your ${pretty}.`);
    if (typed.typed && typed.verified) filled.push(pretty);
    snap = await run.snapshot(pretty, "Checking the form.");
    if (!snap) break;
  }
  const cls = snap ? classifyAuthScreen(snap) : { kind: "unknown" };
  if (snap && ["captcha", "passkey", "two-factor"].includes(cls.kind)) {
    const stop = await authUserStop(run, adapter, snap, cls, resumeBase, `on ${siteName}`);
    if (stop) return stop;
  }
  const sensitive = Boolean(snap) && ((snap.elements || []).some((e) => e.type === "password")
    || /verification code|one time code|\botp\b/i.test(String(snap.text || "")));
  await run.ask("password / submit approval",
    "Password and the final step are yours to approve.");
  const approved = !sensitive && form.kind === "signup"
    && typeof adapter.askApproval === "function"
    ? await adapter.askApproval({
        title: `Finish registering on ${siteName}?`,
        message: filled.length ? `Filled: ${filled.join(", ")}.` : "The sign-up form is open.",
        detail: "Kelik will click the final Register/Sign up button only if you approve.",
      }).catch(() => false)
    : false;
  if (!approved) {
    return { ok: true, askUser: true, stoppedBeforeSubmit: true, steps: run.steps,
      authForm: form.kind,
      message: `The ${siteName} sign-up form is open${filled.length ? ` and I filled your ${filled.join(", ")} step by step` : ""}. ${sensitive
        ? "Now type your new password yourself on the site (and confirm it if asked) — a new signup password never goes through the secure card, and I never type it — then press the final button."
        : "I stopped before the final button — check the form, then approve or press it yourself."}`,
      verification: { verified: true, evidence: "signup form reached by Sign up click (login form not filled); safe fields typed/verified; stopped before new password/submit" } };
  }
  const submit = findElement(snap,
    [/^sign up/, /^register/, /create (an? |a new |your )?account/, /^join now$/], { clickable: true });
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

function googleSignInSteps(serviceName = "Google") {
  return [
    { action: "open", narration: `Opening ${serviceName} in your Chrome.` },
    { action: "snapshot", narration: "Looking at the page." },
    { action: "cursor+click", target: "Sign in", narration: "Clicking Sign in." },
    { action: "cursor+click", target: "email box", narration: "Moving to the email box." },
    { action: "type", target: "email box", narration: "Typing your email." },
    { action: "cursor+click", target: "Next", narration: "Clicking Next." },
    { action: "ask_user", target: "secure card password", narration: "Password secure card se ayega." },
  ];
}

/**
 * Google sign-in in the user's own Chrome (extension adapter):
 * service home -> Sign in click -> [account chooser] -> email
 * type/verify -> Next -> password page = secure card.
 * Chooser: only the account the user named is clicked; with no
 * named account Kelik asks, never guesses. Passkey/2FA/captcha
 * are the user's step with resume state. Already signed in is
 * done. Resume reuses the current tab/page (captcha solved,
 * passkey/2FA done) — no reopen, no retyping. Never a direct
 * accounts.google.com URL shortcut.
 */
async function googleSignInStepByStep(adapter, opts = {}) {
  const run = makeRunner(adapter);
  const serviceName = opts.serviceName || "Google";
  const homeUrl = opts.homeUrl || "https://www.google.com/";
  const email = String(opts.email || "").trim();
  const resumeBase = { flow: "google-sign-in", service: opts.service || "",
    serviceName, homeUrl, email, submit: opts.submit === true,
    destination: "chrome" };
  let snap;
  if (opts.resume) {
    snap = await run.settle("sign in email password", "google.com", "Resuming on the same page in your Chrome.");
  } else {
    const opened = await run.open(homeUrl, `Opening ${serviceName} in your Chrome.`);
    if (!opened.ok) return { ok: false, steps: run.steps,
      message: `I couldn't open ${serviceName} in your Chrome. Nothing was typed.` };
    snap = await run.settle("sign in email", "google.com", "Looking at the page.");
  }
  if (!snap) return { ok: false, steps: run.steps,
    message: `${serviceName} didn't load in your Chrome, so I stopped instead of guessing.` };
  const screenText = (s) => `${(s && s.title) || ""} ${String((s && s.text) || "").slice(0, 1000)} ${(s && s.url) || ""}`;
  const signedIn = (s) => Boolean(s) && !looksLikeLogin(s)
    && (/mail\.google\.|drive\.google\.|calendar\.google\./i.test(String(s.url || ""))
      && /inbox|compose|my drive|calendar|search mail|new event/i.test(screenText(s)));
  const emailBox = (s) => findElement(s, [/email or phone/, /e ?mail/, /^email$/], { textbox: true })
    || (s.elements || []).find((e) => e.type === "email" && isTextbox(e)) || null;
  for (let hop = 0; hop < 6; hop += 1) {
    if (signedIn(snap)) {
      await run.verify("already signed in", true, "Already signed in.");
      return { ok: true, steps: run.steps,
        message: `You're already signed in to ${serviceName} in your Chrome — it's open there.`,
        verification: { verified: true, evidence: "service inbox/home visible in user Chrome; no login wall" } };
    }
    const cls = classifyAuthScreen(snap);
    if (cls.kind === "blocked")
      return { ok: false, askUser: true, steps: run.steps,
        message: `Google blocked sign-in in this Chrome window ("browser may not be secure"). I won't spoof that. Try your normal Chrome profile, or connect ${serviceName} in Settings → Connectors.`,
        verification: { verified: false, evidence: "Google secure-browser block seen in user Chrome" } };
    if (["captcha", "passkey", "two-factor"].includes(cls.kind)) {
      const stop = await authUserStop(run, adapter, snap, cls, resumeBase, "in your Chrome");
      if (stop) return stop;
      snap = await run.settle("password email", "google.com", "Checking after captcha.");
      if (!snap) break;
      continue;
    }
    if (cls.kind === "chooser") {
      const accounts = cls.accounts || [];
      const match = email
        ? (snap.elements || []).find((e) => isClickable(e)
            && elLabel(e).toLowerCase().includes(email.toLowerCase()))
        : null;
      if (match) {
        const clicked = await run.click(match, email, "Clicking your account.");
        if (!clicked.clicked) return { ok: false, steps: run.steps,
          message: `I saw your account ${email} in the chooser but couldn't click it. Nothing was typed.` };
        snap = await run.settle("password welcome", "google.com", "Looking for the password page.");
        if (!snap) break;
        continue;
      }
      if (email) {
        const another = findElement(snap, [/use another account/], { clickable: true });
        if (another) {
          const clicked = await run.click(another, "Use another account", "Clicking Use another account.");
          if (!clicked.clicked) break;
          snap = await run.settle("email or phone", "google.com", "Looking at the sign-in page.");
          if (!snap) break;
          continue;
        }
      }
      await run.ask("choose account", "Kaunsa account use karun?");
      return { ok: false, askUser: true, steps: run.steps,
        resumeState: { ...resumeBase, type: "chooser", stage: "chooser",
          origin: cls.origin },
        message: `Google is showing the account chooser in your Chrome${accounts.length ? ` (${accounts.join(", ")})` : ""}. Which account should I sign in with? Tell me the email and I'll click only that one — I won't guess.`,
        verification: { verified: false, evidence: "account chooser detected; no account guessed" } };
    }
    if (cls.kind === "password")
      return secureCardResult(run, snap, { ...opts, destination: "chrome" },
        `The ${serviceName} password page is open in your Chrome. Now type your password in the secure card below and press OK — I will fill the highlighted field in your Chrome and never store it.`,
        "password field reached in user Chrome; secure card bound to this origin");
    if (cls.kind === "signup")
      return { ok: false, askUser: true, steps: run.steps,
        message: `This is Google's create-account (sign-up) form, not sign-in, so I didn't fill it or ask for a password. Say "create a Google account" if you want sign-up, or go back to sign-in and say continue.`,
        verification: { verified: false, evidence: "signup form distinguished from login; nothing filled" } };
    const box = emailBox(snap);
    if (box) {
      if (!email) {
        await run.ask("email address", "Email address chahiye.");
        return { ok: false, askUser: true, steps: run.steps,
          resumeState: { ...resumeBase, type: "email", stage: "email", origin: cls.origin },
          message: `The ${serviceName} sign-in page is open in your Chrome. Which email should I put in? Tell me and I'll type it step by step.` };
      }
      if (String(box.value || "").trim().toLowerCase() !== email.toLowerCase()) {
        const typed = await run.type(box, "email box", email, "Typing your email.");
        if (!typed.typed || !typed.verified) return { ok: false, steps: run.steps,
          message: "I typed the email in your Chrome but couldn't confirm it's in the box, so I stopped before Next." };
        snap = await run.snapshot("next", "Checking the email.");
        if (!snap) break;
      }
      const next = findElement(snap, [/^next$/], { clickable: true });
      if (!next) return { ok: false, steps: run.steps,
        message: "Your email is in the box in your Chrome, but I couldn't find the Next button. Press Next yourself, then say continue." };
      const nextClick = await run.click(next, "Next", "Clicking Next.");
      if (!nextClick.clicked) return { ok: false, steps: run.steps,
        message: "Your email is typed in your Chrome, but I couldn't click Next. Press it yourself, then say continue." };
      snap = await run.settle("password welcome", "google.com", "Looking for the password page.");
      if (!snap) break;
      if (/couldn.t find your google account|enter a valid email/i.test(screenText(snap)))
        return { ok: false, steps: run.steps,
          message: `Google says it couldn't find that account for ${email}. Check the email and ask again — nothing else was typed.` };
      continue;
    }
    const signIn = findElement(snap, [/^sign in$/, /^log in$/, /sign in/], { clickable: true });
    if (signIn) {
      const clicked = await run.click(signIn, "Sign in", "Clicking Sign in.");
      if (!clicked.clicked) return { ok: false, steps: run.steps,
        message: `I saw Sign in in your Chrome but couldn't click it. Nothing was typed.` };
      snap = await run.settle("email or phone", "google.com", "Looking at the sign-in page.");
      if (!snap) break;
      continue;
    }
    break;
  }
  return { ok: false, steps: run.steps,
    message: `I opened ${serviceName} in your Chrome but the page isn't a sign-in, chooser, passkey or verification screen I recognise, so I stopped instead of guessing. The page is on screen — tell me what you see.` };
}

/**
 * Generic site login (Facebook etc.): site home -> Sign in
 * click if needed -> email/username -> Next if split form ->
 * password page = secure card. A signup form is never filled
 * as a login; captcha/passkey/2FA/chooser stop with resume
 * state. Resume reuses the current page.
 */
async function loginStepByStep(adapter, opts = {}) {
  const run = makeRunner(adapter);
  const siteName = opts.siteName || "the site";
  const root = namedSiteUrl(opts.siteUrl || "");
  const details = opts.details || {};
  const email = String(opts.email || details.email || "").trim();
  const resumeBase = { flow: "login", siteName, siteUrl: root || opts.siteUrl || "",
    email, submit: opts.submit === true, destination: opts.destination || "" };
  let snap;
  if (opts.resume) {
    snap = await run.settle("log in email password", "", "Resuming on the same page.");
  } else if (root) {
    const opened = await run.open(root, `Opening ${siteName}.`);
    if (!opened.ok) return { ok: false, steps: run.steps, message: `I couldn't open ${siteName}. Nothing was typed.` };
    snap = await run.settle("log in email password", new URL(root).hostname.replace(/^www\./, ""), "Looking at the page.");
  } else {
    snap = await run.settle("log in email password", "", "Looking at the page.");
  }
  if (!snap) return { ok: false, steps: run.steps, message: `${siteName} didn't load, so I couldn't start login.` };
  for (let hop = 0; hop < 6; hop += 1) {
    const cls = classifyAuthScreen(snap);
    if (["captcha", "passkey", "two-factor"].includes(cls.kind)) {
      const stop = await authUserStop(run, adapter, snap, cls, resumeBase, `on ${siteName}`);
      if (stop) return stop;
      snap = await run.settle("log in email password", "", "Checking after captcha.");
      if (!snap) break;
      continue;
    }
    if (cls.kind === "signup")
      return { ok: false, askUser: true, steps: run.steps, authForm: "signup",
        message: `This is ${siteName}'s sign-up form, not its login form, so I didn't fill it or ask for a password through the secure card. Say "sign up for ${siteName}" for registration, or open the login form and say continue.`,
        verification: { verified: false, evidence: "signup form distinguished from login form; nothing filled" } };
    if (cls.kind === "chooser") {
      const match = email
        ? (snap.elements || []).find((e) => isClickable(e)
            && elLabel(e).toLowerCase().includes(email.toLowerCase()))
        : null;
      if (match) {
        const clicked = await run.click(match, email, "Clicking your account.");
        if (!clicked.clicked) break;
        snap = await run.settle("password", "", "Looking for the password page.");
        if (!snap) break;
        continue;
      }
      await run.ask("choose account", "Kaunsa account use karun?");
      return { ok: false, askUser: true, steps: run.steps,
        resumeState: { ...resumeBase, type: "chooser", stage: "chooser", origin: cls.origin },
        message: `${siteName} is showing an account chooser${cls.accounts.length ? ` (${cls.accounts.join(", ")})` : ""}. Which account should I use? Tell me and I'll click only that one.`,
        verification: { verified: false, evidence: "account chooser detected; no account guessed" } };
    }
    const hasPw = cls.kind === "password";
    const emailEl = findElement(snap, [/email or phone/, /e ?mail/, /user ?name/, /phone/], { textbox: true });
    if (emailEl && (email || details.username)) {
      const value = email || details.username;
      if (String(emailEl.value || "").trim() !== value) {
        if (typeof adapter.fillForm === "function") {
          const r = await adapter.fillForm({ email, username: details.username || "" }).catch(() => null);
          if (r && r.authForm === "signup") continue; // reclassify next hop
        } else {
          const typed = await run.type(emailEl, "email box", value, "Typing your email.");
          if (!typed.typed || !typed.verified)
            return { ok: false, steps: run.steps, message: `I typed your email on ${siteName} but couldn't confirm it's in the box, so I stopped.` };
        }
        snap = await run.snapshot("password next", "Checking the form.");
        if (!snap) break;
        const cls2 = classifyAuthScreen(snap);
        if (cls2.kind === "password")
          return secureCardResult(run, snap, opts,
            `Your email is in on ${siteName}. Now type your password in the secure card below and press OK — I will fill the highlighted field and never store it.`,
            "email typed/verified; password field reached; secure card bound to this origin");
        if (["captcha", "passkey", "two-factor", "chooser", "signup"].includes(cls2.kind)) continue;
      } else if (hasPw) {
        return secureCardResult(run, snap, opts,
          `The ${siteName} login form is open with your email already in. Now type your password in the secure card below and press OK — I will fill the highlighted field and never store it.`,
          "login form with email present; secure card bound to this origin");
      }
      const next = findElement(snap, [/^next$/, /^continue$/], { clickable: true });
      if (next && !hasPw) {
        const clicked = await run.click(next, "Next", "Clicking Next.");
        if (!clicked.clicked) break;
        snap = await run.settle("password", "", "Looking for the password page.");
        if (!snap) break;
        continue;
      }
      if (hasPw) continue;
      break;
    }
    if (hasPw)
      return secureCardResult(run, snap, opts,
        `The ${siteName} password page is open. Now type your password in the secure card below and press OK — I will fill the highlighted field and never store it.`,
        "password field reached; secure card bound to this origin");
    const signIn = findElement(snap, [/^sign in$/, /^log in$/, /^login$/, /sign in/, /log in/], { clickable: true });
    if (signIn) {
      const clicked = await run.click(signIn, "Sign in", "Clicking Sign in.");
      if (!clicked.clicked) break;
      snap = await run.settle("email password", "", "Looking at the login form.");
      if (!snap) break;
      continue;
    }
    break;
  }
  return { ok: false, steps: run.steps,
    message: `I opened ${siteName} but couldn't find its login form, so I didn't type anything. The page is on screen — tell me what you see.` };
}

/** "skip ad" on the playing page (Zain PC): read screen,
 * click Skip when it appears (wait out countdown), recover a
 * dead player ("Something went wrong") by reload + Play, and
 * verify the video is playing / ad gone before claiming. */
async function skipAdStepByStep(adapter) {
  const run = makeRunner(adapter);
  // Real Chrome first (Zain PC: ad still not skipping): the
  // extension waits out the countdown, lands a trusted CDP
  // click on YouTube's own Skip button (synthetic + keyboard
  // fallbacks), and verifies ad-showing cleared. The decision
  // loop below then still confirms the video itself playing.
  let sawAdPreset = false;
  if (typeof adapter.skipAd === "function") {
    const r = await adapter.skipAd().catch(() => null);
    if (r && (r.skipped || r.ended)) sawAdPreset = true;
    if (r && r.cancelled)
      return { ok: false, cancelled: true, steps: run.steps, decisions: [],
        message: r.message || "Stopped — the ad was not skipped.",
        verification: { verified: false, evidence: "skip cancelled by user" } };
  }
  const decide = (snap, ctx) => {
    const text = `${snap.title || ""} ${snap.text || ""}`;
    if (/something went wrong/i.test(text)) {
      if ((ctx.reloads || 0) < 2 && typeof adapter.reload === "function")
        return { type: "reload", reason: "Video band ho gaya hai, reload karke phir play kar raha hun." };
      return { type: "fail", reason: "Reload ke baad bhi video error hai.",
        message: "The video player still shows an error after reloading, so I couldn't recover it. Try pressing Play yourself, or ask me to play it again." };
    }
    if (sawAdPreset || youtubeAdState(snap).showing) ctx.sawAd = true;
    const unexpected = unexpectedScreenDecision(snap, ctx);
    if (unexpected && unexpected.type !== "wait") return unexpected;
    if (unexpected && unexpected.type === "wait" && unexpected.ad) return unexpected;
    const playing = snap.video && snap.video.paused === false;
    const pause = findElement(snap, [/^pause( video)?$/], { clickable: true });
    const play = findElement(snap, [/^play( video)?$/], { clickable: true });
    // Ad itself also "plays" with a Pause button — done only
    // once the ad is verifiably gone from the screen.
    if (!youtubeAdState(snap).showing && (playing || (pause && !(snap.video && snap.video.paused === true)))) {
      // Playing means time advancing, not one paused=false read
      // (buffering right after an ad reads paused=false frozen).
      const t = snap.video && typeof snap.video.currentTime === "number"
        ? snap.video.currentTime : null;
      if (t != null && playing) {
        if (ctx.playTimeAt == null || t < ctx.playTimeAt) {
          ctx.playTimeAt = t;
          return { type: "wait", reason: "Ad gaya, video ka time aage barh raha hai ya nahi confirm kar raha hun." };
        }
        if (t <= ctx.playTimeAt && (ctx.playFrozenWaits || 0) < 4) {
          ctx.playFrozenWaits = (ctx.playFrozenWaits || 0) + 1;
          return { type: "wait", reason: "Video ka time ruka dikh raha hai, phir parh kar confirm karunga." };
        }
        if (t <= ctx.playTimeAt)
          return { type: "fail", reason: "Ad gaya lekin video ka time aage nahi barha.",
            message: "The ad is gone but the video time is not advancing, so I won't claim it's playing. Press Play if it hasn't started." };
      }
      return { type: "done", reason: "Ad nahi hai, video chal raha hai aur time aage barha — screen se confirm.",
        message: ctx.sawAd ? "Ad skipped — your video is playing now."
          : "No ad was showing — your video is playing now." };
    }
    if (play)
      return { type: "click", element: play, label: "Play",
        reason: "Video ruka hua hai, Play click kar raha hun." };
    if (ctx.waits < 8) return { type: "wait", reason: "Screen phir parh raha hun." };
    return { type: "fail", reason: "Ad ya video screen par confirm nahi hua.",
      message: "I looked at the page but couldn't see an ad to skip or a playing video. Open the video first, then say skip ad." };
  };
  const out = await runDecisionLoop(run, adapter, decide,
    { hint: "skip ad", narration: "Looking at the video.", maxSteps: 60, noScroll: true });
  return { ok: out.ok, cancelled: Boolean(out.cancelled), steps: run.steps, decisions: out.decisions, message: out.message,
    verification: { verified: out.ok, evidence: out.ok ? "skip/recovery verified on screen: video playing" : "skip not verified on screen" } };
}


/** Spotify/Facebook play: open THAT site, search there, click
 * the title-matched result, verify Pause/playing on screen.
 * Never falls back to YouTube. Login wall = ask user. */
async function playOnSiteOnce(adapter, song, site) {
  song = cleanSongQuery(song);
  const run = makeRunner(adapter);
  const cur = await adapter.snapshot(site.name).catch(() => null);
  if (!cur || !hostMatches(cur.url, site.host)) {
    const opened = await run.open(site.url, `Opening ${site.name}.`);
    if (!opened.ok) return { ok: false, steps: run.steps, decisions: [],
      message: `I couldn't open ${site.name}. Nothing was played — I did not switch to YouTube.` };
  } else {
    await run.verify("current tab", true, `Already on ${site.name} — working there.`);
  }
  let resultTitle = "";
  const decide = (snap, ctx) => {
    const unexpected = unexpectedScreenDecision(snap, ctx);
    if (unexpected) return unexpected;
    const words = [...new Set(norm(song).split(" ").filter((w) => w.length > 2 && w !== "song"))];
    const titleText = norm(`${snap.title || ""} ${String(snap.text || "").slice(0, 600)}`);
    const matches = words.length
      && words.filter((w) => titleText.includes(w)).length / words.length >= 0.5;
    const pause = findElement(snap, [/^pause( video| track)?$/], { clickable: true });
    const play = findElement(snap, [/^play( video| track)?$/], { clickable: true });
    if (ctx.clickedResult || ctx.playClicked) {
      if ((pause && matches && !(snap.video && snap.video.paused === true)) || (snap.video && snap.video.paused === false && matches))
        return { type: "done", reason: `Screen par ${site.name} mein "${resultTitle || song}" chal raha hai, Pause/playing confirm.`,
          message: `Playing ${resultTitle || song} on ${site.name} now.` };
      if (play && !ctx.playClicked)
        return { type: "click", element: play, label: "Play", ctx: { playClicked: true },
          reason: `${site.name} par result khul gaya hai lekin ruka hua hai, Play click kar raha hun.` };
      if (ctx.waits < 6) return { type: "wait", reason: "Playing confirm karne ke liye screen phir parhta hun." };
      return { type: "fail", reason: `${site.name} par playing confirm nahi hua.`,
        message: `I opened the result on ${site.name} step by step but couldn't confirm it's playing. It is on screen — press Play if it hasn't started. I did not switch to YouTube.` };
    }
    const box = findElement(snap, SEARCH_BOX, { textbox: true })
      || findElement(snap, [/search/, /what do you want to play/], { textbox: true });
    if (!box && !ctx.searched && !ctx.searchNavClicked) {
      // Spotify home has a Search nav button before the input.
      const nav = findElement(snap, [/^search$/], { clickable: true });
      if (nav) return { type: "click", element: nav, label: "Search",
        ctx: { searchNavClicked: true, waits: 0 },
        reason: `${site.name} par pehle Search button click kar raha hun, phir search bar ayega.` };
    }
    if (!box && looksLikeLogin(snap))
      return { type: "fail", askUser: true,
        reason: `${site.name} login maang raha hai, search bar nahi hai.`,
        message: `${site.name} is asking you to sign in before searching. Please sign in yourself (password is always yours), then ask me again and I'll play it on ${site.name} — not YouTube.` };
    if (ctx.searched) {
      const best = visibleSongElement(snap, song) || bestVideoElement(snap, song);
      if (best) {
        resultTitle = String(best.name ?? best.text).trim().replace(/^play\s+/i, "");
        return { type: "click", element: best, label: String(best.name ?? best.text),
          ctx: { clickedResult: true, waits: 0 },
          reason: `${site.name} results mein "${resultTitle}" match karta hai, usi par click kar raha hun.` };
      }
      if (ctx.scrolls < 1 && typeof adapter.scroll === "function")
        return { type: "scroll", direction: "down", reason: "Results mein match nahi dikha, scroll karke phir parhta hun." };
      if (ctx.waits < 4) return { type: "wait", reason: "Results load ho rahe hain, screen phir parhta hun." };
      return { type: "fail", reason: `${site.name} results mein title match nahi mila.`,
        message: `I searched ${site.name} for "${song}" step by step, but no result matched, so I didn't click a wrong one or switch to YouTube. The results are on screen — tell me which one.` };
    }
    if (box) {
      if (ctx.typed && searchValueOk(song, box.value || "")) {
        if (site.key === "spotify") {
          // Spotify filters as you type; Enter can start the
          // top result unasked — wait for results, then click.
          ctx.searched = true;
          return { type: "wait", reason: "Spotify mein likh diya, results screen par parh raha hun." };
        }
        const submit = searchSubmitDecision(snap, ctx, song, box);
        if (submit) return submit;
        ctx.searched = true;
        return { type: "wait", reason: "Search bhej diya, results parh raha hun." };
      }
      if (!ctx.boxClicked)
        return { type: "click", element: box, label: "search box", ctx: { boxClicked: true },
          reason: `${site.name} ka search bar dikh raha hai, mouse wahan le ja kar click kar raha hun.` };
      return { type: "type", element: box, label: "search box", text: song,
        ctx: { typed: true },
        reason: `${site.name} search bar mein "${song}" likh raha hun.` };
    }
    if (ctx.waits < 12) return { type: "wait", reason: "Search bar abhi nahi dikha, page load ka wait kar raha hun." };
    return { type: "fail", reason: `${site.name} search bar nahi mila.`,
      message: `I opened ${site.name} but couldn't find its search bar, so I didn't type or click anything else — and I did not switch to YouTube.` };
  };
  const out = await runDecisionLoop(run, adapter, decide,
    { hint: song, host: site.host, narration: `Looking at ${site.name}.`, maxSteps: 30 });
  await run.verify("playing", out.ok, out.ok ? "It's playing." : "I couldn't confirm it's playing.");
  return { ok: out.ok, cancelled: Boolean(out.cancelled), askUser: Boolean(out.askUser),
    site: site.key, steps: run.steps, decisions: out.decisions,
    title: resultTitle || undefined, message: out.message,
    verification: { verified: out.ok, evidence: out.ok
      ? `decision loop on ${site.name}: searched by typing, title-matched result clicked, playing verified on screen (no YouTube)`
      : `decision loop on ${site.name} stopped honestly; playing not confirmed (no YouTube fallback)` } };
}

/** Persistent retry (Zain rule, truly): until verified done
 * Kelik does not stop or ask the user to repeat. Varied
 * strategies between attempts: wait+re-read, scroll, reload,
 * reopen home. Only genuine user steps stop it: captcha
 * puzzle, login/secure card, permission, payment approval,
 * user stop. Safety bound: 3 attempts total (workflow max-3) / ~5 minutes. */
async function persistentRetry(adapter, label, attemptFn) {
  const started = Date.now();
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (taskCancelled(adapter))
      return { ok: false, cancelled: true, message: "Rok diya — naya kaam shuru hai, purana wala dobara nahi karunga." };
    last = await attemptFn(attempt);
    if (last && last.ok) return last;
    // Timed out: the attempt may still have acted in the tab.
    // Retrying it is how the same action ran twice.
    if (last && (last.cancelled || last.timedOut || last.askUser || last.secureCard || last.stoppedBeforeSend)) return last;
    if (taskCancelled(adapter))
      return { ok: false, cancelled: true, message: "Rok diya — naya kaam shuru hai, purana wala dobara nahi karunga." };
    if (attempt === 3 || Date.now() - started > 5 * 60 * 1000) break;
    if (typeof adapter.narrate === "function")
      adapter.narrate(`Abhi confirm nahi hua — main khud doosre tareeqe se phir try kar raha hun (${attempt + 1}/3). Tumhe dobara kehne ki zaroorat nahi.`);
    try {
      if (attempt === 1) await sleep(adapter.settleMs ?? 900);
      else if (attempt === 2) {
        if (typeof adapter.scroll === "function") await adapter.scroll("down").catch(() => null);
        if (typeof adapter.reload === "function") await adapter.reload().catch(() => null);
      }
    } catch { /* strategy best-effort; next attempt re-reads screen */ }
    await sleep(adapter.settleMs ?? 700);
  }
  if (last && !last.ok) last = { ...last,
    message: `${String(last.message || "I kept trying but couldn't confirm it.").replace(/\s*(Say it once more[^.]*\.|tell me which[^.]*\.|ask me again[^.]*\.)/gi, "")} I tried 3 different ways myself and read the screen each time — I won't claim it worked. The page is on screen; tell me what you see and I will continue from there.` };
  return last;
}
async function playSongStepByStep(adapter, song, opts = {}) {
  const site = PLAY_SITES[opts.site] || playSiteFromRequest(opts.request || "") || PLAY_SITES.youtube;
  if (site.key !== "youtube")
    return persistentRetry(adapter, `play-${site.key}`, () => playOnSiteOnce(adapter, song, site));
  return persistentRetry(adapter, "play-song", () => playSongOnce(adapter, song));
}
async function searchStepByStep(adapter, query, opts = {}) {
  return persistentRetry(adapter, "search", () => searchOnce(adapter, query, opts));
}

module.exports = {
  isShortcutUrl, namedSiteUrl,
  songSteps, playSteps, PLAY_SITES, playSiteFromRequest, playOnSiteOnce,
  screenChanged, elementStateSignature, gmailSentEvidence,
  searchSteps, cleanSongQuery, gmailSteps, subscribeSteps, registrationSteps,
  googleSignInSteps,
  findElement, bestVideoElement, visibleSongElement, titleScore, extractMediaQuery, looksLikeLogin,
  classifyAuthForm, classifyAuthScreen, originOf,
  playSongStepByStep, searchStepByStep, gmailComposeStepByStep, facebookPostStepByStep, facebookPostEvidence, readPageStepByStep,
  runDecisionLoop, unexpectedScreenDecision, youtubeAdState, screenSummary,
  subscribeStepByStep, nextSongStepByStep, registrationStepByStep, googleSignInStepByStep, loginStepByStep, skipAdStepByStep, clickSearchStepByStep, searchValueOk,
};
