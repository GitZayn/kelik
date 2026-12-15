#!/usr/bin/env python3
"""Periodic retrain from the CENTRAL learning dataset.

Zain's rule: the dataset does NOT live on user PCs. Consented
correction/outcome signals live in Zee Developers Cloudflare
(D1, cloud/accounts). This trainer (weekly workflow or by
hand) fetches them with the admin token, trains a candidate
Mini, evaluates candidate vs the shipped model on held-out
central signals (+ external held-out when available), and
publishes the artifact online ONLY if it is better. The
server enforces the same gate. A worse candidate is recorded
as rejected and users keep the shipped model.

Env:
  KELIK_LEARNING_URL          e.g. https://accounts.kelik.zee-developers.co.uk
  KELIK_LEARNING_ADMIN_TOKEN  Worker secret (never in the app)

Usage:
  python3 model/retrain_central.py            # fetch, train, gate, publish
  python3 model/retrain_central.py --check    # fetch + report only
  python3 model/retrain_central.py --signals-file fixture.json --check
"""
import argparse
import hashlib
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "model"))
from train_kelik_mini import (  # noqa: E402
    EMBED_DIM, build_dataset, clean_rows, evaluate_rows,
    new_external_rows, tokenize, train_model,
)

MIN_SIGNALS = 50
CORRECTION_WEIGHT = 8
OUTCOME_WEIGHT = 2


