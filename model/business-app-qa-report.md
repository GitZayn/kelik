# Business-app prompts training/QA report

Source: Zain's business-app prompts file (own licence), used as
test cases for Kelik's business-app generator.
Date: 2026-12-16

- Prompts (test cases): 10000
- Business types: 200; cities: 50
- Passed (parse + generate + all QA checks): 10000
- Failed: 0
- Currencies: GBP 1600, EUR 2600, USD 1200, CAD 600, AUD 800, NZD 400, PKR 800, INR 600, AED 400, SAR 400, ZAR 400, SGD 200
- Role sets: 17

Each generated app contains exactly the modules its prompt asked
for (incl. the two business-specific modules), login with the
prompt's roles and permissions, dashboard (revenue / outstanding /
active work), CRUD add/edit/delete, search + status filter +
sorting, enquiry pipeline stages, deadlines + progress, invoices
with automatic tax totals in the prompt's currency, part-payment
tracking with balances, validation, responsive layout and
localStorage persistence.

Failures (first 0):
- none
