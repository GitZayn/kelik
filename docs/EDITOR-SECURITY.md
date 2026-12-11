# Editor & admin security (3.11)

The per-site admin is Kelik's #1 attack surface: it is the one
place where a browser can change a live website. This document
maps today's real attacks (research: kelik-attack-landscape,
2026-12-11 — OWASP Top 10:2025, Patchstack's Oct 2026 WordPress
stored-XSS campaign, DBIR 2026 credential abuse, the Sep 2026
Supabase RLS-off exposure, the npm Shai-Hulud worms) to the
defence Kelik ships and the test that proves it.

Test suite: `tests/editor-security.test.ts` (27 tests) +
`tests/editor.test.ts` (10) — **37/37 passing** at 3.11 build
time, alongside the full Kelik suite and its security
regressions (KL3030 secret ban, KL3003 URL rule, form taint
KL3089–3092, `tests/security-audit.test.ts`).

## Threat model

- **Assets:** the live site, its sources, the owner's account,
  the GitHub token (live mode), visitor trust.
- **Attackers:** credential stuffers with breached password
  lists; stored-XSS payloads planted in editable fields (the
  Patchstack pattern: XSS rides the admin session to create a
  hidden admin); cross-tenant probes (IDOR); malicious uploads;
  CSRF from a site the owner visits while signed in; anyone who
  can reach `/admin/`.
- **Trust boundaries:** the static panel is **untrusted UI** —
  every check runs again server-side. The backend (localhost
  server or the live API) holds all secrets. Compiled output is
  treated as hostile until `kelik verify` passes.

## P0 — must hold before "done"

