# Kelik Browser Agent — Dataset Licence + Fit Audit (2026-12-15)

Research only. No training data was downloaded and nothing was trained.

**Not legal advice.** This audit is an engineering risk assessment, not a
lawyer's opinion. Every legal reading in it — for example that a "research
purposes" disclaimer does or does not cancel a CC BY grant, or what a metadata
licence field covers in a composite dataset — is an interpretation, not a
settled point. Before any commercial or Play Store release, and especially
before any use of Mind2Web, get a lawyer to review. Nothing here substitutes
for that.

**Uniform rule (strict version, applied to every row alike, 2026-12-15 after
Zain's double-standard challenge):** if there is no primary data grant covering
the actual content, that content is **BLOCKED for training, few-shot, AND
eval use — internal or not, shipped or not.** A code licence alone does not
clear content. "We only run it internally" is not an exception. The benefit
of every external dataset here is low (Kelik's own 30 live tasks and own
Roman Urdu data/logs are primary), so the strict reading costs little and is
the one applied. The only environment that clears this bar is one whose
content is synthetic/our own under a real grant (MiniWoB++, below).

**Proof standard:** every row carries the primary source link (official
dataset card / repo / LICENSE file — not an org page, not a mirror), the exact
licence line or metadata value quoted verbatim, who grants it and what it
covers, and the date checked. HF licence metadata (card YAML front-matter /
API `cardData`) was rechecked directly on 2026-12-15, because a licence can
live in metadata and not in README text (see metadata recheck section).
Kelik is free for users but source-available under Zee Developers (a
business), so every dataset is judged as **commercial use**, separately for:
(a) training, (b) few-shot examples inside a commercial prompt,
(c) commercial test/evaluation.

## Kelik architecture reminder (why "fit" is judged this way)

- Kelik Mini is a small intent/slot model, not an LLM. It can learn intent and
  action-choice patterns from text examples; it cannot learn screenshot grounding.
- Kelik's brain is an online model we cannot fine-tune (no LoRA route).
- Route is prompt + fixed tools (`goto/click/type/scroll/ask_user/done/fail`),
  deterministic harness, and Kelik's own masked logs
  `{instruction, page_snapshot, action, result, success}` as the prime training data.
- No external dataset teaches Roman Urdu commands. Mind2Web is English; at
  best it offers a few action-choice patterns. That benefit is **not proven
  greater than its risk** (attribution duty, "research purposes" disclaimer,
  labels derived from third-party HTML), so the decision is: **do not use
  Mind2Web now** (see below).
- Mind2Web is also at best a second, weaker signal: static snapshots, and the
  online model may already have seen this public dataset. The real measure is
  Kelik's own 30 live tasks. No external number substitutes for that table.

## Metadata recheck (2026-12-15, HF API `cardData` + raw README front-matter)

Zain's point was correct to raise: "no line found" is the easiest claim to get
wrong, because HF licences often sit in card YAML metadata, not README text.
Rechecked with own eyes via `https://huggingface.co/api/datasets/<id>` and the
raw README front-matter, 2026-12-15:

- **ShowUI-web** (`showlab/ShowUI-web`): API `cardData` contains only
  `dataset_info` and `configs` — **no `license` field**; `tags` contain no
  `license:` entry. Raw README front-matter is `dataset_info:` + `configs:`
  only. **No licence in metadata or text. BLOCKED stands, now on stronger
  evidence.**
- **ShowUI-desktop** (`showlab/ShowUI-desktop`): same — `cardData` is
  `dataset_info` + `configs`, no `license` field, no `license:` tag; raw
  front-matter likewise. **BLOCKED stands, stronger evidence.**
- **OS-Atlas data** (`OS-Copilot/OS-Atlas-data`): metadata **does** declare a
  licence — API `cardData`: `{"license":"apache-2.0","viewer":false}`, tags
  include `"license:apache-2.0"`, raw README front-matter line 2:
  `license: apache-2.0`. **The earlier "no licence line in the official card"
  claim was wrong and is withdrawn** — it came from reading rendered text,
  exactly the failure Zain flagged. Verdict reasoning changes (see table):
  a declared grant exists, but the dataset is a composite of upstream
  screenshots/content (AMEX, UIBert/RICO, Widget Captioning, RICOSCA,
  AndroidWorld, SeeClick-web/Common Crawl, FineWeb-crawled, desktop crawls)
  whose owners did not make that grant; per-source terms remain unverified.
  Under the uniform rule, OS-Copilot's metadata field does not clear
  third-party content it does not own. **Still BLOCKED, now for scope, not
  absence.**
- **Mind2Web** (`osunlp/Mind2Web`): re-matched. API `cardData`:
  `{"license":"cc-by-4.0","language":["en"],...}`, tags include
  `"license:cc-by-4.0"`; raw front-matter line 2: `license: cc-by-4.0`;
  card text line: "This work is licensed under a Creative Commons Attribution
  4.0 International License." **Quoted line confirmed verbatim.**
- **WebLINX** (`McGill-NLP/WebLINX-full`): re-matched. API `cardData` has
  **no `license` field** (language/size/configs/tags only) — the grant lives
  in README text, raw README "License and Terms of Use" section: "License:
  The Dataset is made available under the terms of the Creative Commons
  Attribution-NonCommercial-ShareAlike 4.0 International License (CC BY-NC-SA
  4.0)." **Quoted line confirmed verbatim** (audit table previously dropped
  the leading "License: The"; corrected).

