#!/usr/bin/env python3
"""A/B: browser-intent Mini candidate with vs without Mind2Web-derived data.

Predeclared design (written before seeing results, 2026-12-15;
English-first revision same day per Zain: English is the primary
world-product language, Roman Urdu is a bonus, never a blocker/gate,
and Mind2Web English derived data is the main external signal):
- Candidate = small embedding classifier in the Kelik Mini architecture
  family (word+bigram+char-trigram embeddings -> mean pool -> tanh
  hidden -> softmax), action head only. It is NOT the shipped
  35-intent Mini weights; nothing here writes shipped weights,
  metrics or version files.
- Base arm: model/browser-intent-ur-2026-12-15.train.jsonl (868 rows,
  Kelik's own synthetic Roman Urdu/English/Urdu browser commands).
- Mind2Web arm: base + a capped, balanced dose of derived rows from
  model/mind2web-derived-2026-12-15.jsonl (train split only, derived
  labels only, masked values; see scripts/build-mind2web-derived.py).
  Dose cap: 300 unique texts (150 click incl. SELECT, 150 type),
  deterministic stratified pick, drawn only from derived tasks with
  task_index % 5 != 4. The cap keeps click/type from swamping the
  other seven actions (Mind2Web has only click/type/select); a
  full-dose sensitivity arm (all unique derived texts from the same
  training tasks) is reported separately.
- Evaluation, ENGLISH FIRST:
  1. PRIMARY: held-out English derived tasks (task_index % 5 == 4,
     never in any training arm), unique click/type texts. This is
     derived-format English action-choice on unseen Mind2Web train
     tasks, not real user commands — labelled as such.
  2. Synthetic browser-intent test overall (n=149) and its English
     subset (n=17; search/goto/none only — it contains no English
     click/type rows, so it cannot measure the Mind2Web signal).
  3. BONUS (labelled, never a gate): Roman Urdu/Urdu/mixed subset
     of the synthetic test (n=132).
  4. Dev-seen (n=17, Zain's commands, seen by trainer) is
     DEBUGGING ONLY, never a ship decision.
  Wilson 95% CIs reported. Chrome-mention trap errors counted.
  5 seeds per arm; per-seed and mean action accuracy reported
  (seed-pooled CI is labelled as such; seeds are not independent
  samples of users).
- Ship rule: a candidate ships only if it is better on the English
  primary measure without trap regression AND then passes the full
  shipped-Mini gate (full retrain + external held-out) in the
  integration lane. Urdu numbers never block shipping.
  This script alone never ships anything. Lawyer review of Mind2Web
  use is still open before commercial / Play Store release.

Usage: python3 scripts/eval-mind2web-derived.py [--json OUT]
"""

from __future__ import annotations

import argparse
import collections
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "model"))
from train_kelik_mini import tokenize  # noqa: E402  (same tokenizer as Mini)

EMBED, HIDDEN, EPOCHS, LR = 32, 64, 90, 0.05
SEEDS = [0, 1, 2, 3, 4]
DOSE_CLICK, DOSE_TYPE = 150, 150


def load_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def derived_dose(rows: list[dict]):
    """Split derived rows by task: held-out English eval tasks
    (task_index % 5 == 4) never train any arm. Returns
    (capped dose, full unique, held-out eval rows)."""
    unique: dict[str, str] = {}
    heldout_unique: dict[str, str] = {}
    for r in rows:
        if r.get("split") != "train":
            raise ValueError("derived row is not train split; refusing")
        if r["task_index"] % 5 == 4:
            heldout_unique.setdefault(r["text"], r["browser_action"])
        else:
            unique.setdefault(r["text"], r["browser_action"])
    # A text seen in training tasks must not leak into held-out eval.
    for text in list(heldout_unique):
        if text in unique:
            del heldout_unique[text]
    heldout = [{"text": t, "action": a, "lang": "english"}
               for t, a in sorted(heldout_unique.items())]
    by_action: dict[str, list[str]] = collections.defaultdict(list)
    for text, action in unique.items():
        by_action[action].append(text)
    for texts in by_action.values():
        # deterministic spread, independent of file order
        texts.sort(key=lambda t: hashlib.sha256(t.encode()).hexdigest())
    dose = ([(t, "click") for t in by_action["click"][:DOSE_CLICK]]
            + [(t, "type") for t in by_action["type"][:DOSE_TYPE]])
    full = [(t, a) for t, a in sorted(unique.items())]
    return dose, full, heldout


