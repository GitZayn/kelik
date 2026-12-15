# Kelik Mini browser-intent — sealed test protocol (2026-12-15, round 4)

## Why (Zain's point, adopted)
The trainer saw Zain's 2026-12-15 logs, those logs became the "test
set", and the same trainer writes spelling variants. Seen data is not
test. A score on it would be falsely high. Therefore:

- **Any command a trainer has seen is automatically DEV, never sealed
  test.** No exceptions, no "but I didn't train on it".
- Today's 17 real commands are `browser-intent-dev-seen-2026-12-15.jsonl`
  (`seen_by_trainer:true, final_test:false`). The 58.8% keyword number
  is 10/17 on dev-seen — a debugging signal only, never a decision
  basis (95% CI roughly 36–78%, see baseline report).

## Roles — the seal is a person, not a hash (round 4)
The weakest part of sealing is the human, not the method. A SHA-256
manifest proves only that the file **did not change**. It proves
nothing about whether it was **read**. The actual seal is separation
of people:

| Role | Who | May do |
|---|---|---|
| **Collector** | Zain, or a third person Zain names — **never the trainer** | Hold the sealed file + its labels, append rows, update manifest, run/oversee scoring, hand over aggregate result |
| **Labeller (sealed)** | Collector / Zain, at capture time | Apply intent + slot (action/target/place) labels to sealed rows |
| **Trainer** | Whoever trains/tunes Mini or writes variants | Train on train-eligible + dev only; at scoring, run the collector-provided scoring step and see **aggregate numbers only** |

Hard rules:
- Collector ≠ trainer, always. If the collector is the trainer, there
  is no seal, whatever the hash says.
- Sealed file and sealed labels stay with the collector — ideally
  **outside the trainer's workspace** (Zain's own PC/folder), not in
  `~/workspace/kelik/model/` where training agents work. A copy inside
  the trainer workspace is procedural sealing only and must be
  labelled as such.
- Trainer never sees sealed command text — not before scoring, not
  during, not in error output. Scoring output is **aggregate only**
  (accuracy, per-slot scores, trap count, n, CI); the scoring script
  must not echo command text, examples, or per-row errors for sealed
  batches. Before first sealed scoring, verify this on a dummy batch;
  if `browser-intent-eval.py` prints text in the mode used, that mode
  is banned for sealed scoring until fixed.
- Sealed labels are applied by collector/Zain at capture (from log
  action/result + correction signal, or by hand for sheets), **never
  by the trainer** — a trainer who labels the test has read the test.
  Disputed label at scoring = row dropped and noted, never relabelled
  to fit the prediction.
- A trainer who has read a sealed batch must declare it; that batch
  downgrades to dev and a new sealed batch starts. Hiding it = score
  void.

## The split — predetermined, before anyone reads (round 4)
Split rule, seed and version are **locked here before any log is
read**. Choosing "this is test, this is train" after reading a log is
itself leak and is banned.

```
split_version = "v1"
seed          = "kelik-sealed-split-v1-2026-12-15"   (locked 2026-12-15)
bucket = SHA-256(seed + "|" + normalised_instruction + "|" + date) mod 10
bucket 0-2  -> sealed-test   (30%)
bucket 3-9  -> train-eligible (70%)
```

- Applied by script at capture time, on masked rows
  (password/OTP/card/email/phone masked BEFORE split), before any
  human/agent reads the text.
- Changing seed, ratio or normalisation = new split_version, declared
  in this file with date, applying only to logs captured after the
  change. Never re-split already-read logs.
- Repeats: a normalised instruction already in train-eligible/dev is
  seen; later copies go train-eligible/dev, never sealed. A repeat of
  a sealed-only instruction stays sealed.
- Other-people sheet commands and the hard-case set (below) skip the
  hash: 100% sealed, collector-held, trainer does not read them.

## Hard-case set (round 4)
Ordinary people will not spontaneously write hard cases like
"mere chrome pe form bharo" (Chrome as place, not action). A separate
small hard-case set is written by a **non-trainer** (Zain or another
person who is not training Mini), sealed and labelled by the
collector exactly like other sealed rows. The trainer does not write
it, does not read it, and does not get its text in scoring output —
aggregate trap/hard-case score only. If Zain writes it, note that
Zain's phrasing is already dev-seen; a different writer is better.

## Cleaning sealed/sheet rows — by rule, not preference
Empty/duplicate/junk removal is mechanical, applied by collector
script, never human taste:
- drop empty/whitespace-only lines;
- drop lines with <2 characters or no letters;
- exact dedupe after normalisation (lowercase, trim, collapse spaces,
  strip trailing punctuation) — keep first occurrence;
- anything else stays, however odd. Odd phrasing is the point.

## Scoring
1. Freeze model/prompt version + date. Collector verifies manifest
   SHA-256 (file unchanged — not proof of unseen; role separation is
   the unseen guarantee).
2. Score once: intent accuracy + per-slot (action/target/place) +
   trap errors + n + 95% CI. Aggregate only to trainer.
3. Record score + batch id + date + CI in baseline report.
4. That batch is now seen: relabel dev, start new sealed batch.
   Re-scoring it after fixes is dev measurement, labelled as such.

## Targets before Mini is judged on sealed test alone
- Sealed **100+ rows**, incl. **20-30 other-people commands** from
  **many** people (expect 10-15 lines each, not 30), varied cities /
  spellings / ages — one city and one spelling style repeats the
  one-voice mistake.
- Chrome-mention traps >=20; hard-case set present.
- Until then: synthetic + dev-seen numbers only, labelled exactly
  that, with CIs, never as "test", never as decision basis.

## Honest limits
In this agent setup separation is procedural unless Zain physically
holds the sealed file outside the trainer workspace: agents share a
filesystem, so a sealed file left in the workspace *can* be opened.
The protocol makes that a declared, disqualifying act; it does not
make it impossible. Real sealing = collector (Zain/third person)
holds file + labels elsewhere, trainer receives aggregates only.
No encryption/key scheme is invented here; if Zain wants one, he
holds the key.
