# Dataset audit — 2026-12-17 (Zain: "Karo")

## 1. ccore/CCORE-Web-Designs — CLEAN, prepared
- Licence: **MIT** (HF cardData `license: mit`, API verified 2026-12-17). Commercial training, few-shot and eval all allowed with attribution.
- Content: 3,500 English design briefs + complete React HTML, 40 domains, 29 layout families (website 2,167 / informational 724 / presentation 609).
- Downloaded: `ccore-web-designs/train.parquet` (66 MB, raw kept, never delete).
- Converted: brief + format/domain/layout/concept + HTML size + top colours (full HTML stays in parquet).
  - `ccore-web-designs/kelik-design-train.jsonl` 3,150 · `kelik-design-test.jsonl` 350 (seed 20261217, deduped by brief hash, 0 dupes)
  - `ccore-web-designs/design-priors.json` layout/domain/format priors
- Kelik gain: design-brief → layout-family priors and few-shot examples for website generation; test split for design benchmark. No model shipped; benchmark gate before any use in shipped weights.

## 2. harness-hub/UltraTerminal — CONDITIONAL, filtered subset prepared
- Licence: **no single licence** (HF `license: other`). Per-task `source_license`: coding MIT/BSD/Apache, knowledge CC-BY-4.0/MIT/CC-BY-SA-4.0, hard Apache-2.0 (1,747) / ODC-By-1.0 (486) / MIT (93). Aggregation grants no extra rights; vendored repos keep upstream licences; smoldataenvs Kaggle inputs stay under Kaggle terms.
- Usage flags are binding for us: `coding_baseline` = `quarantine_only`, `training_admissible=false`; `dev_panel_100` = `held_out_eval`; only dual-qualified hard tasks are `training_admissible=true`; 1,166 hard tasks still pending (null).
- Downloaded catalog only (hard/coding/knowledge_work jsonl, 23 MB), NOT task bundles/tests/solutions (tests+solutions must stay out of training data per card).
- Filter applied: training_admissible=true AND licence in {MIT, Apache-2.0, BSD-2/3, CC-BY-4.0, ODC-By-1.0} AND pool != smoldataenvs (Kaggle terms).
  - Of 3,923 catalog rows read: kept **913** (train 821 / test 92), excluded 1,114 quarantine/held-out, 1,892 not-admissible/pending, 4 Kaggle.
  - Pools kept: mimo_cyber 251, mimo_code 249, tmax_13k 146, termgrade 144, frontier_synth 84, mimo_terminal 29, seta_env 6, traj2envs_rl 4.
  - `ultraterminal/kelik-coding-tasks-train.jsonl`, `kelik-coding-tasks-test.jsonl`, `filter-report.json`
- Commercial training: allowed for kept rows under their licences with attribution/notices. Few-shot/eval: same rows only; quarantine rows must not be trained on (eval use only if we respect held-out purpose — not used). CC-BY-SA rows excluded entirely.
- Kelik gain: 913 verified terminal/coding task instructions as agent test/train rows (instruction + task_url + docker image ref). Running them needs Harbor/Docker sandboxes — next step, not done. No model shipped.

## 3. LumineResearch/Lumine2-data — glance only, NOT downloaded
- 8,788 h gameplay, 134 commercial games, 41 TB. Licence CC BY 4.0 for LumineResearch materials only; game footage belongs to publishers, EULA applies, no rights granted to game assets. Intended for research; not for cheating/ToS-breaking automation.
- Verdict: not usable for shipped commercial Kelik training (publisher footage), far too large. Possible future research reference for game-agent imitation only. Nothing downloaded.

## Attribution
- CCORE Web Designs by ccore (MIT) — https://huggingface.co/datasets/ccore/CCORE-Web-Designs
- UltraTerminal by harness-hub, per-task licences as above — https://huggingface.co/datasets/harness-hub/UltraTerminal
