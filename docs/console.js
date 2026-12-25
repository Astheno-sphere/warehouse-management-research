"use strict";
/* Merged console state and shared event bus.
   Shared keys (same as docs/index.html bench and docs/telemetry.html):
     warehouse_halt   active halt object {mode, unit, ts, state}
     warehouse_gate   latest gate result {pass, sf, ts, payload, clamp, friction, lift}
     warehouse_bus    event list [{ts, type, mode, unit, detail}]
     warehouse_fracas engineer note records (browser demo FRACAS store)
   Labelled synthetic demo. No production system is connected. */
const $ = id => document.getElementById(id);
const KEY_BUS = "warehouse_bus", KEY_HALT = "warehouse_halt", KEY_FRACAS = "warehouse_fracas", KEY_GATE = "warehouse_gate";
const FLOW = ["HALT", "DIAGNOSED", "NOTE", "ECN", "GATE", "RELEASE"];
const state = { mode: null, preview: null, unit: "CP-007", haltedAt: null, noteSaved: false, ecnReady: false, released: false, gatePass: true };
let channel = null;
const esc = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isScenario = mode => typeof SCENARIO_MODES === "object" && !!SCENARIO_MODES[mode];

function readJson(key, dflt) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : dflt; } catch (_) { return dflt; } }
function writeJson(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) { } }
function nowIso() { return new Date().toISOString(); }
function hhmmss(iso) { const d = new Date(iso); return isNaN(d) ? "—" : d.toISOString().slice(11, 19); }
function bus() { const b = readJson(KEY_BUS, []); return Array.isArray(b) ? b.slice(-60) : []; }
function broadcast() { if (channel) { try { channel.postMessage({ type: "bus" }); } catch (_) { } } }
function busPush(type, detail) {
  const list = bus();
  list.push({ ts: nowIso(), type, mode: state.mode || "", unit: state.unit || "", detail: detail || "" });
  writeJson(KEY_BUS, list.slice(-60));
  broadcast();
  renderTimeline();
}
function stateMsg(text, cls) { const el = $("noteState"); if (!el) return; el.textContent = text; el.className = "small " + (cls || ""); }

/* ---------- design bench and gate ---------- */
function drawGrip(p,c,f,sf) {
  const limit=2*f*c/(1.5*9.81);
  const x=kg=>42+410*(kg-5)/55;
  const y=v=>150-30*Math.min(4,v);
  const points=Array.from({length:56},(_,i)=>x(i+5)+','+y(2*f*c/((i+5)*9.81))).join(' ');
  const ticks=[5,15,30,45,60].map(v=>'<text x="'+x(v)+'" y="174" text-anchor="middle">'+v+'</text>').join('');
  $('gripCurve').innerHTML=`<g font-size="13" fill="#c0d5e7">
    <text x="12" y="18">Static grip factor · capped at 4</text><text x="375" y="18">Payload kg</text>
    <rect x="42" y="105" width="410" height="45" fill="#452732"/>
    <path d="M42 30H452M42 150H452" stroke="#40526a"/>
    <path d="M42 105H452" stroke="#ffb585" stroke-dasharray="5 4"/>
    <text x="8" y="109">1.5</text><text x="18" y="34">4</text>${ticks}
    <polyline points="${points}" stroke="#6de5cd" stroke-width="3" fill="none"/>
    <path d="M${x(p)} 30V150" stroke="#cedaea"/><circle cx="${x(p)}" cy="${y(sf)}" r="5" fill="white"/></g>`;
  $('gripLimit').textContent='At SF 1.50 · '+limit.toFixed(1)+' kg theoretical grip limit · '+Math.ceil(1.5*p*9.81/(2*f))+' N required per side at '+p+' kg. Other load limits excluded.';
}
function calc(logGate) {
  const p = +$("payload").value, c = +$("clamp").value, f = +$("friction").value / 100, l = +$("lift").value / 100;
  $("vPayload").textContent = p; $("vClamp").textContent = c; $("vFriction").textContent = f.toFixed(2); $("vLift").textContent = l.toFixed(2);
  const sf = (2 * f * c) / (p * 9.81);
  drawGrip(p,c,f,sf);
  $("sf").textContent = sf.toFixed(2);
  const pass = sf >= 1.5;
  state.gatePass = pass;
  const meter = $("marginMeter");
  if (meter) { meter.max = Math.max(4, Math.ceil(sf)); meter.value = sf; }
  $("gate").textContent = pass ? "PASS" : "FAIL";
  $("gate").className = pass ? "ok" : "crit";
  $("picks").textContent = Math.round(180 + l * 104);
  const note = $("gateNote");
  if (note) {
    note.textContent = pass ? "Gate PASS: grip margin holds at SF " + sf.toFixed(2) + " (minimum 1.5)."
      : "Gate FAIL: SF " + sf.toFixed(2) + " is below 1.5. Raise clamp or friction, lower payload, and recheck. Lift speed is outside this static model.";
    note.className = "small " + (pass ? "ok" : "crit");
  }
  const gate = { unit: state.unit, haltTs: state.haltedAt, pass, sf: +sf.toFixed(2), ts: nowIso(), payload: p, clamp: c, friction: +f.toFixed(2), lift: +l.toFixed(2), mode: state.mode || "" };
  writeJson(KEY_GATE, gate);
  if (state.mode && !state.released) {
    state.noteSaved = !!verifiedRepair(readJson(KEY_HALT,null), gate, readJson(KEY_FRACAS,[]));
    if (!state.noteSaved) {
      state.ecnReady = false;
      $("ecnOut").hidden = true;
    }
  }
  broadcast();
  if (logGate) busPush(pass ? "GATE" : "GATE_FAIL", "clamp SF " + sf.toFixed(2));
  renderFlow();
  return pass;
}
/* Apply the operating condition of a scenario to the design sliders.
   The engineer must restore the gate before restart. */
