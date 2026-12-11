# {{project-name}} — Kelik restaurant template

A restaurant website built with Kelik: home with hero and
photo gallery, a menu page, and a booking enquiry form.

## Build it

```
kelik build .
kelik verify dist/index.html
```

The compiled site lands in `dist/`. Copy the `images/` folder
into `dist/` as well (or run `kelik assets` for responsive
variants), then deploy `dist/` to any static host.

## Make it yours (next steps)

1. **Your menu**: edit `src/menu.kelik` — every dish and price
   is a placeholder ("Dish name", "Your price") until you put
   your real menu in. Kelik never invents prices.
2. **Your photos**: replace `images/photo-1.svg` …
   `photo-3.svg` with real photos of your food and room, and
   update the alt text in `src/index.kelik` to describe them.
3. **Your details**: opening hours and address live in
   `src/index.kelik` and `layouts/main.kelik`; colours are the
   "tokens" in `kelik.json`.
4. **Bookings**: get a free access key from web3forms.com and
   add it to `kelik.json` as `"forms": { "web3formsKey": "…" }`
   so booking enquiries land in your inbox. Until then the
   form honestly reports that it is not connected.
5. **More components**: `kelik registry list` (reviews, faq…)
   and `kelik add <name>` install more sections.

## Files

- `kelik.json` — project config: pages, tokens, installed components
- `layouts/main.kelik` — shared header, nav, footer and theme
- `src/*.kelik` — one file per page
- `components/*.kelik` — installed registry components (edit freely)
- `images/` — placeholder photos to replace