def train_predict(train: list[tuple[str, str]], actions: list[str],
                  seed: int, eval_sets: dict[str, list[dict]]) -> dict[str, list[str]]:
    rng = np.random.default_rng(seed)
    freq = collections.Counter()
    for text, _ in train:
        freq.update(set(tokenize(text)))
    vocab = sorted(t for t, c in freq.items()
                   if c >= (3 if "_" in t or "#" in t else 2))
    vindex = {t: i for i, t in enumerate(vocab)}
    aindex = {a: i for i, a in enumerate(actions)}

    def encode(rows: list[tuple[str, str]]):
        idx, seg, lens = [], [], []
        for n, (text, _) in enumerate(rows):
            e = [vindex[t] for t in tokenize(text) if t in vindex]
            idx += e
            seg += [n] * len(e)
            lens.append(max(1, len(e)))
        return (np.array(idx), np.array(seg), np.array(lens, float),
                np.array([aindex[a] for _, a in rows]))

    tri, trseg, trlen, y = encode(train)
    counts = np.bincount(trseg, minlength=len(train))
    starts = np.concatenate([[0], np.cumsum(counts)])
    E = rng.normal(0, 0.5 / math.sqrt(EMBED), (len(vocab), EMBED))
    W1 = rng.normal(0, 1 / math.sqrt(EMBED), (EMBED, HIDDEN)); b1 = np.zeros(HIDDEN)
    W2 = rng.normal(0, 1 / math.sqrt(HIDDEN), (HIDDEN, len(actions))); b2 = np.zeros(len(actions))
    params = [E, W1, b1, W2, b2]
    m = [np.zeros_like(x) for x in params]; v = [np.zeros_like(x) for x in params]
    cnt = np.bincount(y, minlength=len(actions)).astype(float)
    cw = np.clip(np.sqrt(cnt.mean() / np.maximum(cnt, 1)), 0.5, 3.0)

    def forward(idx, seg, lens, n):
        pooled = np.zeros((n, EMBED))
        if len(idx):
            np.add.at(pooled, seg, params[0][idx])
        pooled /= lens[:, None]
        hidden = np.tanh(pooled @ params[1] + params[2])
        logits = hidden @ params[3] + params[4]
        logits -= logits.max(axis=1, keepdims=True)
        probs = np.exp(logits); probs /= probs.sum(axis=1, keepdims=True)
        return pooled, hidden, probs

    n, step = len(train), 0
    for _ in range(EPOCHS):
        order = rng.permutation(n)
        for s0 in range(0, n, 256):
            step += 1
            sel = order[s0:s0 + 256]
            parts = [tri[starts[i]:starts[i + 1]] for i in sel]
            idx = np.concatenate(parts) if parts else np.array([], int)
            seg = np.repeat(np.arange(len(sel)), [len(x) for x in parts])
            pooled, hidden, probs = forward(idx, seg, trlen[sel], len(sel))
            dlogits = probs.copy()
            dlogits[np.arange(len(sel)), y[sel]] -= 1
            dlogits *= cw[y[sel]][:, None]; dlogits /= len(sel)
            dW2 = hidden.T @ dlogits + 1e-4 * params[3]; db2 = dlogits.sum(axis=0)
            dhidden = (dlogits @ params[3].T) * (1 - hidden ** 2)
            dW1 = pooled.T @ dhidden + 1e-4 * params[1]; db1 = dhidden.sum(axis=0)
            dpooled = dhidden @ params[1].T
            dE = np.zeros_like(params[0])
            if len(idx):
                np.add.at(dE, idx, (dpooled / trlen[sel][:, None])[seg])
            for j, g in enumerate([dE, dW1, db1, dW2, db2]):
                m[j] = 0.9 * m[j] + 0.1 * g
                v[j] = 0.999 * v[j] + 0.001 * g ** 2
                params[j] -= LR * (m[j] / (1 - 0.9 ** step)) / (
                    np.sqrt(v[j] / (1 - 0.999 ** step)) + 1e-8)

    out = {}
    for name, rows in eval_sets.items():
        preds = []
        for r in rows:
            toks = [vindex[t] for t in tokenize(r["text"]) if t in vindex]
            pooled = params[0][toks].mean(axis=0) if toks else np.zeros(EMBED)
            logits = np.tanh(pooled @ params[1] + params[2]) @ params[3] + params[4]
            preds.append(actions[int(logits.argmax())])
        out[name] = preds
    return out


def wilson(correct: int, n: int) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    z, p = 1.96, correct / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return (max(0.0, centre - half), min(1.0, centre + half))


