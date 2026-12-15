# Kelik — version ideas (Zain approved saving 2026-12-12, add gradually)

## 3.17 first
1. Safe Code view (Studio): edit .kelik + custom CSS, proof-check on save, publish only on verify PASS, rollback.
2. kelik-extensions GitHub repo live (Studio gallery currently 404) — before/around PH launch.

## 3.18 agents
3. Proof report page: shareable per-site report "passes N guarantees" link for clients.
4. MCP kelik_deploy: agent builds AND deploys in one loop (Vercel/Cloudflare).
5. Repair memory: a fixed mistake never recurs in later generations.

## 3.19 users
6. One-click import WordPress / plain HTML -> Kelik.
7. Free templates marketplace, every template verify-pass badged.
8. Built-in privacy-friendly analytics (no cookie banner), Studio shows visits + form fills.

## 4.0 direction
9. Kelik Cloud: hosting + admin + live-data in one place (Cloudflare startup credits if approved); free site, paid cloud/admin = revenue.
10. Multi-language sites in one command (EN/UR/AR RTL).

## More version ideas (Zain approved saving 2026-12-12)
Quality: speed-budget guarantee (build fails over budget), accessibility score every build, broken-link/dead-button checker.
Studio: version history + one-click rollback, team roles (owner/editor/viewer), scheduled publish, form inbox inside Studio with reply status.
Agents/devs: kelik doctor, VS Code live preview with live guarantee checks, API/webhooks (form -> WhatsApp/CRM/Zapier).
Growth: optional "Built with Kelik" badge, showcase gallery with proof reports, migration-audit tool (old site link -> problems + Kelik version preview; also a Zee lead machine).
Top picks noted: form inbox, version history/rollback, speed budget.

## Kelik Autopilot — AGI-like autonomy inside Kelik's domain (Zain approved 2026-12-12)
Honest framing: Kelik is not AGI; it adds autonomous behaviour for websites.
1. Goal-driven site: give a goal (more enquiries); Kelik tests headline/button/section variants itself, keeps the winner.
2. Self-healing: detects broken form/dead link/speed drop, fixes itself, sends report.
3. Learning engine: every site/mistake/winning design teaches the engine; site 101 better than site 1.
4. Agent team: designer + copywriter + SEO + tester agents debate inside Kelik, output proof-checked.
5. Proactive: Kelik spots a problem and prepares the fix for one-tap approval.
6. Project memory: remembers Zain's/client's taste and style across projects.
First Autopilot step: goal-driven site + self-healing (clients understand + pay for these).

## E-commerce (Zain ordered build 2026-12-12; stronger than WooCommerce on guarantees/speed/simplicity — internal positioning only, never name competitors publicly)
Position: "WooCommerce dukaan banata hai, Kelik dukaan chalata hai — guarantee ke saath."
Features: products+cart+checkout; stock auto (out-of-stock blocks order, low-stock alert); orders inbox in Studio with status; discount codes + honest sale timer; abandoned-cart email/WhatsApp reminder; verified-buyer reviews only; WhatsApp order button; price-shown==price-charged build guarantee; checkout speed guarantee; multi-currency; Autopilot shop (best-sellers rise, slow stock sale suggestions).
Payments: no own gateway, Kelik never sees card data; merchant connects Stripe/PayPal, provider-hosted checkout, webhook marks order Paid, money direct to merchant, no Kelik cut (revenue via Kelik Cloud subscription later). Methods: card+Apple/Google Pay (Stripe), PayPal, Cash on Delivery, WhatsApp order; later JazzCash/Easypaisa + local methods.
Multi-user (Zain 2026-12-12): Studio team roles owner/editor/viewer, email invites per site, server-side role enforcement; shop customer accounts optional (order history, saved details), guest checkout always.
Build order: 3.17 Shop v1 (products/cart/checkout/COD/WhatsApp, Studio shop+orders, guarantees, showcase shop, website chapter, npm publish) + multi-user foundation; later abandoned cart, reviews, multi-currency, JazzCash/Easypaisa, Autopilot shop.

## E-commerce set (Zain approved 2026-12-12) — SHIPPED in 3.17.0
Position (internal only, never name competitors in copy): stronger than
WooCommerce on guarantees/speed/simplicity — "WooCommerce builds a shop,
Kelik runs the shop, with guarantees." No plugins to break, fastest
checkout, shown price = charged price, one Studio for everything,
WhatsApp order + abandoned-cart route, agent-built shops with proof.
Shipped 3.17: SHOP/PRODUCT/DISCOUNT, cart, discount codes, Stripe
Payment Link + PayPal hosted checkout (no card data in Kelik, money
direct to merchant, no cut), Cash on Delivery, WhatsApp order, ORDERS
endpoint, stock/out-of-stock, Studio Shop & Team tab (products, orders
inbox new/paid/shipped, low-stock), team roles owner/editor/viewer
(editor never payments, viewer read-only, server-side matrix), customer
accounts optional + guest checkout always.
Later: abandoned-cart reminders, verified reviews, multi-currency,
sale countdowns, JazzCash/Easypaisa, Autopilot shop (best-sellers up,
slow stock sale suggestions), shipping/tax rules, live webhook order
confirmation per provider.

