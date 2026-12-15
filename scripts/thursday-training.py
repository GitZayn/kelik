#!/usr/bin/env python3
"""Thursday training pipeline — consented masked chats -> Kelik Mini.

Zain's rule (2026-12-15): users' consented, masked chats wait in
Cloudflare D1 `pending_chats`. Every Thursday this job reviews ALL of
them, trains a Kelik Mini candidate from the train-eligible ones,
ships the candidate ONLY if it beats the current Mini, then DELETES
the raw chats from the database and verifies the deleted count.
A hard 14-day TTL purge runs every time, so chats cannot pile up
even if a run fails.

Guardrails (all enforced here as defence-in-depth; the backend is
the first line):
  * consent-only: the export endpoint only returns consented chats;
    any row that explicitly says consent=false is rejected + flagged.
  * masked-only: rows flagged unmasked, or containing obvious
    unmasked PII patterns (email / phone / card-like digits), are
    rejected from training (still deleted with the rest).
  * sealed test is NEVER touched: this script reads only the named
    synthetic test + dev-seen files below, refuses any path with
    "sealed" in it, and rejects exported rows flagged sealed.
    (Collector = Zain; protocol:
    model/browser-intent-sealed-test-protocol.md — not read here.)
  * train-eligible only: a chat trains Mini only if its gold action
    maps to a real Mini intent (ask/none have none -> counted,
    reported, never trained on).
  * candidate ships ONLY if better than the current shipped Mini
    (gate below); otherwise the shipped model stays and we report.
  * LOCKED dataset scope (2026-12-15): NO external dataset training
    (MiniWoB++ env is the only external exception and is not used
    here). Mind2Web DO NOT USE NOW; WebLINX / Multimodal-Mind2Web /
    ScreenSpot / OS-Atlas / ShowUI / WebShop / WebArena /
    VisualWebArena are BLOCKED — none is read by this script.
    Training sources are only: consented masked chats + Kelik's own
    train-eligible data (own templates, own synthetic examples, own
    Roman Urdu browser-intent train file). build_dataset is called
    with external=False so no external file can enter training.
  * the online brain does NOT self-train. Nothing here changes any
    prompt/tool; the report only PROPOSES improvements for Zain's
    approval. No "trained itself" claim is made anywhere.
  * raw chats are deleted after the run and the deleted count is
    verified against the exported count; mismatch = failed run.
  * hard TTL: purge anything older than 14 days on every run,
    including failed ones (best effort in a finally block).

Backend contract (cloud/accounts README, trainer-only routes):
  GET  /admin/learning/export?limit=5000
       -> masked rows + ids, NO user identity. Row fields used here:
          {id, text|masked_text, action|intent, target, place, kind,
           correction?: {action, target, place}}
          `action` is the gold action for outcome rows, and what
          Kelik wrongly did for correction rows
          (gold = correction.action).
  POST /admin/learning/delete-exported  {"ids": [...]} -> {"deleted": n}
  POST /admin/learning/purge-expired    -> {"deleted": n}
       (TTL purge also piggybacks every learning route server-side;
        this explicit call is belt-and-braces.)
Publishing reuses model/retrain_central.py exactly (artifact upload
+ server-side ship gate), never a second path.

Env (never printed; LEARNING_ADMIN_TOKEN is the existing pattern):
  ACCOUNTS_URL          e.g. https://kelik-accounts.pages.dev
                        (fallback: KELIK_LEARNING_URL)
  LEARNING_ADMIN_TOKEN  Worker admin secret (fallbacks:
                        KELIK_ADMIN_TOKEN, KELIK_LEARNING_ADMIN_TOKEN)

Usage:
  python3 scripts/thursday-training.py --dry-run \
      --fixture model/thursday-training-fixture.json
  python3 scripts/thursday-training.py            # real Thursday run
  python3 scripts/thursday-training.py --skip-train   # export+delete only

Dry-run: fixture in, simulated delete/purge, candidate trained and
evaluated for real, but NOTHING is published and no network call is
made. Report: model/thursday-training-report-<date>.md
"""
import argparse
import collections
import datetime
import json
import math
import os
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "model"))

