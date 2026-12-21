"""Robot spec: the single source of truth every generator reads.

A spec is plain JSON. Validation and engineering checks run before any
geometry is generated; a failing spec never reaches a CAD tool.
Checks are design-study estimates with stated formulas, not certification.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass, field

G = 9.81


@dataclass
class RobotSpec:
    name: str
    robot_class: str
    payload_kg: float
    base_length_m: float
    base_width_m: float
    base_height_m: float
    mass_kg: float                 # robot without payload
    lift_height_m: float           # max case centre height
    reach_m: float                 # horizontal reach beyond base edge
    wheel_radius_m: float
    drive_motors: int
    battery_kwh: float
    max_speed_mps: float
    accel_mps2: float
    case_m: dict = field(default_factory=lambda: {"l": 0.6, "w": 0.4, "h": 0.35})
    environment: str = "ambient"
    # v2 detail: gripper (side clamp + vacuum assist), mast, drive, safety.
    # Defaults keep v1 specs valid.
    gripper: dict = field(default_factory=lambda: {
        "type": "side-clamp + vacuum assist", "clamp_force_n": 1200,
        "friction_coeff": 0.4, "vacuum_cups": 4, "cup_diameter_m": 0.08,
        "vacuum_kpa": 40, "carriage_mass_kg": 15})
    mast: dict = field(default_factory=lambda: {
        "section_depth_m": 0.18, "section_width_m": 0.12, "wall_m": 0.006,
        "youngs_pa": 2.0e11, "lift_speed_mps": 0.5})
    drive: dict = field(default_factory=lambda: {
        "layout": "differential drive + 4 casters", "casters": 4,
        "wheelbase_m": 0.95, "track_m": 0.78, "suspension_travel_m": 0.02})
    safety: dict = field(default_factory=lambda: {
        "scanner_range_m": 5.0, "speed_near_people_mps": 0.6,
        "estop_count": 2})

    @classmethod
    def from_json(cls, text: str) -> "RobotSpec":
        data = json.loads(text)
        known = {f for f in cls.__dataclass_fields__}
        unknown = set(data) - known
        if unknown:
            raise ValueError(f"unknown spec fields: {sorted(unknown)}")
        return cls(**data)

    def to_json(self) -> str:
        return json.dumps(self.__dict__, indent=2)


def validate(spec: RobotSpec) -> list[str]:
    errors = []
    for name in ("payload_kg", "base_length_m", "base_width_m", "mass_kg",
                 "lift_height_m", "wheel_radius_m", "battery_kwh"):
        if getattr(spec, name) <= 0:
            errors.append(f"{name} must be positive")
    if spec.drive_motors < 1:
        errors.append("drive_motors must be >= 1")
    if spec.max_speed_mps > 2.0:
        errors.append("max_speed_mps > 2.0 needs a segregated-area justification")
    if spec.case_m["l"] > spec.base_length_m:
        errors.append("case longer than base: pallet/case cannot be carried stably")
    return errors


def engineering_checks(spec: RobotSpec) -> dict:
    """Return measured checks. Each: value, limit, pass, formula note."""
    total_mass = spec.mass_kg + spec.payload_kg
    # Tip-over about the front wheel line, payload at full reach + lift,
    # braking/accelerating at spec.accel. Restoring moment from robot mass
    # about base centre; overturning from payload beyond the edge plus
    # inertial moment of total mass at combined COM height (approx).
    com_height = (spec.mass_kg * spec.base_height_m / 2
                  + spec.payload_kg * spec.lift_height_m) / total_mass
    restoring = spec.mass_kg * G * (spec.base_length_m / 2)
    overturning = (spec.payload_kg * G * spec.reach_m
                   + total_mass * spec.accel_mps2 * com_height)
    tip_factor = restoring / overturning if overturning else math.inf

    # Drive torque per motor: rolling resistance (Crr=0.02, warehouse floor)
    # plus acceleration force, split across drive motors.
    force = total_mass * (spec.accel_mps2 + 0.02 * G)
    torque_per_motor = force * spec.wheel_radius_m / spec.drive_motors

    # Battery runtime estimate: drive power at cruise + 250 W hotel load
    # (compute, sensing, lift average), 80% usable depth of discharge.
    cruise_power_w = total_mass * 0.02 * G * spec.max_speed_mps / 0.75 + 250
    runtime_h = spec.battery_kwh * 1000 * 0.8 / cruise_power_w

    # Stopping distance at max speed, 0.6 m/s2 comfortable emergency decel
    # plus 0.3 s perception/actuation latency.
    stopping_m = spec.max_speed_mps * 0.3 + spec.max_speed_mps ** 2 / (2 * 0.6)

    # --- v2 gripper: side clamp friction hold, vacuum assist ---
    gr = spec.gripper
    # Two pads: hold = 2 * mu * clamp force. Require safety factor 2 on weight.
    clamp_hold_n = 2 * gr["friction_coeff"] * gr["clamp_force_n"]
    clamp_sf = clamp_hold_n / (spec.payload_kg * G)
    cup_area = math.pi * (gr["cup_diameter_m"] / 2) ** 2
    # Porous cardboard derate 0.5 applied to theoretical vacuum force.
    vacuum_hold_n = 0.5 * gr["vacuum_cups"] * cup_area * gr["vacuum_kpa"] * 1000
    vacuum_sf = vacuum_hold_n / (spec.payload_kg * G)

    # --- v2 mast: box-section cantilever, eccentric payload moment ---
    ma = spec.mast
    b, d, t = ma["section_width_m"], ma["section_depth_m"], ma["wall_m"]
    inertia = (b * d ** 3 - (b - 2 * t) * (d - 2 * t) ** 3) / 12
    moment = spec.payload_kg * G * spec.reach_m
    mast_deflection_m = moment * spec.lift_height_m ** 2 / (2 * ma["youngs_pa"] * inertia)
    mast_stress_pa = moment * (d / 2) / inertia
    lift_power_w = ((spec.payload_kg + gr["carriage_mass_kg"]) * G
                    * ma["lift_speed_mps"] / 0.7)

    # --- v2 drive: wheel load, floor pressure, turning, cycle estimate ---
    wheel_load_kg = total_mass * 0.6 / spec.drive_motors  # 60% on drive axle
    contact_patch_m2 = 0.04 * 0.06  # assumed tyre patch, stated not measured
    floor_pressure_kpa = wheel_load_kg * G / contact_patch_m2 / 1000
    turn_radius_m = math.hypot(spec.base_length_m, spec.base_width_m) / 2
    # One pick cycle: 6 m travel at cruise, lift up+down, 4 s grip/place.
    cycle_s = (6 / spec.max_speed_mps
               + 2 * spec.lift_height_m / ma["lift_speed_mps"] + 4)
    picks_per_hour = 3600 / cycle_s

    return {
        "tip_over_factor": {"value": round(tip_factor, 2), "limit": ">= 1.5",
                            "pass": tip_factor >= 1.5,
                            "note": "restoring/overturning moment, payload at full reach+lift, spec accel"},
        "torque_per_motor_nm": {"value": round(torque_per_motor, 1), "limit": "size motor above this x1.5",
                                "pass": torque_per_motor < 120,
                                "note": "rolling Crr=0.02 + acceleration, split across drive motors"},
        "battery_runtime_h": {"value": round(runtime_h, 1), "limit": ">= 6 h shift target",
                              "pass": runtime_h >= 6,
                              "note": "cruise drive/0.75 eff + 250 W hotel, 80% DoD; estimate only"},
        "stopping_distance_m": {"value": round(stopping_m, 2), "limit": "must fit sensor safety field",
                                "pass": stopping_m < 3.0,
                                "note": "0.3 s latency + 0.6 m/s2 decel; ISO 3691-4 assessment still required"},
        "combined_com_height_m": {"value": round(com_height, 2), "limit": "informational",
                                  "pass": True, "note": "payload at max lift height"},
        "clamp_hold_sf": {"value": round(clamp_sf, 2), "limit": ">= 2.0",
                          "pass": clamp_sf >= 2.0,
                          "note": "2 pads x mu x clamp force / payload weight"},
        "vacuum_assist_sf": {"value": round(vacuum_sf, 2), "limit": ">= 1.0 assist only",
                             "pass": vacuum_sf >= 1.0,
                             "note": "cups x area x vacuum, 0.5 porous-cardboard derate; clamp is primary"},
        "mast_deflection_mm": {"value": round(mast_deflection_m * 1000, 2),
                               "limit": f"<= {round(spec.lift_height_m / 200 * 1000)} mm (L/200)",
                               "pass": mast_deflection_m <= spec.lift_height_m / 200,
                               "note": "box-section cantilever, moment = payload x reach"},
        "mast_bending_stress_mpa": {"value": round(mast_stress_pa / 1e6, 1),
                                    "limit": "<= 120 MPa (S355, SF ~3 on yield)",
                                    "pass": mast_stress_pa <= 120e6,
                                    "note": "M*c/I at mast base; welds/fatigue not assessed"},
        "lift_power_w": {"value": round(lift_power_w), "limit": "size lift drive above this x1.5",
                         "pass": lift_power_w < 1500,
                         "note": "(payload+carriage) x g x lift speed / 0.7 eff"},
        "drive_wheel_load_kg": {"value": round(wheel_load_kg), "limit": "wheel/motor rating must exceed",
                                "pass": wheel_load_kg < 250,
                                "note": "60% of total mass on drive axle, split per motor"},
        "floor_pressure_kpa": {"value": round(floor_pressure_kpa), "limit": "check slab/tyre spec",
                               "pass": floor_pressure_kpa < 1500,
                               "note": "assumed 40x60 mm contact patch, stated not measured"},
        "turn_radius_m": {"value": round(turn_radius_m, 2), "limit": "must fit aisle width",
                          "pass": turn_radius_m < 1.2,
                          "note": "zero-turn sweep radius = half base diagonal"},
        "picks_per_hour_est": {"value": round(picks_per_hour), "limit": "informational estimate",
                               "pass": True,
                               "note": "6 m travel + lift up/down + 4 s grip; not a vendor claim"},
    }


def gate(spec: RobotSpec) -> dict:
    errors = validate(spec)
    checks = engineering_checks(spec) if not errors else {}
    return {"spec": spec.name, "valid": not errors, "errors": errors,
            "checks": checks,
            "pass": not errors and all(c["pass"] for c in checks.values())}
