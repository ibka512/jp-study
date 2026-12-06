#!/usr/bin/env python3
"""将 Markdown 格式的「母词/词根族」编译为钟日可用的静态 JSON / JS 数据。"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any


ROOT_GROUP_HEADING_RE = re.compile(r"^##\s*第\s*(\d+)\s*组\s*[·・:：]\s*(.+?)\s*$")


def clean_line(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "").replace("\r", "")).strip()


def parse_root_families_markdown(text: str) -> dict[str, dict[str, Any]]:
    """解析形如《58组母词.md》的词根母词笔记，生成以词根键索引的词族注释表。"""
    families: dict[str, dict[str, Any]] = {}
    current_keys: list[str] = []
    current_entry: dict[str, Any] | None = None

    def flush() -> None:
        nonlocal current_keys, current_entry
        if current_keys and current_entry:
            for key in current_keys:
                families[key] = dict(current_entry)
        current_keys = []
        current_entry = None

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        m_head = ROOT_GROUP_HEADING_RE.match(line)
        if m_head:
            flush()
            seq = int(m_head.group(1))
            desc = clean_line(m_head.group(2))
            keys = list(dict.fromkeys(k.lower() for k in re.findall(r"[A-Za-z]{2,}", desc)))
            meaning = clean_line(re.sub(r"[A-Za-z/\-\s]+", " ", desc))
            current_keys = keys
            current_entry = {
                "group": seq,
                "title": desc,
                "rootKeys": keys,
                "coreMeaning": meaning,
                "note": "",
                "words": [],
            }
            continue

        if current_entry is None:
            continue

        m_note = re.match(r"^[-*+]\s*辨析[：:]\s*(.+)$", line)
        if m_note:
            note_text = re.sub(r"\*\*([^*]+)\*\*", r"\1", clean_line(m_note.group(1)))
            current_entry["note"] = (current_entry["note"] + "；" + note_text).strip("；")
            continue

        m_word = re.match(r"^[-*+]\s*\*\*([^*]+)\*\*", line)
        if m_word:
            w = clean_line(m_word.group(1))
            if w and w not in current_entry["words"]:
                current_entry["words"].append(w)

    flush()
    return families


def render_output(data: Any, fmt: str, global_name: str) -> str:
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    if fmt == "json":
        return payload + "\n"
    return (
        f"(function (root) {{\n"
        f"  'use strict';\n"
        f"  const DATA = {payload};\n"
        f"  if (typeof module === 'object' && module.exports) {{\n"
        f"    module.exports = DATA;\n"
        f"  }}\n"
        f"  root.{global_name} = DATA;\n"
        f"}})(typeof globalThis !== 'undefined' ? globalThis : this);\n"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="编译 Markdown 母词词根笔记为 JSON/JS")
    parser.add_argument("input", type=Path, help="输入 Markdown 文件路径")
    parser.add_argument("-o", "--output", type=Path, help="输出文件路径（省略则打印到标准输出）")
    parser.add_argument("--mode", choices=["root-families"], default="root-families", help="解析模式")
    parser.add_argument("--format", choices=["json", "js"], default="json", help="输出格式")
    args = parser.parse_args(argv)

    text = args.input.read_text(encoding="utf-8")
    data = parse_root_families_markdown(text)
    rendered = render_output(data, args.format, "ZhongriRootFamilyNotes")
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
        count = len(data)
        print(f"已编译 {count} 项到 {args.output}")
    else:
        sys.stdout.write(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
