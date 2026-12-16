"use strict";
/**
 * Google sign-in routing (Zain, 2026-12-16): Google blocks
 * sign-in inside embedded browsers ("This browser or app may
 * not be secure"), so Kelik never attempts Google sign-in in
 * Kelik Browser and never spoofs it. Google sign-in / Gmail /
 * Drive / Calendar login work routes to the user's own Chrome
 * through the paired Kelik extension (real Chrome, visible
 * cursor, secure-card password). If the extension is not
 * paired/connected, Kelik shows a clear pairing card instead
 * of trying Kelik Browser. Other sites stay in Kelik Browser.
 */

const SERVICES = {
  gmail: { id: "gmail", name: "Gmail", homeUrl: "https://mail.google.com/", connectorId: "gmail" },
  drive: { id: "drive", name: "Google Drive", homeUrl: "https://drive.google.com/", connectorId: "drive" },
  calendar: { id: "calendar", name: "Google Calendar", homeUrl: "https://calendar.google.com/", connectorId: "calendar" },
  google: { id: "google", name: "Google", homeUrl: "https://www.google.com/", connectorId: "gmail" },
};

function serviceFromText(text) {
  // Strip emails first: a@gmail.com is not a Gmail command.
  // Bare "drive"/"calendar" are NOT Google services (a PC drive,
  // a calendar app/event) — only the Google-named services, or
  // Gmail, route. That ambiguity used to hijack plain commands.
  const t = String(text || "").toLowerCase().replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " ");
  if (/\b(gmail|google mail)\b/.test(t)) return SERVICES.gmail;
  if (/\bgoogle drive\b/.test(t)) return SERVICES.drive;
  if (/\bgoogle calendar\b/.test(t)) return SERVICES.calendar;
  if (/\bgoogle\b/.test(t)) return SERVICES.google;
  return null;
}

function serviceFromUrl(url) {
  const u = String(url || "").toLowerCase();
  if (/mail\.google\./.test(u)) return SERVICES.gmail;
  if (/drive\.google\./.test(u)) return SERVICES.drive;
  if (/calendar\.google\./.test(u)) return SERVICES.calendar;
  if (/accounts\.google\.|google\.[a-z.]+\/(signin|account)/.test(u)) return SERVICES.google;
  return null;
}

const SIGN_IN_RE = /\b(sign ?in|log ?in|login)\b/i;
const SIGN_UP_RE = /\b(sign ?up|register|registration|create (an? |a new |your )?(google )?account|new account|account banao|account bana do)\b/i;
const NEGATED_SIGN_IN_RE = /\b(dont|do not|mat|nahi|na|never)\b[^.,;]*\b(sign ?in|log ?in|login)\b/i;
const NO_SUBMIT_RE = /\b(dont|do not|mat|never)\b[^.,;]*\b(submit|press|click|dabao)\b|\b(just|only|sirf)\b[^.,;]*\b(fill|type|bhar|likh)\b/i;
const QUESTION_RE = /\b(kaise|kese|how (do|to|can|does)|kyun|why|what is|kya hota)\b|\?\s*$/i;

function isSignupRequest(text) { return SIGN_UP_RE.test(String(text || "")); }
function isSignInRequest(text) {
  const t = String(text || "");
  return SIGN_IN_RE.test(t) && !NEGATED_SIGN_IN_RE.test(t) && !isSignupRequest(t);
}

/**
 * Does this plan/request need Google routing (user Chrome only)?
 * Reasons are distinct and callers must not conflate them:
 * - "sign-in": explicit Google/Gmail/Drive/Calendar login
 * - "sign-up": create a Google account (registration flow in
 *   Chrome, NEVER the sign-in/email+secure-card flow)
 * - "google-service": just opening Gmail/Drive/Calendar (the
 *   login wall lives there; open it in Chrome, submit nothing)
 * - "plan-target": a plan already stamped googleSignIn
 * Plain Google search, how-to questions, bare drive/calendar,
 * and negated sign-in ("open gmail, don't sign in") never become
 * a sign-in. submit is true only when the user actually asked to
 * sign in and did not say fill-only / don't submit.
 */
