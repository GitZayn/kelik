"use strict";
/**
 * Kelik Browser click finder (page-side).
 *
 * Zain 2026-12-15: "click subscribe" / "click youtube" failed on a
 * YouTube watch page although Subscribe and the logo were clearly
 * visible. YouTube renders controls as custom elements
 * (yt-button-shape, yt-subscribe-button-view-model, ytd-*) whose
 * real <button> carries an aria-label like "Subscribe to X" and a
 * nested <span>Subscribe</span>; the logo is an <a id="logo"
 * aria-label="YouTube Home"> wrapping an SVG. A finder that only
 * reads one name field (innerText OR aria-label) and only plain
 * a/button elements misses these.
 *
 * kelikClickByLabel is a self-contained page function: it is
 * stringified into the guest page by buildClickScript, so it must
 * not close over anything from this module.
 */

/**
 * Visible Kelik cursor (Zain PC 2026-12-15: cursor not visible).
 * Root causes fixed: overlay appended to <body> (pages replace
 * body / stacking contexts bury it), plain inline styles pages
 * override, and navigation wiping it with no re-inject. Now:
 * appended to <html>, !important styles, max z-index, re-appended
 * by a keeper interval while it should be visible, and main.cjs
 * re-injects it after every navigation. Self-contained page fn.
 */
function kelikEnsureCursor(label, x, y, holdMs) {
  var c = document.getElementById("kelik-cursor");
  if (!c) {
    c = document.createElement("div");
    c.id = "kelik-cursor";
    // Trusted Types (YouTube/Google CSP) blocks HTML-string
    // assignment in the guest page — that throw killed the
    // whole click script before el.click() (live app bug
    // 2026-12-15). Build the cursor with DOM APIs only.
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "36"); svg.setAttribute("height", "36");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M1 1 L17 11 L9.5 12.5 L13 20 L10 21.5 L6.5 13.5 L1 18 Z");
    path.setAttribute("fill", "#04aa6d");
    path.setAttribute("stroke", "#fff"); path.setAttribute("stroke-width", "1.5");
    svg.appendChild(path); c.appendChild(svg);
    var tag = document.createElement("span");
    tag.style.cssText = "position:absolute;left:20px;top:16px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap";
    c.appendChild(tag);
  }
  var set = function (k, v) { try { c.style.setProperty(k, v, "important"); } catch (e) { c.style[k] = v; } };
  set("position", "fixed"); set("left", (c.style.left || "40px")); set("top", (c.style.top || "40px"));
  set("z-index", "2147483647"); set("pointer-events", "none");
  set("display", "block"); set("visibility", "visible"); set("opacity", "1");
  set("transition", "left 1.1s ease, top 1.1s ease"); set("margin", "0");
  if (c.parentNode !== document.documentElement) document.documentElement.appendChild(c);
  var span = c.querySelector("span");
  if (span && label) span.textContent = label;
  var until = Date.now() + (holdMs || 4000);
  window.__kelikCursorUntil = Math.max(window.__kelikCursorUntil || 0, until);
  if (!window.__kelikCursorKeeper) {
    window.__kelikCursorKeeper = setInterval(function () {
      var el = document.getElementById("kelik-cursor");
      if (Date.now() > (window.__kelikCursorUntil || 0)) {
        if (el) el.style.setProperty("display", "none", "important");
        return;
      }
      if (!el) return;
      if (el.parentNode !== document.documentElement) document.documentElement.appendChild(el);
      el.style.setProperty("display", "block", "important");
      el.style.setProperty("visibility", "visible", "important");
      el.style.setProperty("opacity", "1", "important");
      el.style.setProperty("z-index", "2147483647", "important");
    }, 400);
  }
  if (typeof x === "number" && typeof y === "number") {
    // Start from a visible corner if fresh, then glide.
    if (!c.style.left || c.style.left === "0px") { set("left", "40px"); set("top", Math.max(40, innerHeight - 90) + "px"); }
    requestAnimationFrame(function () {
      c.style.setProperty("left", x + "px", "important");
      c.style.setProperty("top", y + "px", "important");
    });
    window.__kelikCursorPos = { x: x, y: y };
  }
  return c;
}
function kelikPageSnapshot() {
  var text = "";
  try { text = (document.body ? document.body.innerText : "").slice(0, 8000); } catch (e) {}
  var hash = 0;
  for (var i = 0; i < text.length; i++) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
  return { url: location.href, title: document.title, hash: String(hash) };
}
function withCursorHelpers(scriptBody) {
  return "(function(){window.__kelikEnsureCursor=" + kelikEnsureCursor.toString()
    + ";window.__kelikPageSnapshot=" + kelikPageSnapshot.toString()
    + ";return " + scriptBody + ";})()";
}
/** Re-inject + show the cursor after navigation (main.cjs). */
function buildCursorOverlayScript(pos, label) {
  var x = pos && typeof pos.x === "number" ? pos.x : 40;
  var y = pos && typeof pos.y === "number" ? pos.y : null;
  return withCursorHelpers(
    "window.__kelikEnsureCursor(" + JSON.stringify(label || "Kelik") + "," + x + ","
    + (y === null ? "Math.max(40, innerHeight - 90)" : y) + ",4000),"
    + "({visible: !!document.getElementById('kelik-cursor')})");
}

