"use strict";
/**
 * Secure-card password fill (Zain, 2026-12-16): the user types
 * the password into Kelik's secure card himself and presses OK;
 * Kelik then puts THAT password into the highlighted password
 * field on the page and continues from there.
 *
 * Hard rules:
 * - The password comes only from the secure card. Kelik never
 *   invents, reads back, stores, logs or chats it. The page
 *   script returns only booleans.
 * - Every card is bound BEFORE it is shown to one origin, one
 *   destination (user Chrome vs Kelik Browser) and one submit
 *   decision, under a one-time nonce (5-minute expiry). The
 *   client sends back only {password, nonce}; submit/service
 *   from the client are ignored. A stale, replayed, expired or
 *   origin-mismatched card fills nothing — a password meant for
 *   one site can never land on another site/tab/frame.
 * - A new signup password never goes through the card (the user
 *   types it on the site, with its confirm field), and with
 *   several password fields and none highlighted Kelik fills
 *   none rather than guessing the first.
 * - Login is submitted only when the bound submit decision says
 *   the user actually asked to sign in, and only via an exact
 *   Log in / Sign in button (Next/Continue only when there is
 *   no login button) — never a generic submit, never Sign up.
 */
const { randomBytes, createHash, timingSafeEqual } = require("node:crypto");
const { withCursorHelpers } = require("./click-finder.cjs");

const SECURE_CARD_TTL_MS = 5 * 60 * 1000;
const hashNonce = (n) => createHash("sha256").update(String(n)).digest();

function validOrigin(origin) {
  try {
    const u = new URL(String(origin || ""));
    if (u.origin !== String(origin)) return "";
    if (u.protocol === "https:") return u.origin;
    if (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))
      return u.origin;
    return "";
  } catch { return ""; }
}

/** One-time, origin/destination/submit-bound card registry. */
function createSecureCardRegistry(opts = {}) {
  const ttlMs = opts.ttlMs || SECURE_CARD_TTL_MS;
  const now = opts.now || (() => Date.now());
  const cards = new Map(); // nonceHashHex -> binding
  const prune = () => {
    for (const [k, v] of cards) if (v.expiresAt <= now()) cards.delete(k);
  };
  return {
    issue(binding = {}) {
      prune();
      const origin = validOrigin(binding.origin);
      const destination = binding.destination === "chrome" ? "chrome"
        : binding.destination === "kelik-browser" ? "kelik-browser" : "";
      if (!origin || !destination) return null;
      if (binding.authForm === "signup") return null;
      // A newer card for the same destination replaces the old
      // one, so a stale card on screen can never be replayed.
      for (const [k, v] of cards)
        if (v.destination === destination) cards.delete(k);
      const nonce = randomBytes(24).toString("base64url");
      const record = {
        origin, destination,
        submit: binding.submit === true,
        service: String(binding.service || "").slice(0, 60),
        authForm: binding.authForm === "login" ? "login" : "unknown",
        expiresAt: now() + ttlMs,
      };
      cards.set(hashNonce(nonce).toString("hex"), record);
      return { nonce, origin, destination, submit: record.submit,
        service: record.service, expiresAt: record.expiresAt };
    },
    /** Consume exactly once. Returns the binding or null. */
    consume(nonce) {
      prune();
      if (!nonce || typeof nonce !== "string") return null;
      const given = hashNonce(nonce);
      for (const [k, v] of cards) {
        const want = Buffer.from(k, "hex");
        if (given.length === want.length && timingSafeEqual(given, want)) {
          cards.delete(k);
          return v.expiresAt > now() ? { ...v } : null;
        }
      }
      return null;
    },
    cancel(nonce) { return Boolean(this.consume(nonce)); },
    get size() { prune(); return cards.size; },
  };
}
// Process-wide registry: main mints, server consumes, same app.
const secureCards = createSecureCardRegistry();

