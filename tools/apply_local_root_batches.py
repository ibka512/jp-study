#!/usr/bin/env python3
"""导出待补全英语词根/语义桥分片，并严格校验后写回 wordbanks/en-*.js 与 root-bridges.js。

设计目的：
- 不依赖外部 API 网关，直接消费本地多代理产出的 JSON 分片。
- 复用 generate_wordbank_roots.validate_result 与 generate_root_bridges.validate_bridge 做硬校验。
- 只改 wordbanks/en-*.js 与 wordbanks/root-bridges.js，避免并行开发时碰 index.html / sw.js。
"""

from __future__ import annotations

import argparse
import glob
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

from generate_root_bridges import validate_bridge  # noqa: E402
from generate_wordbank_roots import Candidate, clean_text, validate_result, word_key  # noqa: E402
from wordbank_compiler import (  # noqa: E402
    render_provenance_header,
    slim_word_record,
    split_word_chunks,
)

EN_CHUNK_RE = re.compile(r"^en-\d+\.js$")
BRIDGE_HEADER = "/* 钟日 - 英语词根语义桥（仅随英语词库加载） */\n(function (root) {\n  'use strict';\n  const EN_ROOT_BRIDGES = "
BRIDGE_FOOTER = ";\n  if (typeof module === 'object' && module.exports) module.exports = EN_ROOT_BRIDGES;\n  root.ZhongriEnRootBridges = EN_ROOT_BRIDGES;\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n"


def load_en_words_with_chunks(repo: Path) -> tuple[list[dict[str, Any]], list[tuple[str, int]]]:
    bank_dir = repo / "wordbanks"
    chunks = sorted(p for p in bank_dir.iterdir() if p.is_file() and EN_CHUNK_RE.match(p.name))
    words: list[dict[str, Any]] = []
    layout: list[tuple[str, int]] = []
    for chunk in chunks:
        source = chunk.read_text(encoding="utf-8")
        body = re.sub(r"^\s*/\*[\s\S]*?\*/\s*", "", source, count=1)
        start = body.find("[")
        end = body.rfind("]")
        if start < 0 or end < start:
            continue
        entries = json.loads(body[start : end + 1])
        words.extend(entries)
        layout.append((chunk.name, len(entries)))
    return words, layout


def load_en_words(repo: Path) -> list[dict[str, Any]]:
    words, _ = load_en_words_with_chunks(repo)
    return words


def load_bridges(repo: Path) -> dict[str, dict[str, str]]:
    path = repo / "wordbanks" / "root-bridges.js"
    source = path.read_text(encoding="utf-8")
    marker = "const EN_ROOT_BRIDGES = "
    idx = source.find(marker)
    if idx < 0:
        raise RuntimeError(f"无法解析 {path}：缺少 EN_ROOT_BRIDGES 声明")
    start = idx + len(marker)
    end = source.find(";\n", start)
    if end < start:
        end = source.rfind("};") + 1
    if end <= start:
        raise RuntimeError(f"无法解析 {path}")
    return json.loads(source[start:end])


def save_en_words(repo: Path, en_words: list[dict[str, Any]], layout: list[tuple[str, int]] | None = None) -> None:
    bank_dir = repo / "wordbanks"
    if layout is None:
        _, layout = load_en_words_with_chunks(repo)
    expected_total = sum(count for _, count in layout)
    if expected_total != len(en_words):
        raise RuntimeError(f"词条总数不匹配（原 {expected_total}，新 {len(en_words)}）")
    offset = 0
    for name, count in layout:
        chunk = en_words[offset : offset + count]
        offset += count
        chunk_path = bank_dir / name
        orig_source = chunk_path.read_text(encoding="utf-8")
        header_match = re.match(r"^(\s*/\*[\s\S]*?\*/\s*)", orig_source)
        header = header_match.group(1) if header_match else render_provenance_header(chunk, "en", name[:-3])
        slim = [slim_word_record(w) for w in chunk]
        payload = json.dumps(slim, ensure_ascii=False, separators=(",", ":"))
        chunk_path.write_text(
            f"{header}DefaultEnglishWords.push(...{payload});\n",
            encoding="utf-8",
        )


def save_bridges(repo: Path, bridges: dict[str, dict[str, str]]) -> None:
    sorted_bridges = {k: bridges[k] for k in sorted(bridges.keys())}
    payload = json.dumps(sorted_bridges, ensure_ascii=False, separators=(",", ":"))
    (repo / "wordbanks" / "root-bridges.js").write_text(
        f"{BRIDGE_HEADER}{payload}{BRIDGE_FOOTER}",
        encoding="utf-8",
    )


