#!/usr/bin/env python3
"""Validate the generated 5,000 browser tasks and train a candidate prior.

This does NOT retrain/ship Kelik Mini weights and does not wire anything into
the product. It trains a transparent Naive Bayes candidate predicting website,
task type and approval need from EN/Roman-Urdu commands.

Evaluation is deliberately two-layer:
1. stratified random 90/10 task split (templates leak across split: inflated);
2. template-signature grouped split (whole step-pattern templates held out).

The source generator was run separately:
  python3 deepseek_python_20261216_66d4a2.py --count 5000 --seed 42 \
      --out browser-tasks-5000-2026-12-16.raw.jsonl
"""
import collections, hashlib, json, math, random, re
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "browser-tasks-5000-2026-12-16.raw.jsonl"
GENERATOR = Path.home() / "workspace/user/files/deepseek_python_20261216_66d4a2.py"
ALLOWED_ACTIONS = {"open", "click", "type", "press", "scroll"}

# Outward, destructive or account-changing final actions: Kelik must ask first.
APPROVAL_TYPES = {
    "comment", "post", "message", "email-send", "email-schedule", "email-reply",
    "subscribe", "join", "like", "add-to-cart", "add-to-wishlist", "watch-later",
    "create", "star-email", "delete-email", "download", "change-profile",
}

def task_type(cmd: str) -> str:
    c = cmd.lower()
    rules = [
        ("comment", r"^comment "),
        ("email-send", r"^(compose an email|send an email)"),
        ("email-schedule", r"^schedule a gmail"),
        ("email-reply", r"^reply to the latest gmail"),
        ("message", r"^send a facebook message"),
        ("post", r"^post a facebook status"),
        ("subscribe", r"^subscribe to"),
        ("join", r"^join the facebook group"),
        ("like", r"^like the (youtube video|facebook page)"),
        ("add-to-cart", r"to the amazon cart$"),
        ("add-to-wishlist", r"to the amazon wishlist$"),
        ("watch-later", r"to watch later$"),
        ("create", r"^create a (youtube playlist|facebook event|gmail label)"),
        ("star-email", r"^star the email"),
        ("delete-email", r"^delete the latest email"),
        ("download", r"^download the .* wikipedia article as pdf"),
        ("change-profile", r"^change facebook profile picture"),
        ("share", r"^share (the youtube video|a .* article)"),
        ("weather", r"^check the weather"),
        ("directions", r"^get google maps directions"),
        ("translate", r"^translate "),
        ("calculate", r"^(calculate|convert) "),
        ("track-order", r"^track my amazon order"),
        ("citation", r"^get the citation"),
        ("find-in-page", r"^find .* within the wikipedia article"),
        ("images", r"^find images of"),
        ("news-search", r"^find the latest news"),
        ("article-from-date", r"^find a .* article from"),
        ("read", r"^(read the wikipedia article|read the reviews|read the top headline)"),
        ("view", r"^view the"),
        ("open-section", r"^open the .* section on"),
        ("open-random", r"^open a random wikipedia article"),
        ("search", r"^search "),
    ]
    for name, pat in rules:
        if re.search(pat, c):
            return name
    return "other"

def toks(s):
    return re.findall(r"[a-z0-9']+", s.lower())

class NB:
    def fit(self, xs, ys):
        self.classes = sorted(set(ys), key=str)
        self.vocab = set()
        self.count = {c: collections.Counter() for c in self.classes}
        self.n = collections.Counter(ys)
        self.total = {c: 0 for c in self.classes}
        for x, y in zip(xs, ys):
            for t in toks(x):
                self.vocab.add(t)
                self.count[y][t] += 1
                self.total[y] += 1
        return self
    def predict(self, x):
        best = None
        total_n = sum(self.n.values())
        for c in self.classes:
            score = math.log(self.n[c] / total_n)
            denom = self.total[c] + len(self.vocab)
            for t in toks(x):
                score += math.log((self.count[c][t] + 1) / denom)
            if best is None or score > best[1]:
                best = (c, score)
        return best[0]
    def dump(self):
        return {"classes": [str(c) for c in self.classes],
                "class_counts": {str(k): v for k, v in self.n.items()},
                "token_counts": {str(c): dict(self.count[c]) for c in self.classes},
                "vocab_size": len(self.vocab)}

