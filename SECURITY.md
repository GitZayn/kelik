# Security — Kelik Data

This document is the threat model for Kelik Data (SPEC §13.5): a
database made of JSON files in a GitHub repository, read and
written from the visitor's browser. It states plainly what is
protected, what is not, and what you must do to keep it that way.
Read it before storing anything you care about.

## The model in one paragraph

Records live in `data/<table>.json` in a GitHub repository.
Non-private fields are plain JSON. `PRIVATE` fields are always
ciphertext: direct writes encrypt them with AES-GCM-256 (format
v2) under a field key derived from the owner's sign-in password
— PBKDF2-HMAC-SHA256 at 600 000 iterations (OWASP guidance),
salt `kelik-data:<owner/repo>`, then HKDF key separation so the
stored-token key differs from the field key. Every ciphertext
is bound to its repository/table/record/field by authenticated
data and padded to a 32-byte bucket. PR-mode submissions seal
`PRIVATE` values to the owner's X25519 public key (ephemeral
ECDH + HKDF-SHA256 + AES-GCM-256, same binding) so a submission
branch never carries plaintext. The owner unseals submissions —
in the browser on sign-in, or with `kelik db unseal` — and they
are re-encrypted under the password key. GitHub stores
ciphertext, timestamps, record counts and every non-private
field. Nothing else protects your data: there is no server, no
per-user access control, and no recovery service. Format v1
ciphertexts (210 000 iterations, no context binding) remain
readable and are upgraded to v2 on the owner's next sign-in.

## What GitHub sees

- Every non-private field value, in full, forever (git history
  included — deleting a record does not erase it from history).
- For `PRIVATE` fields: ciphertext only, plus the fact that a
  value exists and its size within a 32-byte bucket (v2 padding;
  v1 ciphertexts track plaintext length exactly).
- A password **verifier** in `schema.json` (an encryption of a
  known constant) lets sign-in prove the password before any
  write. To a repository reader it is an offline guessing
  oracle — but so is every ciphertext; the 600 000-iteration
  derivation and the private-repository requirement are the
  mitigation. There is no way to verify a password client-side
  without some such oracle.
- Record ids, creation/update timestamps, table schemas
  (including which fields are `PRIVATE`), the published seal
  public key (`sealKey` in `schema.json`), branch names, Pull
  Request titles/bodies, and commit messages.
- On a **public** repository, all of the above is visible to
  everyone, including search engines and scrapers. That is why
  the compiler refuses `PRIVATE` fields on a public repository
  (KL3033) and the runtime re-checks the repository's real
  visibility after sign-in.

GitHub itself (the company) can read everything stored on it,
ciphertext included. Encryption protects `PRIVATE` values from
GitHub's storage and from anyone who obtains the repository
without the password or seal private key; it does not make the
data invisible to GitHub's systems in any stronger sense.

## Secrets and where they live

| Secret | Lives | Never lives |
| --- | --- | --- |
| GitHub token | Typed into the sign-in bar; stored in the browser's `localStorage`, encrypted under the password-derived key; sent only to `api.github.com` | Source (KL3030 hard error), `kelik.json`, compiled output, the data repository |
| Sign-in password | The owner's memory / password manager; typed into the sign-in bar | Disk, storage, the repository, compiled output. Only the derived key exists, in browser memory |
| Seal private key | `.kelik-secrets.json` in the project directory (gitignored, owner-only permissions) and the owner's backup | The data repository, `kelik.json`, compiled output, `localStorage` (browser keeps it in memory only, cleared on sign-out) |
| Seal public key | `schema.json` (`sealKey`) in the data repository — it is public by design | — |

Rules that follow:

- **Never commit `.kelik-secrets.json`.** `kelik db` adds it to
  the project's `.gitignore` when it writes the file, but check
  `git status` before pushing a project anywhere. If it ever
  leaks, rotate immediately with `kelik db sealkey --regen`
  (unseal pending submissions first) and treat every value ever
  sealed to the old key as readable by whoever got it.