async function kelikClickByLabel(want) {
  var norm = function (s) {
    return String(s || "").toLowerCase().replace(/[-_]+/g, " ")
      .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  };
  var W = norm(want);
  if (!W) return { clicked: false, verified: false, found: false, label: "" };
  // Spoken variants that mean the same control.
  // YouTube Skip button text is just "Skip" (Zain PC fail).
  if (/^skip( ad| ads)?$/.test(W)) {
    // Wait out the countdown (saying "skip" early found no
    // enabled button and gave up — Zain PC), click with a
    // pointer sequence, verify ad-showing cleared, keyboard
    // (focus + Enter/Space) as the varied fallback.
    var skipDeadline = Date.now() + 20000;
    var skipAttempts = [];
    for (;;) {
      var playerEl = document.querySelector("#movie_player, .html5-video-player");
      var adOn = playerEl && /\bad-(showing|interrupting)\b/.test(String(playerEl.className || ""));
      var skipBtns = document.querySelectorAll(
        ".ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-slot button, .ytp-ad-skip-button-container button, button[class*='skip-ad'], [class*='ytp-ad-skip'] button, .videoAdUiSkipButton, button[aria-label='Skip ad' i], button[aria-label='Skip Ads' i]");
      var sb = null;
      for (var si = 0; si < skipBtns.length; si++) {
        var cand = skipBtns[si], cr = cand.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0 && !cand.disabled
            && cand.getAttribute("aria-disabled") !== "true"
            && !/^skip in/i.test(String(cand.innerText || "").trim())) { sb = cand; break; }
      }
      if (!sb && playerEl) {
        var pBtns = playerEl.querySelectorAll("button, [role='button']");
        for (var pi = 0; pi < pBtns.length; pi++) {
          var pt = String(pBtns[pi].getAttribute("aria-label") || pBtns[pi].innerText || "").trim();
          var pr = pBtns[pi].getBoundingClientRect();
          if (/^skip( ad| ads)?$/i.test(pt) && pr.width > 0 && pr.height > 0
              && !pBtns[pi].disabled) { sb = pBtns[pi]; break; }
        }
      }
      if (!adOn && !sb && skipAttempts.length)
        return { clicked: true, verified: true, found: true, layer: "structure",
          label: "Skip ad", cursorMoved: true, attempts: skipAttempts };
      if (!sb) {
        if (!adOn && !skipAttempts.length && Date.now() > skipDeadline - 18500)
          break; // no ad at all: fall through to label search
        if (Date.now() >= skipDeadline) break;
        await new Promise(function (r) { setTimeout(r, 250); });
        continue;
      }
      var sr = sb.getBoundingClientRect();
      var sAck = null;
      try { sAck = await window.__kelikEnsureCursor("Skip ad", sr.left + sr.width / 2, sr.top + sr.height / 2); } catch (e) {}
      sb.focus && sb.focus();
      if (skipAttempts.length === 0) {
        ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach(function (type) {
          try { sb.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
            clientX: sr.left + sr.width / 2, clientY: sr.top + sr.height / 2, view: window })); } catch (e) {}
        });
        sb.click();
        skipAttempts.push("pointer-click");
      } else if (skipAttempts.length === 1) {
        ["keydown", "keypress", "keyup"].forEach(function (type) {
          try { sb.dispatchEvent(new KeyboardEvent(type,
            { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true })); } catch (e) {}
        });
        skipAttempts.push("keyboard-enter");
      } else if (skipAttempts.length === 2) {
        ["keydown", "keypress", "keyup"].forEach(function (type) {
          try { sb.dispatchEvent(new KeyboardEvent(type,
            { key: " ", code: "Space", keyCode: 32, which: 32, bubbles: true, cancelable: true })); } catch (e) {}
        });
        skipAttempts.push("keyboard-space");
      } else break;
      await new Promise(function (r) { setTimeout(r, 900); });
      var afterEl = document.querySelector("#movie_player, .html5-video-player");
      var stillAd = afterEl && /\bad-(showing|interrupting)\b/.test(String(afterEl.className || ""));
      if (!stillAd)
        return { clicked: true, verified: true, found: true, layer: "structure",
          label: "Skip ad", cursor: sAck, cursorMoved: true, attempts: skipAttempts };
      if (Date.now() >= skipDeadline) break;
    }
    if (skipAttempts.length)
      return { clicked: true, verified: false, found: true, layer: "structure",
        label: "Skip ad", cursorMoved: true, attempts: skipAttempts,
        error: "Skip clicked (" + skipAttempts.join(", ") + ") but the ad is still showing." };
  }
  var aliases = {
    "skip ad": ["skip ad", "skip ads", "skip"],
    "skip ads": ["skip ads", "skip ad", "skip"],
    "sign in": ["sign in", "log in", "login"],
    "log in": ["log in", "sign in", "login"],
    login: ["login", "log in", "sign in"],
    youtube: ["youtube", "youtube home", "home"],
    subscribe: ["subscribe"],
    live: ["live", "live now", "watch live", "live streams"],
    "google play": ["google play", "play"],
    play: ["play", "google play"],
    // Signup aliases never include bare "join" (join a group
    // is not registration) and login aliases never include
    // sign up — the two flows are not interchangeable.
    "sign up": ["sign up", "register", "create account", "create new account"],
    register: ["register", "sign up", "create account", "create new account"],
    "create account": ["create account", "create new account", "sign up", "register"],
    video: ["video"],
    "search button": ["search", "search button", "search icon"],
    "search icon": ["search", "search icon", "search button"],
  };
  var wants = aliases[W] || [W];

  var SELECTOR = [
    "a[href]", "button", "[role='button']", "[role='link']",
    "[role='menuitem']", "[role='tab']", "input[type='submit']",
    "input[type='button']", "input[type='image']", "summary",
    "[onclick]", "[tabindex]",
    // YouTube / Polymer custom elements that wrap the real control.
    "yt-button-shape", "yt-subscribe-button-view-model",
    "ytd-button-renderer", "ytd-subscribe-button-renderer",
    "tp-yt-paper-button", "yt-icon-button", "ytd-logo",
    "[aria-label]", "[title]",
  ].join(",");

  var scanned = 0;
  var MAX_SCAN = 9000;
  var collect = function (root, out, depth) {
    if (depth > 6 || scanned > MAX_SCAN) return out;
    try {
      var els = root.querySelectorAll(SELECTOR);
      for (var i = 0; i < els.length && scanned <= MAX_SCAN; i++) {
        scanned++;
        out.push(els[i]);
      }
      var all = root.querySelectorAll("*");
      for (var j = 0; j < all.length && scanned <= MAX_SCAN; j++) {
        scanned++;
        if (all[j].shadowRoot) collect(all[j].shadowRoot, out, depth + 1);
      }
    } catch (e) { /* cross-origin frame etc. */ }
    return out;
  };

  // Every name a control answers to, not just the first non-empty.
  var namesOf = function (e) {
    var names = [];
    var push = function (s) {
      var n = norm(s);
      if (n && n.length <= 320 && names.indexOf(n) === -1) names.push(n);
    };
    try {
      push(e.getAttribute && e.getAttribute("aria-label"));
      push(e.getAttribute && e.getAttribute("title"));
      push(e.value);
      push(e.getAttribute && e.getAttribute("placeholder"));
      push(e.alt);
      var labelledBy = e.getAttribute && e.getAttribute("aria-labelledby");
      if (labelledBy) {
        labelledBy.split(/\s+/).forEach(function (id) {
          var t = document.getElementById(id);
          if (t) push(t.textContent);
        });
      }
      // Visible text incl. nested spans (Subscribe), then raw text.
      push(e.innerText);
      if (e.textContent && e.textContent.length <= 200) push(e.textContent);
      // Logo links: image alt / svg title inside.
      var img = e.querySelector && e.querySelector("img[alt]");
      if (img) push(img.alt);
      var svgTitle = e.querySelector && e.querySelector("svg title");
      if (svgTitle) push(svgTitle.textContent);
      if (e.id) push(e.id);
    } catch (err) { /* detached node */ }
    return names;
  };

  var rectOf = function (e) {
    try { return e.getBoundingClientRect(); } catch (err) { return null; }
  };
  // Tolerant visibility: a real box and not display:none /
  // visibility:hidden. Opacity 0 (fade-in) and off-screen (needs
  // scroll) still count — YouTube animates both.
  var renderable = function (e) {
    var r = rectOf(e);
    if (!r || r.width <= 0 || r.height <= 0) return false;
    try {
      var st = getComputedStyle(e);
      if (st.display === "none" || st.visibility === "hidden") return false;
    } catch (err) { /* keep tolerant */ }
    return true;
  };
  var inViewport = function (e) {
    var r = rectOf(e);
    return !!r && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  };

  var scoreOf = function (e) {
    if (e.disabled || (e.getAttribute && e.getAttribute("aria-disabled") === "true")) return -1;
    var names = namesOf(e);
    // "click subscribe" must NEVER click Subscribed/Unsubscribe
    // (that opens the unsubscribe dialog): those names contain
    // "subscribe" as a substring and scored 55 before.
    if (W === "subscribe" && names.some(function (n) { return /^(subscribed|unsubscribe)\b/.test(n); })
        && !names.some(function (n) { return n === "subscribe" || n.indexOf("subscribe to ") === 0; })) return -1;
    var best = -1;
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      for (var k = 0; k < wants.length; k++) {
        var w = wants[k];
        var s = -1;
        if (n === w) s = 100;
        else if (n.indexOf(w + " ") === 0) s = 88; // "subscribe to x", "youtube home"
        else if (n.indexOf(" " + w + " ") !== -1 || n.slice(-(w.length + 1)) === " " + w) s = 72;
        else if (n.indexOf(w) !== -1) s = 55;
        if (s > best) best = s;
      }
    }
    // Logo special case: "click youtube" on youtube.com = home logo.
    if (W === "youtube") {
      var href = String(e.href || (e.getAttribute && e.getAttribute("href")) || "");
      if (/youtube\.com\/?($|[?#])/.test(href) || e.id === "logo") best = Math.max(best, 92);
    }
    // Exact card/project/repo (Zain PC: kelik project visible
    // but click failed; open vercel landed About/Pricing):
    // href slug segment + heading exact beats nav/footer text.
    try {
      var href2 = String(e.href || (e.getAttribute && e.getAttribute("href")) || "");
      var slug = W.replace(/ /g, "-");
      if (href2 && new RegExp("/" + slug + "([/?#]|$)").test(href2.toLowerCase())) best = Math.max(best, 118);
      var head = e.querySelector && e.querySelector("h1,h2,h3,h4,[class*='title' i]");
      if (head && norm(head.innerText || head.textContent) === W) best = Math.max(best, 116);
      var chrome = e.closest && e.closest("header,footer,nav,[role='navigation'],[role='banner'],[role='contentinfo']");
      if (chrome && !/^(about|pricing|sign in|log in|home|docs|features|products|solutions|resources|contact)$/.test(W)) best -= 35;
      if (e.closest && e.closest("main,[role='main']")) best += 8;
    } catch (err) {}
    if (best < 0) return -1;
    if (!renderable(e)) return -1;
    if (inViewport(e)) best += 10;
    var r = rectOf(e);
    // Prefer a control-sized box over a huge card that merely
    // contains the word (e.g. a video tile mentioning Subscribe).
    if (r && r.width > innerWidth * 0.6 && r.height > 120) best -= 25;
    var tag = String(e.tagName || "").toLowerCase();
    if (tag === "button" || tag === "a") best += 4;
    return best;
  };

  var find = function () {
    var els = collect(document, [], 0);
    var best = null, bestScore = -1;
    for (var i = 0; i < els.length && scanned <= MAX_SCAN; i++) {
      var s = scoreOf(els[i]);
      if (s > bestScore) { bestScore = s; best = els[i]; }
    }
    return bestScore >= 55 ? best : null;
  };

  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  var el = find();
  // Lazy pages (YouTube): give it a moment, then look from the top
  // (logo / Sign in live there) and down the page (Subscribe).
  for (var attempt = 0; !el && attempt < (/skip/.test(W) ? 1 : 4); attempt++) {
    if (attempt === 1) window.scrollTo(0, 0);
    else if (attempt > 1) window.scrollBy(0, Math.round(innerHeight * 0.8));
    await wait(400);
    el = find();
  }
  if (!el) {
    try { window.__kelikLastClick = { want: W, found: false }; } catch (e) {}
    return { clicked: false, verified: false, found: false, label: W };
  }

  // Custom-element wrapper -> click the real inner control.
  var target = el;
  if (el.querySelector) {
    var inner = el.querySelector("button, a[href], [role='button']");
    // Inner menu buttons ("..." on a project card) never steal
    // the card click: inner only when it itself matches.
    if (inner && renderable(inner)) {
      var slug2 = W.replace(/ /g, "-");
      var innerHref = String(inner.href || (inner.getAttribute && inner.getAttribute("href")) || "");
      var innerOk = namesOf(inner).some(function (n) {
        return wants.some(function (w) { return n === w || n.indexOf(w + " ") === 0; });
      }) || (innerHref && new RegExp("/" + slug2 + "([/?#]|$)").test(innerHref.toLowerCase()));
      if (innerOk) target = inner;
    }
  }

  if (!inViewport(target)) { target.scrollIntoView({ block: "center", inline: "center" }); await wait(320); }
  var r = rectOf(target) || rectOf(el);
  if (!r) return false;
  r = el.getBoundingClientRect(); // page may shift during glide
  var cx = r.left + r.width / 2, cy = r.top + r.height / 2;

  // Visible cursor glide, then click on arrival.
  var label = (target.innerText || target.getAttribute("aria-label") || want || "").trim().slice(0, 40);
  var ensure = window.__kelikEnsureCursor;
  var c = ensure ? ensure("Kelik: click " + label, cx, cy, 5000) : null;
  await wait(/skip/i.test(label) ? 350 : 1300);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    if (c) c.style.setProperty("display", "none", "important");
    return { clicked: false, verified: false, found: true, label: label, stopped: true };
  }
  var snapFn = window.__kelikPageSnapshot;
  var before = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
  var stateBefore = [target.innerText || "", target.getAttribute("aria-label") || "",
    target.getAttribute("aria-pressed") || "", target.getAttribute("aria-checked") || "",
    target.getAttribute("aria-expanded") || "", target.getAttribute("aria-selected") || "",
    target.checked ? "checked" : "", target.className || "",
    "value" in target ? String(target.value || "") : ""].join("|");
  // Click what is actually at the point (nested span/svg), falling
  // back to the control itself; full pointer sequence for Polymer.
  var hit = document.elementFromPoint(cx, cy);
  var clickEl = hit && (target.contains(hit) || el.contains(hit)) ? hit : target;
  try { target.focus && target.focus(); } catch (e) {}
  ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach(function (type) {
    try {
      clickEl.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, view: window }));
    } catch (e) { /* older engines */ }
  });
  if (clickEl !== target && typeof clickEl.click === "function") clickEl.click();
  else if (typeof target.click === "function") target.click();
  else clickEl.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: cx, clientY: cy, view: window }));
  // Verify-before-claiming: URL/title/page text or the control's
  // own state must change (Subscribe -> Subscribed, navigation…).
  await wait(700);
  var after = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
  var stateAfter = "";
  try {
    stateAfter = [target.innerText || "", target.getAttribute("aria-label") || "",
      target.getAttribute("aria-pressed") || "", target.getAttribute("aria-checked") || "",
      target.getAttribute("aria-expanded") || "", target.getAttribute("aria-selected") || "",
      target.checked ? "checked" : "", target.className || "",
      "value" in target ? String(target.value || "") : ""].join("|");
  } catch (e) { stateAfter = "gone"; }
  var verified = before.url !== after.url || before.title !== after.title
    || before.hash !== after.hash || stateBefore !== stateAfter;
  // Retry varied, never blind: keyboard Enter on the exact
  // focused element, then the link's own href (same site).
  if (!verified) {
    try {
      target.focus && target.focus();
      ["keydown","keyup"].forEach(function (type) {
        target.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
      });
    } catch (e) {}
    await wait(700);
    after = snapFn ? snapFn() : after;
    verified = before.url !== after.url || before.title !== after.title || before.hash !== after.hash;
  }
  if (!verified) {
    var link = (target.closest && target.closest("a[href]")) || (el.closest && el.closest("a[href]"));
    if (link && link.href && new URL(link.href).origin === location.origin) {
      location.href = link.href;
      await wait(700);
      after = snapFn ? snapFn() : after;
      verified = before.url !== after.url;
    }
  }
  try { window.__kelikLastClick = { want: W, found: true, label: label, verified: verified }; } catch (e) {}
  return { clicked: true, verified: verified, found: true, label: label, cursorMoved: true };
}

