import pathlib
import re
import unittest
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
CONSOLE = DOCS / "console.html"
CSS = DOCS / "console.css"
DATA = DOCS / "console-data.js"
JS = DOCS / "console.js"
BENCH = DOCS / "index.html"
TELEMETRY = DOCS / "telemetry.html"
PREVIEW = DOCS / "preview-merged.html"


class _Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.scripts = []
        self.styles = []
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "script" and attrs.get("src"):
            self.scripts.append(attrs["src"])
        if tag == "link" and attrs.get("rel") == "stylesheet":
            self.styles.append(attrs.get("href", ""))
        if tag == "a" and attrs.get("href"):
            self.links.append(attrs["href"])


class TestMergedConsole(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = CONSOLE.read_text(encoding="utf-8")
        cls.css = CSS.read_text(encoding="utf-8")
        cls.data = DATA.read_text(encoding="utf-8")
        cls.js = JS.read_text(encoding="utf-8")
        cls.bench = BENCH.read_text(encoding="utf-8")
        cls.telemetry = TELEMETRY.read_text(encoding="utf-8")
        cls.page = _Page()
        cls.page.feed(cls.html)

    def test_required_ids_exist_and_are_unique(self):
        need = [
            "payload", "clamp", "friction", "lift", "vPayload", "vClamp",
            "vFriction", "vLift", "sf", "gate", "picks", "gateNote",
            "btnHaltCase", "btnHaltMotor", "btnHaltVacuum", "btnRepair",
            "haltBanner", "fleetBody", "paretoTable", "flow", "diagEmpty",
            "diagBody", "diagTitle", "diagMeta", "diagRoot", "diagChecks",
            "diagTheory", "repairNow", "longTerm", "verifyList", "note",
            "btnSaveNote", "btnEcn", "noteState", "ecnOut", "timeline",
            "fracas", "busMode", "clock", "scenarioBtns", "scenarioOut",
        ]
        for node_id in need:
            self.assertIn(node_id, self.page.ids, node_id)
        self.assertEqual(len(self.page.ids), len(set(self.page.ids)), "duplicate ids")

    def test_local_dependencies_only(self):
        self.assertEqual(self.page.scripts, ["studio53.js?v=57", "console-study.js", "console-reliability.js", "console-data.js", "console-scenarios.js", "console-scenarios2.js", "science-data.js", "console.js?v=46", "science-console.js"])
        self.assertEqual(self.page.styles, ["console.css", "science-console.css", "robops-shell.css?v=47", "studio53.css?v=57"])
        combined = self.html + self.js + self.css
        for banned in ("eval(", "new Function", "document.write("):
            self.assertNotIn(banned, self.js, banned)
        self.assertNotIn("cdn.", combined.lower())
        self.assertNotIn("unpkg.com", combined.lower())
        self.assertIsNone(re.search(r"<script[^>]+src=\"(https?:)?//", self.html))

    def test_three_halt_modes_have_full_engineering_content(self):
        for mode in ("case_drop", "motor_overheat", "vacuum_loss"):
            start = self.data.index(mode + ": {")
            end = self.data.find("\n  },", start)
            block = self.data[start:end]
            for key in ("label:", "subsystem:", "severity:", "downtime:", "root:", "checks:", "theory:", "repair:", "longTerm:", "verify:", "lever:"):
                self.assertIn(key, block, (mode, key))
            self.assertGreaterEqual(block.count('{ t: "'), 3, mode)
            self.assertGreaterEqual(block.count('{ a: "'), 4, mode)
        for theory in ("FMEA", "Poka-yoke", "Tribology", "Arrhenius", "SPC", "TOC"):
            self.assertIn(theory, self.data, theory)

    def test_shared_bus_keys_match_bench_and_telemetry(self):
        for key in ("warehouse_halt", "warehouse_bus", "warehouse_gate"):
            self.assertIn(key, self.js, key)
            self.assertIn(key, self.bench, key)
        self.assertIn("warehouse_halt", self.telemetry)
        for token in ("warehouse_fracas", "BroadcastChannel", 'addEventListener("storage"', "localStorage"):
            self.assertIn(token, self.js, token)
        for ev in ("ENGINEER_NOTE", "ECN_DRAFT", "PARETO_CLICK", "REPAIR", "HALT", "SCENARIO"):
            self.assertIn(ev, self.js, ev)

    def test_restart_rule_note_fracas_and_ecn(self):
        self.assertIn("save the engineer note to FRACAS before restart", self.js)
        self.assertIn("Blocked: gate FAIL", self.js)
        self.assertIn("crypto.subtle", self.js)
        self.assertIn("sha256", self.js)
        self.assertIn("human approval required", self.js)
        self.assertIn("FRACAS-", self.js)
        self.assertIn("grip margin", self.html + self.js + self.data)

    def test_pareto_maps_to_design_levers(self):
        for mode, lever in (("case_drop", "clamp"), ("scanner_false_stop", "lift"), ("vacuum_loss", "friction"), ("throughput_miss", "lift")):
            self.assertRegex(self.data, r'mode: "%s"[^}]*lever: "%s"' % (mode, lever))
        for lever in ('id="clamp"', 'id="friction"', 'id="lift"'):
            self.assertIn(lever, self.html)

    def test_pages_link_each_other(self):
        self.assertIn("./", self.page.links)
        self.assertIn("telemetry.html", self.page.links)
        self.assertIn("preview-merged.html", self.page.links)
        self.assertIn('href="console.html"', self.telemetry)
        self.assertIn('href="console.html"', self.bench)
        self.assertIn('iframe src="telemetry.html"', PREVIEW.read_text(encoding="utf-8"))

    def test_honest_labels(self):
        for phrase in (
            "Labelled synthetic demo",
            "No production telemetry, FRACAS or ECN system is connected.",
            "not a released work instruction",
            "demo store, not a production FRACAS",
        ):
            self.assertIn(phrase, self.html, phrase)


if __name__ == "__main__":
    unittest.main()