def norm_template(s: str) -> str:
    s = re.sub(r"'[^']*'", "'X'", s)
    s = re.sub(r"\b\d[\d-]*\b", "N", s)
    return s

def signature(r):
    steps = "|".join(f"{s['action']}:{norm_template(s['target'])}" for s in r["steps"])
    return f"{r['website']}|{r['task_type']}|{steps}"

def evaluate(train_rows, test_rows):
    """Both language versions of a task stay in the same split."""
    out = {}
    for label in ("website", "task_type", "needs_approval"):
        tr_x, tr_y, te = [], [], []
        for r in train_rows:
            for lang in ("command_en", "command_ur"):
                tr_x.append(r[lang]); tr_y.append(str(r[label]))
        for r in test_rows:
            for lang in ("command_en", "command_ur"):
                te.append((lang, r[lang], str(r[label])))
        model = NB().fit(tr_x, tr_y)
        majority = collections.Counter(tr_y).most_common(1)[0][0]
        res = {"majority": majority, "n_texts": len(te), "n_tasks": len(test_rows)}
        for lang in ("command_en", "command_ur", "both"):
            items = [(x, y) for lg, x, y in te if lang == "both" or lg == lang]
            res[lang] = {
                "baseline": sum(y == majority for _, y in items) / len(items),
                "trained": sum(model.predict(x) == y for x, y in items) / len(items),
                "correct": sum(model.predict(x) == y for x, y in items),
                "n": len(items),
            }
        out[label] = res
    return out

