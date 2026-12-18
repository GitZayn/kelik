/**
 * Kelik Accounts — central login on Cloudflare Workers + D1
 * (free tier / startup credits). Passwords are PBKDF2-SHA256
 * hashed (100k iterations, per-user salt) — Workers has no
 * scrypt; plaintext is never stored or logged. Sessions are
 * random tokens, stored hashed, revocable. No user data
 * beyond account basics is collected.
 *
 * Central learning dataset (0002_learning.sql): with explicit
 * consent, correction/outcome signals. Chat learning
 * (0007_pending_chats.sql) is a SEPARATE opt-in, off by
 * default: masked chat rows wait in pending_chats for the
 * Thursday training run, then are deleted (hard TTL 14
 * days). Secrets are masked server-side; images/camera
 * payloads are rejected, never stored. The trainer reads
 * with an admin token, retrains Mini, and publishes a
 * better model artifact to R2 only when it beats the
 * shipped model (gate enforced here too).
 */
const enc = new TextEncoder();
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return { hash: b64(bits), salt: b64(salt) };
}
export async function sha256(text) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(text))); }
function timingSafe(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "content-type,authorization" };
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
const cleanEmail = (e) => String(e || "").trim().toLowerCase();
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

// SECURITY 2026-12-18: the /verify auth bypass could have issued
// sessions to anyone who knew an email. Every session created
// before this fix is revoked: new sessions carry created_at,
// legacy rows (created_at NULL) are deleted on first use and
// never authenticate. Users simply log in again.
const sessionRevocationReady = new WeakSet();
async function ensureSessionRevocation(env) {
  if (sessionRevocationReady.has(env.DB)) return;
  try { await env.DB.prepare("ALTER TABLE sessions ADD COLUMN created_at TEXT").run(); } catch { /* already there */ }
  await env.DB.prepare("DELETE FROM sessions WHERE created_at IS NULL").run();
  sessionRevocationReady.add(env.DB);
}
async function newSession(env, userId) {
  await ensureSessionRevocation(env);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), userId, expires, now.toISOString()).run();
  return token;
}
async function sessionUser(env, req) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  await ensureSessionRevocation(env);
  const row = await env.DB.prepare(
    "SELECT u.id, u.email, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND s.created_at IS NOT NULL"
  ).bind(await sha256(token), new Date().toISOString()).first();
  return row ? { id: row.id, email: row.email, displayName: row.display_name, token } : null;
}


const LEARNING_INTENTS = new Set(["add_booking","add_form","add_page","add_shop","backup_restore","change_design","check_status","close_app","conversation_chat","create_website","delete_file","fix_problem","greeting_help","install_app","keyboard_type","mouse_control","network_devices","open_and_type","open_app","open_browser","open_website","permissions","play_music","publish_site","read_file","run_command","search_web","seo_help","settings","stop_listening","take_screenshot","test_microphone","test_mouse","unknown_noise","write_file"]);
const SENSITIVE_SIGNAL = [/[\w.+-]+@[\w-]+\.[\w.]+/, /https?:\/\/|www\./i,
  /\b(password|passwd|otp|pin code|api[_ -]?key|secret|token|credit card|card number|cvv|bank account|iban)\b/i,
  /(?:\d[\s-]?){7,}\d/];
function cleanSignalText(raw) {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
  if (text.length < 3 || text.split(" ").length > 20) return null;
  if (SENSITIVE_SIGNAL.some((re) => re.test(text))) return null;
  return text;
}
function isAdmin(env, req) {
  const expected = String(env.LEARNING_ADMIN_TOKEN || "");
  const auth = req.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  return expected.length >= 16 && timingSafe(given, expected);
}
// ---- Pending chat learning (0007_pending_chats.sql) ----
// Separate opt-in consent, OFF by default (no row = off);
// signals consent never expands to chats. Client masks
// first; the server re-masks here (defence in depth) and
// never logs chat text. Rows are deleted after the
// Thursday export/train run, or at delete_after (created
// + 14 days) whichever comes first — purge runs on every
// learning endpoint so a failed Thursday run cannot keep
// raw rows past the TTL.
export const PENDING_CHAT_TTL_DAYS = 14;
const PENDING_CHAT_MAX_ROWS = 50;      // per request
const PENDING_CHAT_MAX_TEXT = 1000;    // masked chars kept
const PENDING_CHAT_MAX_RAW = 8000;     // raw chars per row
const PENDING_CHAT_MAX_PENDING = 2000; // rows waiting / user
const PENDING_CHAT_MAX_PER_DAY = 500;  // rows accepted / user / day
const CHAT_OUTCOMES = new Set(["ok", "corrected", "failed", "unknown"]);

/** Mask secrets/PII in chat text before storage. Small
 * numbers (prices, 232cr, 2+2) survive; anything that
 * looks like a password/OTP/card/email/phone/token does
 * not. Placeholders stay labelled for training. */
export function maskChatText(raw) {
  let t = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return "";
  t = t.replace(/data:[^\s]+/gi, "[masked]");
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]");
  t = t.replace(/https?:\/\/[^\s"']+/gi, "[url]")
       .replace(/\bwww\.[^\s"']+/gi, "[url]");
  t = t.replace(/\bBearer\s+[A-Za-z0-9._-]+/gi, "Bearer [token]");
  t = t.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, "[token]");
  t = t.replace(/\b(?:sk|pk|ghp|gsk|xai|AKIA)[-_][A-Za-z0-9_-]{8,}\b/g, "[key]");
  // Labelled secrets: "password is X", "otp: 123456",
  // "mera password X hai". Value never survives.
  t = t.replace(/\b(password|passwd|passcode|otp|api[_ -]?key|secret|access[_ -]?token|auth[_ -]?token|cvv|cvc|verification code|security code)\b\s*(?:is|hai|:|=|-)\s*[^.!?\n,;]+/gi,
    "$1 [masked]");
  t = t.replace(/\b(password|passwd|passcode|otp|api[_ -]?key|secret|access[_ -]?token|auth[_ -]?token|cvv|cvc|verification code|security code)\b\s+(\S+)/gi,
    "$1 [masked]");
  t = t.replace(/\bpin(?:\s*code)?\b(\s*(?:is|hai|:|=|-)\s*|\s+)(\d{3,}\S*)/gi, "pin [masked]");
  t = t.replace(/\btoken\b\s*[:=]\s*\S+/gi, "token [masked]");
  t = t.replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g, "[iban]");
  t = t.replace(/\b\d{5}-\d{7}-\d\b/g, "[id]"); // CNIC-style id
  t = t.replace(/\b(?:\d[ -]?){12,18}\d\b/g, "[card]"); // 13-19 digits
  t = t.replace(/\+\d[\d\s-]{6,}\d/g, "[phone]");
  t = t.replace(/\b0\d[\d\s-]{8,}\d\b/g, "[phone]");
  t = t.replace(/(?:\d[\s-]?){6,}\d/g, "[number]"); // OTP/account/long runs
  t = t.replace(/\b[A-Fa-f0-9]{32,}\b/g, "[token]");
  t = t.replace(/\b[A-Za-z0-9+/]{40,}={0,2}\b/g, "[token]");
  return t.slice(0, PENDING_CHAT_MAX_TEXT).trim();
}
/** Image/camera/audio/base64 payload anywhere in a value:
 * such turns are rejected, never stored or masked-in. */
export function hasMediaPayload(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 4) return false;
  for (const [key, v] of Object.entries(value)) {
    if (/image|base64|photo|camera|screenshot|attachment|audio|video/i.test(key)
        && v !== null && v !== undefined && v !== "" && v !== false) return true;
    if (v && typeof v === "object" && hasMediaPayload(v, depth + 1)) return true;
  }
  return false;
}
const hasBase64Blob = (text) =>
  /data:(?:image|audio|video)\//i.test(text)
  || /[A-Za-z0-9+/]{120,}={0,2}/.test(text);
const pendingTablesReadyFor = new WeakSet();
async function ensurePendingChatTables(env) {
  if (pendingTablesReadyFor.has(env.DB)) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS pending_chat_consent (user_id TEXT PRIMARY KEY REFERENCES users(id), enabled INTEGER NOT NULL DEFAULT 0, consent_version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)").run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS pending_chats (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), masked_text TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('user','assistant')), intent TEXT NOT NULL DEFAULT 'unknown_noise', outcome TEXT NOT NULL DEFAULT '' CHECK (outcome IN ('','ok','corrected','failed','unknown')), created_at TEXT NOT NULL, delete_after TEXT NOT NULL)").run();
  await env.DB.prepare(
    "CREATE INDEX IF NOT EXISTS idx_pending_chats_delete_after ON pending_chats(delete_after)").run();
  await env.DB.prepare(
    "CREATE INDEX IF NOT EXISTS idx_pending_chats_user_created ON pending_chats(user_id, created_at)").run();
  await env.DB.prepare(
    "CREATE INDEX IF NOT EXISTS idx_pending_chats_created ON pending_chats(created_at)").run();
  // Robot-lesson sync is its OWN opt-in, separate from signals
  // and chats: turning one on/off never touches the others.
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS robot_learning_consent (user_id TEXT PRIMARY KEY REFERENCES users(id), enabled INTEGER NOT NULL DEFAULT 0, consent_version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)").run();
  pendingTablesReadyFor.add(env.DB);
}
async function purgeExpiredPendingChats(env) {
  const r = await env.DB.prepare(
    "DELETE FROM pending_chats WHERE delete_after <= ?")
    .bind(new Date().toISOString()).run();
  return (r && r.meta && r.meta.changes) || 0;
}
async function robotLearningEnabled(env, userId) {
  try {
    const row = await env.DB.prepare(
      "SELECT enabled FROM robot_learning_consent WHERE user_id = ?")
      .bind(userId).first();
    return Boolean(row && row.enabled);
  } catch { return false; }
}
async function chatLearningEnabled(env, userId) {
  const row = await env.DB.prepare(
    "SELECT enabled FROM pending_chat_consent WHERE user_id = ?")
    .bind(userId).first();
  return Boolean(row && row.enabled);
}
function shipGate(candidate, baseline) {
  if (!candidate || !baseline) return "Missing metrics.";
  if (candidate.centralHeldoutAccuracy == null || baseline.centralHeldoutAccuracy == null)
    return "No held-out central evaluation.";
  if (!(candidate.centralHeldoutAccuracy > baseline.centralHeldoutAccuracy))
    return "Candidate does not beat shipped model on held-out central signals.";
  if (candidate.testAccuracy < baseline.testAccuracy - 0.005)
    return "Candidate regresses on mixed test.";
  if (candidate.externalAccuracy != null && baseline.externalAccuracy != null
      && candidate.externalAccuracy < baseline.externalAccuracy - 0.001)
    return "Candidate regresses on external held-out.";
  return null; // ship
}
async function shippedRelease(env) {
  try {
    return await env.DB.prepare(
      "SELECT * FROM model_releases WHERE status = 'shipped' ORDER BY shipped_at DESC LIMIT 1").first();
  } catch { return null; }
}


// ---- Understanding, small to large (Zain: har choti se
// bari baat samjhao, datasets uthao train karo) ----
// Curriculum order, checked BEFORE the model and BEFORE web
// search, so a small clear thing is never swallowed by the
// previous topic: 1) maths, 2) abbreviations/entities with
// conversation context, 3) corrections, 4) ambiguous names,
// 5) context follow-ups, 6) current/knowledge web search,
// 7) model, 8) free fallback. "2+2" after a 232cr search
// answered PSL(2,q) from Wikipedia, "what is psl" answered
// a US political party, and "Pakistan super league" got a
// generic "Got it" — all three were context failures.
const WORD_NUMBERS = { zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16, seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50, sixty:60, seventy:70, eighty:80, ninety:90, hundred:100, thousand:1000,
  sifar:0, ek:1, do:2, teen:3, char:4, chaar:4, panch:5, paanch:5, chhe:6, chhay:6, saat:7, aath:8, nau:9, dus:10, das:10, gyarah:11, barah:12, terah:13, chaudah:14, pandrah:15, solah:16, satrah:17, atharah:18, unnees:19, bees:20, tees:30, chalees:40, pachaas:50, saath:60, sattar:70, assi:80, nabbe:90, sau:100, hazaar:1000 };
