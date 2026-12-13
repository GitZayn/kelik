# Kelik Studio — SEO, Booking, Forms, API and Site health

Five Studio screens, each backed by a pure model in
`src/studio/` that the tests cover directly. Everything the
screens save lives in the website's own source or database —
Kelik never holds keys, bookings or enquiries centrally.

## SEO screen (`src/studio/seo.ts`)

Per page: title, meta description, canonical URL, social-share
image, author and robots indexing (`index` / `noindex`), read
from and written back to the page's HEAD in Kelik source. The
compiler emits canonical, Open Graph and Twitter tags from
those fields, and the BUSINESS block emits business structured
data (schema) — the screen reports which pages carry it.

Checks run across the whole site in plain English: missing,
short or over-long titles/descriptions, duplicates, missing or
wrong-domain canonicals, missing share images, `noindex`
pages, H1 count and image alt text, each with the fix.

From the site address the screen fills missing canonicals and
generates `sitemap.xml` (indexable pages only, canonical URLs
preferred) and `robots.txt` (with the sitemap line) for the
publish set. A sitemap is refused when no real https address
exists — invented addresses are worse than none.

## Booking (`src/studio/booking.ts`)

Services (duration, buffer, display price, places per slot),
weekly availability windows, closed dates, minimum notice and
how far ahead bookings open. Slot generation fits whole
appointments inside windows and respects capacity, so classes
and tables can share a slot while one-to-one services cannot
double-book. Bookings confirm/cancel, produce a confirmation
message and a calendar (`.ics`) file, and the diary lists
upcoming appointments.

Bookings never collect card details: card-shaped fields or
numbers are refused with an explanation. A display price is
shown to customers; payment happens through the owner's own
payment link or in person.

In Studio, records persist in the browser (local mode, labelled
as such). The booking form inserted on a page collects requests
on the live site; locking slots for every visitor at once and
sending reminders run on the owner's backend using this same
model.

## Form builder (`src/studio/form-builder.ts`)

Field types: short/long text, email, phone, number, date,
dropdown, tap choices (multi-select) and password. Fields can
be required, carry choices, appear conditionally
(`SHOWIF "Event type EQUALS Wedding"` — hidden fields never
submit) and group into multi-step wizard steps with per-step
validation. Definitions compile to real Kelik `FORM` source, so
the page gets the honeypot spam trap, honest delivery states
and proof claims.

Submissions are validated against the definition (conditional
fields dropped when hidden) and spam-screened beyond the
honeypot: link stuffing, known pitch phrases, shouting and
impossibly fast fills score towards review/spam verdicts.
Accepted submissions land in the Studio inbox in the usual
enquiry shape; spam is dropped with the reason.

## Content API (`src/studio/content-api.ts`)

A REST API for site content, mounted by the owner's backend at
`/api/content`:

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/` | read — collections and counts |
| GET | `/:collection` | read — list (`status`, `q`, `limit`, `offset`) |
| GET | `/:collection/:slug` | read — one record |
| POST | `/:collection` | write — create |
| PUT | `/:collection/:slug` | write — update (fields merge) |
| DELETE | `/:collection/:slug` | write — delete |

Authentication is a bearer API key created in Studio. Keys are
shown once; only a SHA-256 hash and prefix are stored, in the
website's own database. `content:read` keys see published
records only; `content:write` keys manage everything,
including drafts. Revoking a key stops it immediately.
Generated Markdown documentation (auth, endpoints, examples,
errors, hosting note) downloads from the API screen, and the
screen runs the real handler against an in-browser store so
every endpoint can be tried before deploying.

## Site health (`src/studio/site-health.ts`)

Checks grouped as SSL & domain, Database, Backups, Version,
Security and Content: domain set and valid, HTTPS answering,
certificate expiry (warns inside 21 days, fails when expired),
www redirect, database kind and last successful connection,
backup age, Kelik version against the latest known, secrets in
page source, two-factor sign-in coverage, forms that cannot
deliver, build errors, SEO gaps and sitemap/robots readiness.

Every alert is plain English with the exact fix. A check that
cannot be verified from measured facts reports **unknown** —
excluded from the score, never counted as a pass. Studio
measures pages, forms, secrets and version itself; live-site
facts (HTTPS, certificate date, database/backup times) are
confirmed by the owner from their hosting/backend.
