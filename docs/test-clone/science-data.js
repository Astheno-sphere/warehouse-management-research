"use strict";
/*
Scientific review layer for the public Solwr-centred study.
Status vocabulary is intentionally strict:
- REPORTED: public Solwr product statement, linked to the source.
- CALCULATED: deterministic equation evaluated in this browser.
- SIMULATED: output from the labelled browser model.
- ASSUMED: an explicit scenario input that must be replaced by measured data.
- PROPOSED: an engineering action awaiting verification and approval.
No production telemetry, released work instruction or safety validation is represented.
*/
const SCIENCE_STATUS = ["REPORTED", "CALCULATED", "SIMULATED", "ASSUMED", "PROPOSED"];

const SCIENCE_SOURCES = {
  grab: {
    label: "Solwr Grab product page",
    url: "https://www.solwr-robotics.com/products/grab",
    note: "Public product facts: cases up to 30 kg, wireless charging, existing-infrastructure positioning."
  },
  sort: {
    label: "Solwr Sort product page",
    url: "https://www.solwr-robotics.com/products/sort",
    note: "Public product facts: pallet type and quality sorting, 3D vision, 300-600 pallets/h."
  },
  little: {
    label: "Little (1961), Operations Research",
    url: "https://doi.org/10.1287/opre.9.3.383",
    note: "Queue relation L = lambda W under stable long-run conditions."
  },
  iso3691: {
    label: "ISO 3691-4:2023",
    url: "https://www.iso.org/standard/83545.html",
    note: "Safety requirements and verification for driverless industrial trucks and systems."
  },
  iso22400: {
    label: "ISO 22400-2",
    url: "https://www.iso.org/standard/87563.html",
    note: "Manufacturing-operations KPI definitions. The public page is a reference, not a claim of compliance."
  },
  astmD642: {
    label: "ASTM D642-25",
    url: "https://store.astm.org/standards/d642",
    note: "Compression resistance test method for shipping containers and components."
  }
};

