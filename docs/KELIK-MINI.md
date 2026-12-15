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
