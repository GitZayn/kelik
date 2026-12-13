# Answers to external review questions (internal, 2026-12-13)

Honest answers with proof artifacts in `docs/proof-answers/`. Run locally
2026-12-13 ~12:01 PKT against the working tree (compiler 3.20.11 in
progress; npm latest at time of writing 3.20.10).

## 1. Byte-flip verify demo
Compiled `examples/plain.kelik`, flipped "Hello"→"Jello" in output:
verify FAILED exit 1 — `build-hash`, `visible-hash`, `mirror-hash`
(`02-verify-byteflip.txt`). Canvas target, flipped only mirror `<h1>`:
verify FAILED — `mirror-hash` and `mirror-equivalent: visible text and
mirror text DIFFER` (anti-cloaking fires specifically)
(`04-verify-mirrorflip.txt`). No unedited screen capture yet — logs are
the artifact; anyone can rerun the two commands.

## 2. A11y recompute vs self-attestation
Recomputed independently from the document: `src/verify.ts` recomputes
contrast pairs from the stylesheet (`contrastPairsHtml(extractStyle(doc))`)
and compares with the proof claim. Proof: compiled a page with
`COLOR "#172B4D"` on white, tampered CSS to `#EEEEEE` after compile —
verify FAILED `a11y-contrast: below 4.5: text 1.16, heading 1.16`
(`07-a11y-recompute.txt`). So a compiler bug writing a false contrast
claim would be caught, because verify derives pairs from the CSS, not
from the claim. Limit: verify shares code with the compiler (same
contrast functions), so a bug in the shared function itself would not be
caught. It is tamper-evidence + recomputation, not third-party audit.

## 3. Third party who ran verify
None known. No independent third party has verified a Kelik page that we
know of. This is exactly why the demo above is rerunnable by anyone.

## 4. Authorship / history
Yes, AI-assisted, heavily. Zain directs product decisions, tests live
(database password, Builder gaps, badge toggle all came from his live
testing), and rejects work that is not good enough; Muse writes most
code, tests and docs under that direction. Chunked commits are an
artifact of our push tooling (size limits), not a rewritten history —
but they look bad and we are moving to single pushes. Speed is real;
battle-testing is not. Treat changelog as a build log, not evidence of
maturity.

## 5. npm test right now
`08-npm-test.txt` tail: Test Files 94 passed (94); Tests 1759 passed |
1 skipped (1760); exit 0. (Working tree 3.20.11 in progress.)

## 6. Shop: which README statement is true?
The changelog one. Shop exists: SHOP/PRODUCT constructs, cart, discount
codes, hosted Stripe/PayPal checkout links, COD, WhatsApp order, Studio
Shop screens (products/orders/customers/reports/refunds). The "not for
shops / no cart" section is stale and being removed. Honest limit: no
real merchant is known to be trading on it yet; payments are
provider-hosted, Kelik never sees card data, and order/customer data
lives in the merchant's own backend.

## 7. Studio: working app or skeleton?
Working app. `studio/dist` is a deployable build, live at
kelik-studio.vercel.app, and `kelik editor` runs the editor Studio
locally. The milestone-table line was stale.

## 8. Spec version
Spec 3.20, compiler 3.20.x (npm latest 3.20.10 at writing). The
"spec 3.10 / compiler 3.10.1" line was stale doc lag, being removed.
Patch releases keep spec 3.20.

## 9. Price/stock invariants
Price: `price-mismatch.kelik` (PRICE 12.50, CHECKOUTPRICE 15.00) fails
compile exit 1, `KL3162: CHECKOUTPRICE differs from PRICE — the price
shown must be the price charged` (`05-shop-budget-cases.txt`).
Enforced on declared literals in source (per product and per variation);
displayed price is rendered from the same literal, there is no second
display number to drift. Stock: STOCK "0" compiles and renders
"Out of stock" with no order path; cart totals throw on out-of-stock
(`tests/shop.test.ts`). Stock is not a compile error by design — a
sold-out product is legitimate content; it is unorderable, and
BACKORDERS TRUE is the explicit opt-in. Live stock decrement happens in
the merchant backend (e.g. Supabase RPC raises on insufficient stock),
not at compile time.

## 10. TODO / fact provenance
Missing data becomes TODO, never invented (brief engine KB1007/KB1009/
KB1017 warnings). A brief containing a *wrong* price: out of scope —
Kelik renders owner-supplied facts as owner facts; there is no
fact-provenance mechanism that can know a price is wrong. What it does
guarantee: it never adds facts that were not supplied.

## 11. Budget unmeasurable file
`budget-unmeasurable.kelik` references missing-photo.jpg with
BUDGET "100KB": compile fails exit 1 `KL3022: page weight cannot be
verified… referenced local file(s) missing-photo.jpg were not found to
measure` (`06-budget-unmeasurable.txt`). Verify recomputes weight from
the document + proof contributors, not live network requests; external
URLs count toward request budget, not bytes.

## 12. SEO protocol run?
Partially. Twin pages (canvas vs HTML) are deployed and submitted for
indexing; Search Console comparison data is not yet collected (indexing
was blocked/queued, comparison scheduled). No ranking claim is made;
indexability of the mirror is machine-verified, search-engine
extraction equivalence is still unmeasured. Negative or positive, we
will publish what GSC shows.

## 13. When NOT to use Kelik
- Hands-off client editing today where the client expects a mature,
  familiar CMS admin and a plugin for everything.
- Real-time/multi-user collaborative editing, complex web apps,
  membership/LMS/social features.
- A shop that needs a battle-tested checkout with a real merchant
  already trading — use a proven platform until Kelik has one.
- Anything where "young, AI-built, single-maintainer" is an
  unacceptable risk. That is a fair reason today.

## 14. npm
Published. `npm view kelik`: version 3.20.10, dist-tags.latest 3.20.10
(checked 2026-12-13). RELEASE.md wording was stale.

## 15. Second user / contributor
None known. No second contributor, no known external user who has
compiled and deployed a non-example page. Zain is the only known user;
that is the honest adoption state at launch.
