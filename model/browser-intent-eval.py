#!/usr/bin/env python3
"""Evaluate browser-intent predictions: intent + per-slot accuracy + traps.

Usage:
  browser-intent-eval.py GOLD.jsonl PRED.jsonl
  browser-intent-eval.py GOLD.jsonl --baseline keyword|majority [--train TRAIN.jsonl]

Predictions JSONL rows: {text, action, target, place} (matched by text,
falling back to row order). Gold rows use the same fields.
Reports: action (intent) accuracy, target accuracy, place accuracy,
exact-match (all three), chrome-mention trap errors (gold action is not
open-app but prediction opened Chrome), and action confusion counts.
"""
import json, sys, collections, re

SLOTS = ["action", "target", "place"]


def load(p):
    return [json.loads(l) for l in open(p) if l.strip()]


def keyword_baseline(text):
    """Naive keyword router — deliberately includes today's known bug:
    any mention of Chrome opens Chrome before other actions are checked."""
    t = text.lower()
    place = "kelik-browser"
    if "chrome" in t or "crome" in t:
        return {"action": "open-app", "target": "chrome", "place": "pc"}
    if re.search(r"\b(click|klik)\b", t):
        target = re.sub(r".*\b(click|klik)\b\s*", "", t).replace(" button", "").strip() or "none"
        return {"action": "click", "target": target, "place": place}
    if "subscribe" in t:
        return {"action": "click", "target": "subscribe", "place": place}
    if re.search(r"\b(search|sarch|searh)\b", t):
        return {"action": "search", "target": t.split()[-1], "place": place}
    if re.search(r"\b(play|chalao|chla)\b", t):
        return {"action": "play", "target": "song" if "song" in t or "gaana" in t else "video", "place": place}
    if re.search(r"\b(type|likho|bharo|bhar)\b", t):
        return {"action": "type", "target": "form" if "form" in t else "search box", "place": place}
    if re.search(r"\b(scroll|neeche|nichy|upar)\b", t):
        return {"action": "scroll", "target": "page", "place": place}
    if re.search(r"\b(kholo|khol|open|jao)\b", t):
        return {"action": "goto", "target": t.split()[0], "place": place}
    return {"action": "none", "target": "none", "place": "none"}


def evaluate(gold, pred):
    by_text = {p["text"].lower(): p for p in pred if "text" in p}
    pairs = []
    for i, g in enumerate(gold):
        p = by_text.get(g["text"].lower(), pred[i] if i < len(pred) else {})
        pairs.append((g, p))
    n = len(pairs)
    out = {"n": n}
    for slot in SLOTS:
        out[slot] = sum(1 for g, p in pairs if p.get(slot) == g.get(slot)) / n if n else 0
    out["exact"] = sum(1 for g, p in pairs if all(p.get(s) == g.get(s) for s in SLOTS)) / n if n else 0
    traps = [(g, p) for g, p in pairs
             if "chrome" in g["text"].lower() and g["action"] != "open-app"]
    out["trap_n"] = len(traps)
    out["trap_opened_chrome"] = sum(1 for g, p in traps if p.get("action") == "open-app")
    out["confusion"] = collections.Counter(
        (g["action"], p.get("action", "?")) for g, p in pairs if g["action"] != p.get("action"))
    out["errors"] = [(g["text"], g["action"], p.get("action")) for g, p in pairs
                     if g["action"] != p.get("action")]
    return out


def report(name, r):
    print(f"== {name} (n={r['n']}) ==")
    print(f"intent(action) acc: {r['action']:.1%} | target acc: {r['target']:.1%} | "
          f"place acc: {r['place']:.1%} | exact all-3: {r['exact']:.1%}")
    print(f"chrome-mention traps: {r['trap_n']} rows, wrongly opened Chrome: {r['trap_opened_chrome']}")
    if r["confusion"]:
        print("action confusion (gold -> pred):",
              ", ".join(f"{a}->{b} x{c}" for (a, b), c in r["confusion"].most_common()))
    for text, gold_a, pred_a in r["errors"][:15]:
        print(f"  ERR {text!r}: gold={gold_a} pred={pred_a}")


if __name__ == "__main__":
    gold = load(sys.argv[1])
    if "--baseline" in sys.argv:
        kind = sys.argv[sys.argv.index("--baseline") + 1]
        if kind == "keyword":
            pred = [dict(text=g["text"], **keyword_baseline(g["text"])) for g in gold]
        elif kind == "majority":
            train = load(sys.argv[sys.argv.index("--train") + 1]) if "--train" in sys.argv else gold
            maj = {s: collections.Counter(r[s] for r in train).most_common(1)[0][0] for s in SLOTS}
            pred = [dict(text=g["text"], **maj) for g in gold]
        else:
            sys.exit(f"unknown baseline {kind}")
        if "--dump-pred" in sys.argv:
            with open(sys.argv[sys.argv.index("--dump-pred") + 1], "w") as f:
                for p in pred:
                    f.write(json.dumps(p, ensure_ascii=False) + "\n")
    else:
        pred = load(sys.argv[2])
    report(sys.argv[1], evaluate(gold, pred))
