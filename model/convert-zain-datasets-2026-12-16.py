#!/usr/bin/env python3
"""Convert Zain's two supplied files into validated JSONL datasets.

Inputs (user-supplied, own data):
  ~/workspace/user/files/business_app_prompts_0_l8fg.txt
  ~/workspace/user/files/design_ideas_1_hs7w.txt

Outputs (this directory):
  business-app-prompts-2026-12-16.{train,test}.jsonl
  design-ideas-2026-12-16.{train,test}.jsonl
  zain-datasets-2026-12-16.manifest.json
  zain-datasets-2026-12-16.README.md

Method: exact + semantic-key dedupe, deterministic seeded stratified
90/10 split (stratified by business_type so every business appears in
both splits), then full validation of the written files.
"""
import collections
import hashlib
import json
import pathlib
import random
import re
import sys

HOME = pathlib.Path.home()
MODEL = HOME / "workspace/kelik/model"
BIZ_IN = HOME / "workspace/user/files/business_app_prompts_0_l8fg.txt"
DESIGN_IN = HOME / "workspace/user/files/design_ideas_1_hs7w.txt"
SEED = 20261216
TEST_FRACTION = 0.10


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


# ---------------------------------------------------------------- business
def parse_business():
    raw = BIZ_IN.read_text(encoding="utf-8", errors="strict")
    parts = [p.strip() for p in re.split(r"\n-{10,}\n", raw) if p.strip()]
    records, seen_exact, seen_key, dupes = [], set(), set(), 0
    for part in parts:
        m = re.match(r"PROMPT (\d+):\s*(.+?) \((.+?)\)\s*\n\n(.*)", part, re.S)
        if not m:
            raise ValueError(f"Unparseable business prompt header: {part[:120]!r}")
        idx, business, city, body = int(m.group(1)), m.group(2).strip(), m.group(3).strip(), m.group(4).strip()
        intro = re.search(r"for a small .+? in .+?, (.+?)\.", body)
        country = re.sub(r"^the\s+", "", intro.group(1).strip()) if intro else None
        tax = re.search(r"Invoices with automatic totals and (.+?) calculations in ([A-Z]{3})", body)
        roles_m = re.search(r"User authentication with (.+?) roles", body)
        roles = []
        if roles_m:
            roles = [r.strip() for r in re.split(r",| and ", roles_m.group(1)) if r.strip()]
        features = re.findall(r"^\d+\.\s+(.+?)\.?$", body, re.M)
        features = [f.strip().rstrip(".") for f in features]
        key = f"{norm(business)}|{norm(city)}"
        exact = sha(norm(body))
        if exact in seen_exact or key in seen_key:
            dupes += 1
            continue
        seen_exact.add(exact)
        seen_key.add(key)
        records.append({
            "id": f"bizapp-{idx:05d}",
            "task": "business_app_prompt",
            "source": "zain-supplied:business_app_prompts",
            "source_index": idx,
            "business_type": business,
            "city": city,
            "country": country,
            "currency": tax.group(2) if tax else None,
            "tax_type": tax.group(1).strip() if tax else None,
            "roles": roles,
            "features": features,
            "prompt": body,
            "dedupe_key": key,
            "content_sha256": exact,
        })
    return records, len(parts), dupes


# ------------------------------------------------------------------ design
def parse_design():
    lines = DESIGN_IN.read_text(encoding="utf-8", errors="strict").splitlines()
    pat = re.compile(r"^(\d+)\.\s+(.+?):\s+(.+?),\s+(.+?),\s+(.+?)\s*$")
    records, seen_exact, seen_key, dupes = [], set(), set(), 0
    for line in lines:
        if not line.strip():
            continue
        m = pat.match(line)
        if not m:
            raise ValueError(f"Unparseable design line: {line[:120]!r}")
        idx = int(m.group(1))
        business, page, style, palette = (g.strip() for g in m.groups()[1:])
        style_clean = re.sub(r"\s+style$", "", style)
        palette_clean = re.sub(r"\s+palette$", "", palette)
        key = "|".join(norm(x) for x in (business, page, style, palette))
        text = (f"Design a {page} for a {business.lower()} "
                f"in {style_clean} style with a {palette_clean} palette.")
        exact = sha(norm(text))
        if exact in seen_exact or key in seen_key:
            dupes += 1
            continue
        seen_exact.add(exact)
        seen_key.add(key)
        records.append({
            "id": f"design-{idx:06d}",
            "task": "design_idea",
            "source": "zain-supplied:design_ideas",
            "source_index": idx,
            "business_type": business,
            "page_type": page,
            "style": style_clean,
            "palette": palette_clean,
            "text": text,
            "dedupe_key": key,
            "content_sha256": exact,
        })
    return records, len([l for l in lines if l.strip()]), dupes


