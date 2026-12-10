# Kelik Restaurant — Supabase demo (spec 3.7, full-stack 3.8)

A complete small-restaurant app in one Kelik page: public menu,
customer orders into a moderation queue, owner approve/reject, a
live kitchen board, atomic stock decrement (sell-item RPC) and
Stripe Payment Link checkout. Spec 3.8 adds the full-stack
layer: a customers table joined into every board (real foreign
key), signed-in customers who see only their own orders
(owner-row row-level security), server-side search/pagination
on the owner board, a generated order-confirmation Edge
Function fired by a database trigger, a daily-report pg_cron
schedule, and the menu published as a public read-only API.

## Try it against a real Supabase project (3 minutes)

1. Create a free project at supabase.com.
2. From this folder:

   ```
   kelik db create --backend supabase --url https://your-ref.supabase.co --anon-key <anon key>
   ```

   This writes `supabase/migrations/<timestamp>_kelik_data.sql`
   (tables, the customers foreign key, PERMIT-matrix RLS,
   indexes, trigger + pg_cron schedule, the public menu view),
   Edge Function scaffolds in `supabase/functions/`
   (`kelik-order-confirmation`, `kelik-daily-report`, plus the
   Stripe webhook), `supabase/API.md` and
   `supabase/KELIK-SETUP.md`, and records the connection in
   `kelik.json`.
3. Supabase → SQL Editor: paste the migration, Run. (For the
   trigger/schedule sections: enable the pg_net + pg_cron
   extensions under Database → Extensions, and paste your
   service-role key over `<SERVICE_ROLE_KEY>` in that SQL —
   in the editor only, never in Kelik source.)
4. Authentication → Users: add your owner user; in Table Editor →
   `profiles`, set that user's role to `owner`. Add a customer
   user the same way with role `customer` to see owner-row
   isolation: their "My orders" board shows only their orders.
   Deploy the functions when ready:
   `supabase functions deploy kelik-order-confirmation` and
   `supabase functions deploy kelik-daily-report` (complete the
   TODO handler in each first — e.g. send the confirmation
   email).
5. Put your project URL + anon key in `restaurant.kelik`
   (replace the placeholders), generate your own seal keypair
   (`kelik db sealkey`), paste the public half as `SEALKEY`, then
   `kelik compile restaurant.kelik` and deploy the HTML anywhere.
6. On the page, sign in as the owner and run
   `KelikSupabase.importSealKey("<private half>")` once in the
   browser console so sealed customer names/phones open for you.

## Demo seal key (demo only — rotate for real use)

The `SEALKEY` in `restaurant.kelik` is a throwaway demo keypair so
the example compiles and runs as-is. Its private half is:

```
mAyAJiL1eOBgxy+j8RrLcFnOnSe294zCY2YTHD9NQXI=
```

Never use this pair for a real business: anyone who has read this
file could unseal customer data sealed to it. Real projects use
`kelik db sealkey` and keep the private half private.

## Payments

Replace the `LINK` URLs with your own Stripe Payment Links
(test-mode links are fine for a trial). One link per fixed price;
the pay button picks the link matching the customer's latest order
total and appends `client_reference_id=<order id>` so the optional
webhook (`supabase/functions/kelik-stripe-webhook`) can flip the
order to `paid` server-side. Without the webhook, the success
redirect marks the order paid in the customer's browser and staff
can confirm manually — card details never touch Kelik either way.

## Costs

Supabase free tier (500 MB database, realtime, auth) covers a
small restaurant. Free projects pause after 7 days without
activity — a trading business will not pause; `kelik db status
--backend supabase` also wakes it. Growth path: Supabase Pro
($25/mo) on your own account. Stripe charges per successful
payment only. Page hosting is free on any static host.
