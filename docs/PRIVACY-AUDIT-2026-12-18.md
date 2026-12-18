# Kelik privacy / data-flow audit — 2026-12-18

Scope: `src/agent`, `desktop/*.cjs`, `cloud/accounts`, `desktop/learning-sync.cjs`,
site `keep/api/search.js` + `keep/agent.html`, telemetry, chat storage, central
accounts, API keys, voice. Nothing deleted. Critical findings were fixed in
this pass; the rest are listed with severity for follow-up.

## What leaves the PC (by design)

| Flow | Destination | Data | Gate |
|---|---|---|---|
| Account signup/login/verify/reset | kelik-accounts.pages.dev (Cloudflare D1) | email, display name, password (PBKDF2-SHA256 100k, salted; session token stored hashed, 30d) | user action |
| Web/desktop cloud chat `/chat` | Cloudflare Workers AI + web search providers | message, last 12 history turns, timezone, long-memory pack + knowledge snippets when sent | login (desktop: only routes that choose cloud) |
| Vision `/vision/describe`, image gen | Cloudflare Workers AI (or user's own provider first) | attached image + question / prompt | user attaches/asks; anonymous capped route exists |
| Learning signals | Cloudflare D1 `learning_signals` | correction/outcome text ≤160 chars, intent, model version, user_id | `shareSignals` OFF default + login, server re-checks |
| Chat learning | Cloudflare D1 `pending_chats` | masked user/assistant text ≤1000 chars, intent/outcome, user_id, 14-day TTL | `shareChats` OFF default + login, separate opt-in |
| Robot lesson sync | same signals table | `robot lesson <action>: <speech>` text labels only | `robotSync` OFF default + login, now its own consent |
| Error/task reports | Cloudflare D1 `error_logs`/`task_logs` (90d) | redacted message, route (no query), app version, platform; task kind/host/steps, user_id | same `shareSignals` toggle (label says so) + login |
| Model brain (user key) | chosen provider (Gemini/Anthropic/Groq/OpenAI/OpenRouter/custom) | goal + conversation context + long-memory pack + **screenshot every step**, API key in header | user configured provider+key |
| Web search answers | kelik site `/api/search` → Exa/Tavily/Brave/Serper (server keys) + Google News/Brave/Bing/GDELT; direct DDG/Wikipedia/Bing fallback | cleaned question (now PII-masked) | knowledge question routing, no per-query prompt |
| Azure TTS (optional) | `*.tts.speech.microsoft.com` | reply text + user's Azure key | user pasted key; engine auto |
| Voice hearing | **local** Whisper/Windows recognizer; browser fallback = webkitSpeechRecognition (Chrome/Edge cloud speech) | audio | call button; fallback not disclosed in UI |
| Updates/model | GitHub releases, npm registry, accounts `/model/latest` | IP, `Kelik/<version>` UA (auto-update) | automatic on start + 6h, no opt-out |
| MCP servers | user-added remote URL / local command | tool args (chat-derived), OAuth token/secrets headers; local command inherits full `process.env` | per-server+tool approval |
| Connectors OAuth | Google/Facebook | scopes read+write together; tokens local | only if client ID configured (currently browser fallback) |
| Chrome extension | 127.0.0.1 bridge only | page text/screenshots/mirror frames, pairing token hash at rest | pairing code, user Chrome |

Local-only storage: chats `kelik-chats.json` (plain JSON, image previews ≤400k),
settings (history, corrections, long memory, screen notes), work memory,
robot lessons, learning-chat queue (masked), error/task logs, screen-learning
screenshots (≤50 PNGs), generated images. No site analytics/ads trackers found.
No hard-coded secrets found in scanned source (env-only provider/mail/admin keys).

## Fixed in this pass

1. **CRITICAL — auth bypass** `cloud/accounts/src/index.js` `/verify`:
   an already-verified account got a fresh session token with **any** code,
   no password — anyone knowing an email could log in as them. Now refused;
   regression test added (`tests/auth-verification-reset.test.ts`).
   **Must deploy the worker for this to protect live users.**
2. **HIGH — consent coupling** `cloud/accounts/src/index.js` `/learning/consent`:
   `enabled:false` (signals) silently deleted pending chats and turned chat
   consent off; desktop sent it on *every* settings save, so shareChats users
   with signals off lost chat sharing on any save. Robot sync also POSTed
   `enabled:true`, enabling signals consent the user never gave. Now three
   independent consents (`enabled`/`chatEnabled`/`robotEnabled`, migration
   `0008_robot_consent.sql`); robot-only consent accepts only robot/watch
   lesson labels; desktop sends signals consent only on change.
3. **HIGH — clear-text secret routes**: `KELIK_ACCOUNTS_URL`/settings override
   and model `baseUrl` accepted `http://`, sending password/session token /
   API key + screenshots in clear. Now HTTPS-only (loopback http allowed):
   `src/agent/cloud-account.ts`, `learning-chats.ts`, `brain.ts`.
4. **HIGH — plain-text secrets at rest** `desktop/main.cjs`: only the model
   key was OS-encrypted; Azure key and connector access/refresh tokens sat
   plain in `kelik-settings.json`. All now safeStorage-encrypted when
   available; settings/chat/work/robot/queue files written `0600`.
5. **HIGH — unauthenticated paid-search burn** `site keep/api/search.js`:
   anyone could fan out to 4 paid providers + ~15 free upstreams, query in
   URL, response shared-CDN-cached. Added per-IP (30/min, 300/day) + global
   (600/min) in-memory buckets, PII masking, `private` cache. Client masks
   before sending too (`src/agent/web-answer.ts`). In-memory = per-instance
   floor; a WAF/real limiter is still recommended.
6. **MEDIUM — dead privacy toggles**: `saveHistory` did not stop chat saving
   (now enforced in `desktop/server.cjs` all append sites); telemetry and
   screenCapture toggles controlled nothing (labels now state the truth:
   no usage telemetry; capture asks / is task-scoped).
7. **MEDIUM — retroactive robot queue**: lessons saved while sync OFF were
   queued and uploaded when toggled on. Now queued only while on; toggling
   off clears the queue and tells the server (`robotEnabled:false`).
8. **MEDIUM — backup carried consent**: settings backup/import reset
   shareChats/robotSync but not shareSignals. Now all three reset
   (`src/agent/settings.ts`, `settings-page.ts`).
9. **MEDIUM — redaction gaps**: multi-word passphrases after
   "password is …" leaked past the first word (client, web, server masks);
   error-report route kept query strings; task-report step detail kept
   quoted typed text/search queries. All now masked/stripped.

Verified: `tsc --noEmit`, `npm run build` (dist updated), vitest auth/
learning-chats/task-log/chat-history/brain/cloud-accounts/learning-loop/
search-providers/settings (61 tests), cloud pending-chats + model-router
node tests (12). No live deploy performed.

## Remaining findings (not fixed here)

- **HIGH** No rate limiting on `/login`, `/signup`, `/forgot` (password
  guessing; PBKDF2 100k is below current OWASP 600k guidance); 6-digit code
  hash is unsalted SHA-256 (DB leak = instant brute force); signup
  auto-verifies when no mail sender is configured (email squatting);
  CORS `*` on accounts API; anonymous vision/image caps keyed on
  spoofable `x-forwarded-for` fallback. No account-deletion endpoint;
  `ai_usage` (user/IP-hash per day) and `learning_signals` have no TTL.
- **HIGH** Screen learning (`desktop/main.cjs` screenLearnTick): opt-in, but
  screenshots **every 30s** regardless of change, sensitive check is
  window-title keywords only — a bank/health page with a generic title is
  captured and kept (50 PNGs, plain). Brain loop likewise sends a full
  screenshot to the provider every step, password fields included if visible.
- **MEDIUM** Long memory auto-consent (`src/agent/long-memory.ts:252`):
  stating "mera naam X hai" flips consent ON even if the user turned it OFF
  in Settings, and the pack is then sent to the brain provider / cloud chat
  despite Settings copy "never sent anywhere". Needs an explicit-off flag
  and honest copy.
- **MEDIUM** Silent image fallback (`src/agent/image-understanding.ts`):
  if the user's chosen provider fails, the image goes to Cloudflare
  (anonymous if logged out) without telling the user a second party saw it.
- **MEDIUM** Web agent token + chats + memory in `localStorage`
  (`keep/agent.html:311,571`): 30-day bearer token is XSS-exposed; chats
  plain. Desktop token cookie is HttpOnly — web should move to a cookie
  session or much shorter token.
- **MEDIUM** Browser speech fallback sends audio to Chrome/Edge cloud
  recognition with no disclosure; Azure TTS sends every reply when a key
  is present (`engine:auto`). Mic/camera themselves are call-button gated,
  camera/live-talk currently disabled in UI.
- **MEDIUM** Chat-learning masking is pattern-based: names, addresses,
  health/financial narrative, and assistant replies quoting user data pass
  through; rows are linked to `user_id` until Thursday export (export
  itself omits identity). Consent copy should say masking is best-effort.
- **MEDIUM** Local API trust boundary: any local process (no Origin) can
  read chats/settings and mint Kelik API keys / drive `/api/voice` when the
  local lock is off (`desktop/server.cjs` localApiGuard). Documented as the
  trust boundary; lock-off is the default.
- **LOW** Update/model-manifest checks on every start leak IP + version
  with no opt-out (force-update is a product decision); MCP local commands
  inherit all env secrets; connector OAuth requests read+write scopes in
  one consent; settings backup still contains chat history, corrections,
  long memory, account email (keys/tokens/secret-words removed).
