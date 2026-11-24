import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


ROOT = Path(__file__).resolve().parents[1]


class ExportPlanTests(unittest.TestCase):
    def test_missing_length_names_the_record_and_field(self):
        plan = json.loads((ROOT / "data" / "mall.json").read_text(encoding="utf-8"))
        del plan["passages"][0]["length_m"]
        with TemporaryDirectory() as temp:
            source = Path(temp) / "bad_map.json"
            target = Path(temp) / "mall.tsv"
            source.write_text(json.dumps(plan), encoding="utf-8")
            result = subprocess.run(
                [sys.executable, str(ROOT / "java" / "export_plan.py"), str(source), str(target)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                check=False,
            )
            self.assertEqual(result.returncode, 1)
            self.assertEqual(result.stderr.strip(),
                             "bad_map.json: passages[0].length_m: отсутствует обязательное поле")
            self.assertFalse(target.exists())
