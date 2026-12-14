# Kelik Mini — Kelik's own small model

New in Kelik 3.20.32.

Kelik Mini is a small neural network **trained from scratch by Kelik** —
free, on a normal computer CPU, with no GPU, no paid API and no
downloaded pretrained weights. Every weight in the shipped model was
learned from the Kelik command dataset in
[`model/train_kelik_mini.py`](../model/train_kelik_mini.py).

## What it does

It reads a sentence in **English or Roman Urdu** and understands what
you want Kelik to do — create a website, add a shop, add booking,
publish, fix a problem, open an app, play a song, change the design,
add a page, add a form, SEO help, settings, permissions,
backup/restore, check status, or greeting/help (16 intents).

```bash
kelik model "create a website for my bakery"
# Kelik Mini understood: create_website (100% sure)
# Next step: Start Create Website: answer a few questions, add photos, Kelik builds it.

kelik model "gaana chalao"
# Kelik Mini understood: play_music (100% sure)
# Next step: Ask permission, then play the song in your browser.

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

- Architecture: word + bigram embeddings (24 dimensions) → mean
  pooling → one tanh hidden layer (32) → softmax over 16 intents.
- Parameters: **19,952** — genuinely small.
- Dataset: **4,563 examples** (English + Roman Urdu Kelik requests),
  split 3,878 train / 685 held-out test.
- Training: NumPy only, Adam optimiser, fixed seed, about **25
  seconds on a normal CPU**. Reproduce it yourself:

  ```bash
  python3 model/train_kelik_mini.py
  ```

- Held-out test accuracy: **100%** on the 685 unseen test examples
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
