# Kelik Data — security audit of 3.3.0

> **Provenance — read this first.** This is a **self-audit**: it
> was carried out by Kelik's own maintainers (with AI assistance),
> not by an independent external security firm, and no external
> auditor has reviewed Kelik. It covers **only** the Kelik Data
> code as of **3.3.0** (2026-12-10) — the scope in the next
> paragraph. It is **not** an audit of the current release
> (3.20.x at the time of this note) and says nothing about the
> compiler, Click-to-Edit, Live-Data, the MCP server, proof
> records, Shop, Studio/Editor or any other subsystem added or
> changed since 3.3.0. Findings below were fixed in that pass
> with regression tests; later code needs its own review, and
> this document must not be cited as "Kelik passed a security
> audit" without the self-audit, scope and version qualifiers.

Date: 2026-12-10. Scope: `src/data/*`, the data runtime embedded
in compiled pages (`src/data/runtime.ts`), the `kelik db` CLI,
and the existing test suites, reviewed adversarially in the
areas an external re-review flagged: GitHub token handling,
authentication, encryption, and concurrent writes. Every
finding below was fixed in this pass and carries a regression
test in `tests/data-security.test.ts` (or the CLI suite).

Severity scale: **High** = data loss or confidentiality break
reachable in normal use; **Medium** = real weakness needing a
specific condition; **Low** = hardening gap.

## Encryption

### E1 — Ciphertexts not bound to context (High)

AES-GCM was used without additional authenticated data, so a
ciphertext could be copied between fields, records, tables or
repositories and would still decrypt — an attacker with repo
write access could swap values silently.

**Fix:** format v2 binds every ciphertext to
`kelik-v2\n<repo>\n<table>\n<record-id>\n<field>` as AAD (sealed
values use HKDF info `kelik-sealed-field-v2` plus the same
AAD). Swaps fail authentication. Tests: field/record/table/
repo swap attempts all reject.

### E2 — IV reuse risk (checked, sound)

IVs are 96-bit `crypto.getRandomValues` per encryption, never
derived or counter-based. No reuse path found. Test: 1000
encryptions produce 1000 distinct IVs.

### E3 — One key for fields and token storage; PBKDF2 below guidance (Medium)

A single PBKDF2 key (210 000 iterations) encrypted both
`PRIVATE` fields and the stored GitHub token, and 210 000 is
below the OWASP Password Storage recommendation (600 000 for
PBKDF2-HMAC-SHA256).

**Fix:** v2 derives a master key at 600 000 iterations and
HKDF-separates a field key (`kelik-field-v2`) from a token key
(`kelik-token-v2`); the token blob is AAD-bound to the
repository. The v1 key is derived lazily for reads. Test: a
token blob cannot be opened with the field key and vice versa.

### E4 — Unversioned ciphertext; malformed values treated as plaintext (High)

Ciphertexts carried no version. A malformed "protected" object
was classified as plaintext by several paths and could be
re-encrypted as the literal string `"[object Object]"`,
destroying the value; unknown future formats would have been
misread the same way.

**Fix:** `v: 2` marker; strict shape validation (IV exactly 16
base64 chars, ciphertext length rules, valid seal key); a
single `isMalformedProtectedValue` check fails closed in
validation, unsealing, rotation and display. Tests: malformed
shapes reject everywhere, including a parser fuzz sweep.

### E5 — Ciphertext length leaks plaintext length (Low)

GCM ciphertext length equals plaintext length.

**Fix:** v2 plaintexts are padded to 32-byte multiples (4-byte
length prefix) before encryption, so only a coarse size bucket
leaks. Metadata that still leaks (record counts, commit
timing, plaintext non-private fields) is documented in
`SECURITY.md`. Test: two different-length values in one bucket
produce equal ciphertext lengths.

## Token handling and authentication

### A1 — No password policy (Medium)

Any password was accepted, including one character.

**Fix:** new sign-ins and rotations require ≥10 characters,
not a single repeated character, not a common password. An
existing weak password still unlocks (owner is never locked
out of their own data) with a visible warning. Test: policy
matrix.

### A2 — Wrong password could encrypt new data under the wrong key (High)

