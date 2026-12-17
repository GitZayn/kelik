"use strict";
/**
 * Words of Wonders desktop adapter helpers (Zain 2026-12-17:
 * "Kelik khele apny browser main ya chrome main apny cursor
 * k sath" — fixture/Muse-browser play does not count).
 *
 * The real game is canvas: DOM detection alone cannot read the
 * letter wheel. Kelik screenshots its OWN browser guest (or the
 * paired Chrome tab), asks its vision route for the wheel
 * letters + centres, crossword progress and any Play/cookie
 * control, then drags with Kelik's visible cursor. Everything
 * here is pure parsing/validation so it is unit-testable; the
 * shell (main.cjs / extension-bridge.cjs) owns screenshot,
 * vision call and real mouse input. Low confidence = no drag.
 */

// Kept under 500 chars: the Kelik Accounts vision route
// truncates longer questions.
const VISION_QUESTION =
  "Letter-wheel crossword game screenshot. Reply ONLY JSON: " +
  '{"letters":[{"ch":"w","x":0.5,"y":0.72}],"confidence":0,"filledCells":0,"totalCells":0,' +
  '"slots":[{"len":3,"pattern":"w__"}],"acceptedWords":[],"levelComplete":false,' +
  '"playButton":null,"cookieReject":null,"blocker":""} ' +
  "letters=wheel only, centre x/y 0..1, [] if none. confidence honest. " +
  "playButton=Play/Continue-as-guest centre or null, never Login/hint/gem/ad. cookieReject=Reject centre or null. blocker=ad/error or empty.";

function clamp01(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null;
}

/** Extract the first JSON object from a vision reply. */
function extractJson(text) {
  const s = String(text || "");
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

/**
 * Validate/normalise a vision reply into a game state in page
 * CSS pixels. Returns null-state fields (letters: []) when the
 * wheel cannot be trusted: fewer than 3 letters, confidence
 * below the gate, duplicate centres, or letters that do not sit
 * on a ring (crossword cells mistaken for the wheel).
 */
function parseVisionState(text, width, height, opts = {}) {
  const minConfidence = opts.minConfidence ?? 0.75;
  const raw = extractJson(text);
  const empty = { letters: [], confidence: 0, filledCells: 0, totalCells: 0,
    slots: [], acceptedWords: [], level: null, levelComplete: false,
    playButton: null, cookieReject: null, blocker: "", source: "vision" };
  if (!raw || typeof raw !== "object") return empty;
  const point = (p) => {
    if (!p || typeof p !== "object") return null;
    const x = clamp01(p.x), y = clamp01(p.y);
    if (x === null || y === null) return null;
    return { x: Math.round(x * width), y: Math.round(y * height) };
  };
  const confidence = clamp01(raw.confidence) ?? 0;
  let letters = (Array.isArray(raw.letters) ? raw.letters : [])
    .map((l) => {
      const ch = String((l && l.ch) || "").toLowerCase();
      const p = point(l);
      return /^[a-z]$/.test(ch) && p ? { ch, ...p } : null;
    })
    .filter(Boolean)
    .slice(0, 9);
  // Duplicate centres = the model guessed; drop the wheel.
  const seen = new Set();
  for (const l of letters) {
    const key = `${Math.round(l.x / 12)},${Math.round(l.y / 12)}`;
    if (seen.has(key)) { letters = []; break; }
    seen.add(key);
  }
  // Ring check: wheel letters sit at a similar distance from
  // their centroid. Rows of crossword cells do not.
  if (letters.length >= 3) {
    const cx = letters.reduce((a, l) => a + l.x, 0) / letters.length;
    const cy = letters.reduce((a, l) => a + l.y, 0) / letters.length;
    const radii = letters.map((l) => Math.hypot(l.x - cx, l.y - cy));
    const mean = radii.reduce((a, r) => a + r, 0) / radii.length;
    const cv = mean > 24
      ? Math.sqrt(radii.reduce((a, r) => a + (r - mean) ** 2, 0) / radii.length) / mean
      : 1;
    if (mean <= 24 || cv > 0.45) letters = [];
  }
  if (letters.length < 3 || confidence < minConfidence) letters = [];
  const slots = (Array.isArray(raw.slots) ? raw.slots : [])
    .map((s) => {
      const len = Math.round(Number(s && s.len) || 0);
      if (len < 3 || len > 12) return null;
      const pattern = typeof (s && s.pattern) === "string"
        && s.pattern.length === len && /^[a-z_?.]+$/i.test(s.pattern)
        ? s.pattern.toLowerCase() : null;
      return { len, pattern };
    })
    .filter(Boolean)
    .slice(0, 24);
  return {
    letters,
    confidence,
    filledCells: Math.max(0, Math.round(Number(raw.filledCells) || 0)),
    totalCells: Math.max(0, Math.round(Number(raw.totalCells) || 0)),
    slots,
    acceptedWords: (Array.isArray(raw.acceptedWords) ? raw.acceptedWords : [])
      .map((w) => String(w).toLowerCase().replace(/[^a-z]/g, ""))
      .filter((w) => w.length >= 3).slice(0, 40),
    level: raw.level == null ? null : String(raw.level).slice(0, 40),
    levelComplete: raw.levelComplete === true,
    playButton: point(raw.playButton),
    cookieReject: point(raw.cookieReject),
    blocker: String(raw.blocker || "").slice(0, 160),
    source: "vision",
  };
}

/**
 * Page script: reject-only cookie handling. Clicks a visible
 * Reject/Decline/Only-necessary control; NEVER Accept, never
 * ads/hints/gems. Runs in Kelik Browser guest and (via the
 * extension content script equivalent) in Chrome.
 */
const COOKIE_REJECT_SCRIPT = `(() => {
  const els = [...document.querySelectorAll("button,a,[role='button'],input[type='button']")];
  const bad = /accept|agree|allow all|got it|hint|gem|shop|buy|watch ad/i;
  const good = /^(reject|decline|refuse|only necessary|necessary only|essential only|reject all|decline all|no thanks)$/i;
  for (const el of els) {
    const t = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim();
    if (!good.test(t) || bad.test(t)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 14 || r.bottom < 0 || r.top > innerHeight) continue;
    el.click();
    return { rejected: true, label: t.slice(0, 60) };
  }
  return { rejected: false };
})()`;

/** Interpolate a drag into small mouse steps (visible glide). */
function interpolatePath(points, stepPx = 28) {
  if (!Array.isArray(points) || !points.length) return [];
  const out = [{ x: points[0].x, y: points[0].y, ch: points[0].ch || null }];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / stepPx));
    for (let s = 1; s <= steps; s++) {
      out.push({ x: Math.round(a.x + (b.x - a.x) * (s / steps)),
        y: Math.round(a.y + (b.y - a.y) * (s / steps)),
        ch: s === steps ? (b.ch || null) : null });
    }
  }
  return out;
}

/** Proxy rules from environment (sandbox egress proxy etc.). */
function proxyFromEnv(env = {}) {
  const raw = env.https_proxy || env.HTTPS_PROXY || env.http_proxy
    || env.HTTP_PROXY || env.all_proxy || env.ALL_PROXY || "";
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
    const auth = u.username
      ? `${decodeURIComponent(u.username)}${u.password ? ":" + decodeURIComponent(u.password) : ""}@`
      : "";
    return { proxyRules: `${u.protocol}//${auth}${u.host}`,
      proxyBypassRules: "localhost,127.0.0.1,::1" };
  } catch { return null; }
}

module.exports = { VISION_QUESTION, parseVisionState, extractJson,
  COOKIE_REJECT_SCRIPT, interpolatePath, proxyFromEnv };
