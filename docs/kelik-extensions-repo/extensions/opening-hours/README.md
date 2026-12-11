# opening-hours

Your opening hours as a clean list your visitors can scan.
Edit the hours in one table and every page using the block
updates.

## What it adds

One block, **OpeningHours**, backed by an `opening-hours`
table with two fields: `day` and `hours`. Installing creates
the table with starter rows (weekdays, Saturday, Sunday) —
change them to your real hours in Studio.

## Settings

- **Heading** — defaults to "Opening hours".
- **Line under the list** — one sentence, e.g. how to book.

## Permissions

This extension can:

- read your "opening-hours" table

It writes nothing, adds no forms, and loads nothing from the
internet.

## Develop

```bash
kelik extension test .     # manifest, permissions, proof, budgets, hostile-input checks
kelik extension pack .     # produces opening-hours-1.0.0.zip
```

Install the zip from Kelik Studio: **Extensions → Community
plugins → Install from a file**.
