"""Offline scope tests, also run by shared CI without PyYAML."""
import unittest
from unittest.mock import Mock

from hooks import _set_token
from prepare_contract import restrict


class ScopeTests(unittest.TestCase):
    def test_import_excludes_only_assistant(self):
        paths = dict.fromkeys(["/users/me", "/assistant", "/Assistant/chat", "/assistants"], {})
        result = restrict({"servers": [{"url": "/api/v1"}], "paths": paths})
        self.assertEqual(set(result["paths"]), {"/users/me", "/assistants"})

    def test_base_change_requires_review(self):
        with self.assertRaises(ValueError):
            restrict({"servers": [{"url": "/other"}]})

    def test_authentication_is_origin_bound(self):
        zap = Mock()
        base = "https://staging.example.test"
        _set_token(zap, base, "synthetic")
        pattern = zap.replacer.add_rule.call_args.kwargs["url"]
        self.assertRegex(base + "/api/v1/users/me", pattern)
        self.assertNotRegex(base + ".example.org/", pattern)
        self.assertNotRegex(base + "@example.org/", pattern)
        self.assertNotRegex(base + ":8443/", pattern)
