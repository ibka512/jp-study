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

    def test_rejects_parts_that_cannot_rebuild_word(self):
        roots, status, reason = generator.validate_result(self.candidate("pollution"), {
            "splittable": True,
            "parts": [
                {"text": "pollute", "meaning": "污染", "role": "root"},
                {"text": "ion", "meaning": "名词后缀", "role": "suffix"},
            ],
        })
        self.assertFalse(roots)
        self.assertFalse(status)
        self.assertIn("无法原样拼回", reason)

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

    def test_review_prompt_names_known_misleading_splits(self):
        prompt = generator.review_prompt()
        self.assertIn("remote", prompt)
        self.assertIn("result", prompt)
        self.assertIn("headline", prompt)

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