function buildClickScript(want) {
  return withCursorHelpers("(" + kelikClickByLabel.toString() + ")(" + JSON.stringify(String(want || "")) + ")");
}


/** "click any video" / "first video": first visible video
 * thumbnail or title link — never a link literally named video. */
async function kelikClickFirstVideo() {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var renderable = function (e) {
    try {
      var r = e.getBoundingClientRect();
      if (r.width < 40 || r.height < 20) return false;
      var st = getComputedStyle(e);
      return st.display !== "none" && st.visibility !== "hidden";
    } catch (err) { return false; }
  };
  var find = function () {
    var sels = [
      "ytd-rich-item-renderer a#thumbnail[href*='/watch']",
      "ytd-video-renderer a#thumbnail[href*='/watch']",
      "ytd-compact-video-renderer a#thumbnail[href*='/watch']",
      "a#video-title-link[href*='/watch']", "a#video-title[href*='/watch']",
      "ytd-thumbnail a[href*='/watch']", "a[href*='/watch?v=']",
      "a[href*='/shorts/']", "a[href*='youtube.com/watch']",
    ];
    for (var i = 0; i < sels.length; i++) {
      var els = document.querySelectorAll(sels[i]);
      for (var j = 0; j < els.length; j++) {
        var e = els[j];
        // Skip the video already playing (same href as page).
        try {
          var u = new URL(e.href, location.href);
          var cur = new URL(location.href);
          if (u.pathname === "/watch" && u.searchParams.get("v")
            && u.searchParams.get("v") === cur.searchParams.get("v")) continue;
        } catch (err) { /* keep candidate */ }
        if (renderable(e)) return e;
      }
    }
    return null;
  };
  var el = find();
  for (var attempt = 0; !el && attempt < 3; attempt++) {
    window.scrollBy(0, Math.round(innerHeight * 0.8));
    await wait(400);
    el = find();
  }
  if (!el) return { clicked: false, verified: false, found: false, label: "video" };
  el.scrollIntoView({ block: "center", inline: "center" });
  await wait(320);
  var r = el.getBoundingClientRect();
  var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  var ensure = window.__kelikEnsureCursor;
  var c = ensure ? ensure("Kelik: click video", cx, cy, 5000) : null;
  await wait(1300);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    if (c) c.style.setProperty("display", "none", "important");
    return { clicked: false, verified: false, found: true, label: "video", stopped: true };
  }
  var snapFn = window.__kelikPageSnapshot;
  var before = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
  var hit = document.elementFromPoint(cx, cy);
  var clickEl = hit && el.contains(hit) && typeof hit.click === "function" ? hit : el;
  clickEl.click();
  await wait(700);
  var after = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
  var verified = before.url !== after.url || before.title !== after.title || before.hash !== after.hash;
  return { clicked: true, verified: verified, found: true, label: "video", cursorMoved: true };
}

