# Kelik Shop — feature gap audit (internal, 2026-12-12)

**Internal positioning only.** This document may name the comparison
product; website and user-facing copy must never name WooCommerce,
WordPress, Elementor, WPBakery or Gutenberg. Public copy talks about
Kelik's own guarantees and numbers only.

## Two layers — keep them separate (Zain, 2026-12-12)

- **Kelik language** — the agent-safe programming language / compiler /
  engine: grammar, guarantees, MCP, CLI. Shop *constructs* belong here:
  `SHOP`, `PRODUCT`, `ATTRIBUTE`, `VARIATION`, `DISCOUNT`, `SHIPPING`,
  `TAX`, `CHECKOUTFIELD`, `FXRATE`, their semantic guarantees
  (KL3160–KL3172) and the exact cart/shipping/tax arithmetic in
  `src/shop.ts`.
- **Kelik CMS/Studio** — the visual admin/builder/shop app built *on*
  the language. Shop *management UI* belongs here: products, orders,
  refunds, customers, reports, reviews, team — modelled in
  `src/studio/shop.ts`, rendered by the Studio Shop tab, always editing
  language source through the compiler build gate.

Every row below is tagged **L** (language) or **S** (Studio/CMS) so the
boundary stays visible in planning and copy.

## Method

WooCommerce core feature set taken from its public documentation:
the REST API v3 index (products, variations, attributes, categories,
tags, shipping classes/zones/methods, taxes/tax classes, orders, order
notes, order refunds, customers, coupons, reports, reviews),
the Reports documentation (orders/customers/stock/taxes reports,
sales by date/product/category, coupons, downloads, CSV export),
the menu-items documentation (products, analytics, marketing/coupons,
customers, settings groups), and the product-variations reference
(per-variation SKU, price, stock, weight, shipping class, tax class,
image, virtual/downloadable flags). Kelik column audited against
3.18.0 (`docs/SPEC.md` §13.21–13.22, `src/shop.ts`, `src/studio/shop.ts`,
Studio Shop tab) **before** this tranche; the last column records what
this tranche shipped.

Sources:
- https://developer.woocommerce.com/docs/apis/rest-api/v3/
- https://developer.woocommerce.com/docs/apis/rest-api/v3/product-variations/
- https://woocommerce.com/document/reports/?wvideo=6aasex0w99%2F
- https://woocommerce.com/document/woocommerce-menu-items/

## Gap table