## Proof table — checked 2026-12-15

| Dataset | Primary source (checked 2026-12-15) | Exact licence line / metadata value (verbatim) | Grantor / scope | Train | Few-shot in commercial prompt | Commercial test/eval | Verdict |
|---|---|---|---|---|---|---|---|
| Mind2Web | https://huggingface.co/datasets/osunlp/Mind2Web | YAML/API: `license: cc-by-4.0`; text: "This work is licensed under a Creative Commons Attribution 4.0 International License." | OSU NLP Group; covers rights they hold — annotations/tasks/actions. Does **not** clear third-party site HTML | **No — decision** | **No — decision** | **No — decision** | **DO NOT USE NOW** (was USE-DERIVED-ONLY) |
| Multimodal-Mind2Web | https://huggingface.co/datasets/osunlp/Multimodal-Mind2Web/raw/main/README.md | "license: openrail" (card front-matter); SeeAct repo: "The data under this repo is licensed under an OPEN RAIL-D License." | OSU NLP Group; OpenRAIL use restrictions flow downstream; screenshots are third-party site content | No | No | No (commercial) | **BLOCKED** for Kelik |
| WebLINX | https://huggingface.co/datasets/McGill-NLP/WebLINX-full | "License: The Dataset is made available under the terms of the Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License (CC BY-NC-SA 4.0)." (README text; no YAML license field) | McGill NLP; NonCommercial + ShareAlike; card warns of third-party-derived data | No | No | No | **BLOCKED** — all three uses |
| ScreenSpot | https://github.com/njucckevin/SeeClick | Repo code: "License: Apache License 2.0 (Apache-2.0)"; README License section: "This project incorporates specific datasets and checkpoints governed by their original licenses." | NJU/Shanghai AI Lab; Apache covers repo code. **No primary line grants the ScreenSpot data itself**; mirror cards are not primary | No | No | No | **BLOCKED/unverified** |
| OS-Atlas data | https://huggingface.co/datasets/OS-Copilot/OS-Atlas-data | YAML/API metadata: `license: apache-2.0` (found on recheck; earlier absence claim withdrawn) | OS-Copilot declares Apache-2.0, but content is a composite of 8 upstream sources + crawled screenshots; those owners made no such grant, per-source terms unverified | No | No | No | **BLOCKED** (scope, was BLOCKED/unverified-absence) |
| ShowUI data (web/desktop) | https://huggingface.co/datasets/showlab/ShowUI-web and https://huggingface.co/datasets/showlab/ShowUI-desktop | **No licence in metadata or text**: API `cardData` = `dataset_info`+`configs` only, no `license` field, no `license:` tag (rechecked 2026-12-15) | Show Lab; code/model licences do not cover the data; mirror cards cannot grant rights | No | No | No | **BLOCKED/unverified** (stronger evidence) |
| MiniWoB++ | https://github.com/Farama-Foundation/miniwob-plusplus | "License: MIT License (MIT)" (repo details; `LICENSE` file in root) | Farama Foundation; **synthetic task pages + code** — content is the grantor's own, no third-party catalogue/sites | Own trajectories: yes | Yes, with MIT notice | Yes | **USE** (environment + own logs) |
| WebShop | https://github.com/princeton-nlp/webshop | "License: MIT License (MIT)"; README License section: "Check `LICENSE.md`" | Princeton NLP; MIT covers code. Product catalogue (1.18M real products) is third-party content, **no separate data grant** — same state ScreenSpot/ShowUI were blocked for | No | No | **No** (running the env uses the catalogue) | **BLOCKED** (was EVAL-ONLY) |
| WebArena | https://github.com/web-arena-x/webarena | "License: Apache License 2.0 (Apache-2.0)" (`LICENSE` file in root) | web-arena-x / CMU authors; code + task configs. Self-hosted site contents (shopping, forum, GitLab, CMS, maps, Wikipedia) keep their own terms, **no content grant** | No | No | **No** (eval runs on that content) | **BLOCKED** (was EVAL-ONLY) |
| VisualWebArena | https://github.com/web-arena-x/visualwebarena | "License: MIT License (MIT)" (`LICENSE` file in root) | web-arena-x authors; code + tasks; site contents (Classifieds, Shopping, Reddit) keep their own terms, **no content grant** | No | No | **No** | **BLOCKED** (was EVAL-ONLY) |
| BrowserGym | https://raw.githubusercontent.com/ServiceNow/BrowserGym/main/LICENSE | "Copyright 2024 ServiceNow" / "Licensed under the Apache License, Version 2.0 (the \"License\");" | ServiceNow; framework code only — **each bundled benchmark keeps its own licence** and must pass the uniform rule itself | Framework: n/a | Framework: n/a | Only benchmarks that pass: **MiniWoB++ in; WebLINX, WebShop, WebArena, VisualWebArena out** | **USE** framework, tightened gate |

