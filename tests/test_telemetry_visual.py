import json
import pathlib
import re
import unittest
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = ROOT / "docs" / "telemetry.html"
TOOLS = ROOT / "library" / "tools.json"


class _Ids(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.external_scripts = []
        self.external_styles = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        src = attrs.get("src", "")
        href = attrs.get("href", "")
        if tag == "script" and src:
            self.external_scripts.append(src)
        if tag == "link" and href and attrs.get("rel") == "stylesheet":
            self.external_styles.append(href)


class TestTelemetryVisual(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = PAGE.read_text(encoding="utf-8")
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
            self.assertIn(value_id, self.html, value_id)
        for endpoint in ("/health", "/pareto", "/fleet", "/alerts"):
            self.assertIn(endpoint, self.html, endpoint)

    def test_static_page_has_no_external_dependencies(self):
        self.assertEqual(self.parser.external_scripts, [])
        self.assertEqual(self.parser.external_styles, [])
        script = re.search(r"<script>(.*?)</script>", self.html, re.S).group(1)
        for banned in ("eval(", "new Function", "document.write("):
            self.assertNotIn(banned, script, banned)
        self.assertNotIn("cdn.", self.html.lower())
        self.assertNotIn("https://unpkg.com", self.html.lower())

    def test_dynamic_features_present(self):
        script = re.search(r"<script>(.*?)</script>", self.html, re.S).group(1)
        for token in (
            "ingestLine", "pendingHeader", "parsePairs", "exportCsv", "savePng",
            "setFrozen", "stateOf", "drawStrip", "updateStats", "ResizeObserver",
            "pointermove", "wheel", "keydown", "toBlob",
        ):
            self.assertIn(token, script, token)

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

    def test_tools_licences_verified(self):
        tools = json.loads(TOOLS.read_text(encoding="utf-8"))["tools"]
        by_repo = {t["repo"]: t for t in tools}
        self.assertTrue(by_repo["https://github.com/nesnes/teleplot"]["licence"].startswith("MIT"))
        ws = by_repo["https://github.com/atomic14/web-serial-plotter"]["licence"]
        self.assertTrue(ws.startswith("GPL-3.0"))
        self.assertIn("no code copied", ws)


if __name__ == "__main__":
    unittest.main()
