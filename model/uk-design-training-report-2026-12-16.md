# UK web design dataset (5,000) — validation + training, 2026-12-16

Source: `workspace/user/files/uk_web_design_training.jsonl` (Zain-supplied, 8.7 MB,
sha256 69702c21004d4c30c97ba75a83a6e45a437209410dd36dec512fdbe903e84369)

## Validation
- 5,000 rows, 0 JSON parse errors, 0 schema errors, 0 exact duplicates, 0 input duplicates
- 196 business types × 25 UK locations × 6 page types × 10 styles × 10 palettes
- 4–7 sections/row (12 section types: hero, process, cta, faq, area, proof, services,
  pricing, contact, form, team, story); order always sequential
- Colours: all valid hex; text/background contrast ≥4.5 in every row
- Tap target ≥44px in every row; no email/phone PII
- 238 rows have desktop padding = mobile padding (48/48) — acceptable, noted
- Template-ness (honest): palette→colours is 1:1 (10 palettes, 1 colour set each),
  page type→first section is deterministic (contact=form, others=hero),
  only 25 unique button texts, 3,345 unique layouts / 28,352, 1,136 unique
  section sequences, 4,322 unique headings. Real input→output pairs (unlike the
  200k design-ideas file, which was inputs only), but combinatorially generated.

## Training
Kelik Mini is an intent classifier, not a design generator — this dataset trains
the design-prior layer (conditional frequencies: section sequence by page/business,
colours by palette, spacing by style), not Mini weights. 4,500 train / 500 held-out,
seed 20261216.

## Before vs after (held-out 500, untrained majority baseline vs trained)
| Metric | Before | After |
|---|---|---|
| Section-set F1 | 0.404 | 0.784 |
| Exact section sequence | 0.2% | 1.2% |
| First section correct | 14.8% | 100% (deterministic in data) |
| Colours exact | 7.6% | 100% (palette lookup, 1:1 in data) |
| Desktop padding MAE | 13.57px | 13.74px (no gain — spacing is near-random in data) |

Unseen-business check (40 business types held out entirely, n=1,000):
section F1 0.401 → 0.744. Gain holds for businesses never seen in training,
within this template distribution.

## Honest limits
- Exact full sequence is still rare (1.2%) — section choice beyond page type is
  largely random in the data, so Kelik learns page-appropriate sections, not a
  designer's judgement.
- 100% colour/first-section scores are artefacts of deterministic generation,
  not design skill. Do not quote them as capability.
- Spacing learned nothing (MAE unchanged).
- Model saved as `uk-design-priors-2026-12-16.json`; not yet wired into the
  Studio generator or shipped — parent/release step, needs Zain PC proof.

Files: uk-design-priors-2026-12-16.json, uk-web-design-2026-12-16.train.jsonl (4,500),
uk-web-design-2026-12-16.test.jsonl (500), validate-train-uk-design-2026-12-16.py
