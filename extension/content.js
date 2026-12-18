"use strict";
/**
 * Kelik content script: runs in the user's Chrome tab.
 * Only acts on commands relayed from the paired Kelik app on
 * this computer (via the extension background worker). Shows a
 * visible cursor that glides to the target before clicking.
 * Passwords only ever come from Kelik's secure card (user
 * typed it there, pressed OK) and go straight into the
 * highlighted password field — never stored or read back.
 * OTP / card fields are always the user's own step.
 * Reads page structure (links,
 * buttons, form fields, visible text) for Kelik; nothing is
 * sent anywhere except back to the local Kelik app.
 *
 * Unified snapshot (3.20.51): same format as Kelik Browser -
 * role + name + state + eID list, viewport/task slice, settle
 * wait, shadow DOM, blockers, hidden text for the injection
 * guard. Runs in all frames; sub-frames report their snapshot
 * to the background worker, which merges one list. Kelik works
 * on most websites, not every website.
 */
(() => {
  if (window.__kelikExtensionLoaded) return;
  window.__kelikExtensionLoaded = true;

  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
  const visible = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };
  const labelOf = (el) => norm(
    el.getAttribute("aria-label") || el.getAttribute("placeholder") ||
    (el.tagName === "INPUT" ? (["submit", "button"].includes((el.getAttribute("type") || "").toLowerCase()) ? el.value : "")
      : el.tagName === "TEXTAREA" ? "" : el.innerText) ||
    el.getAttribute("title") || el.name || el.id || "",
  ).slice(0, 120);

  function fingerprint() {
    const text = norm(document.body ? document.body.innerText : "").slice(0, 4000);
    let h = 0;
    for (let i = 0; i < text.length; i += 1) h = ((h << 5) - h + text.charCodeAt(i)) | 0;
    return String(h);
  }

  // --- Unified snapshot: verbatim copy of desktop/click-finder.cjs
  // kelikUnifiedSnapshot + kelikClickById (parity tested). ---
  async function kelikUnifiedSnapshot(opts) {
    opts = opts || {};
    var cap = Math.max(1, Math.min(200, opts.cap || 80));
    var taskHint = String(opts.taskHint || "").toLowerCase();
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

    // --- settle: readyState + mutation quiet (300ms), cap 2500ms ---
    var settled = false;
    try {
      var deadline = Date.now() + (opts.settleCapMs || 2500);
      while (document.readyState !== "complete" && Date.now() < deadline) await wait(100);
      var lastMutation = Date.now();
      var observer = new MutationObserver(function () { lastMutation = Date.now(); });
      if (document.documentElement) {
        observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      }
      while (Date.now() < deadline) {
        if (Date.now() - lastMutation >= 300) { settled = true; break; }
        await wait(60);
      }
      observer.disconnect();
      if (Date.now() >= deadline) settled = Date.now() - lastMutation >= 300;
    } catch (e) { settled = false; }

    var clean = function (s) { return String(s || "").replace(/\s+/g, " ").trim(); };
    var SELECTOR = [
      "a[href]", "button", "input", "select", "textarea", "summary",
      "[role='button']", "[role='link']", "[role='menuitem']", "[role='tab']",
      "[role='checkbox']", "[role='radio']", "[role='switch']", "[role='option']",
      "[role='textbox']", "[role='searchbox']", "[role='combobox']", "[role='slider']",
      "[contenteditable='true']", "[onclick]", "[tabindex]",
    ].join(",");

    var implicitRole = function (el) {
      var explicit = el.getAttribute && el.getAttribute("role");
      if (explicit) return explicit.toLowerCase();
      var tag = String(el.tagName || "").toLowerCase();
      var type = String(el.getAttribute && el.getAttribute("type") || "").toLowerCase();
      if (tag === "a") return "link";
      if (tag === "button" || type === "submit" || type === "button" || type === "image") return "button";
      if (tag === "select") return "combobox";
      if (tag === "textarea") return "textbox";
      if (tag === "summary") return "button";
      if (tag === "input") {
        if (type === "checkbox") return "checkbox";
        if (type === "radio") return "radio";
        if (type === "search") return "searchbox";
        if (type === "range") return "slider";
        return "textbox";
      }
      if (el.isContentEditable) return "textbox";
      return "button";
    };

    // Accessible name: aria-label > aria-labelledby > <label> >
    // placeholder > alt/title > visible text > submit value.
    // Never class, never DOM id.
    var nameOf = function (el, doc) {
      var aria = clean(el.getAttribute && el.getAttribute("aria-label"));
      if (aria) return aria.slice(0, 160);
      var labelledBy = el.getAttribute && el.getAttribute("aria-labelledby");
      if (labelledBy) {
        var parts = [];
        labelledBy.split(/\s+/).forEach(function (id) {
          var t = doc.getElementById(id);
          if (t) parts.push(clean(t.textContent));
        });
        if (parts.join(" ").trim()) return parts.join(" ").slice(0, 160);
      }
      if (el.id && doc.querySelector) {
        var lab = null;
        try { lab = doc.querySelector("label[for='" + el.id.replace(/'/g, "") + "']"); } catch (e) {}
        if (lab && clean(lab.textContent)) return clean(lab.textContent).slice(0, 160);
      }
      var wrap = el.closest && el.closest("label");
      if (wrap && clean(wrap.textContent)) return clean(wrap.textContent).slice(0, 160);
      var placeholder = clean(el.getAttribute && el.getAttribute("placeholder"));
      if (placeholder) return placeholder.slice(0, 160);
      var alt = clean(el.alt || (el.getAttribute && el.getAttribute("alt")));
      if (alt) return alt.slice(0, 160);
      var type = String(el.getAttribute && el.getAttribute("type") || "").toLowerCase();
      if ((type === "submit" || type === "button") && clean(el.value)) return clean(el.value).slice(0, 160);
      var clsName = String(el.className || "");
      if (/ad-overlay-close/.test(clsName)) return "Close ad";
      if (/skip-ad|ad-skip/.test(clsName)) {
        var sv = clean(el.innerText || "");
        return /^skip in/i.test(sv) ? sv.slice(0, 160) : "Skip ad";
      }
      var visible = clean(el.innerText || "");
      if (visible && visible.length <= 160) return visible;
      var title = clean(el.getAttribute && el.getAttribute("title"));
      if (title) return title.slice(0, 160);
      var img = el.querySelector && el.querySelector("img[alt]");
      if (img && clean(img.alt)) return clean(img.alt).slice(0, 160);
      return visible.slice(0, 160);
    };

    var stateOf = function (el) {
      var s = {};
      var aria = function (n) { return el.getAttribute && el.getAttribute(n); };
      if (el.disabled || aria("aria-disabled") === "true") s.disabled = true;
      if (el.type === "checkbox" || el.type === "radio" || aria("aria-checked") !== null) {
        s.checked = Boolean(el.checked || aria("aria-checked") === "true");
      }
      if (aria("aria-expanded") !== null) s.expanded = aria("aria-expanded") === "true";
      if (aria("aria-selected") === "true") s.selected = true;
      if (aria("aria-pressed") === "true") s.pressed = true;
      if (el.required || aria("aria-required") === "true") s.required = true;
      if (el.readOnly || aria("aria-readonly") === "true") s.readonly = true;
      return s;
    };

    var found = [];        // {el, frame, rect}
    var hiddenParts = [];
    var canvasCount = 0, videoCount = 0, crossOriginFrames = 0, unnamedClickable = 0;
    var scanned = 0;
    var MAX_SCAN = 2500;

    var isHiddenStyle = function (el, win) {
      try {
        var st = win.getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden") return true;
        if (parseFloat(st.opacity || "1") === 0) return true;
        if (parseFloat(st.fontSize || "16") <= 1) return true;
        return false;
      } catch (e) { return false; }
    };

    var collect = function (root, doc, win, frame, depth) {
      if (depth > 6 || scanned > MAX_SCAN) return;
      var els;
      try { els = root.querySelectorAll(SELECTOR); } catch (e) { return; }
      for (var i = 0; i < els.length && scanned <= MAX_SCAN; i++) {
        var el = els[i];
        scanned++;
        var type = String(el.getAttribute && el.getAttribute("type") || "").toLowerCase();
        if (type === "hidden") continue;
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { continue; }
        if (!rect || rect.width <= 0 || rect.height <= 0) continue;
        if (isHiddenStyle(el, win)) continue;
        if (el.getAttribute && el.getAttribute("aria-hidden") === "true") continue;
        // Skip wrappers whose inner real control is also collected.
        found.push({ el: el, doc: doc, frame: frame, rect: rect });
      }
      // Div-buttons: cursor:pointer, control-sized, named, and not
      // wrapping a real control. Named ones join structure; unnamed
      // ones are counted as the screenshot-fallback signal.
      try {
        var all = found.length < 250 ? root.querySelectorAll("div, span, li") : [];
        for (var j = 0; j < all.length && scanned <= MAX_SCAN; j++) {
          var d = all[j];
          scanned++;
          if (d.querySelector && d.querySelector("a[href], button, input, select, textarea")) continue;
          var r2;
          try { r2 = d.getBoundingClientRect(); } catch (e) { continue; }
          if (!r2 || r2.width < 24 || r2.height < 16 || r2.width > win.innerWidth * 0.7 || r2.height > 120) continue;
          var cursor = "";
          try { cursor = win.getComputedStyle(d).cursor; } catch (e) {}
          if (cursor !== "pointer") continue;
          if (isHiddenStyle(d, win)) continue;
          var nm = nameOf(d, doc);
          if (nm && nm.length <= 80) found.push({ el: d, doc: doc, frame: frame, rect: r2, divButton: true });
          else unnamedClickable++;
        }
      } catch (e) { /* div scan is best-effort */ }
      // Shadow DOM + canvas/video counts + hidden text.
      try {
        var every = root.querySelectorAll("*");
        for (var k = 0; k < every.length && scanned <= MAX_SCAN; k++) {
          var node = every[k];
          scanned++;
          var tag = String(node.tagName || "").toLowerCase();
          if (tag === "canvas") canvasCount++;
          if (tag === "video") videoCount++;
          if (node.shadowRoot) collect(node.shadowRoot, doc, win, "shadow", depth + 1);
          if (tag === "iframe") {
            var frameDoc = null;
            try { frameDoc = node.contentDocument; } catch (e) { frameDoc = null; }
            if (frameDoc && frameDoc.documentElement) {
              collect(frameDoc, frameDoc, node.contentWindow || win, "iframe", depth + 1);
            } else {
              crossOriginFrames++;
            }
          }
          // Hidden instruction carrier: not rendered, but has text.
          if (hiddenParts.join(" ").length < 2000
            && (node.getAttribute && (node.getAttribute("aria-hidden") === "true"))
            && clean(node.textContent) && clean(node.textContent).length > 20
            && !node.querySelector("*")) {
            hiddenParts.push(clean(node.textContent).slice(0, 500));
          }
        }
      } catch (e) { /* traversal is best-effort */ }
      // display:none text (top level only, cheap): style-hidden leaf nodes.
      if (depth === 0 && hiddenParts.join(" ").length < 2000) {
        try {
          var hiddenEls = doc.querySelectorAll("[style*='display:none'], [style*='display: none'], [hidden]");
          for (var h = 0; h < hiddenEls.length && h < 40; h++) {
            var ht = clean(hiddenEls[h].textContent);
            if (ht.length > 20) hiddenParts.push(ht.slice(0, 500));
          }
        } catch (e) {}
      }
    };
    collect(document, document, window, "main", 0);

    // Dedupe nested duplicates (wrapper + inner control, same name):
    // keep the innermost / smallest box.
    var deduped = [];
    found.forEach(function (item) {
      var name = nameOf(item.el, item.doc);
      item.name = name;
      item.role = item.divButton ? "button" : implicitRole(item.el);
      var dup = deduped.findIndex(function (d) {
        return d.name === name && name
          && (d.el.contains(item.el) || item.el.contains(d.el));
      });
      if (dup >= 0) {
        var existing = deduped[dup];
        var area = function (x) { return x.rect.width * x.rect.height; };
        if (area(item) < area(existing)) deduped[dup] = item;
      } else {
        deduped.push(item);
      }
    });
    deduped.forEach(function (item) { if (!item.name) unnamedClickable++; });

    // Viewport + task slice, DOM order inside each band.
    var hintWords = taskHint.split(/[^a-z0-9]+/).filter(function (w) { return w.length > 2; });
    var band = function (item) {
      if (/^(skip( ad| ads)?|close ad|mute|unmute)\b/i.test(item.name)) return 0;
      var inView = item.rect.bottom > 0 && item.rect.top < innerHeight
        && item.rect.right > 0 && item.rect.left < innerWidth;
      item.inViewport = inView;
      var taskMatch = hintWords.some(function (w) { return item.name.toLowerCase().indexOf(w) !== -1; });
      if (inView && taskMatch) return 0;
      if (inView) return 1;
      if (taskMatch) return 2;
      return 3;
    };
    var ordered = deduped
      .map(function (item, i) { return { item: item, i: i, b: band(item) }; })
      .sort(function (a, b) { return a.b - b.b || a.i - b.i; })
      .map(function (x) { return x.item; });
    var sliced = ordered.slice(0, cap);

    // Registry for click-by-eID. Only sliced elements are clickable;
    // a stale id from an old snapshot fails honestly.
    var registry = {};
    var elements = sliced.map(function (item, i) {
      var id = "e" + (i + 1);
      registry[id] = item.el;
      var el = item.el;
      var type = String(el.getAttribute && el.getAttribute("type") || "").toLowerCase();
      var out = {
        id: id,
        tag: String(el.tagName || "").toLowerCase(),
        role: item.role,
        name: item.name,
        text: item.name,
        state: stateOf(el),
        inViewport: item.inViewport,
        x: Math.round(item.rect.left + item.rect.width / 2),
        y: Math.round(item.rect.top + item.rect.height / 2),
        frame: item.frame,
      };
      if (out.tag === "input") out.type = type || "text";
      // Autocomplete distinguishes login (current-password)
      // from signup (new-password) — never the value itself.
      var ac = el.getAttribute && el.getAttribute("autocomplete");
      if (ac) out.autocomplete = String(ac).slice(0, 40);
      if (el.href) out.href = String(el.href).slice(0, 500);
      if ((out.tag === "input" || out.tag === "textarea") && type !== "password") {
        out.valueLength = String(el.value || "").length; out.value = String(el.value || "").slice(0, 120);
      }
      if (out.tag === "select") {
      out.value = String(el.value || "").slice(0, 120);
      out.options = Array.prototype.slice.call(el.options || []).slice(0, 40)
        .map(function (o) { return String(o.textContent || o.value || "").trim().slice(0, 80); });
      var sel = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
      out.selectedText = sel ? String(sel.textContent || "").trim().slice(0, 80) : "";
    }
      return out;
    });
    try { window.__kelikElements = registry; } catch (e) {}

    // --- blockers ---
    var bodyText = "";
    try { bodyText = clean(document.body ? document.body.innerText : "").slice(0, 4000); } catch (e) {}
    var cookieChoiceRe = /^(reject( all)?|decline( all)?|refuse( all)?|accept( all)?( cookies)?|allow( all)?( cookies)?|manage( cookies| preferences| choices)?|cookie settings|customi[sz]e|only (necessary|essential)|(necessary|essential) only|continue without accepting|dismiss|got it|no thanks)$/i;
    var cookieChoices = elements
      .map(function (e) { return e.name; })
      .filter(function (n) { return cookieChoiceRe.test(n.trim()); });
    var cookie = null;
    var cookieText = /\b(cookies?|consent|we value your privacy)\b/i.test(bodyText);
    var hasReject = cookieChoices.some(function (n) { return /^(reject|decline|refuse|only|necessary|essential|continue without)/i.test(n.trim()); });
    var hasAccept = cookieChoices.some(function (n) { return /^(accept|allow)/i.test(n.trim()); });
    if ((cookieText && cookieChoices.length) || (hasReject && hasAccept)) {
      // Blocking = a dialog overlay OR a fixed bottom/top cookie
      // BAR (full-width strip anchored to an edge): both cover
      // controls and intercept clicks, so both dismiss first.
      var blocking = false;
      try {
        var overlays = document.querySelectorAll("[role='dialog'], [aria-modal='true']");
        for (var o = 0; o < overlays.length; o++) {
          var or = overlays[o].getBoundingClientRect();
          if (or.width > innerWidth * 0.5 && or.height > innerHeight * 0.3
            && /\b(cookies?|consent|privacy)\b/i.test(overlays[o].innerText || "")) blocking = true;
        }
        deduped.forEach(function (item) {
          if (!cookieChoiceRe.test(String(item.name || "").trim())) return;
          var node = item.el;
          for (var up = 0; node && up < 7; up++) {
            var nr = node.getBoundingClientRect ? node.getBoundingClientRect() : null;
            var pos = "";
            try { pos = getComputedStyle(node).position; } catch (e) {}
            if (nr && (pos === "fixed" || pos === "sticky")
              && nr.width > innerWidth * 0.5 && nr.height >= 36
              && (nr.bottom >= innerHeight - 4 || nr.top <= 4)) blocking = true;
            node = node.parentElement || (node.getRootNode && node.getRootNode().host) || null;
          }
        });
      } catch (e) {}
      cookie = { blocking: blocking, choices: cookieChoices.slice(0, 8) };
    }
    var captcha = false;
    try {
      captcha = Boolean(document.querySelector(
        "iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile'], .g-recaptcha, .h-captcha"))
        || /\b(verify you are human|i'?m not a robot|complete the captcha)\b/i.test(bodyText);
    } catch (e) {}
    var login = elements.some(function (e) { return e.type === "password"; });

    // YouTube ad state (Zain: video mein ad skip nahi hota):
    // semantic blocker only — player classes are read here in
    // the page, never exposed to the model. Skip is clicked
    // only when YouTube itself shows the button; no adblock
    // bypass, no seeking past an unskippable ad.
    var adState = null;
    try {
      var player = document.querySelector("#movie_player, .html5-video-player");
      var vid = document.querySelector("video");
      var pcls = player ? String(player.className || "") : "";
      var adShowing = /\bad-(showing|interrupting)\b/.test(pcls);
      var visEl = function (el) {
        if (!el) return false;
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !isHiddenStyle(el, window);
      };
      var skipBtn = document.querySelector(
        ".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot button, .ytp-ad-skip-button-container button, button[class*='skip-ad'], [class*='ytp-ad-skip'] button, .videoAdUiSkipButton, button[aria-label='Skip ad' i], button[aria-label='Skip Ads' i]");
      var skipVisible = visEl(skipBtn)
        && !(skipBtn.disabled || skipBtn.getAttribute("aria-disabled") === "true");
      var adText = "";
      var adTextEls = document.querySelectorAll(
        ".ytp-ad-text, .ytp-ad-preview-text, .ytp-ad-simple-ad-badge, .ytp-ad-duration-remaining");
      for (var a = 0; a < adTextEls.length; a++)
        if (visEl(adTextEls[a])) adText += " " + clean(adTextEls[a].textContent);
      var cd = (adText + " " + clean(skipBtn ? skipBtn.innerText : ""))
        .match(/(?:skip (?:ads? )?in|video will begin in|ad ends in) (\d{1,2})/i);
      var overlayEl = document.querySelector(".ytp-ad-overlay-container, .ytp-ad-image-overlay");
      var overlayCloseEl = document.querySelector(
        ".ytp-ad-overlay-close-button, .ytp-ad-overlay-close-container button");
      if (adShowing || skipVisible || cd || visEl(overlayEl)) {
        adState = {
          showing: Boolean(adShowing || skipVisible || cd),
          skipAvailable: Boolean(skipVisible && !cd),
          skipInSeconds: cd ? Number(cd[1]) : undefined,
          overlay: visEl(overlayEl) || undefined,
          overlayClose: visEl(overlayCloseEl) || undefined,
          muted: vid ? Boolean(vid.muted) : undefined,
          remainingSeconds: adShowing && vid && isFinite(vid.duration)
            ? Math.max(0, Math.round(vid.duration - vid.currentTime)) : undefined,
        };
      }
    } catch (e) { adState = null; }
    var fingerprintText = bodyText;
    var hash = 0;
    for (var f = 0; f < fingerprintText.length; f++) {
      hash = ((hash << 5) - hash + fingerprintText.charCodeAt(f)) | 0;
    }

    return {
      formatVersion: 1,
      url: location.href,
      title: document.title,
      text: bodyText,
      elements: elements,
      totalElements: deduped.length,
      truncated: deduped.length > elements.length,
      video: (function () { try { var v = document.querySelector('video'); return v ? { paused: v.paused, muted: Boolean(v.muted), currentTime: Math.round(v.currentTime * 10) / 10 } : undefined; } catch (e) { return undefined; } })(),
    settled: settled,
      scrolled: window.scrollY > 40,
      scrollY: Math.round(window.scrollY),
      fingerprint: String(hash),
      hiddenText: hiddenParts.join("\n").slice(0, 2000),
      blockers: {
        cookie: cookie || undefined,
        captcha: captcha || undefined,
        login: login || undefined,
        ad: adState || undefined,
        canvasCount: canvasCount || undefined,
        videoCount: videoCount || undefined,
        unnamedClickable: unnamedClickable || undefined,
        crossOriginFrames: crossOriginFrames || undefined,
      },
    };
  }
  async function kelikClickById(id) {
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var registry = window.__kelikElements || {};
    var el = registry[id];
    if (!el || !document.documentElement.contains(el) && !(el.getRootNode && el.getRootNode().host)) {
      // Shadow/iframe elements are not in the main document tree;
      // connectedness is the honest check there.
      if (!el || el.isConnected === false) {
        return { clicked: false, verified: false, found: false, layer: "structure",
          label: String(id || ""), error: "Element " + id + " is not in the latest snapshot. Nothing was clicked." };
      }
    }
    if (el.disabled || (el.getAttribute && el.getAttribute("aria-disabled") === "true")) {
      return { clicked: false, verified: false, found: true, layer: "structure",
        label: String(id), error: "Element " + id + " is disabled. Nothing was clicked." };
    }
    var r0 = el.getBoundingClientRect(); var inView = r0.bottom > 0 && r0.top < innerHeight && r0.right > 0 && r0.left < innerWidth; if (!inView) { try { el.scrollIntoView({ block: "center", inline: "center" }); } catch (e) {} await wait(320); }
    var r = el.getBoundingClientRect();
    var label = String(el.innerText || (el.getAttribute && el.getAttribute("aria-label")) || id).trim().slice(0, 40);
    var ensure = window.__kelikEnsureCursor;
    var cursorAck = null;
    try { if (ensure && r.width) cursorAck = await ensure("Kelik: click " + label, r.left + r.width / 2, r.top + r.height / 2, 5000); } catch (e) { /* cursor must never kill the click */ }
    await wait(/skip/i.test(label) ? 350 : 1400); // skip fast, never hold
    if (window.__kelikUserControl || window.__kelikStop) {
      window.__kelikStop = false;
      return { clicked: false, verified: false, found: true, layer: "structure", label: label, stopped: true };
    }
    var snapFn = window.__kelikPageSnapshot;
    var before = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
    var stateBefore = [el.innerText || "", el.getAttribute && el.getAttribute("aria-pressed") || "",
      el.getAttribute && el.getAttribute("aria-checked") || "",
      el.getAttribute && el.getAttribute("aria-expanded") || "",
      el.getAttribute && el.getAttribute("aria-selected") || "",
      el.checked ? "checked" : "", el.className || "",
      "value" in el ? String(el.value || "") : "",
      typeof el.selectedIndex === "number" ? el.selectedIndex : ""].join("|");
    try { el.focus && el.focus(); } catch (e) {}
    // Coordinate click (Zain PC: YouTube search icon ignored a
    // bare el.click()): full pointer sequence at the element
    // centre on whatever is actually hit there, then click.
    r = el.getBoundingClientRect(); // page may shift during glide
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var hit = null;
    try { hit = document.elementFromPoint(cx, cy); } catch (e) {}
    var clickEl = hit && (el.contains(hit) || hit === el) ? hit : el;
    ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach(function (type) {
      try { clickEl.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, view: window })); } catch (e) {}
    });
    if (typeof clickEl.click === "function") clickEl.click();
    else if (typeof el.click === "function") el.click();
    await wait(700);
    var after = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
    var stateAfter = "";
    try {
      stateAfter = [el.innerText || "", el.getAttribute && el.getAttribute("aria-pressed") || "",
        el.getAttribute && el.getAttribute("aria-checked") || "",
        el.getAttribute && el.getAttribute("aria-expanded") || "",
        el.getAttribute && el.getAttribute("aria-selected") || "",
        el.checked ? "checked" : "", el.className || "",
        "value" in el ? String(el.value || "") : "",
        typeof el.selectedIndex === "number" ? el.selectedIndex : ""].join("|");
    } catch (e) { stateAfter = "gone"; }
    var verified = before.url !== after.url || before.title !== after.title
      || before.hash !== after.hash || stateBefore !== stateAfter;
    return { clicked: true, verified: verified, found: true, layer: "structure", label: label,
      cursor: cursorAck, cursorMoved: cursorAck && typeof cursorAck.visible === "boolean" ? Boolean(cursorAck.visible && cursorAck.moved) : true };
  }
  // Cursor helpers the verbatim click-by-id expects: the real
  // labelled cursor glides to the target before the click.
  window.__kelikEnsureCursor = async (label, x, y) => {
    await glideTo(x - 4, y - 4, String(label || "Kelik").replace(/^Kelik:\s*/, ""));
    return showCursor(String(label || "Kelik").replace(/^Kelik:\s*/, "")).cursor;
  };
  window.__kelikPageSnapshot = () => ({
    url: location.href, title: document.title, hash: fingerprint(),
  });

  async function readPage(opts) {
    const snap = await kelikUnifiedSnapshot(opts || {});
    // Legacy derived views for older bridge code paths.
    const links = snap.elements.filter((e) => e.role === "link")
      .map((e) => ({ label: norm(e.name), tag: e.tag })).filter((x) => x.label);
    const buttons = snap.elements.filter((e) => e.role === "button")
      .map((e) => ({ label: norm(e.name), tag: e.tag })).filter((x) => x.label);
    const fields = snap.elements
      .filter((e) => ["textbox", "searchbox", "combobox", "checkbox", "radio"].includes(e.role))
      .map((e) => ({ label: norm(e.name), type: e.type || e.tag, valueLength: e.valueLength }));
    return { ...snap, links, buttons, fields };
  }

  // Visible cursor overlay: 34px, labelled, glides like a hand.
  // Zain 2026-12-16: mouse Chrome mein nahi aa raha tha. Fixes:
  // shadow-DOM host (page CSS/CSP cannot hide it), !important
  // position/z-index, timer-driven glide (rAF pauses in an
  // unfocused Chrome window), shown on EVERY command incl.
  // open/read/scroll, watchdog re-attaches if the page removes it.
  let cursorHost = null;
  let cursorEl = null;
  let cursorTag = null;
  let cursorPos = { x: 60, y: Math.max(60, window.innerHeight - 80) };
  function ensureCursor() {
    if (cursorHost && document.documentElement.contains(cursorHost)) return cursorEl;
    cursorHost = document.createElement("div");
    cursorHost.id = "kelik-cursor-host";
    cursorHost.setAttribute("aria-hidden", "true");
    const imp = (k, v) => cursorHost.style.setProperty(k, v, "important");
    imp("position", "fixed"); imp("left", "0"); imp("top", "0");
    imp("width", "34px"); imp("height", "34px");
    imp("z-index", "2147483647"); imp("pointer-events", "none");
    imp("display", "block"); imp("visibility", "visible"); imp("opacity", "1");
    imp("margin", "0"); imp("padding", "0"); imp("background", "transparent");
    imp("transform", `translate(${cursorPos.x}px,${cursorPos.y}px)`);
    const root = cursorHost.attachShadow ? cursorHost.attachShadow({ mode: "closed" }) : cursorHost;
    cursorEl = document.createElement("div");
    cursorEl.id = "kelik-cursor";
    cursorEl.style.cssText = "position:relative;width:34px;height:34px;pointer-events:none";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "34"); svg.setAttribute("height", "34");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "#ff7a59"); svg.setAttribute("stroke", "#17352b");
    svg.setAttribute("stroke-width", "1.4");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z");
    svg.appendChild(path); cursorEl.appendChild(svg);
    cursorTag = document.createElement("span");
    cursorTag.id = "kelik-cursor-label";
    cursorTag.style.cssText = "position:absolute;left:30px;top:22px;background:#17352b;color:#fff;"
      + "font:600 12px system-ui,sans-serif;padding:3px 8px;border-radius:999px;white-space:nowrap";
    cursorEl.appendChild(cursorTag);
    root.appendChild(cursorEl);
    (document.body || document.documentElement).appendChild(cursorHost);
    return cursorEl;
  }
  // Watchdog: SPA frameworks wipe unknown nodes; put it back.
  setInterval(() => {
    if (cursorHost && !document.documentElement.contains(cursorHost)) {
      try { (document.body || document.documentElement).appendChild(cursorHost); } catch {}
    }
  }, 1000);

  function glideTo(x, y, label, durationMs) {
    return new Promise((resolve) => {
      ensureCursor();
      if (cursorTag) cursorTag.textContent = label ? `Kelik: ${label}` : "Kelik";
      const from = { ...cursorPos };
      const start = Date.now();
      const dist = Math.hypot(x - from.x, y - from.y);
      const duration = durationMs || 1100;
      // Timer, not rAF: Chrome pauses rAF when its window is
      // behind the Kelik app, which froze the mouse mid-glide.
      const step = () => {
        const t = Math.min(1, (Date.now() - start) / duration);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        cursorPos = { x: from.x + (x - from.x) * ease, y: from.y + (y - from.y) * ease };
        if (cursorHost) cursorHost.style.setProperty(
          "transform", `translate(${cursorPos.x}px,${cursorPos.y}px)`, "important");
        if (t < 1) setTimeout(step, 16);
        else setTimeout(() => resolve({ ...showCursor(label).cursor, moved: dist > 4, distance: Math.round(dist) }), 250);
      };
      step();
    });
  }
  function showCursor(label) {
    ensureCursor();
    if (cursorTag) cursorTag.textContent = label ? `Kelik: ${label}` : "Kelik";
    const r = cursorHost ? cursorHost.getBoundingClientRect() : null;
    const visible = Boolean(cursorHost && document.documentElement.contains(cursorHost)
      && r && r.width > 0 && r.left >= -40 && r.top >= -40
      && r.left < window.innerWidth && r.top < window.innerHeight
      && getComputedStyle(cursorHost).visibility !== "hidden"
      && getComputedStyle(cursorHost).display !== "none");
    return { ok: visible, cursor: { ...cursorPos, visible, moved: false } };
  }

  // Every name a control answers to (YouTube: aria-label
  // "Subscribe to X" + nested span "Subscribe"; logo link
  // aria-label "YouTube Home" around an SVG).
  function namesOf(el) {
    const names = [];
    const push = (v) => { const n = norm(v); if (n && n.length <= 160 && !names.includes(n)) names.push(n); };
    push(el.getAttribute("aria-label"));
    push(el.getAttribute("title"));
    push(el.value);
    push(el.getAttribute("placeholder"));
    push(el.alt);
    push(el.innerText);
    if (el.textContent && el.textContent.length <= 200) push(el.textContent);
    const img = el.querySelector && el.querySelector("img[alt]");
    if (img) push(img.alt);
    if (el.id) push(el.id);
    return names;
  }

  function findByLabel(label) {
    const want = norm(label).replace(/[-_]+/g, " ");
    // Generic: any/first video = first visible thumbnail/title.
    if (/^(any |first )?(video|thumbnail)$/.test(want)) {
      const vids = [...document.querySelectorAll(
        "ytd-rich-item-renderer a#thumbnail[href*='/watch'], ytd-video-renderer a#thumbnail[href*='/watch'], " +
        "ytd-compact-video-renderer a#thumbnail[href*='/watch'], a#video-title-link[href*='/watch'], " +
        "a#video-title[href*='/watch'], ytd-thumbnail a[href*='/watch'], a[href*='/watch?v='], a[href*='/shorts/']",
      )].filter(visible);
      return vids[0] || null;
    }
    if (/^(any |first )?(link|button)$/.test(want)) {
      const sel = want.includes("button") ? "main button, main [role='button'], button" : "main a[href], a[href]";
      return [...document.querySelectorAll(sel)].filter(visible)[0] || null;
    }
    // YouTube Skip button text is just "Skip" (Zain PC: label
    // "Skip ad" never matched it, ad never skipped).
    if (/^skip( ad| ads)?$/.test(want)) {
      const btn = [...document.querySelectorAll(
        ".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot button, .ytp-ad-skip-button-container button, button[class*='skip-ad'], [class*='ytp-ad-skip'] button, .videoAdUiSkipButton, button[aria-label='Skip ad' i], button[aria-label='Skip Ads' i]")]
        .filter(visible)
        .find((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true"
          && !/^skip in/i.test(String(b.innerText || "").trim()));
      if (btn) return btn;
    }
    const aliases = {
      "skip ad": ["skip ad", "skip ads", "skip"],
      "skip ads": ["skip ads", "skip ad", "skip"],
      "sign in": ["sign in", "log in", "login"],
      "log in": ["log in", "sign in", "login"],
      login: ["login", "log in", "sign in"],
      "sign up": ["sign up", "register", "create account", "create new account"],
      register: ["register", "sign up", "create account", "create new account"],
      "create account": ["create account", "create new account", "sign up", "register"],
      youtube: ["youtube", "youtube home"],
      "search button": ["search", "search button", "search icon"],
      "search icon": ["search", "search icon", "search button"],
    };
    const wants = aliases[want] || [want];
    const collectAll = (root, out, depth) => {
      if (depth > 6) return out;
      try {
        out.push(...root.querySelectorAll(
          "a[href], button, [role='button'], [role='link'], [role='menuitem'], [role='tab'], " +
          "input[type='submit'], input[type='button'], summary, [onclick], " +
          "yt-button-shape, yt-subscribe-button-view-model, ytd-button-renderer, " +
          "ytd-subscribe-button-renderer, tp-yt-paper-button, yt-icon-button, ytd-logo, [aria-label], [title]"));
        for (const node of root.querySelectorAll("*")) {
          if (node.shadowRoot) collectAll(node.shadowRoot, out, depth + 1);
        }
      } catch { /* cross-origin / detached */ }
      return out;
    };
    const els = collectAll(document, [], 0).filter(visible);
    let best = null, bestScore = -1;
    for (const el of els) {
      if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
      let score = -1;
      for (const n of namesOf(el)) {
        for (const w of wants) {
          if (n === w) score = Math.max(score, 100);
          else if (n.startsWith(w + " ")) score = Math.max(score, 88);
          else if (n.includes(" " + w + " ") || n.endsWith(" " + w)) score = Math.max(score, 72);
          else if (n.includes(w)) score = Math.max(score, 55);
        }
      }
      if (want === "youtube" && (/youtube\.com\/?($|[?#])/.test(el.href || "") || el.id === "logo")) {
        score = Math.max(score, 92);
      }
      // Exact card/project/repo beats nav/footer (Zain PC:
      // kelik project visible, click failed / About-Pricing).
      try {
        const slug = want.replace(/ /g, "-");
        if (el.href && new RegExp("/" + slug + "([/?#]|$)").test(String(el.href).toLowerCase())) score = Math.max(score, 118);
        const head = el.querySelector && el.querySelector("h1,h2,h3,h4");
        if (head && norm(head.innerText || head.textContent) === want) score = Math.max(score, 116);
        if (el.closest && el.closest("header,footer,nav,[role='navigation'],[role='banner'],[role='contentinfo']")
            && !/^(about|pricing|sign in|log in|home|docs|features|products|solutions|resources|contact)$/.test(want)) score -= 35;
        if (el.closest && el.closest("main,[role='main']")) score += 8;
      } catch (e) {}
      const r = el.getBoundingClientRect();
      if (score >= 0 && r.width > innerWidth * 0.6 && r.height > 120) score -= 25;
      if (score > bestScore) { bestScore = score; best = el; }
    }
    if (!best || bestScore < 55) return null;
    // Card inner controls (Vercel "..." menu) must never steal
    // the card click: inner only when it itself matches want.
    const inner = best.querySelector && best.querySelector("button, a[href], [role='button']");
    if (inner && visible(inner)) {
      const slug2 = want.replace(/ /g, "-");
      const innerOk = namesOf(inner).some((n) => wants.some((w) => n === w || n.startsWith(w + " ")))
        || (inner.href && new RegExp("/" + slug2 + "([/?#]|$)").test(String(inner.href).toLowerCase()));
      if (innerOk) return inner;
    }
    return best;
  }

  const isSecretField = (el) => {
    const type = (el.getAttribute("type") || "").toLowerCase();
    const hints = norm(`${el.name || ""} ${el.id || ""} ${el.getAttribute("autocomplete") || ""} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("placeholder") || ""}`);
    return type === "password" ||
      /\b(otp|one[- ]?time|verification code|security code|card number|cvv|cvc|pin|password)\b/.test(hints) ||
      /cc-number|cc-csc|one-time-code/.test(hints);
  };


  // Form fill in the user's Chrome: visible cursor glides field
  // to field, types email/name/phone etc. character by
  // character, verifies each value in the DOM. Password / OTP /
  // card / PIN fields are highlighted for the user, never typed.
  async function fillForm(details) {
    details = details || {};
    const labelText = (el) => {
      const parts = [el.getAttribute("aria-label"), el.getAttribute("placeholder"),
        el.name, el.id, el.getAttribute("autocomplete"), el.type];
      if (el.id) {
        const lab = (el.ownerDocument || document).querySelector(`label[for='${el.id}']`);
        if (lab) parts.push(lab.textContent);
      }
      const wrap = el.closest && el.closest("label");
      if (wrap) parts.push(wrap.textContent);
      return norm(parts.filter(Boolean).join(" ")).replace(/[-_]+/g, " ");
    };
    const kindOf = (el, label) => {
      const type = String(el.type || "").toLowerCase();
      const auto = norm(el.getAttribute("autocomplete")).replace(/[-_]+/g, " ");
      if (type === "password" || /\b(password|passwd|passcode)\b/.test(label)
        || auto === "current password" || auto === "new password") return "password";
      if (/\b(otp|one time|verification code|security code|auth code|2fa|enter (the )?code)\b/.test(label)
        || (/\bcode\b/.test(label) && !/\b(postal|zip|promo|country|dialing|area) code\b/.test(label))
        || auto === "one time code") return "otp";
      if (/\b(card number|credit card|debit card|cvv|cvc|expiry|expiration)\b/.test(label)
        || /^cc /.test(auto)) return "card";
      if (/\bpin\b/.test(label)) return "pin";
      if (type === "email" || auto === "email" || /\b(e ?mail)\b/.test(label)) return "email";
      if (type === "tel" || auto === "tel" || /\b(phone|mobile|whatsapp|telephone)\b/.test(label)) return "phone";
      if (auto === "given name" || /\bfirst name\b/.test(label)) return "firstName";
      if (auto === "family name" || /\b(last name|surname)\b/.test(label)) return "lastName";
      if (auto === "name" || /\b(full name|your name|name)\b/.test(label)) return "name";
      if (auto === "username" || /\b(user ?name|user id|login id)\b/.test(label)) return "username";
      if (type === "search" || /\bsearch\b/.test(label)) return "search";
      if (/\b(address|street)\b/.test(label)) return "address";
      if (/\b(city|town)\b/.test(label)) return "city";
      if (/\b(company|business|organisation|organization)\b/.test(label)) return "company";
      if (/\b(country)\b/.test(label) || auto === "country name" || auto === "country") return "country";
      if (/\b(language|locale)\b/.test(label)) return "language";
      if (/\b(gender|sex)\b/.test(label) || auto === "sex") return "gender";
      if (/\b(message|comment|notes?|description|subject)\b/.test(label)) return "message";
      return "";
    };
    const valueFor = (kind) => {
      if (kind === "firstName") return String(details.name || "").split(/\s+/)[0] || "";
      if (kind === "lastName") return String(details.name || "").split(/\s+/).slice(1).join(" ") || "";
      if (kind === "username") return details.username || details.email || "";
      return details[kind] || "";
    };
    const pretty = { email: "email", phone: "phone number", name: "name",
      firstName: "first name", lastName: "last name", username: "username",
      address: "address", city: "city", company: "company", message: "message",
      country: "country", language: "language", gender: "gender",
      password: "password", otp: "verification code", card: "card details", pin: "PIN" };
    // Document + open shadow roots (nested) + same-origin
    // iframes, select dropdowns included. Cross-origin frames
    // are tried by the background worker per-frame.
    const fields = [];
    let scanned = 0;
    const collectFields = (root, offsetX, offsetY, depth) => {
      if (depth > 6 || scanned > 4000) return;
      let els = [];
      try { els = [...root.querySelectorAll("input, textarea, select")]; } catch { return; }
      for (const el of els) {
        scanned += 1;
        const type = String(el.type || "").toLowerCase();
        if (["hidden", "submit", "button", "checkbox", "radio", "file", "image", "reset"].includes(type)) continue;
        if (el.disabled || el.readOnly) continue;
        const r = el.getBoundingClientRect();
        const win = (el.ownerDocument && el.ownerDocument.defaultView) || window;
        let st = null;
        try { st = win.getComputedStyle(el); } catch { /* keep */ }
        if (r.width < 30 || r.height < 10) continue;
        if (st && (st.display === "none" || st.visibility === "hidden")) continue;
        const label = labelText(el);
        const kind = kindOf(el, label);
        if (kind && kind !== "search") fields.push({ el, kind, label, offsetX, offsetY });
      }
      let all = [];
      try { all = [...root.querySelectorAll("*")]; } catch { return; }
      for (const node of all) {
        if (scanned > 4000) return;
        scanned += 1;
        try {
          if (node.shadowRoot) collectFields(node.shadowRoot, offsetX, offsetY, depth + 1);
          if (String(node.tagName || "").toLowerCase() === "iframe") {
            let frameDoc = null;
            try { frameDoc = node.contentDocument; } catch { frameDoc = null; }
            if (frameDoc && frameDoc.documentElement) {
              const fr = node.getBoundingClientRect();
              collectFields(frameDoc, offsetX + fr.left, offsetY + fr.top, depth + 1);
            }
          }
        } catch { /* cross-origin etc. */ }
      }
    };
    collectFields(document, 0, 0, 0);
    const pws = fields.filter((f) => f.kind === "password");
    const btnTexts = [...document.querySelectorAll("button, input[type='submit']")]
      .map((b) => norm(b.innerText || b.value || b.getAttribute("aria-label") || ""));
    const signupBtn = btnTexts.some((t) => /^(sign up|register|create( new| an| your)? account|join now)$/.test(t));
    const loginBtn = btnTexts.some((t) => /^(log in|sign in|login)$/.test(t));
    const authForm = (pws.some((f) => /new password|confirm|repeat|create (a )?password/.test(f.label)) || pws.length >= 2)
      ? "signup"
      : pws.some((f) => /current password|enter your password/.test(f.label)) ? "login"
      : pws.length === 1 && signupBtn && !loginBtn ? "signup"
      : pws.length === 1 && loginBtn ? "login"
      : /\/(signup|sign-up|register|registration|r\.php)\b/i.test(location.pathname) && pws.length ? "signup"
      : /\/(login|signin|sign-in)\b/i.test(location.pathname) && pws.length ? "login"
      : pws.length ? "unknown" : "none";
    if (!fields.length) return { ok: true, filled: [], missing: [], sensitive: [], fieldsFound: 0, cursorVisible: false, visited: [], authForm, origin: location.origin, secureCard: false };
    const filled = [], missing = [], sensitive = [], visited = [];
    for (const f of fields) {
      const el = f.el;
      el.scrollIntoView({ block: "center", inline: "center" });
      await new Promise((r) => setTimeout(r, 250));
      const rect = el.getBoundingClientRect();
      const tx = (f.offsetX || 0) + rect.left + Math.min(90, rect.width / 2);
      const ty = (f.offsetY || 0) + rect.top + rect.height / 2;
      visited.push({ kind: f.kind, x: Math.round(tx), y: Math.round(ty) });
      await glideTo(tx - 4, ty - 4, pretty[f.kind] || f.kind);
      if (["password", "otp", "card", "pin"].includes(f.kind)) {
        try {
          el.style.setProperty("outline", "3px solid #04aa6d", "important");
          el.style.setProperty("outline-offset", "2px", "important");
          el.focus();
        } catch { /* highlight is best-effort */ }
        sensitive.push(pretty[f.kind]);
        continue;
      }
      const value = String(valueFor(f.kind) || "");
      if (el.tagName === "SELECT") {
        const want = norm(value);
        const opts = [...(el.options || [])];
        let chosen = null; let chosenScore = -1;
        for (const o of opts) {
          if (o.disabled) continue;
          const text = norm(o.textContent); const val = norm(o.value);
          if (!want || (!text && !val)) continue;
          let score = -1;
          if (text === want || val === want) score = 100;
          else if (text.startsWith(want) || val.startsWith(want)) score = 80;
          else if (text.includes(want) || (val.length > 1 && want.includes(val))) score = 60;
          if (score > chosenScore) { chosenScore = score; chosen = o; }
        }
        if (!value || !chosen) {
          const selNow = el.selectedIndex >= 0 ? opts[el.selectedIndex] : null;
          if (!value && selNow && norm(selNow.textContent)
            && !/^(select|choose|please select)/.test(norm(selNow.textContent)))
            filled.push(pretty[f.kind]);
          else missing.push(pretty[f.kind]);
          continue;
        }
        el.focus(); el.click();
        el.value = chosen.value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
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
      const elDoc = el.ownerDocument || document;
      try { elDoc.execCommand("selectAll", false, null); } catch { /* noop */ }
      let inserted = true;
      for (let i = 0; i < value.length; i += 1) {
        let okChar = false;
        try { okChar = elDoc.execCommand("insertText", false, value[i]); } catch { /* noop */ }
        if (!okChar) { inserted = false; break; }
        if (i % 4 === 3) await new Promise((r) => setTimeout(r, 30));
      }
      if (!inserted || el.value !== value) {
        const setter = Object.getOwnPropertyDescriptor(
          el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value");
        if (setter && setter.set) setter.set.call(el, value); else el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 150));
      if (el.value === value) filled.push(pretty[f.kind]);
      else missing.push(pretty[f.kind]);
    }
    return { ok: true, filled, verified: filled.slice(), verifiedValues: Object.fromEntries(filled.map((k) => [k, details[k] || ""])), missing, sensitive,
      fieldsFound: fields.length, visited, authForm, origin: location.origin,
      secureCard: authForm !== "signup" && sensitive.includes("password"),
      cursorVisible: Boolean(cursorHost && document.documentElement.contains(cursorHost)) };
  }


  // --- YouTube ad skip (Zain PC: "ad abhi bhi skip nhi kar
  // paa raha"). Root causes fixed here: (1) one instant try —
  // saying "skip" during the countdown found no enabled
  // button and gave up; now we WAIT for the button (poll).
  // (2) synthetic el.click() can be ignored by the player;
  // the background worker sends a TRUSTED CDP mouse click at
  // the coords reported here, with synthetic + keyboard
  // (focus + Enter/Space) as varied fallbacks. (3) success
  // is verified from the player state (ad-showing gone),
  // never from the click alone. Only YouTube's own Skip
  // button is clicked — no adblock bypass, no seeking.
  const SKIP_SELECTORS = ".ytp-skip-ad-button, .ytp-ad-skip-button, "
    + ".ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot button, "
    + ".ytp-ad-skip-button-container button, button[class*='skip-ad'], "
    + "[class*='ytp-ad-skip'] button, .videoAdUiSkipButton, "
    + "button[aria-label='Skip ad' i], button[aria-label='Skip Ads' i], "
    + "[role='button'][aria-label='Skip ad' i]";
  function skipAdState() {
    const player = document.querySelector("#movie_player, .html5-video-player");
    const pcls = player ? String(player.className || "") : "";
    const adShowing = /\bad-(showing|interrupting)\b/.test(pcls);
    const cands = [...document.querySelectorAll(SKIP_SELECTORS)];
    // Text/aria scan inside the player as a last selector net.
    if (player) {
      for (const el of player.querySelectorAll("button, [role='button']")) {
        const t = norm(el.getAttribute("aria-label") || el.innerText || "");
        if (/^skip( ad| ads)?$/.test(t) && !cands.includes(el)) cands.push(el);
      }
    }
    const usable = cands.filter((b) => visible(b)
      && !b.disabled && b.getAttribute("aria-disabled") !== "true"
      && !/^skip in/i.test(String(b.innerText || "").trim()));
    // Real button first, then smallest box — never the wrapper.
    usable.sort((a, b) => {
      const rank = (e) => (e.tagName === "BUTTON" ? 0 : 1);
      const area = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height; };
      return rank(a) - rank(b) || area(a) - area(b);
    });
    const btn = usable[0] || null;
    let countdown = null;
    const cdEls = document.querySelectorAll(
      ".ytp-ad-preview-text, .ytp-ad-text, .ytp-ad-duration-remaining, .ytp-skip-ad-button, .ytp-ad-skip-button");
    for (const el of cdEls) {
      const m = String(el.innerText || el.textContent || "")
        .match(/(?:skip (?:ads? )?in|video will begin in|ad ends in) (\d{1,2})/i);
      if (m) { countdown = Number(m[1]); break; }
    }
    const vid = document.querySelector("video");
    return { adShowing, btn, countdown,
      overlayClose: [...document.querySelectorAll(
        ".ytp-ad-overlay-close-button, .ytp-ad-overlay-close-container button")]
        .find((b) => visible(b)) || null,
      videoPaused: vid ? Boolean(vid.paused) : null,
      videoTime: vid && isFinite(vid.currentTime) ? vid.currentTime : null };
  }
  async function skipAdLocate(cmd) {
    const waitMs = Math.max(0, Math.min(45000, Number(cmd.waitMs) || 0));
    const deadline = Date.now() + waitMs;
    let sawAd = false;
    for (;;) {
      if (window.__kelikStop || window.__kelikUserControl) {
        window.__kelikStop = false;
        return { ok: false, stopped: true, adShowing: sawAd };
      }
      const st = skipAdState();
      if (st.adShowing || st.btn || st.countdown != null) sawAd = true;
      if (st.btn && st.countdown == null) {
        const r = st.btn.getBoundingClientRect();
        await glideTo(r.left + r.width / 2 - 4, r.top + r.height / 2 - 4, "Skip ad", 350);
        const r2 = st.btn.getBoundingClientRect(); // player may shift
        return { ok: true, found: true, adShowing: true,
          x: Math.round(r2.left + r2.width / 2), y: Math.round(r2.top + r2.height / 2),
          label: String(st.btn.innerText || st.btn.getAttribute("aria-label") || "Skip").trim().slice(0, 40) };
      }
      if (sawAd && !st.adShowing && !st.btn && st.countdown == null)
        return { ok: true, found: false, adShowing: false, ended: true,
          videoPaused: st.videoPaused, videoTime: st.videoTime };
      if (Date.now() >= deadline)
        return { ok: false, found: false, adShowing: sawAd,
          countdown: st.countdown, noAd: !sawAd,
          videoPaused: st.videoPaused, videoTime: st.videoTime,
          error: sawAd ? "Ad is showing but no Skip button appeared yet."
            : "No ad is showing on this page." };
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  async function skipAdClickSynthetic() {
    const st = skipAdState();
    const btn = st.btn || st.overlayClose;
    if (!btn) return { ok: false, found: false, adShowing: st.adShowing };
    const r = btn.getBoundingClientRect();
    await glideTo(r.left + r.width / 2 - 4, r.top + r.height / 2 - 4, "Skip ad", 350);
    try { btn.focus && btn.focus(); } catch {}
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    const target = hit && (btn.contains(hit) || hit === btn) ? hit : btn;
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      try { target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
        clientX: cx, clientY: cy, view: window })); } catch {}
    }
    try { target.click && target.click(); } catch {}
    if (target !== btn) { try { btn.click(); } catch {} }
    await new Promise((r2) => setTimeout(r2, 900));
    const after = skipAdState();
    return { ok: !after.adShowing, clicked: true, verified: !after.adShowing,
      adShowing: after.adShowing, method: "synthetic" };
  }
  function skipAdFocus() {
    const st = skipAdState();
    if (!st.btn) return { ok: false, found: false, adShowing: st.adShowing };
    try { st.btn.focus(); } catch {}
    return { ok: document.activeElement === st.btn, found: true,
      focused: document.activeElement === st.btn, adShowing: st.adShowing };
  }

  // --- Continuous reels watch (Zain PC TikTok: "show me reels
  // until i stop you scroll after one video ends"). The desktop
  // loop (desktop/reels-watch.cjs) drives these commands: read
  // the active video, open the feed from a grid, advance only
  // when a video ends, verify a different video is playing.
  // Mirrors the Kelik Browser page helpers in reels-watch.cjs.
  function reelsState() {
    const hash = (s) => { let h = 0; s = String(s || "");
      for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
      return String(h); };
    const vids = [];
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) continue;
      if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
      const visH = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      const visW = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      if (visH < r.height * 0.4 || visW < r.width * 0.4) continue;
      vids.push({ v, r, area: visW * visH,
        centreDist: Math.abs((r.top + r.height / 2) - innerHeight / 2) });
    }
    vids.sort((a, b) => {
      const pa = a.v.paused ? 0 : 1, pb = b.v.paused ? 0 : 1;
      if (pa !== pb) return pb - pa;
      if (Math.abs(a.area - b.area) > innerWidth * innerHeight * 0.05) return b.area - a.area;
      return a.centreDist - b.centreDist;
    });
    const path = location.pathname || "/";
    const feedPath = /\/(foryou|following|video|reels?|shorts|explore\/video)\b/i.test(path)
      || (path === "/" && /tiktok|instagram/.test(location.hostname));
    if (!vids.length) return { found: false, url: location.href,
      title: document.title, videoCount: 0, feed: Boolean(feedPath) };
    const { v, r } = vids[0];
    const big = r.height >= innerHeight * 0.55 && r.width >= innerWidth * 0.3;
    const link = v.closest ? v.closest("a[href]") : null;
    return { found: true, url: location.href, title: document.title,
      videoCount: vids.length, grid: Boolean(!big && vids.length > 2),
      feed: Boolean(feedPath || big),
      key: hash(String(v.currentSrc || v.src || "").split("?")[0]) + ":"
        + hash(link ? link.href : "") + ":" + Math.round(v.duration || 0),
      currentTime: Number(v.currentTime || 0),
      duration: Number.isFinite(v.duration) ? Number(v.duration) : 0,
      paused: Boolean(v.paused), ended: Boolean(v.ended), loop: Boolean(v.loop),
      x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2),
      width: Math.round(r.width), height: Math.round(r.height) };
  }
  async function reelsOpenFirst() {
    const state = reelsState();
    if (state.found && state.feed && !state.grid)
      return { ok: true, alreadyFeed: true, state };
    let target = null;
    for (const el of document.querySelectorAll(
      "a[href*='/video/'], a[href*='/reel/'], a[href*='/shorts/'], [data-e2e='recommend-list-item-container'], [data-e2e='explore-item']")) {
      const r = el.getBoundingClientRect();
      if (r.width >= 60 && r.height >= 60 && r.bottom > 0 && r.top < innerHeight) { target = el; break; }
    }
    if (!target) {
      for (const v of document.querySelectorAll("video")) {
        const r = v.getBoundingClientRect();
        if (r.width >= 80 && r.height >= 80 && r.bottom > 0 && r.top < innerHeight) {
          target = (v.closest && v.closest("a[href]")) || v.parentElement || v;
          break;
        }
      }
    }
    if (!target) {
      for (const el of document.querySelectorAll("a, button, [role='button']")) {
        const label = String(el.getAttribute("aria-label") || el.innerText || "").trim();
        if (/^(for you|reels|shorts)$/i.test(label)) { target = el; break; }
      }
    }
    if (!target) return { ok: false, error: "no video card or feed entry found", state };
    target.scrollIntoView({ block: "center", inline: "center" });
    await new Promise((res) => setTimeout(res, 300));
    const rect = target.getBoundingClientRect();
    await glideTo(rect.left + rect.width / 2 - 4, rect.top + rect.height / 2 - 4, "open reel", 500);
    try { target.focus && target.focus(); } catch {}
    target.click();
    await new Promise((res) => setTimeout(res, 1200));
    const after = reelsState();
    return { ok: Boolean(after.found), clicked: true, state: after };
  }
  async function reelsNext(attempt) {
    const before = reelsState();
    const cx = before.found ? before.x : Math.round(innerWidth / 2);
    const cy = before.found ? before.y : Math.round(innerHeight / 2);
    await glideTo(cx - 4, cy - 4, "next reel", 400);
    let route = ["next-button", "arrow-down", "feed-scroll", "wheel"][Math.min(attempt || 0, 3)];
    let acted = false;
    if (route === "next-button") {
      for (const btn of document.querySelectorAll(
        "button[aria-label='Next video' i], button[aria-label='Next' i], [data-e2e='arrow-right'], [data-e2e='browse-next'], button[class*='next' i][aria-label]")) {
        const r = btn.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && !btn.disabled) {
          try { btn.focus && btn.focus(); } catch {}
          btn.click();
          acted = true;
          break;
        }
      }
      if (!acted) route = "arrow-down";
    }
    if (route === "arrow-down") {
      const el = document.elementFromPoint(cx, cy) || document.body;
      const opts = { key: "ArrowDown", code: "ArrowDown", keyCode: 40, which: 40,
        bubbles: true, cancelable: true };
      el.dispatchEvent(new KeyboardEvent("keydown", opts));
      document.dispatchEvent(new KeyboardEvent("keydown", opts));
      document.dispatchEvent(new KeyboardEvent("keyup", opts));
      acted = true;
    } else if (route === "feed-scroll") {
      let scroller = null;
      for (const v of document.querySelectorAll("video")) {
        let el = v.parentElement;
        while (el && el !== document.body) {
          if (el.scrollHeight - el.clientHeight > 80
            && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) { scroller = el; break; }
          el = el.parentElement;
        }
        if (scroller) break;
      }
      if (scroller) scroller.scrollBy(0, scroller.clientHeight);
      else window.scrollBy(0, innerHeight);
      acted = true;
    } else if (route === "wheel") {
      const el = document.elementFromPoint(cx, cy) || document.body;
      el.dispatchEvent(new WheelEvent("wheel",
        { deltaY: Math.round(innerHeight * 0.9), bubbles: true, cancelable: true,
          clientX: cx, clientY: cy }));
      window.scrollBy(0, innerHeight);
      acted = true;
    }
    await new Promise((res) => setTimeout(res, 900));
    let after = reelsState();
    if (after.found && after.paused && !after.ended) {
      await reelsPlay();
      after = reelsState();
    }
    return { ok: acted, route, beforeKey: before.key || "", afterKey: after.key || "",
      changed: Boolean(before.key && after.key && before.key !== after.key), state: after };
  }
  async function reelsPlay() {
    const state = reelsState();
    if (!state.found) return { ok: false, error: "no video", state };
    if (!state.paused && !state.ended) return { ok: true, alreadyPlaying: true, state };
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      if (Math.abs((r.left + r.width / 2) - state.x) < 4
        && Math.abs((r.top + r.height / 2) - state.y) < 4) {
        try { await v.play(); } catch {}
        break;
      }
    }
    await new Promise((res) => setTimeout(res, 350));
    const after = reelsState();
    return { ok: Boolean(after.found && !after.paused), state: after };
  }

  async function handleInner(cmd) {
    if (cmd.type === "stop-task") {
      window.__kelikStop = true;
      return { ok: true, stopped: true };
    }
    switch (cmd.type) {
      case "skip-ad-locate":
        return skipAdLocate(cmd);
      case "skip-ad-click":
        return skipAdClickSynthetic();
      case "skip-ad-focus":
        return skipAdFocus();
      case "reels-state":
        return { ok: true, state: reelsState() };
      case "reels-open":
        return reelsOpenFirst();
      case "reels-next":
        return reelsNext(cmd.attempt);
      case "reels-play":
        return reelsPlay();
      case "media-control": {
        const v = document.querySelector("video");
        if (!v) return { ok: false, verified: false, found: false,
          error: "No video on this page." };
        if (cmd.action === "mute") v.muted = true;
        if (cmd.action === "unmute") v.muted = false;
        if (cmd.action === "pause") v.pause();
        const verified = cmd.action === "mute" ? Boolean(v.muted)
          : cmd.action === "unmute" ? !v.muted : Boolean(v.paused);
        return { ok: verified, verified, found: true,
          muted: Boolean(v.muted), paused: Boolean(v.paused) };
      }
      case "read-page":
        showCursor("reading page");
        return { ok: true, layer: "structure", page: await readPage(cmd.snapshotOpts) };
      case "click": {
        // Consent guard: never silently accept marketing/tracking.
        if (/^accept( all)?( cookies)?$/i.test(String(cmd.label || "").trim()) && !cmd.consentConfirmed) {
          return { ok: false, askUser: true, layer: "none",
            error: "That accepts cookies/tracking, and Kelik never accepts that silently. Please choose on the banner yourself, then ask again." };
        }
        if (cmd.targetId) {
          const r = await kelikClickById(cmd.targetId);
          return r.clicked
            ? { ok: true, layer: "structure", clicked: r.label, verified: r.verified, cursorMoved: r.cursorMoved !== false, stateChanged: r.verified }
            : { ok: false, layer: "structure", error: r.error || `I could not click ${cmd.targetId}. Nothing was clicked.` };
        }
        let el = findByLabel(cmd.label);
        // Zain PC: ad-skip scrolled the page hunting. Skip/search
        // controls live in the player/header — never scroll-hunt
        // for them; only hunt for ordinary off-screen content.
        const noHunt = /skip|search/i.test(cmd.label || "");
        for (let attempt = 0; !el && !noHunt && attempt < 3; attempt += 1) {
          if (attempt === 0) window.scrollTo(0, 0);
          else window.scrollBy(0, Math.round(innerHeight * 0.8));
          await new Promise((r) => setTimeout(r, 400));
          el = findByLabel(cmd.label);
        }
        if (!el) return { ok: false, error: `I could not find "${cmd.label}" on this page. Nothing was clicked.` };
        const r0 = el.getBoundingClientRect();
        if (!(r0.bottom > 0 && r0.top < innerHeight && r0.right > 0 && r0.left < innerWidth)) {
          el.scrollIntoView({ block: "center", inline: "center" });
          await new Promise((r) => setTimeout(r, 300));
        }
        const rect = el.getBoundingClientRect();
        const beforeFp = fingerprint();
        const clickAck = await glideTo(rect.left + rect.width / 2 - 4, rect.top + rect.height / 2 - 4, `click ${cmd.label}`);
        el.focus && el.focus();
        if (/skip/i.test(cmd.label || "")) {
          ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach((type) => {
            try { el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
              clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, view: window })); } catch (e) {}
          });
        }
        el.click();
        // Reply fast: a navigating click destroys this script, and
        // the bridge verifies the change with its own snapshot.
        await new Promise((r) => setTimeout(r, 60));
        return { ok: true, layer: "structure", clicked: labelOf(el), cursor: clickAck,
          cursorMoved: Boolean(clickAck.visible && clickAck.moved), stateChanged: fingerprint() !== beforeFp };
      }
      case "type": {
        // Step-by-step: snapshot eID first, then field label;
        // cursor glides, click, type character by character,
        // verify the value. Contenteditable (Gmail body) too.
        const registry = window.__kelikElements || {};
        const fields = [...document.querySelectorAll(
          "input, textarea, [contenteditable='true'], [role='textbox']")].filter(visible);
        const want = norm(cmd.field || "");
        const el = (cmd.targetId && registry[cmd.targetId])
          || (want && want.length>=3 && fields.find((f) => {const l=labelOf(f);return l===want||l.startsWith(want+" ")||l.includes(" "+want);}))
          || (!cmd.targetId && !want && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) ? document.activeElement : null);
        if (!el || !(/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable))
          return { ok: false, error: "I could not find a text field on this page. Nothing was typed." };
        if (isSecretField(el)) return { ok: false, secret: true, error: "That is a password or code field, so Kelik never types there. Please type it yourself \u2014 Kelik waits." };
        const tr0 = el.getBoundingClientRect();
        if (!(tr0.bottom > 0 && tr0.top < innerHeight && tr0.right > 0 && tr0.left < innerWidth)) {
          el.scrollIntoView({ block: "center", inline: "center" });
          await new Promise((r) => setTimeout(r, 300));
        }
        const rect = el.getBoundingClientRect();
        const typeAck = await glideTo(rect.left + Math.min(90, rect.width / 2) - 4, rect.top + rect.height / 2 - 4,
          `type in ${labelOf(el) || "field"}`);
        el.focus();
        try { el.click(); } catch { /* focus is enough */ }
        const text = String(cmd.text || "");
        if (!cmd.keepValue && text) {
          try { document.execCommand("selectAll", false, null); } catch { /* noop */ }
          let inserted = true;
          for (let i = 0; i < text.length; i += 1) {
            let okChar = false;
            try { okChar = document.execCommand("insertText", false, text[i]); } catch { /* noop */ }
            if (!okChar) { inserted = false; break; }
            if (i % 3 === 2) await new Promise((r) => setTimeout(r, 45));
          }
          const current = el.isContentEditable ? String(el.innerText || el.textContent || "") : String(el.value || "");
          if ((!inserted || !current.includes(text)) && !el.isContentEditable) {
            const setter = Object.getOwnPropertyDescriptor(
              el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value");
            if (setter && setter.set) setter.set.call(el, text);
            else el.value = text;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        await new Promise((r) => setTimeout(r, 200));
        const now = el.isContentEditable ? String(el.innerText || el.textContent || "") : String(el.value || "");
        const valueMatches = cmd.keepValue ? now.length > 0 : now.includes(text);
        const submit = cmd.submit === true ? "enter" : cmd.submit;
        if (submit === "enter" || submit === "tab") {
          const key = submit === "tab" ? "Tab" : "Enter";
          for (const t of ["keydown", "keypress", "keyup"])
            el.dispatchEvent(new KeyboardEvent(t, { key, code: key, keyCode: key === "Tab" ? 9 : 13, which: key === "Tab" ? 9 : 13, bubbles: true, cancelable: true }));
          if (submit === "enter" && el.form && el.form.requestSubmit) {
            try { el.form.requestSubmit(); } catch { /* noop */ }
          }
          await new Promise((r) => setTimeout(r, 500));
        }
        return { ok: true, layer: "structure", fieldLabel: labelOf(el) || "the field",
          typed: true, verified: valueMatches, valueMatches,
          cursor: typeAck, cursorMoved: Boolean(typeAck.visible && typeAck.moved),
          charByChar: true, url: location.href };
      }
      case "fill-form":
        return fillForm(cmd.details || {});
      case "secure-password": {
        // Password from Kelik's secure card only (Zain
        // 2026-12-16): user typed it there and pressed OK.
        // Bound to one origin by the host nonce: a mismatch,
        // a signup (new/confirm) form, or several password
        // fields with none highlighted fills NOTHING. Submit
        // only via an exact Log in/Sign in button (Next/
        // Continue fallback), never a generic submit.
        const pw = String(cmd.password || "");
        if (!pw) return { ok: false, filled: false, submitted: false, found: false };
        if (cmd.expectedOrigin && location.origin !== cmd.expectedOrigin)
          return { ok: false, filled: false, submitted: false, found: false, originMismatch: true };
        const els = [...document.querySelectorAll("input[type='password']")].filter(visible);
        if (!els.length) return { ok: false, filled: false, submitted: false, found: false };
        const pwLabel = (e) => norm(`${e.getAttribute("autocomplete") || ""} ${e.getAttribute("aria-label") || ""} ${e.getAttribute("placeholder") || ""} ${e.name || ""} ${e.id || ""}`).replace(/[-_]+/g, " ");
        if (els.length >= 2 || els.some((e) => /new password|confirm|repeat|create (a )?password/.test(pwLabel(e))))
          return { ok: false, filled: false, submitted: false, found: true, signupForm: true };
        const highlighted = els.filter((e) => /solid/.test(e.style.outline || ""));
        if (els.length > 1 && highlighted.length !== 1)
          return { ok: false, filled: false, submitted: false, found: true, ambiguous: true };
        const el = highlighted[0] || els[0];
        el.scrollIntoView({ block: "center", inline: "center" });
        await new Promise((r) => setTimeout(r, 250));
        const rect = el.getBoundingClientRect();
        await glideTo(rect.left + Math.min(90, rect.width / 2) - 4,
          rect.top + rect.height / 2 - 4, "password");
        if (cmd.expectedOrigin && location.origin !== cmd.expectedOrigin)
          return { ok: false, filled: false, submitted: false, found: false, originMismatch: true };
        el.focus(); el.click();
        try { document.execCommand("selectAll", false, null); } catch { /* noop */ }
        let inserted = true;
        for (let i = 0; i < pw.length; i += 1) {
          let okChar = false;
          try { okChar = document.execCommand("insertText", false, pw[i]); } catch { /* noop */ }
          if (!okChar) { inserted = false; break; }
          if (i % 4 === 3) await new Promise((r) => setTimeout(r, 25));
        }
        if (!inserted || el.value.length !== pw.length) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
          if (setter && setter.set) setter.set.call(el, pw); else el.value = pw;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }
        await new Promise((r) => setTimeout(r, 200));
        const filled = el.value.length === pw.length;
        if (!filled) return { ok: false, filled: false, submitted: false, found: true };
        try {
          el.style.setProperty("outline", "3px solid #04aa6d", "important");
          el.style.setProperty("outline-offset", "2px", "important");
        } catch { /* highlight best-effort */ }
        if (!cmd.submit) return { ok: true, filled: true, submitted: false, found: true };
        const btns = [...document.querySelectorAll("button, input[type='submit']")].filter(visible);
        const btnLabel = (b) => norm(b.innerText || b.value || b.getAttribute("aria-label") || "");
        const btn = btns.find((b) => /^(log ?in|sign ?in|login)$/.test(btnLabel(b)))
          || btns.find((b) => /^(continue|next)$/.test(btnLabel(b)));
        if (!btn) return { ok: true, filled: true, submitted: false, found: true, noButton: true };
        btn.scrollIntoView({ block: "center", inline: "center" });
        await new Promise((r) => setTimeout(r, 250));
        const br = btn.getBoundingClientRect();
        await glideTo(br.left + br.width / 2 - 4, br.top + br.height / 2 - 4, "sign in");
        if (cmd.expectedOrigin && location.origin !== cmd.expectedOrigin)
          return { ok: true, filled: true, submitted: false, found: true, originMismatch: true };
        btn.focus(); btn.click();
        await new Promise((r) => setTimeout(r, 600));
        return { ok: true, filled: true, submitted: true, found: true };
      }
      case "captcha-checkbox": {
        // Zain: user watches Kelik work — tick a simple
        // checkbox; puzzle/unverified is reported honestly.
        if (document.querySelector("iframe[src*='recaptcha'][src*='bframe'], .rc-imageselect, [class*='imageselect']")
          || /select all (images|squares)|click on all/i.test(document.body ? document.body.innerText : ""))
          return { ok: false, attempted: false, solved: false, puzzle: true };
        const box = [...document.querySelectorAll(
          "input[type='checkbox'], [role='checkbox'], .recaptcha-checkbox-border, #recaptcha-anchor")]
          .filter(visible)
          .find((e) => /not a robot|verify|human|captcha|recaptcha/i.test(
            `${labelOf(e)} ${e.id || ""} ${e.className || ""}`))
          || null; // never tick an unrelated checkbox
        if (!box) return { ok: false, attempted: false, solved: false };
        box.scrollIntoView({ block: "center", inline: "center" });
        await new Promise((r) => setTimeout(r, 250));
        const rect = box.getBoundingClientRect();
        await glideTo(rect.left + rect.width / 2 - 4, rect.top + rect.height / 2 - 4, "captcha");
        box.click();
        await new Promise((r) => setTimeout(r, 1500));
        const token = document.querySelector(
          "textarea[name='g-recaptcha-response'], input[name='h-captcha-response'], input[name='cf-turnstile-response']");
        const solved = box.checked === true
          || box.getAttribute("aria-checked") === "true"
          || /recaptcha-checkbox-checked/.test(String(box.className || ""))
          || Boolean(token && token.value && token.value.length > 10);
        const puzzle = Boolean(document.querySelector(
          "iframe[src*='recaptcha'][title*='challenge'], .rc-imageselect, [class*='imageselect']"));
        return { ok: solved, attempted: true, solved, puzzle };
      }
      case "click-at": {
        const x = Math.round((cmd.x || 0.5) * window.innerWidth);
        const y = Math.round((cmd.y || 0.5) * window.innerHeight);
        const atAck = await glideTo(x - 4, y - 4, "click");
        const el = document.elementFromPoint(x, y);
        if (!el) return { ok: false, error: "Nothing there to click." };
        const target = el.closest("a,button,[role='button'],input,select,textarea,[onclick]") || el;
        target.focus && target.focus();
        target.click && target.click();
        return { ok: true, clicked: labelOf(target) || target.tagName, cursor: atAck,
          cursorMoved: Boolean(atAck.visible && atAck.moved) };
      }
      case "input-at": {
        // User input forwarded from the Kelik mirror, only
        // after Take control (lock enforced in app + bridge).
        const inp = cmd.input || {};
        const x = Math.round((inp.x || 0) * window.innerWidth);
        const y = Math.round((inp.y || 0) * window.innerHeight);
        const el = document.elementFromPoint(x, y);
        if (inp.kind === "move") { showCursor("you"); glideTo(x - 4, y - 4, "you"); return { ok: true }; }
        if (inp.kind === "wheel") { window.scrollBy(inp.deltaX || 0, inp.deltaY || 0); return { ok: true }; }
        if (inp.kind === "text" && inp.text) {
          try { document.execCommand("insertText", false, String(inp.text)); } catch {}
          return { ok: true };
        }
        if (inp.kind === "key" && inp.key) {
          const target = document.activeElement || document.body;
          for (const t of ["keydown", "keyup"])
            target.dispatchEvent(new KeyboardEvent(t, { key: inp.key, code: inp.code || inp.key, bubbles: true, cancelable: true }));
          if (inp.key === "Enter" && target.form && target.form.requestSubmit) {
            try { target.form.requestSubmit(); } catch {}
          }
          return { ok: true };
        }
        if (!el) return { ok: false, error: "Nothing there." };
        const target = el.closest("a,button,[role='button'],input,select,textarea,[onclick]") || el;
        if (inp.kind === "down" || inp.kind === "click") {
          target.focus && target.focus();
          target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: x, clientY: y }));
        }
        if (inp.kind === "up" || inp.kind === "click") {
          target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, clientX: x, clientY: y }));
          target.click && target.click();
        }
        return { ok: true };
      }
      case "working-start": {
        showCursor(cmd.label || "working here");
        let host = document.getElementById("kelik-working-host");
        if (!host) {
          host = document.createElement("div"); host.id = "kelik-working-host";
          const imp = (k, v) => host.style.setProperty(k, v, "important");
          imp("position", "fixed"); imp("inset", "0"); imp("pointer-events", "none");
          imp("z-index", "2147483646"); imp("border", "4px solid #ff7a59");
          imp("box-shadow", "inset 0 0 24px rgba(255,122,89,.55)");
          imp("border-radius", "10px"); imp("box-sizing", "border-box");
          const pill = document.createElement("div");
          pill.textContent = "● Kelik is working here — Take control in Kelik to pause";
          pill.style.cssText = "position:absolute;top:10px;left:50%;transform:translateX(-50%);background:#17352b;color:#fff;font:700 13px system-ui,sans-serif;padding:7px 14px;border-radius:999px;box-shadow:0 4px 18px rgba(0,0,0,.3)";
          host.appendChild(pill);
          (document.body || document.documentElement).appendChild(host);
        }
        return { ok: true, working: true };
      }
      case "working-stop": {
        const host = document.getElementById("kelik-working-host");
        if (host) host.remove();
        return { ok: true, working: false };
      }
      case "annotate": {
        // Live Mode annotation in Chrome: circle + label,
        // pointer-events none (never blocks clicks), auto-clear.
        // Secret fields are refused by the caller and here.
        if (cmd.secret) return { ok: false, annotated: false, reason: "secret" };
        const old = document.getElementById("kelik-annotation");
        if (old) old.remove();
        const host = document.createElement("div");
        host.id = "kelik-annotation";
        host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483645";
        const ring = document.createElement("div");
        const w = Number(cmd.w) || 60, h = Number(cmd.h) || 36;
        ring.style.cssText = "position:absolute;border:3px solid #ff7a59;border-radius:50%;"
          + "box-shadow:0 0 0 4px rgba(255,122,89,.25)";
        ring.style.left = ((Number(cmd.x) || 0) - w / 2) + "px";
        ring.style.top = ((Number(cmd.y) || 0) - h / 2) + "px";
        ring.style.width = w + "px"; ring.style.height = h + "px";
        host.appendChild(ring);
        if (cmd.label) {
          const tag = document.createElement("div");
          tag.textContent = String(cmd.label).slice(0, 80);
          tag.style.cssText = "position:absolute;background:#17352b;color:#fff;"
            + "font:700 13px system-ui,sans-serif;padding:6px 12px;border-radius:999px;white-space:nowrap";
          tag.style.left = Math.max(8, (Number(cmd.x) || 0) - 60) + "px";
          tag.style.top = Math.max(8, (Number(cmd.y) || 0) - h / 2 - 40) + "px";
          host.appendChild(tag);
        }
        (document.body || document.documentElement).appendChild(host);
        setTimeout(() => { try { host.remove(); } catch {} }, Math.max(400, Number(cmd.ttlMs) || 2600));
        return { ok: true, annotated: true };
      }
      case "annotate-clear": {
        const host = document.getElementById("kelik-annotation");
        if (host) host.remove();
        return { ok: true, cleared: true };
      }
      case "show-cursor":
        return showCursor(cmd.label || "here");
      case "scroll": {
        showCursor("scroll");
        // Nested scrollers included: app-shell pages (Spotify/
        // Gmail/Facebook) never move window.scrollY — scroll
        // the largest inner overflow container that can move.
        const dir = cmd.direction === "up" ? -1 : 1;
        const amount = Math.round(window.innerHeight * 0.8) * dir;
        const doc = document.scrollingElement || document.documentElement;
        const winBefore = window.scrollY;
        const winRoom = dir > 0 ? doc.scrollHeight - window.innerHeight - winBefore : winBefore;
        if (winRoom <= 20) {
          let best = null; let bestArea = 0;
          const all = document.querySelectorAll("*");
          for (let i = 0; i < all.length && i < 4000; i += 1) {
            const el = all[i];
            try {
              if (el === doc || el === document.body) continue;
              if (el.scrollHeight - el.clientHeight < 40) continue;
              const room = dir > 0
                ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
              if (room <= 20) continue;
              if (!/auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) continue;
              const r = el.getBoundingClientRect();
              if (r.width < 120 || r.height < 80 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
              const area = Math.min(r.width, window.innerWidth) * Math.min(r.height, window.innerHeight);
              if (area > bestArea) { bestArea = area; best = el; }
            } catch { /* skip */ }
          }
          if (best) {
            const before = best.scrollTop;
            best.scrollBy(0, amount);
            await new Promise((r) => setTimeout(r, 350));
            return { ok: true, nested: true,
              scrollYBefore: Math.round(before), scrollYAfter: Math.round(best.scrollTop) };
          }
        }
        window.scrollBy(0, amount);
        await new Promise((r) => setTimeout(r, 350));
        return { ok: true, nested: false,
          scrollYBefore: Math.round(winBefore), scrollYAfter: Math.round(window.scrollY) };
      }
      case "cursor-test": {
        await glideTo(Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2), "mouse test");
        const ack = showCursor("mouse test");
        return { ok: ack.ok, cursor: ack.cursor };
      }
      case "word-game-cookie-reject": {
        // Reject-only: never Accept, never ads/hints/gems.
        const els = [...document.querySelectorAll("button,a,[role='button'],input[type='button']")];
        for (const el of els) {
          const t = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim();
          if (!/^(reject|decline|refuse|only necessary|necessary only|essential only|reject all|decline all|no thanks)$/i.test(t)) continue;
          if (/accept|agree|allow all|hint|gem|shop|buy|watch ad/i.test(t)) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 20 || r.height < 14 || r.bottom < 0 || r.top > innerHeight) continue;
          await glideTo(r.left + r.width / 2 - 4, r.top + r.height / 2 - 4, "reject cookies");
          el.click();
          return { ok: true, rejected: true, label: t.slice(0, 60) };
        }
        return { ok: true, rejected: false };
      }
      case "word-game-cursor-path": {
        // Move Kelik's visible cursor along the drag path while
        // the background worker sends real CDP mouse events.
        const points = Array.isArray(cmd.points) ? cmd.points : [];
        for (const p of points) {
          await glideTo(Math.round(p.x) - 4, Math.round(p.y) - 4,
            p.ch ? String(p.ch).toUpperCase() : "word");
          await new Promise((r) => setTimeout(r, p.ch ? 120 : 20));
        }
        const ack = showCursor("word");
        return { ok: true, cursor: ack.cursor, cursorVisible: Boolean(ack.cursor && ack.cursor.visible) };
      }
      case "word-game-click-point": {
        const x = Math.round(cmd.x || 0), y = Math.round(cmd.y || 0);
        await glideTo(x - 4, y - 4, cmd.label || "play");
        const el = document.elementFromPoint(x, y);
        if (el) {
          for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
            el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
        }
        return { ok: Boolean(el), clicked: Boolean(el) };
      }
      default:
        return { ok: false, error: "Extension purani hai — chrome://extensions mein Kelik Reload karo, phir page reload karo." };
    }
  }

  // Cursor ack EVERY action: result always carries the real
  // visible-cursor state after the glide — never a claimed
  // cursorMoved without the ack to back it.
  async function handle(cmd) {
    const result = await handleInner(cmd);
    if (result && typeof result === "object" && cmd.type !== "working-stop") {
      const ack = showCursor(cmd.label || cmd.type || "working").cursor;
      if (!result.cursor) result.cursor = ack;
      if (result.cursorMoved === undefined)
        result.cursorMoved = Boolean(result.cursor && result.cursor.visible && result.cursor.moved);
      result.cursorVisible = Boolean(result.cursor && result.cursor.visible);
    }
    return result;
  }

  const isTopFrame = window.top === window;
  async function reportFrameSnapshot() {
    if (isTopFrame) return;
    try {
      const page = await readPage({ cap: 40 });
      chrome.runtime.sendMessage({ kelikFrameSnapshot: true, page });
    } catch { /* frame going away */ }
  }
  if (!isTopFrame) {
    // All-frames effort: cross-origin iframes the top frame cannot
    // read report their own unified snapshot to the background.
    setTimeout(reportFrameSnapshot, 600);
  }
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.kelikRefreshFrame === true) { reportFrameSnapshot(); return false; }
    if (!msg || msg.kelikCommand !== true) return false;
    // Broadcast commands are answered by the top frame only;
    // frame-targeted commands arrive with a frameId from the
    // background worker and are answered by that frame alone.
    if (!isTopFrame && !(msg.command && msg.command.__frameTargeted)) return false;
    handle(msg.command || {})
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true; // async response
  });
})();
