# XNLI (facebook/xnli) — Licence Audit + Eval-Only Record (2026-12-16)

Zain's decision (2026-12-16): **keep XNLI for Urdu/English eval only; do not train on it.**
Not legal advice — engineering risk assessment, same standard as
`browser-agent-dataset-audit-2026-12-15.md` (Kelik judged as commercial use:
training / few-shot / commercial eval judged separately).

## What it is

- Cross-lingual NLI: premise/hypothesis pairs, 3 labels
  (entailment / neutral / contradiction), 15 languages including Urdu (`ur`)
  and English (`en`). Upstream: 5,000 test + 2,500 dev pairs per language,
  112,500 annotated pairs total.
- Zain's link: https://huggingface.co/datasets/facebook/xnli
- Upstream repo: https://github.com/facebookresearch/XNLI (archived, main @ 9624695)
- Paper: Conneau et al. 2018, "XNLI: Evaluating Cross-lingual Sentence
  Representations", EMNLP 2018 (arXiv:1809.05053).
- HF splits (card, checked 2026-12-16): per language validation 2,490 /
  test 5,010; the HF "train" split (392,702) is machine-translated MNLI
  (XNLI-MT) — **never use it; that would be training data.**

## Licence — exact, primary sources (checked 2026-12-16)

1. **Upstream LICENSE file** (`facebookresearch/XNLI`, path `LICENSE`, read via
   GitHub connector 2026-12-16): full text of
   **"Attribution-NonCommercial 4.0 International"** —
   "Creative Commons Attribution-NonCommercial 4.0 International Public License".
   So the corpus grant is **CC BY-NC 4.0**.
2. **Upstream README** licence section, verbatim: "XNLI is licensed under the
   license found in the LICENSE file. See details in the XNLI paper."
   README also calls XNLI "an evaluation corpus".
3. **HF card `facebook/xnli`** gives no licence grant of its own: its
   "Licensing Information" section says "More Information Needed"
   (checked 2026-12-16). The HF loader code being Apache-2.0 does not clear
   the content (code licence ≠ content licence, per the 2026-12-15 audit rule).
4. Paper note: most premise sentences come from OANC under permissive terms and
   Fiction-genre text is public domain in the US — but the corpus as released
   (translations + labels) is under the CC BY-NC 4.0 LICENSE above. The NC
   terms govern our use; do not cherry-pick the permissive parts.

## Verdict for Kelik (commercial, Zee Developers)

| Use | Verdict |
|---|---|
| Training Kelik Mini / any shipped model | **BLOCKED** — NC + Zain's eval-only rule |
| Few-shot examples in a commercial prompt | **BLOCKED** — NC |
| Commercial eval (tuning/shipping decisions for Kelik) | **BLOCKED under the strict audit rule** — NC means non-commercial purposes only; improving a commercial product is not that |
| Genuinely non-commercial research eval, results not used to train/tune/ship Kelik | Allowed under CC BY-NC 4.0 with attribution (cite Conneau et al. 2018) |
| Redistribution / committing data to the repo | **No** — never commit; cache dir is gitignored |

**Therefore the dataset was NOT downloaded or cached on 2026-12-16.**
"Download/cache if allowed" → not allowed for Kelik's commercial use, so
nothing was fetched. This record + the gated script are what we keep.

## What is kept

- This audit: `model/xnli-licence-audit-2026-12-16.md`
- Eval script: `scripts/eval-xnli-ur-en.py`
  - Default run: refuses (exit 2) with the licence reason. No download.
  - `--self-test`: scorer check on synthetic toy rows (no XNLI content). Passes.
  - `--i-confirm-noncommercial-research`: only then downloads XNLI 1.0 zip
    (17 MB, upstream link) into `model/external-data/xnli-cache/`
    (already covered by `.gitignore`: `model/external-data/`), scores
    Urdu/English dev or test accuracy + confusion from a predictions file
    or a majority baseline. Eval only — the script has no training path.
- No XNLI rows in any training file; nothing trained.

## Fit note

XNLI measures sentence-understanding (entailment), not browser commands.
Its only Kelik value is an Urdu/English comprehension sanity signal.
Kelik Mini is an intent model, not an NLI classifier, so even a research
run needs an external predictor's predictions file — Mini itself cannot
produce entailment labels. Do not quote XNLI numbers as Kelik capability.
