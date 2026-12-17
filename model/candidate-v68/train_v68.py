#!/usr/bin/env python3
"""Kelik Mini v6.8 CANDIDATE: v6.7 recipe + own robot-command dataset.

Gate: robot held-out must be strong AND external/Urdu/probe/browser
regression small. Writes candidate-metrics.json + candidate weights
npz only. Shipping (weights ts + metrics + version) is a separate
step after the gate passes (ship_v68.py).
"""
import json, sys, time
from collections import Counter
from pathlib import Path
import numpy as np

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "model"))
sys.path.insert(0, str(ROOT / "model" / "candidate-v65"))
sys.path.insert(0, str(ROOT / "model" / "candidate-v66"))
import train_kelik_mini as T
import train_candidate as C
import train_v66 as V66

ROBOT_INTENTS = ["robot_wave", "robot_raise_hand", "robot_nod", "robot_walk",
                 "robot_step", "robot_turn", "robot_look", "robot_sit",
                 "robot_stand", "robot_stop", "robot_learn"]
# Register intents so clean_rows/train_model include them. Templates
# stay empty here: rows come from the dataset files below.
for i in ROBOT_INTENTS:
    T.TEMPLATES.setdefault(i, [])
T.INTENT_DOMAINS["robot"] = ROBOT_INTENTS
T.DOMAIN_OF.update({i: "robot" for i in ROBOT_INTENTS})

EXT = ROOT / "model" / "external-data"
import os as _os
ROBOT_W = int(_os.environ.get("ROBOT_W", "2"))


def load_jsonl(name):
    return [(r["text"], r["intent"]) for r in
            (json.loads(l) for l in (HERE / name).read_text().splitlines() if l.strip())]


def predict(params, vocab, intents, text):
    E, W1, b1, W2, b2 = params
    vi = {t: i for i, t in enumerate(vocab)}
    toks = [vi[t] for t in T.tokenize(text) if t in vi]
    pooled = E[toks].mean(axis=0) if toks else np.zeros(T.EMBED_DIM)
    logits = np.tanh(pooled @ W1 + b1) @ W2 + b2
    p = np.exp(logits - logits.max()); p /= p.sum()
    j = int(p.argmax())
    return intents[j], float(p[j])


def evaluate(params, vocab, intents, rows):
    correct, by, confusions = 0, {}, Counter()
    for text, intent in rows:
        pred, _ = predict(params, vocab, intents, text)
        ok = pred == intent
        correct += ok
        a, b = by.get(intent, (0, 0)); by[intent] = (a + ok, b + 1)
        if not ok:
            confusions[f"{intent}->{pred}"] += 1
    return {"examples": len(rows), "accuracy": round(correct / max(1, len(rows)), 4),
            "perIntent": {k: {"correct": a, "examples": b, "accuracy": round(a / b, 4)}
                          for k, (a, b) in sorted(by.items())},
            "topConfusions": confusions.most_common(12)}


def browser_heldout_sets():
    sys.path.insert(0, str(ROOT / "model" / "candidate-v67"))
    # inline copy of v67 helper (avoid importing its main guard issues)
    alt = [json.loads(l) for l in (ROOT / "model" / "alternatives-derived-2026-12-15.jsonl").open() if l.strip()]
    mind = [json.loads(l) for l in (ROOT / "model" / "mind2web-derived-2026-12-15.jsonl").open() if l.strip()]
    train_texts, held = set(), {}
    for r in mind:
        if r["task_index"] % 5 == 4:
            held.setdefault(r["text"], r["browser_action"])
        else:
            train_texts.add(r["text"])
    for t in list(held):
        if t in train_texts:
            del held[t]
    def rows(rs):
        return [(r["text"].lower(), T.BROWSER_ACTION_INTENT[r["browser_action"]])
                for r in rs if r["browser_action"] in T.BROWSER_ACTION_INTENT]
    return {
        "agentnetHeldout": rows([r for r in alt if r["source"].startswith("agentnet") and r["heldout"]][:600]),
        "webvoyagerHeldout": rows([r for r in alt if r["source"].startswith("webvoyager") and r["heldout"]]),
        "mind2webHeldout": [(t.lower(), T.BROWSER_ACTION_INTENT[a]) for t, a in sorted(held.items())
                            if a in T.BROWSER_ACTION_INTENT],
    }