def fetch_signals(base: str, token: str) -> list[dict]:
    req = urllib.request.Request(
        base.rstrip("/") + "/admin/learning/signals?limit=5000",
        headers={"authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read()).get("signals", [])


def usable(signals: list[dict]) -> list[dict]:
    out = []
    for sig in signals:
        text = str(sig.get("text", "")).strip().lower()
        intent = str(sig.get("intent", ""))
        if text and intent and sig.get("kind") in ("correction", "outcome"):
            out.append({"kind": sig["kind"], "text": text, "intent": intent,
                        "meant": str(sig.get("meant", "")).strip().lower()})
    return out


def split_heldout(signals: list[dict]):
    """Deterministic 80/20 split by text hash — same split for
    candidate and baseline, held-out rows never train."""
    train, held = [], []
    for sig in signals:
        bucket = int(hashlib.sha256(sig["text"].encode()).hexdigest()[:8], 16) % 5
        (held if bucket == 0 else train).append(sig)
    return train, held


def weighted_rows(signals: list[dict]):
    rows = []
    for sig in signals:
        weight = CORRECTION_WEIGHT if sig["kind"] == "correction" else OUTCOME_WEIGHT
        rows.extend([(sig["text"], sig["intent"])] * weight)
        if sig["kind"] == "correction" and sig["meant"]:
            rows.extend([(sig["meant"], sig["intent"])] * weight)
    return rows


def load_shipped_weights():
    """Parse the shipped weights TS (JSON arrays) as baseline."""
    src = (ROOT / "src/agent/kelik-mini-weights.ts").read_text()
    def grab(name):
        m = re.search(rf"export const {name}[^=]*= (\[.*?\]);", src, re.S)
        return json.loads(m.group(1))
    vocab = grab("KELIK_MINI_VOCAB")
    params = [np.array(grab("KELIK_MINI_EMBEDDINGS"), float),
              np.array(grab("KELIK_MINI_W1"), float),
              np.array(grab("KELIK_MINI_B1"), float),
              np.array(grab("KELIK_MINI_W2"), float),
              np.array(grab("KELIK_MINI_B2"), float)]
    return params, vocab


def decide(candidate: dict, baseline: dict):
    if candidate["centralHeldoutAccuracy"] is None or baseline["centralHeldoutAccuracy"] is None:
        return False, "No held-out central evaluation."
    if candidate["centralHeldoutAccuracy"] <= baseline["centralHeldoutAccuracy"]:
        return False, "Candidate does not beat shipped model on held-out central signals."
    if candidate["testAccuracy"] < baseline["testAccuracy"] - 0.005:
        return False, "Candidate regresses on mixed test."
    if (candidate["externalAccuracy"] is not None and baseline["externalAccuracy"] is not None
            and candidate["externalAccuracy"] < baseline["externalAccuracy"] - 0.001):
        return False, "Candidate regresses on external held-out."
    return True, "Candidate beats shipped model with no regression."


def next_version(version: str) -> str:
    major, minor, patch = (int(x) for x in version.split("."))
    return f"{major}.{minor}.{patch + 1}"


def artifact_json(params, vocab, version: str) -> bytes:
    from train_kelik_mini import HIDDEN_DIM, TEMPLATES
    E, W1, b1, W2, b2 = params
    doc = {
        "version": version,
        "intents": sorted(TEMPLATES.keys()),
        "vocab": vocab,
        "embedDim": EMBED_DIM, "hiddenDim": HIDDEN_DIM,
        "embeddings": np.round(E, 4).tolist(),
        "w1": np.round(W1, 4).tolist(), "b1": np.round(b1, 4).tolist(),
        "w2": np.round(W2, 4).tolist(), "b2": np.round(b2, 4).tolist(),
    }
    return json.dumps(doc).encode()


def publish(base: str, token: str, version: str, artifact: bytes,
            metrics: dict, baseline: dict, signals_used: int):
    headers = {"authorization": f"Bearer {token}"}
    req = urllib.request.Request(
        base.rstrip("/") + f"/admin/model/artifact/{version}",
        data=artifact, method="PUT",
        headers={**headers, "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as res:
        uploaded = json.loads(res.read())
    body = json.dumps({
        "version": version, "sha256": uploaded["sha256"],
        "bytes": uploaded["bytes"], "metrics": metrics,
        "baseline": baseline, "signalsUsed": signals_used,
    }).encode()
    req = urllib.request.Request(
        base.rstrip("/") + "/admin/model/releases", data=body,
        headers={**headers, "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="fetch + report, do not train/publish")
    ap.add_argument("--signals-file", help="local fixture JSON instead of fetching (tests)")
    args = ap.parse_args()

    base = os.environ.get("KELIK_LEARNING_URL", "https://accounts.kelik.zee-developers.co.uk")
    token = os.environ.get("KELIK_LEARNING_ADMIN_TOKEN", "")
    if args.signals_file:
        signals = usable(json.loads(Path(args.signals_file).read_text()).get("signals", []))
    else:
        if not token:
            print("KELIK_LEARNING_ADMIN_TOKEN is not set — cannot read the central dataset. Skipping honestly.")
            return 0
        signals = usable(fetch_signals(base, token))

    train_signals, held_signals = split_heldout(signals)
    print(f"central signals={len(signals)} train={len(train_signals)} heldout={len(held_signals)}")
    if len(signals) < MIN_SIGNALS:
        print(f"Only {len(signals)} signals (<{MIN_SIGNALS}) — not retraining yet.")
        return 0
    if args.check:
        print("check only: enough signals to retrain.")
        return 0

    metrics_path = ROOT / "model/kelik-mini-metrics.json"
    shipped = json.loads(metrics_path.read_text())
    baseline_params, baseline_vocab = load_shipped_weights()
    held_rows = [(s["text"], s["intent"]) for s in held_signals]
    external_rows = new_external_rows(ROOT / "model/external-data", heldout=True)

    rows = clean_rows(build_dataset(
        np.random.default_rng(42), extra_rows=weighted_rows(train_signals)))
    params, vocab, test_acc, _per, _train_acc, _n_train, _n_test = train_model(rows)

    def metrics_for(p, v, mixed):
        central = evaluate_rows(p, v, held_rows)
        external = evaluate_rows(p, v, external_rows)
        return {
            "testAccuracy": round(mixed, 4),
            "centralHeldoutAccuracy": central["accuracy"],
            "externalAccuracy": external["accuracy"],
        }

    candidate = metrics_for(params, vocab, test_acc)
    baseline = metrics_for(baseline_params, baseline_vocab, shipped["testAccuracy"])
    ship, reason = decide(candidate, baseline)
    print(f"baseline={baseline}\ncandidate={candidate}\nship={ship}: {reason}")
    report = {"signals": len(signals), "baseline": baseline,
              "candidate": candidate, "ship": ship, "reason": reason}
    (ROOT / "model/learning-loop-report.json").write_text(json.dumps(report, indent=2) + "\n")
    if not ship:
        print("Candidate rejected — shipped model stays online.")
        return 0

    version = next_version(shipped["version"])
    artifact = artifact_json(params, vocab, version)
    result = publish(base, token, version, artifact, candidate, baseline, len(signals))
    print(f"published online: {result}")
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