| # | Feature (WooCommerce core) | Layer | Kelik 3.18 | After this tranche |
|---|---|---|---|---|
| 1 | Simple products, SKU, price, stock, photo, description | L | have | have |
| 2 | Sale price + sale schedule | L | missing | **shipped** (`SALEPRICE/SALEFROM/SALETO`, per variation too) |
| 3 | Variable products: attributes + variations with own SKU/price/stock/photo/weight | L | missing | **shipped** (`ATTRIBUTE`/`VARIATION`, KL3167, per-variation stock + price guarantee) |
| 4 | Grouped products | L | missing | **shipped** (`TYPE "grouped"` + `GROUP`) |
| 5 | External/affiliate products | L | missing | **shipped** (`TYPE "external"` + `EXTERNALURL`) |
| 6 | Virtual products (no shipping) | L | missing | **shipped** (`VIRTUAL`, per variation) |
| 7 | Downloadable products + secure delivery + download log | L+S | missing | **shipped model** (`DOWNLOADABLE`/`DOWNLOAD` file id + merchant `DOWNLOADS` secure-link endpoint, KL3172; log lives in merchant backend) |
| 8 | Categories + tags, category/tag archives & filtering | L | missing | **shipped** (`CATEGORIES`/`TAGS` + filter UI; single-page filter, no separate archive pages yet) |
| 9 | Product search + sorting (price/name/newest/featured) + stock/attribute filters | L | missing | **shipped** (toolbar + `filterProducts`) |
| 10 | Featured products | L | missing | **shipped** (`FEATURED`) |
| 11 | Related products | L | missing | **shipped** (`RELATED`, same-category fallback) |
| 12 | Up-sells / cross-sells | L | missing | **shipped** (`UPSELL` on card, `CROSSSELL` with cart) |
| 13 | Product attributes for specs/filtering (non-variation) | L | missing | **shipped** (`ATTRIBUTE` + `VALUES`) |
| 14 | Brands | L | missing | partial — categories/tags cover small stores; no separate brand taxonomy |
| 15 | Stock management, low-stock threshold/alerts, out-of-stock blocking | L+S | partial (stock + low list) | **shipped** (+ per-product `LOWSTOCK`, per-variation alerts, "Only N left") |
| 16 | Backorders | L | missing | **shipped** (`BACKORDERS`, per variation) |
| 17 | Sold individually | L | missing | **shipped** (`SOLDINDIVIDUALLY`) |
| 18 | Weight/dimensions | L | missing | partial — weight (grams) shipped for shipping; dimensions not modelled |
| 19 | Shipping classes | L | missing | **shipped** (`SHIPPINGCLASS` + method `CLASS`/`CLASSFEE`) |
| 20 | Shipping zones (country/postcode) | L | missing | **shipped** (`SHIPPING` zone props, KL3168) |
| 21 | Shipping methods: flat rate | L | missing | **shipped** |
| 22 | Free shipping (incl. threshold) | L | missing | **shipped** (`TYPE "free"`, `FREEOVER`) |
| 23 | Local pickup | L | missing | **shipped** (`TYPE "pickup"`) |
| 24 | Weight-based shipping | L | missing | **shipped** (`TYPE "weight"` + `PERKG`, per started kg) |
| 25 | Shipping calculator / method choice at checkout | L | missing | **shipped** (country/postcode + method select, cheapest default) |
| 26 | Tax classes + rates by country/postcode | L | missing | **shipped** (`TAX` blocks, `TAXCLASS`, KL3169) |
| 27 | Prices entered incl/excl tax; display incl/excl | L | missing | **shipped** (`TAXINCLUDED`/`TAXDISPLAY`; display never changes charged total) |
| 28 | Compound tax, tax on shipping, tax status per product | L | missing | **shipped** (`COMPOUND`, `ONSHIPPING`, `TAXSTATUS`) |
| 29 | Coupons: percent/fixed | L | have | have |
| 30 | Coupons: expiry, min/max spend, usage limits, product/category scope, free-shipping coupon | L+S | missing | **shipped** (usage counted/enforced by merchant backend) |
| 31 | Cart + checkout, guest checkout | L | have | have (+ phone, custom fields) |
| 32 | Checkout field customisation | L | missing | **shipped** (`CHECKOUTFIELD`, KL3170, values travel with order) |
| 33 | Payment gateways (card etc.) | L | partial (hosted Stripe/PayPal links, COD, WhatsApp) | partial by design — hosted handoff only, no card data, no secret keys; more local methods later |
| 34 | Cash on delivery / bank transfer style offline methods | L | partial (COD) | partial — COD + WhatsApp; no generic offline-method list yet |
| 35 | Orders inbox + statuses | S | partial (new/paid/shipped) | **shipped** (+ on-hold/processing/completed/cancelled/failed/refunded, search/filter) |
| 36 | Manual orders (phone/invoice) | S | missing | **shipped** (`createManualOrder`, same exact math) |
| 37 | Order notes (internal + customer) | S | missing | **shipped** |
| 38 | Order/status emails | S | partial (confirmation model) | **shipped model** (per-status email via merchant `MAIL` endpoint / existing SMTP settings) |
| 39 | Refunds (record, partial, restock, gateway) | S | missing | **shipped model** (record + status; gateway only via merchant `REFUNDS` endpoint, else manual; never exceeds paid − earlier refunds) |
| 40 | Customers list/management (guest + registered, spend, search) | S | missing (accounts only) | **shipped model** (derived from merchant-backend orders; notes) |
| 41 | Customer accounts, order history, downloads area | L+S | partial (sign-in + own orders) | partial — + download entitlements; saved addresses/payment methods not modelled |
| 42 | Sales reports: revenue/orders/top products/date range | S | missing | **shipped** (`salesReport` + CSV) |
| 43 | Reports: by category/coupon/tax/stock/downloads, analytics dashboards | S | missing | partial — by day/status/method + top products; category/coupon/tax breakdowns remain |
| 44 | Product reviews + ratings, verified-buyer only, moderation | L+S | missing | **shipped model** (verified against paid orders, pending→approved moderation, aggregate) |
| 45 | Abandoned-cart reminders | L+S | missing | **shipped model** (consent-gated snapshot to merchant endpoint; email via SMTP model + WhatsApp link; delay) |
| 46 | Multi-currency | L | missing | **shipped display** (merchant `FXRATE`s, exact conversion, charged in base currency and page says so) |
| 47 | Team roles / shop manager permissions | S | have (owner/editor/viewer) | have (refunds/customers/reviews gated by same matrix) |
| 48 | Product CSV import/export | S | missing | **shipped** (core columns; variations via source/Studio form) |
| 49 | Product duplicate | S | missing | **shipped** |
| 50 | Bulk edit, product draft/private/scheduled status | S | missing | missing — source + build gate is the draft story today |
| 51 | Inventory hold/reservation, stock reduction on order | S | missing | missing — stock is source-declared; merchant backend owns live decrement |
| 52 | Webhooks / REST API for the shop | L+S | partial (order endpoint POST) | partial — endpoint models for orders/reviews/downloads/refunds/mail/abandoned; no general shop REST API |
| 53 | Email templates customisation | S | missing | partial — message models in code; no template editor |
| 54 | Store settings: currency, country, units, checkout options | L+S | partial | partial — currency/code/country/tax display in language; no settings screen beyond Studio forms |
| 55 | Subscriptions, bookings, memberships, bundles, multi-vendor | — | missing (extensions there) | missing by design — not small/medium-store core parity; later tranches |
| 56 | One-click catalogue import from another store | S | missing | missing (CSV import shipped; platform importer is roadmap 3.19 import item) |

