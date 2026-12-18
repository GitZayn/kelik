"use strict";
/**
 * Continuous reels watch loop (Zain PC 3.20.76, TikTok open in
 * Kelik Browser): "now show me reels until i stop you scroll
 * after one video ends" fell through to a generic pointer click
 * ("I clicked where your mouse pointer is") — there was no watch
 * loop at all.
 *
 * This module is the loop: open the feed if the page is a grid,
 * watch the active video, and the moment it ends (ended event,
 * currentTime reaching duration, or a TikTok-style seamless loop
 * wrap) scroll/key to the next one and verify a different video
 * is playing. It keeps going until the per-task Stop fires —
 * checked every poll and inside every sleep — and never claims a
 * scroll it could not verify from the page state.
 *
 * Page-side helpers are self-contained functions stringified into
 * the guest page (Kelik Browser) — they must not close over
 * anything from this module. The Chrome extension carries the
 * same commands in extension/content.js (reels-state/open/next/
 * play); the loop logic here drives both surfaces.
 */

const REELS_SITES = {
  tiktok: "https://www.tiktok.com/",
  instagram: "https://www.instagram.com/",
  youtube: "https://www.youtube.com/",
};

/** Site named in the request, if any. */
function reelsSiteFromRequest(text) {
  const t = String(text || "").toLowerCase();
  if (/\btik ?tok\b/.test(t)) return "tiktok";
  if (/\binstagram\b|\binsta\b/.test(t)) return "instagram";
  if (/\byou ?tube\b|\bshorts\b/.test(t)) return "youtube";
  return null;
}

/**
 * "show me reels until i stop you scroll after one video ends",
 * "keep scrolling reels after each video ends", "tiktok chalao,
 * video khatam ho to next scroll karna, jab tak main na rokun".
 * Needs a reels/shorts/videos object AND a continuous/next cue —
 * a plain "open tiktok" or "scroll down" is not this.
 */
function isReelsWatchRequest(text) {
  const t = ` ${String(text || "").toLowerCase().replace(/\s+/g, " ").trim()} `;
  const object = /\b(reels?|shorts|tik ?tok|videos?)\b/.test(t);
  if (!object) return false;
  const continuous = /\b(until|till|jab tak|keep|continue|continuously|lagatar|chalate raho|dikhate raho|scroll karte raho|one by one|ek ke baad ek)\b/.test(t)
    || /\bafter (one|each|every|the) (video|reel|short)\b/.test(t)
    || /\b(video|reel) (ends|khatam)\b/.test(t)
    || /\bends?\b[^.]*\b(scroll|next|agla|dusra)\b/.test(t)
    || /\b(scroll|next|agla)\b[^.]*\b(ends?|khatam)\b/.test(t);
  const action = /\b(show|watch|play|scroll\w*|chalao|dikhao|dekho|lagao|next|agla)\b/.test(t);
  // A question about reels is not a watch order.
  if (/\b(how|why|what|kaise|kese|kyun|kya hai)\b/.test(t)
    && !/\b(until|jab tak|keep|scroll)\b/.test(t)) return false;
  return continuous && action;
}

/* ---------------- page-side helpers (self-contained) -------- */

/** Read the active video state. Largest visible video wins,
 *  playing beats paused, centre beats edge. src is hashed —
 *  signed CDN URLs never leave the page. */
