import json
import pathlib
import re
import unittest
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
SCENARIOS = DOCS / "console-scenarios.js"
SCENARIOS2 = DOCS / "console-scenarios2.js"
CONCORDANCE = DOCS / "concordance.js"
ORDERS = DOCS / "telemetry-orders.js"
INDEX = DOCS / "index.html"
CONSOLE = DOCS / "console.html"
TELEMETRY = DOCS / "telemetry.html"


def _js_string(block, key):
    m = re.search(r'\b%s:\s*"((?:[^"\\]|\\.)*)"' % re.escape(key), block)
    return m.group(1) if m else None


class _Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "script" and attrs.get("src"):
            self.scripts.append(attrs["src"])


class TestConcordanceLoop(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scenarios = SCENARIOS.read_text(encoding="utf-8") + "\n" + SCENARIOS2.read_text(encoding="utf-8")
        cls.conc = CONCORDANCE.read_text(encoding="utf-8")
        cls.orders = ORDERS.read_text(encoding="utf-8")
        cls.index = INDEX.read_text(encoding="utf-8")
        cls.console = CONSOLE.read_text(encoding="utf-8")
        cls.telemetry = TELEMETRY.read_text(encoding="utf-8")
        cls.page = _Page()
        cls.page.feed(cls.index)
        cls.keys = re.findall(r"^  ([a-z_]+): \{$", cls.scenarios, re.M)

    def _block(self, key):
        start = self.scenarios.index("  " + key + ": {")
        end = self.scenarios.find("\n  },", start)
        return self.scenarios[start:end]

    def test_eight_production_scenarios_present_and_unique(self):
        need = {"peak_surge", "frozen_condensation", "case_crush", "pallet_reject",
                "scanner_occlusion", "battery_swap", "mixed_pallet", "fresh_chain_drift"}
        self.assertEqual(set(self.keys), need)
        self.assertEqual(len(self.keys), 8)
        self.assertEqual(len(self.page.ids), len(set(self.page.ids)), "duplicate ids on home")

    def test_every_scenario_has_full_engineering_content(self):
        for key in self.keys:
            block = self._block(key)
            for field in ("label", "family", "unit", "subsystem", "severity", "downtime",
                          "root", "checks", "theory", "repair", "longTerm", "verify", "order"):
                self.assertIn(field + ":", block, (key, field))
            self.assertGreaterEqual(block.count('{ t: "'), 3, key)
            self.assertGreaterEqual(block.count('{ a: "'), 8, key)  # repair now + long-term
            self.assertIn("lever:", block, key)
            self.assertGreaterEqual(block.count('"'), 20, key)
        families = re.findall(r'family: "(\w+)"', self.scenarios)
        self.assertIn("Grab", families)
        self.assertIn("Sort", families)
        for theory in ("TOC", "Takt", "Tribology", "FMEA", "Poka-yoke", "SPC", "SMED",
                       "Axiomatic design", "ISO 3691-4", "OEE", "DFM", "Little's law"):
            self.assertIn(theory, self.scenarios, theory)
        self.assertIn("Object.assign(CONSOLE_MODES, SCENARIO_MODES)", self.scenarios)

    def test_console_and_telemetry_share_the_scenario_file(self):
        for html in (self.console, self.telemetry, self.index):
            self.assertIn('src="console-data.js"', html)
            self.assertIn('src="console-scenarios.js"', html)
            self.assertIn('src="console-scenarios2.js"', html)
        self.assertIn("SCENARIO_LIST", (DOCS / "console.js").read_text(encoding="utf-8"))

    def test_home_concordance_carries_all_domains_and_links(self):
        need = ["concHalt", "concHaltTile", "concGate", "concNotes", "concBus",
                "concKpis", "concScenarios", "concRecover", "concOrder", "concPareto"]
        for node_id in need:
            self.assertIn(node_id, self.page.ids, node_id)
        for script in ("console-data.js", "console-scenarios.js", "console-scenarios2.js", "concordance.js"):
            self.assertIn(script, self.page.scripts, script)
        for domain in ("DESIGN", "OPERATIONS", "INNOVATION", "TEST", "THREAD"):
            self.assertIn(domain, self.index.upper(), domain)
        for link in ("console.html", "telemetry.html", "god-panel.html"):
            self.assertIn(link, self.index, link)
        for piece in ("FRACAS", "ECN", "warehouse_gate", "console-parameters.js", "console-parameters.css"):
            self.assertIn(piece, self.index, piece)

    def test_home_has_no_moving_robots_or_orphan_page(self):
        self.assertNotIn("<canvas", self.index)
        self.assertNotIn("requestAnimationFrame", self.index)
        self.assertNotIn("getContext(", self.index)

    def test_one_state_keys_across_pages(self):
        for key in ("warehouse_halt", "warehouse_gate", "warehouse_fracas", "warehouse_bus"):
            self.assertIn(key, self.conc, key)
            self.assertIn(key, self.orders, key)
            self.assertIn(key, (DOCS / "console.js").read_text(encoding="utf-8"), key)
        self.assertIn("concStartScenario", self.conc)
        self.assertIn("\"SCENARIO\"", self.conc)
        self.assertIn("loopBusPush(\"PARETO_CLICK\"", self.orders)
        self.assertIn("loopHaltedHere", self.orders)

    def test_release_blocked_by_gate_and_note(self):
        for token in ("Gate FAIL", "predates this halt", "FRACAS note missing",
                      "save the engineer note to FRACAS", "REPAIR_BLOCKED"):
            self.assertIn(token, self.orders, token)
        self.assertIn("gate PASS", self.orders)
        self.assertIn("btnRelease", self.orders)

    def test_server_serves_scenario_and_concordance_assets(self):
        server = (ROOT / "scripts" / "telemetry_server.py").read_text(encoding="utf-8")
        self.assertIn('"/console-"', server)
        self.assertTrue((DOCS / "console-scenarios.js").is_file())
        self.assertTrue((DOCS / "console-scenarios2.js").is_file())
        self.assertTrue((DOCS / "concordance.js").is_file())
        self.assertTrue((DOCS / "telemetry-orders.js").is_file())

    def test_honest_labels_kept(self):
        for text in (self.scenarios, self.conc, self.orders):
            self.assertIn("synthetic", text.lower())
        self.assertIn("not a production FRACAS", self.console + self.index)
        self.assertIn("No production telemetry, FRACAS or ECN system is connected.", self.scenarios)


if __name__ == "__main__":
    unittest.main()
