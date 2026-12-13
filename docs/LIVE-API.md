# Kelik Live API — content, products and orders without redeploying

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
content/product/order changes need **no rebuild and no redeploy**.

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

   HTTPS is required (HTTP only for localhost). Secret-shaped keys
   in `sql` are rejected.

3. Build/publish the site once. Pages then fetch live data and a
   SHOP with no explicit `ORDERS` endpoint posts checkout orders to
   `/live/orders` automatically.

4. Open **Live API** in Kelik Studio — the same screen in localhost
   Studio and hosted Studio — enter the API address and sign in with
   the owner/editor login stored in that website's database. The
   password is never stored in Studio; only the API address/email
   and a short-lived session token are kept.

## Routes

Public (published rows only):

- `GET /live/content`
- `GET /live/products`
- `POST /live/orders` — creates an order. Totals are recalculated
  server-side from database prices; client totals are ignored.
  Unpublished/out-of-stock products are rejected and stock is
  decremented.

Owner/admin/editor/staff only (database login, role re-read on
every request):

- `GET /admin/live/content|products|orders`
- `PUT|PATCH /admin/live/content/:slug`
- `PUT|PATCH /admin/live/products/:sku`
- `PATCH /admin/live/orders/:id` — status:
  `pending|confirmed|shipped|delivered|cancelled`
- `DELETE /admin/live/content/:slug`
- `DELETE /admin/live/products/:sku`
- `GET /health`

Tables (`kelik_live_content`, `kelik_live_products`,
`kelik_live_orders`, prefix-aware) are created automatically on
first use in the owner's empty database. Orders are never public.

## Page hooks

Existing SHOP cards update by SKU (name, price, stock, photo,
description), newly published simple products join the shop cart,
and checkout orders land in the database. Any page can also use:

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
gets a static redirect page to `/about/`.