const SCIENCE_METHODS = {
  peak_surge: {
    question: "Can completed picks keep pace with arrivals without hiding a queue or violating the mechanical gate?",
    equation: "takt = available time / demand;  L = lambda x W",
    decision: "Add capacity or rebalance work only after the constrained cycle phase and arrival profile are measured.",
    inputs: ["case arrivals/h by 5-minute bin", "completed picks/h", "phase time distribution", "availability", "queue length"],
    assumptions: ["The browser arrival surge is a scenario, not a Solwr trace.", "The displayed KPI change is a target for comparison, not a forecast.", "Little's law requires a stable observation window."],
    nextTest: "Replay one anonymised shift trace; compare arrival rate, cycle distribution and queue length before changing speed.",
    references: ["little", "iso22400", "grab"],
    readiness: "instrument first"
  },
  frozen_condensation: {
    question: "Does the end effector retain the case when surface friction falls and condensation affects optics?",
    equation: "SF_grip = 2 mu N / (m g); condensation risk when surface temperature <= dew point",
    decision: "Block lift when measured grip margin or optical health is outside the validated envelope.",
    inputs: ["pad-carton friction by temperature/humidity", "clamp force trace", "case mass", "surface/dew-point temperature", "vacuum trace"],
    assumptions: ["mu = 0.15 is a deliberately adverse study input.", "A 1.5 screening margin is not a released safety requirement.", "Pad material, heating and force changes require test validation."],
    nextTest: "Instrument a representative cold-case rig; run wet/dry pull tests across mass, temperature and carton condition.",
    references: ["grab", "iso3691"],
    readiness: "rig validation required"
  },
  case_crush: {
    question: "Can the gripper hold the case without exceeding the carton compression envelope?",
    equation: "grip demand <= friction capacity AND local pad pressure <= validated carton limit",
    decision: "Use SKU-specific force limits only after compression and grip tests establish both boundaries.",
    inputs: ["carton compression curve", "pad contact area", "case mass", "moisture/temperature", "clamp force and deformation"],
    assumptions: ["900 N is a browser study setting, not a universal carton limit.", "Carton strength varies by board, geometry, moisture and contents.", "Fork support is a proposed architecture choice."],
    nextTest: "Run ASTM D642-aligned compression tests and paired grip tests on representative SKUs; build a safe operating envelope.",
    references: ["astmD642", "grab"],
    readiness: "material data required"
  },
  pallet_reject: {
    question: "Does vision classification reject damaged or wrong pallets before the routing decision becomes irreversible?",
    equation: "precision = TP/(TP+FP); recall = TP/(TP+FN); reject rate = rejects / inspected",
    decision: "Choose thresholds from the cost of a quality escape versus a false reject, then verify the diverter handshake.",
    inputs: ["labelled pallet images/point clouds", "manual grade", "confidence", "diverter confirmation", "supplier/batch"],
    assumptions: ["The displayed reject-rate threshold is a study target.", "No Solwr model outputs or customer defect images are used.", "A hold lane is a proposed control, not a known plant layout."],
    nextTest: "Build an anonymised confusion matrix by defect class and supplier; replay diverter timing with confirmed ground truth.",
    references: ["sort", "iso22400"],
    readiness: "labelled dataset required"
  },
  scanner_occlusion: {
    question: "Can the system distinguish a real obstacle from degraded scanner visibility without weakening the protective field?",
    equation: "protective distance >= reaction distance + braking distance + verified margin",
    decision: "Keep the safety function conservative; diagnose visibility separately and validate the full stop test.",
    inputs: ["zone/beam event", "vehicle speed", "reaction latency", "measured braking distance", "visibility/contamination indicator"],
    assumptions: ["The browser stop is synthetic.", "No safety-PLC logic or protective-field setting is represented.", "Any hardware or zoning change requires formal risk assessment."],
    nextTest: "Measure stopping distance across load, floor and speed; test occlusion detection without modifying the validated protective field.",
    references: ["iso3691"],
    readiness: "safety validation required"
  },
  battery_swap: {
    question: "Does usable battery energy cover the mission with reserve while charging avoids the operational bottleneck?",
    equation: "runtime = E_usable / P_average;  mission energy = sum(P_phase x t_phase) / efficiency",
    decision: "Schedule charging from measured mission energy and aged-cell capacity, not nominal pack capacity.",
    inputs: ["pack current/voltage", "SOC and SOH", "phase duration", "ambient temperature", "charge availability", "arrival profile"],
    assumptions: ["The browser drain model is synthetic.", "Swap and charge times are placeholders.", "Solwr reports wireless charging; a battery-swap workflow is only a comparative hypothesis."],
    nextTest: "Replay one shift of power and mission data; fit energy per pick and reserve policy before selecting a charging strategy.",
    references: ["grab", "iso22400"],
    readiness: "energy trace required"
  },
  mixed_pallet: {
    question: "Does type classification route every pallet to a compatible lane, with uncertain cases held safely?",
    equation: "type accuracy and confidence by class; lane blocking probability from arrival mix and service time",
    decision: "Separate type confidence from quality grade and route low-confidence decisions to a controlled exception path.",
    inputs: ["ground-truth pallet type", "confidence", "lane command", "lane confirmation", "service time", "arrival mix"],
    assumptions: ["The named pallet types are illustrative.", "No customer lane assignment is known.", "The displayed jam frequency and recovery time are not measured."],
    nextTest: "Replay a labelled mixed-pallet stream; verify classification, route confirmation and queue behaviour by lane.",
    references: ["sort", "little"],
    readiness: "ground truth required"
  },
  fresh_chain_drift: {
    question: "Can the operation detect a thermal excursion early enough to protect product and reroute work?",
    equation: "thermal exposure = integral(max(0, T(t)-T_limit) dt); dwell = exit time - entry time",
    decision: "Use product-specific limits and measured exposure; do not infer product condition from room temperature alone.",
    inputs: ["zone temperature", "case/core temperature where required", "door state", "dwell time", "SKU limit", "route decision"],
    assumptions: ["No product-specific cold-chain limit is encoded.", "The browser event is synthetic.", "Rerouting and interlock actions require customer HACCP/quality rules."],
    nextTest: "Join zone, door and mission traces; validate alerts with the customer's product-quality limits and escalation procedure.",
    references: ["grab", "iso22400"],
    readiness: "quality limits required"
  }
};

function scienceMethod(mode) {
  return SCIENCE_METHODS[mode] || {
    question: "What evidence separates the observed symptom from the proposed design change?",
    equation: "No released model for this seeded mode.",
    decision: "Collect the named signals, reproduce the failure, then verify the proposed action.",
    inputs: ["asset identity", "configuration", "timestamp", "signal quality", "failure label"],
    assumptions: ["Seeded failure mode for demonstration only."],
    nextTest: "Reproduce on a controlled rig and record the full evidence envelope.",
    references: [],
    readiness: "test definition required"
  };
}
