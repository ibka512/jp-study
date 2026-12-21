#!/usr/bin/env python3
"""离线生成英文词根「语义桥」（纯标准库，走本机 OpenAI 兼容网关）。"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_GATEWAY_URL = "http://127.0.0.1:7863/v1/chat/completions"
DEFAULT_GATEWAY_MODEL = "cn:deepseek-v4.1-flash"
DEFAULT_CONFIG_PATH = (
    Path.home() / "Library" / "Application Support" / "workbuddy2api-panel" / "config.json"
)
DEFAULT_OUT_PREFIX = "reports/root-bridge-latest"

VALID_KINDS = ("derived", "extended", "opaque")
HONEST_MARKERS = ("助记", "非真词源", "别硬推", "别靠", "别按", "直接记", "词义已")
FORBIDDEN_OPAQUE_PHRASES = ("词根就是", "字面推出", "直推可得", "词根直译")

EN_CHUNK_RE = re.compile(r"^en-\d+\.js$")
EN_RUN_RE = re.compile(r"[A-Za-z]{3,}")
PART_RE = re.compile(r"^([^()]+)\((.+)\)$")
PUNCT_WS_RE = re.compile(r"[\s，,。；;：:、！？!?“”\"'‘’（）()【】\[\]《》<>·—\-]+")
CIRCULAR_PREFIX_RE = re.compile(r"^(?:意思是|意思为|指|表示|就是|即为|意为)")


def clean_text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def word_alpha(value: Any) -> str:
    return re.sub(r"[^a-z]", "", clean_text(value).casefold())


def parse_roots_parts(roots: str) -> list[tuple[str, str]]:
    parts: list[tuple[str, str]] = []
    for raw in clean_text(roots).split("-"):
        piece = raw.strip()
        if not piece:
            continue
        match = PART_RE.match(piece)
        if match:
            parts.append((match.group(1).strip(), match.group(2).strip()))
        else:
            parts.append((piece, ""))
    return parts


def has_fragile_roots(word: dict[str, Any]) -> tuple[bool, list[str]]:
    reasons: list[str] = []
    roots = clean_text(word.get("roots"))
    parts = parse_roots_parts(roots)
    if not parts:
        return True, ["词根为空或无法解析"]
    tokens = [word_alpha(text) for text, _ in parts]
    if any(len(tok) <= 1 for tok in tokens):
        reasons.append("含单字母根片段")
    target = word_alpha(word.get("word"))
    if target and "".join(tokens) != target:
        reasons.append("词素字母拼不回原词")
    return bool(reasons), reasons


def _meaning_clauses(meaning: str) -> list[str]:
    raw = re.sub(r"\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|int|art)\.", " ", clean_text(meaning))
    clauses = []
    for chunk in re.split(r"[；;，,、/\s]+", raw):
        norm = PUNCT_WS_RE.sub("", chunk).strip()
        if norm:
            clauses.append(norm)
    return clauses


def _is_circular_bridge(bridge: str, meaning: str, kind: str) -> bool:
    meaning_norm = PUNCT_WS_RE.sub("", clean_text(meaning))
    bridge_clean = CIRCULAR_PREFIX_RE.sub("", clean_text(bridge)).strip()
    bridge_norm = PUNCT_WS_RE.sub("", bridge_clean)
    if not bridge_norm:
        return True
    if meaning_norm and bridge_norm == meaning_norm:
        return True
    clauses = _meaning_clauses(meaning)
    if bridge_norm in clauses:
        return True
    if kind == "extended" and "→" in bridge:
        segments = [PUNCT_WS_RE.sub("", CIRCULAR_PREFIX_RE.sub("", seg.strip())) for seg in bridge.split("→")]
        segments = [seg for seg in segments if seg]
        if not segments:
            return True
        if all(seg in meaning_norm or seg in clauses for seg in segments):
            return True
    if kind == "derived" and "→" in bridge:
        segments = [PUNCT_WS_RE.sub("", CIRCULAR_PREFIX_RE.sub("", seg.strip())) for seg in bridge.split("→")]
        segments = [seg for seg in segments if seg]
        if not segments:
            return True
        if "".join(segments) == meaning_norm or len(set(segments)) == 1:
            return True
        if all(seg in clauses for seg in segments):
            return True
    return False


def validate_bridge(
    word: dict[str, Any], proposal: dict[str, Any]
) -> tuple[bool, list[str], dict[str, Any]]:
    reasons: list[str] = []
    flags: dict[str, Any] = {"manual_review": False, "manual_review_reasons": []}

    kind = clean_text(proposal.get("kind")).lower()
    bridge = clean_text(proposal.get("bridge"))

    # 1. kind 枚举
    if kind not in VALID_KINDS:
        reasons.append(f"kind 非法：{kind!r}（仅允许 derived/extended/opaque）")
        return False, reasons, flags

    # 2. 字数硬限
    length = len(bridge)
    if kind in {"derived", "extended"}:
        if length < 6 or length > 24:
            reasons.append(f"{kind} 的 bridge 字数须在 6–24 字内，实际 {length} 字")
    elif kind == "opaque":
        if length < 10 or length > 28:
            reasons.append(f"opaque 的 bridge 字数须在 10–28 字内，实际 {length} 字")

    # 3. 无英文泄题
    if bridge:
        target_word = word_alpha(word.get("word"))
        if len(target_word) >= 2 and target_word in bridge.casefold():
            reasons.append("bridge 含原词英文拼写（泄题）")
        if EN_RUN_RE.search(bridge):
            reasons.append("bridge 含 ≥3 连续英文字母（泄题）")

    # 4. 反循环 + derived/extended 必含 →
    if kind in {"derived", "extended"}:
        if "→" not in bridge:
            reasons.append(f"{kind} 的 bridge 必须包含 '→' 体现语义推进")
        else:
            raw_sides = [seg.strip() for seg in bridge.split("→")]
            sides = [seg for seg in raw_sides if seg]
            if len(sides) < 2 or not raw_sides[0]:
                reasons.append(f"{kind} 的 '→' 两侧必须都有语义内容")
    if kind in {"derived", "extended", "opaque"} and bridge:
        if _is_circular_bridge(bridge, clean_text(word.get("meaning")), kind):
            reasons.append("bridge 与释义循环重复，未补充中间语义跳步")

    # 5. opaque 诚实红线
    if kind == "opaque":
        if not any(marker in bridge for marker in HONEST_MARKERS):
            reasons.append(
                f"opaque 缺少诚实提示关键词（须含其一：{'/'.join(HONEST_MARKERS)}）"
            )
        for bad in FORBIDDEN_OPAQUE_PHRASES:
            if bad in bridge:
                reasons.append(f"opaque 包含禁止误导措辞：{bad}")

    # 6. 单字母根片段或字母拼不回原词
    fragile, fragile_reasons = has_fragile_roots(word)
    if fragile:
        if kind == "derived":
            reasons.append(f"触发防伪词源规则（{'、'.join(fragile_reasons)}），禁止标 derived")
        elif kind == "extended":
            flags["manual_review"] = True
            flags["manual_review_reasons"] = list(fragile_reasons)

    return len(reasons) == 0, reasons, flags


def load_english_words_with_roots(repo: Path) -> list[dict[str, Any]]:
    bank_dir = repo / "wordbanks"
    chunks = sorted(
        path for path in bank_dir.iterdir() if path.is_file() and EN_CHUNK_RE.match(path.name)
    )
    words: list[dict[str, Any]] = []
    for chunk in chunks:
        source = chunk.read_text(encoding="utf-8")
        body = re.sub(r"^\s*/\*[\s\S]*?\*/\s*", "", source, count=1)
        start = body.find("[")
        end = body.rfind("]")
        if start < 0 or end < start:
            continue
        entries = json.loads(body[start : end + 1])
        for entry in entries:
            if clean_text(entry.get("roots")):
                words.append(entry)
    return words


def load_gateway_key(
    config_path: Path = DEFAULT_CONFIG_PATH,
    env: dict[str, str] | None = None,
) -> str:
    env_map = os.environ if env is None else env
    env_key = clean_text(env_map.get("ZNZR_GATEWAY_KEY"))
    if env_key:
        return env_key
    if not config_path.exists():
        raise RuntimeError(f"未找到网关配置文件：{config_path}")
    data = json.loads(config_path.read_text(encoding="utf-8"))
    api_key = clean_text(data.get("api_key"))
    if not api_key:
        raise RuntimeError("网关配置文件缺少 api_key")
    return api_key


def resolve_gateway_url(env: dict[str, str] | None = None) -> str:
    env_map = os.environ if env is None else env
    raw = clean_text(env_map.get("ZNZR_GATEWAY_URL")) or DEFAULT_GATEWAY_URL
    if raw.rstrip("/").endswith("/v1"):
        return raw.rstrip("/") + "/chat/completions"
    return raw


def resolve_gateway_model(env: dict[str, str] | None = None) -> str:
    env_map = os.environ if env is None else env
    return clean_text(env_map.get("ZNZR_GATEWAY_MODEL")) or DEFAULT_GATEWAY_MODEL


def extract_json_payload(text: str) -> Any:
    raw = clean_text(text)
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", raw, flags=re.IGNORECASE)
    if fence:
        raw = fence.group(1).strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        first_obj = raw.find("{")
        last_obj = raw.rfind("}")
        if first_obj >= 0 and last_obj > first_obj:
            return json.loads(raw[first_obj : last_obj + 1])
        first_arr = raw.find("[")
        last_arr = raw.rfind("]")
        if first_arr >= 0 and last_arr > first_arr:
            return json.loads(raw[first_arr : last_arr + 1])
        raise


def generate_system_prompt() -> str:
    return """你是面向中文英语学习者的词汇编辑，负责给已有词根拆分（roots）的英文词判定「语义桥」三档并写出简洁中文桥接句。只输出严格 JSON，不要输出 Markdown 或额外文字。

