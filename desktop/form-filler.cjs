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
      var doc = e.ownerDocument || document;
      if (e.id) {
        var lab = doc.querySelector("label[for='" + e.id + "']");
        if (lab) parts.push(lab.textContent);
      }
      var wrap = e.closest && e.closest("label");
      if (wrap) parts.push(wrap.textContent);
      var labelledBy = e.getAttribute("aria-labelledby");
      if (labelledBy) labelledBy.split(/\s+/).forEach(function (id) {
        var t = (e.ownerDocument || document).getElementById(id);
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
    if (/\b(country)\b/.test(label) || auto === "country name" || auto === "country") return "country";
    if (/\b(language|locale)\b/.test(label)) return "language";
    if (/\b(gender|sex)\b/.test(label) || auto === "sex") return "gender";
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
    if (kind === "country") return details.country || "";
    if (kind === "language") return details.language || "";
    if (kind === "gender") return details.gender || "";
    return "";
  };
  var pretty = { email: "email", phone: "phone number", name: "name",
    firstName: "first name", lastName: "last name", username: "username",
    address: "address", city: "city", company: "company", message: "message",
    country: "country", language: "language", gender: "gender",
    password: "password", otp: "verification code", card: "card details", pin: "PIN" };

  // Collect from the document, open shadow roots (nested too)
  // and same-origin iframes — forms increasingly live there.
  // Cross-origin frames are handled by the caller trying each
  // frame. Offsets keep the visible cursor on the real field.
  var fields = [];
  var scanned = 0;
  var collect = function (root, offsetX, offsetY, depth) {
    if (depth > 6 || scanned > 4000) return;
    var els;
    try { els = root.querySelectorAll("input, textarea, select"); } catch (err) { return; }
    Array.prototype.forEach.call(els, function (e) {
      scanned++;
      try {
        var type = String(e.type || "").toLowerCase();
        if (["hidden", "submit", "button", "checkbox", "radio", "file", "image", "reset"].indexOf(type) !== -1) return;
        if (e.disabled || e.readOnly) return;
        var r = e.getBoundingClientRect();
        var win = (e.ownerDocument && e.ownerDocument.defaultView) || window;
        var st = win.getComputedStyle(e);
        if (r.width < 30 || r.height < 10 || st.display === "none" || st.visibility === "hidden") return;
        var label = labelOf(e);
        var kind = kindOf(e, label);
        if (kind && kind !== "search")
          fields.push({ el: e, kind: kind, label: label, offsetX: offsetX, offsetY: offsetY });
      } catch (err) { /* skip */ }
    });
    var all;
    try { all = root.querySelectorAll("*"); } catch (err) { return; }
    Array.prototype.forEach.call(all, function (node) {
      if (scanned > 4000) return;
      scanned++;
      try {
        if (node.shadowRoot) collect(node.shadowRoot, offsetX, offsetY, depth + 1);
        if (String(node.tagName || "").toLowerCase() === "iframe") {
          var frameDoc = null;
          try { frameDoc = node.contentDocument; } catch (err) { frameDoc = null; }
          if (frameDoc && frameDoc.documentElement) {
            var fr = node.getBoundingClientRect();
            collect(frameDoc, offsetX + fr.left, offsetY + fr.top, depth + 1);
          }
        }
      } catch (err) { /* cross-origin etc. */ }
    });
  };
  collect(document, 0, 0, 0);
  var authFormOf = function () {
    var pws = fields.filter(function (f) { return f.kind === "password"; });
    var isNew = pws.some(function (f) {
      return /new password|confirm|repeat|create (a )?password/.test(f.label); });
    var isCurrent = pws.some(function (f) {
      return /current password|enter your password/.test(f.label); });
    var btns = Array.prototype.slice.call(document.querySelectorAll("button, input[type='submit']"))
      .map(function (b) { return norm(b.innerText || b.value || b.getAttribute("aria-label") || ""); });
    var signupBtn = btns.some(function (t) { return /^(sign up|register|create( new| an| your)? account|join now)$/.test(t); });
    var loginBtn = btns.some(function (t) { return /^(log in|sign in|login)$/.test(t); });
    if (isNew || pws.length >= 2) return "signup";
    if (isCurrent) return "login";
    if (pws.length === 1 && signupBtn && !loginBtn) return "signup";
    if (pws.length === 1 && loginBtn) return "login";
    if (/\/(signup|sign-up|register|registration|r\.php)\b/i.test(location.pathname) && pws.length) return "signup";
    if (/\/(login|signin|sign-in)\b/i.test(location.pathname) && pws.length) return "login";
    return pws.length ? "unknown" : "none";
  };
  var authForm = authFormOf();
  if (!fields.length) return { filled: [], verified: [], missing: [], sensitive: [], fieldsFound: 0, cursorVisible: false, visited: [], authForm: authForm, origin: location.origin, secureCard: false };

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
        (f.offsetX || 0) + r.left + Math.min(90, r.width / 2),
        (f.offsetY || 0) + r.top + r.height / 2, 9000);
      cursorVisible = Boolean(c) && c.parentNode === document.documentElement;
      visited.push({ kind: f.kind, x: Math.round((f.offsetX || 0) + r.left + Math.min(90, r.width / 2)),
        y: Math.round((f.offsetY || 0) + r.top + r.height / 2) });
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
    if (el.tagName === "SELECT") {
      // Dropdown: pick the option matching the detail (exact,
      // then prefix, then contains — text or value), verify
      // the selected value in the DOM. No match = missing,
      // never a guessed option.
      var want = norm(value);
      var opts = Array.prototype.slice.call(el.options || []);
      var chosen = null; var chosenScore = -1;
      opts.forEach(function (o) {
        if (o.disabled) return;
        var text = norm(o.textContent); var val = norm(o.value);
        if (!want || (!text && !val)) return;
        var score = -1;
        if (text === want || val === want) score = 100;
        else if (text.indexOf(want) === 0 || val.indexOf(want) === 0) score = 80;
        else if (text.indexOf(want) !== -1 || (val && want.indexOf(val) !== -1 && val.length > 1)) score = 60;
        if (score > chosenScore) { chosenScore = score; chosen = o; }
      });
      if (!value || !chosen) {
        var selNow = el.selectedIndex >= 0 ? opts[el.selectedIndex] : null;
        if (!value && selNow && norm(selNow.textContent) && !/^(select|choose|please select)/.test(norm(selNow.textContent))) {
          filled.push(pretty[f.kind]);
        } else missing.push(pretty[f.kind]);
        continue;
      }
      el.focus(); el.click();
      el.value = chosen.value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(200);
      if (el.value === chosen.value) filled.push(pretty[f.kind]);
      else missing.push(pretty[f.kind]);
      continue;
    }
    if (!value) {
      if (!String(el.value || "").trim()) missing.push(pretty[f.kind]);
      continue;
    }
    if (String(el.value || "") === value) { filled.push(pretty[f.kind]); continue; }
    el.focus(); el.click();
    var elDoc = el.ownerDocument || document;
    try { elDoc.execCommand("selectAll", false, null); } catch (e) {}
    // Type visibly, character by character, so the user watches
    // Kelik write in the field (not a silent value paste).
    var inserted = true;
    for (var ci = 0; ci < value.length; ci++) {
      var okChar = false;
      try { okChar = elDoc.execCommand("insertText", false, value[ci]); } catch (e) {}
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
    visited: visited, authForm: authForm, origin: location.origin,
    // A new signup password never goes through the secure card.
    secureCard: authForm !== "signup" && sensitive.indexOf("password") !== -1 };
}

function buildFillFormScript(details) {
  // Only non-sensitive details ever enter the page script.
  var safe = {};
  ["name", "email", "phone", "username", "address", "city", "company", "message", "country", "language", "gender"].forEach(function (k) {
    if (details && typeof details[k] === "string" && details[k].trim()) safe[k] = details[k].trim().slice(0, 200);
  });
  return withCursorHelpers("(" + kelikFillForm.toString() + ")(" + JSON.stringify(safe) + ")");
}

module.exports = { buildFillFormScript, kelikFillForm };
