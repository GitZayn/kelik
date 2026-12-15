/**
 * Kelik Accounts — central login on Cloudflare Workers + D1
 * (free tier / startup credits). Passwords are PBKDF2-SHA256
 * hashed (100k iterations, per-user salt) — Workers has no
 * scrypt; plaintext is never stored or logged. Sessions are
 * random tokens, stored hashed, revocable. No user data
 * beyond account basics is collected.
 *
 * Central learning dataset (0002_learning.sql): with explicit
 * consent, correction/outcome signals only — never private
 * chat. The trainer reads them with an admin token, retrains
 * Mini, and publishes a better model artifact to R2 only when
 * it beats the shipped model (gate enforced here too).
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
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "access-control-allow-headers": "content-type,authorization" };
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
const cleanEmail = (e) => String(e || "").trim().toLowerCase();
const emailOk = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

async function newSession(env, userId) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), userId, expires).run();
  return token;
}
async function sessionUser(env, req) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.email, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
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

export async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method === "GET" && path === "/health") return json(200, { ok: true, service: "kelik-accounts" });
  let body = {};
  if (request.method === "POST") { try { body = await request.json(); } catch { return json(400, { error: "Send JSON." }); } }

  if (request.method === "POST" && path === "/signup") {
    const email = cleanEmail(body.email), password = String(body.password || "");
    if (!emailOk(email)) return json(400, { error: "Enter a valid email." });
    if (password.length < 10) return json(400, { error: "Use at least 10 characters for the password." });
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
    if (existing) return json(409, { error: "An account with this email already exists. Log in instead." });
    const { hash, salt } = await hashPassword(password);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO users (id, email, display_name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, email, String(body.displayName || "").slice(0, 80), hash, salt, new Date().toISOString()).run();
    return json(201, { ok: true, token: await newSession(env, id), user: { id, email, displayName: String(body.displayName || "") } });
  }
  if (request.method === "POST" && path === "/login") {
    const email = cleanEmail(body.email), password = String(body.password || "");
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    // Hash anyway for unknown users: no account-existence timing leak.
    const probe = await hashPassword(password, user ? user.password_salt : b64(new Uint8Array(16)));
    if (!user || !timingSafe(probe.hash, user.password_hash)) return json(401, { error: "That email or password is not right." });
    return json(200, { ok: true, token: await newSession(env, user.id), user: { id: user.id, email: user.email, displayName: user.display_name } });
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
const AI_CAPS = { chat: 100, vision: 50, image: 5, image_quality: 1 };
async function aiCap(env, userId, kind) {
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS ai_usage (user_id TEXT, day TEXT, kind TEXT, count INTEGER, PRIMARY KEY(user_id, day, kind))").run();
  const row = await env.DB.prepare("SELECT count FROM ai_usage WHERE user_id=? AND day=? AND kind=?").bind(userId, day, kind).first();
  const used = row ? row.count : 0;
  if (used >= AI_CAPS[kind]) return false;
  await env.DB.prepare("INSERT INTO ai_usage VALUES (?,?,?,1) ON CONFLICT(user_id,day,kind) DO UPDATE SET count=count+1").bind(userId, day, kind).run();
  return true;
}
const capError = (what) => json(429, { error: `Your free daily ${what} limit is used up. It resets tomorrow - or add your own API key in Settings.` });

  // ---- Website agent chat (Workers AI text model) ----
  // Same Kelik as desktop where the web allows: conversation
  // with context. PC-only work (mouse, apps, files, offline
  // hearing) is honestly refused here; desktop app does that.
  if (request.method === "POST" && path === "/chat") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in to your Kelik account first, then chat." });
    if (!env.AI) return json(501, { error: "Cloudflare chat is not switched on yet (AI binding missing)." });
    if (!(await aiCap(env, user.id, "chat"))) return capError("chat");
    const message = String(body.message || "").trim().slice(0, 2000);
    if (!message) return json(400, { error: "Write a message first." });
    const history = Array.isArray(body.history) ? body.history.slice(-12)
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) })) : [];
    try {
      const out = await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast", {
        messages: [
          { role: "system", content: "You are Kelik, a friendly assistant by Zee Developers. Reply in English by default, warm and short; reply in Urdu only when the user writes Urdu (Roman Urdu or Urdu script). Continue the conversation using the history; do not start over. You run on the website: you can chat, answer questions, help plan and write, and help create websites and images in this chat. You cannot control the user's PC, mouse, apps or files from the website - that is the Kelik desktop app; say so plainly if asked, never pretend you did it. Never ask for passwords, OTPs or card details." },
          ...history,
          { role: "user", content: message },
        ],
        max_tokens: 400,
      });
      const answer = String((out && (out.response || out.result?.response)) || "").trim();
      if (!answer) throw new Error("empty");
      return json(200, { ok: true, answer, model: "Cloudflare Workers AI (Llama 3.1 Fast)" });
    } catch {
      return json(502, { error: "Kelik could not reply right now. The free daily limit may be used up - try again later." });
    }
  }

  // ---- Image understanding (Workers AI free tier) ----
  // Logged-in users only, so the free neuron budget is not an
  // open public endpoint. The image is read for this one
  // answer and never stored. First use of the Meta model needs
  // the one-time license agreement on the Cloudflare account;
  // until then the LLaVA fallback answers.
  if (request.method === "POST" && path === "/vision/describe") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in to your Kelik account first, then send the image again." });
    if (!env.AI) return json(501, { error: "Cloudflare vision is not switched on yet (AI binding missing)." });
    if (!(await aiCap(env, user.id, "vision"))) return capError("image-reading");
    const imageBase64 = String(body.imageBase64 || "").replace(/\s/g, "");
    const mimeType = String(body.mimeType || "image/png");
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
    try {
      const out = await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", {
        messages: [{ role: "user", content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
        ] }],
        max_tokens: 600,
      });
      const answer = String((out && (out.response || out.result?.response)) || "").trim();
      if (answer) return json(200, { ok: true, answer, model: "Cloudflare Workers AI (Llama 3.2 Vision)" });
      throw new Error("empty");
    } catch (e) {
      // Meta license not agreed yet / model busy: LLaVA fallback.
      try {
        const bytes = [...unb64(imageBase64)];
        const out = await env.AI.run("@cf/llava-hf/llava-1.5-7b-hf", {
          image: bytes, prompt, max_tokens: 800,
        });
        const answer = String((out && (out.description || out.response || out.result?.description)) || "").trim();
        if (answer) return json(200, { ok: true, answer, model: "Cloudflare Workers AI (LLaVA)" });
      } catch { /* honest error below */ }
      const msg = String((e && e.message) || e || "");
      return json(502, { error: /agree|license|5016/i.test(msg)
        ? "Cloudflare vision needs the one-time model license agreed on the Zee Developers Cloudflare account."
        : "Cloudflare vision could not read that image right now. Try again in a little while." });
    }
  }

  // ---- Image generation (Workers AI, FLUX.2 dev realistic) ----
  // Logged-in users only, same neuron-budget rule as vision.
  // The prompt is used for this one image; nothing is stored.
  if (request.method === "POST" && path === "/image/generate") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in to your Kelik account first, then ask for the image again." });
    if (!env.AI) return json(501, { error: "Cloudflare image generation is not switched on yet (AI binding missing)." });
    const prompt = String(body.prompt || "").trim().slice(0, 1000);
    if (prompt.length < 3) return json(400, { error: "Tell me what picture to make." });
    // Limit-saving default: light FLUX.1 Schnell. Big realistic
    // FLUX.2 only when quality is asked for (1/day per user).
    const quality = body.quality === "high" || /\b(high quality|best quality|bari quality|achi quality wali)\b/i.test(prompt);
    if (!(await aiCap(env, user.id, quality ? "image_quality" : "image"))) return capError("image");
    try {
      if (quality) {
        const form = new FormData();
        form.append("prompt", prompt); form.append("steps", "25");
        form.append("width", "1024"); form.append("height", "1024");
        const fr = new Request("http://dummy", { method: "POST", body: form });
        const out = await env.AI.run("@cf/black-forest-labs/flux-2-dev", {
          multipart: { body: fr.body, contentType: fr.headers.get("content-type") || "multipart/form-data" } });
        const imageBase64 = String((out && (out.image || out.result?.image)) || "").replace(/\s/g, "");
        if (imageBase64) return json(200, { ok: true, imageBase64, mimeType: "image/jpeg", model: "Cloudflare Workers AI (FLUX.2 dev)" });
        throw new Error("empty");
      }
      const out = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt, steps: 4 });
      const imageBase64 = String((out && (out.image || out.result?.image)) || "").replace(/\s/g, "");
      if (imageBase64) return json(200, { ok: true, imageBase64, mimeType: "image/jpeg", model: "Cloudflare Workers AI (FLUX.1 Schnell)" });
      throw new Error("empty");
    } catch {
      return json(502, { error: "Cloudflare could not make that image right now. The free daily limit may be used up - try again later." });
    }
  }

  // ---- Central learning dataset (consent-gated) ----
  if (request.method === "POST" && path === "/learning/consent") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    const enabled = body.enabled === true ? 1 : 0;
    await env.DB.prepare(
      "INSERT INTO learning_consent (user_id, enabled, consent_version, updated_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled, consent_version = excluded.consent_version, updated_at = excluded.updated_at")
      .bind(user.id, enabled, Number(body.consentVersion) || 1, new Date().toISOString()).run();
    if (!enabled) {
      // Withdrawing consent deletes that user's shared signals.
      await env.DB.prepare("DELETE FROM learning_signals WHERE user_id = ?").bind(user.id).run();
    }
    return json(200, { ok: true, enabled: Boolean(enabled) });
  }
  if (request.method === "POST" && path === "/learning/signals") {
    const user = await sessionUser(env, request);
    if (!user) return json(401, { error: "Log in first." });
    const consent = await env.DB.prepare(
      "SELECT enabled FROM learning_consent WHERE user_id = ?").bind(user.id).first();
    if (!consent || !consent.enabled) {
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
export default { fetch: handle };
