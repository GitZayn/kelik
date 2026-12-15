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
 *   script returns only {filled, submitted} booleans.
 * - Login is submitted only when the user actually said login.
 *   Otherwise Kelik stops with the field filled (masked).
 */
const { withCursorHelpers } = require("./click-finder.cjs");

async function kelikFillSecurePassword(password, submit) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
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
  // Prefer the field Kelik highlighted earlier.
  var el = visible.filter(function (e) {
    return /solid/.test(e.style.outline || "");
  })[0] || visible[0];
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
  // User said login: cursor to the login button, click it.
  var btns = Array.prototype.slice.call(
    document.querySelectorAll("button, input[type='submit']"));
  var btn = btns.filter(function (b) {
    try {
      var br = b.getBoundingClientRect();
      if (br.width < 20 || br.height < 10) return false;
      var t = String(b.innerText || b.value || b.getAttribute("aria-label") || "")
        .toLowerCase().replace(/\s+/g, " ").trim();
      return /^(log ?in|sign ?in|login|continue|next)$/.test(t) || b.type === "submit";
    } catch (e) { return false; }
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
  btn.focus(); btn.click();
  await wait(600);
  return { filled: true, submitted: true, found: true };
}

function buildSecurePasswordScript(password, submit) {
  return withCursorHelpers(
    "(" + kelikFillSecurePassword.toString() + ")("
    + JSON.stringify(String(password || "")) + "," + (submit ? "true" : "false") + ")");
}

module.exports = { buildSecurePasswordScript, kelikFillSecurePassword };