def base_rows():
    """Exact v6.7 recipe rows (see candidate-v67/train_v67.py)."""
    az = [json.loads(l) for l in (ROOT / "model" / "candidate-v65" / "synthetic-az-v65.jsonl").read_text().splitlines()]
    weighted = []
    for r in az:
        n = 3 if r["intent"] == "conversation_chat" else (1 if r["intent"] == "search_web" else 2)
        weighted += [(r["text"], r["intent"])] * n
    ur_extra = V66.massive_extra("massive-ur-PK.jsonl",
        {"play_music": 300, "search_web": 600, "greeting_help": 100, "settings": 300,
         "write_file": 300, "conversation_chat": 300, "add_booking": 350}, 500)
    conv_extra = V66.sample_extra()
    search_extra = [r for r in V66.massive_extra("massive-en-US.jsonl",
        {"play_music": 500, "search_web": 900, "greeting_help": 140, "settings": 450,
         "write_file": 450, "conversation_chat": 450, "add_booking": 500}, 700) if r[1] == "search_web"]
    import os as _o2
    extra = ur_extra * V66.UR_W + conv_extra * V66.UR_W + search_extra * int(_o2.environ.get("SEARCH_W", V66.SEARCH_W))
    return T.clean_rows(T.build_dataset(np.random.default_rng(T.SEED)) + weighted + extra)