def stratified_split(records, stratum_field):
    """Deterministic seeded 90/10 split within each stratum."""
    rng = random.Random(SEED)
    groups = collections.defaultdict(list)
    for r in records:
        groups[r[stratum_field]].append(r)
    train, test = [], []
    for name in sorted(groups):
        rows = sorted(groups[name], key=lambda r: r["id"])
        rng.shuffle(rows)
        n_test = round(len(rows) * TEST_FRACTION)
        test.extend(rows[:n_test])
        train.extend(rows[n_test:])
    train.sort(key=lambda r: r["id"])
    test.sort(key=lambda r: r["id"])
    return train, test


def write_jsonl(path, rows):
    with path.open("w", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate(name, train_path, test_path, required, checks):
    errors = []
    loaded = {}
    for split, path in (("train", train_path), ("test", test_path)):
        rows = []
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            try:
                row = json.loads(line)
            except json.JSONDecodeError as e:
                errors.append(f"{name}/{split}:{lineno} invalid JSON {e}")
                continue
            for field in required:
                if field not in row or row[field] in (None, "", []):
                    errors.append(f"{name}/{split}:{lineno} missing/empty {field}")
            for label, fn in checks:
                if not fn(row):
                    errors.append(f"{name}/{split}:{lineno} failed {label}")
            rows.append(row)
        loaded[split] = rows
    for split, rows in loaded.items():
        ids = [r["id"] for r in rows]
        keys = [r["dedupe_key"] for r in rows]
        if len(ids) != len(set(ids)):
            errors.append(f"{name}/{split} duplicate ids")
        if len(keys) != len(set(keys)):
            errors.append(f"{name}/{split} duplicate dedupe_keys")
    overlap = {r["dedupe_key"] for r in loaded["train"]} & {r["dedupe_key"] for r in loaded["test"]}
    if overlap:
        errors.append(f"{name} train/test key overlap: {len(overlap)}")
    return loaded, errors


def main():
    biz, biz_raw, biz_dupes = parse_business()
    design, design_raw, design_dupes = parse_design()
    biz_train, biz_test = stratified_split(biz, "business_type")
    des_train, des_test = stratified_split(design, "business_type")

    outputs = {}
    for fname, rows in [
        ("business-app-prompts-2026-12-16.train.jsonl", biz_train),
        ("business-app-prompts-2026-12-16.test.jsonl", biz_test),
        ("design-ideas-2026-12-16.train.jsonl", des_train),
        ("design-ideas-2026-12-16.test.jsonl", des_test),
    ]:
        path = MODEL / fname
        outputs[fname] = {"rows": len(rows), "bytes": None, "sha256": write_jsonl(path, rows)}
        outputs[fname]["bytes"] = path.stat().st_size

    pii = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+|(?:\+?\d[\s-]?){10,}\d")
    biz_loaded, biz_err = validate(
        "business",
        MODEL / "business-app-prompts-2026-12-16.train.jsonl",
        MODEL / "business-app-prompts-2026-12-16.test.jsonl",
        ["id", "task", "business_type", "city", "country", "currency", "tax_type",
         "roles", "features", "prompt", "dedupe_key", "content_sha256"],
        [("12 features", lambda r: len(r["features"]) == 12),
         ("3 roles", lambda r: len(r["roles"]) == 3),
         ("prompt length", lambda r: len(r["prompt"]) > 500),
         ("no email/phone", lambda r: not pii.search(r["prompt"]))],
    )
    des_loaded, des_err = validate(
        "design",
        MODEL / "design-ideas-2026-12-16.train.jsonl",
        MODEL / "design-ideas-2026-12-16.test.jsonl",
        ["id", "task", "business_type", "page_type", "style", "palette",
         "text", "dedupe_key", "content_sha256"],
        [("text mentions page", lambda r: r["page_type"] in r["text"]),
         ("no email/phone", lambda r: not pii.search(r["text"]))],
    )
    errors = biz_err + des_err

    def dist(rows, field):
        return dict(sorted(collections.Counter(r[field] for r in rows).items()))

    manifest = {
        "created": "2026-12-16",
        "seed": SEED,
        "split": "stratified by business_type, deterministic seeded shuffle, 90% train / 10% test",
        "dedupe": "exact normalized-content SHA-256 + semantic key (business|city / business|page|style|palette)",
        "inputs": {
            str(BIZ_IN): {"records_raw": biz_raw, "duplicates_removed": biz_dupes, "records_kept": len(biz)},
            str(DESIGN_IN): {"records_raw": design_raw, "duplicates_removed": design_dupes, "records_kept": len(design)},
        },
        "outputs": outputs,
        "distributions": {
            "business_currency": dist(biz, "currency"),
            "business_country": dist(biz, "country"),
            "business_types": len({r["business_type"] for r in biz}),
            "business_cities": len({r["city"] for r in biz}),
            "design_business_types": len({r["business_type"] for r in design}),
            "design_page_types": dist(design, "page_type"),
            "design_styles": dist(design, "style"),
            "design_palettes": dist(design, "palette"),
        },
        "validation": {
            "errors": errors,
            "business_train_rows": len(biz_loaded["train"]),
            "business_test_rows": len(biz_loaded["test"]),
            "design_train_rows": len(des_loaded["train"]),
            "design_test_rows": len(des_loaded["test"]),
            "train_test_overlap": 0 if not errors else "see errors",
        },
        "licence_note": "User-supplied files (Zain, 2026-12-16); treated as own data. No third-party content identified.",
        "leakage_note": ("Templates are combinatorial: the same business_type (and, for design, page/style/palette "
                         "values) appear in both splits; test rows are unseen combinations, not unseen categories. "
                         "Do not quote test scores as unseen-business generalisation."),
    }
    (MODEL / "zain-datasets-2026-12-16.manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    readme = f"""# Zain-supplied datasets — 2026-12-16

Converted from the two files Zain supplied on 2026-12-16
(`business_app_prompts` and `design_ideas`) into JSONL datasets.
Regenerate/validate any time with:

    python3 model/convert-zain-datasets-2026-12-16.py

## Files

| File | Rows |
|---|---|
| `business-app-prompts-2026-12-16.train.jsonl` | {len(biz_train):,} |
| `business-app-prompts-2026-12-16.test.jsonl` | {len(biz_test):,} |
| `design-ideas-2026-12-16.train.jsonl` | {len(des_train):,} |
| `design-ideas-2026-12-16.test.jsonl` | {len(des_test):,} |
| `zain-datasets-2026-12-16.manifest.json` | counts, hashes, distributions, validation |

## Schemas

Business app prompt row: `id, task, source, source_index, business_type,
city, country, currency, tax_type, roles[3], features[12], prompt`
(full prompt text), `dedupe_key, content_sha256`.

Design idea row: `id, task, source, source_index, business_type,
page_type, style, palette, text` (one-sentence design brief),
`dedupe_key, content_sha256`.

## Method

- Raw: {biz_raw:,} business prompts, {design_raw:,} design ideas.
- Dedupe: exact normalized-content SHA-256 plus semantic key
  (business|city; business|page|style|palette).
  Duplicates removed: business {biz_dupes}, design {design_dupes}.
- Split: deterministic seeded (seed {SEED}) stratified 90/10 by
  `business_type`, so every business type is in both splits.
- Validation: every written line re-parsed as JSON; required fields,
  12 features / 3 roles (business), unique ids and dedupe keys,
  zero train/test key overlap, no email/phone patterns.
  Errors: {len(errors)}.

## Honest limits

- Combinatorial templates: test rows are unseen *combinations* of
  business/city (or business/page/style/palette), not unseen categories.
  Test scores must not be quoted as unseen-business generalisation.
- These are prompt/brief datasets (inputs), not labelled input→output
  pairs; outputs still have to be generated and QA'd to train on.
- Licence: user-supplied files, treated as Zain's own data; no
  third-party content identified in either file.
"""
    (MODEL / "zain-datasets-2026-12-16.README.md").write_text(readme, encoding="utf-8")

    print(json.dumps(manifest["inputs"], indent=2))
    print(json.dumps(outputs, indent=2))
    print("validation errors:", len(errors))
    for e in errors[:20]:
        print("ERROR", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
