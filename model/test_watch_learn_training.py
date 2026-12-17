#!/usr/bin/env python3
"""Tests for watch_learn_training. Run: python3 -m pytest test_watch_learn_training.py
or python3 test_watch_learn_training.py (unittest)."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import watch_learn_training as wl


def lesson(lid, timeline, **kw):
    base = {"id": lid, "title": f"Lesson {lid}", "createdAt": "2026-12-17",
            "duration": 60, "summary": "Sharing knowledge with the community.",
            "timeline": timeline, "licence": "CC BY 4.0",
            "trainingConsent": True, "consentAt": "2026-12-17T00:00:00Z"}
    base.update(kw)
    return base


def entry(t, action="", speech="", visible=""):
    return {"t": t, "action": action, "visibleText": visible,
            "speech": speech, "speechSource": "captions" if speech else None}


class ConsentGateTests(unittest.TestCase):
    def test_no_consent_skipped_with_reason(self):
        rows, m = wl.convert_lessons([lesson("a", [entry(1, speech="hello world")],
                                             trainingConsent=False)])
        self.assertEqual(rows, [])
        self.assertEqual(len(m["lessonsSkipped"]), 1)
        self.assertIn("trainingConsent", m["lessonsSkipped"][0]["reason"])

    def test_missing_consent_at_or_licence_skipped(self):
        for kw in ({"consentAt": ""}, {"licence": "  "}, {"trainingConsent": "yes"}):
            rows, m = wl.convert_lessons(
                [lesson("a", [entry(1, speech="hi there friend")], **kw)])
            self.assertEqual(rows, [], kw)
            self.assertTrue(m["lessonsSkipped"][0]["reason"])

    def test_consented_lesson_accepted(self):
        rows, m = wl.convert_lessons([lesson("a", [entry(1, speech="share knowledge")])])
        self.assertTrue(rows)
        self.assertTrue(all(r["trainingConsent"] is True for r in rows))
        self.assertTrue(all(r["licence"] == "CC BY 4.0" for r in rows))


class ConversionTests(unittest.TestCase):
    def test_tasks_and_provenance(self):
        rows, _ = wl.convert_lessons([lesson("a", [
            entry(2.0, action="A woman in a white headscarf is gesturing",
                  speech="play pasoori song"),
            entry(5.0, action="A man has his hand raised",
                  speech="You must share it!", visible="Free knowledge"),
        ])])
        tasks = {r["task"] for r in rows}
        self.assertIn("action_classification", tasks)
        self.assertIn("recall_qa", tasks)
        self.assertIn("topic_classification", tasks)
        self.assertIn("speech_action_alignment", tasks)
        intent = [r for r in rows if r["task"] == "intent_command"]
        self.assertEqual([r["label"] for r in intent], ["play_music"])
        for r in rows:
            for field in ("id", "task", "input", "label", "answer",
                          "sourceLessonId", "timestampSec", "licence",
                          "trainingConsent", "provenance"):
                self.assertIn(field, r)
        actions = {r["label"] for r in rows if r["task"] == "action_classification"}
        self.assertEqual(actions, {"gesturing", "raising_hand"})

    def test_dialogue_is_not_an_intent(self):
        # Ordinary speech must not be invented into a command example.
        self.assertIsNone(wl.speech_intent("You must share it! I think."))
        self.assertIsNone(wl.speech_intent("Of course you do not have to take it"))
        self.assertEqual(wl.speech_intent("search for hotels in London"), "search_web")
        self.assertEqual(wl.speech_intent("open chrome please"), "open_browser")

    def test_first_last_recall(self):
        rows, _ = wl.convert_lessons([lesson("a", [
            entry(1, speech="first line here"), entry(9, speech="last line here")])])
        answers = {r["input"]: r["answer"] for r in rows if r["task"] == "recall_qa"}
        self.assertTrue(any("first spoken" in q and a == "first line here"
                            for q, a in answers.items()))
        self.assertTrue(any("last spoken" in q and a == "last line here"
                            for q, a in answers.items()))


class PrivacyTests(unittest.TestCase):
    def test_private_fields_never_exported(self):
        dirty = lesson("a", [dict(entry(1, action="A young man is speaking",
                                         speech="share knowledge"),
                                  thumbnail="data:image/png;base64,SECRETTHUMB",
                                  frame="SECRET_FRAME")],
                       videoPath="/private/video.mp4",
                       thumbnail="SECRETTHUMB2", keyframes=["SECRET_KF"])
        rows, m = wl.convert_lessons([dirty])
        blob = json.dumps(rows)
        for secret in ("SECRETTHUMB", "SECRET_FRAME", "SECRET_KF",
                       "/private/video.mp4", "base64"):
            self.assertNotIn(secret, blob)
        self.assertGreaterEqual(m["privateFieldsStripped"], 3)


class DedupeTests(unittest.TestCase):
    def test_dedupe_merges_provenance(self):
        rows, _ = wl.convert_lessons([
            lesson("a", [entry(1, speech="Share knowledge!")]),
            lesson("b", [entry(3, speech="share knowledge")]),
        ])
        recall = [r for r in rows if r["task"] == "recall_qa"
                  and "first spoken" in r["input"]]
        # Different titles in the question -> not deduped; topic rows with
        # identical normalized input+label are.
        topic = [r for r in rows if r["task"] == "topic_classification"
                 and wl.normalize(r["input"]) == "share knowledge"]
        self.assertEqual(len(topic), 1)
        self.assertEqual({p["lessonId"] for p in topic[0]["provenance"]},
                         {"a", "b"})
        self.assertEqual(len(recall), 2)


class SplitTests(unittest.TestCase):
    def _many_lessons(self, n=8):
        return [lesson(f"l{i}", [entry(1, action="A person is gesturing",
                                        speech=f"sharing knowledge lesson {i}"),
                                 entry(2, speech="community people together")])
                for i in range(n)]

    def test_split_zero_leakage_deterministic(self):
        rows, _ = wl.convert_lessons(self._many_lessons())
        train, test, info = wl.split_by_lesson(rows)
        self.assertTrue(info["canBenchmark"])
        self.assertFalse({r["sourceLessonId"] for r in train}
                         & {r["sourceLessonId"] for r in test})
        train2, test2, _ = wl.split_by_lesson(rows)
        self.assertEqual([r["id"] for r in test], [r["id"] for r in test2])

    def test_single_lesson_cannot_benchmark(self):
        rows, _ = wl.convert_lessons(self._many_lessons(1))
        _, test, info = wl.split_by_lesson(rows)
        self.assertEqual(test, [])
        self.assertFalse(info["canBenchmark"])
        self.assertIn("cannot benchmark honestly", info["reason"])
        report, _ = wl.train_and_evaluate(rows)
        self.assertEqual(report["gate"]["recommendation"], "do-not-ship")


class GateTests(unittest.TestCase):
    def test_gate_blocks_regression_and_small_heldout(self):
        ok = wl.benchmark_gate(0.9, 0.5, {"a": {"candidate": 0.9, "baseline": 0.5}},
                               heldout_n=50, can_benchmark=True)
        self.assertEqual(ok["recommendation"], "ship-candidate")
        reg = wl.benchmark_gate(0.9, 0.5, {"a": {"candidate": 0.4, "baseline": 0.5}},
                                heldout_n=50, can_benchmark=True)
        self.assertEqual(reg["recommendation"], "do-not-ship")
        small = wl.benchmark_gate(0.9, 0.5, {}, heldout_n=5, can_benchmark=True)
        self.assertEqual(small["recommendation"], "do-not-ship")
        worse = wl.benchmark_gate(0.4, 0.5, {}, heldout_n=50, can_benchmark=True)
        self.assertEqual(worse["recommendation"], "do-not-ship")

    def test_nb_learns_and_retrieval_ranks(self):
        nb = wl.MultinomialNB().fit([("hand raised waving", "raising_hand"),
                                     ("gesturing hands moving", "gesturing"),
                                     ("hand raised high", "raising_hand"),
                                     ("gesturing while talking", "gesturing")])
        self.assertEqual(nb.predict("hand raised"), "raising_hand")
        ret = wl.TfidfRetriever().fit_idf(["cooking recipe kitchen",
                                           "football match goal"])
        ret.index({"cook": "cooking recipe kitchen ingredients",
                   "sport": "football match goal team"})
        self.assertEqual(ret.rank_tfidf("recipe ingredients")[0], "cook")


class SampleTests(unittest.TestCase):
    def test_nice_people_sample_marked_demo(self):
        sample = wl.nice_people_sample_lesson()
        self.assertEqual(sample["consentKind"], "sample_demo")
        self.assertIn("SAMPLE/DEMO", sample["consentAt"])
        self.assertIn("not Zain consent", sample["consentAt"])
        rows, m = wl.convert_lessons([sample])
        self.assertTrue(rows)
        self.assertTrue(all(r["consentKind"] == "sample_demo" for r in rows))
        # Real first/last captions, no invented dialogue.
        answers = [r["answer"] for r in rows]
        self.assertIn("If you have knowledge, why you must keep it by yourself?",
                      answers)
        self.assertIn("I just think it’s really sweet, really nice people.",
                      answers)
        # No command-like speech in the film -> no intent examples invented.
        self.assertFalse([r for r in rows if r["task"] == "intent_command"])
        report, candidate = wl.train_and_evaluate(rows, [sample])
        self.assertEqual(report["gate"]["recommendation"], "do-not-ship")
        self.assertEqual(candidate["kind"], "candidate-not-shipped")


if __name__ == "__main__":
    unittest.main(verbosity=2)