With a fresh token and a wrong password, sign-in stored the
token blob and enabled writes; new `PRIVATE` values were then
encrypted under the wrong key and became unreadable to the
real password. The blob was also persisted before the token
was verified (O1).

**Fix:** transactional unlock — stage keys and token, verify
the token against the repository, verify visibility, prove
the password (stored `verifier`, else decrypt-probe of an
existing ciphertext), and only then persist the blob and
commit the session. Writes stay blocked while the password is
unverified. A verifier is published on first verified sign-in
and by `db unseal`/`rotate-password`. Test: wrong-password
sign-in against a verifier rejects and leaves no blob.

### A3 — No failure backoff (Low)

Unlimited password attempts at full speed.

**Fix:** localStorage failure counter with exponential delay
after 3 failures (cap 30 s); network and rate-limit failures
do not count. (Offline brute force against the blob is bounded
by the KDF, not this counter — documented.)

### A4 — Read-only tokens failed confusingly (Low)

A token without push permission signed in "successfully" and
then produced raw API errors on write.

**Fix:** `permissions.push` is read from the repository info;
read-only sessions disable edit UI and block writes with an
honest message.

### T2 — No session timeout; secrets retained in inputs (Medium)

Sessions never locked; token/password inputs kept their
values after unlock.

**Fix:** 15-minute idle auto-lock (activity resets it), inputs
cleared after unlock, decrypted caches dropped on lock, and a
"Forget saved sign-in" button deletes the stored blob.

### T5 — API-base override could redirect the token (Medium)

`window.KELIK_DATA_API` was honoured for any host — a script
on the page could point the runtime at an attacker server and
collect the token.

**Fix:** the override is honoured only for
`https://api.github.com` or loopback hosts.

### T6 — PR links rendered unchecked (Low)

The PR `htmlUrl` from the API was linkified as-is.

**Fix:** only `https://github.com/` URLs are linked. Token
scope guidance (fine-grained, single repo, Contents + Pull
requests) added to the sign-in note and `SECURITY.md`.

### O4 — Editing a locked record destroyed its ciphertext (High)

When a `PRIVATE` field could not be decrypted, the edit form
showed it blank and saving overwrote the ciphertext with the
blank value.

**Fix:** undecryptable fields are marked locked; saving with
the field left blank preserves the stored ciphertext, the
required-field check exempts locked fields, and a warning
explains the state.

## Concurrent writes

### C1 — Clock-skew-dependent last-writer-wins (Medium)

Merge order was `updated` timestamps only; a device with a
fast clock won every conflict, and a slow-clock edit could be
silently discarded.

**Fix:** per-record monotonic `rev`, incremented on every
edit; merge order is (rev, updated, deterministic content
hash over canonical JSON — identical in Node and the browser
runtime). Test: a higher-rev edit with an *older* timestamp
wins.

### C2 — Same-record conflicts resolved silently (Medium)

Two editors changing one record: one edit vanished with no
signal.

**Fix:** same-rev conflicts are detected, resolved
deterministically on every client (content hash), and
reported in the status line / write result. Tests: both
merge orders pick the same winner; the conflict is surfaced.

### C3 — PR submission race (Low)

Two submissions of one record id: the second got a raw 422.

**Fix:** a 422 on PR creation looks up the existing open PR
for the branch and returns it (Node and runtime).

### C4 — Lost-response retry (checked, sound)

A write whose response was lost retried into a SHA conflict
and merged — idempotent by record id; with `rev` + content
hash it is now also order-stable.

### C5 — Deletes by absence; no offline writes (Medium)

Deletion removed the record, so a concurrent older edit (or a
stale offline client) resurrected it. Offline edits were
simply refused.

**Fix:** deletes write tombstones (`deleted: true`, fields
cleared, rev bumped); `kelik db compact` removes tombstones
older than 30 days (configurable; `--days 0` needs `--force`).
The browser runtime queues offline writes (already-encrypted
records and tombstones, cap 100) and replays them on
reconnect. Tests: tombstone beats stale edit; compact keeps
recent tombstones.

## GitHub API robustness

### G1 — Visibility checked only at sign-in (High)

A repository made public *after* sign-in kept accepting
private writes until the next sign-in (TOCTOU).

