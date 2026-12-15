#!/usr/bin/env python3
"""Add Roman Urdu spelling-variant rows to the TRAIN split only.

Variants are derived exclusively from existing train rows, so no variant
family can leak into the synthetic test split (exact-text checked against
test as a second guard). Deterministic, stdlib only.
"""
import json, random, re, collections, pathlib

HERE = pathlib.Path(__file__).parent
FULL = HERE / "browser-intent-ur-2026-12-15.jsonl"
TRAIN = HERE / "browser-intent-ur-2026-12-15.train.jsonl"
TEST = HERE / "browser-intent-ur-2026-12-15.test.jsonl"

# canonical -> attested/plausible Roman Urdu spelling variants (no fixed spelling)
VARIANTS = {
    "kholo": ["khol do", "kholen", "khlo", "kholde"],
    "khol do": ["kholo", "khlo"],
    "karo": ["krdo", "kar do", "kardo", "kro"],
    "chalao": ["chla do", "chalado", "chlao"],
    "likho": ["likh do", "likhdo"],
    "bharo": ["bhar do", "bhrdo"],
    "search": ["sarch", "searh", "serch"],
    "click": ["klik", "clik"],
    "subscribe": ["subcribe", "subscrib"],
    "registration": ["regitration", "registeration"],
    "dikhao": ["dikha do", "dikhaao"],
    "neeche": ["nichy", "niche", "neechy"],
    "upar": ["oper", "oopar"],
    "video": ["vedio", "vdeo"],
    "youtube": ["yutube", "utube"],
    "facebook": ["facbook", "facebok"],
    "gaana": ["gana", "ganna"],
    "jao": ["jaao", "jao na"],
    "band": ["bnd"],
    "form": ["farm"],
    "chrome": ["crome", "chrom"],
    "google": ["gogle", "googel"],
    "sign in": ["signin", "sine in"],
    "mouse": ["maus", "mose"],
    "live": ["laiv"],
    "song": ["sng"],
    "page": ["paj", "peg"],
    "scroll": ["scrol", "iskrol"],
}
MAX_PER_PAIR = 6  # cap each canonical->variant pair so one family can't dominate


def load(p):
    return [json.loads(l) for l in p.read_text().splitlines() if l.strip()]


def main():
    full, train, test = load(FULL), load(TRAIN), load(TEST)
    # strip previously-added variant rows so reruns are idempotent
    train = [r for r in train if not r.get("variant_of")]
    full = [r for r in full if not r.get("variant_of")]
    test_texts = {r["text"].lower() for r in test}
    seen = {r["text"].lower() for r in full}
    rng = random.Random(46)
    pair_counts = collections.Counter()
    new_rows = []
    candidates = []
    for row in train:  # TRAIN ONLY — variant families never touch test
        low = row["text"].lower()
        for canon, variants in VARIANTS.items():
            if re.search(rf"\b{re.escape(canon)}\b", low):
                for var in variants:
                    candidates.append((row, canon, var))
    rng.shuffle(candidates)
    for row, canon, var in candidates:
        if pair_counts[(canon, var)] >= MAX_PER_PAIR:
            continue
        text = re.sub(rf"\b{re.escape(canon)}\b", var, row["text"].lower(), count=1)
        if text in seen or text in test_texts:
            continue
        seen.add(text)
        pair_counts[(canon, var)] += 1
        new = dict(row)
        new.update(text=text, group=row["group"] + "-var",
                   variant_of=row["text"], variant=f"{canon}->{var}",
                   synthetic=True)
        new_rows.append(new)
    train_out = train + new_rows
    full_out = full + new_rows
    for path, rows in [(TRAIN, train_out), (FULL, full_out)]:
        path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n")
    print(f"variant rows added (train only): {len(new_rows)}")
    print(f"train: {len(train)} -> {len(train_out)} | full: {len(full)} -> {len(full_out)} | test unchanged: {len(test)}")
    print("pair coverage:")
    for (canon, var), n in sorted(pair_counts.items()):
        print(f"  {canon} -> {var}: {n}")
    # leak guard proof
    assert not ({r['text'].lower() for r in new_rows} & test_texts), "LEAK into test"
    print("leak check: 0 variant texts in test split")


if __name__ == "__main__":
    main()