输出格式：
{"items":[{"word":"原词","kind":"derived|extended|opaque","bridge":"...","suggested_roots_fix":""}]}

三档定义与硬规则：
1. derived（字面直推）：各词素中文义合起来就能直接对应现代词典释义（如 predict = pre(前)-dict(说) → "提前说出 → 预言"）。
   - bridge 必须 6–24 个字（含标点与 →），口吻短促自然，用 "→" 把字面组合推进到释义（→ 前的字面部分须非空），不得只抄释义原文。
2. extended（隐喻/引申一跳）：词源真实，但需要补一跳具象到抽象的引申链（如 absolute = ab(离去)-solute(松开) → "彻底松开束缚 → 不受任何限制 → 绝对的"）。
   - bridge 必须 6–24 个字（含标点与 →），必须含 "→"，不能直接复述释义。
3. opaque（推不出/助记/历史语义断裂）：伪词源助记、历史词义跨度过大或非现代构词（如 abandon = a(去)-ban(禁止)-don(给予) → "助记拆解，非真词源；源自古法语，直接记“放弃”"）。
   - bridge 必须 10–28 个字，必须包含以下诚实提示之一：助记、非真词源、别硬推、别靠、别按、直接记、词义已。
   - 严禁出现“词根就是”“字面推出”等误导措辞；严禁编造拉丁/古法语拼写或年份，只允许概括说“非真词源/源自古法语/历史词义已变”。
