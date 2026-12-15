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

Dataset lives here (D1), not on user PCs. With explicit
consent (Settings, off by default) the app sends only
correction/outcome signals; private chat is never sent.
Withdrawing consent deletes that user's signals.

- `POST /learning/consent {enabled}` (account token)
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

## Image understanding (Workers AI)

`POST /vision/describe {imageBase64, mimeType, question}`
(account token required) reads one attached image with
Workers AI free tier (`@cf/meta/llama-3.2-11b-vision-instruct`,
LLaVA fallback) and returns `{answer, model}`. The image is
never stored. Deploy additions: `[ai]` binding in
wrangler.toml (already added) and the one-time Meta license
agreement for the vision model on this Cloudflare account —
until then the LLaVA fallback answers.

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
