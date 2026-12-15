#!/usr/bin/env python3
"""Kelik Mini v6.7 promotion train (2026-12-15, for 3.20.52 test build).

Recipe = shipped v6.6 exactly (model/candidate-v66/train_v66.py iter1:
build_dataset + AZ synthetic weighted + extra real Roman-Urdu/Urdu/search,
EPOCHS=25, UR_W=2, SEARCH_W=1) PLUS candidate-G browser-action dose,
which now lives inside build_dataset via browser_action_rows()
(1,233 derived rows; held-out rows never train).

Writes shipped weights (main + 6 embedding shards, same format as v6.6)
and model/kelik-mini-metrics.json at MODEL_VERSION from
model/train_kelik_mini.py. Evaluates old shipped vs new on browser
held-out sets before overwriting.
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
import train_v66 as V66  # sets T.EPOCHS=25 default, UR_W/SEARCH_W, helpers

EXT = ROOT / "model" / "external-data"


def browser_heldout_sets():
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


def main():
    dose = T.browser_action_rows()
    print(f"browser_action_rows={len(dose)} {Counter(i for _, i in dose)}", flush=True)
    assert len(dose) == 1233, len(dose)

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
    extra = ur_extra * V66.UR_W + conv_extra * V66.UR_W + search_extra * V66.SEARCH_W
    rows = T.clean_rows(T.build_dataset(np.random.default_rng(T.SEED)) + weighted + extra)
    print(f"v6.7 epochs{T.EPOCHS} ur_w{V66.UR_W} search_w{V66.SEARCH_W} dataset{len(rows)} "
          f"ur_extra_unique{len(ur_extra)} conv_extra_unique{len(conv_extra)} "
          f"search_extra_unique{len(search_extra)}", flush=True)

    held_sets = browser_heldout_sets()
    old_params, old_vocab = C.shipped_params()
    old_browser = {k: T.evaluate_rows(old_params, old_vocab, v) for k, v in held_sets.items()}
    print("old shipped browser held-out", {k: (v["accuracy"], v["examples"]) for k, v in old_browser.items()}, flush=True)

    t0 = time.time()
    params, vocab, test_acc, per_intent, train_acc, n_train, n_test = T.train_model(rows)
    E, W1, b1, W2, b2 = params
    ext = T.evaluate_rows(params, vocab, T.new_external_rows(EXT, heldout=True))
    ur = T.evaluate_rows(params, vocab, C.urdu_rows())
    probe = C.probe_report(params, vocab)
    new_browser = {k: T.evaluate_rows(params, vocab, v) for k, v in held_sets.items()}
    seconds = round(time.time() - t0, 1)
    param_count = int(sum(x.size for x in params))
    intents = sorted(T.TEMPLATES.keys())
    print(f"RESULT dataset={len(rows)} train={n_train} test={n_test} vocab={len(vocab)} "
          f"params={param_count} trainAcc={train_acc:.4f} testAcc={test_acc:.4f} "
          f"external={ext['accuracy']} urdu={ur['accuracy']} probe={probe['correct']}/{probe['examples']} "
          f"browser={ {k: v['accuracy'] for k, v in new_browser.items()} } seconds={seconds}", flush=True)

    metrics = {
        "model": "kelik-mini",
        "version": T.MODEL_VERSION,
        "trained": "from scratch, local CPU, NumPy only, no paid API, no GPU, no pretrained weights",
        "architecture": f"word+bigram embeddings ({T.EMBED_DIM}d) -> mean pool -> tanh hidden ({T.HIDDEN_DIM}) -> softmax over {len(intents)} intents",
        "datasetExamples": len(rows),
        "trainExamples": n_train,
        "testExamples": n_test,
        "vocabulary": len(vocab),
        "intents": intents,
        "parameters": param_count,
        "trainAccuracy": round(train_acc, 4),
        "testAccuracy": round(test_acc, 4),
        "perIntentTestAccuracy": per_intent,
        "externalHeldout": ext,
        "urduHeldout": ur,
        "browserHeldout": new_browser,
        "browserHeldoutPrevious660": old_browser,
        "probe": probe,
        "realExtraUnique": {"massiveUrTrainBeyondCaps": len(ur_extra),
                            "romanUrduConversationBeyondCaps": len(conv_extra),
                            "massiveEnSearchBeyondCaps": len(search_extra)},
        "browserActionDose": "candidate G (2026-12-15): 1233 derived rows via browser_action_rows() — AgentNet search150/goto100/click80/type50/play-scroll20, WebVoyager 200, AssistantBench dev 33, Mind2Web click300/type300; held-out rows never train (model/alternatives-rebalanced-report-2026-12-15.md)",
        "licences": "MASSIVE ur-PK/en-US CC-BY-4.0; RomanUrdu-NLP-Sentiment-Corpus Apache-2.0; RUEmoCorp; Multi-Persona Urdu Jokes CC-BY-4.0; AgentNet/OpenCUA MIT; WebVoyager Apache-2.0; AssistantBench dev Apache-2.0; Mind2Web CC-BY-4.0 derived labels only (docs/DATASETS.md)",
        "syntheticExamples": "model/synthetic-examples.jsonl + model/candidate-v65/synthetic-az-v65.jsonl (labelled synthetic; capped/weighted in training)",
        "trainingSeconds": seconds,
        "seed": T.SEED,
        "honestLimits": "Intent classifier only. Not a large language model: it does not write text or code and has no world knowledge. A user-chosen big model still does heavy reasoning.",
    }
    (ROOT / "model" / "kelik-mini-metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")

    def fmt(arr):
        return json.dumps(np.round(arr, 4).tolist())
    def fmt_compact(arr):
        return json.dumps(np.round(arr, 4).tolist(), separators=(",", ":"))

    # 6 embedding shards, same layout as v6.6
    shard = (len(vocab) + 5) // 6
    for i in range(6):
        part = E[i * shard:(i + 1) * shard]
        (ROOT / "src" / "agent" / f"kelik-mini-weights-{i + 1}.ts").write_text(
            f"/** Kelik Mini v{T.MODEL_VERSION.rsplit('.', 1)[0]} embeddings part {i + 1}/6 — GENERATED, do not edit. */ "
            f"export const KELIK_MINI_EMBEDDINGS_{i + 1}: readonly (readonly number[])[] = {fmt_compact(part)};\n")

    imports = "\n".join(
        f'import {{ KELIK_MINI_EMBEDDINGS_{i + 1} }} from "./kelik-mini-weights-{i + 1}.js";'
        for i in range(6))
    concat = ", ".join(f"...KELIK_MINI_EMBEDDINGS_{i + 1}" for i in range(6))
    ts = f'''/**
 * Kelik Mini weights — GENERATED by model/train_kelik_mini.py.
 * Do not edit by hand; retrain instead (free, local CPU, seconds).
 *
 * Kelik's own small model, trained from scratch on the Kelik command
 * dataset (English + Roman Urdu). {param_count} parameters,
 * held-out test accuracy {test_acc:.1%} on {n_test} unseen examples.
 * Intent classification only — not a large language model.
 */

{imports}

export const KELIK_MINI_INTENTS = {json.dumps(intents)} as const;

export const KELIK_MINI_VOCAB: readonly string[] = {json.dumps(vocab)};

export const KELIK_MINI_EMBED_DIM = {T.EMBED_DIM};
export const KELIK_MINI_HIDDEN_DIM = {T.HIDDEN_DIM};

/** Word embeddings, one row per vocabulary token. */
export const KELIK_MINI_EMBEDDINGS: readonly (readonly number[])[] = [{concat}];

export const KELIK_MINI_W1: readonly (readonly number[])[] = {fmt(W1)};
export const KELIK_MINI_B1: readonly number[] = {fmt(b1)};
export const KELIK_MINI_W2: readonly (readonly number[])[] = {fmt(W2)};
export const KELIK_MINI_B2: readonly number[] = {fmt(b2)};

export const KELIK_MINI_META = {{
  name: "kelik-mini",
  version: "{T.MODEL_VERSION}",
  parameters: {param_count},
  datasetExamples: {len(rows)},
  testAccuracy: {round(test_acc, 4)},
  trainedFromScratch: true,
  offline: true,
}} as const;
'''
    out = ROOT / "src" / "agent" / "kelik-mini-weights.ts"
    out.write_text(ts)
    print(f"wrote {out} ({out.stat().st_size} bytes) + 6 shards, version {T.MODEL_VERSION}", flush=True)


if __name__ == "__main__":
    main()