/** Mouse test / "show mouse": big labelled cursor glides across
 * the page and STAYS visible, reporting proof it was seen. */
async function kelikCursorTest() {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var ensure = window.__kelikEnsureCursor;
  if (!ensure) return { visible: false, moved: false };
  var c = ensure("Kelik mouse", 40, Math.max(40, innerHeight - 90), 8000);
  await wait(150);
  var from = c.getBoundingClientRect();
  ensure("Kelik mouse", Math.round(innerWidth * 0.5), Math.round(innerHeight * 0.5), 8000);
  await wait(1250);
  ensure("Kelik mouse", Math.round(innerWidth * 0.8), Math.round(innerHeight * 0.5), 8000);
  await wait(1250);
  var to = c.getBoundingClientRect();
  var st = getComputedStyle(c);
  var visible = st.display !== "none" && st.visibility !== "hidden" && st.opacity !== "0"
    && to.width > 0 && to.height > 0
    && to.right > 0 && to.left < innerWidth && to.bottom > 0 && to.top < innerHeight
    && c.parentNode === document.documentElement;
  var moved = Math.abs(to.left - from.left) > 20 || Math.abs(to.top - from.top) > 20;
  return { visible: visible, moved: moved,
    from: { x: Math.round(from.left), y: Math.round(from.top) },
    to: { x: Math.round(to.left), y: Math.round(to.top) } };
}