| # | Attack (2026 evidence) | Defence in Kelik 3.11 | Test result |
| --- | --- | --- | --- |
| 1 | Credential stuffing / phishing (DBIR 2026: credential abuse in 39% of breaches) | **TOTP MFA mandatory** (RFC 6238, replay-guarded); breached-password screening (local denylist + Have I Been Pwned k-anonymity — only a SHA-1 prefix leaves the machine); scrypt (N=32768) + constant-time compare; 5 failures → lockout doubling 5→60 min; generic login errors (no user enumeration); **no email password reset** (reset would bypass MFA); no default credentials — first-run setup creates the account, unusable until MFA is confirmed | Stuffing simulation throttled + locked ✓; password without code refused ✓; code replay refused ✓; breached password refused at setup (live HIBP caught "correct horse battery staple" in smoke test) ✓; errors byte-identical ✓ |
| 2 | Stored XSS riding the admin session (Patchstack Oct 2026 WP campaign) | Every editable value renders through the compiler's escaping (text, DATA fields, alt text, settings); URLs allowlisted (http/https/mailto/tel/relative; `javascript:`/`data:`/`//`/control chars rejected, KE-URL); admin UI builds DOM with `textContent` only (no `innerHTML`); admin CSP `script-src 'self'`; preview iframe is sandboxed to an opaque origin and the editables JSON is `\u003c`-escaped so `</script>` cannot break out; static output ships CSP + nosniff + frame-ancestors + Referrer-Policy + security.txt | 8 payloads (`<script>`, `onerror=`, `onmouseover=`, `<svg onload>`, `<a href=javascript:>`, `{{7*7}}`, markdown-link, `<iframe>`) inert in published site, DATA fields, alt text and preview ✓ |
| 3 | Broken access control / IDOR (OWASP #1) | Per-site sessions are bound to one `siteId`; every site route re-checks it; studio sessions see only sites in the workspace; unauthenticated requests get 401 everywhere | Tenant-B session → 403 on tenant-A model/edit/publish/history ✓; 8 unauthenticated routes → 401 ✓ |
| 4 | Supabase RLS-off exposure (16,326 DBs, Sep 2026) | Supabase live-editing is **not wired in 3.11** (GitHub route ships). The compiler already bans `service_role` in browser code (KL3030) and generates PERMIT-matrix RLS for DATA. Shipping the Supabase route requires: CI gate failing any public table with RLS off, `service_role` server-only, anon-key test returning zero private rows — recorded here as a hard gate, not an afterthought | KL3030 regression in main suite ✓; Supabase route: not shipped (honest) |
| 5 | Malicious uploads (polyglots, SVG script) | Magic-byte sniffing (PNG/JPEG/WebP/GIF only); **SVG rejected** with a plain message; 8 MB cap; server-side re-encode with sharp (max 1600px, metadata stripped) — decoder failures reject the file; server-generated filenames (`img-<hex>`), no client names, no overwrite | SVG-with-script rejected ✓; PHP-as-JPG rejected ✓; PNG polyglot rejected by decoder / payload absent after re-encode ✓; 9 MB rejected ✓ |
| 6 | Supply-chain compromise (Shai-Hulud) | Editor adds **zero new runtime dependencies** (node:crypto/node:http + the existing compiler; sharp was already a dependency); lockfile committed; CI uses `npm ci`; admin API template pins `kelik` and holds no install scripts. **Kelik's own npm publishing must move to Trusted Publishing (OIDC)** and retire the classic token — owner step in npm settings, flagged in the 3.11 report | Dependency audit: no additions ✓ (OIDC move = owner action) |
| 7 | MCP / agent prompt injection | Editor API treats all input as untrusted: strict JSON schema allowlists, length caps, `__proto__`/`constructor` keys rejected; publish/rollback require **human step-up re-auth** (password + TOTP within 5 min); GitHub token is per-site, single-repo, Contents-only; audit log flags publish/password/lockout events | Prototype-pollution keys → 400 ✓; publish without fresh step-up → KE-STEPUP ✓ |
| 8 | CSRF | Mutations require session cookie + `x-kelik-csrf` header + `Origin` == host; cookie `HttpOnly; SameSite=Lax; Secure` on https; admin `frame-ancestors 'none'` | Missing token → 403 ✓; foreign Origin with token → 403 ✓; cookie flags asserted ✓ |

## P1 — shipped hardening

| Attack | Defence | Test |
| --- | --- | --- |
| Injection into `.kelik` source (quotes/newlines/`END PAGE`/`SCRIPT` breakouts) | Edits mutate the AST and re-print — never string concatenation. The printer escapes `\\`, `\"`, `\n` and strips C0 controls (fuzz-found fix). Hostile list + 200-case random fuzz round-trip as data only; no SCRIPT node can appear | Fuzz suite ✓ |
| SQL/command injection | No shell anywhere; GitHub backend uses only the Contents/Trees REST API with constructed URLs (no user-supplied URLs fetched — SSRF closed); typed DATA validation runs server-side (MONEY/NUMBER/EMAIL/TEL/DATE/BOOL/CHOICE/URL) | Fake-fetch GitHub test asserts API-only calls ✓; typed validation messages ✓ |
| Session hijack | 12 h sessions, invalidated on password change; live mode uses HMAC-signed stateless tokens (secret in env only); step-up for publish/rollback/password | Password change → old session 401 ✓ |
| Path traversal | All paths resolved inside the project root (`safeRelPath`); `..`, absolute paths, backslashes and control chars rejected; preview assets served from a checked prefix | Traversal writes → 400 ✓; asset escape → 404 ✓ |
| Security misconfiguration (OWASP #2) | Build emits `_headers` + `vercel.json` (CSP, HSTS, nosniff, frame-ancestors, Referrer-Policy, Permissions-Policy) and `.well-known/security.txt`; admin is `noindex`, excluded from sitemap/robots, `cache-control: no-store`; admin route serves no source files; published files and admin config scanned for secrets in tests | Headers emitted ✓; secret scan (password, hash, salt, TOTP, tokens) clean ✓ |
| Hostile edit reaching production | Publish gate: build → `kelik verify` on every page → only then write/commit. A failed proof leaves dist/live untouched. Hostile values are blocked at save with plain-language reasons (bad colour token, bad URL, bad typed value) | Corrupted-source publish blocked, dist byte-untouched ✓; bad token → KE-TOKEN ✓ |
| Tampering / no accountability | Append-only audit log (logins, lockouts, edits, publishes, rollbacks, password changes) with `[ALERT]` flags; live publishes are Git commits (`kelik-publish: …`) — tamper-evident history; rollback republishes a snapshot, never rewrites history | Audit entries asserted ✓; rollback byte-identical ✓ |

## Honest residual risks

- **Static hosting alone cannot run a live admin safely.** The
  panel is UI; without the backend API there is nothing to
  authenticate against. Live editing requires `editor/api/`
  (or localhost mode). The panel says so when unconfigured.
- **Static-page CSP keeps `'unsafe-inline'`** for script/style:
  compiled Kelik pages embed their interaction runtime inline.
  The admin CSP has no inline allowance. Tightening static CSP
  needs nonce-based emission — future work, stated plainly.
- **Localhost mode trusts the machine.** Anyone with access to
  the computer (or the project folder) can reset the account by
  deleting `.kelik-editor/auth.json` — the documented recovery
  path. The server binds `127.0.0.1` only.
- **TOTP, not passkeys.** Passkeys/WebAuthn are the stronger
  answer to phishing; TOTP + breached-password screening +
  lockout is the 3.11 baseline. Passkeys are the named upgrade.
- **HIBP screening fails open** on network error (a local
  denylist still applies) so setup never dead-ends offline; a
  confirmed breach hit always fails closed.
- **The GitHub token is a bearer credential.** It is scoped to
  one repo's Contents; rotating it is a Vercel env change.
  GitHub App installation tokens are the stricter future shape.
- **Click-to-edit matching is heuristic** (visible text matched
  to source in reading order). Unmatched text stays editable via
  the page-text list; edits can never touch layout or code.