def summarize(words: list[dict[str, Any]], bridges: dict[str, dict[str, str]]) -> dict[str, Any]:
    by_level: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "with_roots": 0, "not_app": 0, "none": 0})
    with_roots = 0
    for w in words:
        lvl = clean_text(w.get("level")) or "UNKNOWN"
        by_level[lvl]["total"] += 1
        if clean_text(w.get("roots")):
            with_roots += 1
            by_level[lvl]["with_roots"] += 1
        elif clean_text(w.get("rootsStatus")) == "not-applicable":
            by_level[lvl]["not_app"] += 1
        else:
            by_level[lvl]["none"] += 1
    return {
        "total": len(words),
        "with_roots": with_roots,
        "coverage_pct": round(with_roots * 100.0 / len(words), 1) if words else 0.0,
        "bridges": len(bridges),
        "by_level": dict(sorted(by_level.items())),
    }


def is_phrase(word_text: str) -> bool:
    return " " in clean_text(word_text)


def export_candidates(args: argparse.Namespace) -> None:
    repo = Path(args.repo).resolve()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("in-*.json"):
        old.unlink()

    words = load_en_words(repo)
    candidates: list[dict[str, Any]] = []
    phrases: list[dict[str, str]] = []
    seen_ids: set[str] = set()

    for w in words:
        if clean_text(w.get("roots")):
            continue
        wid = clean_text(w.get("_id"))
        text = clean_text(w.get("word"))
        status = clean_text(w.get("rootsStatus"))
        if not wid or wid in seen_ids:
            continue
        if is_phrase(text):
            if status != "not-applicable":
                phrases.append({"_id": wid, "word": text, "level": clean_text(w.get("level"))})
            continue
        if status == "not-applicable" and len(word_key(text)) < args.min_reaudit_len:
            continue
        # Only re-audit NONE words (all lengths >= 3) or longer not-applicable words
        if status != "not-applicable" and len(word_key(text)) < 3:
            continue
        seen_ids.add(wid)
        candidates.append({
            "_id": wid,
            "word": text,
            "meaning": clean_text(w.get("meaning")),
            "type": clean_text(w.get("type")),
            "level": clean_text(w.get("level")),
            "prevStatus": status or "NONE",
        })

    # Prioritize NONE (unreviewed) words first, then longer not-applicable words
    candidates.sort(key=lambda c: (0 if c["prevStatus"] == "NONE" else 1, -len(word_key(c["word"])), c["word"].casefold()))

    shard_size = args.shard_size
    shard_paths = []
    for i in range(0, len(candidates), shard_size):
        shard_idx = i // shard_size
        shard_path = out_dir / f"in-{shard_idx:02d}.json"
        shard_path.write_text(
            json.dumps(candidates[i : i + shard_size], ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        shard_paths.append(str(shard_path))

    phrases_path = out_dir / "phrases.json"
    phrases_path.write_text(json.dumps(phrases, ensure_ascii=False, indent=2), encoding="utf-8")

    print(json.dumps({
        "total_candidates": len(candidates),
        "none_candidates": sum(1 for c in candidates if c["prevStatus"] == "NONE"),
        "reaudit_candidates": sum(1 for c in candidates if c["prevStatus"] != "NONE"),
        "phrases_to_mark_na": len(phrases),
        "shard_count": len(shard_paths),
        "shards": shard_paths,
    }, ensure_ascii=False, indent=2))


def apply_batches(args: argparse.Namespace) -> None:
    repo = Path(args.repo).resolve()
    words, layout = load_en_words_with_chunks(repo)
    bridges = load_bridges(repo)
    before = summarize(words, bridges)

    by_id = {clean_text(w.get("_id")): (idx, w) for idx, w in enumerate(words)}
    reject_ids: set[str] = set()
    if args.reject:
        rp = Path(args.reject)
        if rp.is_file():
            raw = json.loads(rp.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                for entry in raw:
                    if isinstance(entry, str):
                        reject_ids.add(clean_text(entry))
                    elif isinstance(entry, dict) and entry.get("_id"):
                        reject_ids.add(clean_text(entry["_id"]))

    files = sorted(glob.glob(args.in_glob))
    if not files:
        raise RuntimeError(f"未匹配到分片文件：{args.in_glob}")

    stats = Counter()
    rejections: list[dict[str, str]] = []
    accepted_samples: list[dict[str, str]] = []

    for fpath in files:
        items = json.loads(Path(fpath).read_text(encoding="utf-8"))
        if not isinstance(items, list):
            raise RuntimeError(f"{fpath} 顶层必须是 JSON 数组")
        for item in items:
            stats["seen"] += 1
            wid = clean_text(item.get("_id"))
            if wid not in by_id:
                stats["unknown_id"] += 1
                continue
            idx, target = by_id[wid]
            if clean_text(target.get("roots")):
                stats["already_has_roots"] += 1
                continue
            if wid in reject_ids:
                stats["audit_rejected"] += 1
                rejections.append({"_id": wid, "word": clean_text(target.get("word")), "reason": "carbon_audit_rejected"})
                continue

            splittable = item.get("splittable")
            if splittable is False:
                target["roots"] = ""
                target["rootsStatus"] = "not-applicable"
                target.pop("rootsReview", None)
                stats["marked_na"] += 1
                continue

            cand = Candidate(idx, target)
            roots, status, reason = validate_result(cand, {"splittable": splittable, "parts": item.get("parts")})
            if not status or status != "verified":
                stats["root_invalid"] += 1
                rejections.append({
                    "_id": wid,
                    "word": clean_text(target.get("word")),
                    "reason": reason or "root_validation_failed",
                })
                continue

            # Validate semantic bridge before accepting roots
            word_copy = dict(target)
            word_copy["roots"] = roots
            b_kind = clean_text(item.get("bridgeKind")).lower()
            b_text = clean_text(item.get("bridge"))
            ok, b_reasons, _flags = validate_bridge(word_copy, {"kind": b_kind, "bridge": b_text})
            if not ok:
                stats["bridge_invalid"] += 1
                rejections.append({
                    "_id": wid,
                    "word": clean_text(target.get("word")),
                    "reason": "bridge: " + "; ".join(b_reasons),
                    "roots": roots,
                    "bridge": b_text,
                })
                continue

            # Only write bridge if key doesn't already exist for another duplicate word form
            b_key = clean_text(target.get("word")).casefold()
            if b_key in bridges and bridges[b_key].get("roots") != roots:
                stats["duplicate_key_skipped"] += 1
                continue

            target["roots"] = roots
            target["rootsStatus"] = "verified"
            target["rootsReview"] = "auto-strict"
            bridges[b_key] = {"kind": b_kind, "roots": roots, "bridge": b_text}
            stats["accepted"] += 1
            if len(accepted_samples) < 30:
                accepted_samples.append({
                    "word": clean_text(target.get("word")),
                    "roots": roots,
                    "kind": b_kind,
                    "bridge": b_text,
                })

    # Also mark unreviewed multi-word phrases as not-applicable cleanly
    for w in words:
        if not clean_text(w.get("roots")) and is_phrase(clean_text(w.get("word"))):
            if clean_text(w.get("rootsStatus")) != "not-applicable":
                w["roots"] = ""
                w["rootsStatus"] = "not-applicable"
                w.pop("rootsReview", None)
                stats["phrases_marked_na"] += 1

    # Sync duplicate word forms in wordbanks so root-bridges.js stays 100% consistent with every chunk entry
    by_word_key: dict[str, dict[str, str]] = {}
    for w in words:
        if clean_text(w.get("roots")):
            wk = clean_text(w.get("word")).casefold()
            if wk in bridges:
                by_word_key[wk] = {"roots": bridges[wk]["roots"]}
    for w in words:
        wk = clean_text(w.get("word")).casefold()
        if not clean_text(w.get("roots")) and wk in by_word_key:
            w["roots"] = by_word_key[wk]["roots"]
            w["rootsStatus"] = "verified"
            w["rootsReview"] = "auto-strict"
            stats["duplicate_synced"] += 1

    after = summarize(words, bridges)
    if args.report:
        rp = Path(args.report)
        rp.parent.mkdir(parents=True, exist_ok=True)
        rp.write_text(json.dumps({
            "before": before,
            "after": after,
            "stats": dict(stats),
            "rejections": rejections,
            "samples": accepted_samples,
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.write:
        save_en_words(repo, words, layout)
        save_bridges(repo, bridges)

    print(json.dumps({
        "wrote": bool(args.write),
        "before": before,
        "after": after,
        "stats": dict(stats),
        "rejection_count": len(rejections),
    }, ensure_ascii=False, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="本地批量词根与语义桥导入工具")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_exp = sub.add_parser("export-candidates")
    p_exp.add_argument("--repo", default=".")
    p_exp.add_argument("--out-dir", required=True)
    p_exp.add_argument("--shard-size", type=int, default=220)
    p_exp.add_argument("--min-reaudit-len", type=int, default=6)
    p_exp.set_defaults(func=export_candidates)

    p_app = sub.add_parser("apply")
    p_app.add_argument("--repo", default=".")
    p_app.add_argument("--in-glob", required=True)
    p_app.add_argument("--reject", default="")
    p_app.add_argument("--report", default="")
    p_app.add_argument("--write", action="store_true")
    p_app.set_defaults(func=apply_batches)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