- **Back the seal private key up** with
  `kelik db sealkey --export` into a password manager. Losing
  the seal private key makes every still-sealed submission
  **unrecoverable** — there is no reset, no escrow, no support
  desk. The same is true of the sign-in password: lose it and
  the password-encrypted `PRIVATE` values are gone; GitHub
  holds only ciphertext.
- Use a **fine-grained GitHub token** scoped to the one data
  repository, with Contents and Pull requests read/write only,
  and the shortest expiry you can tolerate. A classic
  all-repositories token turns a browser compromise into a full
  account compromise.
- Turn on **two-factor authentication** on the GitHub account.
  Whoever controls the account controls the database: they can
  read every non-private field, delete the repository, and —
  with the password or seal key — read the rest.

## Browser storage and the shared-password model

Encryption is **shared-key**, not per-user. Anyone who has both
a repository token and the sign-in password can read every
`PRIVATE` field; anyone with a token alone can read non-private
fields and ciphertext, and can write or delete records. There
are no roles, no per-record permissions, and no audit trail
beyond git history. Do not share the password as an access
mechanism for people you would not trust with the whole
database.

The token blob in `localStorage` is encrypted with a
dedicated token key (HKDF-separated from the field key), which
protects it from casual inspection of storage — not from an
attacker who can run code on the page origin (see XSS below)
or who can brute-force a weak password offline against the
blob. PBKDF2 at 600 000 iterations slows that down; it does
not stop a determined attacker with a weak password. New
sign-ins enforce a minimum password policy (≥10 characters,
not a repeated character, not a common password); an existing
weak password still unlocks with a warning, and
`kelik db rotate-password` upgrades it. Use a long, unique
password.

Sign-in is transactional: the token, the repository's
visibility and the password are all verified before anything
is stored or any write is enabled, so a wrong password can
never encrypt new data under the wrong key. Repeated failures
back off exponentially. A token without push permission gives
a read-only session. The session auto-locks after 15 minutes
idle, sign-out clears keys and decrypted caches, and "Forget
saved sign-in" deletes the stored token blob. Sign out (or
close the tab on a shared machine) when done: while signed in,
the derived keys, the token and — if provided — the seal
private key are in page memory, and the page can read and
write the database.

## Branches and Pull Requests

PR-mode submissions land on a `kelik-submit/<table>-<id>`
branch with a Pull Request. `PRIVATE` values on that branch are
sealed ciphertext (X25519 sealed box), never plaintext, and the
PR body contains no field values. This closes the old
plaintext window where a submission waited unsealed for the
owner's next sign-in.

What a branch still exposes: non-private field values, the
existence and timing of a submission, and ciphertext lengths.
Anyone with repository read access can see open PRs. Merging is
the owner's moderation step — review the non-private fields
before merging, because merged records are served to every
visitor. Reject by closing the PR and deleting the branch;
note that GitHub keeps closed-PR data reachable by URL for
people with repository access, and git history retains merged
content permanently.

Fully anonymous submissions to a **private** repository are not
possible through the GitHub API (writing needs a token), so
signed-out visitors are asked to sign in; anonymous forms need
a public repository, which cannot hold `PRIVATE` fields. This
is a GitHub platform limit, not a Kelik choice.

### Sealing fallback

Sealing needs WebCrypto X25519. The runtime feature-detects it
(`subtle.generateKey({name:"X25519"})` in a try/catch). If it
is unavailable — older browsers, some in-app webviews — the
runtime **refuses** anonymous PR submission of `PRIVATE` fields
with an honest warning and sends nothing. The visitor must sign
in and use direct mode (password encryption), or use a newer
browser. There is deliberately no plaintext fallback: a
submission that cannot be sealed is not submitted. The same
refusal applies when the database has no published `sealKey`
(run `kelik db create` or `kelik db sealkey --regen`).

## XSS and page-origin trust

Compiled Kelik pages contain no author JavaScript, and the data
runtime renders every record value with `textContent`, never
`innerHTML`, so stored records cannot inject markup into the
page. That removes the classic stored-XSS path through the
database itself.

