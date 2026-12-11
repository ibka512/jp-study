#!/usr/bin/env python3
"""Parse markdown vocabulary lists under docs-src/ into wordbanks/word-sets.js."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

WORD_SET_SPECS = (
    {
        "key": "highfreq690",
        "filename": "专升本英语_词汇_690高频词.md",
        "label": "高频词",
        "title": "专升本英语 690 个必背高频词汇",
        "declared": 682,
        "titleDeclared": 690,
        "sourceNote": "《专升本英语690个必背高频词汇》正文实收 682 词（含 4 个大洋专名与 liter/litre、licence/license）",
    },
    {
        "key": "exam600",
        "filename": "专升本英语_词汇_真题600词.md",
        "label": "真题词",
        "title": "真题词表 · 600 词",
        "declared": 600,
        "sourceNote": "四川省 2024 / 2025 / 2026 三套专升本《大学英语》原卷高频前 600 词",
    },
    {
        "key": "must2287",
        "filename": "专升本英语_词汇_首轮必背2287.md",
        "label": "必背词",
        "title": "专升本英语词汇 · 首轮必背",
        "declared": 2287,
        "sourceNote": "四份专升本词表交叉共有核心 2,287 词",
    },
)

_FRONTMATTER_RE = re.compile(r"^\s*---\r?\n[\s\S]*?\r?\n---\r?\n")
_BULLET_PREFIX_RE = re.compile(r"^\s*-\s+(?:\[[ xX]\]\s+)?")
_BOLD_HEADWORD_RE = re.compile(r"^\*\*(.+?)\*\*")
_TRAILING_NOISE_RE = re.compile(
    r"\s+(?:\[[^\]]*\]|\/[^/]*\/|\*[a-zA-Z./\s,&]+\*|[\u4e00-\u9fff].*$)"
)
_PLAIN_SPLIT_RE = re.compile(
    r"(?:[\u3000\t]|\s{2,}|\s+(?=[\[/\*]|[\u4e00-\u9fff]|(?:n|v|vt|vi|a|adj|adv|prep|conj|pron|num|art|int|aux)\b\.?))"
)


def normalize_headword(raw: str) -> str:
    """Normalize a raw markdown headword while preserving internal dots, hyphens, slashes, and apostrophes."""
    text = str(raw or "").strip()
    if text.startswith("**"):
        bold_match = _BOLD_HEADWORD_RE.match(text)
        if bold_match:
            text = bold_match.group(1)
    text = text.replace("**", "").replace("`", "")
    text = _TRAILING_NOISE_RE.sub("", text)
    text = re.sub(r"\s+", " ", text).strip().lower()
    if not text or not re.match(r"^[a-z]", text):
        return ""
    return text


def parse_markdown_word_set(text: str) -> list[str]:
    """Extract deduplicated lowercase headwords from a markdown word list."""
    body = _FRONTMATTER_RE.sub("", text, count=1)
    words: list[str] = []

    for line in body.splitlines():
        if not _BULLET_PREFIX_RE.match(line):
            continue
        content = _BULLET_PREFIX_RE.sub("", line, count=1).strip()
        if not content:
            continue

        bold_match = _BOLD_HEADWORD_RE.match(content)
        if bold_match:
            candidate = bold_match.group(1)
        elif re.match(r"^[A-Za-z]", content):
            candidate = _PLAIN_SPLIT_RE.split(content, maxsplit=1)[0]
        else:
            continue

        normalized = normalize_headword(candidate)
        if normalized:
            words.append(normalized)

    return list(dict.fromkeys(words))


def build_word_sets(src_dir: Path) -> tuple[dict[str, list[str]], dict[str, dict[str, object]]]:
    """Parse all configured source markdown files and validate counts."""
    word_sets: dict[str, list[str]] = {}
    meta: dict[str, dict[str, object]] = {}

    for spec in WORD_SET_SPECS:
        src_path = src_dir / str(spec["filename"])
        if not src_path.is_file():
            raise FileNotFoundError(f"缺少词表源文件: {src_path}")

        words = parse_markdown_word_set(src_path.read_text(encoding="utf-8"))
        declared = int(spec["declared"])
        if len(words) != declared:
            raise ValueError(
                f"{spec['key']} ({spec['filename']}) 解析数量异常: 期望 {declared}, 实际 {len(words)}"
            )

        word_sets[str(spec["key"])] = words
        entry_meta: dict[str, object] = {
            "label": spec["label"],
            "title": spec["title"],
            "sourceFile": spec["filename"],
            "sourceNote": spec["sourceNote"],
            "declared": declared,
            "parsed": len(words),
        }
        if "titleDeclared" in spec:
            entry_meta["titleDeclared"] = spec["titleDeclared"]
        meta[str(spec["key"])] = entry_meta

    return word_sets, meta


def render_word_sets_js(
    word_sets: dict[str, list[str]],
    meta: dict[str, dict[str, object]],
) -> str:
    """Render deterministic browser/CommonJS JS module exposing ZHONGRI_WORD_SETS."""
    sets_json = json.dumps(word_sets, ensure_ascii=False, separators=(",", ":"))
    meta_json = json.dumps(meta, ensure_ascii=False, indent=2)
    return (
        "/** 自动生成自 docs-src/（tools/build_word_sets.py），请勿手改。 */\n"
        "(function (root) {\n"
        f"  const RAW_SETS = {sets_json};\n"
        f"  const RAW_META = {meta_json};\n\n"
        "  const WORD_SETS = Object.freeze(\n"
        "    Object.fromEntries(\n"
        "      Object.entries(RAW_SETS).map(([key, list]) => [key, Object.freeze(list)])\n"
        "    )\n"
        "  );\n"
        "  const WORD_SET_META = Object.freeze(\n"
        "    Object.fromEntries(\n"
        "      Object.entries(RAW_META).map(([key, info]) => [key, Object.freeze(info)])\n"
        "    )\n"
        "  );\n\n"
        "  if (root && typeof root === 'object') {\n"
        "    root.ZHONGRI_WORD_SETS = WORD_SETS;\n"
        "    root.ZHONGRI_WORD_SET_META = WORD_SET_META;\n"
        "  }\n"
        "  if (typeof window !== 'undefined' && window !== root) {\n"
        "    window.ZHONGRI_WORD_SETS = WORD_SETS;\n"
        "    window.ZHONGRI_WORD_SET_META = WORD_SET_META;\n"
        "  }\n"
        "  if (typeof module === 'object' && module.exports) {\n"
        "    module.exports = { ZHONGRI_WORD_SETS: WORD_SETS, ZHONGRI_WORD_SET_META: WORD_SET_META };\n"
        "  }\n"
        "})(typeof globalThis !== 'undefined' ? globalThis : this);\n"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build wordbanks/word-sets.js from docs-src markdown.")
    parser.add_argument("--src", default="docs-src", help="Source directory containing markdown word lists")
    parser.add_argument("--out", default="wordbanks/word-sets.js", help="Output JS file path")
    args = parser.parse_args(argv)

    src_dir = Path(args.src)
    out_path = Path(args.out)

    word_sets, meta = build_word_sets(src_dir)
    js_content = render_word_sets_js(word_sets, meta)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(js_content, encoding="utf-8")

    counts_summary = ", ".join(f"{k}={len(v)}" for k, v in word_sets.items())
    print(f"已生成 {out_path} ({counts_summary})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