4. 严禁英文泄题：bridge 中禁止出现原词和任何 ≥3 个连续英文字母（最好全中文）。
5. 若 roots 含单字母片段（如 a(去)）或词素拼不回原词，禁止标 derived。
6. 若发现原 roots 某词素中文标注明显错误（如 reaction 的 re 标成“再次”而非“回/反”），写入 suggested_roots_fix（简短说明），绝不篡改原词。
7. JSON 字符串值内部严禁使用英文双引号 "（请用「」或“”）。若输入含 retry_feedback，务必逐条修正。每个输入 word 必须原样返回一次。"""


def review_system_prompt() -> str:
    return """你是第二位独立的英语词源与教学审校员，负责苛刻审查每个词的语义桥提案（kind 与 bridge），防过度脑补与伪词源。只输出严格 JSON。

输出格式：
{"items":[{"word":"原词","approved":true,"kind":"derived|extended|opaque","bridge":"...","reason":"","suggested_roots_fix":""}]}

审校标准：
1. 把「字面推不出却标 derived」的词降级为 extended 或 opaque。
2. 把「伪词源助记、历史语义已断裂、牵强附会却标 extended」的词降级为 opaque，并按诚实红线重写（10–28字，含 助记/非真词源/别硬推/别靠/别按/直接记/词义已 之一，禁编造古语拼写）。
3. extended 必须 6–24 字、含 →、非循环复述释义、不含任何 ≥3 连续英文字母或原词。
4. derived 也必须给出简洁 bridge（6–24 字、含 →、→ 前字面部分非空、非单纯抄释义、不含任何 ≥3 连续英文字母或原词，如 "提前说出 → 预言"）；单字母片段或拼不回原词禁止 derived。
5. 若原提案完全合格则 approved=true 并原样保留 kind/bridge；若修改则直接给出修正后的 kind/bridge 且 approved=true；只有无法修复时才 approved=false 并写明 reason。JSON 字符串值内部严禁使用英文双引号 "。"""


