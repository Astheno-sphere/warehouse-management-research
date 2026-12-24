"""Phase 4: map identity, pose replay, zones and traffic overlays (replay only)."""
import json
import unittest

from adapters.replay import replay_file
from contracts.events import EVENT_TYPES
from operations.api import MAP_ROUTES, READ_ROUTES, ReadOnlyApi
from operations.maps import SAFETY_NOTE, map_content_digest
from operations.projections import project
from tests.replay_helpers import ROOT, make_event, replay_events

FIXTURE = ROOT / "examples" / "replay" / "map-traffic.jsonl"
MAP_ID = "wm-1"
AREAS = ["fresh-zone", "ambient-zone"]
DIGEST_V1 = map_content_digest(MAP_ID, "1", 40.0, 20.0, AREAS)
DIGEST_V2 = map_content_digest(MAP_ID, "2", 40.0, 20.0, AREAS)
WIDTH, HEIGHT = 40.0, 20.0
SR_ASSET = {"id": "SR-001", "class": "pallet-sorter",
            "configuration_id": "cfg-sr-v1-002"}
CP14_ASSET = {"id": "CP-014", "class": "case-picker",
              "configuration_id": "cfg-cp-v2-004"}


def stamp(offset):
    return f"2026-12-23T10:00:{offset:02d}.000Z"


def add(events, etype, offset, payload, asset=None, ctx=None):
    event = make_event(len(events), etype, occurred=stamp(offset),
                       context=ctx, payload=payload)
    if asset is not None:
        event["asset"] = dict(asset)
    events.append(event)
    return events


def publish(events, offset=0, version="1", digest=None, width=WIDTH,
            height=HEIGHT, areas=None):
    return add(events, "map.published", offset, {
        "map_id": MAP_ID, "version": version,
        "map_digest": digest or (DIGEST_V1 if version == "1" else DIGEST_V2),
        "width_m": width, "height_m": height,
        "areas": list(AREAS if areas is None else areas)})


def zone(events, offset, zone_id="z-dock", area="fresh-zone", kind="aisle",
         bounds=(0, 0, 10, 8), version="1", digest=None):
    x_min, y_min, x_max, y_max = bounds
    return add(events, "map.zone.defined", offset, {
        "map_id": MAP_ID, "map_version": version,
        "map_digest": digest or DIGEST_V1,
        "zone_id": zone_id, "area_id": area, "kind": kind,
        "x_min_m": x_min, "y_min_m": y_min, "x_max_m": x_max, "y_max_m": y_max})


def zone_state(events, offset, zone_id="z-dock", to="congested", if_state=None,
               version="1", digest=None):
    payload = {"map_id": MAP_ID, "map_version": version,
               "map_digest": digest or DIGEST_V1, "zone_id": zone_id, "to": to}
    if if_state is not None:
        payload["if_state"] = if_state
    return add(events, "zone.state.changed", offset, payload)


def pose(events, offset, x=3, y=2, theta=0.0, asset=None, version="1",
         digest=None, map_id=MAP_ID):
    return add(events, "pose.observed", offset, {
        "map_id": map_id, "map_version": version,
        "map_digest": digest or DIGEST_V1,
        "x_m": x, "y_m": y, "theta_rad": theta}, asset=asset)


def model_for(events):
    return project(replay_events(events))


def reasons(model):
    return " | ".join(v["reason"] for v in model["violations"])


class MapFixtureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.replay = replay_file(FIXTURE)
        cls.model = project(cls.replay)

    def test_fixture_replays_clean(self):
        stats = self.replay["stats"]
        self.assertEqual((stats["accepted"], stats["rejected"], stats["gaps"]),
                         (12, 0, 0))
        self.assertEqual(self.model["violations"], [])
        self.assertEqual(len(self.model["maps"]), 1)
        expected = map_content_digest(MAP_ID, "1", WIDTH, HEIGHT, AREAS)
        record = self.model["maps"][0]
        self.assertEqual(record["map_digest"], expected)
        self.assertTrue(record["active"])
        self.assertEqual(record["areas"], sorted(AREAS))

    def test_zones_poses_and_overlays(self):
        model = self.model
        zones = {z["zone_id"]: z for z in model["zones"]}
        self.assertEqual(set(zones), {"z-dock", "z-cold", "z-charge"})
        self.assertEqual(zones["z-cold"]["state"], "congested")
        self.assertEqual(zones["z-cold"]["occupancy"], ["SR-001"])
        self.assertEqual(zones["z-charge"]["occupancy"], ["CP-014"])
        self.assertEqual(zones["z-dock"]["occupancy"], [])
        self.assertEqual(zones["z-dock"]["state"], "clear")
        self.assertEqual(len(zones["z-dock"]["state_history"]), 3)
        for zone in zones.values():
            self.assertTrue(zone["presentation_only"])
            self.assertFalse(zone["certified_safety_function"])
            self.assertEqual(zone["safety_note"], SAFETY_NOTE)
        poses = {p["asset_id"]: p for p in model["poses"]}
        self.assertEqual((poses["CP-007"]["x_m"], poses["CP-007"]["y_m"], poses["CP-007"]["zone_id"]),
                         (35.0, 18.0, None))
        self.assertEqual(len(poses["CP-007"]["history"]), 2)
        self.assertEqual(poses["SR-001"]["zone_id"], "z-cold")
        self.assertEqual(poses["CP-014"]["area_id"], "ambient-zone")
        self.assertEqual(model["quarantined_poses"], [])
        traffic = model["traffic"]
        self.assertEqual(traffic["maturity"], "REPLAY")
        self.assertFalse(traffic["safety_function"])
        self.assertEqual(traffic["congested_zones"], ["z-cold"])
        self.assertEqual(traffic["maintenance_zones"], ["z-charge"])
        self.assertEqual({o["overlay"] for o in traffic["overlays"]},
                         {"congestion", "maintenance"})
        kpis = model["kpis"]
        self.assertEqual((kpis["maps_total"], kpis["zones_total"],
                          kpis["poses_quarantined"], kpis["congested_zones"],
                          kpis["maintenance_zones"]), (1, 3, 0, 1, 1))
        areas = {a["area_id"]: a for a in model["areas"]}
        self.assertEqual(areas["fresh-zone"]["zone_ids"], ["z-cold", "z-dock"])
        self.assertEqual(areas["fresh-zone"]["occupied_assets"], ["SR-001"])
        self.assertEqual(areas["ambient-zone"]["occupied_assets"], ["CP-014"])


class WrongMapGuardTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        publish(self.events)
        zone(self.events, 1)

    def test_digest_mismatch_pose_is_quarantined_not_applied(self):
        pose(self.events, 2, x=3, y=2, digest="0" * 64)
        pose(self.events, 3, x=12, y=2)
        model = model_for(self.events)
        self.assertEqual(len(model["quarantined_poses"]), 1)
        row = model["quarantined_poses"][0]
        self.assertEqual(row["state"], "quarantined")
        self.assertIn("map_digest does not match", row["reason"])
        self.assertIn("wrong-map pose quarantined", reasons(model))
        self.assertEqual(model["kpis"]["poses_quarantined"], 1)
        self.assertEqual([p["asset_id"] for p in model["poses"]], ["CP-007"])
        self.assertEqual(model["poses"][0]["x_m"], 12.0)
        self.assertEqual(model["poses"][0]["zone_id"], None)
        self.assertEqual(model["zones"][0]["occupancy"], [])

    def test_unknown_map_and_version_are_quarantined(self):
        pose(self.events, 2, x=3, y=2, map_id="other-map")
        pose(self.events, 3, x=3, y=2, version="9")
        model = model_for(self.events)
        self.assertEqual(len(model["quarantined_poses"]), 2)
        text = reasons(model)
        self.assertIn("unknown map_id 'other-map'", text)
        self.assertIn("unknown map version '9'", text)
        self.assertEqual(model["poses"], [])

    def test_superseded_version_pose_is_quarantined(self):
        publish(self.events, 2, version="2", digest=DIGEST_V2)
        zone(self.events, 3, zone_id="z-new", version="2", digest=DIGEST_V2)
        pose(self.events, 4, x=3, y=2, version="1", digest=DIGEST_V1)
        pose(self.events, 5, x=4, y=2, version="2", digest=DIGEST_V2)
        model = model_for(self.events)
        maps = model["maps"]
        self.assertEqual(len(maps), 2)
        self.assertFalse(maps[0]["active"])
        self.assertEqual(maps[0]["superseded_by"], "2")
        self.assertTrue(maps[1]["active"])
        self.assertEqual(len(model["quarantined_poses"]), 1)
        self.assertIn("superseded by '2'", model["quarantined_poses"][0]["reason"])
        self.assertEqual([p["x_m"] for p in model["poses"]], [4.0])

    def test_out_of_bounds_and_non_finite_pose_are_quarantined(self):
        pose(self.events, 2, x=41, y=2)
        pose(self.events, 3, x=3, y=-1)
        add(self.events, "pose.observed", 4, {
            "map_id": MAP_ID, "map_version": "1", "map_digest": DIGEST_V1,
            "x_m": "nan", "y_m": 2, "theta_rad": 0})
        model = model_for(self.events)
        self.assertEqual(len(model["quarantined_poses"]), 3)
        text = reasons(model)
        self.assertIn("is outside map 'wm-1' version '1' bounds", text)
        self.assertIn("finite x_m, y_m and theta_rad", text)
        self.assertEqual(model["poses"], [])