def score_arm(name: str, train: list[tuple[str, str]], actions: list[str],
              eval_sets: dict[str, list[dict]]) -> dict:
    per_seed = {k: [] for k in eval_sets}
    traps = {k: [] for k in eval_sets}
    click_type = []
    for seed in SEEDS:
        preds = train_predict(train, actions, seed, eval_sets)
        for set_name, rows in eval_sets.items():
            correct = sum(p == r["action"] for p, r in zip(preds[set_name], rows))
            per_seed[set_name].append(correct)
            trap_rows = [(p, r) for p, r in zip(preds[set_name], rows)
                         if "chrome" in r["text"].lower() and r["action"] != "open-app"]
            traps[set_name].append(
                (sum(p == "open-app" for p, _ in trap_rows), len(trap_rows)))
        rows = eval_sets["synthetic_overall"]
        ct = [(p, r) for p, r in zip(preds["synthetic_overall"], rows)
              if r["action"] in ("click", "type")]
        click_type.append((sum(p == r["action"] for p, r in ct), len(ct)))
    result = {"arm": name, "train_rows": len(train), "seeds": SEEDS}
    for set_name, rows in eval_sets.items():
        n = len(rows)
        pooled_correct, pooled_n = sum(per_seed[set_name]), n * len(SEEDS)
        lo, hi = wilson(pooled_correct, pooled_n)
        result[set_name] = {
            "n": n,
            "per_seed_correct": per_seed[set_name],
            "mean_accuracy": round(pooled_correct / pooled_n, 4),
            "seed_pooled_wilson95": [round(lo, 4), round(hi, 4)],
            "chrome_traps_wrong_per_seed": [t[0] for t in traps[set_name]],
            "chrome_traps_n": traps[set_name][0][1],
        }
    ct_correct = sum(c for c, _ in click_type); ct_n = sum(n for _, n in click_type)
    result["synthetic_overall_click_type"] = {
        "n": ct_n // len(SEEDS), "mean_accuracy": round(ct_correct / ct_n, 4)}
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", type=Path, default=None)
    args = ap.parse_args()
    base_rows = load_jsonl(ROOT / "model/browser-intent-ur-2026-12-15.train.jsonl")
    base = [(r["text"], r["action"]) for r in base_rows]
    actions = sorted({a for _, a in base})
    derived = load_jsonl(ROOT / "model/mind2web-derived-2026-12-15.jsonl")
    dose, full, heldout = derived_dose(derived)
    synthetic = load_jsonl(ROOT / "model/browser-intent-ur-2026-12-15.test.jsonl")
    eval_sets = {
        "english_derived_heldout_PRIMARY": heldout,
        "synthetic_english": [r for r in synthetic if r.get("lang") == "english"],
        "synthetic_overall": synthetic,
        "synthetic_urdu_BONUS": [r for r in synthetic if r.get("lang") != "english"],
        "dev_seen_DEBUG_ONLY": load_jsonl(
            ROOT / "model/browser-intent-dev-seen-2026-12-15.jsonl"),
    }
    print(f"base={len(base)} dose={len(dose)} full_unique_derived={len(full)} "
          f"heldout_english={len(heldout)} actions={actions}")
    results = [
        score_arm("without-mind2web (base)", base, actions, eval_sets),
        score_arm("with-mind2web capped dose 300", base + dose, actions, eval_sets),
        score_arm("with-mind2web FULL dose (sensitivity only)",
                  base + full, actions, eval_sets),
    ]
    for r in results:
        for set_name in eval_sets:
            s = r[set_name]
            print(f"{r['arm']:<45} {set_name:<22} n={s['n']} "
                  f"mean={s['mean_accuracy']:.1%} per-seed={s['per_seed_correct']} "
                  f"CI95(seed-pooled)={s['seed_pooled_wilson95']} "
                  f"traps_wrong={s['chrome_traps_wrong_per_seed']}/{s['chrome_traps_n']}")
        print(f"{r['arm']:<45} synthetic overall click/type subset "
              f"n={r['synthetic_overall_click_type']['n']} "
              f"mean={r['synthetic_overall_click_type']['mean_accuracy']:.1%}")
    for key, label in (("english_derived_heldout_PRIMARY", "PRIMARY English derived held-out"),
                       ("synthetic_english", "synthetic English subset"),
                       ("synthetic_overall", "synthetic overall"),
                       ("synthetic_urdu_BONUS", "BONUS Urdu subset (not a gate)")):
        b = results[0][key]["mean_accuracy"]; d = results[1][key]["mean_accuracy"]
        f = results[2][key]["mean_accuracy"]
        print(f"{label}: base {b:.1%} -> capped dose {d:.1%} ({d - b:+.1%}); "
              f"full dose {f:.1%} ({f - b:+.1%})")
    print("Dev-seen is debugging only (n=17, seen by trainer) — not a ship basis. "
          "Urdu numbers are bonus only, never a blocker/gate.")
    if args.json:
        args.json.write_text(json.dumps(results, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
