"use strict";
/**
 * Simple captcha checkbox attempt (Zain 2026-12-16: "users
 * tell Kelik and watch it, nobody uses eyes closed").
 * Kelik ticks a simple "I'm not a robot / verify you are
 * human" checkbox with its visible cursor while the user
 * watches. Image puzzles are NEVER attempted: if a puzzle
 * appears or the tick does not verify, Kelik stops and asks
 * the user to solve it, then continues. Solved is claimed
 * only when checked state / response token is verified.
 */
const { withCursorHelpers } = require("./click-finder.cjs");

async function kelikTryCaptchaCheckbox() {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var bodyText = String(document.body ? document.body.innerText : "");
  var puzzle = /select all (images|squares)|click on all|type the (letters|characters)|enter the characters/i.test(bodyText)
    || Boolean(document.querySelector(
      "iframe[src*='recaptcha'][src*='bframe'], iframe[title*='challenge' i]"));
  if (puzzle) return { attempted: false, solved: false, puzzle: true };

  var labelOf = function (e) {
    var parts = [];
    try {
      parts.push(e.getAttribute("aria-label"), e.getAttribute("title"),
        e.id, e.className);
      if (e.id) {
        var lab = document.querySelector("label[for='" + e.id + "']");
        if (lab) parts.push(lab.textContent);
      }
      var wrap = e.closest && e.closest("label");
      if (wrap) parts.push(wrap.textContent);
      var parent = e.parentElement;
      if (parent) parts.push(String(parent.innerText || "").slice(0, 120));
    } catch (err) { /* detached */ }
    return parts.filter(Boolean).join(" ").toLowerCase();
  };
  var visible = function (e) {
    try {
      var r = e.getBoundingClientRect();
      var st = getComputedStyle(e);
      return r.width >= 12 && r.height >= 12
        && st.display !== "none" && st.visibility !== "hidden";
    } catch (err) { return false; }
  };
  var els = Array.prototype.slice.call(document.querySelectorAll(
    "input[type='checkbox'], [role='checkbox'], .recaptcha-checkbox-border, .rc-anchor-checkbox-holder"));
  var box = els.filter(function (e) {
    return visible(e)
      && /not a robot|verify (you are|you're) human|human|captcha|recaptcha|hcaptcha|turnstile/.test(labelOf(e));
  })[0];
  if (!box) return { attempted: false, solved: false, found: false };

  var isChecked = function () {
    try {
      if (box.checked) return true;
      if (box.getAttribute("aria-checked") === "true") return true;
      if (/recaptcha-checkbox-checked/.test(String(box.className || ""))) return true;
      var token = document.querySelector(
        "textarea[name='g-recaptcha-response'], input[name='h-captcha-response'], input[name='cf-turnstile-response']");
      return Boolean(token && token.value && token.value.length > 10);
    } catch (err) { return false; }
  };
  if (isChecked()) return { attempted: false, solved: true, found: true, already: true };

  box.scrollIntoView({ block: "center", inline: "center" });
  await wait(250);
  var r = box.getBoundingClientRect();
  var ensure = window.__kelikEnsureCursor;
  if (ensure) ensure("Kelik: captcha checkbox",
    r.left + r.width / 2, r.top + r.height / 2, 9000);
  await wait(900); // cursor glides, user watches it arrive
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    return { attempted: false, solved: false, found: true, stopped: true };
  }
  try { box.focus && box.focus(); } catch (e) {}
  box.click();
  // Give the check time to verify; a puzzle may appear instead.
  for (var i = 0; i < 10; i++) {
    await wait(600);
    if (isChecked()) return { attempted: true, solved: true, found: true };
    var t = String(document.body ? document.body.innerText : "");
    if (/select all (images|squares)|click on all|type the (letters|characters)/i.test(t)
        || document.querySelector("iframe[src*='recaptcha'][src*='bframe']"))
      return { attempted: true, solved: false, found: true, puzzle: true };
  }
  return { attempted: true, solved: false, found: true };
}

function buildCaptchaScript() {
  return withCursorHelpers(
    "(" + kelikTryCaptchaCheckbox.toString() + ")()");
}

module.exports = { buildCaptchaScript, kelikTryCaptchaCheckbox };
