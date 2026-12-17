# Kelik Accounts — Cloudflare Workers + D1

Central Kelik login, hosted on Zain's Cloudflare account
(free tier first; startup credits when approved).
Passwords: PBKDF2-SHA256 hashed, never plaintext.
Sessions: random tokens stored hashed, revocable, 30 days.

## Deploy (Zain's tap required — do not deploy without him)

```bash
cd cloud/accounts
npx wrangler login
npx wrangler d1 create kelik-accounts
# paste the returned database_id into wrangler.toml
npx wrangler d1 migrations apply kelik-accounts --remote
npx wrangler deploy
```

The app ships connected to
`https://accounts.kelik.zee-developers.co.uk` — add that as a
custom domain on the Worker at deploy time (Zain approves the
DNS record). `KELIK_ACCOUNTS_URL` or Settings
`account.accountsUrl` override it for testing.

## API

- `POST /signup {email, password, displayName}` → `{token, user}`
- `POST /login {email, password}` → `{token, user}`
- `GET /me` (Bearer token) → `{user}`
- `POST /logout` (Bearer token)
- `POST /password {currentPassword, newPassword}` (Bearer token)
- `GET /health`

Password reset by email needs a mail sender (next step);
until then support resets manually after identity check —
said honestly, never faked.

## Central learning dataset + online model

Dataset lives here (D1), not on user PCs. Two separate
opt-ins, both off by default (Settings): correction/outcome
signals (`enabled`), and masked chat learning
(`chatEnabled`, 3.20.51). Signals consent never enables
chats. Withdrawing either consent deletes its pending data;
turning main sharing off also stops chats.

- `POST|PUT /learning/consent {enabled?, chatEnabled?}`
  (account token) -> `{enabled, chatEnabled, deletedPending}`
- `GET /learning/consent` or `GET /learning/status`
  (account token) -> both flags + `pendingChats`,
  `nextDeleteAfter`
- `POST /learning/signals {signals[]}` (account token + consent)
- `DELETE /learning/signals` (account token)
- `GET /model/latest` -> shipped manifest or honest 404
- `GET /model/artifact/<version>` -> R2 artifact
- Trainer only (`LEARNING_ADMIN_TOKEN` secret):
  `GET /admin/learning/signals`,
  `PUT /admin/model/artifact/<version>`,
  `POST /admin/model/releases` (ship gate enforced server-side)

Deploy additions: apply migration `0002_learning.sql`, create
R2 bucket `kelik-models`, set secret
`npx wrangler secret put LEARNING_ADMIN_TOKEN`.

## Pending chat learning (Thursday run)

Only with `chatEnabled` on (server-checked, else 403) the
app uploads masked chat rows; the server re-masks every row
(password/OTP/card/email/phone/token/URL -> labelled
placeholders) and rejects image/camera/base64 payloads —
never stored. Caps: 50 rows/request, 1000 masked chars/row,
200 requests/day, 500 rows/day, 2000 pending/user.

- `POST /learning/chats {chats: [{role, text, intent,
  outcome, createdAt}]}` (account token + chat consent)
  -> `{accepted, rejected, deleteAfterDays: 14}`
- `DELETE /learning/chats` (account token, any time)
  -> `{deleted}`
- Trainer only (`LEARNING_ADMIN_TOKEN` secret):
  `GET /admin/learning/export?limit=` -> masked rows + ids
  (no user id/email), `POST /admin/learning/delete-exported
  {ids[]}` -> `{deleted}`, `POST /admin/learning/purge-expired`

Thursday flow: export -> train Mini from derived masked
examples/aggregates (labelled intent/outcome) -> delete the
exported ids. Raw rows never outlive the run: hard TTL
`delete_after = created_at + 14 days`, and expired rows are
purged on every learning endpoint even if a run fails.

Deploy addition: apply migration `0007_pending_chats.sql`
(the worker also creates the tables itself, so deploy order
is safe, but apply the migration so D1 state is recorded):

```bash
cd cloud/accounts
npx wrangler d1 migrations apply kelik-accounts --remote
```

Tests: `node --test tests/pending-chats.test.mjs` (real SQL
over node:sqlite, applies the migration files; no live D1).

## Free online model router (Workers AI)

No user download/RAM and no paid plan: chat and vision run
on Cloudflare's shared Workers Free allocation (10,000
neurons/day per account, reset 00:00 UTC / 05:00 PKT).
Normal chat: GLM-4.7 Flash → Gemma 4 26B A4B → Granite 4.0
H Micro. Hard reasoning/coding/website-planning (or long)
messages: Gemma 4 first, then GLM, then Granite. Vision:
Gemma 4 → Llama 3.2 11B Vision → Llama 4 Scout → LLaVA.
Paid-only frontier models and the neuron-hungry Qwen3.8-27B
catalog model are deliberately not in the free chains.
Per-user daily caps stay (chat 100, vision 50, anon vision
10); when the cap or pool is used up, chat falls back to
honest local basic chat / web answer and never stops.
Tests: `node --test tests/model-router.test.mjs` (mocked
Workers AI; no live account or neuron pool touched).

## Image understanding (Workers AI)

`POST /vision/describe {imageBase64, mimeType, question}`
(account token required) reads one attached image with
Workers AI free tier (Gemma 4 26B A4B first, then Llama 3.2
11B Vision, Llama 4 Scout, LLaVA fallback) and returns
`{answer, model}`. The image is never stored. Deploy
additions: `[ai]` binding in wrangler.toml (already added)
and the one-time Meta license agreement for the Meta vision
models on this Cloudflare account — Gemma 4 answers first,
so chat/vision no longer wait on that agreement.

## Error log

Internal failures are logged (redacted) to D1 `error_logs`;
users only ever see a clean message. Read the log with the
admin token: `GET /admin/errors` (grouped by fingerprint).
Client reports: `POST /errors/report`, login + sharing
consent required, re-redacted server-side. Migration
`0004_error_logs.sql` (worker also creates the table).

## Email verification on register

`POST /signup` creates the account unverified and emails a
6-digit code (hashed at rest, 15 min expiry, 5 attempts, 60s
resend cooldown). `POST /verify {email, code}` finishes
registration and returns the session token;
`POST /verify/resend {email}` sends a new code (generic
reply, no account enumeration). Unverified login gets 403
`verificationRequired`. Existing users stay verified.

Deploy addition: configure ONE mail sender secret, otherwise
signup falls back to the old no-code flow and logs
`verification_sender_missing` (never fakes a sent code):
- Brevo: `BREVO_API_KEY` (+ optional `MAIL_FROM_EMAIL`,
  default info@zee-developers.co.uk — sender must be verified
  in Brevo), or
- Resend: `RESEND_API_KEY` (+ `MAIL_FROM_EMAIL`), or
- Cloudflare `send_email` binding named `SEND_EMAIL`.
Migration `0005_verification.sql` (worker also creates the
table/column itself). Meta model licence is agreed
internally on first use; users never see it.