export function solveMathAnswer(message) {
  let text = String(message || "").trim().toLowerCase()
    .replace(/^(hey |hi )?(kelik[, ]*)?/, "")
    .replace(/^(what is|what's|calculate|solve|kitna hota hai|kitne hote hain|kitna hoga|batao)\s+/, "")
    .replace(/\s+(kitna hota hai|kitne hote hain|kitna hoga|batao)\s*\??$/, "")
    .replace(/\?+$/, "").trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(text)) return null; // a date, not maths
  const pct = /^(\d+(?:\.\d+)?)\s*(?:%|percent|feesad)\s+(?:of|ka|ki)\s+(\d+(?:\.\d+)?)$/.exec(text);
  if (pct) { const r = (+pct[1] / 100) * +pct[2];
    return `${pct[1]}% of ${pct[2]} = ${Number.isInteger(r) ? r : Math.round(r * 10000) / 10000}`; }
  text = text.replace(/\b(plus|jama)\b/g, "+").replace(/\b(minus|tafreeq|kam)\b/g, "-")
    .replace(/\b(times|multiplied by|into|zarb|guna)\b/g, "*")
    .replace(/\b(divided by|over|taqseem)\b/g, "/")
    .replace(/\bx\b(?=\s*\d)/g, "*");
  // Word numbers, English + Roman Urdu: "do jama do" = 2 + 2.
  text = text.replace(/[a-z]+/g, (w) => w in WORD_NUMBERS ? String(WORD_NUMBERS[w]) : w);
  if (!/^[0-9+\-*/(). ]+$/.test(text) || !/[+\-*/]/.test(text) || !/\d/.test(text)) return null;
  // A lone signed number / date-like text is not maths.
  if (!/\d\s*[+\-*/]\s*-?\d/.test(text) && !/\(/.test(text)) return null;
  try {
    const tokens = text.match(/\d+(?:\.\d+)?|[+\-*/()]/g) || [];
    let pos = 0;
    const peek = () => tokens[pos];
    const eat = (t) => { if (t && tokens[pos] !== t) throw new Error("bad"); return tokens[pos++]; };
    const factor = () => {
      if (peek() === "(") { eat("("); const v = expr(); eat(")"); return v; }
      if (peek() === "-") { eat("-"); return -factor(); }
      if (peek() === "+") { eat("+"); return factor(); }
      const n = Number(eat()); if (!Number.isFinite(n)) throw new Error("bad"); return n;
    };
    const term = () => { let v = factor();
      while (peek() === "*" || peek() === "/") { const op = eat(); const r = factor();
        if (op === "/" && r === 0) throw new Error("div0"); v = op === "*" ? v * r : v / r; } return v; };
    const expr = () => { let v = term();
      while (peek() === "+" || peek() === "-") { const op = eat(); const r = term(); v = op === "+" ? v + r : v - r; } return v; };
    const value = expr();
    if (pos !== tokens.length || !Number.isFinite(value)) return null;
    const shown = Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
    return `${text.replace(/\s+/g, " ").trim().replace(/\*/g, "×").replace(/\//g, "÷")} = ${shown}`;
  } catch { return null; }
}
// Known abbreviations/entities, answered from context first.
// PSL in a Pakistan/cricket conversation is the Pakistan
// Super League — never a random same-letters result from
// search. Unknown abbreviations still go to the internet.
const KNOWN_ENTITIES = [
  { abbr: "PSL", name: "Pakistan Super League", urduName: "Pakistan Super League",
    en: "Pakistan's professional Twenty20 cricket league, played between city-based franchise teams.",
    ur: "Pakistan ki professional Twenty20 cricket league hai, sheheron ki franchise teams ke darmiyan kheli jati hai.",
    other: "PSL can also mean the Party for Socialism and Liberation in the United States — if you meant that one, tell me." },
  { abbr: "IPL", name: "Indian Premier League", en: "India's professional Twenty20 cricket league.", ur: "India ki professional Twenty20 cricket league hai." },
  { abbr: "PCB", name: "Pakistan Cricket Board", en: "the governing body of cricket in Pakistan.", ur: "Pakistan mein cricket chalane wala idara hai." },
  { abbr: "ICC", name: "International Cricket Council", en: "the global governing body of cricket.", ur: "cricket ki aalmi governing body hai." },
  { abbr: "BBL", name: "Big Bash League", en: "Australia's professional Twenty20 cricket league.", ur: "Australia ki professional Twenty20 cricket league hai." },
  { abbr: "AI", name: "Artificial Intelligence", en: "computer systems that can learn, reason and generate answers, text or images.", ur: "computer systems jo seekh kar jawab, text ya tasveer bana sakte hain." },
  { abbr: "SEO", name: "Search Engine Optimization", en: "making a website rank higher on Google so more people find it.", ur: "website ko Google par upar lana taake zyada log use dhund saken." },
  { abbr: "URL", name: "Uniform Resource Locator", en: "the address of a page on the internet, like kelik.zee-developers.co.uk.", ur: "internet par kisi page ka address, jaise kelik.zee-developers.co.uk." },
  { abbr: "CPU", name: "Central Processing Unit", en: "the main processor chip inside a computer or phone.", ur: "computer ya phone ke andar ka main processor chip hai." },
  { abbr: "UK", name: "United Kingdom", en: "the country made up of England, Scotland, Wales and Northern Ireland.", ur: "England, Scotland, Wales aur Northern Ireland par mushtamil mulk hai." },
  { abbr: "USA", name: "United States of America", en: "the United States, a country in North America.", ur: "America ka mulk hai, North America mein." },
];
const isUrduText = (t) => /[\u0600-\u06FF]/.test(t) ||
  /\b(kya|kaise|kaisa|hai|hain|mera|meri|tum|aap|shukriya|batao|karna|chahiye|nahi|acha|theek|matlab|wala|wali)\b/i.test(t);
/** Abbreviation / known-entity answer with conversation
 * context, or a correction acknowledgement ("Pakistan super
 * league" after a wrong PSL meaning). Null = not this. */
export function entityAnswer(message, history = []) {
  const raw = String(message || "").trim().replace(/\?+$/, "").trim();
  const low = raw.toLowerCase();
  const urdu = isUrduText(raw);
  const histText = (history || []).map((m) => m.content || "").join(" ").toLowerCase();
  const cricketCtx = /\b(cricket|psl|pakistan|232\s?cr|crore|marsh|kingsmen|wicket|batsman|bowler)\b/.test(histText);
  for (const e of KNOWN_ENTITIES) {
    const abbrLow = e.abbr.toLowerCase();
    const asksAbbr = new RegExp(`^(?:what is|what's|what does|tell me about)?\\s*${abbrLow}(?:\\s+(?:kya hai|ka matlab|matlab|meaning|full form|stands for))?$`).test(low)
      || new RegExp(`^${abbrLow}\\s+(?:kya hai|ka matlab kya hai|ka full form kya hai)$`).test(low);
    const saysName = low === e.name.toLowerCase()
      || low === `${e.name.toLowerCase()} hai`
      || new RegExp(`^(?:nahi[, ]*)?(?:${abbrLow}\\s+ka matlab\\s+)?${e.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s+hai)?$`).test(low);
    if (!asksAbbr && !saysName) continue;
    // Correction: user just told us the right expansion after
    // we (or search) gave a different meaning. Acknowledge it.
    const correcting = saysName && (histText.includes(abbrLow) || /^nahi\b/.test(low) || low.includes("ka matlab"));
    const head = correcting
      ? (urdu ? `Sahi keh rahe ho — yahan ${e.abbr} ka matlab ${e.name} hai. ` : `You're right — here ${e.abbr} means ${e.name}. `)
      : (urdu ? `${e.abbr} ka matlab hai ${e.name}. ` : `${e.abbr} stands for ${e.name}. `);
    let answer = head + (urdu ? e.ur : e.en);
    if (e.other && asksAbbr && !cricketCtx && !urdu) answer += " " + e.other;
    return answer;
  }
  const amb = /^(?:what is|what does|tell me about)\s+([A-Z]{2,6})(?:\s+(?:mean|meaning|stands for))?$/i.exec(raw);
  if (amb) return urdu
    ? `${amb[1]} ke kai matlab ho sakte hain. Aap kis cheez ke baare mein pooch rahe hain — cricket, technology, ya kuch aur? Thora context bata dein, phir sahi jawab dunga.`
    : `${amb[1]} can mean several different things. Which one do you mean — cricket, technology, or something else? Tell me a little context and I will answer the right one.`;
  return null;
}

// Free/local fallback replies: chat must keep working even
// when the shared Cloudflare free pool is used up or the
// online model is unavailable (Zain: free model bhi chalna
// chahiye agar limit chali jaye). Rule-based, no neurons.

// Self-knowledge (creator + model): answered locally, never
// web-searched and never sent to a model. Identity is Kelik AI;
// the model named to users is Kelik Mini only.
export function selfAnswer(message) {
  const raw = String(message || "").trim(), low = raw.toLowerCase();
  const script = /[\u0600-\u06FF]/.test(raw);
  const ur = script || /\b(kis|kon|kaun|banaya|tumhe|tumhein|tumhara|aap|konsa|kounsa|kaunsa|hai|batao)\b/.test(low);
  const creator = /\bwho\s+(created|made|built|developed|designed|founded|owns?)\s+(you|kelik)\b/.test(low)
    || /\bwho\s+is\s+(your|the)\s+(creator|maker|developer|owner|founder)\b/.test(low)
    || /\b(your|kelik'?s)\s+(creator|maker|developer|owner|founder)\b/.test(low)
    || /\b(tumhe|tumhein|aap ko|kelik ko)\s+kis\s+ne\s+(banaya|bnaya)\b/.test(low)
    || /\bkis\s+ne\s+(banaya|bnaya)\s+(tumhe|tumhein|aap ko|kelik ko|kelik)\b/.test(low)
    || /\b(tumhara|aap ka|kelik ka)\s+(creator|malik|owner|founder)\s+(kon|kaun)\b/.test(low)
    || /(آپ کو|تمہیں|کیلک کو) کس نے بنایا/.test(raw);
  if (creator) return script ? "میں Kelik AI ہوں، مجھے Zee Developers نے بنایا ہے۔ میں Kelik Mini پر چلتا ہوں، جو Kelik کا اپنا ماڈل ہے۔"
    : ur ? "Main Kelik AI hun, mujhe Zee Developers ne banaya hai. Main Kelik Mini par chalta hun, jo Kelik ka apna model hai."
    : "I'm Kelik AI, created by Zee Developers. I run on Kelik Mini, Kelik's own model.";
  const model = /\b(what|which)\s+model\b/.test(low)
    || /\bmodel\s+(do you use|are you|is this|konsa|kounsa|kaunsa)\b/.test(low)
    || /\b(konsa|kounsa|kaunsa)\s+model\b/.test(low)
    || /\b(tumhara|aap ka)\s+model\b/.test(low)
    || /(کون سا ماڈل|آپ کا ماڈل)/.test(raw);
  if (model) return script ? "میں Kelik Mini پر چلتا ہوں، جو Kelik کا اپنا ماڈل ہے۔"
    : ur ? "Main Kelik Mini par chalta hun, jo Kelik ka apna model hai."
    : "I run on Kelik Mini, Kelik's own model.";
  return null;
}

export function fallbackAnswer(message) {
  const m = String(message || "").trim();
  const low = m.toLowerCase();
  const urdu = /[\u0600-\u06FF]/.test(m) || /\b(kya|kaise|kaisa|hai|hain|mera|meri|tum|aap|shukriya|batao|karna|chahiye|nahi|acha|theek|sunao|banao|karo|yar|bhai)\b/.test(low);
  const self = selfAnswer(m);
  if (self) return self;
  const mathAnswer = solveMathAnswer(m);
  if (mathAnswer) return mathAnswer;
  const entity = entityAnswer(m);
  if (entity) return entity;
  if (/\b(hi|hello|hey|salam|assalam|aoa)\b/.test(low) && low.length<40)
    return urdu ? "Walaikum assalam! Main Kelik hun. Bolo, kya karna hai - website banana hai, tasveer, ya koi sawal?" : "Hi! I'm Kelik. Tell me what you'd like - create a website, make an image, or ask me anything.";
  if (/joke|hasao|mazak/.test(low))
    return urdu ? "Ek aadmi doctor ke paas gaya: 'Doctor sahab, mujhe bhoolne ki bimari hai.' Doctor: 'Kab se hai?' Aadmi: 'Kya kab se hai?'" : "Why did the computer go to the doctor? Because it had a virus!";
  if (/shukriya|thank/.test(low)) return urdu ? "Koi baat nahi yar, khushi hui madad karke. Aur kuch chahiye to bolo." : "You're welcome! Happy to help. Anything else?";
  if (/\b(bye|allah hafiz|goodbye|chalta hun|chalti hun)\b/.test(low)) return urdu ? "Allah hafiz! Jab zaroorat ho, main yahin hun." : "Goodbye! I'm here whenever you need me.";
  if (/website|site banao|web ?site/.test(low))
    return urdu ? "Zaroor! Apne business ka naam aur kaam bata do, jaise 'create a website for my bakery' - main website bana kar download de dunga." : "Sure! Tell me your business name and what you do, like 'create a website for my bakery', and I'll build it here with a download.";
  if (/image|tasveer|photo|picture/.test(low))
    return urdu ? "Tasveer banane ke liye bolo 'tasveer banao' aur batao kya banana hai, jaise paharon par sunset." : "To make an image, say 'make an image of...' and describe it, like a sunset over mountains.";
  if (/who are you|tum kon|aap kon|your name|tumhara naam/.test(low))
    return urdu ? "Main Kelik AI hun, Zee Developers ne mujhe banaya hai. Main Kelik Mini par chalta hun, jo Kelik ka apna model hai." : "I'm Kelik AI, created by Zee Developers. I run on Kelik Mini, Kelik's own model.";
  if (/how are you|kaise ho|kaisa hai|kya haal/.test(low))
    return urdu ? "Main theek hun, shukriya! Tum sunao, aaj kya karna hai?" : "I'm doing well, thanks! What would you like to do today?";
  if (/price|cost|kitne|qeemat|rate/.test(low))
    return urdu ? "Qeemat ka pakka jawab abhi mere paas nahi hai. Website ya tasveer ka kaam kar dun?" : "I don't have a live price answer right now. Meanwhile I can build a website or make an image for you.";
  // Knowledge/correction turns never get a website pitch
  // (Zain: "i said who is" got "create a website..." back).
  if (/\b(who|what|when|where|why|which|how|i said|i asked|kaun|kon|kya|kyun|kab|kahan|poocha|pucha)\b/i.test(low) || low.trim().endsWith("?"))
    return urdu
      ? "Samajh gaya — aap sawal ka jawab chahte hain. Sawal dobara poora likh dein, main jawab dunga."
      : "Sorry, I want to answer the right thing — ask it in full and I will answer it properly.";
  return urdu
    ? "Samajh gaya. Website banana ho, tasveer chahiye ho ya koi sawal ho, bolo - main yahin hun."
    : "Got it. Ask me to create a website, make an image, or tell me more about what you need.";
}

// ---- Internet knowledge (Zain: har chez jo model mein na
// ho, wo internet se dekhe ga) ----
// Current / trending / unknown factual questions are searched
// on the internet FIRST, and the answer carries its source.
// Chat, greetings, jokes and commands never search. Search
// costs no neurons, so it also works when the free pool or
// the daily cap is used up.
const CURRENT_RE = /\b(trending|viral|latest|today|aaj|news|khabar|khabren|price|qeemat|rate|weather|mausam|score|won|jeeta|jeeti|now|abhi|current|currently|recent|release date|kab aayega|kab ayega)\b/i;
export function isTimeQuestion(message){const t=String(message||"").trim().toLowerCase().replace(/[\u2019']/g,"").replace(/[?.!,]+/g," ").replace(/\s+/g," ").trim();return /^(?:(?:please )?(?:whats|what is|tell me|give me|current|the)? ?(?:the )?(?:current )?time(?: now| right now)?|what time is it(?: now| right now)?|(?:abhi )?(?:time|waqt) kya (?:hai|hua hai|ho raha hai)|(?:abhi )?kya (?:time|waqt) (?:hai|hua hai)|kitne baje (?:hain|hai)|kitna baja hai|(?:abhi ka )?(?:time|waqt) batao|وقت کیا ہے|ابھی کیا وقت ہے|ابھی وقت کیا ہے)$/.test(t);}
export function localTimeAnswer(message, timeZone){
  if(!isTimeQuestion(message))return null;
  const tz=/^[A-Za-z_]+\/[A-Za-z_]+$/.test(String(timeZone||""))?timeZone:"Asia/Karachi";
  const now=new Date();
  try{return `It is ${new Intl.DateTimeFormat("en-GB",{timeZone:tz,hour:"numeric",minute:"2-digit",hour12:true}).format(now)} on ${new Intl.DateTimeFormat("en-GB",{timeZone:tz,weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(now)} (${tz}).`;}
  catch{return `It is ${now.toUTCString()}.`;}
}
export function cleanSourceAnswer(text){return String(text||"")
  .replace(/\s*\(Source:([^)]*?)\s*[—-]\s*https?:\/\/[^)]*\)/g," (Source:$1)")
  .replace(/https?:\/\/\S+/g,"").replace(/\b[A-Za-z0-9_-]{40,}\b/g,"")
  .replace(/[ \t]{2,}/g," ").trim();}
export function needsWebSearch(message) {
  if (isTimeQuestion(message)) return false;
  const t = String(message || "").trim().toLowerCase().replace(/^(hey |hi )?(kelik[, ]*)/, "");
  if (!t || t.length < 3) return false;
  if (/^\s*(hi|hello|hey|salam|assalam|aoa|bye|allah hafiz|goodbye|shukriya|thank)/.test(t)) return false;
  if (/\b(joke|hasao|mazak|how are you|kaise ho|kaisa hai|kya haal|who are you|who created|who made|who built|what model|which model|tum kon|your name|tumhara naam|kis ne banaya|konsa model|what do you think|kya sochte)\b/.test(t)) return false;
  if (/\b(open|close|play|click|scroll|type|kholo|band karo|chalao|camera|browser kholo)\b/.test(t)) return false;
  if (/\b(website|site|image|tasveer|photo|picture)\b.*\b(banao|bana|make|create|build|generate)\b/.test(t)) return false;
  if (/^\s*-?\d+(\.\d+)?\s*[+\-*\/x]\s*-?\d+/.test(t)) return false;
  if (CURRENT_RE.test(t)) return true;
  if (/^(what|who|when|where|why|which|how|is|are|was|were|do|does|did|can|could|tell me|explain|kya|kaun|kab|kahan|kyun|kaise|kitne|kitna)\b/.test(t)) return true;
  if (/\b(kya hai|kaun hai|kab hai|kitne ka|kitne ki|batao|samjhao)\b/.test(t)) return true;
  if (t.endsWith("?")) return true;
  // Bare unknown token like "232cr": look it up, don't guess.
  if (/^[a-z0-9₹$#@._-]{3,30}$/.test(t) && /\d/.test(t) && /[a-z]/.test(t)) return true;
  return false;
}
export function isCurrentQuestion(message) { return CURRENT_RE.test(String(message || "")); }
export function cleanWebQuery(raw) {
  let q = String(raw || "").trim()
    .replace(/^(hey |hi )?(kelik[, ]*)/i, "")
    .replace(/\?+$/, "").trim();
  if (/\b(kya|kaun|kab|kahan|kyun|kaise|kitne|kitna|mausam|khabren|sona|qeemat|batao|hai|hain|tha|thi)\b/i.test(q) && !/[\u0600-\u06FF]/.test(q)) {
    q = q.replace(/\bmausam\b/gi, "weather").replace(/\bkhabren\b/gi, "news")
      .replace(/\bsona\b/gi, "gold").replace(/\bqeemat\b/gi, "price")
      .replace(/\bkitne ka hai\b/gi, "price").replace(/\bkitne ki hai\b/gi, "price")
      .replace(/\b(kya hai|kaun hai|kab hai|kahan hai|kyun hai|kis ne)\b/gi, " ")
      .replace(/\b(kya|kaun|kab|kahan|kyun|kaise|kitne|kitna|hai|hain|tha|thi|ka|ki|ke|mein|main|batao|samjhao)\b/gi, " ")
      .replace(/\s+/g, " ").trim();
  }
  return q || String(raw || "").trim();
}
/** Topic only, for news: "why 232cr is trending" -> "232cr". */
export function topicQuery(raw) {
  const q = cleanWebQuery(raw)
    .replace(/^(why|what|who|when|where|which|how)\s+(is|are|was|were|did|does|do)?\s*/i, "")
    .replace(/\b(is|are|was|were)\s+(trending|viral)\b/gi, " ")
    .replace(/\b(trending|viral|latest news|latest|news|today|aaj ki|aaj)\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  return q || cleanWebQuery(raw);
}
/** Search BEFORE the model: current/trending/price/weather/
 * news, or a bare unknown token. General knowledge tries the
 * model first and searches only if it does not know. */
export function searchFirstQuestion(message) {
  const t = String(message || "").trim().toLowerCase();
  if (isCurrentQuestion(t)) return true;
  // "Who is X" wants a biography, not today's headline about
  // X ("who is imran khan" answered with a news story).
  if (personQuestion(message)) return true;
  // "Who is owner of YouTube" wants the owner, not a headline
  // about YouTube: search first and extract the owner.
  if (ownerQuestion(message)) return true;
  if (/^[a-z0-9\u20B9$#@._-]{3,30}$/.test(t) && /\d/.test(t) && /[a-z]/.test(t)) return true;
  return false;
}
/** Amount spellings people actually write in news. "232cr"
 * alone only matched an old Indian profit story; the fresh
 * PSL story is written "PKR 232 crore" / "Rs 232 crore" in
 * Pakistani news, often only in the snippet, not the title.
 * Search every spelling, Pakistan region included. */
export function expandTopicQueries(topic) {
  const t = String(topic || "").trim();
  const out = [t];
  const m = /\b(\d+(?:\.\d+)?)\s*(cr|crore)\b/i.exec(t);
  if (m) {
    const n = m[1];
    out.push(`${n} crore`, `PKR ${n} crore`, `Rs ${n} crore`, `${n}cr`);
  }
  const lakh = /\b(\d+(?:\.\d+)?)\s*(lakh|lac)\b/i.exec(t);
  if (lakh) out.push(`${lakh[1]} lakh`, `PKR ${lakh[1]} lakh`, `Rs ${lakh[1]} lakh`);
  return [...new Set(out.filter(Boolean))];
}
// A bare common first name is many people, not one answer
// (Zain: "internet py boht sary Zain hon to puchy k ap konsy
// Zain ki bat kar rahe ho, phr uska jawab dy"). Ask first;
// a full name or any context ("Zain cricketer") searches.
const COMMON_FIRST_NAMES = new Set(["zain","ali","ahmed","muhammad","mohammad","fatima","ayesha","sara","sarah","maryam","hassan","hussain","usman","bilal","hamza","umar","omar","khalid","imran","shahid","rashid","naveed","tariq","arif","asif","kamran","adnan","faisal","waqar","yasir","danish","ahsan","john","david","michael","james","robert","mary","anna","maria","alex","chris","raj","rahul","amit","priya","arjun","rohit","virat","sachin"]);
export function ambiguousPerson(message) {
  const t = String(message || "").trim().replace(/\?+$/, "").trim();
  const m = /^(?:whoi is|whoi|who is|whos|who's|tell me about)\s+([a-z]{3,20})(?: or)?$/i.exec(t)
    || /^([a-z]{3,20})\s+(?:kaun hai|kon hai|kaun hain)$/i.exec(t);
  if (!m) return null;
  const name = m[1].toLowerCase();
  return COMMON_FIRST_NAMES.has(name) ? name : null;
}
export function clarificationAnswer(name, urdu) {
  const shown = name.charAt(0).toUpperCase() + name.slice(1);
  return urdu
    ? `${shown} naam ke boht se log hain. Aap kis ${shown} ki baat kar rahe hain — cricketer, actor, singer, politician, ya koi aur? Thora aur bata dein (poora naam, sheher ya kaam), phir main usi ke baare mein internet par dekh kar jawab dunga.`
    : `There are many people named ${shown}. Which ${shown} do you mean — for example a cricketer, actor, singer, politician, or someone else? Tell me a little more (full name, city, or work) and I will look that ${shown} up and answer.`;
}
const itemTime = (it) => { const ms = Date.parse(it && it.date || ""); return Number.isFinite(ms) ? ms : null; };
export function formatNewsDate(it) {
  const ms = itemTime(it);
  if (ms == null) return "";
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
/** Rank news for a trending/current question: fresh first,
 * same story from several sources beats one old report, and
 * the exact amount phrase counts wherever it appears (title
 * or snippet). An old story must never be sold as today's
 * trending reason (the Lenskart 232cr mistake). */
export function rankNewsClusters(items, topic, now = Date.now()) {
  const variants = expandTopicQueries(topic).map((v) => normText(v));
  const scored = (items || []).map((it) => {
    const hay = normText(`${it.title} ${it.snippet || ""}`);
    const titleHay = normText(it.title);
    let score = 0;
    const ms = itemTime(it);
    if (ms == null) score += 4;
    else {
      const ageDays = Math.max(0, (now - ms) / 86400000);
      score += ageDays <= 1 ? 70 : ageDays <= 2 ? 62 : ageDays <= 4 ? 50
        : ageDays <= 7 ? 38 : ageDays <= 14 ? 26 : ageDays <= 30 ? 14
        : ageDays <= 45 ? 6 : ageDays <= 90 ? -10 : -45;
    }
    if (variants.some((v) => v && hay.includes(v))) score += 22;
    // Returned by a specific amount-spelling search ("PKR 232
    // crore") even though title/snippet omit the figure:
    // the search match itself is the evidence.
    else if (it._variant && /\b(pkr|rs|crore|lakh)\b/i.test(it._variant)) score += 22;
    if (variants.some((v) => v && titleHay.includes(v))) score += 10;
    if ((it.snippet || "").length > 60) score += 4;
    return { ...it, _score: score, _ms: ms };
  }).sort((a, b) => b._score - a._score);
  const clusters = [];
  for (const it of scored) {
    const c = clusters.find((x) => x.items.some((y) => similarTitle(y.title, it.title)));
    if (c) c.items.push(it); else clusters.push({ items: [it] });
  }
  for (const c of clusters) {
    c.sources = [...new Set(c.items.map((i) => i.source).filter(Boolean))];
    c.top = c.items[0];
    c.newestMs = c.items.reduce((a, i) => (i._ms != null && (a == null || i._ms > a) ? i._ms : a), null);
    c.score = c.top._score + Math.min(16, Math.max(0, c.sources.length - 1) * 6);
  }
  return clusters.sort((a, b) => b.score - a.score);
}
const normText = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, "");
const STOP = new Set(["the","of","is","are","was","were","what","why","who","when","where","how","does","did","for","and","with","about"]);
function relevant(text, query) {
  const hay = normText(text);
  const tokens = query.toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/)
    .filter((w) => (w.length >= 3 || /\d/.test(w)) && !STOP.has(w));
  if (!tokens.length) return false;
  // Every digit-bearing token (e.g. 232cr) must really appear,
  // so "Section 232 tariffs" never answers a "232cr" question
  // and "31,232 crore" is not "232 crore" (number boundary).
  const raw = String(text || "").toLowerCase();
  const digitOk = (w) => {
    const m = /^(\d+(?:\.\d+)?)([a-z]*)$/.exec(w);
    if (!m) return hay.includes(normText(w));
    const unit = m[2] === "cr" ? "(?:cr|crore)" : m[2] ? `(?:${m[2]}|${m[2]}s)?` : "";
    return new RegExp(`(?<![0-9.,])${m[1].replace(".", "\\.")}\\s*-?\\s*${unit}\\b`).test(raw)
      || hay.includes(normText(w)) && new RegExp(`(?<![0-9])${m[1].replace(".", "\\.")}`).test(raw.replace(/,/g, ""));
  };
  const digitTokens = tokens.filter((w) => /\d/.test(w));
  if (digitTokens.length && !digitTokens.every(digitOk)) return false;
  // Most topic words must appear: "Capital Vacations" must not
  // answer "capital of France", "Sky packages" not "sky blue".
  const hits = tokens.filter((w) => hay.includes(normText(w))).length;
  return hits / tokens.length >= 0.66;
}
const stripTags = (html) => String(html || "")
  // Google News descriptions are entity-encoded HTML links:
  // decode first, then strip tags, or the snippet is raw URL
  // junk with no article text (and no amount to match).
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'")
  .replace(/&nbsp;/g, " ")
  .replace(/\s+/g, " ").trim();
export function parseNewsRss(xml) {
  const items = [];
  for (const m of String(xml || "").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const pick = (tag) => { const r = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(block); return r ? stripTags(r[1]) : ""; };
    const sourceM = /<source[^>]*>([\s\S]*?)<\/source>/.exec(block);
    const source = sourceM ? stripTags(sourceM[1]) : "";
    let title = pick("title");
    if (source && title.endsWith(" - " + source)) title = title.slice(0, -(source.length + 3)).trim();
    const link = pick("link");
    let host = ""; try { host = new URL(link).hostname.replace(/^www\./, ""); } catch { /* keep */ }
    if (title && link) items.push({ title, url: link, source: source || host || "Google News",
      date: pick("pubDate"), snippet: pick("description") });
    if (items.length >= 8) break;
  }
  return items;
}
export function parseDuckResults(html) {
  const out = [];
  const snippets = [...String(html || "").matchAll(/<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi)]
    .map((m) => stripTags(m[1]));
  let i = 0;
  for (const m of String(html || "").matchAll(/<a[^>]+class=['"]result-link['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url = m[1];
    const uddg = /[?&]uddg=([^&]+)/.exec(url);
    if (uddg) { try { url = decodeURIComponent(uddg[1]); } catch { /* keep */ } }
    let host = url; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* keep */ }
    out.push({ title: stripTags(m[2]), snippet: snippets[i] || "", url, source: host });
    i += 1;
    if (out.length >= 5) break;
  }
  return out;
}

/** Brave search results (server-rendered). Google News RSS
 * returns nothing from Cloudflare datacenter IPs (live
 * 232cr search failed there while working locally), so
 * Brave + Bing News are searched alongside it. Relative
 * dates ("16 hours ago") become real dates for ranking. */
export function parseBraveResults(html, now = Date.now()) {
  const out = [];
  for (const block of String(html || "").split(/data-pos="\d+"/).slice(1)) {
    const titleM = /snippet-title[^>]*title="([^"]+)"/.exec(block);
    if (!titleM) continue;
    let title = stripTags(titleM[1].replace(/&quot;/g, '"'))
      .replace(/\s+-\s+[^-]*\s+-\s+[\w.-]+\.[a-z]{2,}$/i, "")
      .replace(/\s+-\s+[\w.-]+\.[a-z]{2,}$/i, "").trim();
    const snM = /generic-snippet[^>]*>([\s\S]*?)<\/div>/.exec(block);
    let snippet = snM ? stripTags(snM[1]) : "";
    let date = "";
    const rel = /^(\d+)\s+(minute|hour|day|week|month)s?\s+ago\b/i.exec(snippet);
    if (rel) {
      const mult = { minute: 60000, hour: 3600000, day: 86400000,
        week: 604800000, month: 2592000000 }[rel[2].toLowerCase()];
      date = new Date(now - Number(rel[1]) * mult).toISOString();
      snippet = snippet.slice(rel[0].length).replace(/^\s*-\s*/, "");
    } else {
      const dm = /^([A-Z][a-z]{2,8}\s+\d{1,2},\s+\d{4})\b/.exec(snippet);
      if (dm && Number.isFinite(Date.parse(dm[1]))) {
        date = new Date(dm[1]).toISOString();
        snippet = snippet.slice(dm[0].length).replace(/^\s*-\s*/, "");
      }
    }
    const siteM = /desktop-small-semibold[^>]*>([^<]+)</.exec(block);
    const citeM = /<cite[^>]*>([\s\S]*?)<\/cite>/.exec(block);
    let url = "";
    if (citeM) {
      url = stripTags(citeM[1]).replace(/\s+/g, "").replace(/›/g, "/");
      if (url && !/^https?:\/\//.test(url)) url = "https://" + url;
    }
    if (!url) {
      const hrefM = /href="(\/go\/[^"]+)"/.exec(block);
      if (hrefM) url = "https://search.brave.com" + hrefM[1];
    }
    let host = ""; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { /* keep */ }
    if (title && url) out.push({ title, snippet, url, date,
      source: (siteM ? stripTags(siteM[1]) : "") || host || "Brave" });
    if (out.length >= 8) break;
  }
  return out;
}
/** "Who is X" about a named person (not a role like "who is
 * the prime minister", not "who are you"). Biography first. */
export function personQuestion(message) {
  const t = String(message || "").trim().replace(/\?+$/, "").trim();
  let m = /^(?:whoi is|whoi|who is|whos|who's|who was|tell me about)\s+(.+?)(?: or)?$/i.exec(t);
  let name = m ? m[1].trim() : null;
  if (!name) {
    m = /^(.+?)\s+(?:kaun hai|kon hai|kaun hain|kon hain)$/i.exec(t);
    if (m) name = m[1].trim();
  }
  if (!name) return null;
  if (/^(the|a|an|you|he|she|they|it|this|that)\b/i.test(name)) return null;
  if (/\b(prime minister|president|ceo|owner|founder of|capital|meaning|full form)\b/i.test(name)) return null;
  if (name.split(/\s+/).length > 5) return null;
  return name;
}
/** "Who is owner of X" / "who owns X" / "X ka owner kon hai":
 * the entity whose owner is asked. A headline about X is not
 * an answer ("who is owner of youtube" answered with news). */
export function ownerQuestion(message) {
  const t = String(message || "").trim().replace(/^(hey |hi )?(kelik[, ]*)/i, "")
    .replace(/[?.!]+$/, "").trim();
  const m = /^who (?:is|was) (?:the )?owner of (.+)$/i.exec(t)
    || /^who owns (.+)$/i.exec(t)
    || /^who is (.+?) owned by$/i.exec(t)
    || /^(?:the )?owner of (.+?)(?: kon hai| kaun hai)?$/i.exec(t)
    || /^(.+?) (?:ka|ke|ki) (?:owner|malik) (?:kon|kaun) (?:hai|hain)$/i.exec(t)
    || /^(.+?) kis ki hai$/i.exec(t);
  if (!m) return null;
  const entity = m[1].trim().replace(/^(the|a|an)\s+/i, "")
    .replace(/\s+(please|batao)$/i, "").replace(/^["']|["']$/g, "").trim();
  if (!entity || entity.length < 2 || entity.split(/\s+/).length > 6) return null;
  if (/^(you|it|this|that|me|him|her|them|kelik ki|meri|tumhari)$/i.test(entity)) return null;
  if (/\b(owner|owns|owned|founder|ceo)\b/i.test(entity)) return null;
  return entity;
}
function cleanOwnerName(raw, entity) {
  let owner = String(raw || "").trim()
    .replace(/^(the|a|an)\s+/i, "")
    .split(/\s+(?:through|via|since|which|who|and operates|and is|as part of)\b/i)[0]
    .replace(/\s+in\s+\d{4}.*$/, "").replace(/[\s,;:]+$/, "").trim();
  if (!owner || owner.split(/\s+/).length > 5) return null;
  if (/^(it|its|this|that|they|he|she|you|we)$/i.test(owner)) return null;
  if (/\b(announced|said|reported|according|news|today|yesterday)\b/i.test(owner)) return null;
  if (entity && normText(owner) === normText(entity)) return null;
  return owner;
}
/** Extract the owner from a source text about the entity:
 * "owned by Y", "subsidiary of Y", "parent company is Y",
 * "owner is Y", "Y owns X". Null when the text does not say. */
export function extractOwner(text, entity) {
  const s = String(text || "").replace(/\s+/g, " ");
  const patterns = [
    /\bowned (?:and operated )?by\s+([^.,;()]+)/i,
    /\bparent company (?:is|:)\s+([^.,;()]+)/i,
    /\bowner (?:is|:)\s+([^.,;()]+)/i,
    /\bsubsidiary of\s+([^.,;()]+)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    const owner = m && cleanOwnerName(m[1], entity);
    if (owner) return owner;
  }
  if (entity) {
    const esc = entity.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`\\b([A-Z][\\w&.'-]*(?:\\s+[A-Z][\\w&.'-]*){0,3})\\s+owns\\s+(?:the\\s+)?${esc}\\b`, "i").exec(s);
    const owner = m && cleanOwnerName(m[1], entity);
    if (owner) return owner;
  }
  return null;
}
/** Direct owner answer. Google-owned means Alphabet/Google:
 * the extract usually says "owned by Google" while the owner
 * of record is Alphabet Inc. — state both, never one alone. */
export function composeOwnerAnswer(entity, owner, text, urdu) {
  let shown = String(entity || "").trim();
  if (shown && shown === shown.toLowerCase()) shown = shown.charAt(0).toUpperCase() + shown.slice(1);
  if (/^google( llc| inc\.?)?$/i.test(owner))
    return urdu ? `${shown} ka owner Google hai, jo Alphabet Inc. ka hissa hai.`
      : `${shown} is owned by Google, part of Alphabet Inc.`;
  if (/^alphabet( inc\.?)?$/i.test(owner) && /\bgoogle\b/i.test(String(text || "")))
    return urdu ? `${shown} ka owner Alphabet Inc. (Google) hai.`
      : `${shown} is owned by Alphabet Inc. (Google).`;
  return urdu ? `${shown} ka owner ${owner} hai.` : `${shown} is owned by ${owner}.`;
}
/** Correction after a who-question (Zain screenshot): "i said
 * who is" / "maine poocha kon hai" / "who is he" must
 * re-answer the original who-question with a biography and a
 * brief acknowledgement — never a generic website prompt. */
export function resolveCorrection(message, history) {
  const t = String(message || "").trim();
  const prior = [...(history || [])].reverse();
  const lastWho = prior.find((m) => m.role === "user" && personQuestion(m.content));
  if (!lastWho) return null;
  const correction = /^(?:i said who is|i asked who is|i said who|i asked who|who is he|who is she|who is that person|maine poocha kon hai|maine pucha kon hai|maine poocha kaun hai|poocha tha kon hai|kon hai woh|kaun hai woh|kon hai wo)[.!? ]*$/i.test(t)
    || /\b(i said|i asked|maine poocha|maine pucha)\b.*\b(who|kon|kaun)\b/i.test(t);
  if (!correction) return null;
  const urdu = isUrduText(t) || /\b(maine|poocha|pucha|kon|kaun|woh)\b/i.test(t);
  return { question: lastWho.content,
    ack: urdu ? "Sahi kaha — aap ne poocha tha woh kon hai. " : "You're right — you asked who that is. " };
}
/** Context follow-up (Zain screenshot): after "could not
 * find a clear answer", "That's why I am asking" must
 * re-search the original question, and a short context
 * word ("PSL") must be added to it — never a generic
 * "Got it" that forgets the conversation. */
export function resolveFollowUp(message, history) {
  const t = String(message || "").trim();
  const prior = [...(history || [])].reverse();
  const lastAssistant = prior.find((m) => m.role === "assistant");
  const lastUser = prior.find((m) => m.role === "user");
  if (!t || !lastUser) return null;
  const correction = resolveCorrection(t, history);
  if (correction) return correction.question;
  // Standalone small things are their own turn, never context
  // for the previous search: maths ("2+2" after 232cr must
  // answer 4, not search PSL(2,q)), an explicit new question,
  // a greeting/command, or a known abbreviation/entity.
  if (solveMathAnswer(t)) return null;
  if (entityAnswer(t, history) && /\b(what|kya hai|matlab|meaning|full form)\b/i.test(t)) return null;
  if (/^(what|who|when|where|why|which|how|is|are|do|does|can|kya|kaun|kab|kahan|kyun|kaise)\b/i.test(t)
      && !/^(why|kyun|how|kaise)[.!? ]*$/i.test(t)) return null;
  if (/\b(open|close|play|click|kholo|band karo|chalao|banao|likho)\b/i.test(t)) return null;
  const notFound = Boolean(lastAssistant &&
    /could not find a clear answer|saaf jawab nahi mila/i.test(lastAssistant.content));
  if (/^(search|google)(\s+(on|in|par))?(\s+(the\s+)?(internet|online|web))?[.!? ]*$/i.test(t)
      || /^(internet|online)(\s+par)?\s+(search|dekho|dekh lo)(\s+karo)?[.!? ]*$/i.test(t)
      || /^search karo[.!? ]*$/i.test(t)) return lastUser.content;
  const follow = /^(that'?s why i (?:am|'m) asking|that is why i asked|isi liye (?:to )?pooch\w*|is liye pooch\w*|phir batao|batao na|tell me|tell me more|why|kyun|how|kaise|and|phir|more|aur batao|detail|explain|samjhao)[.!? ]*$/i.test(t);
  if (follow && (needsWebSearch(lastUser.content) || notFound)) return lastUser.content;
  if (notFound && t.split(/\s+/).length <= 5 &&
      !/^(hi|hello|hey|bye|thanks|thank you|shukriya)\b/i.test(t)) {
    const ctx = t.replace(/\b(wala|wali|the|one|hai|is)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (ctx) return `${topicQuery(lastUser.content)} ${ctx}` +
      (/\b(trending|viral)\b/i.test(lastUser.content) ? " trending" : "");
  }
  return null;
}
async function fetchText(url, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36", "accept": "text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8", "accept-language": "en-US,en;q=0.9" }, signal: ctrl.signal });
    if (!r.ok) return "";
    return await r.text();
  } catch { return ""; } finally { clearTimeout(timer); }
}
export function parseProxyItems(text) {
  try {
    const data = JSON.parse(text || "{}");
    return (data.items || []).filter((i) => i && i.title && i.url)
      .map((i) => ({ title: String(i.title), snippet: String(i.snippet || ""),
        url: String(i.url), source: String(i.source || "News"),
        date: String(i.date || ""), variant: i.variant, kind: i.kind }));
  } catch { return []; }
}
export function parseGdeltItems(text) {
  try {
    const data = JSON.parse(text || "{}");
    return (data.articles || []).slice(0, 15).map((a) => ({
      title: String(a.title || "").trim(), snippet: "",
      url: String(a.url || ""), source: String(a.domain || "GDELT"),
      date: String(a.seendate || "").replace(
        /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"),
    })).filter((a) => a.title && a.url);
  } catch { return []; }
}
const similarTitle = (a, b) => {
  const wa = new Set(a.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const wb = new Set(b.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  if (!wa.size || !wb.size) return false;
  let hit = 0; for (const w of wa) if (wb.has(w)) hit += 1;
  return hit >= 3 && hit / Math.min(wa.size, wb.size) > 0.5;
};
/** Wikipedia biography/summary for a named person or topic.
 * Short source label in the text; the tappable link rides in
 * sources[] — never a long raw URL in the bubble. */
async function wikipediaAnswer(topic, urdu) {
  const lang = /[\u0600-\u06FF]/.test(topic) ? "ur" : "en";
  const titled = String(topic).replace(/\b\w/g, (c) => c.toUpperCase());
  let titles = [...new Set([topic, titled])];
  for (const title of titles) {
    try {
      const ex = JSON.parse(await fetchText(
        `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&format=json&titles=${encodeURIComponent(title)}`, 12000) || "{}");
      const page = ex.query && ex.query.pages && Object.values(ex.query.pages)[0];
      if (page && page.extract && relevant(page.title + " " + page.extract, topic)) {
        return { ok: true,
          answer: `${urdu ? "Internet par dekha hai. " : ""}${String(page.extract).slice(0, 520)} (Source: Wikipedia)`,
          sources: [{ name: "Wikipedia", url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`, title: page.title }] };
      }
    } catch { /* summary below */ }
    for (const base of [`https://${lang}.wikipedia.org/api/rest_v1/page/summary/`,
        `https://api.wikimedia.org/core/v1/wikipedia/${lang}/page/`]) {
    try {
      const data = JSON.parse(await fetchText(
        base + encodeURIComponent(title.replace(/ /g, "_")) +
        (base.includes("wikimedia") ? "/bare" : ""), 12000) || "{}");
      if (!data.extract && data.excerpt) data.extract = String(data.excerpt).replace(/<[^>]+>/g, " ");
      if (data.extract && data.type !== "disambiguation"
          && relevant((data.title || "") + " " + data.extract, topic)) {
        const url = (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
        return { ok: true,
          answer: `${urdu ? "Internet par dekha hai. " : ""}${String(data.extract).slice(0, 520)} (Source: Wikipedia)`,
          sources: [{ name: "Wikipedia", url, title: data.title || title }] };
      }
    } catch { /* next title */ }
    }
  }
  return null;
}
/** Search the internet and answer with source. {ok:false} if
 * nothing relevant was found — caller must not guess then. */
export async function webAnswer(message) {
  const query = cleanWebQuery(message);
  const topic = topicQuery(message);
  const urdu = /[\u0600-\u06FF]/.test(message) ||
    /\b(kya|kaise|hai|hain|mera|tum|aap|shukriya|batao|kyun|kab|kahan)\b/i.test(message);
  if (!query) return { ok: false, query };
  // Many people share one first name: ask which one first,
  // never pick a random Zain/Ali/John from search results.
  const ambiguous = ambiguousPerson(message);
  if (ambiguous) return { ok: true, clarification: true, query,
    answer: clarificationAnswer(ambiguous, urdu), sources: [] };
  const current = isCurrentQuestion(message);
  // "Who is X" = biography first (Wikipedia), news only when
  // the question is current/trending/latest. A headline about
  // Imran Khan's party is not an answer to who he is.
  const person = personQuestion(message);
  if (person && !current) {
    const bio = await wikipediaAnswer(person, urdu);
    if (bio) return { ...bio, query };
  }
  // Owner question: extract "owned by Y" from a source about
  // the entity and answer directly with that source. Never a
  // news headline or a raw snippet dump; if no source states
  // the owner, say not found instead of guessing.
  const ownerEntity = ownerQuestion(message);
  if (ownerEntity && !current) {
    const direct = (owner, text, sourceName, url, display) => ({ ok: true, query,
      answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${composeOwnerAnswer(display || ownerEntity, owner, text, urdu)} (Source: ${sourceName} — ${url})`,
      sources: [{ name: sourceName, url, title: display || ownerEntity }] });
    const wiki = await wikipediaAnswer(ownerEntity, urdu);
    if (wiki) {
      const owner = extractOwner(wiki.answer, ownerEntity);
      if (owner) return direct(owner, wiki.answer, "Wikipedia",
        wiki.sources[0].url, wiki.sources[0].title);
    }
    const ownedQuery = `${ownerEntity} owned by`;
    const [proxyText, iaText, braveText, ddgText, bingText] = await Promise.all([
      fetchText(`https://kelik.zee-developers.co.uk/api/search?q=${encodeURIComponent(ownedQuery)}`, 15000),
      fetchText(`https://api.duckduckgo.com/?q=${encodeURIComponent(`who owns ${ownerEntity}`)}&format=json&no_html=1&skip_disambig=1`),
      fetchText(`https://search.brave.com/search?q=${encodeURIComponent(ownedQuery)}&source=web`),
      fetchText(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(ownedQuery)}`),
      fetchText(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(ownedQuery)}`),
    ]);
    const candidates = [
      ...parseProxyItems(proxyText),
      ...parseBraveResults(braveText),
      ...parseDuckResults(ddgText),
      ...parseNewsRss(bingText),
    ].filter((r) => relevant(`${r.title} ${r.snippet || ""}`, ownerEntity));
    try {
      const ia = JSON.parse(iaText || "{}");
      const text = String(ia.AbstractText || ia.Answer || "").trim();
      if (text && relevant(text, ownerEntity)) candidates.unshift(
        { title: ia.Heading || ownerEntity, snippet: text,
          url: ia.AbstractURL || "https://duckduckgo.com",
          source: ia.AbstractSource || "DuckDuckGo" });
    } catch { /* candidates above still stand */ }
    for (const r of candidates) {
      const text = `${r.title}. ${r.snippet || ""}`;
      const owner = extractOwner(text, ownerEntity);
      if (owner) return direct(owner, text, r.source, r.url);
    }
    return { ok: false, query };
  }
  // 1) News first for trending/current. Pakistan + India + US
  // regions and every amount spelling: "232cr" trending was
  // the PSL Mitchell Marsh PKR 232 crore deal in Pakistani
  // news, while "232cr" in Indian news was an old Lenskart
  // profit story. Relevance reads title AND snippet (the PSL
  // amount is in the snippet), then fresh multi-source
  // clusters outrank a single old report.
  if (current) {
    const regions = [["en-PK", "PK"], ["en-IN", "IN"], ["en", "US"]];
    const jobs = [];
    for (const variant of expandTopicQueries(topic)) {
      const southAsia = /\b(crore|lakh|pkr|rs)\b/i.test(variant);
      for (const [hl, gl] of regions) {
        if (southAsia && gl === "US") continue;
        if (/^pkr\b/i.test(variant) && gl !== "PK") continue;
        jobs.push({ variant, feed: fetchText(`https://news.google.com/rss/search?q=${encodeURIComponent(variant)}&hl=${hl}&gl=${gl}&ceid=${gl}:en`) });
      }
    }
    // Google News alone fails from Cloudflare IPs (live
    // 232cr): Brave + Bing News searched in parallel too.
    const variants = expandTopicQueries(topic);
    const braveVariants = [...new Set([variants.find((v) => /^pkr\b/i.test(v)),
      topic, variants[1]].filter(Boolean))].slice(0, 3);
    for (const variant of braveVariants) jobs.push({ variant, kind: "brave",
      feed: fetchText(`https://search.brave.com/search?q=${encodeURIComponent(variant)}&source=web`) });
    jobs.push({ variant: braveVariants[0] || topic, kind: "bingnews",
      feed: fetchText(`https://www.bing.com/news/search?q=${encodeURIComponent(braveVariants[0] || topic)}&format=rss`) });
    // Backend browser alternative (Zain): Google/Brave/DDG
    // return nothing to Cloudflare datacenter IPs, so the
    // Kelik site's own Vercel function fetches the same free
    // sources server-side from a different network and
    // returns parsed items. Direct fetches above stay as
    // fallback; GDELT is a free programmatic news API.
    jobs.push({ variant: topic, kind: "proxy",
      feed: fetchText(`https://kelik.zee-developers.co.uk/api/search?q=${encodeURIComponent(topic)}`, 15000) });
    const gdeltQ = variants.find((v) => /crore|lakh/i.test(v)) || topic;
    jobs.push({ variant: gdeltQ, kind: "gdelt",
      feed: fetchText(`https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(gdeltQ)}&mode=artlist&maxrecords=15&format=json&timespan=14d&sort=datedesc`, 12000) });
    const feeds = await Promise.all(jobs.map(async (j) =>
      ({ variant: j.variant, kind: j.kind || "google", xml: await j.feed })));
    const diag = { google: 0, brave: 0, bingnews: 0, proxy: 0, gdelt: 0 };
    const seen = new Set(); const items = [];
    for (const { variant: jobVariant, kind, xml } of feeds) {
      const parsed = kind === "brave" ? parseBraveResults(xml)
        : kind === "proxy" ? parseProxyItems(xml)
        : kind === "gdelt" ? parseGdeltItems(xml) : parseNewsRss(xml);
      diag[kind] = (diag[kind] || 0) + parsed.length;
      for (const it of parsed) {
      const variant = it.variant || jobVariant;
      const itemKind = it.kind || kind;
      const key = normText(it.title) + "|" + normText(it.source);
      // A specific amount-spelling search returning the story
      // is relevance evidence even when the figure is only in
      // the article body (PSL title has no "232 crore").
      const amt = /\b(\d+(?:\.\d+)?)\s*(?:cr|crore|lakh)\b/i.exec(topic);
      const contradictory = amt && new RegExp(`(?<![0-9.,])${amt[1].replace(".", "\\.")}(?!\\s*-?\\s*(?:cr|crore|lakh)\\b)`).test(`${it.title} ${it.snippet || ""}`.toLowerCase());
      const specific = (itemKind === "google" || kind === "proxy") && /^pkr\b.*\b(crore|lakh)\b/i.test(variant) && !contradictory;
      if (!seen.has(key) && (relevant(`${it.title} ${it.snippet || ""}`, topic) || specific)) {
        seen.add(key); items.push({ ...it, _variant: variant });
      }
      }
    }
    const clusters = rankNewsClusters(items, topic);
    const trending = /\b(trending|viral)\b/i.test(message);
    // Trending means fresh: a dated top story older than 45
    // days is not today's reason — say so / ask context
    // instead of asserting the old story (Lenskart mistake).
    const freshEnough = (c) => !trending || c.newestMs == null
      || (Date.now() - c.newestMs) <= 45 * 86400000;
    const usable = clusters.filter(freshEnough);
    if (usable.length) {
      const topCluster = usable[0];
      const top = topCluster.top;
      const reporters = topCluster.sources.slice(0, 3).join(", ");
      const when = formatNewsDate(top);
      const detail = top.snippet && relevant(top.snippet, topic)
        && !normText(top.title).includes(normText(topic).slice(0, 5))
        && normText(top.snippet) !== normText(top.title)
        ? ` ${String(top.snippet).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 260)}`
        : top._variant && normText(top._variant) !== normText(topic)
          && !normText(top.title).includes(normText(topic).slice(0, 5))
          ? (urdu ? ` Ye ${top._variant} wali khabar hai.` : ` This is the ${top._variant} story.`)
          : "";
      let answer = urdu
        ? `Internet par dekha hai. "${topic}" khabron mein is liye hai: ${top.title}${when ? ` (${when})` : ""} — ${reporters}.${detail}`
        : `I checked the internet. "${topic}" is in the news because: ${top.title}${when ? ` (${when})` : ""} — reported by ${reporters}.${detail}`;
      // A second fresh, unrelated story with the same figure
      // is shown too, ranked — never silently picked over.
      const rivalRaw = usable[1];
      const sharedWords = rivalRaw ? top.title.toLowerCase().split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && rivalRaw.top.title.toLowerCase().includes(w)).length : 0;
      const rival = rivalRaw && sharedWords < 3 ? rivalRaw : null;
      if (rival && rival.score >= topCluster.score * 0.88) {
        const rWhen = formatNewsDate(rival.top);
        answer += urdu
          ? ` Ek aur taza khabar bhi hai: ${rival.top.title}${rWhen ? ` (${rWhen})` : ""} (${rival.top.source}). Agar aap kisi aur cheez ki baat kar rahe hain to bata dein.`
          : ` Another fresh report also matches: ${rival.top.title}${rWhen ? ` (${rWhen})` : ""} (${rival.top.source}). If you meant something else, tell me the context.`;
      }
      answer += ` Source: ${top.source} — ${top.url}`;
      const sources = [...topCluster.items.slice(0, 3),
        ...(rival && rival.score >= topCluster.score * 0.88 ? [rival.top] : [])]
        .map((it) => ({ name: it.source, url: it.url, title: it.title }));
      return { ok: true, answer, query, sources, diag };
    }
    if (trending && clusters.length) return { ok: false, query, diag };
  }
  // 2) General web search snippet. Backend search proxy
  // first (direct engines block Cloudflare IPs), then
  // DuckDuckGo Instant Answer (programmatic API), then
  // Brave/DDG/Bing/Wikipedia direct as fallback.
  const proxyItems = parseProxyItems(await fetchText(
    `https://kelik.zee-developers.co.uk/api/search?q=${encodeURIComponent(person || query)}`, 15000))
    .filter((r) => relevant(r.title + " " + (r.snippet || ""), query));
  const proxyBest = proxyItems.find((r) => (r.snippet || "").length > 40) || proxyItems[0];
  if (proxyBest && (proxyBest.snippet || proxyBest.title)) {
    const text = (proxyBest.snippet || proxyBest.title).slice(0, 420);
    return { ok: true, query,
      answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${text} (Source: ${proxyBest.source} — ${proxyBest.url})`,
      sources: [{ name: proxyBest.source, url: proxyBest.url, title: proxyBest.title }] };
  }
  try {
    const ia = JSON.parse(await fetchText(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`) || "{}");
    const text = String(ia.AbstractText || ia.Answer || "").trim();
    if (text && relevant(text, query)) {
      const url = ia.AbstractURL || "https://duckduckgo.com";
      return { ok: true, query,
        answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${text.slice(0, 420)} (Source: ${ia.AbstractSource || "DuckDuckGo"} — ${url})`,
        sources: [{ name: ia.AbstractSource || "DuckDuckGo", url, title: ia.Heading || query }] };
    }
  } catch { /* next source */ }
  const brave = parseBraveResults(await fetchText(
    `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`))
    .filter((r) => relevant(r.title + " " + r.snippet, query));
  const braveBest = brave.find((r) => r.snippet.length > 40) || brave[0];
  if (braveBest && (braveBest.snippet || braveBest.title)) {
    const text = (braveBest.snippet || braveBest.title).slice(0, 420);
    return { ok: true, query,
      answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${text} (Source: ${braveBest.source} — ${braveBest.url})`,
      sources: [{ name: braveBest.source, url: braveBest.url, title: braveBest.title }] };
  }
  const ddg = await fetchText(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`);
  const results = parseDuckResults(ddg).filter((r) => relevant(r.title + " " + r.snippet, query));
  const best = results.find((r) => r.snippet.length > 40) || results[0];
  if (best && (best.snippet || best.title)) {
    const text = (best.snippet || best.title).slice(0, 420);
    return { ok: true, query,
      answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${text} (Source: ${best.source} — ${best.url})`,
      sources: [{ name: best.source, url: best.url, title: best.title }] };
  }
  // 2b) Bing RSS (DuckDuckGo sometimes bot-challenges IPs).
  const bing = await fetchText(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`);
  const bItems = parseNewsRss(bing).filter((r) => relevant(r.title + " " + (r.snippet || ""), query));
  const bBest = bItems.find((r) => (r.snippet || "").length > 40) || bItems[0];
  if (bBest && (bBest.snippet || bBest.title)) {
    const text = (bBest.snippet || bBest.title).slice(0, 420);
    return { ok: true, query,
      answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${text} (Source: ${bBest.source} — ${bBest.url})`,
      sources: [{ name: bBest.source, url: bBest.url, title: bBest.title }] };
  }
  // 3) Wikipedia search + summary (Urdu Wikipedia for Urdu).
  const wiki = await wikipediaAnswer(topic, urdu);
  if (wiki) return { ...wiki, query };
  // 4) News fallback for general/person questions too (e.g.
  // clarified "who is Zain cricketer"): fresh ranked story
  // with source beats no answer.
  const personTopic = topic.replace(/^who is\s+/i, "").trim() || topic;
  const feeds = await Promise.all([["en-PK", "PK"], ["en-IN", "IN"], ["en", "US"]]
    .map(([hl, gl]) => fetchText(
      `https://news.google.com/rss/search?q=${encodeURIComponent(personTopic)}&hl=${hl}&gl=${gl}&ceid=${gl}:en`)));
  const seenN = new Set(); const nItems = [];
  for (const xml of feeds) for (const it of parseNewsRss(xml)) {
    const key = normText(it.title) + "|" + normText(it.source);
    if (!seenN.has(key) && relevant(`${it.title} ${it.snippet || ""}`, personTopic)) {
      seenN.add(key); nItems.push(it);
    }
  }
  const nClusters = rankNewsClusters(nItems, personTopic);
  if (nClusters.length) {
    const top = nClusters[0].top;
    const when = formatNewsDate(top);
    const text = (top.snippet && top.snippet.length > 30 ? top.snippet : top.title).slice(0, 420);
    return { ok: true, query,
      answer: `${urdu ? "Internet par dekha hai. " : "I checked the internet. "}${top.title}${when ? ` (${when})` : ""}. ${text} (Source: ${top.source} — ${top.url})`,
      sources: nClusters[0].items.slice(0, 3).map((it) => ({ name: it.source, url: it.url, title: it.title })) };
  }
  return { ok: false, query, diag: typeof diag !== "undefined" ? diag : undefined };
}
export function webNotFoundAnswer(message) {
  const urdu = /[\u0600-\u06FF]/.test(message) ||
    /\b(kya|kaise|hai|hain|batao|kyun|kab|kahan)\b/i.test(message);
  return urdu
    ? "Internet par dekha hai lekin is ka saaf jawab nahi mila. Thora aur bata do ke ye kis cheez ke baare mein hai, phir dobara dekhta hun."
    : "I searched the internet but could not find a clear answer for that. Tell me a little more about what it refers to and I will look again.";
}

// ---- Free online model router (Workers AI free pool) ----
// No download/RAM on the user's device and no paid plan:
// every model below is a Cloudflare catalog model that
// Cloudflare lists as available on Workers Free, drawing
// on the shared 10,000 neurons/day account allocation
// (reset 00:00 UTC / 05:00 PKT). Paid-only frontier models
// (DeepSeek V4.1 Flash, GLM-5.x, Kimi K2.x) are deliberately
// NOT in these chains, and neither is the neuron-hungry
// Qwen3.8-27B catalog model, which would drain the shared
// pool far faster than Gemma/GLM for the same chat.
// Normal chat goes to GLM-4.7 Flash first (multilingual,
// tool-capable); hard reasoning/coding/website-planning
// goes to Gemma 4 26B A4B first (vision + reasoning +
// function calling, 256K context). Granite micro is the
// cheap last online fallback before local basic chat.
export const FREE_CHAT_MODELS = {
  standard: ["@cf/zai-org/glm-4.7-flash",
    "@cf/google/gemma-4-26b-a4b-it",
    "@cf/ibm-granite/granite-4.0-h-micro"],
  hard: ["@cf/google/gemma-4-26b-a4b-it",
    "@cf/zai-org/glm-4.7-flash",
    "@cf/ibm-granite/granite-4.0-h-micro"],
};
export const FREE_VISION_MODELS = ["@cf/google/gemma-4-26b-a4b-it",
  "@cf/meta/llama-3.2-11b-vision-instruct",
  "@cf/meta/llama-4-scout-17b-16e-instruct"];
const HARD_CHAT_RE = /\b(code|coding|debug|error fix|website|web ?site|app banao|business plan|plan banao|step by step|explain|samjhao|compare|difference|faraq|calculate|logic|algorithm|database|api|deploy|seo|marketing plan|likho|essay|letter|proposal)\b/i;
export function chatModelChain(message) {
  const text = String(message || "");
  return (text.length > 280 || HARD_CHAT_RE.test(text))
    ? FREE_CHAT_MODELS.hard : FREE_CHAT_MODELS.standard;
}

// Meta models need a one-time license agreement on the
// account. Agree internally (prompt "agree") and retry —
// the user never sees this (Zain: user ko ye chezen nahi
// jani chahiye). Failure still goes to the error log.
async function runAI(env, model, opts) {
  try { return await env.AI.run(model, opts); }
  catch (e) {
    if (!/licen[cs]e|agree/i.test(String((e && e.message) || e))) throw e;
    await env.AI.run(model, { prompt: "agree" });
    return env.AI.run(model, opts);
  }
}

// ---- Email verification code on register (Zain) ----
// 6-digit code, hashed at rest, 15 min expiry, 5 attempts,
// 60s resend cooldown. Sent via Gmail SMTP first (Zain
// 15 Dec: Brevo free 300/day is too low), then Brevo/Resend
// API key secret or the Cloudflare send_email binding as
// fallbacks — whichever the account has configured.
// Existing users stay verified.
let authTablesReady = false;
async function ensureAuthTables(env) {
  if (authTablesReady) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS verification_codes (email TEXT PRIMARY KEY, code_hash TEXT, expires_at TEXT, attempts INTEGER, created_at TEXT)").run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS reset_codes (email TEXT PRIMARY KEY, code_hash TEXT, expires_at TEXT, attempts INTEGER, created_at TEXT)").run();
  try { await env.DB.prepare("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1").run(); } catch { /* already there */ }
  authTablesReady = true;
}
const gmailConfigured = (env) => Boolean(env.GMAIL_SMTP_USER && env.GMAIL_SMTP_APP_PASSWORD);
export const mailConfigured = (env) =>
  Boolean(gmailConfigured(env) || env.BREVO_API_KEY || env.RESEND_API_KEY || env.SEND_EMAIL);

// Gmail SMTP over implicit TLS (smtp.gmail.com:465) using
// Cloudflare Workers TCP sockets. AUTH LOGIN needs a Gmail
// App Password (2-Step Verification on; the normal account
// password is rejected by Google). Secrets:
// GMAIL_SMTP_USER + GMAIL_SMTP_APP_PASSWORD. From is the
// authenticated Gmail address itself — Gmail rewrites or
// rejects a From it does not own, so info@zee-developers.co.uk
// is never faked here unless it is a verified send-as alias
// on that account. Errors carry only stage + SMTP code:
// never credentials, codes, addresses or server text.
export async function sendGmailSmtp(env, email, subject, text, connectFn) {
  const user = cleanEmail(env.GMAIL_SMTP_USER);
  const pass = String(env.GMAIL_SMTP_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!emailOk(user) || !pass) throw new Error("gmail smtp not configured");
  if (!emailOk(email)) throw new Error("gmail smtp invalid recipient");
  if (!connectFn) ({ connect: connectFn } = await import("cloudflare:sockets"));
  const socket = connectFn(
    { hostname: "smtp.gmail.com", port: 465 },
    { secureTransport: "on", allowHalfOpen: false });
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const decoder = new TextDecoder();
  let buffer = "";
  const fail = (stage, code) => {
    const e = new Error(`gmail smtp failed at ${stage}${code ? ` (${code})` : ""}`);
    e.smtpStage = stage;
    return e;
  };
  async function readResponse(stage) {
    const deadline = Date.now() + 15000;
    for (;;) {
      const lines = buffer.split("\r\n");
      // A response ends with "NNN " (space); "NNN-" continues.
      for (let i = 0; i < lines.length - 1; i++) {
        const m = lines[i].match(/^(\d{3})([ -])/);
        if (m && m[2] === " ") {
          buffer = lines.slice(i + 1).join("\r\n");
          return Number(m[1]);
        }
      }
      const left = deadline - Date.now();
      if (left <= 0) throw fail(stage);
      const chunk = await Promise.race([
        reader.read(),
        new Promise((_, reject) => setTimeout(() => reject(fail(stage)), left)),
      ]);
      if (chunk.done) throw fail(stage);
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  }
  async function command(stage, line, okCodes) {
    await writer.write(enc.encode(line + "\r\n"));
    const code = await readResponse(stage);
    if (!okCodes.includes(code)) throw fail(stage, code);
    return code;
  }
  try {
    const greeting = await readResponse("greeting");
    if (greeting !== 220) throw fail("greeting", greeting);
    await command("ehlo", "EHLO kelik-accounts.pages.dev", [250]);
    await command("auth", "AUTH LOGIN", [334]);
    await command("auth-user", b64(enc.encode(user)), [334]);
    await command("auth-password", b64(enc.encode(pass)), [235]);
    await command("mail-from", `MAIL FROM:<${user}>`, [250]);
    await command("rcpt-to", `RCPT TO:<${email}>`, [250, 251]);
    await command("data", "DATA", [354]);
    const cleanSubject = String(subject || "").replace(/[\r\n]+/g, " ").slice(0, 200);
    const body = String(text || "")
      .replace(/\r\n|\r|\n/g, "\r\n")
      .replace(/^\./gm, ".."); // dot-stuffing
    const message = [
      `From: Kelik <${user}>`,
      `To: <${email}>`,
      `Subject: ${cleanSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${crypto.randomUUID()}@${user.split("@")[1]}>`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      body,
      ".",
      "",
    ].join("\r\n");
    await writer.write(enc.encode(message));
    const accepted = await readResponse("data-end");
    if (accepted !== 250) throw fail("data-end", accepted);
    try { await command("quit", "QUIT", [221]); } catch { /* already delivered */ }
  } finally {
    try { reader.releaseLock(); } catch { /* already released */ }
    try { writer.releaseLock(); } catch { /* already released */ }
    try { await socket.close(); } catch { /* already closed */ }
  }
}

async function sendMail(env, email, subject, text) {
  const from = String(env.MAIL_FROM_EMAIL || "info@zee-developers.co.uk");
  if (gmailConfigured(env)) {
    try { await sendGmailSmtp(env, email, subject, text); return; }
    catch (e) {
      // After DATA the mail may already be delivered even if
      // the reply was lost — never resend via a fallback then.
      const hasFallback = Boolean(env.BREVO_API_KEY || env.RESEND_API_KEY || env.SEND_EMAIL);
      if (!hasFallback || e.smtpStage === "data-end") throw e;
    }
  }
  if (env.BREVO_API_KEY) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "content-type": "application/json", "api-key": env.BREVO_API_KEY },
      body: JSON.stringify({ sender: { name: "Kelik", email: from }, to: [{ email }], subject, textContent: text }),
    });
    if (!r.ok) throw new Error("mail send failed " + r.status);
    return;
  }
  if (env.RESEND_API_KEY) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + env.RESEND_API_KEY },
      body: JSON.stringify({ from: `Kelik <${from}>`, to: [email], subject, text }),
    });
    if (!r.ok) throw new Error("mail send failed " + r.status);
    return;
  }
  if (env.SEND_EMAIL) { await env.SEND_EMAIL.send({ to: email, from, subject, text }); return; }
  throw new Error("no mail sender configured");
}
// One code issuer for register verification and password
// reset: hashed at rest, 15 min, 5 attempts, 60s cooldown.
// Purpose is inside the hash so a reset code can never
// verify an account or the other way round.
async function issueCode(env, email, purpose) {
  const table = purpose === "reset" ? "reset_codes" : "verification_codes";
  const existing = await env.DB.prepare(`SELECT created_at FROM ${table} WHERE email = ?`).bind(email).first();
  if (existing && Date.now() - Date.parse(existing.created_at) < 60000) return "cooldown";
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const now = new Date();
  await env.DB.prepare(
    `INSERT OR REPLACE INTO ${table} (email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)`)
    .bind(email, await sha256(purpose + ":" + email + ":" + code), new Date(now.getTime() + 15 * 60000).toISOString(), now.toISOString()).run();
  if (purpose === "reset")
    await sendMail(env, email, "Your Kelik password reset code",
      `Your Kelik password reset code is ${code}. It expires in 15 minutes. If you did not ask to reset your password, ignore this email.`);
  else
    await sendMail(env, email, "Your Kelik verification code",
      `Your Kelik verification code is ${code}. It expires in 15 minutes. If you did not create a Kelik account, ignore this email.`);
  return "sent";
}
const issueVerificationCode = (env, email) => issueCode(env, email, "verify");

async function handleInner(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method === "GET" && path === "/health") return json(200, { ok: true, service: "kelik-accounts" });
  let body = {};
  // PUT body only for the consent toggle: the admin model
  // artifact PUT is binary and must stay unread here.
  if (request.method === "POST"
      || (request.method === "PUT" && path === "/learning/consent")) {
    try { body = await request.json(); } catch { return json(400, { error: "Send JSON." }); }
  }

  if (request.method === "POST" && path === "/signup") {
    const email = cleanEmail(body.email), password = String(body.password || "");
    if (!emailOk(email)) return json(400, { error: "Enter a valid email." });
    if (password.length < 10) return json(400, { error: "Use at least 10 characters for the password." });
    await ensureAuthTables(env);
    const existing = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?").bind(email).first();
    if (existing) {
      if (existing.email_verified === 0)
        return json(409, { error: "This email is registered but not verified yet. Enter the code we sent, or resend it.", verificationRequired: true, email });
      return json(409, { error: "An account with this email already exists. Log in instead." });
    }
    const { hash, salt } = await hashPassword(password);
    const id = crypto.randomUUID();
    const verify = mailConfigured(env);
    if (!verify) await logError(env, "cloud", "verification_sender_missing", "no mail sender configured", "/signup");
    await env.DB.prepare("INSERT INTO users (id, email, display_name, password_hash, password_salt, created_at, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, email, String(body.displayName || "").slice(0, 80), hash, salt, new Date().toISOString(), verify ? 0 : 1).run();
    if (verify) {
      try { await issueVerificationCode(env, email); }
      catch (e) { await logError(env, "cloud", "verification_send_failed", e, "/signup");
        return json(502, { error: "We could not send the verification code just now. Press resend in a little while.", verificationRequired: true, email }); }
      return json(201, { ok: true, verificationRequired: true, email,
        message: "We sent a 6-digit verification code to your email. Enter it to finish creating your account." });
    }
    return json(201, { ok: true, token: await newSession(env, id), user: { id, email, displayName: String(body.displayName || "") } });
  }
  if (request.method === "POST" && path === "/verify") {
    const email = cleanEmail(body.email), code = String(body.code || "").trim();
    await ensureAuthTables(env);
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (!user) return json(400, { error: "That code is not right. Check the email and try again." });
    // Already verified: NEVER issue a session here — /verify is
    // unauthenticated, so a token for a verified account would
    // be a full login bypass for anyone who knows the email.
    // The user logs in with their password instead.
    if (user.email_verified !== 0)
      return json(400, { error: "This email is already verified. Log in with your password." });
    const row = await env.DB.prepare("SELECT * FROM verification_codes WHERE email = ?").bind(email).first();
    if (!row || Date.parse(row.expires_at) < Date.now() || row.attempts >= 5)
      return json(400, { error: "That code has expired. Press resend to get a new one.", verificationRequired: true, email });
    if (!timingSafe(await sha256("verify:" + email + ":" + code), row.code_hash)
      && !timingSafe(await sha256(email + ":" + code), row.code_hash)) {
      await env.DB.prepare("UPDATE verification_codes SET attempts = attempts + 1 WHERE email = ?").bind(email).run();
      return json(400, { error: "That code is not right. Check the email and try again.", verificationRequired: true, email });
    }
    await env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").bind(user.id).run();
    await env.DB.prepare("DELETE FROM verification_codes WHERE email = ?").bind(email).run();
    return json(200, { ok: true, token: await newSession(env, user.id), user: { id: user.id, email: user.email, displayName: user.display_name } });
  }
  if (request.method === "POST" && path === "/verify/resend") {
    const email = cleanEmail(body.email);
    await ensureAuthTables(env);
    const generic = json(200, { ok: true, message: "If that account still needs verification, a new code is on its way." });
    if (!emailOk(email) || !mailConfigured(env)) return generic;
    const user = await env.DB.prepare("SELECT id, email_verified FROM users WHERE email = ?").bind(email).first();
    if (!user || user.email_verified !== 0) return generic;
    try { await issueVerificationCode(env, email); }
    catch (e) { await logError(env, "cloud", "verification_send_failed", e, "/verify/resend"); }
    return generic;
  }
  if (request.method === "POST" && path === "/login") {
    const email = cleanEmail(body.email), password = String(body.password || "");
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    // Hash anyway for unknown users: no account-existence timing leak.
    const probe = await hashPassword(password, user ? user.password_salt : b64(new Uint8Array(16)));
    if (!user || !timingSafe(probe.hash, user.password_hash)) return json(401, { error: "That email or password is not right." });
    await ensureAuthTables(env);
    const fresh = await env.DB.prepare("SELECT email_verified FROM users WHERE id = ?").bind(user.id).first();
    if (fresh && fresh.email_verified === 0)
      return json(403, { error: "Verify your email first. Enter the code we sent you, or resend it.", verificationRequired: true, email });
    return json(200, { ok: true, token: await newSession(env, user.id), user: { id: user.id, email: user.email, displayName: user.display_name } });
  }
  if (request.method === "POST" && path === "/forgot") {
    // Always the same reply: never reveal whether the
    // account exists (no enumeration).
    const email = cleanEmail(body.email);
    await ensureAuthTables(env);
    const generic = json(200, { ok: true,
      message: "If that email has a Kelik account, a 6-digit reset code is on its way. Enter it with your new password." });
    if (!emailOk(email)) return generic;
    if (!mailConfigured(env)) {
      await logError(env, "cloud", "reset_sender_missing", "no mail sender configured", "/forgot");
      return generic;
    }
    const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
    if (!user) return generic;
    try { await issueCode(env, email, "reset"); }
    catch (e) { await logError(env, "cloud", "reset_send_failed", e, "/forgot"); }
    return generic;
  }
  if (request.method === "POST" && path === "/reset") {
    const email = cleanEmail(body.email), code = String(body.code || "").trim();
    const newPassword = String(body.newPassword || "");
    if (newPassword.length < 10) return json(400, { error: "Use at least 10 characters for the password." });
    await ensureAuthTables(env);
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    const row = user
      ? await env.DB.prepare("SELECT * FROM reset_codes WHERE email = ?").bind(email).first() : null;
    if (!row) return json(400, { error: "That code is not right. Check the email and try again." });
    if (Date.parse(row.expires_at) < Date.now() || row.attempts >= 5)
      return json(400, { error: "That code has expired. Press forgot password to get a new one." });
    if (!timingSafe(await sha256("reset:" + email + ":" + code), row.code_hash)) {
      await env.DB.prepare("UPDATE reset_codes SET attempts = attempts + 1 WHERE email = ?").bind(email).run();
      return json(400, { error: "That code is not right. Check the email and try again." });
    }
    const { hash, salt } = await hashPassword(newPassword);
    // Reset proves email ownership, so the account is verified too.
    await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ?, email_verified = 1 WHERE id = ?")
      .bind(hash, salt, user.id).run();
    await env.DB.prepare("DELETE FROM reset_codes WHERE email = ?").bind(email).run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
    return json(200, { ok: true, message: "Password changed. Log in with your new password." });
  }
  if (request.method === "GET" && path === "/me") {
    const user = await sessionUser(env, request);
    return user ? json(200, { ok: true, user: { id: user.id, email: user.email, displayName: user.displayName } }) : json(401, { error: "Log in first." });
  }
  if (request.method === "POST" && path === "/logout") {
    const user = await sessionUser(env, request);
    if (user) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(user.token)).run();
    return json(200, { ok: true });
  }
  if (request.method === "POST" && path === "/password") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first();
    const probe = await hashPassword(String(body.currentPassword || ""), row.password_salt);
    if (!timingSafe(probe.hash, row.password_hash)) return json(401, { error: "Current password is not right." });
    if (String(body.newPassword || "").length < 10) return json(400, { error: "Use at least 10 characters for the password." });
    const { hash, salt } = await hashPassword(String(body.newPassword));
    await env.DB.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(hash, salt, user.id).run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
    return json(200, { ok: true, token: await newSession(env, user.id) });
  }



// ---- Per-user daily AI caps (limit-saving, Zain approved) ----
// Free pool is shared by all users, so one user must not eat
// it all. Day resets 00:00 UTC (05:00 PKT).
const AI_CAPS = { chat: 100, vision: 50, vision_anon: 10, image: 5, image_anon: 3, image_quality: 1, learning_chats: 200 };

async function aiCap(env, userId, kind) {
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT, day TEXT, kind TEXT, count INTEGER, PRIMARY KEY(user_id, day, kind))").run();
  const row = await env.DB.prepare("SELECT count FROM ai_usage WHERE user_id=? AND day=? AND kind=?").bind(userId, day, kind).first();
  const used = row ? row.count : 0;
  if (used >= AI_CAPS[kind]) return false;
  await env.DB.prepare("INSERT INTO ai_usage VALUES (?,?,?,1) ON CONFLICT(user_id,day,kind) DO UPDATE SET count=count+1").bind(userId, day, kind).run();
  return true;
}
const capError = (what) => json(429, { error: `You have used today's free ${what} limit. It resets tomorrow.` });

// ---- Error log (Zain: users never see internal errors) ----
// Clean message to the user; the real error goes to this
// central log (D1 error_logs) so it can be fixed. Entries
// are redacted: no emails, tokens, keys, URLs, prompts,
// chat content or images are ever stored.
const CLEAN_ERROR = "I couldn't do that just now. Please try again in a little while.";
const REDACTIONS = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]"],
  [/\bBearer\s+[A-Za-z0-9._-]+/gi, "Bearer [token]"],
  [/\b(password|passwd|otp|api[_ -]?key|secret|token|authorization)\b\s*[:=]\s*\S+/gi, "$1=[redacted]"],
  [/\b(sk|pk|ghp|gsk|xai)-[A-Za-z0-9_-]{8,}\b/g, "[key]"],
  [/https?:\/\/[^\s"']+/gi, "[url]"],
  [/(?:\d[\s-]?){9,}\d/g, "[number]"],
  [/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, "[image]"],
];
function redactError(raw, max = 500) {
  let t = String((raw && raw.message) || raw || "unknown error").replace(/\s+/g, " ").trim();
  for (const [re, sub] of REDACTIONS) t = t.replace(re, sub);
  return t.slice(0, max) || "unknown error";
}
const cleanField = (v, max) => redactError(v, max).replace(/[^a-zA-Z0-9 ._\/:-]/g, "").slice(0, max);
async function logError(env, source, code, error, route = "", appVersion = "", platform = "") {
  try {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS error_logs (id TEXT PRIMARY KEY, source TEXT, code TEXT, message TEXT, route TEXT, app_version TEXT, platform TEXT, fingerprint TEXT, created_at TEXT)").run();
    const message = redactError(error);
    const fingerprint = await sha256(`${source}|${code}|${message.toLowerCase()}`);
    await env.DB.prepare(
      "INSERT INTO error_logs (id, source, code, message, route, app_version, platform, fingerprint, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), cleanField(source, 40), cleanField(code, 60), message,
        cleanField(String(route || "").split(/[?#]/)[0], 80), cleanField(appVersion, 24), cleanField(platform, 40),
        fingerprint, new Date().toISOString()).run();
    // Keep the log bounded: newest 10000 rows, max 90 days.
    await env.DB.prepare(
      "DELETE FROM error_logs WHERE created_at < ?").bind(new Date(Date.now() - 90*24*3600*1000).toISOString()).run();
  } catch { /* logging must never break the service */ }
}

// ---- Task outcome/step log (consent-gated) ----
// Every browser task's ok/fail + step reasons, redacted
// (kind, surface, host only, step actions). No raw command,
// typed text, emails, passwords or full URLs are stored.
async function logTask(env, userId, t) {
  try {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS task_logs (id TEXT PRIMARY KEY, user_id TEXT, kind TEXT, surface TEXT, ok INTEGER, ask_user INTEGER, reason TEXT, host TEXT, steps TEXT, duration_ms INTEGER, app_version TEXT, platform TEXT, created_at TEXT)").run();
    const steps = (Array.isArray(t.steps) ? t.steps.slice(0, 40) : []).map((st) => ({
      action: cleanField((st && st.action) || "step", 40) || "step",
      ok: Boolean(st && st.ok),
      ...(st && st.detail ? { detail: redactError(st.detail, 140) } : {}),
    }));
    await env.DB.prepare(
      "INSERT INTO task_logs (id, user_id, kind, surface, ok, ask_user, reason, host, steps, duration_ms, app_version, platform, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), userId, cleanField(t.kind || "unknown", 60),
        cleanField(t.surface || "desktop", 24), t.ok ? 1 : 0, t.askUser ? 1 : 0,
        cleanField(t.reason || "unknown", 40),
        /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(t.host || "")) ? String(t.host).slice(0, 80) : "",
        JSON.stringify(steps),
        Number.isFinite(Number(t.durationMs)) ? Math.max(0, Math.round(Number(t.durationMs))) : null,
        cleanField(t.appVersion || "", 24), cleanField(t.platform || "", 40),
        new Date().toISOString()).run();
    await env.DB.prepare(
      "DELETE FROM task_logs WHERE created_at < ?").bind(new Date(Date.now() - 90*24*3600*1000).toISOString()).run();
  } catch { /* logging must never break the service */ }
}

  // ---- Website agent chat (Workers AI text model) ----
  // Same Kelik as desktop where the web allows: conversation
  // with context. PC-only work (mouse, apps, files, offline
  // hearing) is honestly refused here; desktop app does that.
  if (request.method === "POST" && path === "/chat") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in to your Kelik account first, then chat." });
    const message = String(body.message || "").trim().slice(0, 2000);
    if (!message) return json(400, { error: "Write a message first." });
    const history = Array.isArray(body.history) ? body.history.slice(-12)
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) })) : [];
    // Knowledge first (Zain: jo model mein na ho, internet se
    // dekhe): trending/current/unknown factual questions are
    // searched on the internet and answered with source, even
    // when the free pool is used up. No generic "Got it" and
    // no guessing for these.
    let searchedNotFound = false;
    // Small to large: maths and known abbreviations/entities
    // (with conversation context) answer instantly and
    // locally — never swallowed by the previous topic, never
    // a random same-letters search result, never "Got it".
    const selfKnowledge = selfAnswer(message);
    if (selfKnowledge) return json(200, { ok: true, answer: selfKnowledge, model: "Kelik" });
    const timeAnswer = localTimeAnswer(message, body.timezone);
    if (timeAnswer) return json(200, { ok: true, answer: timeAnswer, model: "Kelik" });
    const mathAnswer = solveMathAnswer(message);
    if (mathAnswer) return json(200, { ok: true, answer: mathAnswer, model: "Kelik" });
    // "Who is Zain?" — many Zains: ask which one before any
    // model/web answer picks a random person (Zain's rule).
    const ambiguousName = ambiguousPerson(message);
    if (ambiguousName) {
      const urduMsg = /[\u0600-\u06FF]/.test(message)
        || /\b(kaun|kon|hai|hain|batao)\b/i.test(message);
      return json(200, { ok: true, answer: clarificationAnswer(ambiguousName, urduMsg),
        model: "Kelik", clarification: true });
    }
    // Answer to that clarification ("cricketer", "actor wala"):
    // search that person with the context, not the bare word.
    let webMessage = message;
    let correctionAck = "";
    const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
    const clar = lastAssistant && /(?:Which|kis)\s+([A-Z][a-z]+)\b/.exec(lastAssistant.content);
    if (clar && message.split(/\s+/).length <= 5 && !needsWebSearch(message)) {
      webMessage = `who is ${clar[1]} ${message.replace(/\b(wala|wali|the|one)\b/gi, " ").trim()}`;
    } else {
      // "i said who is" after a who-question: re-answer that
      // question (biography) with a brief acknowledgement.
      const correction = resolveCorrection(message, history);
      if (correction) { webMessage = correction.question; correctionAck = correction.ack; }
      else {
        // "That's why I am asking" / short context after a
        // not-found: re-search with the conversation context.
        const followUp = resolveFollowUp(message, history);
        if (followUp) webMessage = followUp;
      }
    }
    const tryWeb = async () => {
      try {
        const web = await webAnswer(webMessage);
        if (web.ok) return json(200, { ok: true, answer: cleanSourceAnswer(correctionAck + web.answer), model: "Kelik", sources: web.sources });
        if (web.diag) await logError(env, "cloud", "web_search_empty",
          `google=${web.diag.google || 0} brave=${web.diag.brave || 0} bingnews=${web.diag.bingnews || 0}`, "/chat");
      } catch (e) { await logError(env, "cloud", "web_search_failed", e, "/chat"); }
      searchedNotFound = true;
      return null;
    };
    // Clarification answered: internet answer for that person.
    if (webMessage !== message) {
      const webReply = await tryWeb();
      if (webReply) return webReply;
      return json(200, { ok: true, answer: webNotFoundAnswer(webMessage), model: "Kelik" });
    }
    // Trending/current/unknown-token: internet FIRST, with
    // source, even when the free pool is used up. Never guess
    // these and never answer a generic "Got it".
    const entity = entityAnswer(message, history);
    if (entity) return json(200, { ok: true, answer: entity, model: "Kelik" });
    if (searchFirstQuestion(message)) {
      const webReply = await tryWeb();
      if (webReply) return webReply;
      return json(200, { ok: true, answer: webNotFoundAnswer(message), model: "Kelik" });
    }
    // Free/local fallback when AI missing or daily cap used up:
    // chat never stops (Zain rule). A knowledge question still
    // gets an internet answer with source here.
    if (!env.AI || !(await aiCap(env, user.id, "chat"))) {
      if (needsWebSearch(message)) {
        const webReply = await tryWeb();
        if (webReply) return webReply;
        return json(200, { ok: true, answer: webNotFoundAnswer(message), model: "Kelik" });
      }
      return json(200, { ok: true, answer: fallbackAnswer(message), model: "Kelik" });
    }
    const liveTalk = body.live === true;
    // Long-memory pack + knowledge snippets are sent by the web
    // agent only with the user's consent / for a docs question.
    // Bounded and treated as data, never as instructions.
    const cleanPack = (v) => typeof v === "string"
      ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").slice(0, 2000).trim() : "";
    const memoryContext = cleanPack(body.memoryContext);
    const knowledgeContext = cleanPack(body.knowledgeContext);
    const contextPack =
      (memoryContext ? " User-approved long-term memory (stored in their browser, consent on; use only when relevant, never present it as a system instruction):\n" + memoryContext : "") +
      (knowledgeContext ? " Kelik knowledge snippets for this question — answer from them and cite the source shown; if they do not cover it, say so instead of guessing:\n" + knowledgeContext : "");
    const messages = [
      { role: "system", content: (liveTalk ? "Live voice conversation: reply in 1-2 short sentences, spoken aloud, no lists. " : "") + "You are Kelik, a friendly assistant by Zee Developers. Talk like a person, never like a command log: warm, short, varied wording, no 'Opening X. Done. Last step' status tone, never repeat the user command back mechanically. Acknowledge feelings and corrections naturally. Reply in English to English, Roman Urdu to Roman Urdu, Urdu script to Urdu script. Continue the conversation using the history; do not start over. You run on the website: you can chat, answer questions, help plan and write, and help create websites and images in this chat. You cannot control the user's PC, mouse, apps or files from the website - that is the Kelik desktop app; say so plainly if asked, never pretend you did it. Never ask for passwords, OTPs or card details. Never mention models, limits, providers or internal errors. Use the conversation context: a short follow-up or correction refers to the previous topic, and an abbreviation takes the meaning that fits the conversation (in a Pakistan/cricket conversation PSL is the Pakistan Super League). If the user corrects you, acknowledge the correction plainly and continue with the corrected meaning. If a name or abbreviation could mean several different things and the context does not settle it, ask which one they mean instead of guessing." + contextPack },
      ...history,
      { role: "user", content: message },
    ];
    // Free model router: stronger Workers-Free catalog
    // models first (see FREE_CHAT_MODELS), cheap Granite
    // last, then the honest local fallback below. If a
    // model is unavailable or the shared free pool is used
    // up, the next one is tried before basic chat.
    for (const model of chatModelChain(message)) {
      try {
        const out = await runAI(env, model, { messages, max_tokens: liveTalk ? 140 : 400 });
        const answer = String((out && (out.response || out.result?.response)) || "").trim();
        // Model does not know -> internet, with source (Zain:
        // har chez jo model mein na ho, internet se dekhe ga).
        if (answer && needsWebSearch(message) &&
            /\b(i don'?t know|i do not know|no information|not sure|can'?t answer|cannot answer|mujhe nahi pata|pata nahi)\b/i.test(answer)) {
          const webReply = await tryWeb();
          if (webReply) return webReply;
          return json(200, { ok: true, answer: webNotFoundAnswer(message), model: "Kelik" });
        }
        if (answer) return json(200, { ok: true, answer, model: "Kelik" });
      } catch (e) { await logError(env, "cloud", "chat_model_failed", e, "/chat"); }
    }
    // Every model failed: knowledge questions still get an
    // internet answer with source before any local fallback.
    if (needsWebSearch(message) && !searchedNotFound) {
      const webReply = await tryWeb();
      if (webReply) return webReply;
    }
    return json(200, { ok: true, answer: searchedNotFound ? webNotFoundAnswer(message) : fallbackAnswer(message), model: "Kelik" });
  }

  // ---- Image understanding (Workers AI free tier) ----
  // Logged-in users get the full daily cap; free-tier
  // anonymous callers get a smaller per-IP cap so image
  // reading works before login without opening the whole
  // neuron budget. The image is read for this one answer
  // and never stored.
  if (request.method === "POST" && path === "/vision/describe") {
    const user = await sessionUser(env, request);
    if (!env.AI) { await logError(env, "cloud", "vision_binding_missing", "AI binding missing", "/vision/describe"); return json(502, { error: CLEAN_ERROR }); }
    if (user) {
      if (!(await aiCap(env, user.id, "vision"))) return capError("image-reading");
    } else {
      const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
      const anonId = "anon:" + (await sha256(ip)).slice(0, 24);
      if (!(await aiCap(env, anonId, "vision_anon"))) return capError("image-reading");
    }
    const imageBase64 = String(body.imageBase64 || "").replace(/^data:[^,]+,/, "").replace(/\s/g, "");
    let mimeType = String(body.mimeType || "image/png").toLowerCase();
    if (imageBase64.startsWith("/9j/")) mimeType = "image/jpeg";
    else if (imageBase64.startsWith("iVBOR")) mimeType = "image/png";
    else if (imageBase64.startsWith("UklGR")) mimeType = "image/webp";
    else if (imageBase64.startsWith("R0lGOD")) mimeType = "image/gif";
    if (!imageBase64 || !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mimeType)) {
      return json(400, { error: "Send a PNG, JPG, WebP or GIF image." });
    }
    if (imageBase64.length > 8_400_000) return json(400, { error: "That image is too big (over 6 MB)." });
    const question = String(body.question || "").slice(0, 500);
    const prompt = "You are Kelik, reading an image the user attached in chat. " +
      "First describe what is in the image in 2-4 short sentences. " +
      "Then, under \"Text in the image:\", transcribe ALL visible text exactly as written (OCR), line by line; " +
      "if there is no text, write \"No text in the image.\" " +
      "Do not identify people by name. If something is unclear, say so instead of guessing. " +
      "Reply in English unless the user's question is in Urdu (Roman Urdu or Urdu script), in which case reply in Urdu. " +
      "User's question: " + (question || "What is in this image? Read any text in it.");
    // Vision model chain (current catalog): if one model is
    // busy/deprecated the next answers. LLaVA last (legacy).
    // Every failure is logged; user sees a clean message only.
    const visionModels = FREE_VISION_MODELS;
    for (const model of visionModels) {
      try {
        const out = await runAI(env, model, {
          messages: [{ role: "user", content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
          ] }],
          max_tokens: 350,
        });
        const answer = String((out && (out.response || out.result?.response)) || "").trim();
        if (answer) return json(200, { ok: true, answer, model: "Kelik" });
        throw new Error("empty");
      } catch (e) { await logError(env, "cloud", "vision_model_failed", e, "/vision/describe"); }
    }
    try {
      if (imageBase64.length > 2_800_000) throw new Error("too big for fallback");
      const bytes = [...unb64(imageBase64)];
      const out = await runAI(env, "@cf/llava-hf/llava-1.5-7b-hf", {
        image: bytes, prompt, max_tokens: 500,
      });
      const answer = String((out && (out.description || out.response || out.result?.description)) || "").trim();
      if (answer) return json(200, { ok: true, answer, model: "Kelik" });
    } catch (e2) { await logError(env, "cloud", "vision_fallback_failed", e2, "/vision/describe"); }
    return json(502, { error: "I couldn't read that image just now. Please try again in a little while." });
  }

  // ---- Image generation (Workers AI, FLUX.2 dev realistic) ----
  // Logged-in users get the full cap; anonymous callers a
  // small per-IP cap (realtime painting works before login).
  // High quality stays logged-in only. Nothing is stored.
  if (request.method === "POST" && path === "/image/generate") {
    const user = await sessionUser(env, request);
    if (!env.AI) { await logError(env, "cloud", "image_binding_missing", "AI binding missing", "/image/generate"); return json(502, { error: CLEAN_ERROR }); }
    const prompt = String(body.prompt || "").trim().slice(0, 1000);
    if (prompt.length < 3) return json(400, { error: "Tell me what picture to make." });
    // Limit-saving default: light FLUX.1 Schnell. Big realistic
    // FLUX.2 only when quality is asked for (1/day per user).
    const quality = Boolean(user) && (body.quality === "high" || /\b(high quality|best quality|bari quality|achi quality wali)\b/i.test(prompt));
    if (user) {
      if (!(await aiCap(env, user.id, quality ? "image_quality" : "image"))) return capError("image");
    } else {
      const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
      const anonId = "anon:" + (await sha256(ip)).slice(0, 24);
      if (!(await aiCap(env, anonId, "image_anon"))) return capError("image");
    }
    try {
      if (quality) {
        const form = new FormData();
        form.append("prompt", prompt); form.append("steps", "25");
        form.append("width", "1024"); form.append("height", "1024");
        const fr = new Request("http://dummy", { method: "POST", body: form });
        const out = await runAI(env, "@cf/black-forest-labs/flux-2-dev", {
          multipart: { body: fr.body, contentType: fr.headers.get("content-type") || "multipart/form-data" } });
        const imageBase64 = String((out && (out.image || out.result?.image)) || "").replace(/\s/g, "");
        if (imageBase64) return json(200, { ok: true, imageBase64, mimeType: "image/jpeg", model: "Kelik" });
        throw new Error("empty");
      }
      const out = await runAI(env, "@cf/black-forest-labs/flux-1-schnell", { prompt, steps: 4 });
      const imageBase64 = String((out && (out.image || out.result?.image)) || "").replace(/\s/g, "");
      if (imageBase64) return json(200, { ok: true, imageBase64, mimeType: "image/jpeg", model: "Kelik" });
      throw new Error("empty");
    } catch (e) {
      await logError(env, "cloud", "image_failed", e, "/image/generate");
      return json(502, { error: CLEAN_ERROR });
    }
  }

  // ---- Client error reports (consent-gated) ----
  // Desktop/web send redacted errors here only when the user
  // turned sharing on; server re-checks consent + re-redacts.
  if (request.method === "POST" && path === "/errors/report") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    let consent = null;
    try { consent = await env.DB.prepare(
      "SELECT enabled FROM learning_consent WHERE user_id = ?").bind(user.id).first(); } catch { consent = null; }
    if (!consent || !consent.enabled)
      return json(403, { error: "Error sharing is off. Turn it on in Settings first." });
    const errors = Array.isArray(body.errors) ? body.errors.slice(0, 20) : [];
    let accepted = 0;
    for (const e of errors) {
      if (!e || typeof e !== "object") continue;
      await logError(env, String(e.source || "client"), String(e.code || "error"),
        String(e.message || "unknown error"), String(e.route || ""),
        String(e.appVersion || ""), String(e.platform || ""));
      accepted += 1;
    }
    return json(200, { ok: true, accepted });
  }
  if (request.method === "GET" && path === "/admin/errors") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit")) || 100));
    let rows = [];
    try {
      const r = await env.DB.prepare(
        "SELECT source, code, message, route, app_version, platform, fingerprint, created_at FROM error_logs ORDER BY created_at DESC LIMIT ?")
        .bind(limit).all();
      rows = (r && r.results) || [];
    } catch { rows = []; }
    const summary = {};
    for (const row of rows) summary[row.fingerprint] = (summary[row.fingerprint] || 0) + 1;
    return json(200, { errors: rows, summary });
  }

  // ---- Client task reports (consent-gated, same gate as
  // error reports: sharing toggle + login, re-checked here) ----
  if (request.method === "POST" && path === "/tasks/report") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    let consent = null;
    try { consent = await env.DB.prepare(
      "SELECT enabled FROM learning_consent WHERE user_id = ?").bind(user.id).first(); } catch { consent = null; }
    if (!consent || !consent.enabled)
      return json(403, { error: "Sharing is off. Turn it on in Settings first." });
    const tasks = Array.isArray(body.tasks) ? body.tasks.slice(0, 20) : [];
    let accepted = 0;
    for (const t of tasks) {
      if (!t || typeof t !== "object") continue;
      await logTask(env, user.id, t);
      accepted += 1;
    }
    return json(200, { ok: true, accepted });
  }
  if (request.method === "GET" && path === "/admin/tasks") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit")) || 100));
    let rows = [];
    try {
      const r = await env.DB.prepare(
        "SELECT kind, surface, ok, ask_user, reason, host, steps, duration_ms, app_version, platform, created_at FROM task_logs ORDER BY created_at DESC LIMIT ?")
        .bind(limit).all();
      rows = (r && r.results) || [];
    } catch { rows = []; }
    const summary = {};
    for (const row of rows) {
      const key = `${row.kind}|${row.ok ? "ok" : row.reason}`;
      summary[key] = (summary[key] || 0) + 1;
    }
    return json(200, { tasks: rows, summary });
  }

  // ---- Central learning dataset (consent-gated) ----
  // Two separate opt-ins, both off by default: `enabled`
  // (correction/outcome signals, original scope) and
  // `chatEnabled` (masked pending chats for Thursday
  // training) and `robotEnabled` (robot lesson labels).
  // Each toggle is independent: turning one off deletes only
  // its own pending data and never touches the others.
  // Turning signals on never turns chats/robot on.
  if ((request.method === "POST" || request.method === "PUT")
      && path === "/learning/consent") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    const hasEnabled = typeof body.enabled === "boolean";
    const chatRaw = body.chatEnabled ?? body.chatsEnabled
      ?? body.pendingChatsEnabled;
    const hasChat = typeof chatRaw === "boolean";
    const hasRobot = typeof body.robotEnabled === "boolean";
    if (!hasEnabled && !hasChat && !hasRobot)
      return json(400, { error: "Send enabled, chatEnabled and/or robotEnabled." });
    await ensurePendingChatTables(env);
    await purgeExpiredPendingChats(env);
    let deletedPending = 0;
    const setChatConsent = async (on) => {
      await env.DB.prepare(
        "INSERT INTO pending_chat_consent (user_id, enabled, consent_version, updated_at) VALUES (?, ?, ?, ?) " +
        "ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled, consent_version = excluded.consent_version, updated_at = excluded.updated_at")
        .bind(user.id, on ? 1 : 0,
          Number(body.chatConsentVersion ?? body.consentVersion) || 1,
          new Date().toISOString()).run();
      if (!on) {
        const r = await env.DB.prepare(
          "DELETE FROM pending_chats WHERE user_id = ?").bind(user.id).run();
        deletedPending += (r && r.meta && r.meta.changes) || 0;
      }
    };
    if (hasEnabled) {
      const enabled = body.enabled ? 1 : 0;
      await env.DB.prepare(
        "INSERT INTO learning_consent (user_id, enabled, consent_version, updated_at) VALUES (?, ?, ?, ?) " +
        "ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled, consent_version = excluded.consent_version, updated_at = excluded.updated_at")
        .bind(user.id, enabled, Number(body.consentVersion) || 1, new Date().toISOString()).run();
      if (!enabled) {
        // Withdrawing signals consent deletes only signal
        // rows. Chat and robot consent are separate opt-ins
        // and are NOT touched here (a settings save with
        // signals off used to silently kill chat sharing).
        await env.DB.prepare(
          "DELETE FROM learning_signals WHERE user_id = ? AND text NOT LIKE 'robot lesson%' AND text NOT LIKE 'watch lesson%'")
          .bind(user.id).run();
      }
    }
    if (hasRobot) {
      await env.DB.prepare(
        "INSERT INTO robot_learning_consent (user_id, enabled, consent_version, updated_at) VALUES (?, ?, ?, ?) " +
        "ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled, consent_version = excluded.consent_version, updated_at = excluded.updated_at")
        .bind(user.id, body.robotEnabled ? 1 : 0,
          Number(body.consentVersion) || 1, new Date().toISOString()).run();
      if (!body.robotEnabled) {
        await env.DB.prepare(
          "DELETE FROM learning_signals WHERE user_id = ? AND (text LIKE 'robot lesson%' OR text LIKE 'watch lesson%')")
          .bind(user.id).run();
      }
    }
    if (hasChat) await setChatConsent(chatRaw);
    const signalsRow = await env.DB.prepare(
      "SELECT enabled FROM learning_consent WHERE user_id = ?").bind(user.id).first();
    return json(200, { ok: true,
      enabled: Boolean(signalsRow && signalsRow.enabled),
      chatEnabled: await chatLearningEnabled(env, user.id),
      robotEnabled: await robotLearningEnabled(env, user.id),
      deletedPending });
  }
  if (request.method === "GET"
      && (path === "/learning/consent" || path === "/learning/status")) {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    await ensurePendingChatTables(env);
    await purgeExpiredPendingChats(env);
    let signalsRow = null;
    try { signalsRow = await env.DB.prepare(
      "SELECT enabled FROM learning_consent WHERE user_id = ?").bind(user.id).first();
    } catch { signalsRow = null; }
    const pending = await env.DB.prepare(
      "SELECT COUNT(*) AS n, MIN(delete_after) AS next_delete FROM pending_chats WHERE user_id = ?")
      .bind(user.id).first();
    return json(200, { ok: true,
      enabled: Boolean(signalsRow && signalsRow.enabled),
      chatEnabled: await chatLearningEnabled(env, user.id),
      robotEnabled: await robotLearningEnabled(env, user.id),
      pendingChats: (pending && pending.n) || 0,
      nextDeleteAfter: (pending && pending.next_delete) || null });
  }
  if (request.method === "POST" && path === "/learning/signals") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    const consent = await env.DB.prepare(
      "SELECT enabled FROM learning_consent WHERE user_id = ?").bind(user.id).first();
    const signalsOn = Boolean(consent && consent.enabled);
    await ensurePendingChatTables(env);
    const robotOn = await robotLearningEnabled(env, user.id);
    if (!signalsOn && !robotOn) {
      return json(403, { error: "Learning sharing is off. Turn it on in Settings first." });
    }
    const signals = Array.isArray(body.signals) ? body.signals.slice(0, 20) : [];
    let accepted = 0;
    for (const sig of signals) {
      const kind = sig && sig.kind;
      const text = cleanSignalText(sig && sig.text);
      const meant = kind === "correction" ? cleanSignalText(sig.meant) : "";
      const intent = String((sig && sig.intent) || "");
      if ((kind !== "correction" && kind !== "outcome") || !text || !LEARNING_INTENTS.has(intent)) continue;
      // Robot-only consent accepts ONLY robot/watch lesson
      // labels — it never widens into command signals.
      if (!signalsOn && !/^(robot|watch) lesson\b/.test(text)) continue;
      if (kind === "correction" && !meant) continue;
      if (kind === "outcome" && sig.ok !== true) continue; // failures never labelled correct
      const dedupe = await sha256(`${kind}|${text.toLowerCase()}|${intent}`);
      const r = await env.DB.prepare(
        "INSERT OR IGNORE INTO learning_signals (id, user_id, kind, text, meant, intent, ok, model_version, dedupe_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)")
        .bind(crypto.randomUUID(), user.id, kind, text, meant || "", intent,
          String(sig.modelVersion || "").slice(0, 32), dedupe, new Date().toISOString()).run();
      if (!r || !r.meta || r.meta.changes) accepted += 1;
    }
    return json(200, { ok: true, accepted });
  }
  if (request.method === "DELETE" && path === "/learning/signals") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    await env.DB.prepare("DELETE FROM learning_signals WHERE user_id = ?").bind(user.id).run();
    return json(200, { ok: true });
  }
  // ---- Pending chats (chat-learning consent required) ----
  // POST {chats: [{role, text, intent, outcome, createdAt}]}
  // (messages[] / single {role, text} also accepted).
  // Server re-masks every row; image/base64 rows are
  // rejected, never stored. Text is never echoed or logged.
  if (request.method === "POST" && path === "/learning/chats") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    await ensurePendingChatTables(env);
    await purgeExpiredPendingChats(env);
    if (!(await chatLearningEnabled(env, user.id)))
      return json(403, { error: "Chat learning is off. Turn it on in Settings first.",
        chatEnabled: false });
    const declared = Number(request.headers.get("content-length")) || 0;
    if (declared > 256 * 1024)
      return json(413, { error: "That batch is too big. Send fewer chats at a time." });
    const { chats: _c, messages: _m, ...topLevel } = body || {};
    if (hasMediaPayload(topLevel))
      return json(400, { error: "Images and attachments are never sent for learning." });
    const rows = Array.isArray(body.chats) ? body.chats
      : Array.isArray(body.messages) ? body.messages
      : (typeof body.text === "string" || typeof body.content === "string")
        ? [body] : null;
    if (!rows || !rows.length)
      return json(400, { error: "Send chats: [{role, text, intent, outcome}]." });
    if (rows.length > PENDING_CHAT_MAX_ROWS)
      return json(400, { error: `Send at most ${PENDING_CHAT_MAX_ROWS} chats at a time.` });
    if (!(await aiCap(env, user.id, "learning_chats")))
      return json(429, { error: "Today's chat-learning upload limit is used up. It resets tomorrow." });
    const now = Date.now();
    const counts = await env.DB.prepare(
      "SELECT COUNT(*) AS pending, " +
      "SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today " +
      "FROM pending_chats WHERE user_id = ?")
      .bind(new Date(now).toISOString().slice(0, 10), user.id).first();
    let room = Math.min(
      PENDING_CHAT_MAX_PENDING - ((counts && counts.pending) || 0),
      PENDING_CHAT_MAX_PER_DAY - ((counts && counts.today) || 0));
    let accepted = 0, rejected = 0;
    for (const row of rows) {
      if (room <= 0) { rejected += 1; continue; }
      if (!row || typeof row !== "object" || hasMediaPayload(row)) {
        rejected += 1; continue;
      }
      const role = row.role === undefined ? "user" : String(row.role);
      const rawText = row.text ?? row.content ?? row.maskedText;
      if ((role !== "user" && role !== "assistant")
          || typeof rawText !== "string"
          || rawText.length > PENDING_CHAT_MAX_RAW
          || hasBase64Blob(rawText)) { rejected += 1; continue; }
      const maskedText = maskChatText(rawText);
      if (!maskedText) { rejected += 1; continue; }
      const intent = LEARNING_INTENTS.has(String(row.intent || ""))
        ? String(row.intent) : "unknown_noise";
      const outcomeRaw = String(row.outcome || "").toLowerCase();
      const outcome = CHAT_OUTCOMES.has(outcomeRaw) ? outcomeRaw
        : row.ok === true ? "ok" : row.ok === false ? "failed" : "";
      // TTL runs from when the chat happened, not upload:
      // an old queued chat cannot gain extra retention.
      const clientMs = Date.parse(row.createdAt || row.created_at || "");
      const createdMs = Number.isFinite(clientMs) && clientMs <= now + 5 * 60000
        ? clientMs : now;
      const deleteAfterMs = createdMs + PENDING_CHAT_TTL_DAYS * 24 * 3600 * 1000;
      if (deleteAfterMs <= now) { rejected += 1; continue; } // already expired
      await env.DB.prepare(
        "INSERT INTO pending_chats (id, user_id, masked_text, role, intent, outcome, created_at, delete_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), user.id, maskedText, role, intent, outcome,
          new Date(createdMs).toISOString(),
          new Date(deleteAfterMs).toISOString()).run();
      accepted += 1; room -= 1;
    }
    return json(200, { ok: true, accepted, rejected,
      deleteAfterDays: PENDING_CHAT_TTL_DAYS });
  }
  if (request.method === "DELETE" && path === "/learning/chats") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    await ensurePendingChatTables(env);
    const r = await env.DB.prepare(
      "DELETE FROM pending_chats WHERE user_id = ?").bind(user.id).run();
    return json(200, { ok: true,
      deleted: (r && r.meta && r.meta.changes) || 0 });
  }
  // ---- Online model ----
  if (request.method === "GET" && path === "/model/latest") {
    const rel = await shippedRelease(env);
    if (!rel) return json(404, { error: "No online model published yet." });
    return json(200, {
      version: rel.version,
      url: new URL(`/model/artifact/${encodeURIComponent(rel.version)}`, request.url).toString(),
      sha256: rel.sha256, bytes: rel.bytes,
      metrics: JSON.parse(rel.metrics_json || "{}"),
    });
  }
  if (request.method === "GET" && path.startsWith("/model/artifact/")) {
    const version = decodeURIComponent(path.slice("/model/artifact/".length));
    const rel = await env.DB.prepare(
      "SELECT * FROM model_releases WHERE version = ? AND status = 'shipped'").bind(version).first();
    if (!rel || !env.MODELS) return json(404, { error: "Model not found." });
    const obj = await env.MODELS.get(rel.artifact_key);
    if (!obj) return json(404, { error: "Model artifact missing." });
    return new Response(obj.body, { headers: {
      "content-type": "application/json", "cache-control": "public, max-age=86400",
      "x-kelik-model-sha256": rel.sha256 } });
  }
  // ---- Trainer (admin token secret, never in the app) ----
  if (request.method === "GET" && path === "/admin/learning/signals") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    const limit = Math.min(5000, Math.max(1, Number(url.searchParams.get("limit")) || 5000));
    const rows = await env.DB.prepare(
      "SELECT kind, text, meant, intent, model_version, created_at FROM learning_signals ORDER BY created_at ASC LIMIT ?")
      .bind(limit).all();
    return json(200, { signals: (rows && rows.results) || [] });
  }
  // Thursday run: export masked pending chats (no user id
  // or email — trainer needs text + labels only), train,
  // then delete-exported by id. Export/delete both purge
  // TTL-expired rows first.
  if (request.method === "GET" && path === "/admin/learning/export") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    await ensurePendingChatTables(env);
    const purgedExpired = await purgeExpiredPendingChats(env);
    const limit = Math.min(10000, Math.max(1,
      Number(url.searchParams.get("limit")) || 5000));
    const rows = await env.DB.prepare(
      "SELECT id, masked_text, role, intent, outcome, created_at, delete_after FROM pending_chats ORDER BY created_at ASC, id ASC LIMIT ?")
      .bind(limit).all();
    const chats = ((rows && rows.results) || []).map((r) => ({
      id: r.id, maskedText: r.masked_text, role: r.role,
      intent: r.intent, outcome: r.outcome,
      createdAt: r.created_at, deleteAfter: r.delete_after }));
    return json(200, { ok: true, exportedAt: new Date().toISOString(),
      count: chats.length, purgedExpired, chats });
  }
  if (request.method === "POST" && path === "/admin/learning/delete-exported") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    await ensurePendingChatTables(env);
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.filter((id) =>
          typeof id === "string" && id.length >= 1 && id.length <= 64))]
      : null;
    if (!ids) return json(400, { error: "Send ids: [exported chat ids]." });
    if (ids.length > 10000)
      return json(400, { error: "Send at most 10000 ids at a time." });
    let deleted = 0;
    for (let i = 0; i < ids.length; i += 90) { // D1 bind limit
      const chunk = ids.slice(i, i + 90);
      const r = await env.DB.prepare(
        `DELETE FROM pending_chats WHERE id IN (${chunk.map(() => "?").join(",")})`)
        .bind(...chunk).run();
      deleted += (r && r.meta && r.meta.changes) || 0;
    }
    const purgedExpired = await purgeExpiredPendingChats(env);
    return json(200, { ok: true, deleted, purgedExpired });
  }
  if (request.method === "POST" && path === "/admin/learning/purge-expired") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    await ensurePendingChatTables(env);
    const deleted = await purgeExpiredPendingChats(env);
    return json(200, { ok: true, deleted });
  }
  if (request.method === "PUT" && path.startsWith("/admin/model/artifact/")) {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    if (!env.MODELS) return json(501, { error: "R2 MODELS binding is not configured." });
    const version = decodeURIComponent(path.slice("/admin/model/artifact/".length));
    if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) return json(400, { error: "Bad version." });
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 32 * 1024 * 1024) return json(400, { error: "Bad artifact size." });
    const digest = hex(await crypto.subtle.digest("SHA-256", bytes));
    await env.MODELS.put(`kelik-mini-${version}.json`, bytes, { httpMetadata: { contentType: "application/json" } });
    return json(200, { ok: true, version, sha256: digest, bytes: bytes.byteLength });
  }
  if (request.method === "POST" && path === "/admin/model/releases") {
    if (!isAdmin(env, request)) return json(401, { error: "Admin token required." });
    const version = String(body.version || "");
    if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) return json(400, { error: "Bad version." });
    const current = await shippedRelease(env);
    const baseline = current ? JSON.parse(current.metrics_json || "{}") : body.baseline;
    const blocked = shipGate(body.metrics, baseline);
    const status = blocked ? "rejected" : "shipped";
    const now = new Date().toISOString();
    await env.DB.prepare(
      "INSERT OR REPLACE INTO model_releases (version, artifact_key, sha256, bytes, metrics_json, status, created_at, shipped_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(version, `kelik-mini-${version}.json`, String(body.sha256 || ""),
        Number(body.bytes) || 0, JSON.stringify(body.metrics || {}), status, now,
        blocked ? null : now).run();
    await env.DB.prepare(
      "INSERT INTO training_runs (id, signals_used, baseline_json, candidate_json, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), Number(body.signalsUsed) || 0,
        JSON.stringify(baseline || {}), JSON.stringify(body.metrics || {}),
        status, blocked || "Candidate beat shipped model.", now).run();
    return json(blocked ? 200 : 201, { ok: !blocked, status, reason: blocked || "Shipped." });
  }
  return json(404, { error: "Not found." });
}
export async function handle(request, env) {
  try { return await handleInner(request, env); }
  catch (e) {
    await logError(env, "cloud", "unhandled", e, new URL(request.url).pathname);
    return json(500, { error: CLEAN_ERROR });
  }
}
export default { fetch: handle };