function applyEffect(mode) {
  const d = CONSOLE_MODES[mode];
  if (!d || !d.effect) return;
  let changed = false;
  Object.keys(d.effect).forEach(id => {
    const el = $(id);
    if (el && el.value !== String(d.effect[id])) { el.value = d.effect[id]; changed = true; }
  });
  if (changed) calc(true);
}

/* ---------- halt, repair, release ---------- */
function setHalt(mode, unit) {
  if (!CONSOLE_MODES[mode]) return;
  if (readJson(KEY_HALT,null)) {
    $("scenarioOut").textContent="An existing hold must be reviewed before injecting another.";
    return;
  }
  const d = CONSOLE_MODES[mode];
  state.mode = mode; state.unit = unit || d.unit || "CP-007"; state.haltedAt = nowIso();
  state.released = false; state.noteSaved = false; state.ecnReady = false; state.preview = null;
  if ($("ecnOut")) $("ecnOut").hidden = true;
  if ($("noteState")) stateMsg("", "");
  writeJson(KEY_HALT, { mode: state.mode, unit: state.unit, ts: state.haltedAt, state: "HALTED" });
  window.captureStudy?.(readJson(KEY_HALT,null));
  applyEffect(mode);
  calc(false);
  renderAll();
  busPush(isScenario(mode) ? "SCENARIO" : "HALT", mode + " on " + state.unit + (isScenario(mode) ? " · " + d.family : ""));
  if (d.lever) highlight(d.lever, mode, true);
  if ($("scenarioOut")) $("scenarioOut").textContent = isScenario(mode) ? "Active hypothesis: " + d.label + " · proposed order: " + d.order : "";
}
function repair() {
  if (!state.mode || state.released) { stateMsg("No active halt to repair.", "warn"); return; }
  if (!state.gatePass) { stateMsg("Blocked: gate FAIL. Fix clamp, friction, payload or lift speed first.", "crit"); busPush("REPAIR_BLOCKED", "gate FAIL"); return; }
  const active = readJson(KEY_HALT,null);
  const proof = verifiedRepair(active, readJson(KEY_GATE,null), readJson(KEY_FRACAS,[]));
  if (!proof || proof.repairKey !== localRepairKey()) {
    state.noteSaved = false;
    renderFlow();
  }
  if (!state.noteSaved) { stateMsg("Blocked: save the engineer note to FRACAS before restart.", "warn"); busPush("REPAIR_BLOCKED", "engineer note missing"); return; }
  try { localStorage.removeItem(KEY_HALT); } catch (_) { stateMsg("Storage unavailable. Release blocked.", "crit"); return; }
  window.captureStudy?.(active,proof);
  state.released = true;
  busPush("REPAIR", state.mode + " on " + state.unit + " · note saved · gate PASS · human release");
  stateMsg("Released: " + state.unit + " restarted after note and gate check.", "ok");
  broadcast();
  renderAll();
}