## Update system (Zain asked 2026-12-12: new version users ko admin panel par WordPress ki tarah kese milega)
Now: npm update -g kelik (CLI users); Studio has no update banner yet.
Build: Studio checks latest version, banner "Kelik 3.18 available" + changelog; one-click update where hosting allows, else exact command shown; update runs verify gate before switching, auto-rollback if verify fails; security updates opt-in auto; site content/data untouched by engine updates (separate layers). Safer than WP: no plugin breakage, proof-checked switch.
- Domain Setup Wizard (Zain 2026-12-12): Studio step-by-step custom domain — exact DNS records to copy-paste, live propagation check, auto SSL, www redirect, admin subdomain, email SPF/DKIM records for SMTP. 3.18 with SMTP + update banner.
- Website "Hosting & Domain" chapter (Zain 2026-12-12, goes with next site deploy + shop \n fix): FIRST the normal simple way (one place: domain + site + Studio + data, step by step, which files live where — generated site files on hosting, .kelik source + Studio config with owner, data in chosen backend, secrets only in backend/hosting env never in site files); THEN separate section/chapter for split setup (site on IONOS/shared, Studio on Vercel, data on Supabase/GitHub/MySQL — how they stay connected via live-data + verify-gated publish). Plain language for non-technical users.

## WordPress plugin converter (Zain asked 2026-12-12)
Idea: user brings a WP plugin, Kelik auto-converts it to a Kelik extension they can use. Honest scope: WP plugins are PHP + WordPress hooks/DB, cannot run as-is in Kelik. Converter tiers: (1) common simple plugins (contact forms, sliders, galleries, SEO meta, social buttons, popups) -> auto-convert to native Kelik extension, verify-gated; (2) medium (booking, memberships, Woo add-ons) -> convert settings/data + rebuild behaviour as Kelik feature, report gaps; (3) complex/custom PHP -> analysis report + agent-assisted rebuild, never blind execution. Security: converted code runs as sandboxed Kelik extension behind build gate, no PHP execution, no eval of plugin code. Data migration: plugin settings/content imported where readable. Position: bring your plugins, leave the breakage.

## Programme + layering (Zain, 2026-12-12 — locked)

**Two distinct layers, never blurred** in website chapters, docs
or the tutorial:
1. **Kelik language** — the agent-safe programming
   language/compiler/engine: grammar, guarantees, MCP, CLI.
   Agents and developers write `.kelik` source; the compiler
   proves price/stock/shipping/tax, accessibility, budgets and
   proof records at build time.
2. **Kelik CMS/Studio** — the visual admin app built ON the
   language: Kelik Builder (visual page builder), Shop
   management (products, orders, customers, reports, refunds,
   reviews, abandoned carts), blog/media/menus/themes, team
   roles, SMTP/update/domain operations. Studio edits language
   source through the same build gate; it never invents a second
   document model.
Website, docs and tutorial present the layers separately
(language chapters vs CMS/Studio chapters). Competitor names are
never used in website/user-facing copy.

**Programme (shipped / next):**
- 3.17 Shop v1 + multi-user foundation — shipped.
- 3.18 Studio Shop editing, accounts UI, SMTP/update/domain —
  shipped.
- 3.19 Shop parity constructs in the language (variable
  products, categories, shipping, tax, coupons, checkout fields,
  FX display, downloadable, reviews, related, abandoned cart;
  KL3167–KL3172) + Kelik Builder in Studio + Studio Shop screens
  (customers/reports/refunds/reviews/abandoned, role-gated) —
  this release.
- Next candidates (Zain picks order): safe Code view in Studio,
  extensions repo live, proof report page, MCP deploy, repair
  memory, importers, templates marketplace, privacy-friendly
  analytics, Autopilot first step (goal-driven + self-healing),
  4.0 = Kelik Cloud + Autopilot (reserved).

## Zain feature list 2026-12-14
- Own language -> export any programming language user asks
- Every user design different unless reference given
- Verify before Done, side browser own cursor, PC learning local
- Conversation + work, continue conversation, chat history on user PC
- Model learns from chats in database (no private chat content), online model on Cloudflare
- Camera: face greeting, gestures, object/document reading, presence, robot eye; only with permission
- Login central on Zee Developers Cloudflare, professional page, no location wording
- Installer upgrades in place, data kept
- Natural voice, train everything small to big, datasets or synthetic data, proof before/after