async function kelikFillSecurePassword(password, submit, expectedOrigin) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  if (expectedOrigin && location.origin !== expectedOrigin)
    return { filled: false, submitted: false, found: false, originMismatch: true };
  var els = Array.prototype.slice.call(document.querySelectorAll("input[type='password']"));
  var visible = els.filter(function (e) {
    try {
      var r = e.getBoundingClientRect();
      var st = getComputedStyle(e);
      return r.width >= 30 && r.height >= 10 && st.display !== "none"
        && st.visibility !== "hidden" && !e.disabled && !e.readOnly;
    } catch (err) { return false; }
  });
  if (!visible.length) return { filled: false, submitted: false, found: false };
  // Signup form (new/confirm password, or 2+ password fields):
  // the card never fills it — the user types the new password
  // on the site itself.
  var labelOf = function (e) {
    return String((e.getAttribute && (e.getAttribute("autocomplete") || "")) + " "
      + (e.getAttribute && (e.getAttribute("aria-label") || "")) + " "
      + (e.getAttribute && (e.getAttribute("placeholder") || "")) + " "
      + (e.name || "") + " " + (e.id || "")).toLowerCase().replace(/[-_]+/g, " ");
  };
  var isSignup = visible.length >= 2 || visible.some(function (e) {
    return /new password|confirm|repeat|create (a )?password/.test(labelOf(e));
  });
  if (isSignup) return { filled: false, submitted: false, found: true, signupForm: true };
  // Prefer the field Kelik highlighted earlier; with several
  // password fields and no highlight, fill none (no guessing).
  var highlighted = visible.filter(function (e) {
    return /solid/.test(e.style.outline || "");
  });
  if (visible.length > 1 && highlighted.length !== 1)
    return { filled: false, submitted: false, found: true, ambiguous: true };
  var el = highlighted[0] || visible[0];
  el.scrollIntoView({ block: "center", inline: "center" });
  await wait(250);
  var r = el.getBoundingClientRect();
  var ensure = window.__kelikEnsureCursor;
  if (ensure) {
    ensure("Kelik: password", r.left + Math.min(90, r.width / 2), r.top + r.height / 2, 9000);
  }
  await wait(900); // cursor glides, user watches it arrive
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    return { filled: false, submitted: false, found: true, stopped: true };
  }
  // Origin re-checked after the glide: navigation during the
  // wait must not receive the password.
  if (expectedOrigin && location.origin !== expectedOrigin)
    return { filled: false, submitted: false, found: false, originMismatch: true };
  el.focus(); el.click();
  try { document.execCommand("selectAll", false, null); } catch (e) {}
  var inserted = true;
  for (var i = 0; i < password.length; i++) {
    var okChar = false;
    try { okChar = document.execCommand("insertText", false, password[i]); } catch (e) {}
    if (!okChar) { inserted = false; break; }
    if (i % 4 === 3) await wait(25);
  }
  if (!inserted || el.value.length !== password.length) {
    var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (setter && setter.set) setter.set.call(el, password); else el.value = password;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  await wait(200);
  var filled = el.value.length === password.length;
  if (!filled) return { filled: false, submitted: false, found: true };
  try {
    el.style.setProperty("outline", "3px solid #04aa6d", "important");
    el.style.setProperty("outline-offset", "2px", "important");
  } catch (e) {}
  if (!submit) return { filled: true, submitted: false, found: true };
  // User said login: cursor to the exact login button, click
  // it. Next/Continue only when no login button exists. A
  // generic type=submit (search, sign up, create account) is
  // never clicked.
  var btns = Array.prototype.slice.call(
    document.querySelectorAll("button, input[type='submit']"));
  var label = function (b) {
    return String(b.innerText || b.value || b.getAttribute("aria-label") || "")
      .toLowerCase().replace(/\s+/g, " ").trim();
  };
  var visibleBtns = btns.filter(function (b) {
    try {
      var br = b.getBoundingClientRect();
      return br.width >= 20 && br.height >= 10 && !b.disabled;
    } catch (e) { return false; }
  });
  var btn = visibleBtns.filter(function (b) {
    return /^(log ?in|sign ?in|login)$/.test(label(b));
  })[0] || visibleBtns.filter(function (b) {
    return /^(continue|next)$/.test(label(b));
  })[0];
  if (!btn) return { filled: true, submitted: false, found: true, noButton: true };
  btn.scrollIntoView({ block: "center", inline: "center" });
  await wait(250);
  var br2 = btn.getBoundingClientRect();
  if (ensure) ensure("Kelik: log in", br2.left + br2.width / 2, br2.top + br2.height / 2, 9000);
  await wait(900);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    return { filled: true, submitted: false, found: true, stopped: true };
  }
  if (expectedOrigin && location.origin !== expectedOrigin)
    return { filled: true, submitted: false, found: true, originMismatch: true };
  btn.focus(); btn.click();
  await wait(600);
  return { filled: true, submitted: true, found: true };
}

function buildSecurePasswordScript(password, submit, expectedOrigin) {
  return withCursorHelpers(
    "(" + kelikFillSecurePassword.toString() + ")("
    + JSON.stringify(String(password || "")) + "," + (submit ? "true" : "false")
    + "," + JSON.stringify(String(expectedOrigin || "")) + ")");
}

module.exports = { buildSecurePasswordScript, kelikFillSecurePassword,
  createSecureCardRegistry, secureCards, validOrigin, SECURE_CARD_TTL_MS };
