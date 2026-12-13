# {{project-name}} — Kelik business template

A multi-page small-business website built with Kelik: home
(hero, services, pricing, reviews), about, contact with a
working enquiry form, and a thanks page.

## Build it

```
kelik build .
kelik verify dist/index.html
kelik qa . --no-browser
```

The "Built with Kelik · … · verified" footer badge is off by
default. Switch it on any time in Studio Settings ("Show
verified badge"), or add `BADGE TRUE` to a page's HEAD. QA
passes either way.

The compiled site lands in `dist/`. Deploy that folder to any
static host.

## Make it yours (next steps)

1. **Your words**: edit `src/*.kelik`. Every placeholder says
   what to replace — prices ("Your price"), reviews
   ("Replace with your first review") and service text are
   yours to fill in with real facts. Kelik never invents them.
2. **Your brand**: change the colours in `kelik.json`
   ("tokens") and the layout in `layouts/main.kelik` — every
   page updates together.
3. **Your form**: get a free access key from web3forms.com and
   add it to `kelik.json` as `"forms": { "web3formsKey": "…" }`.
   Until then the form honestly reports that it is not
   connected; it never fakes a success.
4. **More components**: `kelik registry list` shows what else
   you can install (gallery, faq, footer…), `kelik add <name>`
   installs one into `components/`.

## Files

- `kelik.json` — project config: pages, tokens, installed components
- `layouts/main.kelik` — shared header, nav, footer and theme
- `src/*.kelik` — one file per page
- `components/*.kelik` — installed registry components (edit freely; they are yours now)
