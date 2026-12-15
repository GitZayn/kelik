"use strict";
/**
 * Kelik content script: runs in the user's Chrome tab.
 * Only acts on commands relayed from the paired Kelik app on
 * this computer (via the extension background worker). Shows a
 * visible cursor that glides to the target before clicking.
 * Never types into password / OTP / card fields — that is
 * always the user's own step. Reads page structure (links,
 * buttons, form fields, visible text) for Kelik; nothing is
 * sent anywhere except back to the local Kelik app.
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

  function readPage() {
    const pick = (sel, limit) => [...document.querySelectorAll(sel)]
      .filter(visible).slice(0, limit)
      .map((el) => ({ label: labelOf(el), tag: el.tagName.toLowerCase() }))
      .filter((x) => x.label);
    const fields = [...document.querySelectorAll("input, textarea, select")]
      .filter(visible).slice(0, 40)
      .map((el) => ({
        label: labelOf(el) || norm(el.type),
        type: (el.getAttribute("type") || el.tagName).toLowerCase(),
        // Never report values of secret fields; others only as length.
        valueLength: el.type === "password" ? undefined : String(el.value || "").length,
      }));
    return {
      url: location.href,
      title: document.title,
      fingerprint: fingerprint(),
      scrollY: Math.round(window.scrollY),
      links: pick("a[href]", 60),
      buttons: pick("button, [role='button'], input[type='submit'], input[type='button']", 60),
      fields,
      text: norm(document.body ? document.body.innerText : "").slice(0, 3000),
    };
  }

  // Visible cursor overlay: 34px, labelled, glides like a hand.
  let cursorEl = null;
  let cursorPos = { x: 60, y: Math.max(60, window.innerHeight - 80) };
  function ensureCursor() {
    if (cursorEl && document.documentElement.contains(cursorEl)) return cursorEl;
    cursorEl = document.createElement("div");
    cursorEl.id = "kelik-cursor";
    cursorEl.setAttribute("aria-hidden", "true");
    cursorEl.style.cssText = [
      "position:fixed", "z-index:2147483647", "pointer-events:none",
      "width:34px", "height:34px", "left:0", "top:0",
      "transition:none", "will-change:transform",
      `transform:translate(${cursorPos.x}px,${cursorPos.y}px)`,
    ].join(";");
    cursorEl.innerHTML =
      '<svg width="34" height="34" viewBox="0 0 24 24" fill="#22c55e" stroke="#052e16" stroke-width="1.4">' +
      '<path d="M4 2 L20 12 L12.5 13.5 L16 21 L13 22.5 L9.5 14.5 L4 19 Z"/></svg>' +
      '<span id="kelik-cursor-label" style="position:absolute;left:30px;top:22px;background:#052e16;color:#fff;' +
      'font:600 12px system-ui,sans-serif;padding:3px 8px;border-radius:999px;white-space:nowrap"></span>';
    document.documentElement.appendChild(cursorEl);
    return cursorEl;
  }

  function glideTo(x, y, label) {
    return new Promise((resolve) => {
      const el = ensureCursor();
      const tag = el.querySelector("#kelik-cursor-label");
      if (tag) tag.textContent = label ? `Kelik: ${label}` : "Kelik";
      const from = { ...cursorPos };
      const start = performance.now();
      const duration = 1100;
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        cursorPos = { x: from.x + (x - from.x) * ease, y: from.y + (y - from.y) * ease };
        el.style.transform = `translate(${cursorPos.x}px,${cursorPos.y}px)`;
        if (t < 1) requestAnimationFrame(step);
        else setTimeout(resolve, 250); // brief pause on target, then click
      };
      requestAnimationFrame(step);
    });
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
    const aliases = {
      "sign in": ["sign in", "log in", "login"],
      "log in": ["log in", "sign in", "login"],
      youtube: ["youtube", "youtube home"],
    };
    const wants = aliases[want] || [want];
    const els = [...document.querySelectorAll(
      "a[href], button, [role='button'], [role='link'], [role='menuitem'], [role='tab'], " +
      "input[type='submit'], input[type='button'], summary, [onclick], " +
      "yt-button-shape, yt-subscribe-button-view-model, ytd-button-renderer, " +
      "ytd-subscribe-button-renderer, tp-yt-paper-button, yt-icon-button, ytd-logo, [aria-label], [title]",
    )].filter(visible);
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
      const r = el.getBoundingClientRect();
      if (score >= 0 && r.width > innerWidth * 0.6 && r.height > 120) score -= 25;
      if (score > bestScore) { bestScore = score; best = el; }
    }
    if (!best || bestScore < 55) return null;
    const inner = best.querySelector && best.querySelector("button, a[href], [role='button']");
    return inner && visible(inner) ? inner : best;
  }

  const isSecretField = (el) => {
    const type = (el.getAttribute("type") || "").toLowerCase();
    const hints = norm(`${el.name || ""} ${el.id || ""} ${el.getAttribute("autocomplete") || ""} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("placeholder") || ""}`);
    return type === "password" ||
      /\b(otp|one[- ]?time|verification code|card number|cvv|cvc|pin)\b/.test(hints) ||
      /cc-number|cc-csc|one-time-code/.test(hints);
  };

  async function handle(cmd) {
    switch (cmd.type) {
      case "read-page":
        return { ok: true, page: readPage() };
      case "click": {
        let el = findByLabel(cmd.label);
        for (let attempt = 0; !el && attempt < 3; attempt += 1) {
          if (attempt === 0) window.scrollTo(0, 0);
          else window.scrollBy(0, Math.round(innerHeight * 0.8));
          await new Promise((r) => setTimeout(r, 400));
          el = findByLabel(cmd.label);
        }
        if (!el) return { ok: false, error: `I could not find "${cmd.label}" on this page. Nothing was clicked.` };
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        await new Promise((r) => setTimeout(r, 350));
        const rect = el.getBoundingClientRect();
        const beforeFp = fingerprint();
        await glideTo(rect.left + rect.width / 2 - 4, rect.top + rect.height / 2 - 4, `click ${cmd.label}`);
        el.focus && el.focus();
        el.click();
        // Reply fast: a navigating click destroys this script, and
        // the bridge verifies the change with its own snapshot.
        await new Promise((r) => setTimeout(r, 60));
        return { ok: true, clicked: labelOf(el), stateChanged: fingerprint() !== beforeFp };
      }
      case "type": {
        const fields = [...document.querySelectorAll("input, textarea")].filter(visible);
        const want = norm(cmd.field || "");
        const el = (want && fields.find((f) => labelOf(f).includes(want)))
          || fields.find((f) => !isSecretField(f) && ["text", "search", "email", "tel", "url", ""].includes((f.getAttribute("type") || "").toLowerCase()))
          || document.activeElement;
        if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return { ok: false, error: "I could not find a text field on this page. Nothing was typed." };
        if (isSecretField(el)) return { ok: false, secret: true, error: "That is a password or code field, so Kelik never types there. Please type it yourself — Kelik waits." };
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        const rect = el.getBoundingClientRect();
        await glideTo(rect.left + 12, rect.top + rect.height / 2 - 4, "type here");
        el.focus();
        const setter = Object.getOwnPropertyDescriptor(
          el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value");
        if (setter && setter.set) setter.set.call(el, String(cmd.text || ""));
        else el.value = String(cmd.text || "");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        if (cmd.submit) {
          el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
          if (el.form && el.form.requestSubmit) el.form.requestSubmit();
        }
        return { ok: true, fieldLabel: labelOf(el) || "the field", valueMatches: el.value === String(cmd.text || "") };
      }
      case "scroll": {
        const before = window.scrollY;
        window.scrollBy({ top: (cmd.direction === "up" ? -1 : 1) * Math.round(window.innerHeight * 0.8), behavior: "smooth" });
        await new Promise((r) => setTimeout(r, 650));
        return { ok: true, scrollYBefore: Math.round(before), scrollYAfter: Math.round(window.scrollY) };
      }
      case "cursor-test": {
        await glideTo(Math.round(window.innerWidth / 2), Math.round(window.innerHeight / 2), "mouse test");
        return { ok: true, cursor: { ...cursorPos, visible: true } };
      }
      default:
        return { ok: false, error: `Unknown Kelik command: ${cmd.type}` };
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.kelikCommand !== true) return false;
    handle(msg.command || {})
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
    return true; // async response
  });
})();
