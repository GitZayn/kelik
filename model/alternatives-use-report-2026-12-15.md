# Licence-clean alternatives use report — 2026-12-15

Audit: `model/browser-agent-dataset-alternatives-2026-12-15.md`.
Quality gate (Zain): "Data acha ho fazool na ho".

## Derived rows built
`model/alternatives-derived-2026-12-15.jsonl` — 12,482 rows
(`scripts/build-alternatives-derived.py`):
- AgentNet/OpenCUA browser tasks: 11,806 rows (of 22,532 tasks;
  11,807 with websites, 1 empty instruction dropped). MIT incl.
  dataset, pinned HF revision d76ee50a63fad81cfdbe576416757d7c2091ed50.
  Meta labels only — no screenshots/observations saved. 495 PII
  masks in instructions. Action-frequency/step counts kept.
- WebVoyager: 643 own tasks, Apache-2.0. GAIA file excluded
  (verified 0 GAIA rows).
- AssistantBench dev: 33 few-shot seed rows, Apache-2.0, pinned
  revision 482cbbc0400f6d048438c4021727f21a10cbff49. Test file
  never downloaded.
- Never trained/touched: Online-Mind2Web, AssistantBench test,
  OSWorld, WebClick, UI-Vision.
- Attribution in `docs/DATASETS.md` and on every derived row.
- Held-out: hash split task_id %5==4 (AgentNet/WebVoyager), never
  in training dose.

Label caveat: browser_action is derived from instruction leading
verb (search default for task phrasing), not human step labels;
AgentNet step action_frequency is kept separately. Search-heavy:
AgentNet train search 6,868 / goto 1,779 / click 569 / type 209.

## Measure (5 seeds, action-head candidate, not shipped weights)
Arms: A = own 868 + Mind2Web capped 300. B = A + alternatives
capped dose 633 (AgentNet 400, WebVoyager 200, AssistantBench 33).

| held-out | A without | B with | delta |
|---|---|---|---|
| synthetic overall n=149 | 85.2% | 85.1% | -0.1pp |
| Mind2Web held-out n=749 | 99.1% | 91.4% | -7.7pp |
| AgentNet held-out n=600 | 4.4% | 66.9% | +62.5pp |
| WebVoyager held-out n=129 | 1.4% | 94.7% | +93.3pp |
| dev-seen n=17 DEBUG only | 72.9% | 76.5% | +3.6pp |

Chrome traps 0/13 both arms. Smaller dose 303 sensitivity:
synthetic 83.6%, Mind2Web 94.9%, AgentNet 64.9%, WebVoyager
93.2% — still regresses synthetic/Mind2Web.

Interpretation: alternatives teach real task-phrasing→search/goto
(AgentNet/WebVoyager held-out were near-zero before), but the
search-heavy dose dilutes click/type and regresses Mind2Web
action-choice. AgentNet/WebVoyager gains are partly label-format
learning (search-default labels), not real-world accuracy.

## Ship decision: HELD — not shipped
Predeclared rule (better synthetic + alternatives held-out, no
trap regression) failed on synthetic and Mind2Web regression.
Shipped Mini weights/metrics/version untouched. Derived data and
few-shot seed remain available for integration lane with a
rebalanced dose (e.g. search cap much lower, click/type upweight)
and full Mini gate. AssistantBench dev-33 kept as few-shot seed.

## Release gate unchanged
Final release still held until app step-by-step + image reading +
voice-only call (no own-voice echo) verified in real Kelik app,
screenshot after every test, recording only when perfect.