**Fix:** visibility is re-checked immediately before every
write (Node `writeTableFileDetailed`/`createSubmissionPr`,
runtime `writeTable`/`createSubmissionPr`). Test: flipping a
mock repo to public mid-session blocks the write.

### G2 — Rate limits reported as sign-in failures (Low)

403/429 responses surfaced as generic or auth errors.

**Fix:** `GitHubError.rateLimited` + `retryAfterSec` parsed
from headers; Node GETs back off once (≤10 s); the runtime
shows an honest rate-limit message with the retry delay.
Test: typed rate-limit error from a mocked 403.

### G3 — Malicious repository content trusted (High)

Repository JSON was parsed permissively: `__proto__` field
names, non-scalar values, duplicate ids, oversized files and
fake ciphertext objects all flowed into the runtime; a
swapped `schema.json` seal key would redirect submissions.

**Fix:** `sanitizeRecord` on every load (id regex, schema-field
whitelist, reserved keys dropped, scalar-or-ciphertext values
only, caps: 4 MB file / 5000 records / 10 000 chars per field,
duplicate ids merged); the runtime mirrors this with
null-prototype maps; compile-time `KL3037` now also reserves
`rev`/`deleted`/prototype keys. A `SEALKEY "<base64>"` pin in
the `DATA` block makes the runtime refuse a mismatched
published key (malformed pin = KL3056). Tests: `__proto__`
pollution attempt, fake-ciphertext drop, oversize refusal,
pin compile + refusal.

### G4 — Malformed/oversized files read as empty tables (High)

Unparseable JSON and the Contents API's `encoding: "none"`
large-file response both degraded to "no records" — a later
write would then overwrite the real data with the empty view.

**Fix:** malformed non-empty content throws (`DataParseError`);
large-file responses throw a 413-style error; the detailed
parser reports dropped-record counts and warnings, surfaced
by `kelik db status`. Tests: malformed JSON, encoding-none
and oversize cases all fail closed.

### G5/G6 — Branch names and repo config (Low)

Record ids flow into branch names; the embedded repo string
was trusted. The id regex (G3) makes branch names safe, and
the runtime validates the `owner/repo` shape at boot,
disabling malformed tables.

## XSS

The runtime already rendered record data exclusively via
`textContent`; no `innerHTML` sink existed. This pass made
that a verified invariant: `kelik verify`'s `data-encryption`
claim now rejects `innerHTML =` sinks in the data runtime and
requires the v2 markers (`600000`, `kelik-field-v2`), and a
test asserts the built runtime contains no `innerHTML =`.

## Format migration

- v1 ciphertexts remain readable everywhere; the v1 key is
  derived lazily. Owner sign-in and `kelik db unseal` upgrade
  v1 values to v2 opportunistically; `kelik db rotate-password`
  re-encrypts everything under a new password (per-table
  commits, fails closed on any undecryptable value).
- Legacy records without `rev` are treated as rev 0 and gain a
  rev on their next edit.
- Token blobs migrate v1 → v2 after the first verified
  sign-in.

## Residual risks (unchanged by design)

- **Shared-password model.** Anyone with the password and a
  repo token reads `PRIVATE` fields; losing the password (or
  the seal private key) loses the data. There is no server to
  reset anything.
- **Metadata leakage.** Repository readers see record counts,
  padded ciphertext sizes, commit timing/authors, and all
  non-private fields in plaintext.
- **Verifier oracle.** The stored verifier lets a repo reader
  test password guesses offline — as does every ciphertext.
  Mitigated by the private-repo requirement and 600 000
  PBKDF2 iterations; not eliminable in a client-only design.
- **GitHub dependency.** Availability, rate limits and terms
  are hard dependencies; one commit per write suits tens of
  writes a day, not high-volume or payment data. No SQL, no
  transactions.
- **Seal-key trust.** Without a `SEALKEY` pin, trust in the
  published seal key equals trust in repository write access.
- **Tombstone window.** A device offline longer than the
  compact cutoff (default 30 days) can resurrect a deleted
  record.
- **Page-origin XSS.** Script running on the page origin from
  outside Kelik (host compromise, malicious plugin output)
  would still see in-memory keys during a session. Auto-lock,
  `textContent`-only rendering and input clearing shrink the
  window; they cannot remove it.