TTL_DAYS = 14
MIN_ELIGIBLE = 50          # same floor as retrain_central.MIN_SIGNALS
CORRECTION_WEIGHT = 8      # same weights as retrain_central
OUTCOME_WEIGHT = 2
EXPORT_LIMIT = 5000

PENDING_PATHS = {
    "export": "/admin/learning/export?limit={limit}",
    "delete": "/admin/learning/delete-exported",
    "purge": "/admin/learning/purge-expired",
}

# Browser action -> Kelik Mini intent. Actions with no honest Mini
# intent (ask = "ask the user first", none = no action) are NOT
# train-eligible; they are counted and reported as proposals.
ACTION_TO_INTENT = {
    "goto": "open_website",
    "search": "search_web",
    "play": "play_music",
    "type": "keyboard_type",
    "click": "mouse_control",
    "scroll": "mouse_control",
    "mouse": "mouse_control",
    "open-app": "open_app",
    "open_app": "open_app",
    "open-browser": "open_browser",
    "chat": "conversation_chat",
}

# Eval files: synthetic test + dev-seen ONLY. Never a sealed file.
SYNTHETIC_TEST = ROOT / "model/browser-intent-ur-2026-12-15.test.jsonl"
DEV_SEEN = ROOT / "model/browser-intent-dev-seen-2026-12-15.jsonl"

UNMASKED_PATTERNS = [
    re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"),          # email
    re.compile(r"(?<!\d)(?:\+?\d[\s-]?){10,15}(?!\d)"),  # phone / card-ish
    re.compile(r"\b(?:\d[ -]?){13,19}\b"),           # card number
]


def assert_not_sealed(path: Path) -> Path:
    if "sealed" in path.name.lower():
        raise RuntimeError(f"Refusing to read sealed file: {path.name}")
    return path


def wilson_ci(correct: int, n: int, z: float = 1.96):
    """95% Wilson interval for an accuracy — small-n honesty."""
    if n == 0:
        return (None, None)
    p = correct / n
    d = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (round(max(0.0, centre - half), 4), round(min(1.0, centre + half), 4))


# ------------------------------------------------------------------ chats

def gold_example(chat: dict):
    """One chat row -> {text, action, target, place, correction} or None."""
    text = str(chat.get("text") or chat.get("masked_text")
               or chat.get("maskedText") or chat.get("content_masked")
               or chat.get("utterance") or "").strip()
    if not text and isinstance(chat.get("messages"), list):
        # Turn-shaped export: take the last labelled user turn.
        for turn in reversed(chat["messages"]):
            if isinstance(turn, dict) and (turn.get("action") or turn.get("intent")):
                merged = {**chat, **turn}
                merged.pop("messages", None)
                return gold_example(merged)
        return None
    if not text:
        return None
    correction = chat.get("correction") if isinstance(chat.get("correction"), dict) else None
    gold = correction or chat
    action = str(gold.get("action") or "").strip().lower()
    intent = str(gold.get("intent") or chat.get("intent") or "").strip()
    return {
        "text": " ".join(text.lower().split()),
        "action": action,
        "intent": intent,
        "target": str(gold.get("target") or "none"),
        "place": str(gold.get("place") or "none"),
        "correction": bool(correction) or chat.get("kind") == "correction",
    }


