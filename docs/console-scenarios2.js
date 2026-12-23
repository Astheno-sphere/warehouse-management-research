"use strict";
/* Production scenario engine, part 2: scanner occlusion, battery swap, mixed pallet and
   fresh chain drift. Loaded after console-scenarios.js on index.html, console.html and
   telemetry.html so every page reads the same state.
   Labelled synthetic demonstration. No production telemetry, FRACAS or ECN system is connected. */

Object.assign(SCENARIO_MODES, {
  scanner_occlusion: {
    label: "Scanner occlusion", family: "Grab", unit: "CP-007",
    subsystem: "Perception: safety scanner window", severity: "FMEA S5, nuisance stop",
    downtime: "about 8 min to repair, est. 30 min/yr after the change",
    order: "Clean the optics, slow the unit near people, and keep the safety stop distance. Long term: dual scanner geometry and occlusion detection.",
    lever: "lift", leverLabel: "Lift speed",
    effect: { lift: 40 },
    root: "Shrink-wrap glare or a hanging film blocks part of the scan field. The scanner sees a false obstacle and stops the unit.",
    checks: [
      "Read the scanner stop log: which zone and which beam?",
      "Inspect the window and the aisle for film, dust or a hanging wrap",
      "Check the stop rate per hour in the Pareto",
      "Measure the safety stop distance against the zone map"
    ],
    theory: [
      { t: "ISO 3691-4", w: "The protective zone must match the measured stop distance. Do not widen the zone to hide false stops." },
      { t: "Poka-yoke", w: "Occlusion detection separates a blocked window from a real obstacle." },
      { t: "TOC", w: "The picker is the bottleneck. Each false stop loses takt." },
      { t: "FMEA", w: "Nuisance stops cut OEE and train operators to ignore real trips." }
    ],
    repair: [
      { a: "Clean the scanner window and the aisle", d: "remove film and dust" },
      { a: "Lower lift speed 0.50 to 0.40 m/s", d: "cuts overlap trips near people" },
      { a: "Trim the zone shadow at the mast base", d: "keep the safe stop distance" },
      { a: "Run 20 picks and check the stop log", d: "zero false stops" }
    ],
    longTerm: [
      { a: "Dual scanner geometry on the mast base", d: "a film on one lens does not blind the unit" },
      { a: "Occlusion detection in the safety controller", d: "poka-yoke, firmware ECN" },
      { a: "Scanner guard hood on the mast base", d: "blocks wrap and dust, DFM review" },
      { a: "Verify: 500 picks, zero false stops", d: "then close the FRACAS item" }
    ],
    verify: ["Stop distance test passes after zoning", "Zero false stops in 20 picks", "Gate PASS at the lower lift speed", "Engineer note saved and ECN drafted"],
    kpi: { picks: 226, sort: 312, oee: 78 }
  },
  battery_swap: {
    label: "Battery swap", family: "Grab", unit: "CP-007",
    subsystem: "Energy: battery and charge window", severity: "FMEA S4, mission pause",
    downtime: "about 15 min to swap, est. 6 min/shift after the change",
    order: "Swap the battery in a takt gap and plan the charge window. Long term: opportunity charging and a drawer standard.",
    lever: null, leverLabel: "Energy and mission plan",
    effect: null,
    root: "Battery state reaches the 20% pause limit before the shift ends. The unit charges in place and the pick rate drops.",
    checks: [
      "Read runtime and battery drain per pick from the mission model",
      "Compare shift length with measured runtime at the current pace",
      "Check the charge history and the swap record for this unit",
      "Check ambient temperature at the charge dock: cold cuts capacity"
    ],
    theory: [
      { t: "OEE", w: "Availability loss from charging lowers OEE even when the picker is healthy." },
      { t: "SMED", w: "Swap time is changeover. Move it into a planned gap, not a live cycle." },
      { t: "Reliability", w: "Capacity fades with age and cold. Plan the window on the aged cell, not the new one." },
      { t: "Little's law", w: "A pause adds flow time to every case in the queue." }
    ],
    repair: [
      { a: "Swap the battery in the next takt gap", d: "unit back to full state of charge" },
      { a: "Set the charge window to the low-arrival gap", d: "no picks lost at peak" },
      { a: "Check the drawer contact and lock", d: "no heat or intermittent contact" },
      { a: "Confirm the mission resumes at nominal pace", d: "runtime above 6 h" }
    ],
    longTerm: [
      { a: "Opportunity charging at the pick face", d: "top up between cycles" },
      { a: "Standard battery drawer across the Grab fleet", d: "assembly standard, ECN" },
      { a: "Runtime model in the dispatch plan", d: "assign units by shift energy" },
      { a: "Verify: one week, zero charge pauses at peak", d: "then close the FRACAS item" }
    ],
    verify: ["Runtime at or above 6 h at current pace", "Swap completed inside one takt gap", "Mission resumes at nominal picks/h", "Engineer note saved and ECN drafted"],
    kpi: { picks: 214, sort: 312, oee: 76 }
  },
  mixed_pallet: {
    label: "Mixed pallet", family: "Sort", unit: "SR-001",
    subsystem: "Sort: pallet type lanes and classification", severity: "FMEA S5, lane jam",
    downtime: "about 18 min to clear, est. 2% sort rate after the change",
    order: "Route EUR, CHEP and disposable pallets to type lanes. Retrain the type classifier and freeze the lane assignment.",
    lever: null, leverLabel: "Sort type lanes",
    effect: null,
    root: "EUR, CHEP and disposable pallets arrive in one stream. A disposable pallet enters the CHEP stack and the lane jams.",
    checks: [
      "Read the classifier output for the jammed pallet: type and confidence",
      "Count pallets by type in the arriving stream for 10 min",
      "Inspect the lane guide and stacker pocket for the jam",
      "Check the type-to-lane rule table against the current pool mix"
    ],
    theory: [
      { t: "Axiomatic design", w: "One lane must serve one pallet type. Mixed types couple the design and break the independence of the lane." },
      { t: "Classification", w: "Low confidence in the type decision must route to a hold lane, not a guess." },
      { t: "FMEA", w: "Severity 5 on a lane jam. Detection is the type confidence plus the lane entry check." },
      { t: "Poka-yoke", w: "A pocket gauge blocks a wrong-type pallet before the stacker." }
    ],
    repair: [
      { a: "Clear the jam and release the stacker pocket", d: "lane back in service" },
      { a: "Route pallets by type: EUR, CHEP, disposable", d: "one lane per type" },
      { a: "Set a hold lane for low-confidence types", d: "manual check before the stacker" },
      { a: "Run 20 mixed pallets and check lane entry", d: "zero wrong-type entries" }
    ],
    longTerm: [
      { a: "Dedicated type lanes in the line layout", d: "layout study" },
      { a: "Vision model retrain loop with a type library", d: "quality engineering" },
      { a: "Pocket gauge per type at lane entry", d: "poka-yoke, assembly change" },
      { a: "Verify: 1000 mixed pallets, zero type jams", d: "then close the FRACAS item" }
    ],
    verify: ["Type classifier above threshold on 20 pallets per type", "Hold lane catches every low-confidence type", "Zero wrong-type lane entries in 100 pallets", "Engineer note saved and ECN drafted"],
    kpi: { picks: 232, sort: 286, oee: 77 }
  },
  fresh_chain_drift: {
    label: "Fresh chain drift", family: "Grab", unit: "CP-007",
    subsystem: "Fresh zone: temperature envelope and reroute", severity: "FMEA S8, cold chain breach",
    downtime: "no stop, about 25 min to recover, est. 1 breach/yr after the change",
    order: "Reroute frozen and chilled picks to the healthy zone and raise the zone alarm. Long term: thermal telemetry in the envelope and a zone interlock.",
    lever: null, leverLabel: "Zone envelope and interlock",
    effect: null,
    root: "Chilled zone temperature drifts above the envelope. Dwell time and travel time both rise, and product quality is at risk.",
    checks: [
      "Read zone temperature and door-open dwell time for the last hour",
      "Check the door seal, curtain and evaporator defrost cycle",
      "Compare case temperature at place with the envelope limit",
      "Check which SKUs waited longest in the zone"
    ],
    theory: [
      { t: "SPC", w: "Track zone temperature against the envelope and alert on a trend before the limit." },
      { t: "Reliability", w: "Seal wear and ice build-up raise heat leak. Inspect on a fixed interval." },
      { t: "FMEA", w: "Severity 8 on a cold chain breach. Detection is continuous thermal telemetry." },
      { t: "Poka-yoke", w: "The zone interlock blocks fresh picks when temperature is out of the envelope." }
    ],
    repair: [
      { a: "Reroute chilled and frozen picks to the healthy zone", d: "protect product now" },
      { a: "Raise the zone alarm and log the excursion", d: "start the cold chain record" },
      { a: "Close the door, check the curtain and seal", d: "stop the heat leak" },
      { a: "Run one defrost cycle and recheck temperature", d: "back inside the envelope before resume" }
    ],
    longTerm: [
      { a: "Thermal sensor per zone in the telemetry envelope", d: "collector mapping and alarm limit" },
      { a: "Zone interlock: no fresh pick above the limit", d: "poka-yoke in the controller" },
      { a: "Insulated curtain and door seal kit", d: "assembly change, DFM review" },
      { a: "Verify: 30 days inside the envelope", d: "then close the FRACAS item" }
    ],
    verify: ["Zone temperature inside the envelope for 1 h", "Chilled picks routed to the healthy zone", "Excursion logged with start and end time", "Engineer note saved and ECN drafted"],
    kpi: { picks: 218, sort: 312, oee: 78 }
  }
});
Object.assign(CONSOLE_MODES, SCENARIO_MODES);
/* The first scenario file creates the stable array used by every surface. Refresh it
   after part 2 extends the registry so all eight hypotheses render everywhere. */
SCENARIO_LIST.splice(0, SCENARIO_LIST.length, ...Object.keys(SCENARIO_MODES));
