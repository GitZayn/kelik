"""Guardrail tests for scripts/thursday-training.py (offline, no training)."""
import importlib.util
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "model"))
spec = importlib.util.spec_from_file_location(
    "thursday_training", ROOT / "scripts/thursday-training.py")
tt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tt)


def chat(**kw):
    base = {"id": "x", "consent": True, "masked": True,
            "text": "youtube kholo", "action": "goto",
            "target": "youtube", "place": "kelik-browser"}
    return {**base, **kw}


class ClassifyTests(unittest.TestCase):
    def test_eligible_and_correction_gold(self):
        ex, counts = tt.classify([
            chat(),
            chat(id="y", text="chrome mein gaana chalao", action="open-app",
                 kind="correction",
                 correction={"action": "play", "target": "song",
                             "place": "kelik-browser"}),
        ])
        self.assertEqual(counts["train_eligible"], 2)
        self.assertEqual({e["intent"] for e in ex},
                         {"open_website", "play_music"})
        self.assertEqual(counts["corrections"], 1)

    def test_guardrails_reject(self):
        ex, counts = tt.classify([
            chat(consent=False),
            chat(id="2", text="call 03001234567", action="search"),
            chat(id="3", text="sealed row", split="sealed-test"),
            chat(id="4", text="password likhun", action="ask"),
            chat(id="5", text="chrome slow kyun", action="none"),
            chat(id="6", masked=False, text="daraz kholo"),
        ])
        self.assertEqual(ex, [])
        self.assertEqual(counts["rejected_consent_false_BACKEND_BUG"], 1)
        self.assertEqual(counts["rejected_unmasked_suspect"], 1)
        self.assertEqual(counts["rejected_sealed_flag"], 1)
        self.assertEqual(counts["ineligible_action_ask"], 1)
        self.assertEqual(counts["ineligible_action_none"], 1)
        self.assertEqual(counts["rejected_unmasked_flag"], 1)

    def test_conflicting_labels_dropped(self):
        ex, counts = tt.classify([
            chat(), chat(id="2", action="search")])
        self.assertEqual(ex, [])
        self.assertEqual(counts["duplicate_or_conflict_dropped"], 1)


class GateTests(unittest.TestCase):
    def scores(self, synth, held_n=0, held=0.0):
        s = lambda a, n: {"n": n, "correct": int(a * n),
                          "accuracy": a, "ci95": tt.wilson_ci(int(a * n), n)}
        return {"synthetic_test": s(synth, 100),
                "chat_heldout": s(held, held_n), "dev_seen": s(0.5, 10)}

    def test_ship_only_if_better(self):
        ship, primary, _ = tt.decide_gate(self.scores(0.91), self.scores(0.90))
        self.assertTrue(ship)
        self.assertEqual(primary, "synthetic_test")
        ship, _, _ = tt.decide_gate(self.scores(0.90), self.scores(0.90))
        self.assertFalse(ship)  # tie does not ship

    def test_chat_heldout_regression_blocks(self):
        ship, _, reasons = tt.decide_gate(
            self.scores(0.95, held_n=10, held=0.5),
            self.scores(0.90, held_n=10, held=0.8))
        self.assertFalse(ship)
        self.assertTrue(any("chat held-out" in r for r in reasons))

    def test_sealed_path_refused(self):
        with self.assertRaises(RuntimeError):
            tt.assert_not_sealed(Path("browser-intent-sealed-test.jsonl"))


if __name__ == "__main__":
    unittest.main()
