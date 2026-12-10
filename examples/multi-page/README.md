# Multi-page example (Kelik 3.5+)

A three-page project (plus a nav-hidden thanks page) demonstrating
the multi-page architecture:

- `layouts/main.kelik` — shared HEAD, theme STYLE and
  header/footer, defined once. `PAGES` in the header NAV generates
  the navigation from `kelik.json` and marks the current page
  active.
- `src/partials/cta.kelik` — a call-to-action band `INCLUDE`d by
  the home and about pages.
- Design tokens (`brand`, `ink`, `paper`) in `kelik.json`,
  referenced as `TOKEN "brand"` in the layout theme.
- A working contact form (`ACTION "web3forms"`). Replace
  `forms.web3formsKey` in `kelik.json` with your own Web3Forms
  access key to make it live; with the placeholder in place the
  build warns KL3041 and the form reports "not connected" instead
  of pretending to send.
- `ANALYTICS` (GA4) and a `BUSINESS` LocalBusiness block on the
  home page.

Build it:

```bash
kelik build examples/multi-page
kelik build examples/multi-page --target canvas --out dist-canvas
kelik verify examples/multi-page/dist/index.html
```
