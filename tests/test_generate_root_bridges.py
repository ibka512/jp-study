import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import generate_root_bridges as gen  # noqa: E402


class GenerateRootBridgesValidationTests(unittest.TestCase):
    def make_word(self, word="absolute", roots="ab(离去)-solute(松开)", meaning="绝对的；完全的"):
        return {
            "_id": f"en-{word}",
            "word": word,
            "level": "CET-4",
            "meaning": meaning,
            "roots": roots,
        }

    def test_rule1_rejects_invalid_kind(self):
        ok, reasons, _ = gen.validate_bridge(
            self.make_word(),
            {"kind": "metaphor", "bridge": "松开束缚 → 绝对的"},
        )
        self.assertFalse(ok)
        self.assertTrue(any("kind" in r for r in reasons))

    def test_rule2_enforces_length_bounds_per_kind(self):
        # derived 必须非空，6–24 字且含 →
        ok_empty, reasons_empty, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": ""},
        )
        self.assertFalse(ok_empty)
        self.assertTrue(any("derived" in r for r in reasons_empty))

        ok_d_short, _, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "前说→预言"},
        )
        self.assertFalse(ok_d_short)

        ok_d_long, _, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "在事情真正发生之前就提前把结果说出来 → 预言预告预测"},
        )
        self.assertFalse(ok_d_long)

        ok_d, reasons_d, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "提前说出 → 预言"},
        )
        self.assertTrue(ok_d, reasons_d)

        # extended 太短 (<6) 或太长 (>24)
        ok_short, _, _ = gen.validate_bridge(self.make_word(), {"kind": "extended", "bridge": "松→绝"})
        self.assertFalse(ok_short)
        ok_long, _, _ = gen.validate_bridge(
            self.make_word(),
            {"kind": "extended", "bridge": "把所有的束缚彻底解开以后就完全不受限制成为绝对的了"},
        )
        self.assertFalse(ok_long)

        # opaque 太短 (<10) 或太长 (>28)
        ok_o_short, _, _ = gen.validate_bridge(
            self.make_word("abandon", "a(去)-ban(禁止)-don(给予)", "放弃；抛弃"),
            {"kind": "opaque", "bridge": "助记：记放弃"},
        )
        self.assertFalse(ok_o_short)
        ok_o_long, _, _ = gen.validate_bridge(
            self.make_word("abandon", "a(去)-ban(禁止)-don(给予)", "放弃；抛弃"),
            {"kind": "opaque", "bridge": "助记拆解，非真词源，这个词原本来自很古老的法语表达所以请直接记放弃吧"},
        )
        self.assertFalse(ok_o_long)

    def test_rule3_rejects_english_leaks(self):
        # 含原词
        ok_w, reasons_w, _ = gen.validate_bridge(
            self.make_word("expose", "ex(向外)-pose(放置)", "使接触；揭露"),
            {"kind": "extended", "bridge": "把expose放到外面 → 揭露"},
        )
        self.assertFalse(ok_w)
        self.assertTrue(any("英文" in r for r in reasons_w))

        # 含 >=3 连续英文字母
        ok_e, reasons_e, _ = gen.validate_bridge(
            self.make_word("expose", "ex(向外)-pose(放置)", "使接触；揭露"),
            {"kind": "extended", "bridge": "向外pos放置 → 敞开揭露"},
        )
        self.assertFalse(ok_e)
        self.assertTrue(any("英文" in r for r in reasons_e))

        # derived 含英文同样被拒
        ok_d_en, reasons_d_en, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "提前pre说出 → 预言"},
        )
        self.assertFalse(ok_d_en)
        self.assertTrue(any("英文" in r for r in reasons_d_en))

    def test_rule4_anti_circular_and_arrow_for_extended(self):
        # extended 缺少箭头
        ok_no_arrow, reasons, _ = gen.validate_bridge(
            self.make_word(),
            {"kind": "extended", "bridge": "彻底松开束缚不再受任何限制"},
        )
        self.assertFalse(ok_no_arrow)
        self.assertTrue(any("→" in r for r in reasons))

        # 直接抄释义
        ok_circ, reasons_c, _ = gen.validate_bridge(
            self.make_word("absolute", "ab(离去)-solute(松开)", "绝对的；完全的"),
            {"kind": "extended", "bridge": "意思是绝对的；完全的"},
        )
        self.assertFalse(ok_circ)
        self.assertTrue(any("→" in r or "循环" in r or "释义" in r for r in reasons_c))

        ok_circ2, reasons_c2, _ = gen.validate_bridge(
            self.make_word("absolute", "ab(离去)-solute(松开)", "绝对的；完全的"),
            {"kind": "extended", "bridge": "绝对的 → 完全的"},
        )
        self.assertFalse(ok_circ2)
        self.assertTrue(any("循环" in r or "释义" in r for r in reasons_c2))

        # derived 缺 → 被拒
        ok_d_no_arrow, reasons_d_na, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "提前把话讲出来"},
        )
        self.assertFalse(ok_d_no_arrow)
        self.assertTrue(any("→" in r for r in reasons_d_na))

        # derived 的 → 前字面部分为空被拒
        ok_d_empty_left, reasons_d_el, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "→ 预言，预告"},
        )
        self.assertFalse(ok_d_empty_left)
        self.assertTrue(any("→" in r for r in reasons_d_el))

        # derived 纯抄释义被拒，但允许字面推导以释义收尾
        ok_d_copy, reasons_d_cp, _ = gen.validate_bridge(
            self.make_word("predict", "pre(前)-dict(说)", "预言，预告，预测"),
            {"kind": "derived", "bridge": "预言 → 预告"},
        )
        self.assertFalse(ok_d_copy)
        self.assertTrue(any("循环" in r or "释义" in r for r in reasons_d_cp))

        ok_d_tail, reasons_d_tail, _ = gen.validate_bridge(
            self.make_word("unhappy", "un(不)-happy(开心)", "不开心的；难过的"),
            {"kind": "derived", "bridge": "不开心 → 不开心的"},
        )
        self.assertTrue(ok_d_tail, reasons_d_tail)

    def test_rule5_opaque_honesty_red_line(self):
        w = self.make_word("abandon", "a(去)-ban(禁止)-don(给予)", "放弃；抛弃")
        # 缺少诚实关键词
        ok_missing, reasons, _ = gen.validate_bridge(
            w, {"kind": "opaque", "bridge": "去禁止给予就会失去一切而放弃"}
        )
        self.assertFalse(ok_missing)
        self.assertTrue(any("诚实" in r or "助记" in r for r in reasons))

        # 含禁止措辞
        ok_forbid, reasons2, _ = gen.validate_bridge(
            w, {"kind": "opaque", "bridge": "助记：词根就是去禁止给予，直接记放弃"}
        )
        self.assertFalse(ok_forbid)
        self.assertTrue(any("禁止" in r or "误导" in r for r in reasons2))

        # 合法 opaque
        ok_good, reasons3, _ = gen.validate_bridge(
            w, {"kind": "opaque", "bridge": "助记拆解，非真词源；源自古法语，直接记“放弃”"}
        )
        self.assertTrue(ok_good, reasons3)

    def test_rule6_single_letter_or_unreconstructable_roots(self):
        # 单字母片段 a(去) 不许标 derived
        w_single = self.make_word("achieve", "a(去)-chieve(头)", "达到；取得")
        ok_d, reasons_d, _ = gen.validate_bridge(w_single, {"kind": "derived", "bridge": "走向尽头 → 达到"})
        self.assertFalse(ok_d)
        self.assertTrue(any("derived" in r for r in reasons_d))

        # 字母拼不回原词不许标 derived
        w_mismatch = self.make_word("academic", "academ(学院)-ic(形容词后缀)", "学术的")
        # 故意构造拼不回原词的 roots
        w_broken = self.make_word("administration", "ad(向)-mini(小)-tion(名词)", "管理；行政")
        ok_b, reasons_b, _ = gen.validate_bridge(w_broken, {"kind": "derived", "bridge": "向下协助事务 → 管理"})
        self.assertFalse(ok_b)
        self.assertTrue(any("derived" in r for r in reasons_b))

        # 标 extended 可过但必须进人工复核清单
        ok_e, reasons_e, flags = gen.validate_bridge(
            w_broken,
            {"kind": "extended", "bridge": "向下协助处理事务 → 统筹管理"},
        )
        self.assertTrue(ok_e, reasons_e)
        self.assertTrue(flags["manual_review"])

        # 正常可拼回词不触发 Rule 6
        self.assertFalse(gen.has_fragile_roots(w_mismatch)[0])

    def test_rule7_records_suggested_roots_fixes_without_mutating_words(self):
        words = [
            {
                "_id": "en-reaction",
                "word": "reaction",
                "level": "CET-4",
                "meaning": "反应；反作用",
                "roots": "re(再次)-act(做)-ion(名词后缀)",
            }
        ]

        class FakeClient:
            def __init__(self):
                self.calls = 0

            def generate(self, batch):
                self.calls += 1
                return {
                    "reaction": {
                        "word": "reaction",
                        "kind": "extended",
                        "bridge": "受到刺激后反向回应 → 反应",
                        "suggested_roots_fix": "re 应为“回/反”而非“再次”",
                    }
                }

            def review(self, batch, proposals):
                self.calls += 1
                return {
                    "reaction": {
                        "word": "reaction",
                        "approved": True,
                        "kind": proposals["reaction"]["kind"],
                        "bridge": proposals["reaction"]["bridge"],
                        "suggested_roots_fix": proposals["reaction"].get("suggested_roots_fix", ""),
                    }
                }

        client = FakeClient()
        with tempfile.TemporaryDirectory() as td:
            out_prefix = Path(td) / "bridge-test"
            report = gen.run_pipeline(words, client=client, out_prefix=out_prefix, batch_size=5)
            # 原词条 roots 未被改写
            self.assertEqual(words[0]["roots"], "re(再次)-act(做)-ion(名词后缀)")
            self.assertEqual(len(report["suggested_roots_fixes"]), 1)
            self.assertEqual(report["suggested_roots_fixes"][0]["word"], "reaction")
            self.assertTrue((Path(f"{out_prefix}.json")).exists())
            self.assertTrue((Path(f"{out_prefix}.md")).exists())