def classify(chats: list[dict]):
    """Split exported chats into train-eligible examples + reject counts."""
    counts = collections.Counter()
    examples, seen = [], {}
    for chat in chats:
        counts["exported"] += 1
        blob = json.dumps({k: chat.get(k) for k in
                           ("split", "source", "kind", "final_test")}).lower()
        if "sealed" in blob:
            counts["rejected_sealed_flag"] += 1
            continue
        if chat.get("consent") is False or str(chat.get("consent")).lower() == "false":
            counts["rejected_consent_false_BACKEND_BUG"] += 1
            continue
        if "consent" not in chat:
            counts["consent_field_absent_trusted_backend"] += 1
        if chat.get("masked") is False:
            counts["rejected_unmasked_flag"] += 1
            continue
        ex = gold_example(chat)
        if ex is None:
            counts["rejected_no_labelled_text"] += 1
            continue
        if any(p.search(ex["text"]) for p in UNMASKED_PATTERNS):
            counts["rejected_unmasked_suspect"] += 1
            continue
        if not (2 <= len(ex["text"]) <= 280):
            counts["rejected_text_length"] += 1
            continue
        intent = ex["intent"] or ACTION_TO_INTENT.get(ex["action"], "")
        if not intent:
            counts[f"ineligible_action_{ex['action'] or 'missing'}"] += 1
            continue
        ex["intent"] = intent
        prev = seen.get(ex["text"])
        if prev is not None:
            counts["duplicate_or_conflict_dropped"] += 1
            if prev["intent"] != intent:
                prev["conflict"] = True
            continue
        seen[ex["text"]] = ex
        examples.append(ex)
    examples = [e for e in examples if not e.pop("conflict", False)]
    counts["train_eligible"] = len(examples)
    counts["corrections"] = sum(1 for e in examples if e["correction"])
    return examples, counts


def weighted_rows(examples):
    rows = []
    for e in examples:
        w = CORRECTION_WEIGHT if e["correction"] else OUTCOME_WEIGHT
        rows.extend([(e["text"], e["intent"])] * w)
    return rows


def load_eval_rows(path: Path):
    """Browser-intent JSONL -> Mini (text, intent) rows, eligible only."""
    assert_not_sealed(path)
    rows, skipped = [], 0
    for line in path.read_text().splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        intent = ACTION_TO_INTENT.get(str(r.get("action", "")).lower())
        if intent:
            rows.append((" ".join(str(r["text"]).lower().split()), intent))
        else:
            skipped += 1
    return rows, skipped


# ------------------------------------------------------------------ http

class Accounts:
    """Admin API client. Token from env, never printed or logged."""

    def __init__(self, base: str, token: str):
        self.base = base.rstrip("/")
        self.token = token

    def _call(self, method, path, body=None):
        req = urllib.request.Request(
            self.base + path, method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"authorization": f"Bearer {self.token}",
                     "content-type": "application/json"})
        with urllib.request.urlopen(req, timeout=60) as res:
            return json.loads(res.read() or b"{}")

    def export(self):
        data = self._call("GET", PENDING_PATHS["export"].format(limit=EXPORT_LIMIT))
        for key in ("chats", "rows", "pending_chats", "export", "items"):
            if isinstance(data.get(key), list):
                return data[key]
        return []

    def delete(self, ids):
        return int(self._call("POST", PENDING_PATHS["delete"],
                              {"ids": ids}).get("deleted", -1))

    def purge(self):
        return int(self._call("POST", PENDING_PATHS["purge"], {})
                   .get("deleted", -1))


# ------------------------------------------------------------------ gate

def score(params, vocab, rows):
    from train_kelik_mini import evaluate_rows
    r = evaluate_rows(params, vocab, rows)
    if r["accuracy"] is None:
        return {"n": 0, "correct": 0, "accuracy": None, "ci95": (None, None)}
    correct = round(r["accuracy"] * r["examples"])
    return {"n": r["examples"], "correct": correct,
            "accuracy": r["accuracy"], "ci95": wilson_ci(correct, r["examples"])}


def decide_gate(candidate: dict, baseline: dict):
    """Ship ONLY if better. Primary = held-out chats when we have
    enough of them, else the synthetic test. Dev-seen is reported
    for debugging only, never a gate (seen data, not a test)."""
    reasons = []
    primary = "chat_heldout" if candidate["chat_heldout"]["n"] >= 30 else "synthetic_test"
    c, b = candidate[primary], baseline[primary]
    if c["accuracy"] is None or b["accuracy"] is None:
        return False, primary, ["no primary evaluation available"]
    if c["accuracy"] <= b["accuracy"]:
        reasons.append(f"candidate {c['accuracy']} does not beat current "
                       f"{b['accuracy']} on {primary} (n={c['n']})")
    ch, bh = candidate["chat_heldout"], baseline["chat_heldout"]
    if primary != "chat_heldout" and ch["n"] and ch["accuracy"] < bh["accuracy"]:
        reasons.append(f"chat held-out regresses {bh['accuracy']} -> {ch['accuracy']}")
    return (not reasons), primary, reasons or [f"candidate beats current on {primary}, no regression"]


