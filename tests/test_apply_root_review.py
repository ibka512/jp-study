import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import apply_root_review as reviewer  # noqa: E402


class ApplyRootReviewTests(unittest.TestCase):
    def test_applies_explicit_accept_and_hide_decisions(self):
        words = [
            {"word": "rebuild", "roots": ""},
            {"word": "remote", "roots": "re(再次)-mote(移动)"},
        ]
        kept, hidden = reviewer.apply_decisions(words, {"decisions": [
            {"word": "rebuild", "decision": "accept", "roots": "re(再次)-build(建造)"},
            {"word": "remote", "decision": "hide", "roots": "re(再次)-mote(移动)"},
        ]})
        self.assertEqual((kept, hidden), (1, 1))
        self.assertEqual(words[0]["rootsReview"], "human")
        self.assertEqual(words[1]["roots"], "")

    def test_rejects_split_that_cannot_rebuild_word(self):
        with self.assertRaises(ValueError):
            reviewer.apply_decisions(
                [{"word": "rebuild", "roots": ""}],
                {"decisions": [{"word": "rebuild", "decision": "accept", "roots": "re(再次)-built(建造)"}]},
            )

    def test_legacy_format_does_not_wipe_unlisted_verified_words(self):
        words = [
            {"word": "rebuild", "roots": "re(再次)-build(建造)", "rootsStatus": "verified"},
            {"word": "remote", "roots": "re(再次)-mote(移动)", "rootsStatus": "verified"},
            {"word": "preview", "roots": "pre(预先)-view(看)", "rootsStatus": "verified"},
        ]
        kept, hidden = reviewer.apply_decisions(
            words,
            {"accepted": ["rebuild"], "rejected": {"remote": "牵强"}},
        )
        self.assertEqual((kept, hidden), (1, 1))
        self.assertEqual(words[0]["rootsReview"], "human")
        self.assertEqual(words[1]["roots"], "")
        self.assertEqual(words[1]["rootsReview"], "human-rejected")
        # 未出现在 accepted/rejected 中的其他已验证词条必须保留原状
        self.assertEqual(words[2]["roots"], "pre(预先)-view(看)")
        self.assertEqual(words[2]["rootsStatus"], "verified")
        self.assertNotIn("rootsReview", words[2])

    def test_accepts_spelling_join_inflections_matching_generator_rules(self):
        words = [
            {"word": "creation", "roots": ""},
            {"word": "happiness", "roots": ""},
            {"word": "running", "roots": ""},
            {"word": "abroad", "roots": ""},
        ]
        kept, hidden = reviewer.apply_decisions(words, {"decisions": [
            {"word": "creation", "decision": "accept", "roots": "create(创造)-ion(名词)"},
            {"word": "happiness", "decision": "accept", "roots": "happy(快乐)-ness(性质)"},
            {"word": "running", "decision": "accept", "roots": "run(跑)-ing(正在)"},
            {"word": "abroad", "decision": "accept", "roots": "a(加强)-broad(宽)"},
        ]})
        self.assertEqual((kept, hidden), (4, 0))
        self.assertEqual(words[0]["rootsReview"], "human")
        self.assertEqual(words[1]["roots"], "happy(快乐)-ness(性质)")
        self.assertEqual(words[2]["rootsStatus"], "verified")
        self.assertEqual(words[3]["rootsReview"], "human")

    def test_rejects_excessive_single_letter_affixes(self):
        with self.assertRaises(ValueError):
            reviewer.apply_decisions(
                [{"word": "ab", "roots": ""}],
                {"decisions": [{"word": "ab", "decision": "accept", "roots": "a(一)-b(二)"}]},
            )


if __name__ == "__main__":
    unittest.main()
