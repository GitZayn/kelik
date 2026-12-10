# Browser smoke tests

Cross-browser / cross-device smoke tests for Kelik-built sites. They serve two
already-built sites with a tiny static server (Node `http`, no dependencies)
and drive them with [playwright-core](https://playwright.dev) in Chromium,
Firefox and WebKit at desktop (1300px) and mobile (390px) widths.

## Run

```sh
npm run test:browsers
```

Exit code is `1` if any check fails, else `0`. Skips never fail the run. A
machine-readable report lands in `tests/browsers/last-run.json`.

Useful knobs:

- `KELIK_BROWSERS=chromium,firefox` — run only those engines.
- `KELIK_WH_DIST=/path/to/dist` — WH Driving School build (default
  `../wh-driving-kelik/dist` relative to this repo).
- `KELIK_SITE_DIST=/path/to/dist` — Kelik tutorial build (default
  `../zarvik/site-v2/dist`).

A missing dist skips that site's checks with a clear message instead of
failing, so the suite still runs on a machine without the site builds. The
browser tests are **not** part of `npm test` (vitest only includes
`tests/**/*.test.ts`).

## Install browsers

`playwright-core` is a devDependency but ships no browser binaries. Install
them once (downloads into `~/.cache/ms-playwright`):

```sh
node node_modules/playwright-core/cli.js install chromium firefox webkit
```

On Linux, WebKit (and sometimes Firefox) also needs system libraries:

```sh
node node_modules/playwright-core/cli.js install-deps webkit   # uses apt/sudo
```

If a browser or its libraries are missing, that engine is reported as
`SKIP` with the reason — the other engines still run.

## What it covers

For each engine × viewport (desktop 1300×900, mobile 390×844):

- **WH Driving School home** — HTTP 200, `<canvas>` present, Reader toggle
  (`#kelik-reader`) present, hero text ("Learn. Drive. Succeed.") in the
  semantic mirror DOM, ≥4 nav links, zero console errors. On mobile also:
  no horizontal overflow, and tapping the top-right corner changes the canvas
  pixels (the hamburger is canvas-drawn, so it is verified behaviourally —
  the menu opens — rather than by a DOM node).
- **WH contact page** — form, ≥4 fields and a submit button present. The form
  is then filled and submitted the way a keyboard user does it on a canvas
  page: Tab moves the runtime's focus through its hit list (calibrated by
  probing pixel changes, since tab counts drift), values are typed, and the
  canvas submit button is clicked at the coordinates the runtime reports via
  `window.__kelik.items()`. Outcomes are read from the drawn items plus
  script-stripped DOM text, compared before/after submit.
  - No endpoint yet: a submit attempt must produce no console errors; the
    mocked cases `SKIP`.
  - Endpoint present but `data-configured="0"` (no access key): submit must
    fire **no** POST and must show the user a "not sent" message; the mocked
    cases `SKIP` with the reason.
  - Endpoint configured: requests matching `submit` / `web3forms` / `/api/`
    are intercepted and answered with `200 {success:true}` (the POST must
    reach the endpoint and a success message must become visible) and with
    `500` (an error message must become visible and no success text may).
- **Configured form fixture** — a small canvas page with a Web3Forms form
  (`ACTION "web3forms"`, test access key) compiled fresh from source at
  suite start (needs `dist/cli.js`; without it these checks `SKIP`). It
  exists so the mock-endpoint submit path is exercised in real browsers
  even while a site's real key is still a placeholder. The Web3Forms
  endpoint is intercepted: a `200` must receive a POST whose JSON payload
  carries the access key, an empty `botcheck` honeypot and the typed
  fields, and must produce a visible success message with the mirror
  status line at `data-kelik-state="ok"`; a `500` must produce a visible
  error, no success text, and `data-kelik-state="error"`. (The browser's
  own "Failed to load resource … 500" log for the mocked endpoint is
  filtered out of the console-error check — it is the mock working, not
  a page defect.)
- **Kelik tutorial home + Introduction chapter** — HTTP 200, canvas + Reader
  toggle present, heading present, expected chapter text present, zero
  console errors.

Console errors and uncaught page errors are collected per page and fail that
page's "no console errors" check — they are printed in the summary so real
page bugs surface instead of being hidden.

## Honest limits

- Headless browsers are **not** real devices. They catch engine-level
  breakage (JS errors, missing elements, layout overflow, dead forms) but
  say nothing about real-device quirks: touch scrolling feel, iOS Safari's
  viewport/URL-bar behaviour, low-end Android performance, or font rendering
  on hardware. WebKit here is Playwright's WebKit build, close to Safari's
  engine but not Safari itself.
- Canvas pages are asserted through their semantic mirror DOM plus pixel
  changes, not by reading drawn text. A canvas that paints the *wrong* words
  while the mirror is right would pass — visual review still matters.
- The form cases drive the canvas runtime through its keyboard model and its
  `window.__kelik` test hooks (`items()` for geometry and drawn text). A
  runtime build without those hooks makes the submit cases `SKIP` rather
  than guess at coordinates. Status feedback is asserted as *visible text*
  (drawn items or DOM); a runtime that changes state without rendering a
  message will fail those checks — by design, since a user would see no
  confirmation either.
- Only the pages listed above are covered; this is a smoke suite, not a
  crawl. Add pages in `tests/browsers/run.mjs` as sites grow.
