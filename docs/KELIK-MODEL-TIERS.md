# Kelik model tiers — bigger, optional, honest

Zain approved a model as large as about **1 GB**, provided it does not
bloat the installer. The design is therefore:

| Tier | Where it lives | Size | Job |
|---|---|---:|---|
| **Kelik Mini** | bundled in the app | ~1.2 MB fp16 weights | commands + conversation routing, offline immediately |
| **Kelik Plus** | optional first-run download | ~4.1 MB fp16 | wider intent/conversation head |
| **Kelik Max** | optional first-run download | ~32 MB fp16 projected | largest sensible intent head |
| **Kelik Brain** | future optional download | up to ~1 GB int8 | generative local brain, not just intent |

Code: [`src/agent/model-tiers.ts`](../src/agent/model-tiers.ts).
Benchmark: [`model/model-tier-benchmark.json`](../model/model-tier-benchmark.json),
reproducible with `python3 model/benchmark_model_tiers.py`.

## Measured tradeoff (Mini v6 data, same split)

External evaluation is **707 real held-out rows** — HWU64 test plus
held-out OpenAssistant, RUEmoCorp and Mind2Web samples. None were
trained on. Synthetic examples are training-only and never used as
proof.

| Tier | Params | Vocab | Mixed held-out | Real external held-out | Speed |
|---|---:|---:|---:|---:|---:|
| Mini 64/128 | 598,307 | 9,148 | 96.74% | **80.20%** | 0.048 ms/req batch, 0.147 ms single in Node |
| Plus 128/256 | 2,043,043 | 15,633 | 97.01% | 80.06% | 0.107 ms/req batch |
| Max 256/512 | ~15.7M designed | 60,000 cap | not completed | not completed | training exceeded the 900 s benchmark budget on this CPU |

Honest conclusion: **Plus did not earn its download.** It is 3.4× the
parameters and about 2.2× slower, gains +0.27 points on the mixed
split, and loses −0.14 points on real external data. On 21,760
examples the bottleneck is data quality/coverage, not width. Shipping
a bigger file anyway would be size theatre.

Early stopping mattered more than size: the 60-epoch benchmark run
scored 80.20% external versus 78.36% for the 170-epoch shipped run;
the final shipped Mini v6 (60 epochs, production trainer) scores
79.49% external and 96.83% mixed held-out. Mini v6 ships the
60-epoch recipe.

## Why 1 GB is a different product, not a bigger Mini

A 35-intent classifier does not need a gigabyte; at that size it would
mostly memorise phrasing. One gigabyte only makes sense for a
**generative** local brain — roughly a 1B-parameter int8 transformer
that can actually write replies. That needs a large licence-clear
training corpus and serious compute. Kelik has not trained such a
model and does not claim to. Until then, heavy reasoning stays with a
model the user chooses, and Mini/Plus/Max only understand and route.

## Optional download rules

- Installer stays small; Mini always works with no download.
- Larger tiers download only after the user taps Download on first
  run or in Settings — never silently.
- A tier is downloadable only when a real release manifest exists:
  HTTPS URL, exact byte size, SHA-256. No invented URLs.
- Downloads land as `.part`, are checksum-verified, then renamed
  atomically into `models/` under the app's user-data folder.
- Limit: 1.1 GB maximum, matching Zain's ~1 GB approval.
- Any failure — offline, corrupt file, checksum mismatch — leaves
  bundled Mini working. The user can delete a downloaded tier and
  reclaim the space.
- No user data, API keys or logins are sent anywhere by a model
  download; it is a one-way file fetch.