class MapPublishTests(unittest.TestCase):
    def test_digest_must_match_content(self):
        events = []
        publish(events, 0, digest="a" * 64)
        model = model_for(events)
        self.assertEqual(model["maps"], [])
        self.assertIn("map_digest does not match the map metadata content", reasons(model))

    def test_map_version_is_immutable_and_republish_is_idempotent(self):
        events = []
        publish(events, 0)
        publish(events, 1)
        changed_v1 = map_content_digest(MAP_ID, "1", 30.0, HEIGHT, AREAS)
        publish(events, 2, digest=changed_v1, width=30.0)
        publish(events, 3, version="2", digest=DIGEST_V2)
        changed = map_content_digest(MAP_ID, "2", 35.0, HEIGHT, AREAS)
        publish(events, 4, version="2", digest=changed, width=35.0)
        model = model_for(events)
        self.assertEqual(len(model["maps"]), 2)
        by_version = {m["version"]: m for m in model["maps"]}
        self.assertEqual(by_version["1"]["width_m"], WIDTH)
        self.assertEqual(by_version["2"]["width_m"], WIDTH)
        text = reasons(model)
        self.assertIn("version '1' is immutable; different content rejected", text)
        self.assertIn("version '2' is immutable; different content rejected", text)

    def test_bad_map_payloads_are_rejected(self):
        events = []
        publish(events, 0, areas=[])
        publish(events, 1, areas=["a", "a"])
        publish(events, 2, width=0.0)
        publish(events, 3, width=-5.0)
        publish(events, 4, digest="xyz")
        model = model_for(events)
        self.assertEqual(model["maps"], [])
        text = reasons(model)
        self.assertIn("1 to 32 unique plain-text areas", text)
        self.assertIn("width_m and height_m between 0 and 1000 m", text)
        self.assertIn("lowercase hex payload.map_digest", text)


class ZoneTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        publish(self.events)
        zone(self.events, 1)

    def test_zone_definition_guards(self):
        zone(self.events, 2, zone_id="z-bad-area", area="unknown-zone")
        zone(self.events, 3, zone_id="z-bad-kind", kind="laser-fence")
        zone(self.events, 4, zone_id="z-bad-bounds", bounds=(5, 0, 5, 8))
        zone(self.events, 5, zone_id="z-outside", bounds=(10, 0, 50, 8))
        zone(self.events, 6, zone_id="z-stale", version="2", digest=DIGEST_V2)
        zone(self.events, 7)
        zone(self.events, 8, bounds=(0, 0, 12, 8))
        model = model_for(self.events)
        self.assertEqual([z["zone_id"] for z in model["zones"]], ["z-dock"])
        text = reasons(model)
        self.assertIn("payload.area_id in the map areas", text)
        self.assertIn("payload.kind must be one of", text)
        self.assertIn("x_min_m < x_max_m", text)
        self.assertIn("unknown map version '2'", text)
        self.assertIn("zone 'z-dock' on map 'wm-1' is immutable", text)

    def test_zone_state_compare_and_set_and_guards(self):
        zone_state(self.events, 2, to="congested", if_state="clear")
        zone_state(self.events, 3, to="maintenance", if_state="clear")
        zone_state(self.events, 4, zone_id="unknown", to="congested")
        zone_state(self.events, 5, to="exploded")
        model = model_for(self.events)
        self.assertEqual(model["zones"][0]["state"], "congested")
        text = reasons(model)
        self.assertIn("compare-and-set mismatch", text)
        self.assertIn("unknown zone 'unknown'", text)
        self.assertIn("payload.to must be one of", text)

    def test_zone_state_on_superseded_map_is_rejected(self):
        publish(self.events, 2, version="2", digest=DIGEST_V2)
        zone(self.events, 3, zone_id="z-new", version="2", digest=DIGEST_V2)
        zone_state(self.events, 4, to="congested")
        zone_state(self.events, 5, zone_id="z-new", to="congested",
                   version="2", digest=DIGEST_V2)
        model = model_for(self.events)
        self.assertIn("superseded by '2'", reasons(model))
        zones = {z["zone_id"]: z for z in model["zones"]}
        self.assertFalse(zones["z-dock"]["active_map_version"])
        self.assertEqual(zones["z-dock"]["state"], "clear")
        self.assertTrue(zones["z-new"]["active_map_version"])
        self.assertEqual(zones["z-new"]["state"], "congested")

    def test_no_zone_or_overlay_is_a_safety_function(self):
        zone(self.events, 2, zone_id="z-safety", kind="safety_boundary",
             bounds=(10, 10, 20, 18))
        zone_state(self.events, 3, zone_id="z-safety", to="restricted")
        model = model_for(self.events)
        safety = next(z for z in model["zones"] if z["zone_id"] == "z-safety")
        self.assertEqual(safety["kind"], "safety_boundary")
        self.assertEqual(safety["state"], "restricted")
        self.assertTrue(safety["presentation_only"])
        self.assertFalse(safety["certified_safety_function"])
        self.assertFalse(model["traffic"]["safety_function"])
        self.assertIn("not a certified safety function", model["traffic"]["note"])


class MapApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = project(replay_file(FIXTURE))
        cls.api = ReadOnlyApi(cls.model)

    def test_map_routes_are_read_only(self):
        self.assertEqual(len(READ_ROUTES), 9)
        self.assertTrue(all(r.startswith("GET ") for r in MAP_ROUTES))

    def test_map_reads(self):
        status, body = self.api.handle("GET", "/v1/maps")
        self.assertEqual((status, body["maturity"], len(body["maps"])), (200, "REPLAY", 1))
        status, body = self.api.handle("GET", "/v1/maps", {"active": "false"})
        self.assertEqual((status, body["maps"]), (200, []))
        status, body = self.api.handle("GET", "/v1/maps/wm-1")
        self.assertEqual(status, 200)
        self.assertEqual(body["active"]["version"], "1")
        self.assertEqual(len(body["versions"]), 1)
        status, _ = self.api.handle("GET", "/v1/maps/missing")
        self.assertEqual(status, 404)

    def test_zone_pose_traffic_reads(self):
        status, body = self.api.handle("GET", "/v1/zones")
        self.assertEqual((status, len(body["zones"])), (200, 3))
        status, body = self.api.handle("GET", "/v1/zones", {"state": "congested"})
        self.assertEqual([z["zone_id"] for z in body["zones"]], ["z-cold"])
        status, body = self.api.handle("GET", "/v1/zones", {"kind": "charging"})
        self.assertEqual([z["zone_id"] for z in body["zones"]], ["z-charge"])
        status, body = self.api.handle("GET", "/v1/poses", {"asset_id": "SR-001"})
        self.assertEqual([p["asset_id"] for p in body["poses"]], ["SR-001"])
        self.assertEqual(body["quarantined_poses"], [])
        status, body = self.api.handle("GET", "/v1/traffic")
        self.assertEqual((status, body["traffic"]["maturity"]), (200, "REPLAY"))
        self.assertEqual(body["traffic"]["congested_zones"], ["z-cold"])
        self.assertFalse(body["traffic"]["safety_function"])
        status, body = self.api.handle("GET", "/v1/traffic", {"map_id": "other"})
        self.assertEqual(body["traffic"]["overlays"], [])
        self.assertEqual(body["traffic"]["congested_zones"], [])

    def test_commands_and_forged_maturity_fail_closed(self):
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            for path in ("/v1/maps", "/v1/maps/wm-1", "/v1/zones",
                         "/v1/poses", "/v1/traffic"):
                status, body = self.api.handle(method, path)
                self.assertEqual(status, 405, (method, path))
                self.assertEqual(body["maturity"], "REPLAY")
        status, body = self.api.handle(
            "GET", "/v1/traffic?maturity=PRODUCTION&live=true&state=CONNECTED_PILOT")
        self.assertEqual((status, body["maturity"]), (200, "REPLAY"))

    def test_phase4_event_types_are_registered(self):
        for etype in ("map.published", "map.zone.defined", "zone.state.changed",
                      "pose.observed"):
            self.assertIn(etype, EVENT_TYPES)
        schema = json.loads((ROOT / "contracts" / "events" /
                             "event-v2.schema.json").read_text(encoding="utf-8"))
        self.assertEqual(set(schema["properties"]["event_type"]["enum"]),
                         set(EVENT_TYPES))


if __name__ == "__main__":
    unittest.main()