class GatewayClient:
    def __init__(
        self,
        api_key: str,
        url: str = DEFAULT_GATEWAY_URL,
        model: str = DEFAULT_GATEWAY_MODEL,
        timeout: int = 180,
    ):
        self._api_key = api_key
        self.url = url
        self.model = model
        self.timeout = timeout
        self.usage: dict[str, int] = {"requests": 0, "input_tokens": 0, "output_tokens": 0}

    def __repr__(self) -> str:
        return f"GatewayClient(url={self.url!r}, model={self.model!r})"

    def _chat(self, system: str, user_content: str, max_tokens: int) -> Any:
        body = json.dumps(
            {
                "model": self.model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user_content},
                ],
                "max_tokens": max_tokens,
            },
            ensure_ascii=False,
        ).encode("utf-8")
        req = urllib.request.Request(
            self.url,
            data=body,
            headers={
                "Authorization": f"Bearer {self._api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        last_error: Exception | None = None
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw_resp = json.loads(resp.read().decode("utf-8"))
                self.usage["requests"] += 1
                u = raw_resp.get("usage") or {}
                self.usage["input_tokens"] += int(u.get("prompt_tokens", 0) or 0)
                self.usage["output_tokens"] += int(u.get("completion_tokens", 0) or 0)
                content = raw_resp["choices"][0]["message"]["content"]
                return extract_json_payload(content)
            except urllib.error.HTTPError as exc:
                code = exc.code
                detail = exc.read().decode("utf-8", errors="replace")[:300]
                if self._api_key and self._api_key in detail:
                    detail = detail.replace(self._api_key, "[REDACTED]")
                if code in {400, 401, 402, 403, 404}:
                    raise RuntimeError(f"网关 HTTP {code} 错误：{detail}") from exc
                last_error = RuntimeError(f"网关 HTTP {code}：{detail}")
            except (OSError, KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
                last_error = exc
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"网关请求连续失败：{last_error}")

    def ping(self) -> dict[str, Any]:
        payload = self._chat(
            '只输出严格 JSON：{"ok":true}',
            '请返回 {"ok":true}',
            max_tokens=64,
        )
        if not isinstance(payload, dict) or payload.get("ok") is not True:
            raise RuntimeError(f"网关自测返回异常：{payload!r}")
        return payload

    def _index_items(self, payload: Any) -> dict[str, dict[str, Any]]:
        items = payload if isinstance(payload, list) else (payload.get("items", []) if isinstance(payload, dict) else [])
        if not isinstance(items, list):
            raise ValueError("网关 JSON 缺少 items 列表")
        indexed: dict[str, dict[str, Any]] = {}
        for item in items:
            if not isinstance(item, dict):
                continue
            key = clean_text(item.get("word")).lower()
            if key and key not in indexed:
                indexed[key] = item
        return indexed

    def generate(self, batch: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
        entries = [
            {
                "word": clean_text(w.get("word")),
                "level": clean_text(w.get("level")),
                "meaning": clean_text(w.get("meaning")),
                "roots": clean_text(w.get("roots")),
                "retry_feedback": clean_text(w.get("_retry_feedback")),
            }
            for w in batch
        ]
        payload = self._chat(
            generate_system_prompt(),
            json.dumps({"entries": entries}, ensure_ascii=False),
            max_tokens=min(8192, max(4096, len(batch) * 600)),
        )
        return self._index_items(payload)

    def review(
        self, batch: list[dict[str, Any]], proposals: dict[str, dict[str, Any]]
    ) -> dict[str, dict[str, Any]]:
        entries = []
        for w in batch:
            key = clean_text(w.get("word")).lower()
            prop = proposals.get(key)
            if not prop:
                continue
            entries.append(
                {
                    "word": clean_text(w.get("word")),
                    "meaning": clean_text(w.get("meaning")),
                    "roots": clean_text(w.get("roots")),
                    "proposal": {
                        "kind": clean_text(prop.get("kind")),
                        "bridge": clean_text(prop.get("bridge")),
                        "suggested_roots_fix": clean_text(prop.get("suggested_roots_fix")),
                    },
                }
            )
        if not entries:
            return {}
        payload = self._chat(
            review_system_prompt(),
            json.dumps({"entries": entries}, ensure_ascii=False),
            max_tokens=min(8192, max(4096, len(entries) * 500)),
        )
        return self._index_items(payload)


def load_existing_checkpoint(json_path: Path) -> dict[str, dict[str, Any]]:
    if not json_path.exists():
        return {}
    try:
        data = json.loads(json_path.read_text(encoding="utf-8"))
        results = data.get("results", {})
        return results if isinstance(results, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def render_markdown_report(report: dict[str, Any]) -> str:
    summary = report["summary"]
    counts = summary["counts"]
    lines = [
        "# 英文词根语义桥生成报告",
        "",
        f"- 生成时间：`{report['generated_at']}`",
        f"- 模型：`{report['model']}`",
        f"- 目标词数：{summary['total_selected']}（续跑跳过：{summary['skipped_resumed']}，本轮处理：{summary['processed']}）",
        f"- 三档分布：`derived` {counts['derived']} / `extended` {counts['extended']} / `opaque` {counts['opaque']}",
        f"- 校验打回次数：{summary['validation_rejections']} | 最终失败：{summary['failed']}",
        f"- 网关调用次数：{report['usage'].get('requests', 0)} | 耗时：{report['elapsed_seconds']}s",
        f"- 人工复核清单：{len(report['manual_review'])} 条 | 词素修根建议：{len(report['suggested_roots_fixes'])} 条",
        "",
        "## 失败清单（failures）",
        "",
    ]
    if report["failures"]:
        for item in report["failures"]:
            lines.append(
                f"- `{item['word']}` (`{item['roots']}`): {'; '.join(item['reasons'])}"
            )
    else:
        lines.append("- 无")

    lines.extend(["", "## 人工复核清单（Rule 6 触发 extended）", ""])
    if report["manual_review"]:
        for item in report["manual_review"]:
            lines.append(
                f"- `{item['word']}` (`{item['roots']}`) → `{item['bridge']}`（原因：{'、'.join(item['reasons'])}）"
            )
    else:
        lines.append("- 无")

    lines.extend(["", "## 词素标错旁路建议（suggested_roots_fixes，只报不改）", ""])
    if report["suggested_roots_fixes"]:
        for item in report["suggested_roots_fixes"]:
            lines.append(f"- `{item['word']}` (`{item['roots']}`): {item['suggestion']}")
    else:
        lines.append("- 无")

    lines.extend(["", "## 结果抽览（前 25 条）", "", "| 单词 | 档位 | roots | bridge |", "|---|---|---|---|"])
    for word_key, entry in list(report["results"].items())[:25]:
        lines.append(
            f"| `{word_key}` | `{entry['kind']}` | `{entry['roots']}` | {entry.get('bridge', '') or '*(空)*'} |"
        )
    lines.append("")
    return "\n".join(lines)


def write_report_files(out_prefix: Path, report: dict[str, Any]) -> None:
    out_prefix.parent.mkdir(parents=True, exist_ok=True)
    json_path = Path(f"{out_prefix}.json")
    md_path = Path(f"{out_prefix}.md")
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    md_path.write_text(render_markdown_report(report), encoding="utf-8")


def emit_root_bridges_js(repo: Path, results: dict[str, dict[str, Any]]) -> Path:
    js_path = repo / "wordbanks" / "root-bridges.js"
    compact: dict[str, dict[str, str]] = {}
    for key in sorted(results.keys()):
        item = results[key]
        entry: dict[str, str] = {"kind": item["kind"], "roots": item["roots"]}
        if item.get("bridge"):
            entry["bridge"] = item["bridge"]
        compact[key] = entry
    body_lines = [
        "/* 钟日 - 英语词根语义桥（仅随英语词库加载） */",
        "(function (root) {",
        "  'use strict';",
        "  const EN_ROOT_BRIDGES = " + json.dumps(compact, ensure_ascii=False, separators=(",", ":")) + ";",
        "  if (typeof module === 'object' && module.exports) module.exports = EN_ROOT_BRIDGES;",
        "  root.ZhongriEnRootBridges = EN_ROOT_BRIDGES;",
        "})(typeof globalThis !== 'undefined' ? globalThis : this);",
        "",
    ]
    js_path.write_text("\n".join(body_lines), encoding="utf-8")
    return js_path


def run_pipeline(
    words: list[dict[str, Any]],
    client: Any,
    out_prefix: Path,
    batch_size: int = 10,
    max_retries: int = 2,
    model_name: str = DEFAULT_GATEWAY_MODEL,
    meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    started = time.monotonic()
    json_path = Path(f"{out_prefix}.json")
    existing = load_existing_checkpoint(json_path)

    results: dict[str, dict[str, Any]] = {}
    manual_review: list[dict[str, Any]] = []
    suggested_fixes: list[dict[str, Any]] = []
    failures: list[dict[str, Any]] = []
    skipped_resumed = 0
    validation_rejections = 0

    pending: list[dict[str, Any]] = []
    for word in words:
        key = clean_text(word.get("word")).lower()
        cur_roots = clean_text(word.get("roots"))
        prev = existing.get(key)
        if prev and clean_text(prev.get("roots")) == cur_roots:
            ok, _, flags = validate_bridge(word, prev)
            if ok:
                results[key] = {
                    "kind": prev["kind"],
                    "bridge": prev.get("bridge", ""),
                    "roots": cur_roots,
                }
                if flags["manual_review"]:
                    manual_review.append(
                        {
                            "word": key,
                            "roots": cur_roots,
                            "bridge": prev.get("bridge", ""),
                            "reasons": flags["manual_review_reasons"],
                        }
                    )
                skipped_resumed += 1
                continue
        pending.append(dict(word))

    def build_report() -> dict[str, Any]:
        counts = {"derived": 0, "extended": 0, "opaque": 0}
        for entry in results.values():
            if entry["kind"] in counts:
                counts[entry["kind"]] += 1
        usage = dict(getattr(client, "usage", {}) or {})
        return {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "model": model_name,
            "meta": meta or {},
            "elapsed_seconds": round(time.monotonic() - started, 2),
            "usage": usage,
            "summary": {
                "total_selected": len(words),
                "skipped_resumed": skipped_resumed,
                "processed": len(pending),
                "succeeded": len(results),
                "failed": len(failures),
                "validation_rejections": validation_rejections,
                "counts": counts,
            },
            "results": results,
            "failures": failures,
            "manual_review": manual_review,
            "suggested_roots_fixes": suggested_fixes,
        }

    for start_idx in range(0, len(pending), max(1, batch_size)):
        batch = pending[start_idx : start_idx + max(1, batch_size)]
        active = [dict(item, _retry_feedback="") for item in batch]

        for attempt in range(max_retries + 1):
            if not active:
                break
            batch_error_msg = ""
            try:
                proposals = client.generate(active)
                reviewed = client.review(active, proposals) if proposals else {}
            except RuntimeError as exc:
                batch_error_msg = clean_text(str(exc)) or "网关调用失败"
                proposals = {}
                reviewed = {}

            next_active: list[dict[str, Any]] = []
            for item in active:
                key = clean_text(item.get("word")).lower()
                cur_roots = clean_text(item.get("roots"))
                prop = proposals.get(key)
                rev = reviewed.get(key)

                merged: dict[str, Any] | None = None
                reject_reasons: list[str] = []

                if batch_error_msg:
                    reject_reasons.append(f"网关响应异常：{batch_error_msg}")
                elif not prop:
                    reject_reasons.append("生成结果缺失该词")
                elif rev and rev.get("approved") is False and not clean_text(rev.get("kind")):
                    reject_reasons.append(f"自审驳回：{clean_text(rev.get('reason')) or '不合格'}")
                else:
                    merged = dict(prop)
                    if rev and clean_text(rev.get("kind")):
                        merged["kind"] = rev["kind"]
                        if "bridge" in rev:
                            merged["bridge"] = rev["bridge"]
                        if clean_text(rev.get("suggested_roots_fix")):
                            merged["suggested_roots_fix"] = rev["suggested_roots_fix"]
                    if rev and rev.get("approved") is False and merged == prop:
                        reject_reasons.append(
                            f"自审驳回：{clean_text(rev.get('reason')) or '需重写'}"
                        )

                if merged and not reject_reasons:
                    ok, val_reasons, flags = validate_bridge(item, merged)
                    if ok:
                        kind = clean_text(merged["kind"]).lower()
                        bridge = clean_text(merged.get("bridge"))
                        results[key] = {
                            "kind": kind,
                            "bridge": bridge,
                            "roots": cur_roots,
                        }
                        if flags["manual_review"]:
                            manual_review.append(
                                {
                                    "word": key,
                                    "roots": cur_roots,
                                    "bridge": bridge,
                                    "reasons": flags["manual_review_reasons"],
                                }
                            )
                        fix_note = clean_text(merged.get("suggested_roots_fix"))
                        if fix_note:
                            suggested_fixes.append(
                                {
                                    "word": key,
                                    "roots": cur_roots,
                                    "suggestion": fix_note,
                                }
                            )
                        continue
                    reject_reasons.extend(val_reasons)

                validation_rejections += 1
                if attempt < max_retries:
                    retry_item = dict(item)
                    retry_item["_retry_feedback"] = "；".join(reject_reasons)
                    next_active.append(retry_item)
                else:
                    failures.append(
                        {
                            "word": key,
                            "roots": cur_roots,
                            "meaning": clean_text(item.get("meaning")),
                            "last_proposal": merged or prop or {},
                            "reasons": reject_reasons,
                        }
                    )
            active = next_active

        # 每批落盘断点，防中途失败丢失
        cur_report = build_report()
        write_report_files(out_prefix, cur_report)
        batch_no = start_idx // max(1, batch_size) + 1
        total_batches = (len(pending) + max(1, batch_size) - 1) // max(1, batch_size)
        print(
            f"[batch {batch_no}/{total_batches}] ok={cur_report['summary']['succeeded']}/{len(words)} "
            f"rejects={cur_report['summary']['validation_rejections']} fail={len(failures)} "
            f"reqs={cur_report['usage'].get('requests', 0)} elapsed={cur_report['elapsed_seconds']}s",
            file=sys.stderr,
            flush=True,
        )

    final_report = build_report()
    write_report_files(out_prefix, final_report)
    return final_report


def select_words(
    all_words: list[dict[str, Any]], words_arg: str = "", limit: int = 0
) -> list[dict[str, Any]]:
    if words_arg:
        wanted = [clean_text(w).lower() for w in words_arg.split(",") if clean_text(w)]
        by_word = {clean_text(w.get("word")).lower(): w for w in all_words}
        selected = [by_word[k] for k in wanted if k in by_word]
        missing = [k for k in wanted if k not in by_word]
        if missing:
            print(f"[warn] 以下词未在带 roots 词库中找到：{', '.join(missing[:10])}", file=sys.stderr)
    else:
        selected = list(all_words)
    return selected[:limit] if limit and limit > 0 else selected


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="生成英文词根语义桥（走本机 OpenAI 兼容网关）")
    parser.add_argument("--repo", default=str(Path(__file__).resolve().parents[1]), help="仓库根目录")
    parser.add_argument("--limit", type=int, default=0, help="最多处理词数（0=全部）")
    parser.add_argument("--words", default="", help="指定逗号分隔词表（如 a,b,c）")
    parser.add_argument("--out", default=DEFAULT_OUT_PREFIX, help="输出前缀（默认 reports/root-bridge-latest）")
    parser.add_argument("--batch-size", type=int, default=10, help="每批词数（默认 10）")
    parser.add_argument("--dry-run", action="store_true", help="只打印计划，不调网关")
    parser.add_argument("--emit-js", action="store_true", help="将结果写回 wordbanks/root-bridges.js")
    parser.add_argument("--ping", action="store_true", help="仅自测本机网关可用性")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    repo = Path(args.repo).resolve()
    out_prefix = Path(args.out) if Path(args.out).is_absolute() else (repo / args.out)
    gateway_url = resolve_gateway_url()
    gateway_model = resolve_gateway_model()

    if args.ping:
        api_key = load_gateway_key()
        client = GatewayClient(api_key=api_key, url=gateway_url, model=gateway_model)
        t0 = time.monotonic()
        res = client.ping()
        print(f"网关自测通过：model={gateway_model} elapsed={time.monotonic() - t0:.2f}s result={res}")
        return 0

    all_words = load_english_words_with_roots(repo)
    selected = select_words(all_words, words_arg=args.words, limit=args.limit)

    if args.dry_run:
        existing = load_existing_checkpoint(Path(f"{out_prefix}.json"))
        resumable = sum(
            1
            for w in selected
            if (prev := existing.get(clean_text(w.get("word")).lower()))
            and clean_text(prev.get("roots")) == clean_text(w.get("roots"))
            and validate_bridge(w, prev)[0]
        )
        print(
            json.dumps(
                {
                    "dry_run": True,
                    "gateway_url": gateway_url,
                    "model": gateway_model,
                    "total_with_roots": len(all_words),
                    "selected": len(selected),
                    "resumable_skip": resumable,
                    "to_process": len(selected) - resumable,
                    "batch_size": args.batch_size,
                    "out_prefix": str(out_prefix),
                    "sample_words": [w["word"] for w in selected[:10]],
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0

    api_key = load_gateway_key()
    client = GatewayClient(api_key=api_key, url=gateway_url, model=gateway_model)
    report = run_pipeline(
        selected,
        client=client,
        out_prefix=out_prefix,
        batch_size=args.batch_size,
        model_name=gateway_model,
    )
    if args.emit_js:
        emitted = emit_root_bridges_js(repo, report["results"])
        print(f"已写入 {emitted}（{len(report['results'])} 词）")

    summary = report["summary"]
    print(
        f"完成：{summary['succeeded']}/{summary['total_selected']} 成功 "
        f"(derived={summary['counts']['derived']}, extended={summary['counts']['extended']}, opaque={summary['counts']['opaque']}), "
        f"打回={summary['validation_rejections']}, 失败={summary['failed']}, "
        f"调用={report['usage'].get('requests', 0)}, 耗时={report['elapsed_seconds']}s"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
