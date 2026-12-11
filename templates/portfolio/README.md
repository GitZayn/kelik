# {{project-name}} — Kelik portfolio template

A portfolio website built with Kelik: home with hero and
selected-work gallery, a projects page, and a contact form.

## Build it

```
kelik build .
kelik verify dist/index.html
```

The compiled site lands in `dist/`. Copy the `images/` folder
into `dist/` as well (or run `kelik assets` for responsive
variants), then deploy `dist/` to any static host.

## Make it yours (next steps)

1. **Your work**: replace the placeholder projects in
   `src/projects.kelik` with real ones — what it was, your
   role, and the outcome. Never claim results you cannot
   stand behind.
2. **Your images**: replace `images/photo-1.svg` …
   `photo-3.svg` with screenshots or photos of your work and
   update the alt text in `src/index.kelik`.
3. **Your voice**: the hero and about text in
   `src/index.kelik` are placeholders; colours are the
   "tokens" in `kelik.json`.
4. **Enquiries**: get a free access key from web3forms.com
   and add it to `kelik.json` as
   `"forms": { "web3formsKey": "…" }` so project enquiries
   land in your inbox. Until then the form honestly reports
   that it is not connected.
5. **More components**: `kelik registry list` (reviews, faq,
   pricing…) and `kelik add <name>` install more sections.

## Files

- `kelik.json` — project config: pages, tokens, installed components
- `layouts/main.kelik` — shared header, nav, footer and theme
- `src/*.kelik` — one file per page
- `components/*.kelik` — installed registry components (edit freely)
- `images/` — placeholder images to replace