## Mind2Web decision — DO NOT USE NOW (downgraded from USE-DERIVED-ONLY)

Licence facts (re-matched 2026-12-15): YAML `license: cc-by-4.0`; card text
"This work is licensed under a Creative Commons Attribution 4.0 International
License."; disclaimer "This dataset was collected and released solely for
research purposes…"; repo instruction "Please DO NOT redistribute the
unzipped data files online."; each action carries `raw_html`/`cleaned_html`
from 137 real websites.

Why not now, even derived-only:

1. **Benefit is small and unproven.** Mind2Web is English. It teaches no
   Roman Urdu, none of Zain's sites, none of Kelik's tool set. For Mini the
   gain is at most a few English action-choice patterns; for the online brain
   it is a static, possibly-already-seen snapshot set. Nobody has shown this
   gain exceeds the cost.
2. **Risk is not zero.** Attribution duty; the "research purposes" disclaimer
   (whether it limits the CC BY grant is a legal interpretation, not settled
   — see disclaimer at top); labels derived from third-party HTML whose
   owners granted nothing; do-not-redistribute instruction.
3. **Own data first.** Kelik's own Roman Urdu/Urdu labeled data and masked
   logs are the primary route. Revisit Mind2Web only when **both** hold:
   (a) own data has plateaued and a measured gap remains that Mind2Web
   plausibly fills, and (b) a lawyer has reviewed the use. Until then: no
   download, no derived labels, no few-shot, no test use.

