import pathlib
import re
import unittest
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.scripts = []
        self.styles = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "script" and attrs.get("src"):
            self.scripts.append(attrs["src"])
        if tag == "link" and attrs.get("rel") == "stylesheet":
            self.styles.append(attrs.get("href"))


class TestScienceConsole(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (DOCS / "console.html").read_text(encoding="utf-8")
        cls.data = (DOCS / "science-data.js").read_text(encoding="utf-8")
        cls.js = (DOCS / "science-console.js").read_text(encoding="utf-8")
        cls.css = (DOCS / "science-console.css").read_text(encoding="utf-8")
        cls.scenarios2 = (DOCS / "console-scenarios2.js").read_text(encoding="utf-8")
        cls.page = Page()
        cls.page.feed(cls.html)

    def test_review_surface_is_wired_and_ids_are_unique(self):
        need = {
            "scienceTitle", "scienceReadiness", "scienceAssumptions", "scienceRun",
            "scienceScenario", "scienceQuestion", "scienceLedger", "scienceBody",
            "scienceComparisonBody",
        }
        self.assertTrue(need.issubset(set(self.page.ids)))
        self.assertEqual(len(self.page.ids), len(set(self.page.ids)))
        self.assertIn("science-data.js", self.page.scripts)
        self.assertIn("science-console.js", self.page.scripts)
        self.assertIn("science-console.css", self.page.styles)

    def test_evidence_vocabulary_is_explicit(self):
        for status in ("REPORTED", "CALCULATED", "SIMULATED", "ASSUMED", "PROPOSED"):
            self.assertIn(status, self.data)
            self.assertIn(status, self.js)
        self.assertIn("No production telemetry", self.data)
        self.assertIn("not claims of compliance", self.html)

    def test_all_operating_hypotheses_have_methods(self):
        modes = {
            "peak_surge", "frozen_condensation", "case_crush", "pallet_reject",
            "scanner_occlusion", "battery_swap", "mixed_pallet", "fresh_chain_drift",
        }
        for mode in modes:
            self.assertRegex(self.data, rf"\b{mode}:\s*\{{")
        for field in ("question:", "equation:", "decision:", "inputs:", "assumptions:",
                      "nextTest:", "references:", "readiness:"):
            self.assertGreaterEqual(self.data.count(field), 8, field)
        self.assertIn("SCENARIO_LIST.splice", self.scenarios2, "part 2 must refresh the shared list so all eight render")

    def test_primary_references_and_validation_boundaries(self):
        for url in (
            "https://www.solwr-robotics.com/products/grab",
            "https://www.solwr-robotics.com/products/sort",
            "https://doi.org/10.1287/opre.9.3.383",
            "https://www.iso.org/standard/83545.html",
            "https://www.iso.org/standard/87563.html",
            "https://store.astm.org/standards/d642",
        ):
            self.assertIn(url, self.data)
        for phrase in ("rig validation required", "safety validation required",
                       "material data required", "ground truth required"):
            self.assertIn(phrase, self.data)

    def test_quiet_public_language_and_local_dependencies(self):
        self.assertNotIn("Aerospace-shaped", self.html)
        self.assertNotIn("Production scenarios", self.html)
        self.assertIn("Operating hypotheses", self.html)
        combined = self.html + self.data + self.js + self.css
        for banned in ("eval(", "new Function", "document.write("):
            self.assertNotIn(banned, combined)


if __name__ == "__main__":
    unittest.main()
