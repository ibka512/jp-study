import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DOCS_SRC = REPO_ROOT / "docs-src"
WORDSETS_JS = REPO_ROOT / "wordbanks" / "word-sets.js"

NODE_READ_SETS = (
    "const vm=require('vm'), fs=require('fs');"
    "const ctx={window:{}}; ctx.globalThis=ctx;"
    "vm.runInNewContext(fs.readFileSync(process.argv[1],'utf8'), ctx);"
    "const s=ctx.window.ZHONGRI_WORD_SETS;"
    "console.log(JSON.stringify({"
    "highfreq690:s.highfreq690.length, exam600:s.exam600.length, must2287:s.must2287.length,"
    "metaKeys:Object.keys(ctx.window.ZHONGRI_WORD_SET_META),"
    "allLower:Object.values(s).every(a=>a.every(w=>w===w.trim().toLowerCase())),"
    "dupes:Object.fromEntries(Object.entries(s).map(([k,a])=>[k,a.length-new Set(a).size]))"
    "}));"
)


class BuildWordSetsTests(unittest.TestCase):
    def test_committed_word_sets_asset_is_valid_and_complete(self):
        """CI 里没有 docs-src（已 gitignore），改为校验随仓库发布的生成物。"""
        res = subprocess.run(
            ["node", "-e", NODE_READ_SETS, str(WORDSETS_JS)],
            capture_output=True,
            text=True,
            check=True,
        )
        summary = json.loads(res.stdout)
        self.assertEqual(summary["highfreq690"], 682)
        self.assertEqual(summary["exam600"], 600)
        self.assertEqual(summary["must2287"], 2287)
        self.assertEqual(summary["metaKeys"], ["highfreq690", "exam600", "must2287"])
        self.assertTrue(summary["allLower"], "词表应已小写归一")
        self.assertEqual(summary["dupes"], {"highfreq690": 0, "exam600": 0, "must2287": 0})

    def test_normalize_headword_rules(self):
        from tools.build_word_sets import normalize_headword

        self.assertEqual(normalize_headword("**Internet**"), "internet")
        self.assertEqual(normalize_headword("  **the Pacific Ocean**  "), "the pacific ocean")
        self.assertEqual(normalize_headword("A.M."), "a.m.")
        self.assertEqual(normalize_headword("a.m."), "a.m.")
        self.assertEqual(normalize_headword("X-ray"), "x-ray")
        self.assertEqual(normalize_headword("o'clock"), "o'clock")
        self.assertEqual(normalize_headword("liter/litre"), "liter/litre")
        self.assertEqual(normalize_headword("  **exam** `[igˈzæm]` *n.* 考试 "), "exam")

    def test_parse_markdown_word_set_strips_noise_and_dedups(self):
        from tools.build_word_sets import parse_markdown_word_set

        sample = """---
title: 示例词表
tags: [测试]
---

# 示例词表

> 来源说明

- [ ] **Apple** *n.* 苹果
- [x] **apple** `[ˈæpl]` *n.* 苹果（重复小写后应去重）
- [ ] **a.m.** *adv.* 上午
- [ ] **liter/litre** *n.* 升
- [ ] **the Pacific Ocean** 太平洋
- meter\u3000米, 公尺
- ok\t好，行
- [ ] 今天先完成 **Group 01（1–50）**，只看英文回想中文释义。
"""
        words = parse_markdown_word_set(sample)
        self.assertEqual(
            words,
            ["apple", "a.m.", "liter/litre", "the pacific ocean", "meter", "ok"],
        )

    @unittest.skipUnless(DOCS_SRC.is_dir(), "docs-src/ 仅本地存在（已 gitignore），CI 跳过")
    def test_build_word_sets_from_docs_src_counts_and_determinism(self):
        from tools.build_word_sets import build_word_sets, render_word_sets_js

        docs_src = DOCS_SRC

        word_sets, meta = build_word_sets(docs_src)
        self.assertEqual(list(word_sets.keys()), ["highfreq690", "exam600", "must2287"])
        self.assertEqual(len(word_sets["highfreq690"]), 682)
        self.assertEqual(len(word_sets["exam600"]), 600)
        self.assertEqual(len(word_sets["must2287"]), 2287)

        self.assertEqual(meta["highfreq690"]["declared"], 682)
        self.assertEqual(meta["highfreq690"]["parsed"], 682)
        self.assertEqual(meta["highfreq690"]["titleDeclared"], 690)
        self.assertEqual(meta["exam600"]["declared"], 600)
        self.assertEqual(meta["exam600"]["parsed"], 600)
        self.assertEqual(meta["must2287"]["declared"], 2287)
        self.assertEqual(meta["must2287"]["parsed"], 2287)

        for key, items in word_sets.items():
            self.assertEqual(len(items), len(set(items)), f"{key} 存在重复词")
            for w in items:
                self.assertEqual(w, w.strip().lower(), f"{key} 未小写归一: {w!r}")

        js_first = render_word_sets_js(word_sets, meta)
        js_second = render_word_sets_js(word_sets, meta)
        self.assertEqual(js_first, js_second)

    @unittest.skipUnless(DOCS_SRC.is_dir(), "docs-src/ 仅本地存在（已 gitignore），CI 跳过")
    def test_cli_generates_deterministic_browser_js(self):
        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "word-sets.js"
            res = subprocess.run(
                [
                    sys.executable,
                    str(REPO_ROOT / "tools/build_word_sets.py"),
                    "--src",
                    str(DOCS_SRC),
                    "--out",
                    str(out_path),
                ],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            first_bytes = out_path.read_bytes()

            res2 = subprocess.run(
                [
                    sys.executable,
                    str(REPO_ROOT / "tools/build_word_sets.py"),
                    "--src",
                    str(REPO_ROOT / "docs-src"),
                    "--out",
                    str(out_path),
                ],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res2.returncode, 0, res2.stderr)
            self.assertEqual(first_bytes, out_path.read_bytes())

            check_js = subprocess.run(
                [
                    "node",
                    "-e",
                    (
                        "const vm=require('vm'), fs=require('fs');"
                        "const ctx={window:{}}; ctx.globalThis=ctx;"
                        "vm.runInNewContext(fs.readFileSync(process.argv[1],'utf8'), ctx);"
                        "console.log(JSON.stringify({"
                        "highfreq690: ctx.window.ZHONGRI_WORD_SETS.highfreq690.length,"
                        "exam600: ctx.window.ZHONGRI_WORD_SETS.exam600.length,"
                        "must2287: ctx.window.ZHONGRI_WORD_SETS.must2287.length,"
                        "metaKeys: Object.keys(ctx.window.ZHONGRI_WORD_SET_META)"
                        "}));"
                    ),
                    str(out_path),
                ],
                capture_output=True,
                text=True,
                check=True,
            )
            summary = json.loads(check_js.stdout)
            self.assertEqual(summary["highfreq690"], 682)
            self.assertEqual(summary["exam600"], 600)
            self.assertEqual(summary["must2287"], 2287)
            self.assertEqual(summary["metaKeys"], ["highfreq690", "exam600", "must2287"])


if __name__ == "__main__":
    unittest.main()
