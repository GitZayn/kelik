# Authoring log — showcase check loop

Recorded while writing the four showcase pages with
`kelik check <file> --json` after the first draft of each file.

## First check run (all four pages)

- `contact.kelik` — clean (`[]`).
- `index.kelik` — 1 diagnostic:
  `KL3004 warning: ACTION OPEN_CONTACT has no FORM on this page: the
  button will fall back to an email link` (line 71).
- `passes.kelik` — 1 diagnostic: same `KL3004` (line 105).
- `prices.kelik` — 1 diagnostic: same `KL3004` (line 125).

**Total: 3 diagnostics, all warnings, 0 errors.**

## What they meant and the fix

The "Book your first lesson" buttons on the three formless pages
used `ACTION "OPEN_CONTACT"`, which scrolls to a form on the *same*
page — there is none, so the compiler warned the button would fall
back to an email link. On a multi-page site the button should go to
the contact page. Each `BUTTON` + `ACTION` was replaced with a
`LINK` to `contact.html`. Re-running `kelik check --json` on all
four files then returned `[]` (no diagnostics).

## Budget check (canvas target)

Compiling the same pages with `--target canvas` fails with
`KL3022` on all four: canvas output is 21,542–23,493 bytes against
the pages' `BUDGET "12KB"`, with the runtime (12,678–14,270 bytes)
and Reader view (2,332 bytes) named as the largest contributors.
That is the budget contract working as designed: the pages promise
12KB, the canvas target cannot keep that promise, and compilation
refuses rather than silently shipping a heavier page. Canvas sizes
in docs/SHOWCASE.md were measured with the budget temporarily
raised to 40KB.
