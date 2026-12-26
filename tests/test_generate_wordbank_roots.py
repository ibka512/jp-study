import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import generate_wordbank_roots as generator  # noqa: E402


class GenerateWordbankRootsTests(unittest.TestCase):
    def candidate(self, word="discourage"):
        return generator.Candidate(0, {
            "_id": "en-1",
            "word": word,
            "meaning": "使泄气；劝阻",
            "level": "CET-4",
            "roots": "",
        })

    def test_accepts_visible_reconstructable_morphemes(self):
        roots, status, reason = generator.validate_result(self.candidate(), {
            "splittable": True,
            "parts": [
                {"text": "dis", "meaning": "否定", "role": "prefix"},
                {"text": "courage", "meaning": "勇气", "role": "root"},
            ],
        })
        self.assertFalse(reason)
        self.assertEqual(status, "verified")
        self.assertEqual(roots, "dis(否定)-courage(勇气)")

    def test_accepts_common_spelling_changes_when_rebuilding_word(self):
        cases = [
            ("pollution", [
                {"text": "pollute", "meaning": "污染", "role": "root"},
                {"text": "ion", "meaning": "名词后缀", "role": "suffix"},
            ], "pollute(污染)-ion(名词后缀)"),
            ("creative", [
                {"text": "create", "meaning": "创造", "role": "root"},
                {"text": "ive", "meaning": "形容词后缀", "role": "suffix"},
            ], "create(创造)-ive(形容词后缀)"),
            ("happiness", [
                {"text": "happy", "meaning": "快乐", "role": "root"},
                {"text": "ness", "meaning": "性质", "role": "suffix"},
            ], "happy(快乐)-ness(性质)"),
            ("committed", [
                {"text": "commit", "meaning": "承诺", "role": "root"},
                {"text": "ed", "meaning": "过去分词", "role": "suffix"},
            ], "commit(承诺)-ed(过去分词)"),
            ("panicked", [
                {"text": "panic", "meaning": "恐慌", "role": "root"},
                {"text": "ed", "meaning": "过去式", "role": "suffix"},
            ], "panic(恐慌)-ed(过去式)"),
            ("ably", [
                {"text": "able", "meaning": "能", "role": "root"},
                {"text": "y", "meaning": "副词后缀", "role": "suffix"},
            ], "able(能)-y(副词后缀)"),
            ("distance", [
                {"text": "distant", "meaning": "遥远", "role": "root"},
                {"text": "ce", "meaning": "名词后缀", "role": "suffix"},
            ], "distant(遥远)-ce(名词后缀)"),
            ("halves", [
                {"text": "half", "meaning": "一半", "role": "root"},
                {"text": "es", "meaning": "复数", "role": "suffix"},
            ], "half(一半)-es(复数)"),
        ]
        for word, parts, expected in cases:
            with self.subTest(word=word):
                roots, status, reason = generator.validate_result(self.candidate(word), {
                    "splittable": True,
                    "parts": parts,
                })
                self.assertFalse(reason)
                self.assertEqual(status, "verified")
                self.assertEqual(roots, expected)

    def test_rejects_parts_that_cannot_rebuild_word(self):
        cases = [
            ("pollution", [
                {"text": "pollut", "meaning": "污染", "role": "root"},
                {"text": "xyz", "meaning": "乱拼", "role": "suffix"},
            ]),
            ("happiness", [
                {"text": "happ", "meaning": "快乐", "role": "root"},
                {"text": "ness", "meaning": "性质", "role": "suffix"},
            ]),
        ]
        for word, parts in cases:
            with self.subTest(word=word):
                roots, status, reason = generator.validate_result(self.candidate(word), {
                    "splittable": True,
                    "parts": parts,
                })
                self.assertFalse(roots)
                self.assertFalse(status)
                self.assertIn("无法拼回", reason)

    def test_accepts_single_letter_affix_with_valid_root(self):
        cases = [
            ("amaze", [
                {"text": "a", "meaning": "去", "role": "prefix"},
                {"text": "maze", "meaning": "迷宫", "role": "root"},
            ], "a(去)-maze(迷宫)"),
            ("restraint", [
                {"text": "re", "meaning": "回", "role": "prefix"},
                {"text": "strain", "meaning": "拉紧", "role": "root"},
                {"text": "t", "meaning": "名词后缀", "role": "suffix"},
            ], "re(回)-strain(拉紧)-t(名词后缀)"),
            ("sunny", [
                {"text": "sun", "meaning": "太阳", "role": "root"},
                {"text": "y", "meaning": "形容词后缀", "role": "suffix"},
            ], "sun(太阳)-y(形容词后缀)"),
        ]
        for word, parts, expected in cases:
            with self.subTest(word=word):
                roots, status, reason = generator.validate_result(self.candidate(word), {
                    "splittable": True,
                    "parts": parts,
                })
                self.assertFalse(reason)
                self.assertEqual(status, "verified")
                self.assertEqual(roots, expected)

    def test_rejects_single_letter_root_or_multiple_single_letter_affixes(self):
        cases = [
            ("amaze", [
                {"text": "a", "meaning": "核心", "role": "root"},
                {"text": "maze", "meaning": "迷宫", "role": "suffix"},
            ]),
            ("amaze", [
                {"text": "a", "meaning": "核心", "role": "compound"},
                {"text": "maze", "meaning": "迷宫", "role": "compound"},
            ]),
            ("amaze", [
                {"text": "a", "meaning": "去", "role": "prefix"},
                {"text": "maz", "meaning": "迷", "role": "root"},
                {"text": "e", "meaning": "动词后缀", "role": "suffix"},
            ]),
        ]
        for word, parts in cases:
            with self.subTest(parts=parts):
                roots, status, reason = generator.validate_result(self.candidate(word), {
                    "splittable": True,
                    "parts": parts,
                })
                self.assertFalse(roots)
                self.assertFalse(status)
                self.assertTrue(reason)

    def test_accepts_explicit_not_applicable_without_fake_roots(self):
        roots, status, reason = generator.validate_result(self.candidate("achieve"), {
            "splittable": False,
            "parts": [],
            "reason": "没有可靠的现代英语表面拆分",
        })
        self.assertFalse(roots)
        self.assertEqual(status, "not-applicable")
        self.assertFalse(reason)

    def test_selection_skips_existing_and_reviewed_words(self):
        words = [
            {"word": "one", "level": "CET-4", "roots": "one(一)-ness(后缀)"},
            {"word": "two", "level": "CET-4", "roots": "", "rootsStatus": "not-applicable"},
            {"word": "three", "level": "CET-4", "roots": ""},
            {"word": "four", "level": "CET-6", "roots": ""},
        ]
        selected = generator.select_candidates(words, "CET-4", 100)
        self.assertEqual([item.word["word"] for item in selected], ["three"])

    def test_deepseek_client_accepts_top_level_array(self):
        response = {
            "choices": [{
                "message": {
                    "content": '[{"id":"en-1","splittable":false,"parts":[]}]',
                },
            }],
            "usage": {},
        }

        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self):
                return generator.json.dumps(response).encode("utf-8")

        client = generator.DeepSeekClient(
            "test-key", "deepseek-chat", "https://example.invalid", generator.Usage()
        )
        with patch.object(generator.urllib.request, "urlopen", return_value=FakeResponse()):
            result = client.request([self.candidate()])

        self.assertIn("en-1", result)
        self.assertFalse(result["en-1"]["splittable"])

    def test_review_prompt_allows_extended_roots_and_blocks_bad_splits(self):
        prompt = generator.review_prompt()
        self.assertIn("语义桥", prompt)
        self.assertIn("伪词根", prompt)
        self.assertIn("循环解释", prompt)
        self.assertIn("headline", prompt)

    def test_generation_records_review_rejected_instead_of_silently_dropping(self):
        candidate = self.candidate("achieve")
        words = [candidate.word]
        report = generator.RootReport(
            generated_at="test",
            model="test",
            level="CET-4",
            max_words=1,
            batch_size=1,
        )

        class FakeClient:
            def request(self, _candidates):
                return {"en-1": {
                    "splittable": True,
                    "parts": [
                        {"text": "a", "meaning": "去", "role": "prefix"},
                        {"text": "chieve", "meaning": "获得", "role": "root"},
                    ],
                }}

            def review(self, _candidates, _proposals):
                return {"en-1": {"approved": False, "reason": "伪词根，chieve并非有效现代词根"}}

        generator.run_generation(FakeClient(), [candidate], 1, words, report)
        self.assertEqual(report.generated, 0)
        self.assertEqual(report.not_applicable, 1)
        self.assertEqual(report.suggestions[0]["recommendation"], "hide")
        self.assertEqual(len(report.review_rejected), 1)
        rejected = report.review_rejected[0]
        self.assertEqual(rejected["word"], "achieve")
        self.assertEqual(rejected["proposed_roots"], "a(去)-chieve(获得)")
        self.assertIn("伪词根", rejected["reason"])
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            generator.write_report(repo, report, out_prefix="reports/trial-check")
            payload = json.loads((repo / "reports" / "trial-check.json").read_text(encoding="utf-8"))
            md_text = (repo / "reports" / "trial-check.md").read_text(encoding="utf-8")
            self.assertEqual(len(payload["review_rejected"]), 1)
            self.assertIn("二轮驳回", md_text)
            self.assertIn("achieve", md_text)
            self.assertIn("伪词根", md_text)

    def test_generation_stages_suggestion_without_mutating_wordbank(self):
        candidate = self.candidate("rebuild")
        words = [candidate.word]
        report = generator.RootReport(
            generated_at="test",
            model="test",
            level="CET-4",
            max_words=1,
            batch_size=1,
        )

        class FakeClient:
            def request(self, _candidates):
                return {"en-1": {
                    "splittable": True,
                    "parts": [
                        {"text": "re", "meaning": "再次", "role": "prefix"},
                        {"text": "build", "meaning": "建造", "role": "root"},
                    ],
                }}

            def review(self, _candidates, _proposals):
                return {"en-1": {"approved": True}}

        generator.run_generation(FakeClient(), [candidate], 1, words, report)
        self.assertFalse(words[0].get("roots"))
        self.assertEqual(report.generated, 1)
        self.assertEqual(report.suggestions[0]["roots"], "re(再次)-build(建造)")

    def test_generation_can_apply_a_double_reviewed_result(self):
        candidate = self.candidate("rebuild")
        words = [candidate.word]
        report = generator.RootReport(
            generated_at="test", model="test", level="ALL", max_words=1, batch_size=1
        )

        class FakeClient:
            def request(self, _candidates):
                return {"en-1": {"splittable": True, "parts": [
                    {"text": "re", "meaning": "再次", "role": "prefix"},
                    {"text": "build", "meaning": "建造", "role": "root"},
                ]}}

            def review(self, _candidates, _proposals):
                return {"en-1": {"approved": True}}

        generator.run_generation(FakeClient(), [candidate], 1, words, report, apply_results=True)
        self.assertEqual(words[0]["roots"], "re(再次)-build(建造)")
        self.assertEqual(words[0]["rootsReview"], "auto-strict")

    def test_all_level_selects_every_english_level(self):
        words = [
            {"word": "one", "level": "CET-4", "roots": ""},
            {"word": "two", "level": "CET-6", "roots": ""},
        ]
        self.assertEqual(len(generator.select_candidates(words, "ALL", 10)), 2)

    def test_words_and_word_list_select_not_applicable_and_cross_level(self):
        words = [
            {"_id": "e1", "word": "conceal", "level": "CET-6", "roots": "", "rootsStatus": "not-applicable"},
            {"_id": "e2", "word": "able", "level": "专升本", "roots": ""},
            {"_id": "e3", "word": "other", "level": "CET-4", "roots": ""},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            word_file = Path(tmp) / "sample.txt"
            word_file.write_text("# comment\nable\n\nconceal\n", encoding="utf-8")
            targets = generator.resolve_target_words("conceal, missing", str(word_file))
        selected = generator.select_candidates(words, "CET-4", 100, target_words=targets)
        self.assertEqual([item.word["word"] for item in selected], ["conceal", "able"])

    def test_main_without_apply_writes_custom_out_and_leaves_wordbank_untouched(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)
            (repo / "data.js").write_text("const DefaultWords = [];\n", encoding="utf-8")
            en_payload = [
                {
                    "_id": "e1",
                    "word": "conceal",
                    "type": "动词",
                    "meaning": "隐藏",
                    "level": "CET-6",
                    "roots": "",
                    "rootsStatus": "not-applicable",
                },
                {
                    "_id": "e2",
                    "word": "rebuild",
                    "type": "动词",
                    "meaning": "重建",
                    "level": "专升本",
                    "roots": "",
                },
            ]
            en_text = f"const DefaultEnglishWords = {json.dumps(en_payload, ensure_ascii=False)};\n"
            (repo / "english-data.js").write_text(en_text, encoding="utf-8")
            (repo / "wordbanks").mkdir()
            wb_file = repo / "wordbanks" / "en-001.js"
            wb_text = "// untouched\n"
            wb_file.write_text(wb_text, encoding="utf-8")

            class FakeClient:
                def __init__(self, _api_key, _model, _base_url, _usage):
                    pass

                def request(self, _candidates):
                    return {
                        "e1": {"splittable": False, "parts": []},
                        "e2": {
                            "splittable": True,
                            "parts": [
                                {"text": "re", "meaning": "再次", "role": "prefix"},
                                {"text": "build", "meaning": "建造", "role": "root"},
                            ],
                        },
                    }

                def review(self, _candidates, _proposals):
                    return {"e2": {"approved": True}}

            with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "fake-key"}, clear=False), \
                 patch.object(generator, "DeepSeekClient", FakeClient), \
                 patch.object(generator, "write_wordbank_assets") as mock_write:
                rc = generator.main([
                    "--repo", str(repo),
                    "--words", "conceal,rebuild",
                    "--out", "reports/root-trial",
                ])

            self.assertEqual(rc, 0)
            mock_write.assert_not_called()
            self.assertEqual((repo / "english-data.js").read_text(encoding="utf-8"), en_text)
            self.assertEqual(wb_file.read_text(encoding="utf-8"), wb_text)
            self.assertFalse((repo / "reports" / "root-generation-latest.json").exists())
            trial_json = json.loads((repo / "reports" / "root-trial.json").read_text(encoding="utf-8"))
            self.assertEqual(trial_json["selected"], 2)
            self.assertEqual(trial_json["generated"], 1)
            self.assertEqual(trial_json["not_applicable"], 1)
            self.assertTrue((repo / "reports" / "root-trial.md").exists())


if __name__ == "__main__":
    unittest.main()
