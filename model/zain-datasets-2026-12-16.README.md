# Zain-supplied datasets — 2026-12-16

Converted from the two files Zain supplied on 2026-12-16
(`business_app_prompts` and `design_ideas`) into JSONL datasets.
Regenerate/validate any time with:

    python3 model/convert-zain-datasets-2026-12-16.py

## Files

| File | Rows |
|---|---|
| `business-app-prompts-2026-12-16.train.jsonl` | 9,000 |
| `business-app-prompts-2026-12-16.test.jsonl` | 1,000 |
| `design-ideas-2026-12-16.train.jsonl` | 180,000 |
| `design-ideas-2026-12-16.test.jsonl` | 20,000 |
| `zain-datasets-2026-12-16.manifest.json` | counts, hashes, distributions, validation |

## Schemas

Business app prompt row: `id, task, source, source_index, business_type,
city, country, currency, tax_type, roles[3], features[12], prompt`
(full prompt text), `dedupe_key, content_sha256`.

Design idea row: `id, task, source, source_index, business_type,
page_type, style, palette, text` (one-sentence design brief),
`dedupe_key, content_sha256`.

## Method

- Raw: 10,000 business prompts, 200,000 design ideas.
- Dedupe: exact normalized-content SHA-256 plus semantic key
  (business|city; business|page|style|palette).
  Duplicates removed: business 0, design 0.
- Split: deterministic seeded (seed 20261216) stratified 90/10 by
  `business_type`, so every business type is in both splits.
- Validation: every written line re-parsed as JSON; required fields,
  12 features / 3 roles (business), unique ids and dedupe keys,
  zero train/test key overlap, no email/phone patterns.
  Errors: 0.

## Honest limits

- Combinatorial templates: test rows are unseen *combinations* of
  business/city (or business/page/style/palette), not unseen categories.
  Test scores must not be quoted as unseen-business generalisation.
- These are prompt/brief datasets (inputs), not labelled input→output
  pairs; outputs still have to be generated and QA'd to train on.
- Licence: user-supplied files, treated as Zain's own data; no
  third-party content identified in either file.
