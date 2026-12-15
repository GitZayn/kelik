# Mind2Web use report — 2026-12-15 (English-first)

Zain decision: use Mind2Web ("karo istamal mind2web"), within the
audit guardrails in `model/browser-agent-dataset-audit-2026-12-15.md`.
Zain also clarified: **English is the primary world-product language;
Roman Urdu is a bonus, never a blocker or gate. Mind2Web's English
derived data is the main external signal.** This report is therefore
English-first, with Urdu numbers labelled bonus.

**Verdict:** the with-Mind2Web candidate is better on the English
primary measure and on synthetic overall, with no chrome-trap
regression. It is **eligible for the full shipped-Mini gate** in the
integration lane. Nothing was shipped or replaced in this lane:
shipped Mini weights/metrics/version files are untouched, and lawyer
review is still open (below).

## Attribution

- Mind2Web — OSU NLP Group.
  Dataset card: https://huggingface.co/datasets/osunlp/Mind2Web
- Licence: CC-BY-4.0. "This work is licensed under a Creative Commons Attribution 4.0 International License."
- Attribution added in `docs/DATASETS.md` (Mind2Web entry + "Mind2Web
  derived use" section) and `docs/KELIK-MINI.md` (Credits section),
  and carried on every derived row.
- **Lawyer review still open** before any commercial or Play Store
  release, especially because the upstream card also carries a
  "released solely for research purposes" disclaimer. This report is
  not a legal clearance and makes no legal claim.

## Guardrails applied

- **Train split only:** 1,009 tasks streamed via the Hugging Face
  datasets-server rows API (`osunlp/Mind2Web`, config `default`,
  split `train`; the splits endpoint exposes only `train`).
  Test splits were not downloaded, are eval-only forever, and are
  never trained on. The split is hard-coded in the build script.
- **Derived labels only:** instruction + action type
  (CLICK/TYPE/SELECT) + target element name/role pattern →
  Mini action-choice/intent examples (`text`, `intent`,
  `browser_action`) and licence-clean few-shot patterns (`pattern`,
  e.g. `CLICK [button] <target>`, `TYPE [textbox] <target> <value>`,
  `SELECT [combobox] <target> <value>`).
- **No HTML/screenshots anywhere:** the rows payload contains HTML
  fields server-side; the script never accesses those keys, derives
  each page in memory and discards it. Verified in the output file:
  0 occurrences of `raw_html`/`cleaned_html`, HTML tags, node
  attributes (`backend_node_id`, `bounding_box`), emails or SSNs.
  No HTML was saved anywhere in the workspace.
- **Masking before any use:** personal-looking typed/selected values
  and personal details inside instructions masked (below).
- Pipeline: `scripts/build-mind2web-derived.py` (streaming, windowed
  submission; two earlier runs OOM-killed at ~575–680 tasks because
  completed payloads were retained — fixed and documented in code).
  It fails loudly if the network is blocked; it never invents rows.

## Derived data — rows and masking

Output: `model/mind2web-derived-2026-12-15.jsonl` (5.16 MB)

| measure | count |
|---|---|
| train tasks streamed | 1,009 |
| derived rows (actions) | 7,775 |
| unique (text, intent) | 4,631 |
| CLICK / TYPE / SELECT | 6,513 / 936 / 326 |
| empty target name (role only, e.g. `click the svg`) | 877 |
| **masked values** | **390** |
| masked instructions (name/email/phone/zip/address inside) | 106 tasks |

Masked by reason: personal-field 147, name-like 96, address 77,
digits 33, email 33, phone 3, contact-pattern 1. Masking is
deliberately conservative (e.g. a Titlecase typed query or a city
typed into an address field is masked); the action-choice signal
survives. Top roles: button 1,974, link 1,479, textbox 751,
span 635, div 438, combobox 367. Top few-shot patterns:
`CLICK [button] <target>` 1,969; `CLICK [link] <target>` 1,478;
`TYPE [textbox] <target> <value>` 597;
`SELECT [combobox] <target> <value>` 227;
`CLICK [checkbox] <target>` 182. Patterns were **not** inserted into
any shipped/commercial prompt in this lane; they are available in
the derived file for the integration lane.

Finding: the shipped Mini trainer already used a 500-row Mind2Web
action sample via the `tasksource/mind2web-dom` repack
(`model/external-data/mind2web-action-sample.json`, capped 380 in
training), with no recorded split provenance. `docs/DATASETS.md` now
marks that sample superseded by this train-only derived build; the
integration lane should replace it in the trainer rather than stack
both.

## Evaluation — English first

Candidate: browser-intent Mini candidate (Mini architecture family:
word+bigram+char-trigram embeddings → mean pool → tanh → softmax,
action head only; **not** the shipped 35-intent weights).
Base arm: Kelik's own browser-intent train (868 rows). Mind2Web arm:
base + capped balanced dose of 300 unique derived texts
(150 click incl. SELECT, 150 type) from derived tasks with
`task_index % 5 != 4` (808 tasks). Full-dose arm (all 3,882 unique
derived texts from the same training tasks) is sensitivity only.
5 seeds per arm; Wilson 95% CIs are seed-pooled (seeds are not
independent user samples). Reproduce:
`python3 scripts/eval-mind2web-derived.py`

### 1. PRIMARY — English held-out derived tasks (n=749 unique texts, 201 unseen tasks)

| arm | mean action acc | per-seed correct | CI95 (seed-pooled) |
|---|---|---|---|
| without Mind2Web | 91.5% | 717, 666, 676, 686, 680 | 90.5–92.3% |
| **with Mind2Web (capped 300)** | **99.1% (+7.6pp)** | 743, 742, 742, 741, 742 | 98.7–99.3% |
| with Mind2Web (full, sensitivity) | 100.0% (+8.5pp) | 749 ×5 | 99.9–100% |

Honest caveat: derived texts start with the action verb
("click the …", "type … in …"), so click/type separation is partly
format learning — the base already scores 91.5% here. This measures
English action-choice pattern learning on unseen tasks, not real
user command understanding. The gain is real but must not be quoted
as a real-world accuracy.

### 2. Synthetic browser-intent test

English subset first (n=17; search/goto/none only — it contains **no
English click/type rows**, so it cannot measure the Mind2Web signal
directly; small-n, treat as directional):

| arm | English subset | overall (n=149) | chrome traps wrong |
|---|---|---|---|
| without Mind2Web | 94.1% (16/17 per seed) | 84.0% (118–136/seed) | 0/13 |
| **with Mind2Web (capped)** | **98.8% (+4.7pp)** | **85.2% (+1.2pp)** (126–128/seed) | 0/13 |
| with Mind2Web (full) | 100% (+5.9pp) | 87.0% (+2.9pp) | 0/13 (1 trap in 1 seed on dev-seen) |

Note the capped arm is also far more seed-stable overall
(126–128 vs base 118–136). Overall click/type subset (n=36, mostly
Roman Urdu): base 96.1% → capped 92.2% — no click/type gain is
claimed on synthetic commands. Keyword-router reference from the
baseline report: 58.4% synthetic.

### 3. BONUS — Roman Urdu/Urdu/mixed subset (n=132, labelled bonus, never a gate)

Base 82.7% → capped 83.5% (+0.7pp) → full 85.3% (+2.6pp).
English derived data does not hurt the Urdu bonus; Urdu numbers do
not block anything.

### 4. Dev-seen (n=17, Zain's commands — DEBUGGING ONLY)

Base 76.5% (13/17) → capped 72.9% (12–13/17) → full 77.6%.
Seen by the trainer, n=17, CI roughly ±18pp: a debugging signal
only, never a ship basis. Keyword reference: 58.8% (10/17).

## Ship decision

- **Better on the English primary measure, no trap regression** →
  eligible for integration. **Not shipped here:** this lane avoided
  version files by design, the candidate is an action-head model,
  and lawyer review is open.
- Integration lane next step: wire the derived data into the full
  Mini trainer **replacing** the old tasksource sample (test capped
  300 vs full dose there — full won every measure here but click/type
  volume may skew the 35-intent model), retrain a candidate, and
  ship only if it beats the shipped model on external held-out with
  no regression, per the standing Mini gate. Keep the
  `task_index % 5 == 4` held-out slice out of training until that
  gate has been measured.
- Urdu is bonus only in that gate too: English numbers decide.

## Files

- `model/mind2web-derived-2026-12-15.jsonl` — derived labels only
- `model/mind2web-use-report-2026-12-15.md` — this report
- `scripts/build-mind2web-derived.py` — streaming derived extraction
- `scripts/eval-mind2web-derived.py` — English-first A/B evaluation
- `docs/DATASETS.md`, `docs/KELIK-MINI.md` — CC BY 4.0 attribution
- Untouched: shipped Mini weights/metrics, version files, Studio,
  desktop scope, cloud, Thursday training script.
