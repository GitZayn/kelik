"""Honest size/accuracy/speed benchmark for Kelik model tiers.

Trains the same mean-pool MLP family at several widths on the exact
Mini v6 dataset/split, then evaluates on the mixed held-out split and
the real external held-out rows (HWU64 test + held-out OASST1 /
RUEmoCorp / Mind2Web samples). Synthetic rows are in training only;
external evaluation rows are real and were never trained on.

This answers Zain's question: if Kelik may use up to ~1 GB, does a
bigger intent model actually get better, and what does it cost?
"""
import json
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

import train_kelik_mini as base

ROOT = Path(__file__).resolve().parent.parent
TIERS = [
    # name, embed, hidden, vocab cap, min freq (word, bigram/char), epochs
    ("mini-bundled", 64, 128, 12_000, (2, 4), 60),
    ("plus-optional", 128, 256, 30_000, (1, 2), 60),
    ("max-optional", 256, 512, 60_000, (1, 1), 60),
]


def split(rows, seed=42):
    rng = np.random.default_rng(seed)
    by = defaultdict(list)
    for row in rows:
        by[row[1]].append(row)
    train, test = [], []
    for rs in by.values():
        idx = rng.permutation(len(rs))
        cut = int(len(rs) * 0.85)
        train += [rs[j] for j in idx[:cut]]
        test += [rs[j] for j in idx[cut:]]
    return train, test


