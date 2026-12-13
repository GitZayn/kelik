# Kelik Live API — content, products, orders and forms without redeploying

The published website stays static: fast first paint, SEO snapshot,
no-JS fallback. Live data comes from the website owner's own
MySQL/Postgres database through the generated Kelik API. Browsers
cannot speak MySQL/Postgres directly, so the API sits between the
site/Studio and the database:

```text
published static site ──HTTPS JSON──▶ generated Kelik API ──SQL──▶ owner's database
Kelik Studio (localhost + hosted, same Live API screen) ──owner sign-in──▶ same API
```

Kelik Cloud does not exist yet, so the API needs a serverless or
Node-capable host. The static site can stay on ordinary static
hosting/Vercel. Once the site is built once with the API address,
content/product/order/form changes need **no rebuild and no redeploy**.

## Set up once

1. Generate/deploy the database API for the website (existing Kelik
   SQL API generation). Its environment — server only, never in a
   page or in `kelik.json` — holds:

   ```text
   DATABASE_URL=…
   KELIK_API_SECRET=…        (32+ characters)
   ```

2. Put only the public API address in `kelik.json`:

   ```json
   { "sql": { "apiUrl": "https://api.example.co.uk" } }
   ```

   HTTPS is required (HTTP only for localhost), with no
   credentials, query or fragment in the address. Any key in
   `sql` other than `apiUrl` is rejected.

3. Build/publish the site once. Pages then fetch live data, a
   SHOP with no explicit `ORDERS` endpoint posts checkout orders to
   `/live/orders` automatically, and a FORM with no `ACTION` (and
   no `DESTINATION`s) posts enquiries to `/live/forms`. An explicit
   form `ACTION` (Web3Forms/https) or shop `ORDERS` endpoint always
   wins. Checkout only reports success after the API accepts the
   order; if the API rejects it (for example the SKU is not in the
   database yet) the customer sees the error and keeps their cart.
   Products on the static shop page are **not** copied into the
   database automatically — create each sellable product in the
   Live API screen with the same SKU, price and stock first.

4. Open **Live API** in Kelik Studio — the same screen in localhost
   Studio and hosted Studio — enter the API address and sign in with
   the owner/editor login stored in that website's database. The
   password is never stored in Studio; only the API address/email
   and a short-lived session token are kept.

## Routes

Public (published rows only):

- `GET /live/content`
- `GET /live/products`
- `POST /live/orders` — creates an order. The merchandise total
  is recalculated server-side from database prices; the client's
  claimed breakdown (shipping/tax/discount/total, country,
  postcode, checkout fields) is stored for fulfilment but never
  trusted. Unpublished/out-of-stock products are rejected, stock
  is reserved with a conditional decrement before the order is
  written (concurrent checkouts cannot both take the last item),
  and a retry with the same client order id returns the original
  order instead of duplicating it.
- `POST /live/forms` — stores a form enquiry (flat text fields,
  rate-limited). Enquiries are never public.
- `GET /health` — public liveness/backend check used by Studio's
  Test connection (no data, no sign-in).

Owner/admin/editor/staff only (database login, role re-read on
every request):

- `GET /admin/live/content|products|orders|forms`
- `PUT|PATCH /admin/live/content/:slug` (`PUT` replaces, `PATCH`
  merges over the stored row)
- `PUT|PATCH /admin/live/products/:sku`
- `PATCH /admin/live/orders/:id` — status:
  `pending|confirmed|shipped|delivered|cancelled`
- `PATCH /admin/live/forms/:id` — status: `new|replied|done`
- `DELETE /admin/live/content/:slug`
- `DELETE /admin/live/products/:sku`
- `DELETE /admin/live/forms/:id`

Tables (`kelik_live_content`, `kelik_live_products`,
`kelik_live_orders`, `kelik_live_forms`, prefix-aware) are created
automatically on first use in the owner's empty database. Orders
and enquiries are never public. API responses carry
`Cache-Control: no-store`, so a Studio edit is visible on the
site's next fetch. An API generated before live forms existed
keeps working for content/products/orders; regenerate and
redeploy it to receive form enquiries (Studio says so on the
Live API screen).

## Page hooks

Existing SHOP cards update by SKU (name, price, stock, photo,
description), newly published simple products are appended to
the shop grid and join the shop cart, and checkout orders land
in the database. On a Kelik page, place live content with the
`LIVECONTENT` construct — the props are the static snapshot:

```kelik
LIVECONTENT "welcome"
    TITLE "Welcome"
    BODY "Snapshot text shown until the live content loads."
END LIVECONTENT
```

Hand-written HTML can use the same hook directly:

```html
<article data-kelik-live-content="welcome">
  <h2 data-kelik-field="title">Snapshot title</h2>
  <p data-kelik-field="excerpt">Snapshot excerpt</p>
  <div data-kelik-field="body">Snapshot body</div>
  <img data-kelik-field="photo" src="snapshot.jpg" alt="">
</article>
<div data-kelik-live-products></div>
```

If the API is unreachable, the page keeps its last good static
snapshot — it never blanks.

## Clean URLs

Page addresses never show a file extension: `about.html` in a
project publishes at `/about/` (output `about/index.html`),
`blog/post.html` at `/blog/post/`, home at `/`. Internal links,
canonicals, sitemap and RSS use the clean form, relative assets are
rebased for the deeper folder, and an old `/about.html` address
gets a static redirect page to `/about/`. The one exception is the
host error document: `404.html` stays at the site root so static
hosts serve it with a real 404 status, and it is left out of the
sitemap. On Vercel the generated config sets `cleanUrls` +
`trailingSlash` so `/about/` is not redirected to `/about`.