function detectGoogleSignInNeed(plan) {
  const request = String((plan && plan.request) || "");
  const target = String((plan && plan.target) || "");
  const kind = String((plan && plan.kind) || "");
  let targetInfo = {};
  try { targetInfo = JSON.parse(target || "{}"); } catch { targetInfo = {}; }
  const email = (/[\w.+-]+@[\w-]+\.[\w.]+/.exec(request) || [""])[0]
    || (typeof targetInfo.email === "string" ? targetInfo.email : "");
  if (targetInfo && targetInfo.googleSignIn) {
    const svc = SERVICES[targetInfo.service] || serviceFromText(request) || SERVICES.google;
    return { service: svc, email, submit: targetInfo.submit === true,
      reason: "plan-target" };
  }
  // Questions / searches ABOUT Google login are not login work.
  if (["search-web", "question", "unknown", "greeting", "conversation"].includes(kind)
      || QUESTION_RE.test(request)) return null;
  const svc = serviceFromText(request) || serviceFromUrl(target)
    || (targetInfo && targetInfo.siteUrl ? serviceFromUrl(targetInfo.siteUrl) : null)
    || (kind === "register-account" && targetInfo && /google\.[a-z.]+\/?$/i.test(String(targetInfo.siteUrl || ""))
      ? SERVICES.google : null);
  if (!svc) return null;
  const signup = isSignupRequest(request) || kind === "register-account";
  if (signup && svc)
    return { service: svc, email, submit: false, signup: true, reason: "sign-up" };
  const signIn = isSignInRequest(request);
  const openService = ["gmail", "drive", "calendar"].includes(svc.id)
    && (kind === "gmail-compose"
      || (kind === "open-website" && Boolean(serviceFromUrl(target) || serviceFromText(request)))
      || /\b(open|kholo|khol do|launch|go to|check|dekho|connect|compose|send|bhejo)\b/i.test(request));
  const fillLogin = kind === "fill-form"
    && (signIn || /\b(login box|email box|add (this )?email)\b/i.test(request));
  if (signIn || fillLogin)
    return { service: svc, email, submit: signIn && !NO_SUBMIT_RE.test(request),
      reason: "sign-in" };
  if (openService)
    return { service: svc, email, submit: false, reason: "google-service" };
  return null;
}

/** Snapshot-based detection: a Google login wall on screen. */
function googleLoginWall(snap) {
  if (!snap) return null;
  const url = String(snap.url || "");
  const svc = serviceFromUrl(url);
  const text = `${snap.title || ""} ${String(snap.text || "").slice(0, 800)}`;
  if (/couldn.t sign you in|browser or app may not be secure/i.test(text))
    return { service: svc || SERVICES.google, blocked: true };
  if (/accounts\.google\./i.test(url)
    && (SIGN_IN_RE.test(text) || /choose an account|use another account|passkey|2-step verification|verify it'?s you|enter (the )?code|tap yes/i.test(text)
      || (snap.elements || []).some((e) => e.type === "password")))
    return { service: svc || SERVICES.google, blocked: false };
  return null;
}

function pairingCardMessage(service, opts = {}) {
  const name = (service && service.name) || "Google";
  const urdu = Boolean(opts.urdu);
  const paired = Boolean(opts.paired);
  if (urdu) {
    return paired
      ? `${name} ka sign in tumhare apne Chrome mein hoga, Kelik Browser mein nahi — Google wahan sign in rok deta hai. Chrome extension pair hai lekin abhi connected nahi: apna Chrome kholo, phir dobara kehna, main wahin cursor se email bhar dunga aur password secure card se ayega. Settings → Chrome extension mein "Repair connection" bhi daba sakte ho.`
      : `${name} ka sign in tumhare apne Chrome mein hoga, Kelik Browser mein nahi — Google wahan sign in rok deta hai. Pehle Chrome extension pair kar lo: Settings (hamburger) → Chrome extension → "Make pairing code", phir wo 6 digits apne Chrome ke Kelik extension popup mein likho. Pair hotay hi dobara kehna, main tumhare Chrome mein cursor se email bhar dunga aur password secure card se ayega.`;
  }
  return paired
    ? `${name} sign-in happens in your own Chrome, not Kelik Browser — Google blocks sign-in there. Your Chrome extension is paired but not connected right now: open your Chrome, then ask again and I'll fill the email there with the cursor; the password comes from the secure card. You can also press "Repair connection" in Settings → Chrome extension.`
    : `${name} sign-in happens in your own Chrome, not Kelik Browser — Google blocks sign-in there. Pair the Chrome extension first: Settings (hamburger) → Chrome extension → "Make pairing code", then type the 6 digits into the Kelik extension popup in your Chrome. Once paired, ask again and I'll fill the email in your Chrome with the cursor; the password comes from the secure card.`;
}

function connectorHint(service, opts = {}) {
  const name = (service && service.name) || "Gmail";
  if (opts.oauthConfigured) {
    return ` Tip: Settings → Connectors → Connect ${name} links it once, then sign-in is not needed again.`;
  }
  return ` One-tap Connect for ${name} is not switched on yet (Kelik's Google app registration is pending), so Chrome sign-in is the way for now — Settings → Connectors shows this honestly.`;
}

module.exports = {
  SERVICES, serviceFromText, serviceFromUrl,
  detectGoogleSignInNeed, googleLoginWall,
  isSignupRequest, isSignInRequest,
  pairingCardMessage, connectorHint,
};