# ------------------------------------------------------------------ main

def fmt(s):
    if s["accuracy"] is None:
        return "n=0"
    lo, hi = s["ci95"]
    return f"{s['accuracy']:.1%} ({s['correct']}/{s['n']}, 95% CI {lo:.1%}–{hi:.1%})"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true",
                    help="fixture in, simulated delete/purge, never publish")
    ap.add_argument("--fixture", help="masked fixture JSON (dry-run)")
    ap.add_argument("--skip-train", action="store_true",
                    help="export, delete, purge, report — no candidate")
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    args = ap.parse_args()

    base = os.environ.get("ACCOUNTS_URL") or os.environ.get(
        "KELIK_LEARNING_URL", "https://kelik-accounts.pages.dev")
    token = (os.environ.get("LEARNING_ADMIN_TOKEN")
             or os.environ.get("KELIK_ADMIN_TOKEN")
             or os.environ.get("KELIK_LEARNING_ADMIN_TOKEN", ""))
    api = None
    if not args.dry_run:
        if not token:
            print("LEARNING_ADMIN_TOKEN is not set — cannot export/delete pending "
                  "chats. Failing visibly so chats do not pile up silently.")
            return 1
        api = Accounts(base, token)

    report = {"date": args.date, "dry_run": args.dry_run, "failures": []}
    purged = None
    try:
        # 1. export
        if args.dry_run:
            fixture = Path(args.fixture or ROOT / "model/thursday-training-fixture.json")
            chats = json.loads(fixture.read_text()).get("chats", [])
        else:
            chats = api.export()
        exported_ids = [c.get("id") for c in chats if c.get("id") is not None]
        report["exported"] = len(chats)
        report["exported_without_id"] = len(chats) - len(exported_ids)

        # 2. build + gate train-eligible examples
        examples, counts = classify(chats)
        report["counts"] = dict(counts)
        by_intent = collections.Counter(e["intent"] for e in examples)
        report["eligible_by_intent"] = dict(sorted(by_intent.items()))

        # 3. train candidate + evaluate vs current (unless too little data)
        ship, primary, reasons = False, None, []
        candidate_scores = baseline_scores = None
        params = vocab = None
        if args.skip_train:
            reasons = ["--skip-train: no candidate trained"]
        elif len(examples) < MIN_ELIGIBLE:
            reasons = [f"only {len(examples)} train-eligible examples "
                       f"(<{MIN_ELIGIBLE}) — not training this week"]
        else:
            import numpy as np
            from retrain_central import load_shipped_weights, split_heldout
            from train_kelik_mini import build_dataset, clean_rows, train_model
            signals = [{"text": e["text"], "intent": e["intent"],
                        "kind": "correction" if e["correction"] else "outcome",
                        "meant": ""} for e in examples]
            train_sig, held_sig = split_heldout(signals)
            train_ex = [e for e in examples
                        if e["text"] in {s["text"] for s in train_sig}]
            held_rows = [(s["text"], s["intent"]) for s in held_sig]
            # Own data only (locked scope): templates via
            # external=False (no external file is read), own
            # synthetic examples, own Roman Urdu browser-intent
            # TRAIN file (never .test, never dev-seen, never sealed).
            own_rows = build_dataset(np.random.default_rng(42), external=False)
            syn = ROOT / "model/synthetic-examples.jsonl"
            own_synth = [(json.loads(l)["text"], json.loads(l)["intent"])
                         for l in syn.read_text().splitlines() if l.strip()]
            ru_train, _ru_skip = load_eval_rows(
                ROOT / "model/browser-intent-ur-2026-12-15.train.jsonl")
            report["training_sources"] = {
                "own_templates_rows": len(own_rows),
                "own_synthetic_examples": len(own_synth),
                "own_roman_urdu_train": len(ru_train),
                "consented_masked_chats_train_split": len(train_ex),
                "external_datasets": "NONE (locked scope; Mind2Web not used, "
                "WebLINX/Multimodal/ScreenSpot/OS-Atlas/ShowUI/WebShop/"
                "WebArena/VisualWebArena blocked)"}
            base_rows = clean_rows(own_rows + own_synth + ru_train)
            rows = base_rows + weighted_rows(train_ex)
            params, vocab, test_acc, _per, _tr, _ntr, _nte = train_model(rows)
            base_params, base_vocab = load_shipped_weights()
            synth_rows, synth_skip = load_eval_rows(SYNTHETIC_TEST)
            dev_rows, dev_skip = load_eval_rows(DEV_SEEN)
            report["eval_skipped_ineligible"] = {
                "synthetic_test": synth_skip, "dev_seen": dev_skip}
            report["candidate_internal_test_accuracy"] = round(test_acc, 4)
            sets = {"chat_heldout": held_rows, "synthetic_test": synth_rows,
                    "dev_seen": dev_rows}
            candidate_scores = {k: score(params, vocab, v) for k, v in sets.items()}
            baseline_scores = {k: score(base_params, base_vocab, v)
                               for k, v in sets.items()}
            ship, primary, reasons = decide_gate(candidate_scores, baseline_scores)
        report["ship"] = ship
        report["gate_primary"] = primary
        report["gate_reasons"] = reasons

        # 4. publish ONLY if better (never in dry-run)
        report["published"] = None
        allow_ship = os.environ.get("THURSDAY_ALLOW_SHIP") == "1"
        report["allow_ship"] = allow_ship
        if ship and not args.dry_run and not allow_ship:
            # First ships need Zain approval: candidate trained without
            # external data shipped Mini used; regression beyond locked
            # eval is unmeasured. Report holds it, chats still deleted.
            report["published"] = "held for Zain approval (THURSDAY_ALLOW_SHIP unset)"
        elif ship and not args.dry_run:
            from retrain_central import artifact_json, next_version, publish
            from train_kelik_mini import MODEL_VERSION
            shipped = json.loads((ROOT / "model/kelik-mini-metrics.json").read_text())
            if MODEL_VERSION != shipped["version"]:
                raise RuntimeError(
                    f"Trainer {MODEL_VERSION} != shipped metrics "
                    f"{shipped['version']}; align before publishing.")
            version = next_version(shipped["version"])
            metrics = {k: v["accuracy"] for k, v in candidate_scores.items()}
            baseline = {k: v["accuracy"] for k, v in baseline_scores.items()}
            result = publish(base, token, version,
                             artifact_json(params, vocab, version),
                             metrics, baseline, len(examples))
            report["published"] = {"version": version, "result_ok": bool(result.get("ok"))}
            if not result.get("ok"):
                report["failures"].append(f"publish returned not-ok: {result}")
        elif ship and args.dry_run:
            report["published"] = "dry-run: would publish, did not"

        # 5. delete raw chats + verify count (always, even if no train)
        if args.dry_run:
            deleted = len(exported_ids)
            report["delete"] = {"simulated": True, "deleted": deleted,
                                "exported": len(exported_ids),
                                "verified": deleted == len(exported_ids)}
        else:
            deleted = api.delete(exported_ids) if exported_ids else 0
            if deleted != len(exported_ids):
                deleted = api.delete(exported_ids)  # one retry, then fail loud
            report["delete"] = {"simulated": False, "deleted": deleted,
                                "exported": len(exported_ids),
                                "verified": deleted == len(exported_ids)}
            if deleted != len(exported_ids):
                report["failures"].append(
                    f"DELETE MISMATCH: exported {len(exported_ids)}, "
                    f"deleted {deleted} — raw chats may remain; TTL purge is the backstop")
        if report["exported_without_id"]:
            report["failures"].append(
                f"{report['exported_without_id']} exported chats had no id "
                "and could not be deleted by id — TTL purge is the backstop")
    except Exception as exc:  # report + purge still happen below
        report["failures"].append(f"{type(exc).__name__}: {exc}")
    finally:
        # 6. hard TTL purge — every run, failed or not
        try:
            purged = len([]) if args.dry_run else api.purge()
            report["ttl_purge"] = {"simulated": args.dry_run,
                                   "older_than_days": TTL_DAYS, "purged": purged}
        except Exception as exc:
            report["ttl_purge"] = {"error": f"{type(exc).__name__}: {exc}"}
            report["failures"].append(f"TTL purge failed: {exc}")

    # 7. report (proposals only — nothing auto-applied, online brain
    #    does not self-train)
    counts = report.get("counts", {})
    proposals = []
    for k, v in sorted(counts.items()):
        if k.startswith("ineligible_action_"):
            proposals.append(f"{v} chats had action `{k.removeprefix('ineligible_action_')}` "
                             "with no Mini intent — prompt/tool handling proposal "
                             "for Zain, not training data.")
        if k.startswith("rejected_unmasked"):
            proposals.append(f"{v} chats rejected as unmasked — check client-side "
                             "masking before upload.")
        if "BACKEND_BUG" in k:
            proposals.append(f"{v} chats arrived with consent=false — backend "
                             "consent gate needs fixing.")
    if report.get("ship") is False and candidate_scores:
        proposals.append("Candidate did not beat current Mini — collect more "
                         "corrections before next Thursday; do not lower the gate.")
    if not proposals:
        proposals.append("None this week.")
    report["proposals_for_zain_approval"] = proposals

    lines = [f"# Thursday training report — {args.date}",
             f"\nMode: {'DRY-RUN (fixture, simulated delete/purge, nothing published)' if args.dry_run else 'REAL'}",
             "\n## Counts",
             f"- Exported pending chats: {report.get('exported', '?')}",
             f"- Train-eligible examples: {counts.get('train_eligible', 0)} "
             f"(corrections: {counts.get('corrections', 0)})"]
    for k, v in sorted(counts.items()):
        if k not in ("exported", "train_eligible", "corrections"):
            lines.append(f"- {k}: {v}")
    if report.get("eligible_by_intent"):
        lines.append("- Eligible by intent: " + ", ".join(
            f"{k}={v}" for k, v in report["eligible_by_intent"].items()))
    if report.get("training_sources"):
        lines += ["\n## Training sources (locked scope)",
                  *[f"- {k}: {v}" for k, v in report["training_sources"].items()]]
    if candidate_scores:
        lines += ["\n## Candidate vs current Mini",
                  f"Gate primary: `{primary}` · Ship: **{ship}** · "
                  + "; ".join(reasons),
                  "\n| set | current | candidate |",
                  "|---|---|---|"]
        labels = {"chat_heldout": "held-out chats (this week)",
                  "synthetic_test": "synthetic test (browser-intent .test)",
                  "dev_seen": "dev-seen (debugging only — NOT a test)"}
        for k, label in labels.items():
            lines.append(f"| {label} | {fmt(baseline_scores[k])} | "
                         f"{fmt(candidate_scores[k])} |")
        lines.append(f"\nCandidate internal split accuracy: "
                     f"{report.get('candidate_internal_test_accuracy')}")
    else:
        lines += ["\n## Candidate", "No candidate trained: " + "; ".join(reasons)]
    lines += ["\n## Publish", f"- {report.get('published')}",
              "\n## Raw chat deletion",
              f"- {json.dumps(report.get('delete'))}",
              "\n## TTL purge (14 days, every run)",
              f"- {json.dumps(report.get('ttl_purge'))}",
              "\n## Failures",
              *( [f"- {f}" for f in report["failures"]] or ["- none"]),
              "\n## Prompt/tool improvement proposals (Zain approval only — "
              "nothing auto-applied; online brain does not self-train)",
              *[f"- {p}" for p in proposals],
              "\nSealed test: not read, not used. Dev-seen labelled dev-seen, "
              "never called a test.\n"]
    out = ROOT / f"model/thursday-training-report-{args.date}.md"
    out.write_text("\n".join(lines))
    (ROOT / f"model/thursday-training-report-{args.date}.json").write_text(
        json.dumps(report, indent=2, default=str) + "\n")
    print("\n".join(lines))
    print(f"\nReport: {out}")
    return 1 if report["failures"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
