# Kelik Mini browser-intent dataset — Roman Urdu / Urdu / English (2026-12-15)

**Synthetic data**, built from Zain-style command templates. No scraped
data, nothing downloaded. Built because Mind2Web/WebLINX have no
kaam/cheez/jagah (action/target/place) labels and no Roman Urdu.
The separate dev-seen set (below) is Zain's actual commands — seen by
the trainer, therefore NOT a test set (see sealed-test protocol).

Row: `{text, lang, action, target, place, slots, group, synthetic}`
- lang: roman-urdu | urdu | english | mixed
- action: goto | click | type | scroll | search | play | open-app | ask | none
  (form fill = `type` with `slots.form=true`; password/OTP/card/purchase/
  delete/send/ambiguous = `ask`)
- place: kelik-browser | chrome | pc | none
  (Chrome mentioned as destination = place only, never the action;
  "chrome kholo" alone = open-app; Chrome in a question = none)

## Counts (after variant augmentation + dev-seen decontamination)
- synthetic total: 1017  train: 868  test: 149
- action (train): goto 156, click 152, type 111, scroll 107, search 102,
  play 72, open-app 67, none 64, ask 37
- lang (train): roman-urdu 542, english 193, urdu 92, mixed 41
- Split grouped by template family (`group`): near-duplicates never leak
  across train/test.

## Spelling variants (train only)
Roman Urdu has no fixed spelling. `browser-intent-variants.py` derives
291 variant rows from TRAIN rows only (kholo/khol do/kholen/khlo,
karo/krdo/kar do/kardo, chalao/chla do, likho/likh do, bharo/bhar do,
search/sarch/searh, click/klik, subscribe/subcribe,
registration/regitration, chrome/crome, youtube/yutube, video/vedio,
neeche/nichy, etc.; 58 canonical->variant pairs, capped 6/pair).
Leak guard: exact-text checked, 0 variant texts in test.
Thin coverage, honestly: bharo/dikhao/mouse/song variants only 1-2 rows
each (few train rows contain them); form->farm is a plausible typo, kept.

## Dev-seen set — seen by trainer, NOT final test
`browser-intent-dev-seen-2026-12-15.jsonl`: 17 rows, Zain's actual
commands from his Kelik log + chat on 2026-12-15, each labelled
kaam/cheez/jagah, `synthetic:false, seen_by_trainer:true,
split:"dev-seen", final_test:false`. DOWNGRADED 2026-12-15 (Zain):
the trainer saw these logs before they became a "test set", and the
same trainer writes spelling variants — seen data is not test, and a
score on it would be falsely high. It is a dev set for tuning only.
Decontamination still applies: 11 exact overlaps were removed from
synthetic train/test/full (19 rows incl. variants) so dev numbers are
not inflated by memorised templates either. One real action
(`mouse`, "show mouse") is missing from the synthetic enum.

## Sealed test (the real test, from today)
Full protocol: `browser-intent-sealed-test-protocol.md` (round 4).
Summary: **collector ≠ trainer** — collector is Zain or a third
person, holds sealed file + labels (ideally outside trainer
workspace); trainer sees aggregate score only, never text; sealed
labels by collector/Zain at capture, never trainer, disputed = drop.
Hash proves file unchanged, NOT unseen; separation of people is the
seal. Split is predetermined: seed/version locked in protocol
(`kelik-sealed-split-v1-2026-12-15`, 30% sealed / 70% train-eligible),
applied by script at capture before anyone reads; choosing split
after reading = leak, banned; repeats of seen = dev. Training
examples + variants ONLY from train-eligible. Other-people sheet
(blank lines first, categories as end hint only, 10-15 lines/person,
many varied people) and a non-trainer-written hard-case set go 100%
sealed. Cleaning by rule (empty/<2 chars/no letters/normalised exact
dedupe), never human preference. Scored once, aggregate + n + CI,
then downgraded to dev.

## Labelling plan
- Who labels now: Muse, via templates (synthetic) and by hand for
  dev-seen. Sealed labels: collector/Zain at capture only, never the
  trainer being scored (labelling = reading = leak); disputed sealed
  label = row dropped. No downloaded labels.
- Who labels next: Zain's corrections (his word is ground truth) and
  Kelik's own masked logs (success/fail + user correction = label).
  Password/OTP/card/email/phone masked before any row enters training.
- Targets: synthetic train ~1,000 rows (now 868); **sealed test 100+
  rows including 20-30 other-people commands** before Mini is judged
  on it alone; every action >=30 real examples eventually,
  chrome-mention traps >=20. Spelling variants only from
  train-eligible rows.
- Disagreements: Zain's correction wins over template label; ambiguous
  or ASR-garbled commands label `ask`, never a guessed action; a label
  change is recorded in the row (`note`) with date, old label kept in git
  history, not silently overwritten.

## Metrics + baseline (before any training claim)
`browser-intent-eval.py GOLD PRED` or `--baseline keyword|majority`.
Reports intent (action) accuracy, per-slot target/place accuracy,
exact all-3, chrome-mention trap errors, action confusion.
Baseline numbers 2026-12-15 in `browser-intent-baseline-2026-12-15.md`:
keyword router intent 58.4% synthetic test (87/149, 95% CI ≈50–66%) /
58.8% DEV-SEEN (**10/17, 95% CI ≈36–78% — debugging signal only,
never a decision basis**), traps 13/13 and 3/3 wrong; majority
23.5% / 11.8%. A Mini training claim must beat keyword with trap
errors falling and ultimately be judged on sealed test with n + CI;
dev-seen movement inside its CI proves nothing.

## Regenerate
`python3 browser-intent-ur-generate.py` then
`python3 browser-intent-variants.py` (both deterministic, stdlib only).
Note: regenerating reintroduces the 11 dev-seen overlaps — re-run
decontamination before training.

## Limits
Template-synthetic: phrasing variety is bounded by templates, slot
values repeat. Synthetic test measures template generalisation, not
real users; dev-seen was seen by the trainer. Neither is a test set.
Do not judge a model until sealed test reaches target.
