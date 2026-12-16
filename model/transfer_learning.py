#!/usr/bin/env python3
"""Cross-domain transfer learning for Kelik Mini (2026-12-16).

Zain's ask: applying knowledge learned in one area (like physics or
software engineering) to solve brand-new problems in a completely
different field.

How it works here, honestly and measurably:

1. PRETRAIN the shared trunk (word embeddings + hidden layer) on
   source domains Kelik already knows — browser/PC work, website
   building, conversation — plus, in one arm, Zain's own datasets
   (browser tasks, business-app prompts, UK design briefs) mapped to
   their nearest Mini intent as auxiliary source data.
2. FINE-TUNE on a brand-new target domain with only a few examples
   per intent (5 or 20), lower learning rate, intent head reset
   (target intents were never trained, so their old head rows only
   ever received negative gradient).
3. MEASURE against the honest baseline: training from random weights
   on exactly the same few examples. Leave-one-domain-out — the
   target domain is completely held out of pretraining, and the
   test rows are never trained on in any arm.

What this is NOT: it does not give Mini world knowledge or make it a
large model. It makes Kelik learn a NEW field from far fewer
examples because the language/structure knowledge from other fields
is reused instead of relearned. A transfer candidate still has to
beat the shipped model through the retrain_central gate before it
ships; this script never overwrites shipped weights.

Run:  python3 model/transfer_learning.py            (full)
      python3 model/transfer_learning.py --quick    (smoke)
Outputs: model/transfer-learning-report-2026-12-16.md / .json
"""
import argparse
import hashlib
import json
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "model"))
from train_kelik_mini import (  # noqa: E402
    INTENT_DOMAINS, build_dataset, clean_rows, domain_of,
    evaluate_rows, train_model,
)

SEED = 42
FEW_SHOT = (5, 20)
REPEATS = 3


