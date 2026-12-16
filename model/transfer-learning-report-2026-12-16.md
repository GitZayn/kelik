# Kelik transfer learning (cross-domain) — 2026-12-16

Leave-one-domain-out: the target field is completely held out of pretraining. Fine-tune on only 5 or 20 examples per intent; baseline trains from random weights on the identical examples. Test rows never train in any arm.

| New domain | Examples/intent | From scratch | Transfer | Transfer + Zain datasets |
|---|---:|---:|---:|---:|
| website | 5 | 66.8% | 65.0% | 67.8% |
| website | 20 | 89.7% | 89.7% | 91.7% |
| browser_pc | 5 | 51.0% | 46.5% | 47.4% |
| browser_pc | 20 | 74.0% | 72.2% | 71.8% |
| conversation | 5 | 52.5% | 58.6% | 57.5% |
| conversation | 20 | 70.2% | 74.4% | 69.5% |

Zero-shot (no target examples at all): website 0.0%, browser_pc 0.0%, conversation 0.0% — transfer needs a few examples of the new field; it does not magically know an unseen field.

Intent classification only. Measured result is mixed: transfer helps where the new field shares language with source fields and can hurt (negative transfer) where it does not — same-template few-shot from scratch is already strong. It does not add world knowledge and shipped weights are unchanged until a candidate beats them through the retrain_central gate.

Zain auxiliary source rows: 3096 (browser tasks, business-app prompts, UK design briefs; nearest-intent labels, pretrain only). Shipped Mini weights unchanged — candidate gate applies (model/retrain_central.py).
