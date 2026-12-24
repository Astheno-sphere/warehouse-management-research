"use strict";
/* CEO/technical review surface. It never upgrades simulated or assumed values to measured. */
const scienceUI = { view: "executive", mode: "peak_surge", showAssumptions: true };
let scienceChannel = null;

function scienceEsc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function scienceRead(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (_) { return fallback; }
}
function scienceActiveMode() {
  const halt = scienceRead("warehouse_halt", null);
  if (halt && halt.mode && SCIENCE_METHODS[halt.mode]) return halt.mode;
  return SCIENCE_METHODS[scienceUI.mode] ? scienceUI.mode : "peak_surge";
}
function scienceBadge(label, cls) {
  return '<span class="science-badge ' + (cls || label.toLowerCase()) + '">' + scienceEsc(label) + '</span>';
}
function scienceLinks(keys) {
  return (keys || []).map(function (key) {
    const source = SCIENCE_SOURCES[key];
    if (!source) return "";
    return '<li><a href="' + scienceEsc(source.url) + '">' + scienceEsc(source.label) + '</a><span>' + scienceEsc(source.note) + '</span></li>';
  }).join("");
}
function scienceList(items) {
  return (items || []).map(function (item) { return "<li>" + scienceEsc(item) + "</li>"; }).join("");
}
function scienceActions(items) {
  return (items || []).map(function (item) {
    return "<li><b>" + scienceEsc(item.a) + "</b><span>" + scienceEsc(item.d) + "</span></li>";
  }).join("");
}
function scienceTarget(scenario) {
  if (!scenario || !scenario.kpi) return "No browser target";
  return "picks " + scenario.kpi.picks + "/h · sort " + scenario.kpi.sort + "/h · OEE " + scenario.kpi.oee + "%";
}
function scienceGate() {
  const gate = scienceRead("warehouse_gate", null);
  if (!gate) return { text: "not run", cls: "assumed" };
  return { text: (gate.pass ? "PASS" : "FAIL") + " · grip SF " + gate.sf, cls: gate.pass ? "calculated" : "proposed" };
}
function scienceRenderSummary(mode, method, scenario) {
  const gate = scienceGate();
  const ledger = document.getElementById("scienceLedger");
  if (ledger) {
    ledger.innerHTML =
      '<div>' + scienceBadge("REPORTED", "reported") + '<b>Product boundary</b><span>Only public Grab/Sort facts; no proprietary geometry.</span></div>' +
      '<div>' + scienceBadge("CALCULATED", "calculated") + '<b>Current gate</b><span>' + scienceEsc(gate.text) + '</span></div>' +
      '<div>' + scienceBadge("SIMULATED", "simulated") + '<b>Browser behaviour</b><span>Shared state, halt, diagnosis, note, gate and release.</span></div>' +
      '<div>' + scienceBadge("ASSUMED", "assumed") + '<b>Scenario target</b><span>' + scienceEsc(scienceTarget(scenario)) + '</span></div>' +
      '<div>' + scienceBadge("PROPOSED", "proposed") + '<b>Change</b><span>' + scienceEsc(scenario.order || "Engineering review required") + '</span></div>';
  }
  const question = document.getElementById("scienceQuestion");
  if (question) question.textContent = method.question;
  const readiness = document.getElementById("scienceReadiness");
  if (readiness) readiness.textContent = method.readiness;
}
function scienceRenderView(mode, method, scenario) {
  const body = document.getElementById("scienceBody");
  if (!body) return;
  if (scienceUI.view === "executive") {
    body.innerHTML =
      '<article><h3>Operational exposure</h3><p>' + scienceEsc(scenario.root) + '</p><h4>Decision</h4><p>' + scienceEsc(method.decision) + '</p></article>' +
      '<article><h3>Business and product signal</h3><p>' + scienceEsc(scenario.subsystem) + '</p><h4>Browser target</h4><p>' + scienceBadge("ASSUMED", "assumed") + " " + scienceEsc(scienceTarget(scenario)) + '</p></article>' +
      '<article><h3>Next evidence</h3><p>' + scienceEsc(method.nextTest) + '</p><h4>Release boundary</h4><p>Human review, post-halt gate and a saved engineering note remain mandatory.</p></article>';
  } else if (scienceUI.view === "reliability") {
    body.innerHTML =
      '<article><h3>Detection inputs</h3><ul>' + scienceList(method.inputs) + '</ul></article>' +
      '<article><h3>Repair hypothesis</h3><ol class="science-actions">' + scienceActions(scenario.repair) + '</ol></article>' +
      '<article><h3>Verification before release</h3><ul>' + scienceList(scenario.verify) + '</ul></article>';
  } else {
    const assumptions = scienceUI.showAssumptions
      ? '<article><h3>Explicit assumptions</h3><ul>' + scienceList(method.assumptions) + '</ul></article>'
      : "";
    body.innerHTML =
      '<article><h3>Screening model</h3><p class="science-equation">' + scienceEsc(method.equation) + '</p><p>This is a model-selection aid, not a certified calculation.</p></article>' +
      '<article><h3>Required measurements</h3><ul>' + scienceList(method.inputs) + '</ul></article>' +
      assumptions +
      '<article><h3>References and boundaries</h3><ul class="science-sources">' + scienceLinks(method.references) + '</ul></article>';
  }
}
function scienceRenderComparison() {
  const body = document.getElementById("scienceComparisonBody");
  if (!body) return;
  body.innerHTML = SCENARIO_LIST.map(function (mode) {
    const d = SCENARIO_MODES[mode], m = scienceMethod(mode);
    return '<tr data-science-row="' + scienceEsc(mode) + '">' +
      '<td><button type="button" data-science-select="' + scienceEsc(mode) + '">' + scienceEsc(d.label) + '</button><span>' + scienceEsc(d.family) + " · " + scienceEsc(d.unit) + '</span></td>' +
      '<td>' + scienceBadge("SIMULATED", "simulated") + '</td>' +
      '<td>' + scienceEsc(m.readiness) + '</td>' +
      '<td>' + scienceEsc(m.nextTest) + '</td></tr>';
  }).join("");
  body.querySelectorAll("[data-science-select]").forEach(function (button) {
    button.addEventListener("click", function () {
      scienceUI.mode = button.dataset.scienceSelect;
      scienceRender();
    });
  });
}
function scienceRender() {
  const mode = scienceActiveMode();
  scienceUI.mode = mode;
  const scenario = SCENARIO_MODES[mode];
  const method = scienceMethod(mode);
  const title = document.getElementById("scienceScenario");
  if (title) title.textContent = scenario.label + " · " + scenario.family + " · " + (scenario.unit || "study unit");
  document.querySelectorAll("[data-science-view]").forEach(function (button) {
    button.classList.toggle("active", button.dataset.scienceView === scienceUI.view);
    button.setAttribute("aria-pressed", button.dataset.scienceView === scienceUI.view ? "true" : "false");
  });
  const toggle = document.getElementById("scienceAssumptions");
  if (toggle) toggle.checked = scienceUI.showAssumptions;
  scienceRenderSummary(mode, method, scenario);
  scienceRenderView(mode, method, scenario);
  document.querySelectorAll("[data-science-row]").forEach(function (row) {
    row.classList.toggle("active", row.dataset.scienceRow === mode);
  });
}
function scienceInit() {
  document.querySelectorAll("[data-science-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      scienceUI.view = button.dataset.scienceView;
      scienceRender();
    });
  });
  const assumptions = document.getElementById("scienceAssumptions");
  if (assumptions) assumptions.addEventListener("change", function () {
    scienceUI.showAssumptions = assumptions.checked;
    scienceRender();
  });
  const run = document.getElementById("scienceRun");
  if (run) run.addEventListener("click", function () {
    const mode = scienceUI.mode;
    if (typeof setHalt === "function" && SCENARIO_MODES[mode]) setHalt(mode, SCENARIO_MODES[mode].unit);
    scienceRender();
  });
  document.addEventListener("click", function (event) {
    const scenarioButton = event.target.closest && event.target.closest("[data-scenario]");
    if (scenarioButton && scenarioButton.dataset.scenario) {
      scienceUI.mode = scenarioButton.dataset.scenario;
      setTimeout(scienceRender, 0);
    }
  });
  window.addEventListener("storage", function (event) {
    if (!event.key || ["warehouse_halt", "warehouse_gate", "warehouse_fracas", "warehouse_bus"].includes(event.key)) scienceRender();
  });
  if (typeof BroadcastChannel === "function") {
    try {
      scienceChannel = new BroadcastChannel("warehouse_bus");
      scienceChannel.onmessage = scienceRender;
    } catch (_) { scienceChannel = null; }
  }
  scienceRenderComparison();
  scienceRender();
}
scienceInit();
