# Alternatives dose rebalance — 2026-12-15 (Zain accepted trade-off)

Zain: Mind2Web 99→91 acceptable, benefit big, improved overall.
Goal: recover click/type if possible, ship candidate into the
3.20.52 tree if overall held-out better. No final release until
the app gate passes (step-by-step + image + voice-only call).

Method: `scripts/eval-alternatives-rebalanced.py`, 5 seeds, same
held-out sets as before; held-out rows never train; dev-seen is
debug only. Overall = macro mean of synthetic / Mind2Web /
AgentNet / WebVoyager held-out.

| arm | synthetic n=149 | Mind2Web n=749 | AgentNet n=600 | WebVoyager n=129 | click/type synth n=36 | overall macro |
|---|---|---|---|---|---|---|
| A without alternatives | 85.2% | 99.1% | 4.4% | 1.4% | 92.2% | 47.5% |
| B previous dose | 85.1% | 91.4% | 66.9% | 94.7% | 93.3% | 84.5% |
| C search-capped + extra Mind | 85.6% | 96.8% | 50.3% | 89.3% | 94.4% | 80.5% |
| F intermediate | 84.7% | 95.2% | 57.4% | 93.2% | 92.8% | 82.6% |
| **G B + extra Mind click/type** | **86.2%** | **94.8%** | **66.7%** | **94.1%** | **96.7%** | **85.4%** |

D/E arms were not completed (eval timeout); C/F show stronger
search caps recover Mind2Web further but lose more AgentNet than
they gain, so D/E were not needed to choose.

## Winner G — honest dips included
Dose: AgentNet search150 goto100 click80 type50 play/scroll20,
WebVoyager 200, AssistantBench dev 33, Mind2Web click300 type300
(capped 300 + extra unique 300), on base own 868.
- vs A: synthetic +1.0pp, AgentNet +62.3pp, WebVoyager +92.7pp,
  click/type +4.5pp; **Mind2Web −4.3pp (99.1→94.8)** — the dip
  Zain accepted, partly recovered from B's 91.4%.
- vs B: overall macro +0.9pp, Mind2Web +3.4pp, synthetic +1.1pp,
  click/type +3.4pp; AgentNet −0.2pp, WebVoyager −0.6pp.
- Chrome traps 0/13 synthetic in every arm. Dev-seen debug only:
  G 75.3% (one seed 1/3 trap wrong; n=17, not a ship basis).
- Label caveat stands: AgentNet/WebVoyager gains are partly
  label-format learning (search-default derived labels), not
  proven real-world accuracy. Real measure = Zain PC live tasks.

## Shipped into 3.20.52 tree (not released)
- `model/train_kelik_mini.py`: `browser_action_rows()` dose G,
  mapped search→search_web, goto→open_website, click/scroll→
  mouse_control, type→keyboard_type, play→play_music; verified
  1,233 rows (mouse 382, search 380, keyboard 350, website 103,
  music 18). Derived files stay local (Mind2Web redistribution
  guardrail); loader no-ops if files absent.
- Shipped Mini weights/version (6.6.0) NOT yet regenerated: full
  retrain + weights promotion belongs to the 3.20.52 release lane
  after the app gate. No version claim made here.
- Final release still held: app step-by-step, image reading and
  voice-only call (no own-voice echo) verified in real Kelik app,
  screenshot after every test, recording only when perfect.
