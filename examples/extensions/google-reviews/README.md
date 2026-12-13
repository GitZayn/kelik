# google-reviews

A Google-reviews carousel for your homepage: an **EXCELLENT**
header with the Google "G" logo, a star row and a
"Based on N reviews" line, then review cards — initials avatar
circle, reviewer name, stars, the review text and a source
line — sliding in a carousel with arrows and dots.

## What it adds

One block, **GoogleReviews**, backed by a `google-reviews`
table. Installing creates the table with one clearly-labelled
placeholder row. Replace it with reviews customers actually
gave you and add the rest as rows (reviewer, initials, stars,
review text, source). **Never invent reviews or a count** —
the based-on number and every card should be real.

Avatars are initials circles (no photo needed, nothing loaded
from Google). The Google "G" is drawn inline by Kelik, so the
block adds no external requests.

## Settings

- **Section heading / line under it** — defaults to
  "Customer Reviews".
- **Rating label + header stars** — defaults to EXCELLENT ★★★★★.
- **Based-on review count** — your real count, e.g. `814`.
- **Google reviews page path** — the part after `google.com/`
  in your Google profile link; the G logos link there.
- **Avatar / label colour**, **cards visible** (1–4 on wide
  screens; phones always show one card).

## Permissions

This extension can:

- read your "google-reviews" table
- link to www.google.com (your reviews page)

It writes nothing, adds no forms, and loads nothing from the
internet.

## Develop

```bash
kelik extension test .     # manifest, permissions, proof, budgets, hostile-input checks
kelik extension pack .     # produces google-reviews-1.0.0.zip
```

Install the zip from Kelik Studio: **Extensions → Community
plugins → Install from a file**.
