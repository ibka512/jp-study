import argparse
import json
import shutil
import subprocess
import sqlite3
import tempfile
import unittest
import zipfile
from pathlib import Path

import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import wordbank_compiler as compiler


class WordbankCompilerTests(unittest.TestCase):
    def test_detects_japanese_fields_and_strips_anki_markup(self):
        fields = ["Expression", "Reading", "Meaning", "Example"]
        mapping = compiler.detect_mapping(fields, "ja")
        self.assertEqual(mapping["word"], "Expression")
        self.assertEqual(mapping["kana"], "Reading")
        self.assertEqual(mapping["meaning"], "Meaning")
        self.assertEqual(compiler.clean_text("<b>学校</b><br>[sound:a.mp3]学校。"), "学校\n学校。")

    def test_csv_without_header_uses_front_and_back(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "words.tsv"
            path.write_text("apple\t苹果\nbook\t书\n", encoding="utf-8")
            batch = compiler.read_tabular(path)
        self.assertEqual(batch.fields[:2], ["Front", "Back"])
        mapping = compiler.detect_mapping(batch.fields, "en")
        self.assertEqual(mapping, {"word": "Front", "meaning": "Back"})

    def test_apkg_prefers_real_collection_anki21_over_dummy(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            dummy = folder / "dummy.sqlite"
            real = folder / "real.sqlite"
            self._create_anki(dummy, "Dummy", "占位")
            self._create_anki(real, "季節", "季节")
            apkg = folder / "deck.apkg"
            with zipfile.ZipFile(apkg, "w") as archive:
                archive.write(dummy, "collection.anki2")
                archive.write(real, "collection.anki21")
            batches = compiler.read_apkg(apkg, folder / "unpacked")
        self.assertEqual(batches[0].rows[0]["Expression"], "季節")

    def test_merge_keeps_existing_id_and_stable_new_id(self):
        existing = [{"_id": "keep-me", "word": "学校", "kana": "がっこう", "meaning": "学校", "tags": []}]
        incoming = [
            {"word": "学校", "kana": "がっこう", "meaning": "学校；学堂", "type": "名词", "tags": ["N5"]},
            {"word": "先生", "kana": "せんせい", "meaning": "老师", "type": "名词", "tags": []},
        ]
        report = compiler.Report("fixture", "fixture", "CC0-1.0", "ja")
        first = compiler.merge_entries(existing, incoming, "ja", report)
        second_report = compiler.Report("fixture", "fixture", "CC0-1.0", "ja")
        second = compiler.merge_entries(existing, incoming, "ja", second_report)
        self.assertEqual(first[0]["_id"], "keep-me")
        self.assertEqual(first[1]["_id"], second[1]["_id"])
        self.assertEqual(first[0]["type"], "名词")
        self.assertTrue(report.conflicts)

    def test_license_is_required(self):
        with self.assertRaises(compiler.CompilerError):
            compiler.validate_license("unknown")
        compiler.validate_license("CC-BY-4.0")

    def test_private_query_is_not_written_to_report(self):
        self.assertEqual(
            compiler.safe_source_label("https://example.com/deck.apkg?token=secret#x"),
            "https://example.com/deck.apkg",
        )

    def test_end_to_end_dry_run_does_not_modify_repo(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "words.json"
            source.write_text(json.dumps([
                {"word": "compilerfixture", "meaning": "编译器测试词", "type": "名词"}
            ], ensure_ascii=False), encoding="utf-8")
            before = (ROOT / "english-data.js").read_bytes()
            existing_count = len(compiler.load_js_words(ROOT / "english-data.js", "DefaultEnglishWords"))
            args = argparse.Namespace(
                source=str(source), language="en", license="CC0-1.0", source_name="测试",
                repo=str(ROOT), field_map="", level="TEST", folder="测试词库", max_words=0,
                ai_mode="off", ai_key_env="DEEPSEEK_API_KEY", ai_base_url="https://api.deepseek.com",
                ai_model="deepseek-v4-flash", dry_run=True,
            )
            report = compiler.run(args)
            after = (ROOT / "english-data.js").read_bytes()
        self.assertEqual(before, after)
        self.assertEqual(report.added, 1)
        self.assertEqual(report.output_counts["en"], existing_count + 1)

    def test_end_to_end_write_generates_both_data_and_report(self):
        with tempfile.TemporaryDirectory() as folder:
            repo = Path(folder) / "repo"
            shutil.copytree(
                ROOT,
                repo,
                ignore=shutil.ignore_patterns(
                    ".git",
                    "__pycache__",
                    "node_modules",
                    "dist",
                    "android",
                    "ios",
                    "assets",
                ),
            )
            existing_count = len(compiler.load_js_words(repo / "data.js", "DefaultWords"))
            args = argparse.Namespace(
                source=str(ROOT / "tests" / "fixtures" / "sample-ja.tsv"), language="ja",
                license="CC0-1.0", source_name="测试日语词库", repo=str(repo), field_map="",
                level="N5", folder="导入词库", max_words=0, ai_mode="off",
                ai_key_env="DEEPSEEK_API_KEY", ai_base_url="https://api.deepseek.com",
                ai_model="deepseek-v4-flash", dry_run=False,
            )
            report = compiler.run(args)
            generated = compiler.load_js_words(repo / "data.js", "DefaultWords")
            report_json = json.loads((repo / "reports" / "wordbank-latest.json").read_text(encoding="utf-8"))
            service_worker = (repo / "sw.js").read_text(encoding="utf-8")
            runtime = subprocess.run(
                ["node", "--test", "tests/wordbank-loader.test.js",
                 "tests/wordbank-runtime.test.js", "tests/service-worker-precache.test.js"],
                cwd=repo, capture_output=True, text=True, timeout=30,
            )
            self.assertEqual(runtime.returncode, 0, runtime.stdout + runtime.stderr)
        self.assertEqual(report.added, 2)
        self.assertEqual(len(generated), existing_count + 2)
        self.assertEqual(generated[-1]["word"], "鐘日試験語乙")
        self.assertEqual(report_json["added"], 2)
        self.assertIn("zhongri-wordbank-", service_worker)

    def test_write_wordbank_assets_syncs_sw_precache_when_chunk_count_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            repo = Path(folder) / "repo"
            shutil.copytree(
                ROOT,
                repo,
                ignore=shutil.ignore_patterns(
                    ".git",
                    "__pycache__",
                    "node_modules",
                    "dist",
                    "android",
                    "ios",
                    "assets",
                ),
            )
            ja_words = compiler.load_js_words(repo / "data.js", "DefaultWords")
            en_words = compiler.load_js_words(repo / "english-data.js", "DefaultEnglishWords")
            compiler.write_wordbank_assets(repo, ja_words, en_words)
            check = subprocess.run(
                ["node", "scripts/sync-shell-assets.mjs", "--check"],
                cwd=repo,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(check.returncode, 0, check.stdout + check.stderr)

    def test_render_wordbank_manifest_preserves_root_bridges(self):
        manifest = compiler.render_wordbank_manifest(["wordbanks/ja-001.js", "wordbanks/en-001.js"])
        self.assertIn('"./wordbanks/root-bridges.js"', manifest)
        self.assertLess(manifest.index('"./wordbanks/en-001.js"'), manifest.index('"./wordbanks/root-bridges.js"'))

    def test_decode_text_preserves_gb18030_and_shift_jis_without_utf16_mojibake(self):
        gb_src = "单词,意思\n苹果,水果\n"
        sjis_src = "単語,読み,意味\n学校,がっこう,学校\n"
        utf16_src = "单词,意思\n测试,ok\n"
        self.assertEqual(compiler.decode_text(gb_src.encode("gb18030")), gb_src)
        self.assertEqual(compiler.decode_text(sjis_src.encode("shift_jis")), sjis_src)
        self.assertEqual(compiler.decode_text(utf16_src.encode("utf-16")), utf16_src)

    def test_safe_source_label_strips_basic_auth_credentials(self):
        labeled = compiler.safe_source_label("https://user:secret_token@example.com:8443/path/words.csv?sig=abc")
        self.assertEqual(labeled, "https://example.com:8443/path/words.csv")
        self.assertNotIn("secret_token", labeled)

    def test_rejects_loopback_and_private_urls(self):
        for bad_url in (
            "http://example.com/words.csv",
            "ftp://example.com/words.csv",
            "file:///etc/passwd",
            "https://127.0.0.1/secret",
            "https://10.0.0.1/secret",
            "https://172.16.0.1/secret",
            "https://192.168.1.1/secret",
            "https://169.254.169.254/latest/meta-data/",
            "https://[::1]/secret",
            "https://[fc00::1]/secret",
            "https://[fd12::1]/secret",
            "https://localhost:8080/test",
        ):
            with self.subTest(url=bad_url):
                with self.assertRaises(compiler.CompilerError):
                    compiler._validate_public_http_url(bad_url)

        compiler._validate_public_http_url("https://93.184.216.34/words.csv")

    def test_materialize_source_rejects_non_https_schemes(self):
        with tempfile.TemporaryDirectory() as folder:
            for bad_source in (
                "file:///etc/passwd",
                "ftp://example.com/words.csv",
                "http://93.184.216.34/words.csv",
            ):
                with self.subTest(source=bad_source):
                    with self.assertRaises(compiler.CompilerError):
                        compiler.materialize_source(bad_source, Path(folder))

    def test_safe_redirect_handler_blocks_private_targets_limits_hops_and_strips_auth(self):
        import io
        import urllib.request

        handler = compiler._SafeRedirectHandler(max_redirects=3)
        req = urllib.request.Request(
            "https://93.184.216.34/start",
            headers={"Authorization": "Bearer secret-token", "X-Keep": "1"},
        )
        req.add_unredirected_header("Authorization", "Bearer secret-token")

        # 1. 重定向到内网地址必须在发出前拦截
        for bad_target in ("https://127.0.0.1/internal", "http://93.184.216.34/plain", "https://169.254.169.254/meta"):
            with self.subTest(target=bad_target):
                with self.assertRaises(compiler.CompilerError):
                    handler.redirect_request(req, io.BytesIO(), 302, "Found", {}, bad_target)

        # 2. 合法公网 https 重定向剥离 Authorization
        next_req = handler.redirect_request(
            req, io.BytesIO(), 302, "Found", {}, "https://93.184.216.35/next"
        )
        self.assertIsNotNone(next_req)
        self.assertFalse(any(k.lower() == "authorization" for k in next_req.headers))
        self.assertFalse(any(k.lower() == "authorization" for k in next_req.unredirected_hdrs))

        # 3. 最多 3 跳，第 4 跳拒绝
        hop2 = handler.redirect_request(next_req, io.BytesIO(), 302, "Found", {}, "https://93.184.216.36/h2")
        hop3 = handler.redirect_request(hop2, io.BytesIO(), 302, "Found", {}, "https://93.184.216.37/h3")
        with self.assertRaises(compiler.CompilerError):
            handler.redirect_request(hop3, io.BytesIO(), 302, "Found", {}, "https://93.184.216.38/h4")

    @staticmethod
    def _create_anki(path: Path, word: str, meaning: str):
        connection = sqlite3.connect(path)
        models = {
            "100": {
                "name": "Japanese",
                "flds": [{"name": "Expression", "ord": 0}, {"name": "Reading", "ord": 1}, {"name": "Meaning", "ord": 2}],
            }
        }
        connection.execute("CREATE TABLE col (models TEXT)")
        connection.execute("INSERT INTO col VALUES (?)", (json.dumps(models),))
        connection.execute("CREATE TABLE notes (mid INTEGER, flds TEXT, tags TEXT)")
        connection.execute("INSERT INTO notes VALUES (?, ?, ?)", (100, f"{word}\x1fきせつ\x1f{meaning}", "N5"))
        connection.commit()
        connection.close()


if __name__ == "__main__":
    unittest.main()
