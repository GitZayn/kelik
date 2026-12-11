# Live-Data demo — Pulse Fitness gym

Prices and reviews on this page are **live collections** (spec
3.12): the build bakes a snapshot into the HTML, and the page
refreshes the rows from the backend at runtime. Edit a price in
the admin and the live site shows it — no rebuild.

## Run it locally

```bash
kelik live serve examples/live-gym
# → http://localhost:4319/main.html
```

The server prints an admin token. Edit a price:

```bash
curl -s http://localhost:4319/api/live/prices
curl -s -X PUT http://localhost:4319/api/live/prices \
  -H "x-kelik-admin: <token>" -H "Content-Type: application/json" \
  -d '{"rows":[{"name":"Standard","price":"39","blurb":"January offer."}]}'
```

Reload the page: £39 is live. The `dist/` file was never
touched. An invalid edit (try `"price":"free!"`) is rejected
with 422 before anything is stored.

## How it works

- `DATA "prices" ... LIVE` marks the collection live-bound;
  `BIND "prices"` renders one `TEMPLATE` row per record with
  `{field}` placeholders.
- `RECORD` blocks are the build-time snapshot (SEO/no-JS/first
  paint). `kelik build` refreshes the snapshot from the
  backend when `kelik.json` has a `"live"` block.
- At runtime the page fetches the collection JSON, validates
  it against the typed schema, and swaps rows in place. A
  failed or invalid fetch keeps the last good snapshot.
- Writes go through `liveWrite()` (server-side schema
  validation, then Supabase upsert / GitHub commit / local
  store). See `docs/LIVE-DATA.md`.

Note: `kelik qa` targets engine-generated sites, so a few
engine-convention checks (form presence, pill margins) do not
apply to this hand-authored example. All `live-*` checks pass.