If that day comes, the earlier scope limits still apply: annotations/action
labels only, train split only, attribution, masked typed values, no raw HTML
in any prompt, no redistribution, test splits never trained on.

## Few-shot and test use — uniform rule, no internal-eval exception

- **NonCommercial means all three uses.** CC BY-NC-SA 4.0 defines
  NonCommercial as "not primarily intended for or directed towards commercial
  advantage or monetary compensation" and grants rights "for NonCommercial
  purposes only" (https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode,
  checked 2026-12-15). WebLINX in a commercial prompt or commercial scoring
  is commercial use. **Blocked** — including through BrowserGym.
- **No grant means no eval either.** This is the correction Zain forced:
  ScreenSpot/OS-Atlas/ShowUI were blocked for lack of a primary data grant
  while WebShop's catalogue and WebArena/VisualWebArena site content sat in
  the same no-grant state labelled "EVAL-ONLY, chalega". That was a double
  standard. Under the strict uniform rule all of them are BLOCKED for
  training, few-shot, and eval, internal or not. A code licence (MIT/Apache)
  does not clear content the code merely serves.
- The one clear environment is **MiniWoB++**: synthetic task pages that are
  the grantor's own content under MIT. Trajectories Kelik generates there are
  Kelik's own logs. If WebShop/WebArena-style environments are ever wanted,
  the route is rebuilding them with our own/MIT content — that would be a
  different artifact needing its own check, not a loophole in this one.
- Benchmark tasks are never few-shot material even where a licence would
  allow it: contamination would fake the baseline.

## Per-dataset notes

### Mind2Web — DO NOT USE NOW (was USE-DERIVED-ONLY)
See decision section. Licence re-matched in metadata and text; decision is
benefit-vs-risk, not a claim that derived labels are clearly unlawful.
Revisit only on plateau + lawyer review.

### Multimodal-Mind2Web — BLOCKED for Kelik
Card front-matter `license: openrail`; SeeAct repo data = OPEN RAIL-D.
Downstream obligations unclarified for a source-available product, every row
carries a third-party screenshot, same research-purposes disclaimer. Blocked
for commercial training, prompt, and test under the uniform rule.

### WebLINX — BLOCKED (all uses)
Exact line re-matched in raw README (table); no YAML licence field exists, the
README grant is the primary one. NC + ShareAlike, third-party-derived data
warning. Do not download. BrowserGym's WebLINX benchmark equally off-limits.

### ScreenSpot — BLOCKED/unverified
SeeClick repo Apache-2.0 covers code; its README punts datasets to "their
original licenses" without naming a ScreenSpot data grant. Mirror-card Apache
claims are not the rights holder. No primary grant = blocked all three uses.

### OS-Atlas data — BLOCKED (reason corrected)
Metadata declares `license: apache-2.0` (API `cardData` and YAML, rechecked
2026-12-15); the earlier "no licence line" claim was a text-fetch artefact
and is withdrawn. Still blocked: the content is a composite of upstream
datasets and crawled screenshots (AMEX, UIBert/RICO, Widget Captioning,
RICOSCA, AndroidWorld, SeeClick-web/Common Crawl, FineWeb-crawled, desktop
crawls). OS-Copilot cannot grant Apache rights in other owners' screenshots,
and per-source terms are unverified — the same scope problem as Mind2Web's
HTML, without Mind2Web's narrow derived-label path being worth it here
(screenshot grounding fits nothing Kelik trains). Blocked until each subset
we would touch is licence-checked individually.

### ShowUI data — BLOCKED/unverified (stronger evidence)
Metadata recheck confirms absence, not just text absence: both official
cards' API `cardData` and raw front-matter contain `dataset_info`/`configs`
and no `license` field or `license:` tag. Code/model licences do not inherit
to data; mirrors cannot grant rights. Blocked all commercial uses.

### MiniWoB++ — USE (environment)
MIT, Farama Foundation, 125 synthetic web tasks, programmatic reward, content
is grantor's own. Run Kelik's harness; generated trajectories are own logs,
trainable. Toy-simple: proves harness mechanics, not real-site competence.

