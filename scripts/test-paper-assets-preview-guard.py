"""Offline URL-policy tests for the reviewed preview acceptance check."""

import runpy
import unittest
from pathlib import Path

harness = runpy.run_path(str(Path(__file__).with_name("check-paper-assets-preview.py")))
read = harness["allowed_read"]
origin = "https://" + harness["HOST"]


class PreviewGuardTest(unittest.TestCase):
    def test_exact_public_reads(self):
        for path in ("/futures", "/futures?_rsc=abc123", "/_next/static/chunks/app-futures.js"):
            self.assertTrue(read("GET", origin + path), path)

    def test_no_other_origins(self):
        for url in ("http" + origin[5:] + "/futures", "https://tidelight.app/futures",
                    origin + ".example.net/futures", origin + ":443/futures",
                    "https://guest@" + harness["HOST"] + "/futures"):
            self.assertFalse(read("GET", url), url)

    def test_status_requires_exact_commit_and_active_deployment(self):
        verify = harness["approved_status"]
        match = {"context": "Vercel – tidelight", "state": "success",
                 "target_url": harness["VERCEL_STATUS_TARGET"]}
        expected = {"sha": harness["PREVIEW_COMMIT"], "statuses": [match]}
        self.assertTrue(verify(expected))
        self.assertFalse(verify(dict(expected, sha="different")))
        self.assertFalse(verify(dict(expected, statuses=[dict(match, state="pending")])))
        self.assertFalse(verify(dict(expected, statuses=[dict(match, target_url="https://vercel.com/tessera/tidelight/old")])))

    def test_no_writes_or_unapproved_paths(self):
        for path in ("/api/futures/orders?evaluate=1", "/login", "/_next/image?url=https://example.net",
                     "/futures?_rsc=abc&next=https://example.net", "/_next/static/../api/orders"):
            self.assertFalse(read("GET", origin + path), path)
        self.assertFalse(read("POST", origin + "/futures"))


if __name__ == "__main__":
    unittest.main()