function buildVideoClickScript() {
  return withCursorHelpers("(" + kelikClickFirstVideo.toString() + ")()");
}
function buildCursorTestScript() {
  return withCursorHelpers("(" + kelikCursorTest.toString() + ")()");
}


/** "click any link/button": first visible one in main content. */
async function kelikClickGeneric(kind) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var sel = kind === "button"
    ? "main button, main [role='button'], button, [role='button']"
    : "main a[href], a[href]";
  var els = document.querySelectorAll(sel);
  var el = null;
  for (var i = 0; i < els.length; i++) {
    var e = els[i];
    try {
      var r0 = e.getBoundingClientRect();
      var st = getComputedStyle(e);
      if (r0.width > 20 && r0.height > 12 && st.display !== "none" && st.visibility !== "hidden" && !e.disabled) { el = e; break; }
    } catch (err) { /* skip */ }
  }
  if (!el) return { clicked: false, verified: false, found: false, label: kind };
  el.scrollIntoView({ block: "center", inline: "center" });
  await wait(320);
  var r = el.getBoundingClientRect();
  var ensure = window.__kelikEnsureCursor;
  var c = ensure ? ensure("Kelik: click " + kind, r.left + r.width / 2, r.top + r.height / 2, 5000) : null;
  await wait(1300);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    if (c) c.style.setProperty("display", "none", "important");
    return { clicked: false, verified: false, found: true, label: kind, stopped: true };
  }
  var snapFn = window.__kelikPageSnapshot;
  var before = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
  el.click();
  await wait(700);
  var after = snapFn ? snapFn() : { url: location.href, title: document.title, hash: "" };
  var verified = before.url !== after.url || before.title !== after.title || before.hash !== after.hash;
  return { clicked: true, verified: verified, found: true, label: kind, cursorMoved: true };
}
function buildGenericClickScript(kind) {
  return withCursorHelpers("(" + kelikClickGeneric.toString() + ")(" + JSON.stringify(String(kind || "link")) + ")");
}

