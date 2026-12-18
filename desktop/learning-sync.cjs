"use strict";
/* Opt-in learning sync (OFF by default).
   Zain's question: will Kelik itself keep taking training data
   online, or must he give it? Answer built here: only if he
   turns this ON and is logged in (Kelik account token), then
   TEXT-ONLY lesson labels/actions/speech/corrections queue
   locally and upload automatically when online to the existing
   Kelik accounts learning endpoint (POST /learning/signals,
   consent-gated server-side too). Raw video/frames/audio are
   NEVER queued or sent. Passwords/PII are masked/dropped here
   and re-checked on the server. If upload fails (offline, not
   logged in, endpoint error) items stay pending with the
   reason shown — never faked as uploaded. Manual export stays. */
const crypto = require("node:crypto");

const LEARNING_BASE = "https://kelik-accounts.pages.dev";
const SENSITIVE = [
  /[\w.+-]+@[\w-]+\.[\w.]+/g,                 // email
  /https?:\/\/\S+|www\.\S+/gi,                 // urls
  /\b(password|passwd|otp|pin code|api[_ -]?key|secret|token|credit card|card number|cvv|bank account|iban)\b[:=]?\s*\S*/gi,
  /(?:\d[\s-]?){7,}\d/g,                       // long digit runs (phone/card)
  /[A-Za-z0-9+/]{40,}={0,2}/g,                 // base64-ish blobs
];
function maskText(raw) {
  let t = String(raw || "").replace(/\s+/g, " ").trim();
  for (const re of SENSITIVE) t = t.replace(re, "[hidden]");
  return t.slice(0, 160);
}
/* Server cleanSignalText rules: 3..160 chars, <=20 words, no
   sensitive patterns. Pre-validate so a batch is all-or-nothing. */
function validSignalText(t) {
  return t.length >= 3 && t.split(" ").length <= 20 &&
    !/[\w.+-]+@[\w-]+\.[\w.]+/.test(t) && !/https?:\/\/|www\./i.test(t) &&
    !/\b(password|passwd|otp|pin code|api[_ -]?key|secret|token|credit card|card number|cvv|bank account|iban)\b/i.test(t) &&
    !/(?:\d[\s-]?){7,}\d/.test(t);
}
function dedupeHash(kind, text, intent) {
  return crypto.createHash("sha256")
    .update(`${kind}|${text.toLowerCase()}|${intent}`).digest("hex").slice(0, 24);
}

/* Lesson timeline -> queue items (text only). Robot lessons and
   Watch & Learn lessons share the shape {title, timeline[]}. */
function queueItemsForLesson(lesson, source) {
  const items = [];
  for (const e of (lesson && lesson.timeline) || []) {
    const action = String(e.action || "").trim();
    const speech = maskText(e.speech || "");
    const corrected = /correction/i.test(String(e.source || ""));
    let text = maskText(`robot lesson ${action}${speech ? ": " + speech : ""}`);
    if (source === "watch") {
      text = maskText(`watch lesson ${action}${speech ? ": " + speech : ""}`);
    }
    if (!action || action === "unknown") continue;
    if (text.split(" ").length > 20) text = text.split(" ").slice(0, 20).join(" ");
    if (!validSignalText(text)) continue;
    const kind = corrected ? "correction" : "outcome";
    items.push({
      id: dedupeHash(kind, text, "unknown_noise"),
      kind, text,
      meant: corrected ? maskText(action) : "",
      intent: "unknown_noise",
      ok: true,
      source: source || "robot",
      queuedAt: new Date().toISOString(),
    });
  }
  return items;
}

function defaultSyncState() {
  return { enabled: false, paused: false, queue: [], uploaded: 0,
           lastSyncAt: null, lastError: "" };
}

/* Add items, deduped against queue + already-uploaded hashes. */
function enqueue(sync, items) {
  const seen = new Set([...(sync.queue || []).map((q) => q.id),
                        ...(sync.uploadedHashes || [])]);
  let added = 0;
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id); sync.queue.push(it); added++;
  }
  sync.queue = sync.queue.slice(-500);
  return added;
}

/**
 * Try to upload the queue. fetchImpl injected for tests.
 * Returns {status, uploaded, pending, error} and mutates sync.
 * Never removes items unless the server accepted them.
 */
async function flushQueue(sync, token, fetchImpl) {
  const doFetch = fetchImpl || fetch;
  if (!sync.enabled) return { status: "off", uploaded: 0, pending: sync.queue.length };
  if (sync.paused) return { status: "paused", uploaded: 0, pending: sync.queue.length };
  if (!sync.queue.length) return { status: "empty", uploaded: 0, pending: 0 };
  if (!token) {
    sync.lastError = "Kelik account token nahi hai — login/token do, tabhi upload hoga. Data pending hai, gaya nahi.";
    return { status: "no-login", uploaded: 0, pending: sync.queue.length, error: sync.lastError };
  }
  const headers = { "content-type": "application/json",
                    authorization: "Bearer " + token };
  try {
    const consent = await doFetch(LEARNING_BASE + "/learning/consent", {
      method: "POST", headers, body: JSON.stringify({ robotEnabled: true, consentVersion: 1 }),
    });
    if (!consent.ok) throw new Error("consent HTTP " + consent.status);
    let uploadedNow = 0;
    while (sync.queue.length) {
      const batch = sync.queue.slice(0, 20);
      const res = await doFetch(LEARNING_BASE + "/learning/signals", {
        method: "POST", headers,
        body: JSON.stringify({ signals: batch.map((q) => ({
          kind: q.kind, text: q.text, meant: q.meant || undefined,
          intent: q.intent, ok: true, modelVersion: "kelik-3.20.72",
        })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
      const accepted = Math.min(batch.length, Number(data.accepted) || 0);
      if (!accepted) throw new Error("Server ne koi item accept nahi kiya.");
      sync.uploadedHashes = [...(sync.uploadedHashes || []),
        ...batch.slice(0, accepted).map((q) => q.id)].slice(-1000);
      sync.queue.splice(0, accepted);
      uploadedNow += accepted;
      if (accepted < batch.length) break; // partial: keep rest pending
    }
    sync.uploaded += uploadedNow;
    sync.lastSyncAt = new Date().toISOString();
    sync.lastError = "";
    return { status: "uploaded", uploaded: uploadedNow, pending: sync.queue.length };
  } catch (err) {
    sync.lastError = "Upload nahi hua (" + (err && err.message ? err.message : err) +
      ") — data pending hai, online/login theek hote hi khud jayega.";
    return { status: "pending", uploaded: 0, pending: sync.queue.length, error: sync.lastError };
  }
}

function syncStatus(sync, hasToken) {
  return {
    enabled: !!sync.enabled, paused: !!sync.paused,
    pending: (sync.queue || []).length, uploaded: sync.uploaded || 0,
    lastSyncAt: sync.lastSyncAt || null, lastError: sync.lastError || "",
    hasToken: !!hasToken,
    note: "Sirf text labels/actions/boli hui lines jati hain. Raw video, frames, audio, password kabhi nahi. " +
          "Toggle OFF ho to kuch bhi online nahi jata; manual export hamesha available hai.",
  };
}

async function setRobotConsent(on, token, fetchImpl) {
  if (!token) return false;
  try {
    const r = await (fetchImpl || fetch)(LEARNING_BASE + "/learning/consent", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ robotEnabled: Boolean(on), consentVersion: 1 }),
    });
    return r.ok;
  } catch { return false; }
}

module.exports = { LEARNING_BASE, maskText, validSignalText, queueItemsForLesson,
  defaultSyncState, enqueue, flushQueue, syncStatus, setRobotConsent };