/* ---------- rendering: banner, fleet, pareto, timeline, fracas ---------- */
function renderBanner() {
  const b = $("haltBanner"); if (!b) return;
  if (state.mode && !state.released) {
    b.className = "halt-banner halted";
    b.textContent = "SYSTEM HALT: " + state.mode + " on " + state.unit + " at " + hhmmss(state.haltedAt) + " — unit stopped, diagnosis ready, repair note required before restart";
  } else if (state.mode && state.released) {
    b.className = "halt-banner repaired";
    b.textContent = state.unit + " repaired and restarted · " + state.mode + " released on this browser · fleet running";
  } else {
    b.className = "halt-banner";
    b.textContent = "Fleet running · no halt · study units, synthetic snapshot";
  }
}
function renderFleet() {
  const active = state.mode && !state.released;
  const rows = [
    ["CP-007", 62, "WATCH", "vacuum_loss"],
    ["CP-014", 66, "WATCH", "throughput_miss"],
    ["CP-003", 83, "HEALTHY", "case_drop"],
    ["SR-001", 79, "HEALTHY", "pallet_reject"],
    ["SR-002", 88, "HEALTHY", "mixed_pallet"]
  ];
  if (active) {
    const row = rows.find(r => r[0] === state.unit);
    if (row) { row[1] = 41; row[2] = "HALTED"; row[3] = state.mode; }
    else rows.unshift([state.unit, 41, "HALTED", state.mode]);
  } else if (state.mode && state.released) {
    const row = rows.find(r => r[0] === state.unit);
    if (row) { row[1] = 68; row[2] = "WATCH"; row[3] = state.mode; }
  }
  $("fleetBody").innerHTML = rows.map(r => {
    const cls = r[2] === "HALTED" ? "crit" : r[2] === "WATCH" ? "warn" : "ok";
    return `<tr><td>${esc(r[0])}</td><td class="n">${r[1]}</td><td class="${cls}">${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`;
  }).join("");
}
function renderScenarios() {
  const wrap = $("scenarioBtns"); if (!wrap) return;
  wrap.innerHTML = SCENARIO_LIST.map(k => {
    const d = SCENARIO_MODES[k];
    return `<button type="button" class="scen ${d.family === "Sort" ? "sort" : ""}" data-scenario="${esc(k)}" title="Hypothesis: ${esc(d.root)}"><b>${esc(d.label)}</b><span>${esc(d.family)} · ${esc(d.unit)}</span></button>`;
  }).join("");
  wrap.querySelectorAll("[data-scenario]").forEach(b => b.addEventListener("click", () => setHalt(b.dataset.scenario)));
}
function renderPareto() {
  const body = $("paretoTable").querySelector("tbody");
  const rows=[...PARETO].sort((a,b)=>b.events-a.events);
  const total=rows.reduce((sum,r)=>sum+r.events,0);
  let cumulative=0;
  body.innerHTML = rows.map(r => `<tr class="click" data-mode="${esc(r.mode)}" data-lever="${esc(r.lever)}"><td>${esc(r.mode)}</td><td class="n">${r.events} <meter min="0" max="${rows[0].events}" value="${r.events}" style="width:48px"></meter></td><td class="n">${Math.round(100*(cumulative+=r.events)/total)}%</td><td>${esc(r.leverLabel)}</td></tr>`).join("");
  body.querySelectorAll("tr").forEach(tr => tr.addEventListener("click", () => highlight(tr.dataset.lever, tr.dataset.mode)));
}
function renderTimeline() {
  const el = $("timeline"); if (!el) return;
  const list = bus().slice(-24).reverse();
  if (!list.length) { el.innerHTML = `<li class="empty">Bus empty. Inject a halt on the left, or on the test bench.</li>`; return; }
  el.innerHTML = list.map(ev => `<li><span class="t">${esc(hhmmss(ev.ts))}</span><span class="k ${esc(ev.type)}">${esc(ev.type)}</span><span>${esc(ev.detail || ev.mode || "")}</span></li>`).join("");
}
function renderFracas() {
  const el = $("fracas"); if (!el) return;
  const list = readJson(KEY_FRACAS, []); state.fracas = Array.isArray(list) ? list : [];
  if (!state.fracas.length) { el.innerHTML = `<div class="empty">No engineer notes saved yet.</div>`; return; }
  el.innerHTML = state.fracas.slice(0, 20).map(rec => `<div class="rec"><b>${esc(rec.id)} · ${esc(rec.mode)} · ${esc(rec.unit)}</b><p>${esc(rec.note)}</p><div class="d">${esc(rec.ts)} · gate ${esc(rec.gate)} · sha256:${esc(rec.digest)}</div></div>`).join("");
}