### WebShop — BLOCKED (was EVAL-ONLY)
MIT code, but the 1.18M-product catalogue is third-party content with no data
grant. Running the simulated shop for eval *uses* that catalogue, so under
the uniform rule eval is blocked too, internal or not. (Kelik's ask_user
purchase rule is moot while blocked.)

### WebArena / VisualWebArena — BLOCKED (was EVAL-ONLY)
Apache-2.0 / MIT code and task configs; the self-hosted sites' content keeps
its own terms with no grant to us. Eval runs on that content, so blocked
under the same rule that blocked ScreenSpot/ShowUI. Heavy setup and weak
need made this an easy strict call.

### BrowserGym — USE framework, tightened gate
LICENSE verified verbatim. Apache-2.0 covers ServiceNow's framework code
only; each benchmark keeps its own licence and must pass the uniform rule.
Gate now: **MiniWoB++ in; WebLINX, WebShop, WebArena, VisualWebArena out;**
anything else checked before first run.

## What changed in this consistency fix (2026-12-15)

1. **Uniform strict rule stated and applied to all rows:** no primary data
   grant for the content = BLOCKED for training, few-shot, and eval,
   internal or not. Code licence ≠ content clearance.
2. **WebShop: EVAL-ONLY → BLOCKED.** Catalogue has no data grant; eval uses it.
3. **WebArena: EVAL-ONLY → BLOCKED.** Site content has no grant; eval uses it.
4. **VisualWebArena: EVAL-ONLY → BLOCKED.** Same.
5. **BrowserGym gate tightened:** only MiniWoB++ passes today.
6. **OS-Atlas metadata correction:** `license: apache-2.0` **is** declared in
   YAML/API metadata; earlier absence claim withdrawn. Verdict stays BLOCKED,
   reason changes from absence to composite-scope (upstream owners' content).
7. **ShowUI absence confirmed in metadata**, not just text: no `license`
   field in `cardData`/front-matter on either card. BLOCKED stands stronger.
8. **Mind2Web + WebLINX quoted lines re-matched** against API metadata and
   raw README; Mind2Web YAML `license: cc-by-4.0` confirmed, WebLINX grant
   confirmed in README text (no YAML field), quote corrected to include
   "License: The".
9. **Mind2Web: USE-DERIVED-ONLY → DO NOT USE NOW.** English, no Roman Urdu,
   benefit unproven vs attribution/disclaimer/third-party-label risk. Own
   Roman Urdu data + logs first; revisit only on plateau + lawyer review.
10. **Not-legal-advice disclaimer added** at top; legal readings flagged as
    interpretations; lawyer review required before commercial/Play Store
    release, especially any Mind2Web use.

## What this means for Kelik, starting today

1. **No external dataset is used now** — not Mind2Web, not anything else in
   this audit — for training, few-shot, or eval. The single exception is
   **MiniWoB++** as a synthetic MIT environment generating Kelik's own logs,
   optionally via BrowserGym's framework with the tightened gate.
2. **Blocked, do not download:** WebLINX, Multimodal-Mind2Web, ScreenSpot,
   OS-Atlas data, ShowUI data, WebShop catalogue, WebArena/VisualWebArena
   site content. Mind2Web: do not download either, by decision, until the
   plateau + lawyer conditions are met.
3. **Eval is Kelik's own:** the 30-task fixed live set (85% target, separate
   numbers for 3.20.50-as-is, after harness fix, after prompt change), plus
   MiniWoB++ for harness mechanics. No external eval number substitutes.
4. **Prime data remains Kelik's own** masked logs
   `{instruction, page_snapshot, action, result, success}` plus own labeled
   Roman Urdu/Urdu intent data.
5. No LoRA/fine-tune of the online brain is possible; Mini training route is
   own data/logs only for now, judged by the 30-task table before/after.