It does not make the origin bulletproof. **A compromised page
origin breaks everything**: any script that runs on the page —
a hijacked host, a malicious plugin's render output, a
tampered deployment, a browser extension — can read the
password as it is typed, use the in-memory token and keys, and
exfiltrate decrypted `PRIVATE` values. Kelik cannot defend
against code running on its own page. Serve the page over
HTTPS from infrastructure you control, keep plugins trusted
(plugins are compiler-level code; their HTML output is inserted
as-is), and treat the compiled page like any other credential
surface.

## Rate limits, availability, abuse

Every write is a GitHub commit through the Contents API.
Authenticated GitHub API limits (5 000 requests/hour) bound
throughput; this suits small sites — orders, enquiries,
bookings, tens of writes a day — not high-volume applications.
There is no spam filter: a public form can be submitted
repeatedly, and each PR-mode submission creates a branch and a
Pull Request. Moderation is manual. GitHub outages, rate
limiting, or repository deletion take the database offline;
reads fall back to a `localStorage` cache with an honest
offline banner, but writes wait. The repository is the backup:
every write is a commit, so `git log` / `git revert` recovers
any earlier state — clone the repository somewhere safe if the
data matters.

## What Kelik Data is not for

- **Payment data.** Never store card numbers, bank details or
  payment credentials in any field, private or not. Use a real
  payment provider.
- **Regulated or high-sensitivity data** — health records,
  government identifiers, children's data, credentials of any
  kind. Shared-key encryption, git-history permanence and
  GitHub-as-processor do not meet those bars.
- **Data you must be able to truly delete.** Git history keeps
  every version; a record removed from the current file remains
  in history (ciphertext for `PRIVATE` fields, plaintext for
  the rest). If erasure rights apply to your data, this is the
  wrong store.
- **Multi-user access control.** One password, one seal key,
  one token scope. If different people need different access,
  you need a real backend.

## Supabase backend (v3.7)

The Supabase backend (SPEC §13.7) moves enforcement to the
server: Postgres row-level security decides what each request
may read or write, and the page holds only the **anon key** —
public by design, safe to publish because RLS is the boundary.
The generated policies give anonymous reads only to tables
marked `PUBLIC TRUE` (refused at build time when the table has
`PRIVATE` fields, KL3058), anonymous inserts only into `queue`
tables with `status = 'pending'`, and all other access to
signed-in `owner`/`staff`/`kitchen` roles; deletes are
owner-only. `ACTION` RPCs are `security definer` functions that
refuse anonymous callers and perform stock changes atomically.

- **The service-role key must never reach Kelik.** It bypasses
  RLS entirely. The compiler treats `sb_secret_…` keys and
  service-role JWTs in source, `kelik.json` or output as hard
  errors (KL3030), and `kelik verify` re-checks the emitted
  document. If one ever appears in a page, rotate it in the
  Supabase dashboard — it is exposed.
- **ENCRYPTED fields** add client-side AES-GCM on top of RLS
  (same v2 construction as the GitHub backend). Public queue
  submissions seal to the owner's X25519 `SEALKEY`; the private
  half is imported per browser (`KelikSupabase.importSealKey`)
  and stored in that browser's localStorage — anyone with the
  unlocked browser profile can read sealed values, so import it
  only on the owner's own device and back it up in a password
  manager. Losing the password *and* the seal private key loses
  ENCRYPTED values; RLS cannot recover ciphertext.
- **Sessions** live in localStorage (`kelik-sb-session`). A
  page-origin XSS would inherit the session — the same
  page-origin trust caveat as the GitHub backend applies.
- **Payments:** Stripe Payment Links only; card data is entered
  on Stripe's page and never touches Kelik or Supabase. The
  optional webhook Edge Function verifies Stripe signatures
  before flipping an order to `paid`; without it, the success
  redirect + manual staff confirmation is the fallback — treat
  `paid` from a redirect as a hint, not proof, for high-value
  orders.