/* ---------- engineer workbench ---------- */
function renderDiag() {
  const mode = state.mode || state.preview;
  const empty = $("diagEmpty"), body = $("diagBody");
  if (!mode || !CONSOLE_MODES[mode]) { empty.hidden = false; body.hidden = true; return; }
  const d = CONSOLE_MODES[mode];
  empty.hidden = true; body.hidden = false;
  $("diagTitle").textContent = d.label + " · " + state.unit + (state.mode ? "" : " · preview from Pareto");
  $("diagMeta").textContent = d.subsystem + " · " + d.severity + " · study estimate: " + d.downtime;
  $("diagRoot").textContent = "Diagnosis: " + d.root;
  $("diagChecks").innerHTML = d.checks.map(c => `<li>${esc(c)}</li>`).join("");
  $("diagTheory").innerHTML = d.theory.map(x => `<li><b>${esc(x.t)}</b><span>${esc(x.w)}</span></li>`).join("");
  $("repairNow").innerHTML = d.repair.map(r => `<li><b>${esc(r.a)}</b><span>${esc(r.d)}</span></li>`).join("");
  $("longTerm").innerHTML = d.longTerm.map(r => `<li><b>${esc(r.a)}</b><span>${esc(r.d)}</span></li>`).join("");
  $("verifyList").innerHTML = d.verify.map((v, i) => `<label><input type="checkbox" data-verify="${i}"><span>${esc(v)}</span></label>`).join("");
  const note = $("note");
  if (note && !note.dataset.touched) note.placeholder = "Example note for " + d.label.toLowerCase() + ": start from the repair steps above, add the root cause and the long-term assembly change.";
}
function localRepairKey() {
  const g = readJson(KEY_GATE,null);
  if (!g || g.unit !== state.unit || g.mode !== state.mode || g.haltTs !== state.haltedAt ||
      g.payload !== +$("payload").value || g.clamp !== +$("clamp").value ||
      g.friction !== +$("friction").value / 100 || g.lift !== +$("lift").value / 100) return null;
  return repairKey(readJson(KEY_HALT,null),g);
}
function renderFlow() {
  const info = $("repairEvidence");
  if (info) {
    const active = state.mode && !state.released;
    const notes = readJson(KEY_FRACAS,[]);
    const history = Array.isArray(notes) ? notes.filter(n => n && n.unit === state.unit && n.mode === state.mode && n.repairKey && n.repairKey !== localRepairKey() && Date.parse(n.ts) < Date.parse(state.haltedAt)) : [];
    const next = !active ? "Select a hypothesis" : !state.gatePass ? "Grip screen failed" :
      !state.noteSaved ? "Save verification for these inputs" : "Ready for simulated restart";
    info.textContent = next + (active ? " · " + state.unit + " · " + history.length + " earlier matching notes" : "");
    info.style.borderLeftColor = !active ? "#8498ad" : !state.gatePass ? "#ff847c" : state.noteSaved ? "#61d8b0" : "#efbf64";
  }
  const el = $("flow"); if (!el) return;
  const done = { HALT: !!state.mode, DIAGNOSED: !!(state.mode || state.preview), NOTE: !!state.noteSaved, ECN: !!state.ecnReady, GATE: !!state.gatePass, RELEASE: !!state.released };
  let nowFound = false;
  el.innerHTML = FLOW.map(step => {
    let cls = done[step] ? "done" : "";
    if (!cls && state.mode && !state.released && !nowFound) { cls = "now"; nowFound = true; }
    return `<span class="${cls}" data-step="${step}">${step === "NOTE" ? "NOTE SAVED" : step === "ECN" ? "ECN DRAFT" : step === "GATE" ? "GATE VERIFIED" : step === "RELEASE" ? "HUMAN RELEASE" : step}</span>`;
  }).join("");
}
function highlight(lever, mode, fromHalt) {
  document.querySelectorAll(".hl").forEach(e => e.classList.remove("hl"));
  if (lever) {
    const input = $(lever);
    if (input) {
      input.classList.add("hl");
      const lab = document.querySelector('label[for="' + lever + '"]');
      if (lab) lab.classList.add("hl");
      try { input.focus({ preventScroll: false }); } catch (_) { }
    }
  }
  document.querySelectorAll("#paretoTable tr").forEach(tr => tr.classList.toggle("clicked", tr.dataset.mode === mode));
  if (mode && CONSOLE_MODES[mode] && !state.mode) { state.preview = mode; renderDiag(); renderFlow(); }
  if (!fromHalt) busPush("PARETO_CLICK", (mode || "") + " -> lever " + (lever || "order"));
}
function renderAll() { renderBanner(); renderFleet(); renderDiag(); renderFlow(); renderTimeline(); renderFracas(); }

