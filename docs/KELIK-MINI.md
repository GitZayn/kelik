# Kelik Mini — Kelik's own small model

New in Kelik 3.20.32; **v6 trained for the next version after 3.20.45** (21,760 examples, 35 intents incl. open_browser + conversation_chat, licence-checked external data plus clearly-labelled synthetic gap data — see [DATASETS.md](DATASETS.md) and [KELIK-MODEL-TIERS.md](KELIK-MODEL-TIERS.md)); v2 in 3.20.42 — 8,538 examples, 24 intents, slot extraction (app/song/query/website type/text to type), confidence + clarification, and it is now the default brain for everyday voice commands (no API key needed).

Kelik Mini is a small neural network **trained from scratch by Kelik** —
free, on a normal computer CPU, with no GPU, no paid API and no
downloaded pretrained weights. Every weight in the shipped model was
learned from the Kelik command dataset in
[`model/train_kelik_mini.py`](../model/train_kelik_mini.py).

## What it does

It reads a sentence in **English or Roman Urdu** and understands what
you want Kelik to do — create a website, add a shop, add booking,
publish, fix a problem, open/close an app, play a song, search the web,
open a website, use the mouse, type, read/write a file, stop listening,
change the design, add a page, add a form, SEO help, settings,
permissions, backup/restore, check status, or greeting/help (24 intents).

```bash
kelik model "create a website for my bakery"
# Kelik Mini understood: create_website (100% sure)
# Next step: Start Create Website: answer a few questions, add photos, Kelik builds it.

kelik model "gaana chalao"
# Kelik Mini understood: play_music (100% sure)
# Next step: Play the song in your browser straight away.

kelik model "website live kar do" --json
```

Library:

```js
import { predictKelikIntent } from "kelik";

const result = predictKelikIntent("mere salon ke liye website banao");
// { intent: "create_website", confidence: 0.99, top: [...],
//   nextStep: "Start Create Website: ...", unknown: false }
```

It runs **offline** on your computer: no internet, no API key, no cost
per use, and your words never leave the machine for this step. If it
recognises nothing, it says so (`unknown: true`) instead of guessing
silently.

## How it was trained (free)

- Architecture: word + bigram embeddings (32 dimensions) → mean
  pooling → one tanh hidden layer (48) → softmax over 24 intents.
- Parameters: **63,496** — genuinely small.
- Dataset: **8,538 examples** (English + Roman Urdu Kelik requests,
  including mis-heard variants like "clothes chrome"),
  split 7,257 train / 1,281 held-out test.
- Training: NumPy only, Adam optimiser, fixed seed, about **25
  seconds on a normal CPU**. Reproduce it yourself:

  ```bash
  python3 model/train_kelik_mini.py
  ```

- Held-out test accuracy: **100%** on the 1,281 unseen test examples (same distribution as training)
  (same distribution as training), and 17/17 on hand-written unseen
  paraphrase sentences in `tests/agent-kelik-mini.test.ts`.
  Full numbers: [`model/kelik-mini-metrics.json`](../model/kelik-mini-metrics.json).

## Honest limits

Kelik Mini is an **intent classifier, not a large language model**. It
does not write essays or code, and it has no world knowledge. Training
a big general model costs a fortune; training a small model that
understands Kelik requests is free — that is exactly what Kelik Mini
is. A big model you choose yourself (Settings → Model, some free, some
paid) still does the heavy reasoning; Kelik Mini is the free, private,
offline first step that understands the request before anything leaves
your computer.

## Central learning loop (dataset on Cloudflare, model online)

The learning dataset does **not** live on user PCs. With explicit
consent (Settings -> Learning -> "Share learning signals", off by
default, login required) Kelik sends only small correction/outcome
signals — command words + intended intent — to the central dataset
on Zee Developers Cloudflare (D1, `cloud/accounts`). Private chat,
conversation, replies, results, screen notes and sensitive text
(passwords, emails, phone numbers, URLs) are never sent, client- and
server-side. Withdrawing consent deletes that user's signals.

Weekly (`model/retrain_central.py`, GitHub workflow
`retrain-mini.yml`) a candidate Mini trains from the central
dataset, is evaluated against the shipped model on held-out central
signals (never trained on) plus external held-out when available,
and is published online (R2 artifact + `/model/latest` manifest)
**only if it beats the shipped model with no regression** — the
server enforces the same gate and records every training run. The
desktop app checks the manifest at startup, downloads the artifact,
verifies its SHA-256, caches it in userData and swaps it in at
runtime; any failure keeps the bundled Mini.

Honest limits: retraining runs in the weekly workflow (Workers
cannot run NumPy training), needs the `LEARNING_ADMIN_TOKEN` secret
in both Cloudflare and GitHub, the D1 migration
`0002_learning.sql` applied and the R2 bucket `kelik-models`
created. Until those deploy steps are done, sharing fails honestly
and the bundled Mini keeps working. Fewer than 50 central signals
means no retrain yet.

## Thursday chat learning (separate opt-in, off by default)

Separate from learning signals, Settings has "Share my chats to
help train Kelik", off by default. Only with that toggle on and
logged in, masked chat text (passwords, one-time codes, cards,
emails and phone numbers removed on the device and again on the
server; images and camera pictures never) is saved in Kelik
Accounts on Cloudflare. Every Thursday a training run reviews
the pending masked chats, builds training examples, trains a
candidate Mini, and publishes it only if it beats the shipped
model on the measured gate — a candidate that is not better does
not replace the shipped model. After the Thursday run the raw
chats are deleted from the database and the deletion count is
verified; raw chats are never kept longer than 14 days, even if
a run fails. Turning the toggle off stops sharing and deletes
pending chats; "Delete my pending chats" deletes them any time.
The online brain model is not fine-tuned by this; only Kelik
Mini candidates train, and prompt or tool improvements are
proposed in the training report for approval.

## Credits — dataset attribution

Kelik Mini training data and its licences are listed in
[DATASETS.md](DATASETS.md). In particular:

- **Mind2Web** — OSU NLP Group.
  https://huggingface.co/datasets/osunlp/Mind2Web
  "This work is licensed under a Creative Commons Attribution 4.0 International License."
  Kelik uses derived labels only from the Mind2Web **train** split
  (1,009 tasks; test splits are never trained on or downloaded):
  task instruction + action type (CLICK/TYPE/SELECT) + target
  element name/role patterns, with personal-looking values masked.
  No raw or cleaned HTML and no screenshots are used in any prompt,
  test set or shipped file. Kelik is English-primary (Roman Urdu
  is a bonus, never a gate), and Mind2Web's English derived
  action-choice patterns are the main external signal for English
  browser commands; a
  candidate trained with it ships only if it beats the
  without-Mind2Web candidate on the measured gate. Lawyer review
  of this use is still open before any commercial or Play Store
  release — this credit is attribution, not a legal clearance.
  Details: `model/mind2web-use-report-2026-12-15.md`.