def run_tier(name, embed, hidden, cap, min_freq, epochs, train_rows, test_rows, external_rows):
    intents = sorted(base.TEMPLATES.keys())
    intent_index = {n: i for i, n in enumerate(intents)}
    freq = Counter()
    for text, _ in train_rows:
        freq.update(set(base.tokenize(text)))
    vocab = [t for t, c in freq.most_common()
             if c >= (min_freq[1] if "_" in t or "#" in t else min_freq[0])][:cap]
    vocab.sort()
    vi = {t: i for i, t in enumerate(vocab)}

    def encode(rows):
        idx, seg, lens = [], [], []
        for n, (text, _) in enumerate(rows):
            e = [vi[t] for t in base.tokenize(text) if t in vi]
            idx += e
            seg += [n] * len(e)
            lens.append(max(1, len(e)))
        return (np.array(idx), np.array(seg), np.array(lens, np.float32),
                np.array([intent_index[i] for _, i in rows]))

    tri, trseg, trlen, train_y = encode(train_rows)
    tei, teseg, telen, test_y = encode(test_rows)
    counts = np.bincount(trseg, minlength=len(train_rows))
    starts = np.concatenate([[0], np.cumsum(counts)])
    rng = np.random.default_rng(42)
    E = rng.normal(0, 0.5 / np.sqrt(embed), (len(vocab), embed)).astype(np.float32)
    W1 = rng.normal(0, 1 / np.sqrt(embed), (embed, hidden)).astype(np.float32)
    b1 = np.zeros(hidden, np.float32)
    W2 = rng.normal(0, 1 / np.sqrt(hidden), (hidden, len(intents))).astype(np.float32)
    b2 = np.zeros(len(intents), np.float32)
    params = [E, W1, b1, W2, b2]
    m = [np.zeros_like(x) for x in params]
    v = [np.zeros_like(x) for x in params]
    cnt = np.bincount(train_y, minlength=len(intents)).astype(float)
    cw = np.clip(np.sqrt(cnt.mean() / np.maximum(cnt, 1)), 0.5, 3.0).astype(np.float32)

    def forward(idx, seg, lens, n):
        pooled = np.zeros((n, embed), np.float32)
        if len(idx):
            np.add.at(pooled, seg, E[idx])
        pooled /= lens[:, None]
        hid = np.tanh(pooled @ W1 + b1)
        logits = hid @ W2 + b2
        logits -= logits.max(axis=1, keepdims=True)
        probs = np.exp(logits)
        probs /= probs.sum(axis=1, keepdims=True)
        return pooled, hid, probs

    started = time.time()
    step = 0
    n = len(train_rows)
    for _ in range(epochs):
        order = rng.permutation(n)
        for s0 in range(0, n, 1024):
            step += 1
            sel = order[s0:s0 + 1024]
            parts = [tri[starts[i]:starts[i + 1]] for i in sel]
            idx = np.concatenate(parts) if parts else np.array([], int)
            seg = np.repeat(np.arange(len(sel)), [len(x) for x in parts])
            lens, ys = trlen[sel], train_y[sel]
            pooled, hid, probs = forward(idx, seg, lens, len(sel))
            dlogits = probs.copy()
            dlogits[np.arange(len(ys)), ys] -= 1
            dlogits *= cw[ys][:, None]
            dlogits /= len(ys)
            grads = [None, None, None, None, None]
            grads[3] = hid.T @ dlogits + base.WEIGHT_DECAY * W2
            grads[4] = dlogits.sum(axis=0)
            dhid = (dlogits @ W2.T) * (1 - hid ** 2)
            grads[1] = pooled.T @ dhid + base.WEIGHT_DECAY * W1
            grads[2] = dhid.sum(axis=0)
            dpooled = dhid @ W1.T
            # Sparse embedding gradient: only touched rows.
            if len(idx):
                uniq, inverse = np.unique(idx, return_inverse=True)
                dE = np.zeros((len(uniq), embed), np.float32)
                np.add.at(dE, inverse, (dpooled / lens[:, None])[seg])
            else:
                uniq, dE = np.array([], int), np.zeros((0, embed), np.float32)
            lr = base.LR
            for j in range(1, 5):
                g = grads[j]
                m[j] = 0.9 * m[j] + 0.1 * g
                v[j] = 0.999 * v[j] + 0.001 * g ** 2
                params[j] -= lr * (m[j] / (1 - 0.9 ** step)) / (np.sqrt(v[j] / (1 - 0.999 ** step)) + 1e-8)
            if len(uniq):
                m[0][uniq] = 0.9 * m[0][uniq] + 0.1 * dE
                v[0][uniq] = 0.999 * v[0][uniq] + 0.001 * dE ** 2
                E[uniq] -= lr * (m[0][uniq] / (1 - 0.9 ** step)) / (np.sqrt(v[0][uniq] / (1 - 0.999 ** step)) + 1e-8)
    train_seconds = time.time() - started

    def accuracy(rows, encoded=None):
        idx, seg, lens, y = encoded or encode(rows)
        pred = forward(idx, seg, lens, len(rows))[2].argmax(axis=1)
        return float((pred == y).mean())

    ext_encoded = encode(external_rows)
    t0 = time.perf_counter()
    for _ in range(20):
        forward(ext_encoded[0], ext_encoded[1], ext_encoded[2], len(external_rows))
    infer_ms = (time.perf_counter() - t0) * 1000 / (20 * len(external_rows))
    parameters = int(sum(x.size for x in params))
    return {
        "tier": name,
        "embedDim": embed,
        "hiddenDim": hidden,
        "vocabulary": len(vocab),
        "parameters": parameters,
        "fp16MB": round(parameters * 2 / 1_000_000, 2),
        "int8MB": round(parameters / 1_000_000, 2),
        "epochs": epochs,
        "trainSeconds": round(train_seconds, 1),
        "mixedHeldoutAccuracy": round(accuracy(test_rows, (tei, teseg, telen, test_y)), 4),
        "externalRealHeldoutAccuracy": round(accuracy(external_rows, ext_encoded), 4),
        "externalRealHeldoutExamples": len(external_rows),
        "batchInferenceMsPerRequest": round(infer_ms, 4),
    }


def main():
    rng = np.random.default_rng(42)
    rows = base.clean_rows(base.build_dataset(rng, external=True))
    train_rows, test_rows = split(rows)
    external = base.new_external_rows(ROOT / "model" / "external-data", heldout=True)
    results = []
    for tier in TIERS:
        result = run_tier(*tier, train_rows, test_rows, external)
        print(json.dumps(result), flush=True)
        results.append(result)
    out = {
        "datasetExamples": len(rows),
        "trainExamples": len(train_rows),
        "mixedHeldoutExamples": len(test_rows),
        "note": "Same data/split for every tier. External rows are real held-out data, never trained on. Larger intent models are still classifiers, not language models; a ~1GB tier only makes sense for a generative local brain, which needs far more training data/compute than an intent head.",
        "tiers": results,
    }
    (ROOT / "model" / "model-tier-benchmark.json").write_text(json.dumps(out, indent=2) + "\n")
    print("wrote model/model-tier-benchmark.json")


if __name__ == "__main__":
    main()
