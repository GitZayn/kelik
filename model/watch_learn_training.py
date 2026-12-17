#!/usr/bin/env python3
"""Watch & Learn lesson -> training-candidate pipeline for Kelik (honest core).

What this IS
------------
A consent-gated converter + small candidate trainer. Saved Watch & Learn
lessons (text timeline only: action descriptions, visible text, speech) can
be turned into labelled examples, and a *candidate* multinomial Naive Bayes
classifier (action / topic / intent / speech-action alignment) plus a
TF-IDF retrieval reranker (which saved lesson answers a recall question)
can be trained and benchmarked on held-out lessons.

What this is NOT
----------------
* Saving/watching a lesson does NOT instantly change any model weights.
  Nothing here touches shipped Kelik Mini weights, and a candidate is
  never auto-shipped: the benchmark gate only ever *recommends*.
* Kelik Mini is a small intent classifier, not an LLM and not a vision
  model. This pipeline does not give it vision or world knowledge; at
  best it improves coarse text classification of lesson descriptions and
  retrieval of the right saved lesson for recall questions.
* No raw frames, video, thumbnails or image data are ever exported.
  Only the text fields named below are read; everything else is dropped
  (and counted in the manifest as stripped).

Consent gate (per lesson, all required, otherwise the lesson is skipped
with a recorded reason):
  trainingConsent is exactly True, consentAt is a non-empty string, and
  licence is a non-empty string.

CLI:
  python3 watch_learn_training.py convert LESSON.json [MORE.jsonl ...] \
      --out dataset.jsonl --manifest manifest.json
  python3 watch_learn_training.py train --dataset dataset.jsonl \
      [--lessons LESSON.json ...] --out-dir out/
  python3 watch_learn_training.py run LESSON.json [...] --out-dir out/
  python3 watch_learn_training.py sample --out-dir out/   # Nice People demo

Stdlib only. Deterministic: same input -> same dataset, split and metrics.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

SCHEMA_VERSION = "watch-learn-training/1"
MIN_HELDOUT_FOR_SHIP = 20          # below this, never recommend shipping
MAX_CATEGORY_REGRESSION = 0.02     # 2 percentage points, per task category
TEST_FRACTION = 0.25

# Fields that must never leave the device / enter a dataset. Conversion
# only copies an allow-list, so these are dropped by construction; the
# list is used to count/report what was stripped and to assert in tests.
PRIVATE_FIELD_NAMES = {
    "frame", "frames", "rawframe", "rawframes", "thumbnail", "thumbnails",
    "image", "images", "screenshot", "screenshots", "video", "videopath",
    "filepath", "path", "uri", "url", "dataurl", "base64", "keyframe",
    "keyframes", "embedding", "embeddings", "audio", "audiopath",
}

# ---------------------------------------------------------------- taxonomy
# Transparent keyword taxonomy: description text -> coarse action label.
# Order matters (first match wins); every rule is inspectable here.
ACTION_TAXONOMY: list[tuple[str, tuple[str, ...]]] = [
    ("raising_hand", ("hand raised", "raises hand", "raising hand",
                      "raised hand", "hand up", "waves", "waving")),
    ("pointing", ("pointing", "points at", "points to")),
    ("typing", ("typing", "types on", "keyboard")),
    ("gesturing", ("gesturing", "gestures", "hand gesture", "hands moving")),
    ("walking", ("walking", "walks", "walked")),
    ("holding_object", ("holding", "holds a", "holds an", "carrying")),
    ("looking_at_camera", ("looking at camera", "looks at camera",
                           "facing camera", "looks into")),
    ("sitting", ("sitting", "seated", "sits down")),
    ("standing", ("standing", "stands up", "stood")),
    ("speaking", ("speaking", "speaks", "talking", "talks", "saying",
                  "interview", "addressing")),
]

TOPIC_TAXONOMY: list[tuple[str, tuple[str, ...]]] = [
    ("sharing_knowledge", ("knowledge", "share", "sharing", "encyclopaedia",
                           "encyclopedia", "free knowledge", "learn")),
    ("community", ("community", "people", "together", "cultures",
                   "invitation", "contributing", "contribute")),
    ("education", ("education", "school", "teach", "student", "lesson")),
    ("helping_others", ("helping", "help others", "happy", "useful",
                        "giving")),
    ("technology", ("website", "internet", "online", "wiki", "computer",
                    "app", "software")),
    ("cooking", ("cook", "recipe", "kitchen", "ingredients", "bake")),
    ("music", ("song", "music", "singing", "guitar", "piano")),
    ("sport", ("football", "cricket", "match", "goal", "running race")),
]

# Existing shipped Kelik Mini intents (model/kelik-mini-metrics.json, v6.7.0).
MINI_INTENTS = {
    "add_booking", "add_form", "add_page", "add_shop", "backup_restore",
    "change_design", "check_status", "close_app", "conversation_chat",
    "create_website", "delete_file", "fix_problem", "greeting_help",
    "install_app", "keyboard_type", "mouse_control", "network_devices",
    "open_and_type", "open_app", "open_browser", "open_website",
    "permissions", "play_music", "publish_site", "read_file",
    "run_command", "search_web", "seo_help", "settings", "stop_listening",
    "take_screenshot", "test_microphone", "test_mouse", "unknown_noise",
    "write_file",
}

# Speech -> intent ONLY when it clearly is a command to Kelik/an assistant.
# Anchored imperative patterns; ordinary dialogue ("you must share it")
# must not become an intent example. Each pattern names its Mini intent.
INTENT_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("play_music", re.compile(r"^(please\s+)?(play|chalao|lagao)\b.*\b(song|music|gana|track)\b", re.I)),
    ("search_web", re.compile(r"^(please\s+)?(search|google|find|look up|dhundo)\b", re.I)),
    ("open_browser", re.compile(r"^(please\s+)?open\b.*\b(browser|chrome)\b", re.I)),
    ("open_website", re.compile(r"^(please\s+)?open\b.*\b(website|site|\.com|\.co\.uk|\.org)\b", re.I)),
    ("open_app", re.compile(r"^(please\s+)?(open|launch|start|kholo)\b\s+\w+", re.I)),
    ("create_website", re.compile(r"^(please\s+)?(create|make|build|banao)\b.*\b(website|site)\b", re.I)),
    ("take_screenshot", re.compile(r"^(please\s+)?(take|le lo)\b.*\bscreenshot\b", re.I)),
    ("stop_listening", re.compile(r"^(please\s+)?(stop listening|ruk jao|band karo)\b", re.I)),
    ("settings", re.compile(r"^(please\s+)?(open\s+)?settings\b", re.I)),
    ("greeting_help", re.compile(r"^(hi|hello|hey|salam|assalamualaikum)\b[!. ]*$", re.I)),
]


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", (text or "").lower())


def normalize(text: str) -> str:
    return " ".join(tokenize(text))


def coarse_action(description: str, speech: str = "") -> str | None:
    hay = f" {normalize(description)} "
    for label, keys in ACTION_TAXONOMY:
        if any(k in hay for k in keys):
            return label
    if speech.strip():
        return "speaking"   # someone is audibly speaking at this moment
    return None


def coarse_topic(text: str) -> str | None:
    hay = f" {normalize(text)} "
    best, best_hits = None, 0
    for label, keys in TOPIC_TAXONOMY:
        hits = sum(1 for k in keys if k in hay)
        if hits > best_hits:
            best, best_hits = label, hits
    return best


def speech_intent(speech: str) -> str | None:
    s = speech.strip().strip('"“”')
    for intent, pat in INTENT_PATTERNS:
        if pat.search(s):
            assert intent in MINI_INTENTS
            return intent
    return None


# ------------------------------------------------------------------- input
def load_lessons(paths: list[str | Path]) -> list[dict]:
    """Load lesson JSON (object or list) and/or JSONL (one lesson/line)."""
    lessons: list[dict] = []
    for p in paths:
        text = Path(p).read_text(encoding="utf-8")
        if str(p).endswith(".jsonl"):
            for line in text.splitlines():
                if line.strip():
                    lessons.append(json.loads(line))
        else:
            data = json.loads(text)
            lessons.extend(data if isinstance(data, list) else [data])
    return lessons


def consent_problem(lesson: dict) -> str | None:
    if lesson.get("trainingConsent") is not True:
        return "trainingConsent is not true (explicit per-lesson consent required)"
    if not str(lesson.get("consentAt") or "").strip():
        return "consentAt missing"
    if not str(lesson.get("licence") or "").strip():
        return "licence missing"
    return None


def _count_private(obj) -> int:
    n = 0
    if isinstance(obj, dict):
        for k, v in obj.items():
            if re.sub(r"[^a-z]", "", str(k).lower()) in PRIVATE_FIELD_NAMES:
                n += 1
            else:
                n += _count_private(v)
    elif isinstance(obj, list):
        n = sum(_count_private(v) for v in obj)
    return n


def _fmt_t(t) -> str:
    return f"{float(t):.1f}s" if isinstance(t, (int, float)) else "an unrecorded time"


def convert_lessons(lessons: list[dict]) -> tuple[list[dict], dict]:
    """Lessons -> deduplicated example rows + manifest (skips recorded)."""
    rows: list[dict] = []
    skipped, accepted = [], []
    stripped_private = 0

    for lesson in lessons:
        lid = str(lesson.get("id") or "").strip()
        title = str(lesson.get("title") or "Untitled lesson").strip()
        problem = consent_problem(lesson)
        if not lid:
            problem = problem or "lesson id missing"
        if problem:
            skipped.append({"lessonId": lid or None, "title": title,
                            "reason": problem})
            continue
        stripped_private += _count_private(lesson)
        licence = str(lesson["licence"]).strip()
        consent_kind = ("sample_demo" if lesson.get("consentKind") == "sample_demo"
                        else "explicit")
        accepted.append({"lessonId": lid, "title": title, "licence": licence,
                         "consentKind": consent_kind})
        summary = str(lesson.get("summary") or "").strip()
        timeline = [e for e in (lesson.get("timeline") or [])
                    if isinstance(e, dict)]

        def emit(task, inp, label, t, derivation):
            if not str(inp).strip() or not str(label).strip():
                return
            key = hashlib.sha256(
                f"{lid}|{task}|{normalize(inp)}|{normalize(label)}|{t}"
                .encode()).hexdigest()[:16]
            rows.append({
                "id": f"wl-{key}", "task": task,
                "input": str(inp).strip(), "label": str(label).strip(),
                "answer": str(label).strip(),
                "sourceLessonId": lid, "sourceTitle": title,
                "timestampSec": t if isinstance(t, (int, float)) else None,
                "licence": licence, "trainingConsent": True,
                "consentAt": str(lesson["consentAt"]),
                "consentKind": consent_kind,
                "provenance": [{"lessonId": lid, "title": title,
                                "timestampSec": t if isinstance(t, (int, float)) else None,
                                "derivation": derivation,
                                "licence": licence,
                                "source": str(lesson.get("source") or "") or None}],
            })

        spoken = [(e.get("t"), str(e.get("speech") or "").strip())
                  for e in timeline if str(e.get("speech") or "").strip()]

        for e in timeline:
            t = e.get("t")
            action = str(e.get("action") or "").strip()
            speech = str(e.get("speech") or "").strip()
            visible = str(e.get("visibleText") or "").strip()

            if action:
                label = coarse_action(action, speech)
                if label:
                    emit("action_classification",
                         action + (f' Speech: "{speech}"' if speech else ""),
                         label, t, "timeline action (+speech) -> taxonomy label")
                emit("recall_qa",
                     f"What happened at {_fmt_t(t)} in '{title}'?",
                     action, t, "timeline action as recall answer")
            if speech:
                emit("recall_qa",
                     f"What was said at {_fmt_t(t)} in '{title}'?",
                     speech, t, "timeline speech as recall answer")
                intent = speech_intent(speech)
                if intent:
                    emit("intent_command", speech, intent, t,
                         "speech clearly matches a Kelik Mini intent pattern")
                if action:
                    label = coarse_action(action, speech)
                    if label:
                        emit("speech_action_alignment", speech, label, t,
                             "speech aligned with simultaneous action label")
            if visible:
                emit("recall_qa",
                     f"What text was visible at {_fmt_t(t)} in '{title}'?",
                     visible, t, "timeline visibleText as recall answer")
            topic_src = " ".join(x for x in (speech, action, visible) if x)
            topic = coarse_topic(topic_src) if topic_src else None
            if topic and topic_src:
                emit("topic_classification", topic_src, topic, t,
                     "timeline text -> topic taxonomy label")

        if spoken:
            emit("recall_qa", f"What was the first spoken line in '{title}'?",
                 spoken[0][1], spoken[0][0], "first timeline speech")
            if len(spoken) > 1:
                emit("recall_qa", f"What was the last spoken line in '{title}'?",
                     spoken[-1][1], spoken[-1][0], "last timeline speech")
        if summary:
            emit("recall_qa", f"What is '{title}' about, in summary?",
                 summary, None, "lesson summary as recall answer")
            topic = coarse_topic(f"{title} {summary}")
            if topic:
                emit("topic_classification", f"{title}. {summary}", topic,
                     None, "title+summary -> topic taxonomy label")

    rows = dedupe_rows(rows)
    manifest = {
        "schema": SCHEMA_VERSION,
        "lessonsSeen": len(lessons),
        "lessonsAccepted": accepted,
        "lessonsSkipped": skipped,
        "examples": len(rows),
        "examplesByTask": dict(sorted(Counter(r["task"] for r in rows).items())),
        "privateFieldsStripped": stripped_private,
        "privacy": "raw frames/video/thumbnails/images/audio are never read "
                   "into rows; only action/visibleText/speech/summary/title text",
        "honestLimits": [
            "Saved lessons do not instantly change Kelik Mini weights.",
            "Kelik Mini is a small intent classifier, not an LLM/vision model.",
            "A candidate trained here is never auto-shipped over shipped Mini.",
        ],
    }
    return rows, manifest


def dedupe_rows(rows: list[dict]) -> list[dict]:
    """Dedupe on normalized task+input+label; merge provenance."""
    by_key: dict[tuple, dict] = {}
    for r in rows:
        key = (r["task"], normalize(r["input"]), normalize(r["label"]))
        if key not in by_key:
            by_key[key] = r
        else:
            keep = by_key[key]
            seen = {(p["lessonId"], p["timestampSec"], p["derivation"])
                    for p in keep["provenance"]}
            for p in r["provenance"]:
                if (p["lessonId"], p["timestampSec"], p["derivation"]) not in seen:
                    keep["provenance"].append(p)
    return sorted(by_key.values(), key=lambda r: (r["task"], r["id"]))


# -------------------------------------------------------------------- split
def split_by_lesson(rows: list[dict], test_fraction: float = TEST_FRACTION
                    ) -> tuple[list[dict], list[dict], dict]:
    """Deterministic hash split by lesson id: zero lesson leakage."""
    lesson_ids = sorted({r["sourceLessonId"] for r in rows})
    info = {"lessons": lesson_ids, "trainLessons": [], "testLessons": [],
            "canBenchmark": False, "reason": None}
    if len(lesson_ids) < 2:
        info["trainLessons"] = lesson_ids
        info["reason"] = (f"only {len(lesson_ids)} consented lesson(s): "
                          "cannot benchmark honestly without held-out lessons")
        return rows, [], info
    ranked = sorted(lesson_ids, key=lambda lid: hashlib.sha256(
        f"watch-learn-split|{lid}".encode()).hexdigest())
    n_test = max(1, min(len(ranked) - 1, round(len(ranked) * test_fraction)))
    test_ids = set(ranked[:n_test])
    train = [r for r in rows if r["sourceLessonId"] not in test_ids]
    test = [r for r in rows if r["sourceLessonId"] in test_ids]
    info.update(trainLessons=sorted(set(lesson_ids) - test_ids),
                testLessons=sorted(test_ids), canBenchmark=bool(train and test))
    assert not ({r["sourceLessonId"] for r in train}
                & {r["sourceLessonId"] for r in test}), "lesson leakage"
    return train, test, info


# ------------------------------------------------------------------- models
class MultinomialNB:
    """Stdlib multinomial Naive Bayes over word unigrams+bigrams."""

    def __init__(self, alpha: float = 1.0):
        self.alpha = alpha
        self.labels: list[str] = []
        self.log_prior: dict[str, float] = {}
        self.log_prob: dict[str, dict[str, float]] = {}
        self.default_log_prob: dict[str, float] = {}
        self.vocab: set[str] = set()

    @staticmethod
    def features(text: str) -> list[str]:
        toks = tokenize(text)
        return toks + [f"{a} {b}" for a, b in zip(toks, toks[1:])]

    def fit(self, pairs: list[tuple[str, str]]) -> "MultinomialNB":
        counts: dict[str, Counter] = defaultdict(Counter)
        totals: Counter = Counter()
        docs: Counter = Counter()
        for text, label in pairs:
            docs[label] += 1
            for f in self.features(text):
                counts[label][f] += 1
                totals[label] += 1
                self.vocab.add(f)
        self.labels = sorted(docs)
        n = sum(docs.values())
        v = max(1, len(self.vocab))
        for label in self.labels:
            self.log_prior[label] = math.log(docs[label] / n)
            denom = totals[label] + self.alpha * v
            self.default_log_prob[label] = math.log(self.alpha / denom)
            self.log_prob[label] = {
                f: math.log((c + self.alpha) / denom)
                for f, c in counts[label].items()}
        return self

    def predict(self, text: str) -> str | None:
        if not self.labels:
            return None
        feats = Counter(f for f in self.features(text) if f in self.vocab)
        best, best_score = None, -math.inf
        for label in self.labels:
            score = self.log_prior[label] + sum(
                c * self.log_prob[label].get(f, self.default_log_prob[label])
                for f, c in feats.items())
            if score > best_score:
                best, best_score = label, score
        return best

    def to_json(self) -> dict:
        return {"type": "multinomial_naive_bayes", "alpha": self.alpha,
                "labels": self.labels, "vocabSize": len(self.vocab),
                "logPrior": self.log_prior,
                "defaultLogProb": self.default_log_prob,
                "logProb": self.log_prob}


class TfidfRetriever:
    """TF-IDF centroid per lesson; candidate reranker for recall questions.

    IDF is fit on training lessons only. The retrieval corpus at query
    time is the user's saved lessons (that is the product behaviour:
    pick which saved lesson answers the question), so held-out lesson
    documents are indexed for retrieval but never used to fit IDF/NB.
    """

    def __init__(self):
        self.idf: dict[str, float] = {}
        self.default_idf = 1.0
        self.centroids: dict[str, dict[str, float]] = {}
        self.doc_tokens: dict[str, Counter] = {}

    def fit_idf(self, docs: list[str]) -> "TfidfRetriever":
        df: Counter = Counter()
        for d in docs:
            df.update(set(tokenize(d)))
        n = max(1, len(docs))
        self.idf = {t: math.log((1 + n) / (1 + c)) + 1.0
                    for t, c in df.items()}
        self.default_idf = math.log(1 + n) + 1.0
        return self

    def _vec(self, text: str) -> dict[str, float]:
        tf = Counter(tokenize(text))
        vec = {t: (1 + math.log(c)) * self.idf.get(t, self.default_idf)
               for t, c in tf.items()}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        return {t: v / norm for t, v in vec.items()}

    def index(self, lesson_docs: dict[str, str]) -> "TfidfRetriever":
        self.centroids = {lid: self._vec(doc)
                          for lid, doc in lesson_docs.items()}
        self.doc_tokens = {lid: Counter(tokenize(doc))
                           for lid, doc in lesson_docs.items()}
        return self

    def rank_tfidf(self, query: str) -> list[str]:
        """Cosine to lesson centroid + IDF-weighted exact-term coverage.

        The coverage term is what makes this a reranker rather than plain
        centroid similarity: a rare exact word from the question (a name,
        an object) outweighs generic topical similarity.
        """
        q = self._vec(query)
        qterms = set(tokenize(query))
        total_idf = sum(self.idf.get(t, self.default_idf) for t in qterms) or 1.0
        scored = []
        for lid, vec in self.centroids.items():
            cosine = sum(q.get(t, 0.0) * w for t, w in vec.items())
            coverage = sum(self.idf.get(t, self.default_idf) for t in qterms
                           if self.doc_tokens[lid].get(t)) / total_idf
            scored.append((cosine + 0.5 * coverage, lid))
        return [lid for _, lid in sorted(scored, reverse=True)]

    def rank_keyword(self, query: str) -> list[str]:
        """Baseline: raw keyword-overlap count (current-style retrieval)."""
        qt = set(tokenize(query))
        scored = [(sum(1 for t in qt if self.doc_tokens[lid].get(t)), lid)
                  for lid in self.doc_tokens]
        return [lid for _, lid in sorted(scored, reverse=True)]


# --------------------------------------------------------------- evaluation
CLASSIFY_TASKS = ("action_classification", "topic_classification",
                  "intent_command", "speech_action_alignment")


def _accuracy(pairs: list[tuple[str, str]]) -> float | None:
    return (sum(1 for a, b in pairs if a == b) / len(pairs)) if pairs else None


def benchmark_gate(overall_cand, overall_base, per_task: dict,
                   heldout_n: int, can_benchmark: bool) -> dict:
    reasons = []
    if not can_benchmark:
        reasons.append("no held-out lessons: cannot benchmark honestly")
    if heldout_n < MIN_HELDOUT_FOR_SHIP:
        reasons.append(f"held-out examples {heldout_n} < {MIN_HELDOUT_FOR_SHIP} "
                       "minimum for a ship recommendation")
    if overall_cand is None or overall_base is None:
        reasons.append("no evaluable held-out examples")
    elif overall_cand <= overall_base:
        reasons.append(f"candidate overall {overall_cand:.3f} not better than "
                       f"baseline {overall_base:.3f}")
    for task, m in sorted(per_task.items()):
        if m.get("candidate") is not None and m.get("baseline") is not None:
            reg = m["baseline"] - m["candidate"]
            if reg > MAX_CATEGORY_REGRESSION:
                reasons.append(f"category {task} regresses {reg*100:.1f}pp "
                               f"(> {MAX_CATEGORY_REGRESSION*100:.0f}pp allowed)")
    return {"recommendation": "ship-candidate" if not reasons else "do-not-ship",
            "reasons": reasons or ["candidate beats baseline overall, no "
                                    "category regresses >2pp, enough held-out data"],
            "note": "Recommendation only. Never auto-replaces shipped Kelik "
                    "Mini; a human release decision + Zain PC proof still required."}


def lesson_documents(rows: list[dict], lessons: list[dict] | None = None
                     ) -> dict[str, str]:
    """Text document per lesson for retrieval (title/summary/timeline text)."""
    docs: dict[str, list[str]] = defaultdict(list)
    if lessons:
        for lesson in lessons:
            if consent_problem(lesson) or not lesson.get("id"):
                continue
            lid = str(lesson["id"])
            docs[lid].append(str(lesson.get("title") or ""))
            docs[lid].append(str(lesson.get("summary") or ""))
            for e in lesson.get("timeline") or []:
                if isinstance(e, dict):
                    docs[lid] += [str(e.get(k) or "") for k in
                                  ("action", "visibleText", "speech")]
    for r in rows:   # fill any lesson not supplied in full
        if r["sourceLessonId"] not in docs:
            docs[r["sourceLessonId"]].append(r["sourceTitle"])
        docs[r["sourceLessonId"]].append(r["input"])
        docs[r["sourceLessonId"]].append(r["label"])
    return {lid: " ".join(parts) for lid, parts in docs.items()}


_STOPWORDS = {"the", "a", "an", "is", "are", "was", "were", "in", "on",
              "of", "to", "and", "or", "it", "its", "you", "your", "i",
              "we", "they", "that", "this", "what", "at", "for", "with"}


def retrieval_query(row: dict) -> str:
    words = [w for w in tokenize(row["answer"]) if w not in _STOPWORDS]
    return " ".join(words[:8])


def train_and_evaluate(rows: list[dict], lessons: list[dict] | None = None,
                       shipped_metrics: dict | None = None) -> tuple[dict, dict]:
    train, test, split = split_by_lesson(rows)
    docs = lesson_documents(rows, lessons)
    per_task: dict[str, dict] = {}
    cand_pairs: list[tuple[str, str]] = []
    base_pairs: list[tuple[str, str]] = []
    models: dict[str, MultinomialNB] = {}

    for task in CLASSIFY_TASKS:
        tr = [(r["input"], r["label"]) for r in train if r["task"] == task]
        te = [(r["input"], r["label"]) for r in test if r["task"] == task]
        if not tr:
            per_task[task] = {"train": 0, "heldout": len(te),
                              "candidate": None, "baseline": None,
                              "note": "no training examples for this task"}
            continue
        nb = MultinomialNB().fit(tr)
        models[task] = nb
        majority = Counter(label for _, label in tr).most_common(1)[0][0]
        cp = [(nb.predict(x) or "", y) for x, y in te]
        bp = [(majority, y) for _, y in te]
        cand_pairs += cp
        base_pairs += bp
        per_task[task] = {"train": len(tr), "heldout": len(te),
                          "labels": nb.labels,
                          "candidate": _accuracy(cp), "baseline": _accuracy(bp),
                          "baselineKind": f"majority ({majority})"}

    # Recall retrieval: which lesson answers the question? Real recall
    # questions carry content words ("white headscarf wali aurat..."), so
    # the eval query is the held-out answer's content words. That is an
    # upper-bound indexing check, not a natural-question benchmark; the
    # timestamp-only QA wording itself contains nothing to retrieve by.
    retriever = TfidfRetriever().fit_idf(
        [docs[lid] for lid in split["trainLessons"] if lid in docs] or
        list(docs.values()))
    retriever.index(docs)
    recall_test = [r for r in test if r["task"] == "recall_qa"]
    cp, bp = [], []
    for r in recall_test:
        query = retrieval_query(r)
        top_c = retriever.rank_tfidf(query)
        top_b = retriever.rank_keyword(query)
        cp.append((top_c[0] if top_c else "", r["sourceLessonId"]))
        bp.append((top_b[0] if top_b else "", r["sourceLessonId"]))
    cand_pairs += cp
    base_pairs += bp
    per_task["recall_retrieval"] = {
        "train": sum(1 for r in train if r["task"] == "recall_qa"),
        "heldout": len(recall_test), "candidate": _accuracy(cp),
        "baseline": _accuracy(bp),
        "baselineKind": "keyword-overlap lesson retrieval",
        "note": "top-1 lesson selection; IDF fit on train lessons only; "
                "query = held-out answer content words (upper-bound "
                "indexing check, not natural questions)"}

    overall_c, overall_b = _accuracy(cand_pairs), _accuracy(base_pairs)
    gate = benchmark_gate(overall_c, overall_b, per_task, len(cand_pairs),
                          split["canBenchmark"])
    if split["reason"]:
        gate["reasons"] = [split["reason"]] + [
            r for r in gate["reasons"] if "held-out" not in r]
        gate["recommendation"] = "do-not-ship"

    report = {
        "schema": SCHEMA_VERSION,
        "split": split,
        "examples": {"total": len(rows), "train": len(train), "test": len(test)},
        "perTask": per_task,
        "overall": {"candidate": overall_c, "baseline": overall_b,
                    "heldoutEvaluated": len(cand_pairs)},
        "gate": gate,
        "shippedMiniContext": None,
        "honestLimits": [
            "Candidate only: shipped Kelik Mini weights are untouched and "
            "never auto-replaced.",
            "Watching/saving a lesson does not instantly train anything; "
            "this offline pipeline must be run, benchmarked and approved.",
            "Kelik Mini is a small intent classifier, not an LLM/vision "
            "model; this adds coarse text action/topic/intent classification "
            "and lesson retrieval, not visual understanding.",
            "Action/topic labels come from the transparent keyword taxonomy "
            "in this file, so the classifier partly learns that taxonomy; "
            "human-labelled actions would be stronger evidence.",
        ],
    }
    if shipped_metrics:
        report["shippedMiniContext"] = {
            "version": shipped_metrics.get("version"),
            "testAccuracy": shipped_metrics.get("testAccuracy"),
            "externalHeldoutAccuracy":
                (shipped_metrics.get("externalHeldout") or {}).get("accuracy"),
            "note": "Context only. NOT a direct comparison: shipped Mini was "
                    "measured on its own intent test sets, this candidate on "
                    "held-out lesson examples. Same-test-set comparison "
                    "would be required to claim better/worse than Mini.",
        }
    candidate = {
        "schema": SCHEMA_VERSION, "kind": "candidate-not-shipped",
        "classifiers": {t: m.to_json() for t, m in models.items()},
        "retrieval": {"type": "tfidf_centroid", "idf": retriever.idf,
                      "defaultIdf": retriever.default_idf,
                      "centroids": retriever.centroids},
        "gate": gate,
    }
    return report, candidate


def render_report_md(report: dict, manifest: dict | None = None) -> str:
    def pct(x):
        return "n/a" if x is None else f"{x*100:.1f}%"
    lines = ["# Watch & Learn lesson-to-training candidate report", "",
             "Saved lessons do **not** instantly change Kelik Mini weights. "
             "Kelik Mini is a small intent classifier, not an LLM/vision "
             "model. This is a candidate only — never auto-shipped.", ""]
    if manifest:
        lines += [f"- Lessons seen: {manifest['lessonsSeen']} · accepted: "
                  f"{len(manifest['lessonsAccepted'])} · skipped: "
                  f"{len(manifest['lessonsSkipped'])}",
                  f"- Examples: {manifest['examples']} "
                  f"{manifest['examplesByTask']}",
                  f"- Private fields stripped (frames/thumbnails/etc.): "
                  f"{manifest['privateFieldsStripped']}"]
        for s in manifest["lessonsSkipped"]:
            lines.append(f"- Skipped {s['lessonId'] or s['title']}: {s['reason']}")
    sp = report["split"]
    lines += ["", f"## Split by lesson (zero leakage)",
              f"- Train lessons: {sp['trainLessons']}",
              f"- Held-out lessons: {sp['testLessons']}"]
    if sp.get("reason"):
        lines.append(f"- ⚠️ {sp['reason']}")
    lines += ["", "## Held-out results", "",
              "| Task | Train | Held-out | Candidate | Baseline |",
              "|---|---:|---:|---:|---:|"]
    for task, m in report["perTask"].items():
        lines.append(f"| {task} | {m['train']} | {m['heldout']} | "
                     f"{pct(m['candidate'])} | {pct(m['baseline'])} |")
    o = report["overall"]
    lines += ["", f"Overall held-out: candidate {pct(o['candidate'])} vs "
              f"baseline {pct(o['baseline'])} "
              f"({o['heldoutEvaluated']} evaluated).", "",
              f"## Gate: {report['gate']['recommendation']}"]
    lines += [f"- {r}" for r in report["gate"]["reasons"]]
    if report.get("shippedMiniContext"):
        c = report["shippedMiniContext"]
        lines += ["", f"Shipped Mini v{c['version']} context: test "
                  f"{pct(c['testAccuracy'])}, external held-out "
                  f"{pct(c['externalHeldoutAccuracy'])}. {c['note']}"]
    lines += ["", "## Honest limits"] + [f"- {x}" for x in report["honestLimits"]]
    return "\n".join(lines) + "\n"


# ------------------------------------------------------------------- sample
# Real captions extracted 2026-12-17 from the embedded mov_text track of
# your_files/kelik-android-test/real-watch-learn-test-video.mp4
# (Wikimedia Commons "Nice People", CC BY-SA 3.0 / GFDL, attribution in
# real-watch-learn-test-video-ATTRIBUTION.md). Action descriptions are the
# three observations supplied in context; their timestamps were NOT in the
# source, so t is null rather than invented.
_NICE_PEOPLE_CAPTIONS = [
    (1.300, "If you have knowledge, why you must keep it by yourself?"),
    (4.249, "You must share it! I think."),
    (7.174, "I like that the purpose of this website"),
    (10.031, 'didn’t say "website", didn’t say "Wiki", didn’t say "Internet",'),
    (15.325, 'it just said "Free knowledge,'),
    (17.113, 'for everyone, in their own language".'),
    (19.411, "When a community is open,"),
    (21.548, "it’s really made of those"),
    (23.428, "who dare take the invitation."),
    (25.936, "And this an invitation."),
    (27.956, "Of course you do not have to take the invitation,"),
    (29.535, "but there is an invitation out there"),
    (31.439, 'in an "Edit" button to say'),
    (32.879, '"Come, be part, what you know is as important as what we know".'),
    (37.709, "You know you are giving education to people,"),
    (40.472, "and not just any people but the whole world."),
    (43.026, "So I feel great by contributing to an encyclopaedia"),
    (47.113, "that is accessible to virtually everyone in the whole world."),
    (51.455, "It’s just making yourself happy by helping others, that’s it."),
    (55.286, "Because I want to be happy, I help others."),
    (57.283, "You’re working together with so many different people"),
    (60.650, "from so many different cultures, and it’s just amazing."),
    (64.156, "The thing about it, for me, what it’s really about,"),
    (66.501, "it’s just really sweet people."),
    (68.754, "You know, we got all those really sweet people"),
    (70.890, "who are just [taking] online and they’re typing,"),
    (74.466, "and instead of yelling at each other"),
    (76.231, "or just having a conversation"),
    (78.437, "or reading about gossip or whatever,"),
    (80.875, "they’re trying to build something"),
    (82.198, "that everybody else will find useful."),
    (83.707, "I just think it’s really sweet, really nice people."),
]


def nice_people_sample_lesson() -> dict:
    timeline = [{"t": None, "action": a, "visibleText": "", "speech": "",
                 "speechSource": None}
                for a in ("A man in a black shirt has his hand raised",
                          "A woman in a white headscarf is gesturing",
                          "A young man is speaking")]
    timeline += [{"t": t, "action": "", "visibleText": "", "speech": s,
                  "speechSource": "captions"}
                 for t, s in _NICE_PEOPLE_CAPTIONS]
    return {
        "id": "sample-nice-people-wikimedia",
        "title": "Nice People",
        "createdAt": None, "duration": 86.425,
        "summary": "Wikimedia Foundation video in which people describe "
                   "sharing free knowledge for everyone in their own language.",
        "timeline": timeline,
        "licence": "CC BY-SA 3.0 / GFDL (Wikimedia Commons, attribution required)",
        "source": "https://commons.wikimedia.org/wiki/File:Nice_People_MEDIUM.ogv",
        # SAMPLE/DEMO consent for pipeline testing only — this is NOT
        # Zain's consent and not any user's consent.
        "trainingConsent": True,
        "consentAt": "SAMPLE/DEMO consent for pipeline test only — not Zain consent",
        "consentKind": "sample_demo",
    }


# ---------------------------------------------------------------------- CLI
def _write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8")


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n"
                            for r in rows), encoding="utf-8")


def _load_rows(path: str) -> list[dict]:
    return [json.loads(l) for l in Path(path).read_text(encoding="utf-8")
            .splitlines() if l.strip()]


def _shipped_metrics() -> dict | None:
    p = Path(__file__).with_name("kelik-mini-metrics.json")
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return None


def cmd_convert(args) -> int:
    rows, manifest = convert_lessons(load_lessons(args.inputs))
    _write_jsonl(Path(args.out), rows)
    _write_json(Path(args.manifest), manifest)
    print(f"{len(rows)} examples, {len(manifest['lessonsAccepted'])} lessons "
          f"accepted, {len(manifest['lessonsSkipped'])} skipped -> {args.out}")
    return 0


def _run_pipeline(lessons: list[dict], out_dir: Path) -> dict:
    rows, manifest = convert_lessons(lessons)
    report, candidate = train_and_evaluate(rows, lessons, _shipped_metrics())
    out_dir.mkdir(parents=True, exist_ok=True)
    _write_jsonl(out_dir / "dataset.jsonl", rows)
    _write_json(out_dir / "manifest.json", manifest)
    _write_json(out_dir / "report.json", report)
    _write_json(out_dir / "candidate-model.json", candidate)
    (out_dir / "report.md").write_text(render_report_md(report, manifest),
                                       encoding="utf-8")
    return report


def cmd_train(args) -> int:
    rows = _load_rows(args.dataset)
    lessons = load_lessons(args.lessons) if args.lessons else None
    report, candidate = train_and_evaluate(rows, lessons, _shipped_metrics())
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    _write_json(out / "report.json", report)
    _write_json(out / "candidate-model.json", candidate)
    (out / "report.md").write_text(render_report_md(report), encoding="utf-8")
    print(f"gate: {report['gate']['recommendation']} — "
          + "; ".join(report["gate"]["reasons"]))
    return 0


def cmd_run(args) -> int:
    report = _run_pipeline(load_lessons(args.inputs), Path(args.out_dir))
    print(f"gate: {report['gate']['recommendation']} — "
          + "; ".join(report["gate"]["reasons"]))
    return 0


def cmd_sample(args) -> int:
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    lesson = nice_people_sample_lesson()
    _write_json(out / "sample-lesson-nice-people.json", lesson)
    report = _run_pipeline([lesson], out)
    print(f"sample: {report['examples']['total']} examples; gate: "
          f"{report['gate']['recommendation']} — "
          + "; ".join(report["gate"]["reasons"]))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("convert", help="lessons -> dataset JSONL + manifest")
    c.add_argument("inputs", nargs="+")
    c.add_argument("--out", required=True)
    c.add_argument("--manifest", required=True)
    c.set_defaults(fn=cmd_convert)
    t = sub.add_parser("train", help="dataset -> candidate + benchmark report")
    t.add_argument("--dataset", required=True)
    t.add_argument("--lessons", nargs="*", default=None)
    t.add_argument("--out-dir", required=True)
    t.set_defaults(fn=cmd_train)
    r = sub.add_parser("run", help="convert + train + report in one go")
    r.add_argument("inputs", nargs="+")
    r.add_argument("--out-dir", required=True)
    r.set_defaults(fn=cmd_run)
    s = sub.add_parser("sample", help="Nice People SAMPLE/DEMO pipeline run")
    s.add_argument("--out-dir", required=True)
    s.set_defaults(fn=cmd_sample)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
