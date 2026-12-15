#!/usr/bin/env python3
"""Build Mind2Web *derived-label* examples for Kelik Mini (2026-12-15).

Zain decision 2026-12-15 ("karo istamal mind2web"), within the audit
guardrails in model/browser-agent-dataset-audit-2026-12-15.md:

- TRAIN split ONLY (1,009 tasks). Test splits are eval-only forever:
  never trained on, and this script never downloads them. The split is
  hard-coded to "train"; there is no flag to change it.
- DERIVED labels ONLY: task instruction + action type
  (CLICK / TYPE / SELECT) + target element name/role pattern.
  No raw or cleaned HTML and no screenshots are read into any output,
  prompt, test set or repo file. The datasets-server rows payload
  contains HTML fields server-side; they are processed in memory only
  (this script never accesses those keys), discarded with the row,
  and never written anywhere in the workspace.
- Personal-looking typed/selected values (names, emails, phones,
  cards, values typed into personal fields) are masked before any
  use; the summary counts how many were masked and why.
- Attribution (CC BY 4.0): Mind2Web, OSU NLP Group,
  https://huggingface.co/datasets/osunlp/Mind2Web
  "This work is licensed under a Creative Commons Attribution 4.0
  International License."
  See docs/DATASETS.md and docs/KELIK-MINI.md (credits).
- Lawyer review is still open before any commercial / Play Store
  release. This script and its output are not a legal clearance.
- Kelik is an English-primary world product; Roman Urdu is a bonus,
  never a blocker or gate. Mind2Web's English derived action-choice
  patterns are the main external signal for English browser
  commands.

Access route: Hugging Face datasets-server rows API,
osunlp/Mind2Web, config "default", split "train", streamed in small
pages and discarded page by page. If the network is blocked the
script fails loudly with the exact error; it never invents rows.

Usage:
  python3 scripts/build-mind2web-derived.py \
      [--output model/mind2web-derived-2026-12-15.jsonl] \
      [--summary model/mind2web-derived-summary.json] \
      [--limit-tasks N]   # debugging only; default = all 1,009
  python3 scripts/build-mind2web-derived.py --self-test
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures
import gzip
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET = "osunlp/Mind2Web"
CONFIG = "default"
SPLIT = "train"  # hard-coded: test splits are never downloaded
EXPECTED_TASKS = 1009
ROWS_API = "https://datasets-server.huggingface.co/rows"
LICENCE_LINE = (
    "This work is licensed under a Creative Commons Attribution 4.0 "
    "International License."
)
DATASET_CARD = "https://huggingface.co/datasets/osunlp/Mind2Web"
PAGE = 5           # rows per request (payloads are HTML-heavy)
WORKERS = 3        # modest concurrency; each page derived + discarded
                   # immediately (holding raw pages OOM-killed a run
                   # at ~680/1,009 tasks on 2026-12-15)

# ---------------------------------------------------------------- masking

EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
# phone / card / ssn-like digit runs (separators allowed)
PHONE_RE = re.compile(r"\+?\d[\d\s().-]{6,}\d")
CARD_RE = re.compile(r"\b(?:\d[ -]?){13,19}\b")
SSN_RE = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
LONG_DIGITS_RE = re.compile(r"\d{7,}")
PERSONAL_FIELD_RE = re.compile(
    r"\b(first|last|full|middle)?\s*name\b|\be-?mail\b|\bphone\b|\bmobile\b"
    r"|\btelephone\b|\baddress\b|\bstreet\b|\bzip\b|\bpostal\b|\bpassword\b"
    r"|\buser\s?name\b|\bssn\b|social security|\bcard\b|\baccount\b"
    r"|\bdate of birth\b|\bbirth\b|\bdob\b|\bpassport\b|\blicen[cs]e\b",
    re.IGNORECASE,
)
# Two/three Titlecase words look like a person name when typed.
# Over-masking a Titlecase search query is acceptable (privacy first);
# the action-choice signal survives. Applied to TYPE values only,
# never to SELECT options (e.g. "Economy Plus" is not a person).
NAME_LIKE_RE = re.compile(r"^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}$")
NAME_INTRO_RE = re.compile(
    r"\b((?i:my name is|name is|i am|i'm|guest name:?|sign|book(?:ing)? for|for"
    r"|named|passenger is|guest is|user is|employer'?s name is|contact))\s+"
    r"([A-Z][A-Za-z]+\s+(?:[A-Z][A-Za-z]+|[A-Z]{2}))\b"
)
NAME_START_RE = re.compile(
    r"^([A-Z][a-z]+\s+[A-Z][a-z]+)\s+(wants|needs|is|has)\b")
ZIP_RE = re.compile(r"\b(zip(?: code)?(?: is|:)?)\s*\d{5}(?:-\d{4})?", re.IGNORECASE)
STREET_RE = re.compile(
    r"\b\d{1,6}\s+(?:[A-Za-z]+\s+){0,3}"
    r"(?i:street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln)\b")


def mask_contacts(text: str) -> tuple[str, bool]:
    """Mask email/phone/card/ssn patterns anywhere in free text."""
    out, changed = text, False
    for regex, repl in (
        (EMAIL_RE, "[email]"),
        (SSN_RE, "[masked]"),
        (CARD_RE, "[masked]"),
        (PHONE_RE, "[phone]"),
    ):
        out, n = regex.subn(repl, out)
        changed = changed or n > 0
    return out, changed


def mask_instruction(text: str) -> tuple[str, bool]:
    out, changed = mask_contacts(" ".join(str(text).split())[:300])
    for regex, repl in (
        (ZIP_RE, r"\1 [masked]"),
        (STREET_RE, "[masked address]"),
        (NAME_INTRO_RE, r"\1 [masked]"),
        (NAME_START_RE, r"[masked] \2"),
    ):
        out, n = regex.subn(repl, out)
        changed = changed or n > 0
    return out, changed


def mask_value(value: str, action: str, target_name: str) -> tuple[str | None, str | None]:
    """Return (value_to_use, mask_reason). value_to_use is None when the
    whole value is masked; mask_reason is None when nothing was masked."""
    v = " ".join(str(value or "").split()).strip(" \"'")[:60]
    if not v:
        return None, None
    if EMAIL_RE.search(v):
        return None, "email"
    if SSN_RE.search(v) or CARD_RE.search(v) or LONG_DIGITS_RE.search(v):
        return None, "digits"
    if re.fullmatch(r"\d{5}(?:-\d{4})?", v) or STREET_RE.search(v):
        return None, "address"
    if PHONE_RE.fullmatch(v):
        return None, "phone"
    if PERSONAL_FIELD_RE.search(target_name or ""):
        return None, "personal-field"
    if action == "TYPE" and NAME_LIKE_RE.match(v):
        return None, "name-like"
    cleaned, changed = mask_contacts(v)
    if changed:
        return cleaned, "contact-pattern"
    return v, None


# ---------------------------------------------------------------- parsing

REPR_RE = re.compile(
    r"^\[([^\]]+)\]\s*(.*?)\s*->\s*(CLICK|TYPE|SELECT)(?::\s*(.*))?$",
    re.DOTALL,
)


def parse_repr(repr_text: str) -> tuple[str, str] | None:
    """'[button]  Search -> CLICK' -> ('button', 'Search'). Derived only."""
    m = REPR_RE.match(" ".join(str(repr_text).split()))
    if not m:
        return None
    role = m.group(1).strip().lower()
    name = re.sub(r"[\ue000-\uf8ff]", "", m.group(2))
    name = " ".join(name.split()).strip(" .(&:*-")[:80].rstrip(" (&:*-")
    name, _ = mask_contacts(name)
    return role, name


def derived_text(action: str, role: str, name: str, value: str | None) -> str:
    target = f"the {name.lower()} {role}" if name else f"the {role}"
    shown = value.lower() if value else "[masked]"
    if action == "CLICK":
        return f"click {target}"
    if action == "TYPE":
        return f"type {shown} in {target}"
    return f"select {shown} from {target}"  # SELECT


INTENT = {"CLICK": "mouse_control", "TYPE": "keyboard_type",
          "SELECT": "mouse_control"}
BROWSER_ACTION = {"CLICK": "click", "TYPE": "type", "SELECT": "click"}


def derive_task(task_index: int, row: dict, stats: collections.Counter,
                mask_reasons: collections.Counter) -> list[dict]:
    """Extract derived labels from one train task. Only the instruction,
    action reprs and operation labels are touched; HTML keys in the
    payload are never accessed and die with `row`."""
    instruction, instr_masked = mask_instruction(row.get("confirmed_task", ""))
    if instr_masked:
        stats["masked_instructions"] += 1
    reprs = row.get("action_reprs") or []
    actions = row.get("actions") or []
    out = []
    for step, action in enumerate(actions):
        operation = action.get("operation") or {}
        op = str(operation.get("op") or "").upper()
        if op not in INTENT:
            stats[f"skipped_op_{op or 'missing'}"] += 1
            continue
        parsed = parse_repr(reprs[step]) if step < len(reprs) else None
        role, name = parsed if parsed else ("element", "")
        if not name:
            stats["empty_target_name"] += 1
        raw_value = operation.get("value") if op in ("TYPE", "SELECT") else None
        value, reason = (mask_value(raw_value, op, name)
                         if raw_value is not None else (None, None))
        if reason:
            stats["masked_values"] += 1
            mask_reasons[reason] += 1
        stats[f"action_{op}"] += 1
        stats[f"role_{role}"] += 1
        out.append({
            "source": "mind2web-train-derived",
            "licence": "CC-BY-4.0",
            "attribution": f"Mind2Web (OSU NLP Group) {DATASET_CARD} — {LICENCE_LINE}",
            "split": SPLIT,
            "task_index": task_index,
            "step_index": step,
            "instruction": instruction,
            "action": op,
            "target_role": role,
            "target_name": name or None,
            "value": value,
            "value_masked": reason is not None,
            "text": derived_text(op, role, name, value),
            "intent": INTENT[op],
            "browser_action": BROWSER_ACTION[op],
            "pattern": (f"{op} [{role}] <target>"
                        + (" <value>" if op in ("TYPE", "SELECT") else "")),
        })
    return out


# ---------------------------------------------------------------- fetching

def fetch_page(offset: int, length: int) -> dict:
    query = urllib.parse.urlencode({
        "dataset": DATASET, "config": CONFIG, "split": SPLIT,
        "offset": offset, "length": length,
    })
    url = f"{ROWS_API}?{query}"
    last_error: Exception | None = None
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": "kelik-mind2web-derived/1.0 (train split, derived labels only)",
                "Accept-Encoding": "gzip",
            })
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
            return json.loads(raw)
        except urllib.error.HTTPError as e:
            last_error = e
            if e.code == 429:
                wait = int(e.headers.get("Retry-After") or 30)
                print(f"offset {offset}: HTTP 429, waiting {wait}s", file=sys.stderr)
                time.sleep(wait)
                continue
            if e.code < 500:
                raise
            time.sleep(2 ** attempt)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last_error = e
            time.sleep(2 ** attempt)
    raise RuntimeError(f"rows API failed at offset {offset}: {last_error!r}")


def build(output: Path, limit_tasks: int | None) -> dict:
    total_tasks = limit_tasks or EXPECTED_TASKS
    offsets = list(range(0, total_tasks, PAGE))
    stats: collections.Counter = collections.Counter()
    mask_reasons: collections.Counter = collections.Counter()
    derived: list[dict] = []
    tasks_seen = 0
    started = time.time()
    # Windowed submission: only a few pages in flight, each derived and
    # discarded (HTML included) before more are fetched. Submitting all
    # pages at once retains every completed payload inside its Future
    # and OOM-killed two runs (~575-680/1,009 tasks, 2026-12-15).
    import gc
    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as pool:
        pending: dict = {}
        next_offset = iter(offsets)

        def submit_next() -> bool:
            try:
                off = next(next_offset)
            except StopIteration:
                return False
            pending[pool.submit(fetch_page, off,
                                min(PAGE, total_tasks - off))] = off
            return True

        for _ in range(WORKERS * 2):
            submit_next()
        while pending:
            done, _ = concurrent.futures.wait(
                pending, return_when=concurrent.futures.FIRST_COMPLETED)
            for future in done:
                offset = pending.pop(future)
                payload = future.result()  # raises loudly on network failure
                del future
                if payload.get("num_rows_total") != EXPECTED_TASKS:
                    raise RuntimeError(
                        f"unexpected num_rows_total={payload.get('num_rows_total')!r} "
                        f"(expected {EXPECTED_TASKS} train tasks); refusing to continue")
                for i, entry in enumerate(payload.get("rows") or []):
                    row = entry.get("row") or {}
                    derived.extend(derive_task(offset + i, row, stats, mask_reasons))
                    tasks_seen += 1
                    del row
                del payload
                gc.collect()
                print(f"\rstreamed {tasks_seen}/{total_tasks} train tasks "
                      f"({time.time() - started:.0f}s)", end="", file=sys.stderr)
                submit_next()
    print(file=sys.stderr)
    derived.sort(key=lambda r: (r["task_index"], r["step_index"]))
    if tasks_seen != total_tasks:
        raise RuntimeError(f"expected {total_tasks} tasks, streamed {tasks_seen}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", encoding="utf-8") as fh:
        for row in derived:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    unique_texts = {(r["text"], r["intent"]) for r in derived}
    summary = {
        "dataset": DATASET,
        "dataset_card": DATASET_CARD,
        "licence": "CC-BY-4.0",
        "licence_line": LICENCE_LINE,
        "split": SPLIT,
        "test_splits_downloaded": False,
        "html_saved": False,
        "tasks_streamed": tasks_seen,
        "derived_rows": len(derived),
        "unique_text_intent": len(unique_texts),
        "actions": {op: stats[f"action_{op}"] for op in ("CLICK", "TYPE", "SELECT")},
        "top_roles": dict(collections.Counter(
            {k[5:]: v for k, v in stats.items() if k.startswith("role_")}
        ).most_common(15)),
        "empty_target_name": stats["empty_target_name"],
        "masked_values": stats["masked_values"],
        "masked_by_reason": dict(mask_reasons),
        "masked_instructions": stats["masked_instructions"],
        "skipped": {k: v for k, v in stats.items() if k.startswith("skipped_")},
        "output": str(output),
        "seconds": round(time.time() - started, 1),
    }
    return summary


def self_test() -> None:
    assert parse_repr("[button]  Search -> CLICK") == ("button", "Search")
    assert parse_repr("[searchbox]  Find a location -> TYPE: Boston") == (
        "searchbox", "Find a location")
    assert mask_value("zain@example.com", "TYPE", "Email")[1] == "email"
    assert mask_value("+44 7123 456789", "TYPE", "Phone")[1] in ("phone", "digits")
    assert mask_value("John Smith", "TYPE", "Search")[1] == "name-like"
    assert mask_value("Boston", "TYPE", "Find a location") == ("Boston", None)
    assert mask_value("Economy Plus", "SELECT", "Class") == ("Economy Plus", None)
    assert mask_value("anything", "TYPE", "First name")[1] == "personal-field"
    assert "[email]" in mask_instruction("book for a@b.com please")[0]
    masked = mask_instruction(
        "Sign Allan Smith for offers, zip code 10001, phone 555-123-4567")[0]
    assert "Allan" not in masked and "10001" not in masked, masked
    assert mask_value("10001", "TYPE", "Search")[1] == "address"
    assert derived_text("CLICK", "button", "Search", None) == "click the search button"
    print("self-test ok")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--output", type=Path,
                    default=ROOT / "model" / "mind2web-derived-2026-12-15.jsonl")
    ap.add_argument("--summary", type=Path, default=None,
                    help="also write the summary JSON here")
    ap.add_argument("--limit-tasks", type=int, default=None,
                    help="debugging only; default streams all 1,009 train tasks")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    if args.self_test:
        self_test()
        return 0
    try:
        summary = build(args.output, args.limit_tasks)
    except Exception as e:  # network blocked etc: report, never fake rows
        print(f"BLOCKED: {type(e).__name__}: {e}", file=sys.stderr)
        print("No derived file was written from partial/fake data. "
              "Attribution and this pipeline remain valid; re-run when "
              "the rows API is reachable.", file=sys.stderr)
        return 1
    print(json.dumps(summary, indent=2))
    if args.summary:
        args.summary.write_text(json.dumps(summary, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
