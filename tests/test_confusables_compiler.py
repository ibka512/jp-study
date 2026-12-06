import json
import tempfile
import unittest
from pathlib import Path

from tools.confusables_compiler import (
    main,
    parse_root_families_markdown,
)


class RootFamiliesCompilerTests(unittest.TestCase):
    def test_parse_root_families_and_cli_json_output(self):
        sample = """## 第 04 组 · vol/volv 卷、转

- **revolve** *v.* 旋转
- **evolve** *v.* 进化
- 辨析：**move** 是"移动"，"旋转"用 **revolve**
"""
        families = parse_root_families_markdown(sample)
        self.assertIn("vol", families)
        self.assertIn("volv", families)
        self.assertIn("revolve", families["vol"]["words"])
        self.assertIn("移动", families["vol"]["note"])

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "roots.md"
            out = root / "roots.json"
            src.write_text(sample, encoding="utf-8")
            code = main([str(src), "-o", str(out), "--format", "json"])
            self.assertEqual(code, 0)
            payload = json.loads(out.read_text(encoding="utf-8"))
            self.assertIn("vol", payload)
            self.assertIn("revolve", payload["vol"]["words"])


if __name__ == "__main__":
    unittest.main()
