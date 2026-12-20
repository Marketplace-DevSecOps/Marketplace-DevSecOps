"""Offline tests using only fictional ZAP reports; no deployment or scan."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("zap_gate", Path(__file__).with_name("check-alerts.py"))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class DastGateTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="marketplace-zap-gate-")
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name).resolve()
        patcher = patch.object(gate, "ROOT", self.root)
        patcher.start()
        self.addCleanup(patcher.stop)
        (self.root / ".github" / "zap").mkdir(parents=True)
        (self.root / "zap-wrk").mkdir()
        self.allowlist([])
        self.report("api-scan.json", "0")
        self.report("full-scan.json", "0")

    def allowlist(self, entries):
        (self.root / ".github" / "zap" / "allowlist.json").write_text(json.dumps({"allowed": entries}), encoding="utf-8")

    def report(self, name, risk):
        data = {"site": [{"alerts": [{"riskcode": risk, "pluginid": "99999", "name": "Fictional alert", "instances": [{}]}]}]}
        (self.root / "zap-wrk" / name).write_text(json.dumps(data), encoding="utf-8")

    def invoke(self, *paths):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return gate.main(["check-alerts.py", ".github/zap/allowlist.json", *paths])

    def test_high_alert_in_either_report_blocks(self):
        self.report("full-scan.json", "3")
        self.assertEqual(self.invoke("zap-wrk/api-scan.json", "zap-wrk/full-scan.json"), 1)

    def test_low_reports_pass(self):
        self.assertEqual(self.invoke("zap-wrk/api-scan.json", "zap-wrk/full-scan.json"), 0)

    def test_only_a_complete_unexpired_exception_is_honoured(self):
        self.report("api-scan.json", "3")
        entry = {"pluginId": "99999", "alert": "Fictional alert", "justification": "Fictional test only", "expires": "9999-12-31"}
        self.allowlist([entry])
        self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 0)
        self.allowlist([{**entry, "expires": "2000-01-01"}])
        self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 1)
        self.allowlist([{**entry, "justification": ""}])
        self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 2)

    def test_arbitrary_paths_are_rejected_before_reading(self):
        for path in ("../../private.json", "/tmp/private.json", "C:\\private.json", "zap-wrk/../private.json", "zap-wrk/other.json"):
            with self.subTest(path=path), patch.object(gate, "read_fixed_json") as read:
                self.assertEqual(self.invoke(path), 2)
                read.assert_not_called()
        with patch.object(gate, "read_fixed_json") as read:
            self.assertEqual(gate.main(["gate", "../../allowlist.json", "zap-wrk/api-scan.json"]), 2)
            read.assert_not_called()

    def test_missing_or_invalid_json_fails_without_echoing_contents(self):
        (self.root / "zap-wrk" / "api-scan.json").unlink()
        self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 2)
        (self.root / "zap-wrk" / "api-scan.json").write_text("Fictional invalid input", encoding="utf-8")
        error = io.StringIO()
        with contextlib.redirect_stderr(error):
            self.assertEqual(gate.main(["gate", ".github/zap/allowlist.json", "zap-wrk/api-scan.json"]), 2)
        self.assertNotIn("Fictional invalid input", error.getvalue())

    def test_symlink_or_location_outside_the_repository_is_rejected(self):
        with patch.object(Path, "is_symlink", return_value=True):
            self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 2)
        with self.assertRaises(ValueError):
            gate.read_fixed_json(Path(__file__).resolve())

    def test_empty_or_malformed_scan_is_never_a_clean_scan(self):
        report = self.root / "zap-wrk" / "api-scan.json"
        for data in ({}, {"site": []}, {"site": [{}]}, {"site": [{"alerts": None}]}):
            report.write_text(json.dumps(data), encoding="utf-8")
            self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 2)
        report.write_text(json.dumps({"site": [{"alerts": []}]}), encoding="utf-8")
        self.assertEqual(self.invoke("zap-wrk/api-scan.json"), 0)

    def test_missing_and_duplicate_reports_are_rejected(self):
        self.assertEqual(self.invoke(), 2)
        self.assertEqual(self.invoke("zap-wrk/api-scan.json", "zap-wrk/api-scan.json"), 2)


if __name__ == "__main__":
    unittest.main()