/* ---------- engineer note + ECN ---------- */
async function digestOf(text) {
  try {
    if (globalThis.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
    }
  } catch (_) { }
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return "fnv-" + (h >>> 0).toString(16).padStart(8, "0");
}
async function saveNote() {
  const text = ($("note").value || "").trim();
  if (!state.mode || state.released) { stateMsg("Blocked: no active halt. Inject a failure first.", "crit"); return; }
  if (text.length < 12) { stateMsg("Write the engineer note first: diagnosis, repair, long-term fix.", "warn"); return; }
  const savedKey = localRepairKey(), savedHalt = state.haltedAt;
  const rec = {
    repairKey: savedKey,
    id: "FRACAS-" + Date.now().toString(36).toUpperCase(), ts: nowIso(), unit: state.unit, mode: state.mode,
    gate: state.gatePass ? "PASS" : "FAIL", note: text,
    digest: await digestOf(state.unit + "|" + state.mode + "|" + text)
  };
  if (savedHalt !== state.haltedAt || savedKey !== localRepairKey() || rec.unit !== state.unit || rec.mode !== state.mode ||
      state.released || rec.note !== $("note").value.trim()) {
    stateMsg("Study changed. Review and save again.", "warn"); return;
  }
  const list = readJson(KEY_FRACAS, []);
  state.fracas = Array.isArray(list) ? list : [];
  state.fracas.unshift(rec);
  writeJson(KEY_FRACAS, state.fracas.slice(0, 30));
  const persisted = (readJson(KEY_FRACAS,[]) || [])[0];
  if (!persisted || persisted.id !== rec.id) { stateMsg("Note could not be stored.", "crit"); return; }
  state.noteSaved = !!savedKey; state.ecnReady = false;
  if ($("ecnOut")) $("ecnOut").hidden = true;
  if (!savedKey) stateMsg("Observation stored. Save verification again after a passing screen.", "warn");
  else stateMsg("Saved " + rec.id + " to FRACAS demo store · sha256 " + rec.digest.slice(0, 12) + "…", "ok");
  busPush("ENGINEER_NOTE", state.mode + " on " + state.unit + " · " + rec.id);
  broadcast();
  renderFracas(); renderFlow();
}
function draftEcn() {
  if (!state.mode || state.released) { stateMsg("Blocked: no active halt. Diagnose a failure first.", "crit"); return; }
  if (!state.noteSaved) { stateMsg("Save the engineer note before drafting an ECN.", "warn"); return; }
  const d = CONSOLE_MODES[state.mode], rec = state.fracas[0];
  const lines = [
    "ENGINEERING CHANGE NOTICE (DRAFT, synthetic demo)",
    "ECN ref: ECN-" + state.mode.toUpperCase() + "-" + nowIso().slice(0, 10),
    "Unit: " + state.unit + "   Mode: " + state.mode + "   Status: DRAFT, human approval required",
    "FRACAS record: " + (rec ? rec.id : "none") + "   Digest: sha256:" + (rec ? rec.digest : "n/a"),
    "",
    "1. Diagnosis: " + d.root,
    "2. Theory: " + d.theory.map(x => x.t + " (" + x.w + ")").join("; "),
    "3. Repair now: " + d.repair.map(x => x.a).join("; "),
    "4. Long-term assembly: " + d.longTerm.map(x => x.a).join("; "),
    "5. Verification: " + d.verify.join("; "),
    "6. Engineer note: " + (rec ? rec.note : ""),
    "",
    "Release path: gate re-verify -> CAD adapter (smoke run) -> human release -> fleet rollout -> FRACAS close."
  ];
  $("ecnOut").hidden = false; $("ecnOut").textContent = lines.join("\n");
  state.ecnReady = true;
  busPush("ECN_DRAFT", "ECN for " + state.mode + " on " + state.unit);
  broadcast();
  renderFlow();
}

