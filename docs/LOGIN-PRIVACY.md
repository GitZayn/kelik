# Kelik login — central accounts on Cloudflare

Zain's decision (2026-12-14): Kelik Accounts are central,
hosted on Zain's Cloudflare account (Workers + D1, free
tier / startup credits) — see cloud/accounts. Only account
basics are stored; passwords are hashed, never plaintext.
The local PC profile below remains as an offline lock.

- **Desktop app account**: the app ships connected to the
  accounts endpoint (`accounts.kelik.zee-developers.co.uk`,
  overridable via `KELIK_ACCOUNTS_URL` / Settings
  `account.accountsUrl`). Register and log in happen in the
  app login page; the session token stays in an HttpOnly
  cookie on the user's PC. Deploy is Zain's tap — until then
  the page fails honestly, never fakes a login.
- **Local lock** is a local profile on the user's own
  PC only (`kelik-local-login.json` in the app's userData,
  written with 0600 permissions). Passwords and the one-time
  recovery code are stored as scrypt hashes only — never
  plaintext, never sent anywhere. The lock is optional: no
  profile, or lock off, means Kelik opens as before.
- **Recovery is honest**: the recovery code is shown once at
  setup. For the local lock, the code is the only way back in;
  using it issues a new one. Central account password reset
  by email needs a mail sender (next step).
- **Website Studio logins** live in that website's own
  database — the owner's MySQL/Postgres (or Supabase project),
  set up once per website. See `src/studio/studio-logins.ts`.
  One website = one Studio = its own database and logins.
- Sessions are random tokens held in memory on the PC;
  cookies are HttpOnly + SameSite=Lax. Five wrong tries lock
  login for 5 minutes, doubling per lockout (max 1 hour).