- **Deletion:** unlike GitHub history, Supabase rows truly
  delete (subject to Supabase's own backups). The GitHub
  backend's erasure caveat above does not apply here.

## Full-stack permissions (v3.8): shared key vs per-user

Spec 3.8 adds per-user access control. The two encryption
models now available are different tools; choose deliberately:

- **Shared-key (GitHub backend, and Supabase `ENCRYPTED`
  without `PERUSER`).** One password-derived AES-GCM key opens
  every PRIVATE/ENCRYPTED value. Anyone who knows the password
  reads everything; revoking one person means rotating the
  password for everyone (`kelik db rotate-password`). Right
  for a single-owner business where staff are trusted with the
  whole dataset (the owner and their kitchen staff). Wrong for
  customer-facing data where users must not read each other's
  records.
- **Per-user RLS + PERUSER keys (Supabase).** `PERMIT` matrices
  and `OWNER` fields make the *database* enforce row-level
  isolation: a signed-in customer can only ever fetch their own
  rows, whatever the page does — the page is not trusted with
  the decision. `ENCRYPTED PERUSER` additionally derives the
  encryption key per user, so even a database dump does not
  let one user open another's values, and staff who can read a
  row via RLS still cannot decrypt its PERUSER fields without
  that user's password. Right for customer accounts, bookings,
  orders. Costs: losing a user's password loses their PERUSER
  values (no recovery unless the owner keeps one), and RLS is
  row-level only — column privacy still needs PRIVATE/
  ENCRYPTED fields or an `API … PUBLIC` restricted view, never
  a PERMIT alone (the compiler refuses `PERMIT "READ public"`
  over PRIVATE fields, KL3058).

Further 3.8 boundaries:

- **Relations** are real foreign keys on Supabase (the database
  rejects orphaned references); on GitHub they are stored ids
  resolved client-side with no enforcement — a deleted target
  leaves a dangling id that renders as a short id, and nothing
  stops a writer with repo access from forging references.
  Anyone with write access to the data repo could already
  rewrite records; relations do not change that trust model.
- **Generated functions** (`FUNCTION`/`ON`/`SCHEDULE`) run on
  Supabase Edge Functions. The scaffold verifies user JWTs;
  database triggers and cron jobs authenticate with the
  service-role key, which the owner pastes into the SQL editor
  over a marked placeholder — it is never in Kelik source,
  kelik.json or the page, and the compiler still rejects it
  anywhere it can see (KL3030). Treat trigger SQL in the
  database as holding a live secret: rotating the service-role
  key requires re-running that SQL. The handler body is owner
  code — Kelik validates the shell (auth, input shapes), not
  what the handler does with valid input.
- **Public API views** (`API … PUBLIC`) expose only
  non-PRIVATE, non-ENCRYPTED columns to anonymous readers;
  everything else stays behind RLS. Review `API.md` before
  publishing: a column that is merely *not marked* PRIVATE is
  public in the view.
- **Search/pagination** run server-side with indexed fields;
  `ilike` search over a field is still a scan the index may
  only partly help — the generated indexes keep it bounded for
  small-business volumes, and `PAGE` caps every response.

## Recommended setup

1. Private repository (the compiler enforces it for `PRIVATE`
   fields; keep it private even without them).
2. Fine-grained token, single-repository scope, Contents +
   Pull requests read/write, short expiry.
3. GitHub two-factor authentication on the owner account.
4. Long unique sign-in password; seal private key backed up in
   a password manager (`kelik db sealkey --export`).
5. Branch protection on ( `kelik db create` applies it
   best-effort) so submissions arrive as PRs you review.
6. Periodically run `kelik db status`: it reports the
   published seal key, local key presence, sealed-pending and
   plaintext-`PRIVATE` counts, and schema drift.
7. Rotate the seal key (`kelik db sealkey --regen`) if the
   private key may have leaked — after unsealing pending
   submissions, since rotation orphans values sealed to the
   old key.
8. Pin the seal key in source (`SEALKEY "<base64>"` in the
   `DATA` block) so a swapped `schema.json` key cannot redirect
   submissions; rotate the sign-in password with
   `kelik db rotate-password` if it may have leaked.

## Security audit — 2026-12-10

**Provenance:** this was a **self-audit** by Kelik's own
maintainers (AI-assisted), not an independent external audit,
and it covered only Kelik Data as of 3.3.0 — not the current
release and not the compiler, edit mode, Live-Data, MCP, proof,
Shop or Studio/Editor subsystems. See the label at the top of
`docs/SECURITY-AUDIT-3.3.md` before citing it.

An adversarial self-audit of the 3.3.0 code (token handling,
authentication, encryption, concurrent writes, GitHub API
robustness) found and fixed: ciphertexts not bound to their
context (swappable between fields/records — now AAD-bound,
format v2); PBKDF2 below current OWASP guidance and one key
serving both field encryption and token storage (now 600 000
iterations + HKDF key separation); a wrong-password sign-in
that could store the token and encrypt new data under the
wrong key (now transactional, verifier-checked, with backoff
and a password policy); clock-skew-dependent conflict
resolution and delete-by-absence (now monotonic `rev`,
deterministic merge with reported conflicts, tombstones, an
offline write queue); repository visibility checked only at
sign-in (now re-checked before every write); malformed or
oversized repository JSON silently read as empty (now fails
closed, with record sanitization against prototype pollution
and type-coercion attacks); and several smaller issues
(unbounded offline cache, unchecked PR links, an API-base
override that could redirect tokens, rate limits reported as
sign-in failures). Every fix carries an adversarial test in
`tests/data-security.test.ts`. The full finding-by-finding
report is `docs/SECURITY-AUDIT-3.3.md`.

Residual risks that remain by design: the shared-password
model (anyone with password + token reads `PRIVATE` fields;
losing the password or seal key loses the data); metadata
exposure to repository readers (record counts, padded sizes,
commit timing, plaintext non-private fields); the password
verifier as an offline guessing oracle to repository readers
(mitigated, not eliminated); GitHub availability, rate limits
and terms as hard dependencies (one commit per write — tens of
writes a day, no SQL, no transactions); seal-key trust equal
to repository-write trust unless `SEALKEY` is pinned; a device
offline longer than the tombstone-compaction window (default
30 days) can resurrect a deleted record; and page-origin XSS
from outside Kelik would still expose in-memory keys during a
session (auto-lock and `textContent`-only rendering reduce,
not eliminate, that window).

## npm package provenance

The only official npm package is **`kelik`**
(`github.com/GitZayn/kelik`); `kelik-mcp` and `kelik-lsp` are
bins inside it, not separate packages — `npx kelik-mcp` without
`-p kelik` would fetch an unrelated package if that name is
ever registered, so always use `npx -y -p kelik kelik-mcp`.
Releases do not currently carry npm provenance attestations,
and the publishing account's two-factor status is not publicly
verifiable from the registry; neither is claimed. Pin exact
versions and check the package name, repository field and
`dist.integrity` when installing.

## Reporting

If you find a security problem in Kelik Data itself, report it
through the repository's issue tracker — but never paste a
real token, password or seal private key into an issue. Revoke
and rotate first, report second.

## Kelik Shop & multi-user: we hold nothing of yours (3.17)

Hard rule: **users' data, API keys and logins never come to
Kelik or its makers.** There is no central Kelik database of
shops, orders or customers.

- Merchant Stripe/PayPal **secret keys never enter Kelik**:
  site config carries only provider-hosted payment links or
  publishable/public identifiers. Secret keys stay in the
  merchant's own backend or hosting environment. The compiler
  rejects secret-key patterns in SHOP config (KL3166), and
  `kelik verify` fails any document containing one.
- Customer accounts and passwords live in the merchant's
  chosen backend (Supabase, MySQL, Postgres, GitHub or Local),
  hashed by that backend. Kelik stores no passwords and no
  customer personal data centrally. Guest checkout always works.
- Team invites and roles (owner/editor/viewer) are stored in
  the merchant's backend, not with us; role enforcement happens
  server-side there.
- Orders go to the merchant's own ORDERS endpoint or stay in
  the visitor's browser until the merchant collects them.
- If a hosted Kelik Cloud ever exists, it will be opt-in and
  this rule will be revisited with the owner first — it is not
  part of the 3.17 design.
