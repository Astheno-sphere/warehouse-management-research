"use strict";
/* Merged console content: failure modes, diagnosis checks, theory, repair now, long-term assembly fix.
   Labelled synthetic demonstration for the 30 kg case-picker study.
   Values are study targets for the demo, not a released work instruction. */
const PARETO = [
  { mode: "case_drop", events: 43, cum: 0.30, lever: "clamp", leverLabel: "Clamp force" },
  { mode: "scanner_false_stop", events: 74, cum: 0.50, lever: "lift", leverLabel: "Lift speed" },
  { mode: "vacuum_loss", events: 35, cum: 0.65, lever: "friction", leverLabel: "Friction / pad" },
  { mode: "throughput_miss", events: 33, cum: 0.78, lever: "lift", leverLabel: "Lift speed" }
];
const CONSOLE_MODES = {
  case_drop: {
    label: "Case drop", subsystem: "End effector: clamp pads and vacuum cups", severity: "FMEA S9, line stop",
    downtime: "about 25 min to repair, est. 12 min/yr after the change",
    root: "Clamp force falls below the grip margin as pad friction drops. The case slips during Lift or Place.",
    checks: [
      "Read the clamp trace at the drop: is force below 1050 N?",
      "Pull test a 30 kg case: does it slip at 1.5x payload?",
      "Inspect the pads for wear, oil, dust or frost",
      "Check the case: porous, wet or crushed corner?",
      "Check the gate: 2 x friction x clamp / (mass x g) must be at least 1.5"
    ],
    theory: [
      { t: "FMEA", w: "Severity 9. The clamp limit gives warning before failure." },
      { t: "Poka-yoke", w: "Force interlock blocks Lift below 1200 N." },
      { t: "Tribology", w: "Grip force is clamp force times friction. Worn or wet pads cut friction." },
      { t: "Grip margin", w: "SF = 2 x f x c / (m x g). At 30 kg, f 0.40, c 1200 N: SF 3.26." }
    ],
    repair: [
      { a: "Raise clamp setpoint 1200 to 1500 N", d: "SF 3.26 to 4.07 at f 0.40" },
      { a: "Clean or swap the clamp pads", d: "restore friction to 0.40 or more" },
      { a: "Slow lift to 0.40 m/s", d: "less inertial slip" },
      { a: "Run the gate check and pull test", d: "PASS before restart" }
    ],
    longTerm: [
      { a: "Pad material: nitrile to high-friction polyurethane 60 Shore A", d: "assembly station change, DFM review" },
      { a: "Clamp-force sensor interlock in the harness", d: "poka-yoke: no Lift below 1200 N" },
      { a: "Vision check on the case face before pick", d: "reject wet or broken cases" },
      { a: "Spare part: clamp pad kit (2 pads, 4 x M6 screws)", d: "dock stock" },
      { a: "Verify: 500-pick burn-in, zero drops", d: "then close the FRACAS item" }
    ],
    verify: ["Gate PASS at 30 kg with the new clamp setpoint", "Pull test at 1.5x payload: no slip", "Clamp trace stays above 1200 N for 20 lifts", "Engineer note saved and ECN drafted"],
    lever: "clamp", fixClamp: 1500
  },
  motor_overheat: {
    label: "Motor overheat", subsystem: "Drive: lift motor and gearbox", severity: "FMEA S7, derating stop",
    downtime: "about 35 min to repair, est. 20 min/yr after the change",
    root: "Duty cycle exceeds the thermal rating. Winding temperature crosses the insulation limit.",
    checks: [
      "Read the motor temp trace: peak value and rate of rise",
      "Compare duty cycle with the rated S1 / S3 rating",
      "Inspect cooling fins and fan: dust or wrap film?",
      "Measure gearbox drag: extra load on the motor?",
      "Check ambient temperature at the mast base"
    ],
    theory: [
      { t: "Arrhenius (reliability)", w: "Insulation life halves for each 10 C rise above the rated temperature." },
      { t: "Thermal derating", w: "Continuous current must fall when ambient rises above rated." },
      { t: "FMEA", w: "Detect with a thermal sensor in the harness: warn 72 C, critical 85 C." },
      { t: "ISO 3691-4", w: "Safety state stops motion on a critical fault." }
    ],
    repair: [
      { a: "Derate duty: lower lift speed 0.50 to 0.35 m/s", d: "cuts motor current and heat" },
      { a: "Clean cooling fins and check the fan", d: "restore airflow" },
      { a: "Let the motor cool below 60 C before restart", d: "avoids thermal shock" },
      { a: "Gate check and one short test cycle", d: "confirm temp slope" }
    ],
    longTerm: [
      { a: "Larger motor frame or lower gear ratio", d: "spread heat over more surface" },
      { a: "Thermal sensor in the motor harness plus firmware derating", d: "closed-loop protection" },
      { a: "Spare part: lift motor and fan kit", d: "dock stock" },
      { a: "Verify: 2 h duty soak below 85 C", d: "then close the FRACAS item" }
    ],
    verify: ["Temp stays below 85 C for a 2 h duty soak", "Motor current within the rated limit on Lift", "Gate PASS after the speed change", "Engineer note saved and ECN drafted"],
    lever: "lift"
  },
  vacuum_loss: {
    label: "Vacuum loss", subsystem: "End effector: vacuum cups and ejector", severity: "FMEA S8, load risk",
    downtime: "about 20 min to repair, est. 9 min/yr after the change",
    root: "Cup seal leaks: worn lip, porous case, or low ejector pressure.",
    checks: [
      "Read the vacuum trace at Lift: does it hold pressure?",
      "Leak test: block the cup, measure decay in 5 s",
      "Inspect the cup lip: cracks, flattening, contamination",
      "Check the case wrap: porous, wet or damaged?",
      "Check the ejector filter and supply pressure"
    ],
    theory: [
      { t: "SPC", w: "Track vacuum decay per cup and alert on a shift in the mean." },
      { t: "FMEA", w: "Loss of vacuum during Lift is a severe failure mode." },
      { t: "Poka-yoke", w: "Vacuum switch interlock: no Lift below the set pressure." },
      { t: "Tribology", w: "Cup lip wear raises the leak area and lowers friction." }
    ],
    repair: [
      { a: "Replace worn cups in the 4-cup array", d: "restore the seal" },
      { a: "Clean the ejector filter, check supply 0.5 MPa", d: "restore vacuum flow" },
      { a: "Reject porous or wet cases by hand check", d: "avoid a repeat leak" },
      { a: "Vacuum hold test: 30 s at rated load", d: "hold pressure before restart" }
    ],
    longTerm: [
      { a: "Dual-circuit vacuum: 2 cups per circuit", d: "one leak does not drop the case" },
      { a: "Cup material: NBR to silicone for cold cases", d: "better cold seal, DFM review" },
      { a: "Vacuum switch interlock in the harness", d: "poka-yoke" },
      { a: "Spare part: cup set and ejector cartridge", d: "dock stock" },
      { a: "Verify: 1000 picks, zero leak alarms", d: "then close the FRACAS item" }
    ],
    verify: ["Vacuum holds set pressure for 30 s", "Leak check on all 4 cups", "Gate PASS", "Engineer note saved and ECN drafted"],
    lever: "friction"
  },
  scanner_false_stop: {
    label: "Scanner false stop", subsystem: "Perception: safety scanner", severity: "FMEA S5, nuisance stop",
    downtime: "about 8 min to repair, est. 30 min/yr after the change",
    root: "Scanner trips on dust, wrap film or a reflective sticker near the mast base.",
    checks: ["Read the scanner stop log: where is the trip zone?", "Inspect the window and the floor for film or dust", "Check the safety zone shadow during Lift", "Check the stop rate per hour in the Pareto"],
    theory: [
      { t: "FMEA", w: "Nuisance stops cut OEE and hide real trips." },
      { t: "TOC", w: "The picker is the bottleneck; each false stop loses takt." },
      { t: "ISO 3691-4", w: "Do not widen the zone past the safe stop distance." }
    ],
    repair: [
      { a: "Clean the scanner window and floor", d: "remove film and dust" },
      { a: "Trim the zone shadow at the mast base", d: "keep the safe stop distance" },
      { a: "Lower lift speed 0.50 to 0.40 m/s", d: "cuts overlap trips" },
      { a: "Run 20 picks and check the stop log", d: "zero false stops" }
    ],
    longTerm: [
      { a: "Scanner guard hood on the mast base", d: "blocks film and dust, DFM review" },
      { a: "Retune safety zone with a stop-distance test", d: "document the new zone" },
      { a: "Spare part: scanner window kit", d: "dock stock" },
      { a: "Verify: 500 picks, zero false stops", d: "then close the FRACAS item" }
    ],
    verify: ["Stop distance test passes after zoning", "Gate PASS", "Zero false stops in 20 picks", "Engineer note saved"],
    lever: "lift"
  },
  throughput_miss: {
    label: "Throughput miss", subsystem: "Cycle: pick path and takt", severity: "FMEA S4, takt loss",
    downtime: "no stop, about 40 min to tune, est. 2% picks/h gain",
    root: "Cycle time is above takt. Lift speed and travel share set the pace.",
    checks: ["Compare cycle time with takt", "Read picks/h on the gate", "Split cycle: travel, scan, clamp, lift, place, return", "Find the bottleneck leg (TOC)"],
    theory: [
      { t: "TOC", w: "Improve the bottleneck leg first; other gains do not raise output." },
      { t: "Little's law", w: "WIP = arrival rate x cycle time." },
      { t: "OEE", w: "Speed loss and stop loss multiply into output." }
    ],
    repair: [
      { a: "Raise lift speed within the gate limit", d: "more picks/h" },
      { a: "Trim travel speed and turn time", d: "shorter cycle" },
      { a: "Check picks/h and gate", d: "PASS before release" }
    ],
    longTerm: [
      { a: "Rack layout: move the top movers closer", d: "less travel, layout study" },
      { a: "Buffer conveyor at the pallet station", d: "hide place-time variation" },
      { a: "Verify: 1 week picks/h at or above takt", d: "then close the FRACAS item" }
    ],
    verify: ["Picks/h at or above target", "Gate PASS", "Cycle time below takt", "Engineer note saved"],
    lever: "lift"
  }
};

/* Browser simulation only. Bind a saved observation to one halt and input set. */
function repairKey(h, g) {
  if (!h || !g || !h.unit || !h.mode || !Number.isFinite(Date.parse(h.ts)) ||
      !(Date.parse(g.ts) >= Date.parse(h.ts)) || g.haltTs !== h.ts ||
      g.unit !== h.unit || g.mode !== h.mode || g.pass !== true) return null;
  const {payload, clamp, friction, lift} = g;
  if (![payload, clamp, friction, lift].every(Number.isFinite) ||
      payload < 5 || payload > 60 || clamp < 400 || clamp > 2400 ||
      friction < .1 || friction > .8 || lift < .1 || lift > 1.5 ||
      2 * friction * clamp / (payload * 9.81) < 1.5) return null;
  return JSON.stringify([h.unit,h.mode,h.ts,payload,clamp,friction,lift]);
}
function verifiedRepair(h, g, notes) {
  const key = repairKey(h,g);
  return key && Array.isArray(notes) && notes.find(n => n && n.repairKey === key &&
    n.unit === h.unit && n.mode === h.mode && n.gate === "PASS" &&
    Date.parse(n.ts) >= Date.parse(h.ts) && typeof n.note === "string" && n.note.trim().length >= 12);
}