/**
 * "type dhoom in search": find the page search box, glide the
 * cursor to it, type, verify the box value in the DOM, then
 * submit (Enter) so results load. Never types passwords.
 */
async function kelikTypeInSearch(query) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var sels = ["input[type='search']", "input[name='search_query']", "input[name='q']",
    "input[name='query']", "input[name='search']", "[role='searchbox']",
    "input[placeholder*='search' i]", "input[aria-label*='search' i]",
    "ytd-searchbox input", "form[role='search'] input[type='text']"];
  var el = null;
  for (var i = 0; i < sels.length && !el; i++) {
    var els = document.querySelectorAll(sels[i]);
    for (var j = 0; j < els.length; j++) {
      var e = els[j];
      try {
        var r0 = e.getBoundingClientRect();
        var st = getComputedStyle(e);
        if (r0.width > 40 && r0.height > 10 && st.display !== "none" && st.visibility !== "hidden"
          && !e.disabled && e.type !== "password") { el = e; break; }
      } catch (err) { /* skip */ }
    }
  }
  if (!el) return { typed: false, verified: false, found: false };
  el.scrollIntoView({ block: "center", inline: "center" });
  await wait(300);
  var r = el.getBoundingClientRect();
  var ensure = window.__kelikEnsureCursor;
  if (ensure) ensure("Kelik: type in search", r.left + Math.min(80, r.width / 2), r.top + r.height / 2, 6000);
  await wait(1200);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    return { typed: false, verified: false, found: true, stopped: true };
  }
  el.focus(); el.click();
  try { document.execCommand("selectAll", false, null); } catch (e) {}
  // Type visibly, character by character (step-by-step rule).
  var okInsert = true;
  var qText = String(query);
  for (var ci = 0; ci < qText.length; ci++) {
    var okChar = false;
    try { okChar = document.execCommand("insertText", false, qText[ci]); } catch (e) {}
    if (!okChar) { okInsert = false; break; }
    if (ci % 3 === 2) await wait(45);
  }
  if (!okInsert || el.value !== String(query)) {
    var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, "value");
    if (setter && setter.set) setter.set.call(el, String(query)); else el.value = String(query);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  await wait(250);
  var verified = el.value === String(query);
  if (!verified) return { typed: true, verified: false, found: true, value: el.value };
  // Submit: Enter key, then form submit fallback.
  ["keydown", "keypress", "keyup"].forEach(function (type) {
    el.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  });
  await wait(600);
  return { typed: true, verified: true, found: true, value: el.value, submitted: true, url: location.href, cursorMoved: true, charByChar: true };
}
function buildTypeInSearchScript(query) {
  return withCursorHelpers("(" + kelikTypeInSearch.toString() + ")(" + JSON.stringify(String(query || "")) + ")");
}

