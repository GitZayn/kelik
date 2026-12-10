# Showcase: a driving-school site in Kelik vs hand-written HTML

`examples/showcase-driving-school/` is a complete four-page UK
driving-school website — home, prices (with a price table), recent
passes (photos + testimonials), and a contact page with an enquiry
form — written in Kelik. `examples/showcase-driving-school/html-equivalent/`
is the same site hand-written in HTML/CSS/JS. This document reports
the measured comparison, including where Kelik does **not** win.

All numbers measured with Kelik 2.0.0 (`kelik bench`, `kelik compile
--json`, `wc`). Kelik pages declare `BUDGET "12KB"` and
`BADGE TRUE`; output sizes include the embedded proof record
(~1.1 KB per page) and the visible proof badge.

## Source size: lines of code

| | Kelik | Hand-written HTML/CSS/JS |
| --- | ---: | ---: |
| Home | 104 | 58 |
| Prices | 136 | 69 |
| Recent passes | 116 | 62 |
| Contact | 118 | 69 |
| Shared stylesheet | — (STYLE block per page) | 183 (`style.css`) |
| Shared script | — (generated) | 39 (`app.js`) |
| **Total** | **474** | **480** |

Honest read: **a near-tie on raw line count.** Kelik's per-page
lines are longer because each `.kelik` file repeats its `HEAD`,
`STYLE`, header/nav and footer — Kelik 2.0 has no includes or
templates, so shared chrome is copy-pasted (a real limitation for
multi-page sites; see below). The HTML version amortises its CSS
and JS across pages. What the line count hides is *what the lines
can express*: every Kelik line is one of a closed vocabulary of
commands, so a Kelik file either compiles or fails with a
structured, fixable error — it cannot contain a mismatched tag, an
unclosed `<div>`, a `javascript:` URL, or injected markup, because
those are unrepresentable. The HTML files rely on the author (or
agent) never making those mistakes; nothing checks them.

## Output weight

Kelik compiles each page to **one self-contained file** (no external
CSS/JS requests). The hand-written site ships 6 files; a first visit
downloads page + CSS + JS, later visits reuse the cached CSS/JS.

| Page | Kelik html target | gzip | Kelik canvas target* | gzip |
| --- | ---: | ---: | ---: | ---: |
| Home | 4,096 B | 1,751 B | 21,812 B | 7,553 B |
| Prices | 4,367 B | 1,813 B | 23,491 B | 8,166 B |
| Recent passes | 4,278 B | 1,716 B | 22,085 B | 7,531 B |
| Contact | 5,016 B | 2,138 B | 21,540 B | 7,500 B |

\* Canvas sizes measured with the page budget temporarily raised
to 40KB: at the declared `BUDGET "12KB"` the canvas compile
**fails** with KL3022 (runtime 12,678–14,270 B + Reader view
2,332 B named as largest contributors). The budget contract
refusing an over-weight page is the feature working.

Hand-written equivalent, for comparison:

| | Bytes | gzip |
| --- | ---: | ---: |
| `index.html` | 2,694 | 1,211 |
| `prices.html` | 2,927 | — |
| `passes.html` | 2,903 | — |
| `contact.html` | 2,865 | — |
| `style.css` (shared) | 3,026 | 991 |
| `app.js` (shared) | 1,538 | 751 |
| First visit (index + CSS + JS) | 7,258 | ~2,709 combined |

Honest read: **Kelik's first page is lighter** (4,096 B / 1,751 B
gzip, one request, proof record included) than the hand-written
first visit (7,258 B across three requests), because Kelik emits
only the CSS each page uses and no JS unless a button carries an
action. **On repeat visits the hand-written site wins per page**
(~2.9 KB HTML with CSS/JS cached, vs ~4.3 KB self-contained Kelik
pages that re-send their CSS and proof record every time). The
canvas target is heavier than both — that is the price of the
drawing runtime, and why `html` is the default target since 2.0.
The hand-written files also carry no proof record; Kelik's ~1.1 KB
of proof is the cost of verifiability (below).

## Errors caught during authoring

The four Kelik pages were written, then checked with
`kelik check --json` (full record:
`examples/showcase-driving-school/AUTHORING-LOG.md`):

- **3 diagnostics caught, all fixed:** `KL3004` on the home, prices
  and passes pages — their "Book your first lesson" buttons used
  `ACTION "OPEN_CONTACT"` on pages with no form, which would have
  silently fallen back to an email link. The compiler flagged the
  exact line; the buttons became links to `contact.html`; recheck
  returned zero diagnostics.
- **4 budget failures caught:** compiling to canvas breached the
  declared 12KB budget on every page (KL3022) — caught at build
  time, with the largest byte contributors named, instead of
  shipping overweight pages unnoticed.
- **0 errors** in the final sources; all four outputs pass
  `kelik verify` (every proof claim recomputes from the file).

The hand-written equivalent has no equivalent safety net: a typo'd
class name, a missing `</section>`, or a form field without a label
ships silently unless a human or a separate validator catches it.

## Build time

`kelik bench` on the four pages: 5–23 ms per page (first compile
includes warm-up). Compilation is deterministic — the same source
produces byte-identical output, so builds are diffable and
cacheable. There is no build step at all for the hand-written
site, which is its own kind of speed; the Kelik build buys the
checks above.

## Why this matters for AI agents

An agent writing HTML can emit arbitrary markup: unclosed tags,
broken nesting, unsafe URLs, script injection through unescaped
text, forms with duplicate ids. Nothing in the HTML pipeline
rejects those. An agent writing Kelik works inside a **closed
vocabulary**: the grammar (`grammar.json`) lists every command and
property that exists; text is always a quoted string that the
compiler escapes; URLs pass an allowlist (http/https/mailto/tel/
relative — `javascript:` is KL3003); style values cannot break out
of their declaration (KL3019). Agent output therefore **always
compiles, or fails with a structured diagnostic** — stable code,
source span, and usually a machine-applicable fix the agent applies
and re-checks (the loop in docs/AGENTS.md). And the result is
**verifiable**: the embedded proof record lets anyone run
`kelik verify` and recompute the size, build hash, mirror
equivalence, contrast and budget claims from the shipped file
itself. That combination — cannot emit broken/unsafe markup by
construction, deterministic output, fixable errors, verifiable
result — is Kelik's reason to exist; lightweight output is the
supporting benefit, not the headline.

## Limitations this showcase exposes

- **No includes/templates:** shared header/nav/footer/STYLE are
  repeated in all four `.kelik` files. A header change means
  editing four files. (The hand-written site shares one CSS/JS,
  though its header markup is likewise repeated per page.)
- **Self-contained pages repeat their CSS** on every navigation;
  a shared external stylesheet would win on multi-page repeat
  visits. Kelik optimises for single-file pages.
- **Canvas is heavy:** ~21–23 KB per page here. It is the opt-in
  target for drawn/identical-everywhere rendering, not the
  lightweight default.
- **The contact form is a front-end only** in both versions (no
  backend in either); Kelik's `SUBMIT_FORM` validates required
  fields and shows a thank-you state, the hand-written JS does the
  same. A real site needs a form endpoint in both cases.
