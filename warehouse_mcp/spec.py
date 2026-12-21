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
    }


def gate(spec: RobotSpec) -> dict:
    errors = validate(spec)
    checks = engineering_checks(spec) if not errors else {}
    return {"spec": spec.name, "valid": not errors, "errors": errors,
            "checks": checks,
            "pass": not errors and all(c["pass"] for c in checks.values())}