# ------------------------------------------------------------------ data
def zain_source_rows(cap_browser=1500, cap_business=800, cap_design=800):
    """Zain's 2026-12-16 datasets as auxiliary SOURCE-domain rows.

    Labels are the nearest existing Mini intent; these rows only ever
    pretrain the trunk, they are never a target/test set, and the
    arm that uses them is measured separately so label noise cannot
    hide. Own licence (Zain-supplied), no external data.
    """
    rows = []

    def load(name):
        f = ROOT / "model" / name
        if not f.exists():
            return []
        with f.open() as fh:
            return [json.loads(l) for l in fh if l.strip()]

    browser = load("browser-tasks-5000-2026-12-16.train.jsonl")
    browser = sorted(browser, key=lambda r: hashlib.sha256(
        str(r.get("command_en", "")).encode()).hexdigest())[:cap_browser // 2]
    for r in browser:
        cmd = str(r.get("command_en", "")).lower()
        if "play" in cmd or "song" in cmd or "video" in cmd:
            intent = "play_music"
        elif "search" in cmd or "find" in cmd:
            intent = "search_web"
        elif "email" in cmd or "compose" in cmd or "post" in cmd or "message" in cmd:
            intent = "write_file"
        elif "click" in cmd or "subscribe" in cmd or "like" in cmd:
            intent = "mouse_control"
        elif "type" in cmd:
            intent = "keyboard_type"
        else:
            intent = "open_website"
        for key in ("command_en", "command_ur"):
            if r.get(key):
                rows.append((str(r[key]).lower(), intent))

    business = load("business-app-prompts-2026-12-16.train.jsonl")
    business = sorted(business, key=lambda r: hashlib.sha256(
        str(r.get("id", "")).encode()).hexdigest())[:cap_business]
    for r in business:
        feats = ", ".join(str(f).split("(")[0].strip().lower()
                          for f in r.get("features", [])[:3])
        rows.append((f"build a business management app for a "
                     f"{str(r.get('business_type', '')).lower()} in "
                     f"{str(r.get('city', '')).lower()} with {feats}",
                     "create_website"))

    design = load("uk-web-design-2026-12-16.train.jsonl")
    design = sorted(design, key=lambda r: hashlib.sha256(
        json.dumps(r.get("input", {}), sort_keys=True).encode()).hexdigest())[:cap_design]
    for r in design:
        i = r.get("input", {})
        rows.append((f"{i.get('business_type', '')} {i.get('page_type', '')} "
                     f"{i.get('style', '')} style {i.get('colour_palette', '')} "
                     f"palette design".lower(), "change_design"))
    return clean_rows(rows)


def split_target(rows, domain, rng, test_cap=150):
    """Target domain: fixed held-out test + few-shot pool. Test rows
    are removed from every training arm."""
    by_intent = defaultdict(list)
    for text, intent in rows:
        if domain_of(intent) == domain:
            by_intent[intent].append((text, intent))
    pool, test = [], []
    for intent in sorted(by_intent):
        items = by_intent[intent]
        order = rng.permutation(len(items))
        cut = min(test_cap, max(20, len(items) // 4))
        test.extend(items[j] for j in order[:cut])
        pool.extend(items[j] for j in order[cut:])
    return pool, test


def few_shot(pool, k, rng):
    by_intent = defaultdict(list)
    for text, intent in pool:
        by_intent[intent].append((text, intent))
    out = []
    for intent in sorted(by_intent):
        items = by_intent[intent]
        order = rng.permutation(len(items))
        out.extend(items[j] for j in order[:k])
    return out


# -------------------------------------------------------------- transfer
def pretrain(source_rows, epochs=20, seed=SEED):
    """Train the shared trunk on source domains only."""
    # Shipped frequency thresholds (min_freq=None): pretraining with
    # every char trigram seen once bloats vocab 17.5k -> 57k and
    # teaches noise. Fine-tuning adds its few new target tokens.
    params, vocab, *_ = train_model(
        source_rows, seed=seed, epochs=epochs,
        heldout_rows=source_rows[:1])
    return params, vocab


def fine_tune(init_params, init_vocab, target_rows, test_rows,
              epochs=60, lr=0.03, seed=SEED, freeze_embeddings=False,
              freeze_trunk=False, init_hidden=True, replay_rows=None,
              replay_weight=20):
    """Adapt a pretrained trunk to a new domain from few examples."""
    # Optional source replay: few target examples oversampled beside
    # a source-domain replay set, so adapting to the new field does
    # not destroy the transferred trunk (catastrophic forgetting).
    train_rows = list(target_rows)
    if replay_rows:
        train_rows = train_rows * replay_weight + list(replay_rows)
    params, vocab, acc, *_ = train_model(
        train_rows, seed=seed, init_params=init_params,
        init_vocab=init_vocab, init_head=False, init_hidden=init_hidden,
        epochs=epochs, lr=lr,
        freeze_embeddings=freeze_embeddings, freeze_trunk=freeze_trunk,
        heldout_rows=test_rows, min_freq=1)
    return params, vocab, acc


def transfer_train(source_rows, target_rows, test_rows, **kw):
    """Pretrain on source domains, fine-tune on the new domain.
    Returns (params, vocab, held-out accuracy)."""
    params, vocab = pretrain(source_rows, epochs=kw.pop("pretrain_epochs", 20))
    return fine_tune(params, vocab, target_rows, test_rows, **kw)


def run(quick=False):
    started = time.time()
    rows = clean_rows(build_dataset(np.random.default_rng(SEED)))
    zain = zain_source_rows()
    print(f"mini rows={len(rows)} zain source rows={len(zain)}", flush=True)
    pre_epochs = 5 if quick else 20
    ft_epochs = 10 if quick else 60
    repeats = 1 if quick else REPEATS
    results = {}
    for domain in INTENT_DOMAINS:
        rng = np.random.default_rng(SEED)
        pool, test = split_target(rows, domain, rng,
                                  test_cap=40 if quick else 150)
        # Balance source intents (cap 500/intent, deterministic):
        # create_website alone is 5k rows and would dominate the trunk.
        by_intent = defaultdict(list)
        for t, i in rows:
            if domain_of(i) != domain:
                by_intent[i].append((t, i))
        source = []
        for intent in sorted(by_intent):
            items = sorted(by_intent[intent], key=lambda r: hashlib.sha256(
                r[0].encode()).hexdigest())
            source.extend(items[:500])
        print(f"\n== target domain: {domain} "
              f"(source={len(source)} pool={len(pool)} test={len(test)})",
              flush=True)
        pre_params, pre_vocab = pretrain(source, epochs=pre_epochs)
        pre_z_params, pre_z_vocab = pretrain(source + zain, epochs=pre_epochs)
        zero = evaluate_rows(pre_params, pre_vocab, test)["accuracy"]
        print(f"zero-shot (pretrain only, no target examples): {zero}", flush=True)
        entry = {"testExamples": len(test), "sourceExamples": len(source),
                 "zeroShot": zero, "fewShot": {}}
        for k in FEW_SHOT:
            arms = defaultdict(list)
            for rep in range(repeats):
                shot = few_shot(pool, k, np.random.default_rng(SEED + rep))
                _, _, scratch_acc, *_ = train_model(
                    shot, seed=SEED + rep, epochs=60 if not quick else 15,
                    heldout_rows=test, min_freq=1)
                arms["scratch"].append(scratch_acc)
                _, _, tr_acc = fine_tune(pre_params, pre_vocab, shot, test,
                                         epochs=ft_epochs, seed=SEED + rep)
                arms["transfer"].append(tr_acc)
                _, _, trz_acc = fine_tune(pre_z_params, pre_z_vocab, shot, test,
                                          epochs=ft_epochs, seed=SEED + rep)
                arms["transfer+zain"].append(trz_acc)
            entry["fewShot"][str(k)] = {
                arm: {"mean": round(float(np.mean(v)), 4),
                      "runs": [round(float(x), 4) for x in v]}
                for arm, v in arms.items()}
            print(f"k={k}/intent: " + "  ".join(
                f"{arm}={entry['fewShot'][str(k)][arm]['mean']:.3f}"
                for arm in ("scratch", "transfer", "transfer+zain")),
                flush=True)
        results[domain] = entry
    report = {
        "date": "2026-12-16", "method": "leave-one-domain-out few-shot "
        "transfer: pretrain shared trunk 20 epochs on balanced source "
        "domains (cap 500/intent), reset head, "
        "fine-tune lr=0.03/60 epochs (validation-chosen; "
        "lr=0.01 underfit the reset head, frozen embeddings were far "
        "worse, source replay hurt); baseline = from scratch on identical few-shot "
        "examples; test rows never trained in any arm",
        "domains": INTENT_DOMAINS, "fewShotPerIntent": list(FEW_SHOT),
        "repeats": repeats, "zainSourceRows": len(zain),
        "results": results,
        "seconds": round(time.time() - started, 1),
        "honestLimits": "Intent classification only. Measured result "
        "is mixed: transfer helps where the new field shares language "
        "with source fields and can hurt (negative transfer) where it "
        "does not — same-template few-shot from scratch is already "
        "strong. It does not add world knowledge and shipped weights "
        "are unchanged until a candidate beats them through the "
        "retrain_central gate.",
    }
    (ROOT / "model" / "transfer-learning-report-2026-12-16.json").write_text(
        json.dumps(report, indent=2) + "\n")
    lines = ["# Kelik transfer learning (cross-domain) — 2026-12-16", "",
             "Leave-one-domain-out: the target field is completely held out "
             "of pretraining. Fine-tune on only 5 or 20 examples per intent; "
             "baseline trains from random weights on the identical examples. "
             "Test rows never train in any arm.", "",
             "| New domain | Examples/intent | From scratch | Transfer | "
             "Transfer + Zain datasets |", "|---|---:|---:|---:|---:|"]
    for domain, e in results.items():
        for k in FEW_SHOT:
            f = e["fewShot"][str(k)]
            lines.append(f"| {domain} | {k} | {f['scratch']['mean']:.1%} | "
                         f"{f['transfer']['mean']:.1%} | "
                         f"{f['transfer+zain']['mean']:.1%} |")
    lines += ["", f"Zero-shot (no target examples at all): " + ", ".join(
        f"{d} {e['zeroShot']:.1%}" for d, e in results.items()) +
        " — transfer needs a few examples of the new field; it does not "
        "magically know an unseen field.", "",
        report["honestLimits"], "",
        f"Zain auxiliary source rows: {len(zain)} (browser tasks, "
        "business-app prompts, UK design briefs; nearest-intent labels, "
        "pretrain only). Shipped Mini weights unchanged — candidate gate "
        "applies (model/retrain_central.py)."]
    (ROOT / "model" / "transfer-learning-report-2026-12-16.md").write_text(
        "\n".join(lines) + "\n")
    print("\n" + "\n".join(lines))
    return report


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    run(quick=ap.parse_args().quick)
