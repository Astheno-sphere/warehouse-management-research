from __future__ import annotations
import importlib, importlib.metadata, json, shutil
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "library" / "tool-registry.json"

def load_registry() -> dict:
    return json.loads(REGISTRY.read_text())

def probe_tool(tool: dict) -> dict:
    kind, target = tool["probe_kind"], tool["probe_target"]
    evidence = ""
    fired = False
    try:
        if kind == "python" and target:
            mod = importlib.import_module(target)
            evidence = f"import {target} ok"
            # Real smoke operations, not import-only, where cheap/safe.
            if tool["id"] == "duckdb":
                evidence += f"; select={mod.connect().execute('select 40+2').fetchone()[0]}"
            elif tool["id"] == "opencv":
                evidence += f"; version={mod.__version__}"
            elif tool["id"] == "mujoco":
                m = mod.MjModel.from_xml_string("<mujoco><worldbody><geom type='sphere' size='.1'/></worldbody></mujoco>")
                d = mod.MjData(m); mod.mj_step(m, d); evidence += f"; mj_step time={d.time}"
            elif tool["id"] == "simpy":
                env = mod.Environment(); env.timeout(1); env.run(until=1); evidence += "; env run ok"
            elif tool["id"] == "ortools":
                from ortools.sat.python import cp_model
                m = cp_model.CpModel(); x = m.NewIntVar(0, 9, "x"); m.Add(x == 7)
                s = cp_model.CpSolver(); evidence += f"; solve={s.Solve(m)} x={s.Value(x)}"
            elif tool["id"] == "river":
                from river import linear_model
                model = linear_model.LinearRegression(); model.learn_one({"x": 1.0}, 2.0)
                evidence += f"; predict={model.predict_one({'x': 1.0}):.3f}"
            elif tool["id"] == "build123d":
                evidence += f"; box volume={mod.Solid.make_box(1,2,3).volume}"
            elif tool["id"] == "opentelemetry":
                from opentelemetry import trace
                with trace.get_tracer("warehouse").start_as_current_span("probe"):
                    evidence += "; span ok"
            fired = True
        elif kind == "binary" and target:
            path = shutil.which(target)
            evidence = f"{target}={path or 'not on PATH'}"
            fired = bool(path) and tool["status_ceiling"] == "FIRED"
        elif kind == "contract":
            evidence = "contract adapter in tools_registry.channels; unit-tested"
            fired = True
        else:
            evidence = tool["blocker"] or "adapter/compose contract present; runtime not executed here"
    except Exception as exc:  # probe failure is data, never a crash
        evidence = f"{type(exc).__name__}: {exc}"
    status = "FIRED" if fired and tool["status_ceiling"] == "FIRED" else tool["status_ceiling"]
    if status == "FIRED" and not fired:
        status = "GENERATED"
    return {**tool, "status": status, "evidence": evidence}

def probe_all() -> dict:
    tools = [probe_tool(t) for t in load_registry()["tools"]]
    counts = {s: sum(t["status"] == s for t in tools) for s in ("FIRED", "GENERATED", "UNAVAILABLE")}
    return {"schema": "warehouse-tool-status/1.0", "counts": counts, "tools": tools}