## Honest parity statement

After this tranche Kelik Shop covers the small/medium-store core:
variable/grouped/external/virtual/downloadable products, catalogue
filtering, shipping zones/methods/classes, tax classes/rates with
incl/excl display, coupon limits, checkout fields, refunds, customers,
sales reports, order notes/status mail, verified reviews, linked
products, abandoned-cart reminders and multi-currency display — with
integer-exact totals and build-time guarantees WooCommerce does not
offer (shown price = charged price per variation, dead-checkout and
undeliverable-download builds fail, secret keys rejected).

Not claimed: live inventory decrement/reservation, gateway-native
checkout (hosted handoff by design), general shop REST API/webhooks,
analytics dashboards beyond the report model, subscriptions/bookings/
memberships, and Studio *screen* wiring for the new management models
(customers/reports/refunds/reviews/abandoned) — the models and role
gates ship in `src/studio/shop.ts`; rendering them in the Studio Shop
tab is the integration step (the visual Builder tranche owns
`studio/app.js` concurrently).

## Privacy / money rules (unchanged, enforced)

- No secrets or user data with Kelik: secret-key patterns rejected
  (KL3166, now scanned in every shop block incl. variations);
  downloadable file URLs rejected (KL3172) — file ids only.
- Merchant backend only: orders, reviews, download links, refund
  execution, status/abandoned mail and cart snapshots go to
  merchant-configured https endpoints; SMTP passwords stay in the
  merchant backend environment.
- Money: integer minor units everywhere; tax rates as integer basis
  points; FX as exact rationals; discount allocation across tax
  classes is largest-remainder exact; refunds capped at
  paid − earlier refunds.
