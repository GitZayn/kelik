# {{project-name}} — Kelik landing template

A single-page landing site built with Kelik: hero, benefits,
pricing, FAQ accordion, enquiry form and footer.

## Build it

```
kelik build .
kelik verify dist/main.html
```

The compiled page lands in `dist/`. Deploy that folder to any
static host.

## Make it yours (next steps)

1. **Your offer**: edit `main.kelik` — headline, benefits,
   prices ("Your price") and FAQ answers are placeholders for
   your real offer. Kelik never invents prices or claims.
2. **Your form**: get a free access key from web3forms.com
   and add it to `kelik.json` as
   `"forms": { "web3formsKey": "…" }` so enquiries land in
   your inbox. Until then the form honestly reports that it
   is not connected.
3. **Your look**: colours live in the STYLE block of
   `main.kelik` and the `background` prop of the Hero.
4. **Grow it**: `kelik registry list` and `kelik add <name>`
   install more components (reviews, gallery, navbar…).
   When one page is not enough, add pages to `kelik.json`
   ("pages") and a shared layout — see the business template.

## Files

- `kelik.json` — project config and installed components
- `main.kelik` — the landing page
- `components/*.kelik` — installed registry components (edit freely)