/**
 * Unified snapshot (3.20.51, Zain browser architecture spec).
 * ONE format for Kelik Browser and the Chrome extension (the
 * extension carries a verbatim copy of kelikUnifiedSnapshot;
 * tests/browser-architecture.test.ts asserts the copies match).
 *
 * Layer 1 structure: visible clickable/typeable elements as
 * role + name (label/aria/visible text) + state + short id e12.
 * CSS class names and DOM ids are NEVER read into the snapshot.
 * Huge pages: viewport + task slice, capped; scroll re-snapshots.
 * Waits for the page to settle (mutation-quiet, capped).
 * Traverses shadow DOM and same-origin iframes; cross-origin
 * frames are counted (extension all-frames effort covers them).
 * Blockers: cookie banner (+blocking?), captcha, login, canvas/
 * video counts, unnamed clickables. Hidden text is collected
 * separately for the injection guard, never for the model.
 * Self-contained page function: stringified into the guest page,
 * so it must not close over anything from this module.
 */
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

function buildSnapshotScript(opts) {
  return "(" + kelikUnifiedSnapshot.toString() + ")(" + JSON.stringify(opts || {}) + ")";
}

/**
 * Click by snapshot eID (layer 1). The element must come from the
 * latest snapshot registry — a missing/stale id fails honestly,
 * never a guessed click. Verifies observable change after.
 * Self-contained page function (needs __kelikEnsureCursor /
 * __kelikPageSnapshot helpers injected by withCursorHelpers).
 */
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

function buildClickByIdScript(id) {
  return withCursorHelpers("(" + kelikClickById.toString() + ")(" + JSON.stringify(String(id || "")) + ")");
}

/**
 * Type into a snapshot element by eID (step-by-step rule):
 * cursor glides to the field, click, type character by
 * character, verify the value in the DOM. Contenteditable
 * (Gmail body) supported. Password/OTP/card fields refused.
 * opts: { submit: "enter"|"tab", keepValue: bool } — keepValue
 * with submit presses the key without clearing/retyping.
 */
