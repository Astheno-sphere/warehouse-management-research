"use strict";
/* Production scenario engine for the merged loop: Grab case picking and Sort pallet handling.
   Each scenario carries diagnosis, evidence checks, cited theory, repair now, long-term
   assembly fix and verification. Loaded by console.html, telemetry.html and index.html
   after console-data.js, so every page reads the same state.
   Labelled synthetic demonstration. No production telemetry, FRACAS or ECN system is connected. */

const SCENARIO_MODES = {
  peak_surge: {
    label: "Peak surge", family: "Grab", unit: "CP-007",
    subsystem: "System: order flow and picker takt", severity: "OEE loss, no stop",
    downtime: "no stop, about 45 min to rebalance, est. 6% picks/h recovery",
    order: "Open the second Grab lane and pre-stage pallets. Protect takt before raising speed.",
    lever: "lift", leverLabel: "Lift speed",
    effect: null,
    root: "Promo volume doubles arrivals. Pick rate stays flat, so the queue in front of the picker grows and takt is missed.",
    checks: [
      "Compare arriving cases/h with completed picks/h on the console",
      "Read queue length at the pick face for the last 15 min",
      "Split the cycle: travel, scan, clamp, lift, place, return",
      "Check Sort lane load: pallet supply is the second bottleneck?"
    ],
    theory: [
      { t: "TOC", w: "Improve the bottleneck leg first. Extra speed on a non-bottleneck leg adds no output." },
      { t: "Takt", w: "Takt time is available time divided by customer demand. Cycle time must stay below it." },
      { t: "Little's law", w: "WIP = arrival rate x flow time. Doubling arrivals doubles the queue if flow time holds." },
      { t: "OEE", w: "Performance and availability losses multiply. A queue hides both." }
    ],
    repair: [
      { a: "Open the second Grab lane for peak hours", d: "spreads arrivals over two pickers" },
      { a: "Pre-stage the top 20 SKUs at the pick face", d: "cuts travel share of the cycle" },
      { a: "Run the gate at the higher lift speed", d: "PASS before any speed change" },
      { a: "Watch completed picks/h against arrival rate for 30 min", d: "queue must shrink" }
    ],
    longTerm: [
      { a: "Fleet sizing model tied to forecast peak volume", d: "capacity plan, not overtime" },
      { a: "Sort Double lane (about 600 pallets/h) at peak", d: "line balance review" },
      { a: "Buffer conveyor between pick face and pallet station", d: "absorbs arrival peaks" },
      { a: "Verify: one full promo week at or above takt", d: "then close the order" }
    ],
    verify: ["Completed picks/h at or above arrival rate", "Queue length below 10 cases for 30 min", "Gate PASS at the chosen lift speed", "Engineer note saved and ECN drafted"],
    kpi: { picks: 218, sort: 312, oee: 75 }
  },
  frozen_condensation: {
    label: "Frozen condensation", family: "Grab", unit: "CP-007",
    subsystem: "End effector and optics: cold chain zone", severity: "FMEA S8, load risk",
    downtime: "about 30 min to recover, est. 14 min/yr after the change",
    order: "Dry the pads and window, raise clamp to 1500 N, derate lift. Long term: heated optics and a frozen pad compound.",
    lever: "clamp", leverLabel: "Clamp force",
    effect: { friction: 15 },
    root: "Cold cases carry frost and condensation. Pad friction falls, the clamp margin drops below the limit, and the scanner window fogs.",
    checks: [
      "Read the clamp trace at Lift: does the case slip below 1050 N?",
      "Check pad faces and scanner window for frost or water",
      "Check the frozen zone temperature and door dwell time",
      "Pull test a 30 kg frozen case at 1.5x payload",
      "Check the gate: 2 x friction x clamp / (mass x g) must be at least 1.5"
    ],
    theory: [
      { t: "Tribology", w: "Friction falls with a water film between pad and carton. The grip margin falls with it." },
      { t: "Reliability", w: "Condensation on cold surfaces is certain above the dew point. Design for it, do not inspect for it." },
      { t: "FMEA", w: "Severity 8 on a frozen case drop. Detect with clamp and vacuum traces." },
      { t: "Poka-yoke", w: "An interlock blocks Lift when clamp force or pad temperature is out of band." }
    ],
    repair: [
      { a: "Wipe pads and scanner window dry", d: "restore friction on the contact face" },
      { a: "Raise clamp 1200 to 1500 N", d: "SF above 1.5 with wet pads (0.15)" },
      { a: "Derate lift 0.50 to 0.35 m/s", d: "less inertial slip on a wet case" },
      { a: "Run the gate check and pull test", d: "PASS before restart" }
    ],
    longTerm: [
      { a: "Pad material: nitrile to frozen-grade silicone 50 Shore A", d: "assembly station change, DFM review" },
      { a: "Heated scanner window and heated pad backing", d: "keeps surfaces above dew point" },
      { a: "Frozen seal kit: IP65 cups and stainless fasteners", d: "spare part at dock stock" },
      { a: "Zone interlock: door open too long blocks frozen picks", d: "poka-yoke in the harness" }
    ],
    verify: ["Gate PASS at 30 kg with wet-pad friction 0.15", "Pull test at 1.5x payload on a frosted case", "Scanner window stays clear for 100 frozen picks", "Engineer note saved and ECN drafted"],
    kpi: { picks: 205, sort: 312, oee: 72 }
  },
  case_crush: {
    label: "Case crush", family: "Grab", unit: "CP-007",
    subsystem: "End effector: clamp pads and case strength", severity: "FMEA S7, product damage",
    downtime: "about 20 min to repair, est. 8 min/yr after the change",
    order: "Reduce clamp force, add fork support under weak cartons, and feedback the carton spec to the supplier.",
    lever: "clamp", leverLabel: "Clamp force",
    effect: { clamp: 900 },
    root: "Clamp force is set for the heaviest case. A weak or wet carton collapses at the edge before the case is lifted.",
    checks: [
      "Inspect the crushed corner: clamp edge or fork edge?",
      "Read clamp force and case mass for the crushed pick",
      "Check carton board grade and stack height for that SKU",
      "Pull test a sample of the weak SKU at the gate clamp force",
      "Compare crush rate per SKU in the event log"
    ],
    theory: [
      { t: "Tribology", w: "Grip needs friction x force. Above the carton crush limit, more force cuts grip because the edge folds." },
      { t: "FMEA", w: "Severity 7 on product damage. The clamp limit gives warning before failure." },
      { t: "DFM", w: "A fork plate under the case carries load in compression, not in edge shear." },
      { t: "QFD", w: "Carton strength is a customer requirement that the gripper design must respect." }
    ],
    repair: [
      { a: "Lower clamp 1200 to 900 N", d: "edge load stays below carton crush limit" },
      { a: "Switch the pick to fork-under support", d: "load goes through the base, not the corner" },
      { a: "Quarantine the damaged cartons", d: "stop the same defect reaching the pallet" },
      { a: "Gate check and pick test on the weak SKU", d: "PASS before restart" }
    ],
    longTerm: [
      { a: "Pressure-sensing pads with force profile per SKU", d: "assembly station change, DFM review" },
      { a: "Case-strength library keyed to the SKU barcode", d: "clamp setpoint follows the carton" },
      { a: "Fork plate primary, clamp secondary on weak cartons", d: "gripper variant, ECN" },
      { a: "Supplier feedback loop on carton grade", d: "quality gate in goods-in" }
    ],
    verify: ["Gate PASS at 30 kg with clamp 900 N on an intact carton", "Fork-under pick test on the weak SKU: no crush", "Clamp trace stays within the carton crush limit", "Engineer note saved and ECN drafted"],
    kpi: { picks: 224, sort: 312, oee: 79 }
  },
  pallet_reject: {
    label: "Pallet reject", family: "Sort", unit: "SR-001",
    subsystem: "Sort quality: vision grading and reject lane", severity: "FMEA S6, quality escape",
    downtime: "about 12 min, est. 1.5% reject rate after the change",
    order: "Send the pallet to the reject lane, grade the defect, and feedback the pallet pool supplier.",
    lever: null, leverLabel: "Sort vision grading",
    effect: null,
    root: "A broken board or blocked opening passes the sort decision. The 3D vision grade falls below the accept threshold only after placement starts.",
    checks: [
      "Read the vision grade and confidence for the rejected pallet",
      "Inspect the defect: broken board, missing block, or liquid residue?",
      "Check reject-lane diverter timing on the last 20 pallets",
      "Compare reject rate per pallet pool supplier in the Pareto"
    ],
    theory: [
      { t: "SPC", w: "Track reject rate per supplier and alert on a shift in the mean." },
      { t: "Quality gate", w: "A pallet with an open defect must fail before it reaches the stacker." },
      { t: "FMEA", w: "Severity 6 on a quality escape. Detection is the vision grade plus a diverter confirm." },
      { t: "Poka-yoke", w: "The diverter confirms the pallet is in the reject lane before the cycle closes." }
    ],
    repair: [
      { a: "Send the pallet to the reject lane", d: "stop the escape" },
      { a: "Clean the vision window and re-run the grade", d: "rule out a false reject" },
      { a: "Hold the supplier batch in goods-in", d: "stop more bad pallets" },
      { a: "Run 20 pallets and check the reject rate", d: "rate back under threshold" }
    ],
    longTerm: [
      { a: "Reject lane and pool standards in the line layout", d: "layout study" },
      { a: "Vision model retrain loop with labelled defect images", d: "quality engineering" },
      { a: "Supplier reject-rate contract metric", d: "commercial gate in the pallet pool agreement" },
      { a: "Verify: 1000 pallets, reject rate below 1.5%", d: "then close the FRACAS item" }
    ],
    verify: ["Vision grade matches manual grade on 20 pallets", "Diverter confirm signal present on every reject", "Reject rate below 1.5% over 100 pallets", "Engineer note saved and ECN drafted"],
    kpi: { picks: 232, sort: 243, oee: 74 }
  }
};
const SCENARIO_LIST = Object.keys(SCENARIO_MODES);
/* Merge into the shared console content map so the workbench, note, ECN and telemetry
   use one data set for injected halts and production scenarios. */
Object.assign(CONSOLE_MODES, SCENARIO_MODES);
