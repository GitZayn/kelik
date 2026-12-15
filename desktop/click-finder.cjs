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
async function kelikClickByLabel(want) {
  var norm = function (s) {
    return String(s || "").toLowerCase().replace(/[-_]+/g, " ")
      .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  };
  var W = norm(want);
  if (!W) return false;
  // Spoken variants that mean the same control.
  var aliases = {
    "sign in": ["sign in", "log in", "login"],
    "log in": ["log in", "sign in", "login"],
    login: ["login", "log in", "sign in"],
    youtube: ["youtube", "youtube home", "home"],
    subscribe: ["subscribe"],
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

  var collect = function (root, out, depth) {
    if (depth > 6) return out;
    try {
      var els = root.querySelectorAll(SELECTOR);
      for (var i = 0; i < els.length; i++) out.push(els[i]);
      var all = root.querySelectorAll("*");
      for (var j = 0; j < all.length; j++) {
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
      if (n && n.length <= 160 && names.indexOf(n) === -1) names.push(n);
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
    for (var i = 0; i < els.length; i++) {
      var s = scoreOf(els[i]);
      if (s > bestScore) { bestScore = s; best = els[i]; }
    }
    return bestScore >= 55 ? best : null;
  };

  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  var el = find();
  // Lazy pages (YouTube): give it a moment, then look from the top
  // (logo / Sign in live there) and down the page (Subscribe).
  for (var attempt = 0; !el && attempt < 4; attempt++) {
    if (attempt === 1) window.scrollTo(0, 0);
    else if (attempt > 1) window.scrollBy(0, Math.round(innerHeight * 0.8));
    await wait(400);
    el = find();
  }
  if (!el) {
    try { window.__kelikLastClick = { want: W, found: false }; } catch (e) {}
    return false;
  }

  // Custom-element wrapper -> click the real inner control.
  var target = el;
  if (el.querySelector) {
    var inner = el.querySelector("button, a[href], [role='button']");
    if (inner && renderable(inner)) target = inner;
  }

  target.scrollIntoView({ block: "center", inline: "center" });
  await wait(320);
  var r = rectOf(target) || rectOf(el);
  if (!r) return false;
  var cx = r.left + r.width / 2, cy = r.top + r.height / 2;

  // Visible cursor glide, then click on arrival.
  var c = document.getElementById("kelik-cursor");
  if (!c) {
    c = document.createElement("div");
    c.id = "kelik-cursor";
    c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left 1.1s ease,top 1.1s ease";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2 L20 12 L12 13 L9 21 Z" fill="#04aa6d" stroke="#fff" stroke-width="1.5"/></svg>'
      + '<span style="position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap"></span>';
    (document.body || document.documentElement).appendChild(c);
  }
  var label = (target.innerText || target.getAttribute("aria-label") || want || "").trim().slice(0, 40);
  c.querySelector("span").textContent = "Kelik: click " + label;
  c.style.display = "block";
  c.style.left = "40px";
  c.style.top = (innerHeight - 80) + "px";
  requestAnimationFrame(function () {
    c.style.left = cx + "px";
    c.style.top = cy + "px";
  });
  await wait(1300);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    c.style.display = "none";
    return false;
  }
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
  try { window.__kelikLastClick = { want: W, found: true, label: label }; } catch (e) {}
  setTimeout(function () { c.style.display = "none"; }, 600);
  return true;
}

function buildClickScript(want) {
  return "(" + kelikClickByLabel.toString() + ")(" + JSON.stringify(String(want || "")) + ")";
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
  if (!el) return false;
  el.scrollIntoView({ block: "center", inline: "center" });
  await wait(320);
  var r = el.getBoundingClientRect();
  var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  var c = document.getElementById("kelik-cursor");
  if (!c) {
    c = document.createElement("div");
    c.id = "kelik-cursor";
    c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left 1.1s ease,top 1.1s ease";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2 L20 12 L12 13 L9 21 Z" fill="#04aa6d" stroke="#fff" stroke-width="1.5"/></svg>'
      + '<span style="position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap"></span>';
    (document.body || document.documentElement).appendChild(c);
  }
  c.querySelector("span").textContent = "Kelik: click video";
  c.style.display = "block";
  c.style.left = "40px";
  c.style.top = (innerHeight - 80) + "px";
  requestAnimationFrame(function () { c.style.left = cx + "px"; c.style.top = cy + "px"; });
  await wait(1300);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    c.style.display = "none";
    return false;
  }
  var hit = document.elementFromPoint(cx, cy);
  var clickEl = hit && el.contains(hit) && typeof hit.click === "function" ? hit : el;
  clickEl.click();
  setTimeout(function () { c.style.display = "none"; }, 600);
  return true;
}

/** Mouse test / "show mouse": big labelled cursor glides across
 * the page and STAYS visible, reporting proof it was seen. */
async function kelikCursorTest() {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var c = document.getElementById("kelik-cursor");
  if (!c) {
    c = document.createElement("div");
    c.id = "kelik-cursor";
    (document.body || document.documentElement).appendChild(c);
  }
  c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left 1.1s ease,top 1.1s ease";
  c.innerHTML = '<svg viewBox="0 0 24 24" width="40" height="40"><path d="M4 2 L20 12 L12 13 L9 21 Z" fill="#04aa6d" stroke="#fff" stroke-width="1.5"/></svg>'
    + '<span style="position:absolute;left:22px;top:18px;background:#04aa6d;color:#fff;font:700 13px system-ui;padding:3px 10px;border-radius:8px;white-space:nowrap">Kelik mouse</span>';
  c.style.display = "block";
  c.style.left = "40px";
  c.style.top = (innerHeight - 90) + "px";
  await wait(120);
  var from = c.getBoundingClientRect();
  c.style.left = Math.round(innerWidth * 0.5) + "px";
  c.style.top = Math.round(innerHeight * 0.5) + "px";
  await wait(1250);
  c.style.left = Math.round(innerWidth * 0.8) + "px";
  await wait(1250);
  var to = c.getBoundingClientRect();
  var st = getComputedStyle(c);
  var visible = st.display !== "none" && st.visibility !== "hidden"
    && to.width > 0 && to.height > 0
    && to.right > 0 && to.left < innerWidth && to.bottom > 0 && to.top < innerHeight;
  var moved = Math.abs(to.left - from.left) > 20 || Math.abs(to.top - from.top) > 20;
  // Stay on screen a few seconds so the user actually sees it.
  setTimeout(function () { c.style.display = "none"; }, 4000);
  return { visible: visible, moved: moved,
    from: { x: Math.round(from.left), y: Math.round(from.top) },
    to: { x: Math.round(to.left), y: Math.round(to.top) } };
}

function buildVideoClickScript() {
  return "(" + kelikClickFirstVideo.toString() + ")()";
}
function buildCursorTestScript() {
  return "(" + kelikCursorTest.toString() + ")()";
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
  if (!el) return false;
  el.scrollIntoView({ block: "center", inline: "center" });
  await wait(320);
  var r = el.getBoundingClientRect();
  var c = document.getElementById("kelik-cursor");
  if (!c) {
    c = document.createElement("div");
    c.id = "kelik-cursor";
    c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:left 1.1s ease,top 1.1s ease";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2 L20 12 L12 13 L9 21 Z" fill="#04aa6d" stroke="#fff" stroke-width="1.5"/></svg>'
      + '<span style="position:absolute;left:19px;top:15px;background:#04aa6d;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:8px;white-space:nowrap"></span>';
    (document.body || document.documentElement).appendChild(c);
  }
  c.querySelector("span").textContent = "Kelik: click " + kind;
  c.style.display = "block";
  c.style.left = "40px";
  c.style.top = (innerHeight - 80) + "px";
  requestAnimationFrame(function () {
    c.style.left = (r.left + r.width / 2) + "px";
    c.style.top = (r.top + r.height / 2) + "px";
  });
  await wait(1300);
  if (window.__kelikUserControl || window.__kelikStop) {
    window.__kelikStop = false;
    c.style.display = "none";
    return false;
  }
  el.click();
  setTimeout(function () { c.style.display = "none"; }, 600);
  return true;
}
function buildGenericClickScript(kind) {
  return "(" + kelikClickGeneric.toString() + ")(" + JSON.stringify(String(kind || "link")) + ")";
}

module.exports = { buildGenericClickScript, kelikClickGeneric, buildClickScript, kelikClickByLabel, buildVideoClickScript, kelikClickFirstVideo, buildCursorTestScript, kelikCursorTest };