function kelikReelsState() {
  var hash = function (s) {
    var h = 0; s = String(s || "");
    for (var i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return String(h);
  };
  var vids = [];
  var all = document.querySelectorAll("video");
  for (var i = 0; i < all.length; i++) {
    var v = all[i];
    var r = v.getBoundingClientRect();
    if (r.width < 80 || r.height < 80) continue;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    var visH = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    var visW = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
    if (visH < r.height * 0.4 || visW < r.width * 0.4) continue;
    var centreDist = Math.abs((r.top + r.height / 2) - innerHeight / 2);
    vids.push({ v: v, r: r, area: visW * visH, centreDist: centreDist });
  }
  vids.sort(function (a, b) {
    var pa = a.v.paused ? 0 : 1, pb = b.v.paused ? 0 : 1;
    if (pa !== pb) return pb - pa;
    if (Math.abs(a.area - b.area) > innerWidth * innerHeight * 0.05) return b.area - a.area;
    return a.centreDist - b.centreDist;
  });
  var path = location.pathname || "/";
  var feedPath = /\/(foryou|following|video|reels?|shorts|explore\/video)\b/i.test(path)
    || path === "/" && /tiktok|instagram/.test(location.hostname);
  if (!vids.length) {
    return { found: false, url: location.href, title: document.title,
      videoCount: 0, feed: Boolean(feedPath) };
  }
  var top = vids[0];
  var v = top.v;
  var big = top.r.height >= innerHeight * 0.55 && top.r.width >= innerWidth * 0.3;
  // A grid (TikTok Explore / profile) has many small videos and
  // no single feed-sized one — that is not watchable yet.
  var grid = !big && vids.length > 2;
  var src = v.currentSrc || v.src || "";
  var link = v.closest ? v.closest("a[href]") : null;
  var key = hash(src.split("?")[0]) + ":" + hash(link ? link.href : "")
    + ":" + Math.round(v.duration || 0);
  return {
    found: true, url: location.href, title: document.title,
    videoCount: vids.length, grid: Boolean(grid),
    feed: Boolean(feedPath || big),
    key: key,
    currentTime: Number(v.currentTime || 0),
    duration: Number.isFinite(v.duration) ? Number(v.duration) : 0,
    paused: Boolean(v.paused), ended: Boolean(v.ended),
    loop: Boolean(v.loop), readyState: Number(v.readyState || 0),
    x: Math.round(top.r.left + top.r.width / 2),
    y: Math.round(top.r.top + top.r.height / 2),
    width: Math.round(top.r.width), height: Math.round(top.r.height),
  };
}

/** Grid -> feed: click the first visible video card (visible
 *  cursor glide first when the cursor helper is present). */
async function kelikReelsOpenFirst() {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var state = kelikReelsState();
  if (state.found && state.feed && !state.grid) return { ok: true, alreadyFeed: true, state: state };
  // Prefer a For You / Reels nav entry when the page is a grid
  // with no clickable card (logged-out TikTok Explore).
  var cards = document.querySelectorAll(
    "a[href*='/video/'], a[href*='/reel/'], a[href*='/shorts/'], [data-e2e='recommend-list-item-container'], [data-e2e='explore-item']");
  var target = null;
  for (var i = 0; i < cards.length; i++) {
    var r = cards[i].getBoundingClientRect();
    if (r.width >= 60 && r.height >= 60 && r.bottom > 0 && r.top < innerHeight) { target = cards[i]; break; }
  }
  if (!target) {
    var vids = document.querySelectorAll("video");
    for (var j = 0; j < vids.length; j++) {
      var vr = vids[j].getBoundingClientRect();
      if (vr.width >= 80 && vr.height >= 80 && vr.bottom > 0 && vr.top < innerHeight) {
        target = vids[j].closest("a[href]") || vids[j].parentElement || vids[j];
        break;
      }
    }
  }
  if (!target) {
    var nav = document.querySelectorAll("a, button, [role='button']");
    for (var k = 0; k < nav.length; k++) {
      var label = String(nav[k].getAttribute("aria-label") || nav[k].innerText || "").trim();
      if (/^(for you|reels|shorts)$/i.test(label)) { target = nav[k]; break; }
    }
  }
  if (!target) return { ok: false, error: "no video card or feed entry found", state: state };
  target.scrollIntoView({ block: "center", inline: "center" });
  await wait(300);
  var rect = target.getBoundingClientRect();
  var x = Math.round(rect.left + rect.width / 2);
  var y = Math.round(rect.top + rect.height / 2);
  if (typeof window.__kelikEnsureCursor === "function")
    window.__kelikEnsureCursor("Kelik: open reel", x, y, 4000);
  await wait(650);
  target.focus && target.focus();
  target.click();
  await wait(1200);
  var after = kelikReelsState();
  return { ok: Boolean(after.found), clicked: true, x: x, y: y, state: after };
}

/** Advance to the next reel. Varied routes, in order: the
 *  site's own next button, ArrowDown (TikTok/Shorts/Reels feed
 *  key), scrolling the feed container one screen, wheel event.
 *  `attempt` picks the route so retries genuinely differ. */
async function kelikReelsNext(attempt) {
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var before = kelikReelsState();
  var cx = before.found ? before.x : Math.round(innerWidth / 2);
  var cy = before.found ? before.y : Math.round(innerHeight / 2);
  if (typeof window.__kelikEnsureCursor === "function")
    window.__kelikEnsureCursor("Kelik: next reel", cx, cy, 4000);
  var route = ["next-button", "arrow-down", "feed-scroll", "wheel"][Math.min(attempt || 0, 3)];
  var acted = false;
  if (route === "next-button") {
    var btns = document.querySelectorAll(
      "button[aria-label='Next video' i], button[aria-label='Next' i], [data-e2e='arrow-right'], [data-e2e='browse-next'], button[class*='next' i][aria-label]");
    for (var i = 0; i < btns.length; i++) {
      var r = btns[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && !btns[i].disabled) {
        btns[i].focus && btns[i].focus();
        btns[i].click();
        acted = true;
        break;
      }
    }
    if (!acted) route = "arrow-down";
  }
  if (route === "arrow-down") {
    var targetEl = document.elementFromPoint(cx, cy) || document.body;
    var opts = { key: "ArrowDown", code: "ArrowDown", keyCode: 40, which: 40,
      bubbles: true, cancelable: true };
    (targetEl || document).dispatchEvent(new KeyboardEvent("keydown", opts));
    document.dispatchEvent(new KeyboardEvent("keydown", opts));
    document.dispatchEvent(new KeyboardEvent("keyup", opts));
    acted = true;
  } else if (route === "feed-scroll") {
    // The feed scroller: ancestor of the active video that can
    // scroll, else the largest inner scroller, else window.
    var vids = document.querySelectorAll("video");
    var scroller = null;
    for (var j = 0; j < vids.length && !scroller; j++) {
      var el = vids[j].parentElement;
      while (el && el !== document.body) {
        if (el.scrollHeight - el.clientHeight > 80
          && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) { scroller = el; break; }
        el = el.parentElement;
      }
    }
    if (scroller) { scroller.scrollBy(0, scroller.clientHeight); acted = true; }
    else { window.scrollBy(0, innerHeight); acted = true; }
  } else if (route === "wheel") {
    var el2 = document.elementFromPoint(cx, cy) || document.body;
    el2.dispatchEvent(new WheelEvent("wheel",
      { deltaY: Math.round(innerHeight * 0.9), bubbles: true, cancelable: true,
        clientX: cx, clientY: cy }));
    window.scrollBy(0, innerHeight);
    acted = true;
  }
  await wait(900);
  var after = kelikReelsState();
  // Nudge autoplay: a fresh reel that lands paused gets play().
  if (after.found && after.paused && !after.ended) {
    var all = document.querySelectorAll("video");
    for (var m = 0; m < all.length; m++) {
      var rr = all[m].getBoundingClientRect();
      if (Math.abs((rr.left + rr.width / 2) - after.x) < 4
        && Math.abs((rr.top + rr.height / 2) - after.y) < 4) {
        try { await all[m].play(); } catch (e) { /* autoplay policy */ }
        break;
      }
    }
    await wait(300);
    after = kelikReelsState();
  }
  return { ok: acted, route: route, beforeKey: before.key || "",
    afterKey: after.key || "", changed: Boolean(before.key && after.key && before.key !== after.key),
    state: after };
}

/** Play the active video if it is paused (autoplay blocked /
 *  landed paused). Never toggles a playing video off. */
async function kelikReelsPlay() {
  var state = kelikReelsState();
  if (!state.found) return { ok: false, error: "no video", state: state };
  if (!state.paused && !state.ended) return { ok: true, alreadyPlaying: true, state: state };
  var all = document.querySelectorAll("video");
  for (var i = 0; i < all.length; i++) {
    var r = all[i].getBoundingClientRect();
    if (Math.abs((r.left + r.width / 2) - state.x) < 4
      && Math.abs((r.top + r.height / 2) - state.y) < 4) {
      try { await all[i].play(); } catch (e) { /* policy */ }
      break;
    }
  }
  await new Promise(function (res) { setTimeout(res, 350); });
  var after = kelikReelsState();
  return { ok: Boolean(after.found && !after.paused), state: after };
}

function buildReelsStateScript() {
  return "(" + kelikReelsState.toString() + ")()";
}
function buildReelsOpenScript() {
  return "(function(){var kelikReelsState=" + kelikReelsState.toString()
    + ";return (" + kelikReelsOpenFirst.toString() + ")();})()";
}
function buildReelsNextScript(attempt) {
  return "(function(){var kelikReelsState=" + kelikReelsState.toString()
    + ";return (" + kelikReelsNext.toString() + ")(" + Number(attempt || 0) + ");})()";
}
function buildReelsPlayScript() {
  return "(function(){var kelikReelsState=" + kelikReelsState.toString()
    + ";return (" + kelikReelsPlay.toString() + ")();})()";
}

/* ---------------- the watch loop (host side) --------------- */

const sleepSlice = async (ms, isStopped, sleep) => {
  const wait = sleep || ((n) => new Promise((r) => setTimeout(r, n)));
  let left = ms;
  while (left > 0) {
    if (isStopped && isStopped()) return false;
    const slice = Math.min(left, 100);
    await wait(slice);
    left -= slice;
  }
  return !(isStopped && isStopped());
};

/** Did this video finish? ended, reached the end, or looped
 *  back to the start after being near the end. */
function videoEnded(state, prev) {
  if (!state || !state.found) return false;
  if (state.ended) return true;
  const dur = Number(state.duration || 0);
  const t = Number(state.currentTime || 0);
  if (dur > 0 && t >= dur - 0.35) return true;
  if (prev && dur > 0 && prev.key === state.key
    && Number(prev.currentTime || 0) >= dur - 1.6
    && t < Number(prev.currentTime || 0) - 1) return true;
  return false;
}

/**
 * Run until Stop. deps:
 *  getState()  -> reels state (page)
 *  openFeed()  -> grid->feed click result
 *  next(attempt) -> advance result {changed,state,route}
 *  play()      -> unpause result
 *  isStopped() -> per-task Stop
 *  sleep/now/pollMs/maxVideos/maxMs for tests and safety.
 * Returns {ok, stopped, watched, advanced, message, verification}.
 * ok is true only when at least one video was really watched and
 * the loop ended because the user stopped it (or a test cap).
 */
async function runReelsWatchLoop(deps = {}) {
  const isStopped = typeof deps.isStopped === "function" ? deps.isStopped : () => false;
  const pollMs = deps.pollMs ?? 400;
  const maxVideos = deps.maxVideos ?? Infinity;
  const startedAt = Date.now();
  const maxMs = deps.maxMs ?? Infinity;
  let watched = 0;
  let advanced = 0;
  let openTries = 0;
  let pausedPolls = 0;
  let prev = null;
  let currentKey = "";
  const routes = [];

  const stoppedResult = () => ({
    ok: watched > 0, stopped: true, cancelled: true, noRetry: true,
    watched, advanced,
    message: watched > 0
      ? `Stopped — I showed ${watched} reel${watched === 1 ? "" : "s"} and scrolled to the next each time one ended.`
      : "Stopped — no reel had finished yet, so nothing was scrolled.",
    verification: { verified: watched > 0,
      evidence: `reels watch loop stopped by user after ${watched} watched, ${advanced} verified advances (${routes.join(", ") || "none"})` },
  });

  for (;;) {
    if (isStopped()) return stoppedResult();
    if (Date.now() - startedAt > maxMs || watched >= maxVideos) {
      return { ok: watched > 0, stopped: false, noRetry: true, watched, advanced,
        message: `I showed ${watched} reel${watched === 1 ? "" : "s"}, scrolling to the next each time one ended. Press Stop any time to end it sooner.`,
        verification: { verified: watched > 0,
          evidence: `reels watch loop cap reached: ${watched} watched, ${advanced} verified advances (${routes.join(", ") || "none"})` } };
    }
    let state = null;
    try { state = await deps.getState(); } catch { state = null; }
    if (isStopped()) return stoppedResult();

    if (!state || !state.found || state.grid) {
      if (openTries >= 3) {
        return { ok: false, noRetry: true, watched, advanced,
          message: state && state.grid
            ? "I can see the video grid, but opening a reel from it did not work, so I am not claiming the reels are showing. Open one video yourself, then ask again."
            : "I could not find a playing reel on this page, so nothing was scrolled. Open TikTok or a reel first, then ask again.",
          verification: { verified: false,
            evidence: `no watchable feed video after ${openTries} open attempts (found=${Boolean(state && state.found)} grid=${Boolean(state && state.grid)} url=${(state && state.url) || ""})` } };
      }
      openTries += 1;
      try { await deps.openFeed(); } catch { /* re-read state next poll */ }
      if (!(await sleepSlice(900, isStopped, deps.sleep))) return stoppedResult();
      prev = null;
      continue;
    }
    openTries = 0;
    if (state.key !== currentKey) { currentKey = state.key; pausedPolls = 0; }

    if (videoEnded(state, prev)) {
      // Advance with varied routes until a different video is
      // verified playing — never claim a scroll on hope.
      let moved = null;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (isStopped()) return stoppedResult();
        let r = null;
        try { r = await deps.next(attempt); } catch { r = null; }
        if (r && r.route) routes.push(r.route);
        const after = r && r.state;
        if (after && after.found && after.key && after.key !== state.key) { moved = after; break; }
        // Same key but restarted from 0 after our scroll on a
        // single-video page: not a new reel — keep trying routes.
        if (!(await sleepSlice(500, isStopped, deps.sleep))) return stoppedResult();
        let check = null;
        try { check = await deps.getState(); } catch { check = null; }
        if (check && check.found && check.key && check.key !== state.key) { moved = check; break; }
      }
      if (!moved) {
        return { ok: false, noRetry: true, watched, advanced,
          message: `The reel ended but scrolling to the next one did not change the video, so I stopped instead of pretending. I had shown ${watched + 1} reel${watched === 0 ? "" : "s"}.`,
          verification: { verified: false,
            evidence: `advance unverified after 4 routes (${routes.join(", ")}); same video key stayed` } };
      }
      watched += 1;
      advanced += 1;
      currentKey = moved.key;
      prev = moved;
      pausedPolls = 0;
      if (typeof deps.onProgress === "function") {
        try { deps.onProgress({ watched, advanced, state: moved }); } catch {}
      }
      continue;
    }

    if (state.paused && !state.ended) {
      pausedPolls += 1;
      if (pausedPolls >= 3 && typeof deps.play === "function") {
        pausedPolls = 0;
        try { await deps.play(); } catch { /* next polls re-check */ }
        if (isStopped()) return stoppedResult();
      }
    } else {
      pausedPolls = 0;
    }
    prev = state;
    if (!(await sleepSlice(pollMs, isStopped, deps.sleep))) return stoppedResult();
  }
}

module.exports = {
  REELS_SITES, reelsSiteFromRequest, isReelsWatchRequest,
  kelikReelsState, kelikReelsOpenFirst, kelikReelsNext, kelikReelsPlay,
  buildReelsStateScript, buildReelsOpenScript, buildReelsNextScript,
  buildReelsPlayScript, videoEnded, runReelsWatchLoop,
};
