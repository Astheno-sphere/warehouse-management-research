import json
import pathlib
import re
import unittest
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = ROOT / "docs" / "telemetry.html"
CSS = ROOT / "docs" / "telemetry-viz.css"
JS_FILES = ["console-study.js", "console-reliability.js", "console-data.js", "console-scenarios.js", "console-scenarios2.js", "telemetry-data.js", "telemetry-chart.js", "telemetry-model.js", "telemetry-orders.js", "telemetry-viz.js", "telemetry-investigate.js"]
JS = ROOT / "docs" / "telemetry-viz.js"
TOOLS = ROOT / "library" / "tools.json"


class _Ids(HTMLParser):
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
            self.styles.append(attrs.get("href", ""))


class TestTelemetryVisual(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = PAGE.read_text(encoding="utf-8")
        cls.css = CSS.read_text(encoding="utf-8")
        cls.js = "\n".join((ROOT / "docs" / name).read_text(encoding="utf-8") for name in JS_FILES)
        cls.parser = _Ids()
        cls.parser.feed(cls.html)

    def test_operator_panel_ids_exist_and_are_unique(self):
        need = [
            "liveChart", "gauges", "legend", "stateStrip", "stripNote",
            "stats", "hists", "console", "sendLine", "sendForm", "chartTip",
            "btnFreeze", "btnAuto", "btnLive", "btnCsv", "btnPng", "btnReset",
        ]
        for node_id in need:
            self.assertIn(node_id, self.parser.ids, node_id)
        self.assertEqual(len(self.parser.ids), len(set(self.parser.ids)), "duplicate ids")

    def test_existing_reliability_contract_is_preserved(self):
        need = [
            "mode", "modeText", "count", "accepted", "assets", "pareto",
            "alerts", "fleet", "digest",
        ]
        for node_id in need:
            self.assertIn(node_id, self.parser.ids, node_id)
        for value_id in ("gClamp", "gTemp", "gBatt", "gPick"):
            self.assertIn(value_id, self.js, value_id)
        for endpoint in ("/health", "/pareto", "/fleet", "/alerts"):
            self.assertIn(endpoint, self.js, endpoint)

    def test_static_page_has_no_external_dependencies(self):
        self.assertEqual(self.parser.scripts, ["studio53.js?v=61"] + [name + ("?v=61" if name=="telemetry-chart.js" else "?v=47" if name in ("telemetry-viz.js","telemetry-chart.js","telemetry-model.js","telemetry-data.js") else "") for name in JS_FILES])
        self.assertEqual(self.parser.styles, ["telemetry-viz.css?v=45", "robops-shell.css?v=47", "studio53.css?v=61"])
        combined = self.html + self.js + self.css
        for banned in ("eval(", "new Function", "document.write("):
            self.assertNotIn(banned, self.js, banned)
        self.assertNotIn("cdn.", combined.lower())
        self.assertNotIn("https://unpkg.com", combined.lower())
        self.assertIsNone(re.search(r"<script[^>]+src=\"(https?:)?//", self.html))

    def test_dynamic_features_present(self):
        for token in (
            "ingestLine", "pendingHeader", "parsePairs", "exportCsv", "savePng",
            "setFrozen", "stateOf", "drawStrip", "updateStats", "ResizeObserver",
            "pointermove", "wheel", "keydown", "toBlob",
        ):
            self.assertIn(token, self.js, token)
        for token in (".gauges", ".hist", "#liveChart", "#console", "@media"):
            self.assertIn(token, self.css, token)

    def test_honest_labels_and_attribution(self):
        for phrase in (
            "Labelled synthetic signal generator",
            "No production telemetry is connected",
            "nesnes/teleplot",
            "atomic14/web-serial-plotter",
            "ideas only, no code copied",
            "GPL-3.0",
        ):
            self.assertIn(phrase, self.html, phrase)

    def test_mission_console_ids_and_model_tokens(self):
        need = [
            "mission", "phaseList", "cycleFill", "cycleTime", "pickTotal",
            "lastPick", "battMeta", "alarmState", "unitSel", "eventLog",
            "feedMeta", "btnFault", "unitNote", "haltState",
            "orderState", "engineerOrders", "orderTitle", "orderChecks",
            "btnRelease", "releaseState", "orderConsoleLink", "dutyClamp", "dutyLift",
        ]
        for node_id in need:
            self.assertIn(node_id, self.parser.ids, node_id)
        for token in ("UNITS", "missionStep", "signalsStep", "arNoise", "mulberry32",
                      "injectFault", "AbortController", "pollDelay", "computeAlarm",
                      "DUTY", "loopHaltedHere", "loopRelease", "loopGateState", "loopNoteFor",
                      "loopSelectMode", "warehouse_gate", "warehouse_fracas", "REPAIR_BLOCKED"):
            self.assertIn(token, self.js, token)
        self.assertIn("seeded synthetic mission model", self.js)
        self.assertNotIn("setInterval(()=>{n++;const u=document.getElementById", self.html)

    def test_server_serves_local_assets(self):
        server = (ROOT / "scripts" / "telemetry_server.py").read_text(encoding="utf-8")
        self.assertIn("/telemetry.html", server)
        self.assertIn('path.startswith(("/telemetry-", "/console-"))', server)
        self.assertIn('path in ("/console.css", "/console.js")', server)
        self.assertIn('(".css", ".js")', server)
        self.assertIn("console.html", server)

    def test_tools_licences_verified(self):
        tools = json.loads(TOOLS.read_text(encoding="utf-8"))["tools"]
        by_repo = {t["repo"]: t for t in tools}
        self.assertTrue(by_repo["https://github.com/nesnes/teleplot"]["licence"].startswith("MIT"))
        ws = by_repo["https://github.com/atomic14/web-serial-plotter"]["licence"]
        self.assertTrue(ws.startswith("GPL-3.0"))
        self.assertIn("no code copied", ws)


if __name__ == "__main__":
    unittest.main()