class GenerateRootBridgesResumeAndRetryTests(unittest.TestCase):
    def test_resume_skips_matching_valid_entries_and_reruns_changed_roots(self):
        words = [
            {
                "_id": "en-1",
                "word": "predict",
                "level": "CET-4",
                "meaning": "预言，预告，预测",
                "roots": "pre(前)-dict(说)",
            },
            {
                "_id": "en-2",
                "word": "expose",
                "level": "CET-4",
                "meaning": "使接触；揭露",
                "roots": "ex(向外)-pose(放置)",
            },
        ]

        existing = {
            "results": {
                "predict": {
                    "kind": "derived",
                    "bridge": "提前说出 → 预言",
                    "roots": "pre(前)-dict(说)",
                },
                "expose": {
                    "kind": "extended",
                    "bridge": "旧桥接 → 暴露",
                    "roots": "ex(出)-pose(摆)",  # 旧 roots，已变更，不能跳过
                },
            }
        }

        seen_words = []

        class FakeClient:
            def __init__(self):
                self.calls = 0

            def generate(self, batch):
                self.calls += 1
                seen_words.extend(w["word"] for w in batch)
                return {
                    "expose": {
                        "word": "expose",
                        "kind": "extended",
                        "bridge": "放到外面敞开 → 暴露在外或揭露",
                    }
                }

            def review(self, batch, proposals):
                self.calls += 1
                return {
                    "expose": {
                        "word": "expose",
                        "approved": True,
                        "kind": "extended",
                        "bridge": "放到外面敞开 → 暴露在外或揭露",
                    }
                }

        with tempfile.TemporaryDirectory() as td:
            out_prefix = Path(td) / "resume-test"
            Path(f"{out_prefix}.json").write_text(json.dumps(existing, ensure_ascii=False), encoding="utf-8")
            client = FakeClient()
            report = gen.run_pipeline(words, client=client, out_prefix=out_prefix, batch_size=5)

            self.assertEqual(seen_words, ["expose"])
            self.assertEqual(report["summary"]["skipped_resumed"], 1)
            self.assertEqual(report["results"]["predict"]["kind"], "derived")
            self.assertEqual(report["results"]["predict"]["bridge"], "提前说出 → 预言")
            self.assertEqual(report["results"]["expose"]["roots"], "ex(向外)-pose(放置)")

    def test_resume_reruns_empty_derived_and_keeps_generated_bridge(self):
        words = [
            {
                "_id": "en-1",
                "word": "predict",
                "level": "CET-4",
                "meaning": "预言，预告，预测",
                "roots": "pre(前)-dict(说)",
            },
            {
                "_id": "en-2",
                "word": "absolute",
                "level": "CET-4",
                "meaning": "绝对的；完全的",
                "roots": "ab(离去)-solute(松开)",
            },
        ]
        existing = {
            "results": {
                "predict": {
                    "kind": "derived",
                    "bridge": "",
                    "roots": "pre(前)-dict(说)",
                },
                "absolute": {
                    "kind": "extended",
                    "bridge": "彻底松开束缚 → 不受限制 → 绝对的",
                    "roots": "ab(离去)-solute(松开)",
                },
            }
        }
        seen_words = []

        class FakeClient:
            def generate(self, batch):
                seen_words.extend(w["word"] for w in batch)
                return {
                    "predict": {
                        "word": "predict",
                        "kind": "derived",
                        "bridge": "提前说出 → 预言",
                    }
                }

            def review(self, batch, proposals):
                return {
                    "predict": {
                        "word": "predict",
                        "approved": True,
                        "kind": "derived",
                        "bridge": "提前说出 → 预言",
                    }
                }

        with tempfile.TemporaryDirectory() as td:
            out_prefix = Path(td) / "resume-derived"
            Path(f"{out_prefix}.json").write_text(json.dumps(existing, ensure_ascii=False), encoding="utf-8")
            report = gen.run_pipeline(words, client=FakeClient(), out_prefix=out_prefix, batch_size=5)
            self.assertEqual(seen_words, ["predict"])
            self.assertEqual(report["summary"]["skipped_resumed"], 1)
            self.assertEqual(report["results"]["predict"]["bridge"], "提前说出 → 预言")
            self.assertEqual(report["results"]["absolute"]["bridge"], "彻底松开束缚 → 不受限制 → 绝对的")

    def test_retries_twice_then_records_failure(self):
        words = [
            {
                "_id": "en-1",
                "word": "absolute",
                "level": "CET-4",
                "meaning": "绝对的；完全的",
                "roots": "ab(离去)-solute(松开)",
            }
        ]

        class AlwaysBadClient:
            def __init__(self):
                self.gen_calls = 0

            def generate(self, batch):
                self.gen_calls += 1
                return {
                    "absolute": {
                        "word": "absolute",
                        "kind": "extended",
                        "bridge": "absolute太短",  # 持续违规：含英文 + 缺箭头
                    }
                }

            def review(self, batch, proposals):
                return {
                    "absolute": {
                        "word": "absolute",
                        "approved": True,
                        "kind": "extended",
                        "bridge": "absolute太短",
                    }
                }

        with tempfile.TemporaryDirectory() as td:
            out_prefix = Path(td) / "retry-test"
            client = AlwaysBadClient()
            report = gen.run_pipeline(words, client=client, out_prefix=out_prefix, batch_size=5)
            # 初次 + 最多重试 2 次 = 3 次
            self.assertEqual(client.gen_calls, 3)
            self.assertEqual(len(report["failures"]), 1)
            self.assertEqual(report["failures"][0]["word"], "absolute")
            self.assertGreaterEqual(report["summary"]["validation_rejections"], 3)

    def test_gateway_runtime_error_is_recorded_not_fatal(self):
        words = [
            {
                "_id": "en-1",
                "word": "absolute",
                "level": "CET-4",
                "meaning": "绝对的；完全的",
                "roots": "ab(离去)-solute(松开)",
            }
        ]

        class FlakyClient:
            def __init__(self):
                self.gen_calls = 0

            def generate(self, batch):
                self.gen_calls += 1
                raise RuntimeError("网关请求连续失败：Expecting ',' delimiter")

            def review(self, batch, proposals):
                raise AssertionError("review 不应在 generate 抛错后被调用")

        with tempfile.TemporaryDirectory() as td:
            out_prefix = Path(td) / "err-test"
            client = FlakyClient()
            report = gen.run_pipeline(words, client=client, out_prefix=out_prefix, batch_size=5)
            self.assertEqual(client.gen_calls, 3)
            self.assertEqual(len(report["failures"]), 1)
            self.assertIn("网关响应异常", "；".join(report["failures"][0]["reasons"]))

    def test_gateway_key_loaded_from_env_or_config_without_leaking(self):
        with tempfile.TemporaryDirectory() as td:
            cfg = Path(td) / "config.json"
            cfg.write_text(json.dumps({"api_key": "secret-gateway-test-key"}), encoding="utf-8")
            with patch.dict("os.environ", {}, clear=False):
                # 确认从 config 读取
                key = gen.load_gateway_key(config_path=cfg, env={})
                self.assertEqual(key, "secret-gateway-test-key")
                # 环境变量覆盖优先
                key_env = gen.load_gateway_key(config_path=cfg, env={"ZNZR_GATEWAY_KEY": "env-override"})
                self.assertEqual(key_env, "env-override")


if __name__ == "__main__":
    unittest.main()