/* ---------- shared bus sync with bench, telemetry and home pages ---------- */
function syncFromBus() {
  const h = readJson(KEY_HALT, null);
  if (h && h.mode && CONSOLE_MODES[h.mode]) {
    if (!state.mode || state.haltedAt !== h.ts || state.released || state.mode !== h.mode) {
      state.mode = h.mode; state.unit = h.unit || CONSOLE_MODES[h.mode].unit || "CP-007"; state.haltedAt = h.ts || nowIso();
      state.released = false; state.noteSaved = false; state.ecnReady = false; state.preview = null;
      if ($("ecnOut")) $("ecnOut").hidden = true;
      if ($("noteState")) stateMsg("", "");
      applyEffect(h.mode);
      calc(false);
      renderAll();
      if ($("scenarioOut")) $("scenarioOut").textContent = isScenario(h.mode) ? "Active hypothesis: " + CONSOLE_MODES[h.mode].label + " · proposed order: " + CONSOLE_MODES[h.mode].order : "";
    }
  }
  if (!h && state.mode && !state.released) {
    state.mode = null; state.noteSaved = false; state.ecnReady = false;
    $("scenarioOut").textContent = ""; $("ecnOut").hidden = true;
    renderAll();
  } else if (h && state.mode && !state.released) {
    state.noteSaved = !!localRepairKey() && !!verifiedRepair(h,readJson(KEY_GATE,null),readJson(KEY_FRACAS,[]));
    renderFlow();
  }
  renderTimeline(); renderFracas();
}

/* ---------- boot ---------- */
function init() {
  if (typeof BroadcastChannel === "function") {
    try { channel = new BroadcastChannel("warehouse_bus"); channel.onmessage = syncFromBus; } catch (_) { channel = null; }
  }
  $("busMode").textContent = channel ? "Shared bus: local storage + channel" : "Shared bus: local storage";
  if (channel) $("busMode").classList.add("live");
  ["payload", "clamp", "friction", "lift"].forEach(id => $(id).addEventListener("input", () => calc(true)));
  document.querySelectorAll("[data-halt]").forEach(b => b.addEventListener("click", () => setHalt(b.dataset.halt, "CP-007")));
  $("btnRepair").addEventListener("click", repair);
  $("btnSaveNote").addEventListener("click", saveNote);
  $("btnEcn").addEventListener("click", draftEcn);
  $("note").addEventListener("input", e => { e.target.dataset.touched = "1"; });
  window.addEventListener("storage", e => { if (!e.key || e.key === KEY_BUS || e.key === KEY_HALT || e.key === KEY_FRACAS || e.key === KEY_GATE) syncFromBus(); });
  const tick = () => { $("clock").textContent = nowIso().slice(11, 19) + " UTC"; };
  tick(); setInterval(tick, 1000);
  renderScenarios();
  calc(false); renderPareto(); renderFlow(); renderFracas(); renderBanner(); renderFleet(); renderDiag();
  const m = (location.hash.match(/halt=([a-z_]+)/) || [])[1];
  syncFromBus();
  if (m && CONSOLE_MODES[m] && !state.mode) setHalt(m, CONSOLE_MODES[m].unit);
  busPush("CONSOLE", "merged console ready · shared bus local");
}
init();