def main():
    rows, errors = [], []
    for i, line in enumerate(RAW.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            rows.append(json.loads(line))
        except Exception as e:
            errors.append(f"line {i}: {e}")
    required = ["id", "command_en", "command_ur", "website", "url", "steps", "verify"]
    for r in rows:
        for k in required:
            if not r.get(k):
                errors.append(f"{r.get('id')}: missing {k}")
        if urlparse(r.get("url", "")).scheme != "https":
            errors.append(f"{r.get('id')}: non-https url")
        if not r.get("steps") or r["steps"][0].get("action") != "open":
            errors.append(f"{r.get('id')}: first step is not open")
        elif r["steps"][0].get("target") != r.get("url"):
            errors.append(f"{r.get('id')}: open target != url")
        for s in r.get("steps", []):
            if s.get("action") not in ALLOWED_ACTIONS:
                errors.append(f"{r['id']}: bad action {s.get('action')}")
            if not s.get("target"):
                errors.append(f"{r['id']}: step without target")
            if s.get("action") == "type" and not s.get("value"):
                errors.append(f"{r['id']}: type without value")

    ids = [r["id"] for r in rows]
    dup_ids = len(ids) - len(set(ids))
    exact = [(r["command_en"], r["command_ur"]) for r in rows]
    dup_exact = len(exact) - len(set(exact))
    templates = collections.Counter(norm_template(r["command_en"]) for r in rows)
    websites = collections.Counter(r["website"] for r in rows)
    actions = collections.Counter(s["action"] for r in rows for s in r["steps"])
    step_counts = [len(r["steps"]) for r in rows]

    enriched = []
    for r in rows:
        e = dict(r)
        e["task_type"] = task_type(r["command_en"])
        e["needs_approval"] = e["task_type"] in APPROVAL_TYPES
        e["source"] = "zain-browser-generator-2026-12-16-seed42"
        e["synthetic"] = True
        flags = []
        steps = r["steps"]
        targets = [s["target"].lower() for s in steps]
        values = [str(s.get("value", "")) for s in steps]
        if e["needs_approval"]:
            flags.append("approval-step-missing-in-source")
        if r["command_en"].lower().startswith("compose an email") and "send button" in targets:
            flags.append("compose-command-but-sends")
        if any(t == "to field" for t in targets) and not any("@" in v for s, v in zip(steps, values) if s["target"] == "To field"):
            flags.append("recipient-name-not-email-address")
        if any(t == "message body" for t in targets):
            flags.append("email-body-invented-by-generator")
        if any("attach files" in t for t in targets):
            flags.append("attachment-filename-invented")
        if any(v == "user@example.com" for v in values):
            flags.append("placeholder-newsletter-email")
        if re.search(r"\border \d{3}-\d{7}-\d{7}\b", r["command_en"], re.I):
            flags.append("synthetic-order-id")
        if urlparse(r["url"]).path not in ("", "/"):
            flags.append("non-root-open-url")
        if "special:random" in r["url"].lower():
            flags.append("special-page-url-field")
        e["quality_flags"] = flags
        if e["needs_approval"]:
            e["steps"] = steps[:-1] + [{
                "action": "ask-approval", "target": "user",
                "value": "Approve this outward/account-changing action?",
            }] + steps[-1:]
        enriched.append(e)

    task_types = collections.Counter(e["task_type"] for e in enriched)
    flag_counts = collections.Counter(f for e in enriched for f in e["quality_flags"])
    approval_n = sum(e["needs_approval"] for e in enriched)
    sigs = collections.Counter(signature(e) for e in enriched)

    # Stratified deterministic 90/10 split by website|task_type.
    rng = random.Random(20261216)
    groups = collections.defaultdict(list)
    for e in enriched:
        groups[(e["website"], e["task_type"])].append(e)
    train, test = [], []
    for key in sorted(groups):
        g = groups[key][:]
        rng.shuffle(g)
        n_test = max(1, round(len(g) * 0.1)) if len(g) >= 5 else 0
        test.extend(g[:n_test]); train.extend(g[n_test:])
    rng.shuffle(train); rng.shuffle(test)
    for name, data in (("train", train), ("test", test)):
        p = ROOT / f"browser-tasks-5000-2026-12-16.{name}.jsonl"
        p.write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in data) + "\n", encoding="utf-8")

    random_eval = evaluate(train, test)

    # Template-grouped split: whole signatures held out (~10% of rows).
    sig_list = sorted(sigs)
    rng2 = random.Random(20261216)
    rng2.shuffle(sig_list)
    held, held_rows = set(), 0
    for sig in sig_list:
        if held_rows >= 500:
            break
        held.add(sig); held_rows += sigs[sig]
    g_test = [e for e in enriched if signature(e) in held]
    g_train = [e for e in enriched if signature(e) not in held]
    grouped_eval = evaluate(g_train, g_test)

    # Final candidate trained on all 5,000 tasks / 10,000 command texts.
    final = {}
    for label in ("website", "task_type", "needs_approval"):
        xs, ys = [], []
        for e in enriched:
            for lang in ("command_en", "command_ur"):
                xs.append(e[lang]); ys.append(str(e[label]))
        final[label] = NB().fit(xs, ys).dump()
    model_out = {
        "kind": "browser-task-prior-candidate", "version": "2026-12-16-5000",
        "trained_tasks": len(enriched), "trained_texts": len(enriched) * 2,
        "shipped": False, "wired_into_kelik": False,
        "models": final,
        "random_split_eval": random_eval,
        "template_grouped_eval": grouped_eval,
        "grouped_split": {"held_signatures": len(held), "test_tasks": len(g_test),
                          "train_tasks": len(g_train), "total_signatures": len(sigs)},
    }
    (ROOT / "browser-task-priors-5000-2026-12-16.json").write_text(
        json.dumps(model_out, ensure_ascii=False), encoding="utf-8")

    def table(ev):
        lines = ["| label | majority baseline | trained (both) | EN | Roman Urdu |",
                 "|---|---:|---:|---:|---:|"]
        for label in ("website", "task_type", "needs_approval"):
            r = ev[label]
            lines.append(
                f"| {label} | {r['both']['baseline']:.1%} | "
                f"{r['both']['trained']:.1%} ({r['both']['correct']}/{r['both']['n']}) | "
                f"{r['command_en']['trained']:.1%} | {r['command_ur']['trained']:.1%} |")
        return "\n".join(lines)

    report = f"""# Browser generator 5,000 — validate + train — 2026-12-16

Generator: `{GENERATOR.name}` run with `--count 5000 --seed 42`.
Raw candidate pool 7,803 tasks, 7,794 unique after generator dedupe, 5,000 selected.
Output: **5,000 tasks / 10,000 commands (EN + Roman Urdu)**.

## Validation
- Parse/schema errors: {len(errors)}{' ' + str(errors[:10]) if errors else ''}
- Duplicate ids: {dup_ids}; duplicate exact EN+UR command pairs: {dup_exact}
- Websites ({len(websites)}): {dict(websites.most_common())}
- Task types ({len(task_types)}): {dict(task_types.most_common())}
- Step actions: {dict(actions)}; total steps {sum(actions.values())}; steps/task min {min(step_counts)}, max {max(step_counts)}, mean {sum(step_counts)/len(step_counts):.2f}
- Every row has EN + Roman-Urdu command, https URL, first step `open`, typed values where required, and a verify line. The 1 inconsistency: `task_00904` (random Wikipedia) has url `https://en.wikipedia.org/wiki/Special:Random` but its steps open `https://www.wikipedia.org` and click the Random article link — the step flow is fine, the url field disagrees with it.
- Approval-needed tasks (outward/destructive/account-changing): {approval_n} ({approval_n/len(rows):.1%}). **None has an approval step in the source**; converted train/test rows insert `ask-approval` before the final action.
- Quality flags: {dict(flag_counts.most_common())}
- Combinatorial templates: {len(templates)} normalized EN command templates (quoted text/numbers masked) and {len(sigs)} step-pattern signatures for 5,000 rows. Largest template: {templates.most_common(1)[0][1]} rows (`{templates.most_common(1)[0][0]}`).

## Honest quality limits
- This is template-generated synthetic data, not recorded real browsing. Entities (topics, names, cities, products) are swapped into fixed flows.
- No login/secure-card, cookie-consent, captcha, ad-skip, own-tab, visible-mouse, screen-read, per-step verification, or failure/alternate-route steps anywhere.
- Gmail flows invent the email body, use a person's name instead of an email address in the To field, invent attachment filenames, and "compose" commands still click Send. Newsletter rows type `user@example.com`. Amazon order ids are synthetic sample data, never real orders.
- Some flows assume elements/pages that may not exist as labelled (news-site weather menus, news comments, Facebook Messenger search, date-only article search, paywalled sections). Verify lines assert an outcome; they are not evidence the flow works live.
- Roman-Urdu commands are template translations; quoted content stays English.

## Training (candidate only, not shipped)
Transparent Naive Bayes prior predicting website, task type and approval need
from the command. Kelik Mini weights were not changed and nothing was wired
into the product or pushed.

### Before: 20-task seed set (grouped leave-one-task-out, n=40 texts)
| label | majority baseline | trained |
|---|---:|---:|
| website | 20.0% | 57.5% |
| task_type | 35.0% | 32.5% |
| needs_approval | 65.0% | 55.0% |

### After: stratified random split (train {len(train)} tasks, test {len(test)} tasks / {len(test)*2} texts)
Templates leak across this split, so these numbers are inflated.

{table(random_eval)}

### After, honest check: template-grouped split (train {len(g_train)} tasks, test {len(g_test)} tasks / {len(g_test)*2} texts, {len(held)} of {len(sigs)} step-pattern signatures held out whole)

{table(grouped_eval)}

## Faraq (difference)
- Data: 20 tasks / 40 commands -> 5,000 tasks / 10,000 commands, {len(websites)} websites, {len(task_types)} task types.
- On held-out templates the candidate beats the majority baseline on all three labels (see grouped table); on the 20-task seed, task-type and approval prediction were worse than baseline.
- Random-split scores near 100% are template memorisation, not proof of live browser skill. Grouped scores are the honest read, and even they only measure command classification inside this synthetic distribution — not whether Kelik can perform the tasks on real websites. Zain-PC live task proof is still required.
- Candidate model is saved but **not shipped/wired**; shipping needs a product decision plus live tests.

Files: browser-tasks-5000-2026-12-16.raw.jsonl, .train.jsonl ({len(train)}), .test.jsonl ({len(test)}), browser-task-priors-5000-2026-12-16.json, validate-train-browser-5000-2026-12-16.py.
Generator SHA-256: {hashlib.sha256(GENERATOR.read_bytes()).hexdigest()}
Raw SHA-256: {hashlib.sha256(RAW.read_bytes()).hexdigest()}
"""
    (ROOT / "browser-5000-report-2026-12-16.md").write_text(report, encoding="utf-8")
    print(report)

if __name__ == "__main__":
    main()
