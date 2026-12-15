"use strict";
/**
 * Kelik Browser form filling (Zain PC 2026-12-15: "the form in
 * front of you says login to Facebook, write the details in it"
 * did nothing).
 *
 * kelikFillForm is a self-contained page function (stringified
 * into the guest page): it identifies visible fields, glides
 * the visible Kelik cursor field to field, clicks, types the
 * details Kelik legitimately has (Settings account name/email
 * or details the user just dictated), and verifies each field
 * value in the DOM before reporting it filled.
 *
 * Hard rule: password / OTP / card / CVV / PIN fields are
 * always the user's own step. Kelik highlights the field,
 * moves the cursor there, and asks the user to type it
 * himself. Kelik never types or stores passwords.
 */
const { withCursorHelpers } = require("./click-finder.cjs");

async function kelikFillForm(details) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  details = details || {};
  var norm = function (s) {
    return String(s || "").toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  };
  var labelOf = function (e) {
    var parts = [];
    try {
      parts.push(e.getAttribute("aria-label"), e.getAttribute("placeholder"),
        e.getAttribute("name"), e.id, e.getAttribute("autocomplete"), e.type);
      if (e.id) {
        var lab = document.querySelector("label[for='" + e.id + "']");
        if (lab) parts.push(lab.textContent);
      }
      var wrap = e.closest && e.closest("label");
      if (wrap) parts.push(wrap.textContent);
      var labelledBy = e.getAttribute("aria-labelledby");
      if (labelledBy) labelledBy.split(/\s+/).forEach(function (id) {
        var t = document.getElementById(id);
        if (t) parts.push(t.textContent);
      });
    } catch (err) { /* detached */ }
    return norm(parts.filter(Boolean).join(" "));
  };
  var kindOf = function (e, label) {
    var type = String(e.type || "").toLowerCase();
    var auto = norm(e.getAttribute("autocomplete"));
    if (type === "password" || /\b(password|passwd|passcode)\b/.test(label)
      || auto === "current password" || auto === "new password") return "password";
    if (/\b(otp|one time|verification code|security code|auth code|2fa|enter (the )?code)\b/.test(label)
      || (/\bcode\b/.test(label) && !/\b(postal|zip|promo|country|dialing|area) code\b/.test(label))
      || auto === "one time code") return "otp";
    if (/\b(card number|credit card|debit card|cvv|cvc|expiry|expiration|card expiry)\b/.test(label)
      || /^cc /.test(auto)) return "card";
    if (/\bpin\b/.test(label)) return "pin";
    if (type === "email" || auto === "email" || /\b(e ?mail)\b/.test(label)) return "email";
    if (type === "tel" || auto === "tel" || /\b(phone|mobile|whatsapp|telephone)\b/.test(label)) return "phone";
    if (auto === "given name" || /\bfirst name\b/.test(label)) return "firstName";
    if (auto === "family name" || /\b(last name|surname)\b/.test(label)) return "lastName";
    if (auto === "name" || /\b(full name|your name|name)\b/.test(label)) return "name";
    if (auto === "username" || /\b(user ?name|user id|login id)\b/.test(label)) return "username";
    if (type === "search" || /\bsearch\b/.test(label)) return "search";
    // Other non-password fields Kelik may have details for.
    if (/\b(address|street)\b/.test(label) || /^street address/.test(auto)) return "address";
    if (/\b(city|town)\b/.test(label) || auto === "address level2") return "city";
    if (/\b(company|business|organisation|organization)\b/.test(label) || auto === "organization") return "company";
    if (/\b(message|comment|notes?|description|subject)\b/.test(label)) return "message";
    return "";
  };
  var valueFor = function (kind) {
    if (kind === "email") return details.email || "";
    if (kind === "phone") return details.phone || "";
    if (kind === "name") return details.name || "";
    if (kind === "firstName") return (details.name || "").split(/\s+/)[0] || "";
    if (kind === "lastName") return (details.name || "").split(/\s+/).slice(1).join(" ") || "";
    if (kind === "username") return details.username || details.email || "";
    if (kind === "address") return details.address || "";
    if (kind === "city") return details.city || "";
    if (kind === "company") return details.company || "";
    if (kind === "message") return details.message || "";
    return "";
  };
  var pretty = { email: "email", phone: "phone number", name: "name",
    firstName: "first name", lastName: "last name", username: "username",
    address: "address", city: "city", company: "company", message: "message",
    password: "password", otp: "verification code", card: "card details", pin: "PIN" };

  var els = Array.prototype.slice.call(
    document.querySelectorAll("input, textarea, select"));
  var fields = [];
  els.forEach(function (e) {
    try {
      var type = String(e.type || "").toLowerCase();
      if (["hidden", "submit", "button", "checkbox", "radio", "file", "image", "reset", "select-one", "select-multiple"].indexOf(type) !== -1) return;
      if (e.tagName === "SELECT") return;
      if (e.disabled || e.readOnly) return;
      var r = e.getBoundingClientRect();
      var st = getComputedStyle(e);
      if (r.width < 30 || r.height < 10 || st.display === "none" || st.visibility === "hidden") return;
      var label = labelOf(e);
      var kind = kindOf(e, label);
      if (kind && kind !== "search") fields.push({ el: e, kind: kind, label: label });
    } catch (err) { /* skip */ }
  });
  if (!fields.length) return { filled: [], verified: [], missing: [], sensitive: [], fieldsFound: 0, cursorVisible: false, visited: [] };

  var ensure = window.__kelikEnsureCursor;
  var filled = [], missing = [], sensitive = [], visited = [];
  var cursorVisible = false;
  for (var i = 0; i < fields.length; i++) {
    var f = fields[i];
    var el = f.el;
    el.scrollIntoView({ block: "center", inline: "center" });
    await wait(250);
    var r = el.getBoundingClientRect();
    if (ensure) {
      var c = ensure("Kelik: " + (pretty[f.kind] || f.kind),
        r.left + Math.min(90, r.width / 2), r.top + r.height / 2, 9000);
      cursorVisible = Boolean(c) && c.parentNode === document.documentElement;
      visited.push({ kind: f.kind, x: Math.round(r.left + Math.min(90, r.width / 2)),
        y: Math.round(r.top + r.height / 2) });
    }
    await wait(1150); // cursor glides, user watches it arrive
    if (window.__kelikUserControl || window.__kelikStop) {
      window.__kelikStop = false;
      return { filled: filled, verified: filled.slice(), missing: missing,
        sensitive: sensitive, fieldsFound: fields.length, cursorVisible: cursorVisible,
        visited: visited, stopped: true };
    }
    if (["password", "otp", "card", "pin"].indexOf(f.kind) !== -1) {
      // User's own step: highlight + focus, never type.
      try {
        el.style.setProperty("outline", "3px solid #04aa6d", "important");
        el.style.setProperty("outline-offset", "2px", "important");
        el.focus();
      } catch (err) { /* highlight is best-effort */ }
      sensitive.push(pretty[f.kind]);
      continue;
    }
    var value = valueFor(f.kind);
    if (!value) {
      if (!String(el.value || "").trim()) missing.push(pretty[f.kind]);
      continue;
    }
    if (String(el.value || "") === value) { filled.push(pretty[f.kind]); continue; }
    el.focus(); el.click();
    try { document.execCommand("selectAll", false, null); } catch (e) {}
    // Type visibly, character by character, so the user watches
    // Kelik write in the field (not a silent value paste).
    var inserted = true;
    for (var ci = 0; ci < value.length; ci++) {
      var okChar = false;
      try { okChar = document.execCommand("insertText", false, value[ci]); } catch (e) {}
      if (!okChar) { inserted = false; break; }
      if (ci % 4 === 3) await wait(30);
    }
    if (!inserted || el.value !== value) {
      var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, "value");
      if (setter && setter.set) setter.set.call(el, value); else el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await wait(200);
    // Verify in the DOM before claiming filled.
    if (el.value === value) filled.push(pretty[f.kind]);
    else missing.push(pretty[f.kind]);
  }
  return { filled: filled, verified: filled.slice(), missing: missing,
    sensitive: sensitive, fieldsFound: fields.length, cursorVisible: cursorVisible,
    visited: visited };
}

function buildFillFormScript(details) {
  // Only non-sensitive details ever enter the page script.
  var safe = {};
  ["name", "email", "phone", "username", "address", "city", "company", "message"].forEach(function (k) {
    if (details && typeof details[k] === "string" && details[k].trim()) safe[k] = details[k].trim().slice(0, 200);
  });
  return withCursorHelpers("(" + kelikFillForm.toString() + ")(" + JSON.stringify(safe) + ")");
}

module.exports = { buildFillFormScript, kelikFillForm };
