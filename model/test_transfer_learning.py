"""Cross-domain transfer learning guards (2026-12-16).

Run: python3 -m unittest model.test_transfer_learning
     (or python3 model/test_transfer_learning.py)
"""
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "model"))
import train_kelik_mini as trainer
import transfer_learning as transfer


def rows(intent, words, n=24):
    return [(f"{words} variant{i}", intent) for i in range(n)]


class TransferLearningTests(unittest.TestCase):
    def test_every_intent_has_exactly_one_domain(self):
        seen = [i for intents in trainer.INTENT_DOMAINS.values() for i in intents]
        self.assertEqual(sorted(seen), sorted(trainer.TEMPLATES))
        self.assertEqual(len(seen), len(set(seen)))
        for intent in trainer.TEMPLATES:
            self.assertIn(trainer.domain_of(intent), trainer.INTENT_DOMAINS)

    def test_pretrained_tokens_survive_fine_tune_vocab(self):
        source = rows("open_app", "open chrome browser launch")
        source += rows("play_music", "play song music chalao")
        params, vocab = transfer.pretrain(source, epochs=3)
        target = rows("create_website", "website banao business", 8)
        target += rows("add_shop", "shop dukaan products sell", 8)
        _, ft_vocab, _ = transfer.fine_tune(
            params, vocab, target, target, epochs=2)
        # Source-only vocabulary is retained so its embeddings transfer.
        self.assertTrue(set(vocab) <= set(ft_vocab))

    def test_frozen_embeddings_do_not_move(self):
        source = rows("open_app", "open chrome browser launch")
        source += rows("search_web", "search google find news")
        params, vocab = transfer.pretrain(source, epochs=3)
        target = rows("create_website", "website banao business", 8)
        target += rows("publish_site", "publish live deploy site", 8)
        ft_params, ft_vocab, _ = transfer.fine_tune(
            params, vocab, target, target, epochs=3,
            freeze_embeddings=True)
        for j, tok in enumerate(vocab):
            np.testing.assert_allclose(
                ft_params[0][ft_vocab.index(tok)], params[0][j])

    def test_transfer_learns_new_domain_from_few_examples(self):
        # Source field: browser/PC words. New field: website words
        # sharing the same Roman Urdu command structure ("karo",
        # "banao", "lagao") — structure knowledge should carry over.
        source = []
        for intent, words in [
                ("open_app", "chrome kholo karo"), ("close_app", "chrome band karo"),
                ("search_web", "google search karo"), ("play_music", "gaana chalao karo")]:
            source += rows(intent, words, 30)
        pool, test = [], []
        for intent, words in [
                ("create_website", "website banao karo"),
                ("add_shop", "dukaan lagao karo"),
                ("publish_site", "site live karo")]:
            pool += rows(intent, words, 6)
            test += [(f"{words} unseen{i}", intent) for i in range(10)]
        _, _, acc = transfer.transfer_train(
            source, pool, test, pretrain_epochs=15, epochs=25)
        self.assertGreaterEqual(acc, 0.8)

    def test_zain_source_rows_are_labelled_and_capped(self):
        zain = transfer.zain_source_rows(
            cap_browser=40, cap_business=20, cap_design=20)
        self.assertTrue(zain)
        self.assertLessEqual(len(zain), 40 + 20 + 20)
        for _, intent in zain:
            self.assertIn(intent, trainer.TEMPLATES)


if __name__ == "__main__":
    unittest.main()
