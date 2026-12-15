# Browser-intent baseline — 2026-12-15 (before any Mini training claim)

Measured with `browser-intent-eval.py`. Two trivial baselines, no model:
- **keyword**: naive keyword router, deliberately including today's known
  bug (any Chrome mention opens Chrome first).
- **majority**: always predict the train split's most common action/target/place.

## Synthetic test (n=149, grouped split, dev-seen texts removed)

| baseline | intent acc | target acc | place acc | exact all-3 | chrome traps wrong |
|---|---|---|---|---|---|
| keyword | 58.4% | 11.4% | 60.4% | 11.4% | 13/13 |
| majority | 23.5% | 3.4% | 80.5% | 0.0% | 0/13 |

Keyword router fails Urdu script entirely (goto->none x15) and every
chrome-mention trap (13/13 opened Chrome).

## DEV-SEEN (n=17, Zain's actual commands 2026-12-15 — seen by trainer, NOT a test set)

| baseline | intent acc | target acc | place acc | exact all-3 | chrome traps wrong |
|---|---|---|---|---|---|
| keyword | 58.8% | 47.1% | 64.7% | 47.1% | 3/3 |
| majority | 11.8% | 0.0% | 76.5% | 0.0% | 0/3 |

**58.8% is 10/17. Wilson 95% CI ≈ 36–78%.** At n=17 the true score
could plausibly sit anywhere in that range; this number is a
debugging signal only and must never be the basis of a decision
(ship/no-ship, "improved", training claim). Same caution, smaller:
synthetic keyword 58.4% is 87/149, 95% CI ≈ 50–66%.

Keyword errors on dev-seen commands: "facebook registeration" -> none,
"type dhoom in search" -> search, "play a song in my chrome" -> open-app,
"mere chrome pe form bharo" -> open-app, chrome complaint -> open-app,
"show mouse" -> none (no mouse action in synthetic enum), ASR garble -> none.

## Honest limits
- Dev-seen n=17 was seen by the trainer before labelling; 58.8%
  (10/17, 95% CI ≈ 36–78%) is a dev debugging signal, not a test
  score and not a decision basis. The real test is the sealed set
  (`browser-intent-sealed-test-protocol.md`: collector ≠ trainer,
  collector holds file+labels, trainer sees aggregate only), target
  100+ rows incl. 20-30 other-people commands from many people,
  scored once per batch, always reported with n + CI.
- Synthetic test measures template generalisation, not real users.
- Any Mini training claim must beat keyword intent 58.4% synthetic /
  58.8% dev-seen with trap errors falling, and ultimately be judged on
  sealed test — dev-seen improvement alone proves nothing.