async function kelikTypeById(id, text, opts) {
  opts = opts || {};
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var registry = window.__kelikElements || {};
  var el = registry[id];
  if (!el || el.isConnected === false)
    return { typed: false, verified: false, found: false, error: "Element " + id + " is not in the latest snapshot. Nothing was typed." };
  var type = String(el.getAttribute && el.getAttribute("type") || "").toLowerCase();
  var hints = String((el.getAttribute && (el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("autocomplete"))) || "") + " " + (el.name || "");
  if (type === "password" || /\b(otp|one[- ]?time|verification code|card number|cvv|pin|password)\b/i.test(hints))
    return { typed: false, verified: false, found: true, secret: true, error: "That is a password or code field, so Kelik never types there. Please type it yourself." };
  try { el.scrollIntoView({ block: "center", inline: "center" }); } catch (e) {}
  await wait(300);
  var r = el.getBoundingClientRect();
  var label = String(el.getAttribute && (el.getAttribute("aria-label") || el.getAttribute("placeholder")) || "field").trim().slice(0, 40);
  var ensure = window.__kelikEnsureCursor;
  try { if (ensure && r.width) ensure("Kelik: type in " + label, r.left + Math.min(90, r.width / 2), r.top + r.height / 2, 7000); } catch (e) { /* cursor must never kill typing */ }
  await wait(1400);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    return { typed: false, verified: false, found: true, stopped: true };
  }
  try { el.focus && el.focus(); } catch (e) {}
  try { el.click && el.click(); } catch (e) {}
  await wait(200);
  var value = String(text == null ? "" : text);
  if (!opts.keepValue && value) {
    try { document.execCommand("selectAll", false, null); } catch (e) {}
    var inserted = true;
    for (var ci = 0; ci < value.length; ci++) {
      var okChar = false;
      try { okChar = document.execCommand("insertText", false, value[ci]); } catch (e) {}
      if (!okChar) { inserted = false; break; }
      if (ci % 3 === 2) await wait(45);
    }
    var current = el.isContentEditable ? String(el.innerText || el.textContent || "") : String(el.value || "");
    if (!inserted || current.indexOf(value) === -1) {
      if (!el.isContentEditable && "value" in el) {
        var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        var setter = Object.getOwnPropertyDescriptor(proto, "value");
        if (setter && setter.set) setter.set.call(el, value); else el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
  }
  await wait(250);
  var now = el.isContentEditable ? String(el.innerText || el.textContent || "") : String(el.value || "");
  var verified = opts.keepValue ? now.length > 0 : now.indexOf(value) !== -1;
  if (opts.submit) {
    var key = opts.submit === "tab" ? "Tab" : "Enter";
    ["keydown", "keypress", "keyup"].forEach(function (t) {
      el.dispatchEvent(new KeyboardEvent(t, { key: key, code: key, keyCode: key === "Tab" ? 9 : 13, which: key === "Tab" ? 9 : 13, bubbles: true, cancelable: true }));
    });
    if (opts.submit === "enter" && el.form && el.form.requestSubmit) {
      try { el.form.requestSubmit(); } catch (e) {}
    }
    await wait(500);
  }
  return { typed: true, verified: verified, found: true, label: label,
    cursorMoved: true, charByChar: true, valueLength: now.length, url: location.href };
}
function buildTypeByIdScript(id, text, opts) {
  return withCursorHelpers("(" + kelikTypeById.toString() + ")("
    + JSON.stringify(String(id || "")) + "," + JSON.stringify(String(text == null ? "" : text))
    + "," + JSON.stringify(opts || {}) + ")");
}

/**
 * Merge snapshots from several frames (desktop framesInSubtree /
 * extension all-frames) into the one unified format: elements are
 * re-id'd e1..eN in order, frame tag preserved, cap re-applied.
 * Pure host-side helper (not stringified).
 */
function mergeSnapshots(snapshots, cap) {
  const list = (snapshots || []).filter(Boolean);
  if (!list.length) return null;
  const main = list[0];
  const limit = Math.max(1, cap || 80);
  const all = [];
  list.forEach((snap, idx) => {
    for (const el of snap.elements || []) {
      // Keep the id the owning frame's registry knows
      // (sourceId) + which frame owns it: re-id'ing alone
      // made clickElement look up an id no registry had.
      all.push({ ...el, sourceId: el.id, frameIndex: idx,
        frame: idx === 0 ? (el.frame || "main") : "iframe" });
    }
  });
  const elements = all.slice(0, limit).map((el, i) => ({ ...el, id: `e${i + 1}` }));
  const sum = (key) => list.reduce((n, s) => n + ((s.blockers && s.blockers[key]) || 0), 0) || undefined;
  return {
    ...main,
    formatVersion: 1,
    elements,
    totalElements: all.length,
    truncated: all.length > elements.length,
    blockers: {
      ...(main.blockers || {}),
      canvasCount: sum("canvasCount"),
      videoCount: sum("videoCount"),
      unnamedClickable: sum("unnamedClickable"),
      crossOriginFrames: sum("crossOriginFrames"),
      captcha: list.some((s) => s.blockers && s.blockers.captcha) || undefined,
      login: list.some((s) => s.blockers && s.blockers.login) || undefined,
      // Ad/cookie state lives on the main frame; merging frame
      // elements must never drop it (Zain PC: ad skip failed —
      // YouTube has iframes, so the merge ran and blockers.ad
      // vanished, leaving countdown/mute/skip state blind).
      ad: (list.find((s) => s.blockers && s.blockers.ad) || {}).blockers?.ad || undefined,
      cookie: (list.find((s) => s.blockers && s.blockers.cookie) || {}).blockers?.cookie || undefined,
    },
  };
}

/**
 * Scroll the page — nested containers included. App-shell
 * pages (Spotify/Gmail/Facebook/YouTube sidebar) do not move
 * window.scrollY at all; the real scroller is an inner
 * overflow:auto element. Window first when it can move, else
 * the largest inner container that can move in the direction.
 * Verified by the actual position change, either way.
 */
async function kelikScrollPage(direction) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var dir = direction === "up" ? -1 : 1;
  var amount = Math.round(innerHeight * 0.8) * dir;
  var doc = document.scrollingElement || document.documentElement;
  var winBefore = window.scrollY;
  var winRoom = dir > 0
    ? doc.scrollHeight - innerHeight - winBefore
    : winBefore;
  if (winRoom > 20) {
    window.scrollBy(0, amount);
    await wait(350);
    return { ok: true, verified: Math.abs(window.scrollY - winBefore) > 20,
      scrollYBefore: Math.round(winBefore), scrollYAfter: Math.round(window.scrollY),
      nested: false };
  }
  var best = null; var bestArea = 0;
  var all = document.querySelectorAll("*");
  for (var i = 0; i < all.length && i < 4000; i++) {
    var el = all[i];
    try {
      if (el === doc || el === document.body) continue;
      if (el.scrollHeight - el.clientHeight < 40) continue;
      var room = dir > 0
        ? el.scrollHeight - el.clientHeight - el.scrollTop
        : el.scrollTop;
      if (room <= 20) continue;
      var st = getComputedStyle(el);
      if (!/auto|scroll|overlay/.test(st.overflowY)) continue;
      var r = el.getBoundingClientRect();
      if (r.width < 120 || r.height < 80 || r.bottom <= 0 || r.top >= innerHeight) continue;
      var area = Math.min(r.width, innerWidth) * Math.min(r.height, innerHeight);
      if (area > bestArea) { bestArea = area; best = el; }
    } catch (e) { /* skip */ }
  }
  if (!best) {
    window.scrollBy(0, amount);
    await wait(350);
    return { ok: true, verified: Math.abs(window.scrollY - winBefore) > 20,
      scrollYBefore: Math.round(winBefore), scrollYAfter: Math.round(window.scrollY),
      nested: false };
  }
  var before = best.scrollTop;
  best.scrollBy(0, amount);
  await wait(350);
  return { ok: true, verified: Math.abs(best.scrollTop - before) > 20,
    scrollYBefore: Math.round(before), scrollYAfter: Math.round(best.scrollTop),
    nested: true };
}
function buildScrollScript(direction) {
  return "(" + kelikScrollPage.toString() + ")("
    + JSON.stringify(direction === "up" ? "up" : "down") + ")";
}

module.exports = { buildGenericClickScript, kelikClickGeneric, buildClickScript, kelikClickByLabel, buildVideoClickScript, kelikClickFirstVideo, buildCursorTestScript, kelikCursorTest, buildCursorOverlayScript, kelikEnsureCursor, kelikPageSnapshot, withCursorHelpers, buildTypeInSearchScript, kelikTypeInSearch, kelikUnifiedSnapshot, buildSnapshotScript, kelikClickById, buildClickByIdScript, kelikTypeById, buildTypeByIdScript, mergeSnapshots, kelikScrollPage, buildScrollScript };