def main():
    robot_train = load_jsonl("robot-commands.train.jsonl")
    robot_held = load_jsonl("robot-commands.heldout.jsonl")
    print(f"robot train={len(robot_train)} heldout={len(robot_held)}", flush=True)

    # --- old shipped 6.7 baseline (35 intents)
    old_params, old_vocab = C.shipped_params()
    old_intents = sorted(i for i in T.TEMPLATES if not i.startswith("robot_"))
    ext_rows = T.new_external_rows(EXT, heldout=True)
    ur_rows = C.urdu_rows()
    probe_rows = C.PROBE
    held_sets = browser_heldout_sets()
    old = {
        "robotHeldout": evaluate(old_params, old_vocab, old_intents, robot_held),
        "external": evaluate(old_params, old_vocab, old_intents, ext_rows),
        "urdu": evaluate(old_params, old_vocab, old_intents, ur_rows),
        "probe": evaluate(old_params, old_vocab, old_intents, probe_rows),
        "browser": {k: evaluate(old_params, old_vocab, old_intents, v) for k, v in held_sets.items()},
        "hathHilao": predict(old_params, old_vocab, old_intents, "hath hilao"),
    }
    print("OLD robot", old["robotHeldout"]["accuracy"], "ext", old["external"]["accuracy"],
          "urdu", old["urdu"]["accuracy"], "probe", old["probe"]["accuracy"],
          "hath hilao", old["hathHilao"], flush=True)

    rows = base_rows() + robot_train * ROBOT_W
    import os
    init = os.environ.get("INIT", "")
    lr = float(os.environ["LR"]) if os.environ.get("LR") else None
    print(f"dataset={len(rows)} (base+robot x{ROBOT_W}) epochs={T.EPOCHS} init={init} lr={lr}", flush=True)
    t0 = time.time()
    if init == "shipped":
        # Transfer: keep 6.7 embeddings+trunk, fresh 46-intent head,
        # rehearsal on full base data so old skills do not forget.
        params, vocab, test_acc, per_intent, train_acc, n_train, n_test = T.train_model(
            rows, seed=int(os.environ.get("SEED", T.SEED)), init_params=old_params, init_vocab=old_vocab,
            init_head=False, lr=lr,
            freeze_embeddings=os.environ.get("FREEZE") == "head",
            freeze_trunk=os.environ.get("FREEZE") == "head")
    else:
        params, vocab, test_acc, per_intent, train_acc, n_train, n_test = T.train_model(rows, lr=lr)
    intents = sorted(T.TEMPLATES.keys())
    new = {
        "robotHeldout": evaluate(params, vocab, intents, robot_held),
        "external": evaluate(params, vocab, intents, ext_rows),
        "urdu": evaluate(params, vocab, intents, ur_rows),
        "probe": evaluate(params, vocab, intents, probe_rows),
        "browser": {k: evaluate(params, vocab, intents, v) for k, v in held_sets.items()},
        "hathHilao": predict(params, vocab, intents, "hath hilao"),
        "haathHilao": predict(params, vocab, intents, "haath hilao"),
        "aageChalo": predict(params, vocab, intents, "aage chalo"),
        "pasoori": predict(params, vocab, intents, "play pasoori"),
    }
    seconds = round(time.time() - t0, 1)
    print("NEW robot", new["robotHeldout"]["accuracy"], "ext", new["external"]["accuracy"],
          "urdu", new["urdu"]["accuracy"], "probe", new["probe"]["accuracy"],
          "hath hilao", new["hathHilao"], "seconds", seconds, flush=True)
    print("robot per-intent", {k: v["accuracy"] for k, v in new["robotHeldout"]["perIntent"].items()})
    print("robot confusions", new["robotHeldout"]["topConfusions"])

    def drop(cat, intent=None):
        o = old[cat]["perIntent"].get(intent, {}).get("accuracy") if intent else old[cat]["accuracy"]
        n = new[cat]["perIntent"].get(intent, {}).get("accuracy") if intent else new[cat]["accuracy"]
        return None if o is None or n is None else round(o - n, 4)

    gate = {
        "robotHeldout>=0.90": new["robotHeldout"]["accuracy"] >= 0.90,
        "externalDrop<=0.01": drop("external") <= 0.01,
        "urduDrop<=0.01": drop("urdu") <= 0.01,
        "probeDrop<=0.02": drop("probe") <= 0.02,
        "playDrop<=0.02": (drop("external", "play_music") or 0) <= 0.02,
        "searchDrop<=0.02": (drop("external", "search_web") or 0) <= 0.02,
        "conversationDrop<=0.02": (drop("external", "conversation_chat") or 0) <= 0.02,
        "browserDrop<=0.02": all(old["browser"][k]["accuracy"] - new["browser"][k]["accuracy"] <= 0.02
                                  for k in held_sets),
        "hathHilaoIsWave": new["hathHilao"][0] == "robot_wave",
    }
    gate["PASS"] = all(gate.values())
    print("GATE", gate, flush=True)

    metrics = {"candidate": "kelik-mini-v6.8-robot", "baseVersion": "6.7.0",
               "robotDataset": {"train": len(robot_train), "heldout": len(robot_held),
                                "weight": ROBOT_W,
                                "licence": "own templates EN+Roman Urdu, generated locally 2026-12-17, no external data"},
               "datasetExamples": len(rows), "trainExamples": n_train, "testExamples": n_test,
               "vocabulary": len(vocab), "intents": intents,
               "parameters": int(sum(x.size for x in params)),
               "trainAccuracy": round(train_acc, 4), "testAccuracy": round(test_acc, 4),
               "perIntentTestAccuracy": per_intent, "trainingSeconds": seconds,
               "old670": old, "new680": new, "gate": gate}
    (HERE / "candidate-metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    np.savez_compressed(HERE / "candidate-weights.npz",
                        E=params[0], W1=params[1], b1=params[2], W2=params[3], b2=params[4],
                        vocab=np.array(vocab), intents=np.array(intents))
    print("wrote candidate-metrics.json + candidate-weights.npz; PASS =", gate["PASS"])


if __name__ == "__main__":
    main()
