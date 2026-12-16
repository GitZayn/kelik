#!/usr/bin/env python3
"""XNLI Urdu/English EVAL-ONLY scorer for Kelik. NEVER for training.

Licence gate (see model/xnli-licence-audit-2026-12-16.md):
XNLI is CC BY-NC 4.0 (facebookresearch/XNLI LICENSE file, checked 2026-12-16).
Kelik is a commercial product (Zee Developers), so this script refuses to
download or run the dataset by default. It only proceeds with
--i-confirm-noncommercial-research, i.e. a genuinely non-commercial research
run whose results are not used to train, tune, or ship Kelik. Zain's rule
(2026-12-16): keep XNLI for Urdu/English eval only, do not train on it.

Usage:
  python3 scripts/eval-xnli-ur-en.py --self-test
  python3 scripts/eval-xnli-ur-en.py --i-confirm-noncommercial-research \
      --split test --lang ur en --baseline majority
  python3 scripts/eval-xnli-ur-en.py --i-confirm-noncommercial-research \
      --split test --lang ur --predictions preds.jsonl   # {"id":..,"label":"entailment"}

Cache (only after the flag above): model/external-data/xnli-cache/ (gitignored).
"""
import argparse, collections, io, json, sys, urllib.request, zipfile
from pathlib import Path

LABELS = ["entailment", "neutral", "contradiction"]
ZIP_URL = "https://dl.fbaipublicfiles.com/XNLI/XNLI-1.0.zip"  # upstream README download link
CACHE = Path(__file__).resolve().parent.parent / "model" / "external-data" / "xnli-cache"


def norm_label(v):
    if isinstance(v, int):
        return LABELS[v]
    v = str(v).strip().lower()
    return {"0": "entailment", "1": "neutral", "2": "contradiction"}.get(v, v)


def row_fields(r):
    lang = r.get("language") or r.get("lang")
    premise = r.get("premise") or r.get("sentence1") or ""
    hypo = r.get("hypothesis") or r.get("sentence2") or ""
    label = norm_label(r.get("label", r.get("gold_label", "")))
    return lang, premise, hypo, label


def load_rows(split, langs):
    CACHE.mkdir(parents=True, exist_ok=True)
    zpath = CACHE / "XNLI-1.0.zip"
    if not zpath.exists():
        print(f"Downloading {ZIP_URL} -> {zpath}")
        urllib.request.urlretrieve(ZIP_URL, zpath)
    rows = []
    with zipfile.ZipFile(zpath) as z:
        names = [n for n in z.namelist() if n.endswith(".jsonl") and split in n]
        if not names:
            names = [n for n in z.namelist() if n.endswith(".jsonl")]
        for name in names:
            for line in io.TextIOWrapper(z.open(name), encoding="utf-8"):
                line = line.strip()
                if not line:
                    continue
                r = json.loads(line)
                lang, premise, hypo, label = row_fields(r)
                if lang in langs and label in LABELS:
                    rows.append({"id": f"{lang}-{len(rows)}", "lang": lang,
                                 "premise": premise, "hypothesis": hypo, "label": label})
    return rows


def score(rows, preds):
    per = {}
    for lang in sorted({r["lang"] for r in rows}):
        sub = [r for r in rows if r["lang"] == lang]
        conf = collections.Counter()
        correct = 0
        for r in sub:
            p = norm_label(preds.get(r["id"], "neutral"))
            conf[(r["label"], p)] += 1
            correct += p == r["label"]
        per[lang] = {"n": len(sub), "accuracy": round(correct / len(sub), 4) if sub else None,
                     "confusion_gold_pred": {f"{g}->{p}": c for (g, p), c in sorted(conf.items())}}
    return per


def self_test():
    # Synthetic toy rows written for this test only — not XNLI content.
    rows = [
        {"id": "ur-0", "lang": "ur", "premise": "x", "hypothesis": "y", "label": "entailment"},
        {"id": "ur-1", "lang": "ur", "premise": "x", "hypothesis": "y", "label": "neutral"},
        {"id": "en-2", "lang": "en", "premise": "x", "hypothesis": "y", "label": "contradiction"},
        {"id": "en-3", "lang": "en", "premise": "x", "hypothesis": "y", "label": "entailment"},
    ]
    preds = {"ur-0": "entailment", "ur-1": "contradiction", "en-2": "contradiction", "en-3": "entailment"}
    per = score(rows, preds)
    assert per["ur"] == {"n": 2, "accuracy": 0.5,
                         "confusion_gold_pred": {"entailment->entailment": 1, "neutral->contradiction": 1}}, per
    assert per["en"]["accuracy"] == 1.0, per
    print("self-test OK:", json.dumps(per))
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--i-confirm-noncommercial-research", action="store_true",
                    help="required: confirms a non-commercial research eval; results must not train/tune/ship Kelik")
    ap.add_argument("--split", choices=["dev", "test"], default="test")
    ap.add_argument("--lang", nargs="+", default=["ur", "en"])
    ap.add_argument("--baseline", choices=["majority"])
    ap.add_argument("--predictions", help="jsonl with {id,label}; ids are <lang>-<index> in load order")
    ap.add_argument("--out", help="write JSON report here")
    a = ap.parse_args()

    if a.self_test:
        return self_test()
    if not a.i_confirm_noncommercial_research:
        print("BLOCKED: XNLI is CC BY-NC 4.0 (non-commercial). Kelik is commercial, so the dataset "
              "is not downloaded or run by default. See model/xnli-licence-audit-2026-12-16.md. "
              "For a genuinely non-commercial research eval only, pass "
              "--i-confirm-noncommercial-research. Never train on XNLI.", file=sys.stderr)
        return 2

    rows = load_rows(a.split, set(a.lang))
    if not rows:
        print("No rows loaded — check split/lang.", file=sys.stderr)
        return 1
    if a.predictions:
        preds = {}
        for line in Path(a.predictions).read_text(encoding="utf-8").splitlines():
            if line.strip():
                d = json.loads(line)
                preds[d["id"]] = d["label"]
    else:  # majority baseline sanity floor
        maj = collections.Counter(r["label"] for r in rows).most_common(1)[0][0]
        preds = {r["id"]: maj for r in rows}
    report = {"dataset": "facebook/xnli (XNLI 1.0)", "licence": "CC BY-NC 4.0",
              "use": "eval-only, non-commercial research; not training",
              "split": a.split, "langs": a.lang, "results": score(rows, preds)}
    print(json.dumps(report, indent=2, ensure_ascii=False))
    if a.out:
        Path(a.out).write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
