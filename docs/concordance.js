"use strict";
/* Home page concordance strip: one shared state across design bench, operations
   telemetry, innovation library, test bench and digital thread. No moving robots.
   Reads and writes the same browser keys as docs/console.html and docs/telemetry.html:
     warehouse_halt, warehouse_gate, warehouse_fracas, warehouse_bus
   Labelled synthetic demo. No production telemetry, FRACAS or ECN system is connected. */
const CONC_KEYS = { halt: "warehouse_halt", gate: "warehouse_gate", fracas: "warehouse_fracas", bus: "warehouse_bus" };
let concChannel = null;
function concRead(key, dflt) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : dflt; } catch (_) { return dflt; } }
function concWrite(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) { } }
function concHalt() { const h = concRead(CONC_KEYS.halt, null); return h && h.mode ? h : null; }
function concGate() { return concRead(CONC_KEYS.gate, null); }
function concNotes() { const n = concRead(CONC_KEYS.fracas, []); return Array.isArray(n) ? n : []; }
function concMode(mode) { return (typeof CONSOLE_MODES === "object" && mode && CONSOLE_MODES[mode]) || null; }
function concHhmmss(iso) { const d = new Date(iso); return isNaN(d) ? "—" : d.toISOString().slice(11,19); }
function concEsc(v) { return String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function concPush(type, detail) {
  const list = concRead(CONC_KEYS.bus, []);
  const arr = Array.isArray(list) ? list : [];
  const h = concHalt();
  arr.push({ ts: new Date().toISOString(), type, mode: h ? h.mode : "", unit: h ? (h.unit || "CP-007") : "", detail: detail || "" });
  concWrite(CONC_KEYS.bus, arr.slice(-60));
  if (concChannel) { try { concChannel.postMessage({ type: "bus" }); } catch (_) { } }
}
/* Start a production scenario on the shared bus. Console and telemetry pick it up. */
function concStartScenario(name) {
  const d = concMode(name);
  if (!d) return;
  const halt = { mode: name, unit: d.unit || "CP-007", ts: new Date().toISOString(), state: "HALTED" };
  concWrite(CONC_KEYS.halt, halt);
  concPush("SCENARIO", name + " on " + halt.unit + " · " + (d.family || "Grab"));
  concRender();
}
function concRecover() {
  const h = concHalt();
  if (!h) return;
  try { localStorage.removeItem(CONC_KEYS.halt); } catch (_) { }
  concPush("REPAIR", h.mode + " on " + (h.unit || "CP-007") + " · released on home · confirm gate and note");
  concRender();
}
function concRender() {
  const h = concHalt(), g = concGate(), notes = concNotes();
  const d = h ? concMode(h.mode) : null;
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  if (h) {
    const line = "HALT " + h.mode + " on " + (h.unit || "CP-007") + " at " + concHhmmss(h.ts);
    set("concHalt", line); set("concHaltTile", line + " · diagnosis ready, note and gate required before release");
    const haltEl = document.getElementById("concHalt"); if (haltEl) haltEl.className = "fail";
  } else {
    const line = "Fleet running · no halt · CP-007 WATCH vacuum_loss";
    set("concHalt", line); set("concHaltTile", "20 study units · 19 running · 0 halted · shared bus ready");
    const haltEl = document.getElementById("concHalt"); if (haltEl) haltEl.className = "pass";
  }
  if (g) { set("concGate", "Gate " + (g.pass ? "PASS" : "FAIL") + " · SF " + (g.sf != null ? g.sf : "–") + " · verified " + concHhmmss(g.ts)); const ge = document.getElementById("concGate"); if (ge) ge.className = g.pass ? "pass" : "fail"; }
  else { set("concGate", "Gate not run yet · open the console or bench"); const ge = document.getElementById("concGate"); if (ge) ge.className = ""; }
  const post = h ? notes.filter(r => r && r.mode === h.mode && r.ts && Date.parse(r.ts) >= Date.parse(h.ts)) : [];
  set("concNotes", notes.length + " notes saved · " + notes.length + " FRACAS demo records" + (h ? " · this halt: " + (post.length ? post[0].id + " sha256:" + String(post[0].digest || "").slice(0, 10) : "note missing") : ""));
  const bus = concRead(CONC_KEYS.bus, []);
  const last = Array.isArray(bus) && bus.length ? bus[bus.length - 1] : null;
  set("concBus", last ? "Last bus event " + concHhmmss(last.ts) + " · " + last.type + " · " + (last.detail || last.mode || "") : "Bus empty · shared with console, telemetry and bench");

  const k = d && d.kpi ? d.kpi : null;
  const halted = !!h;
  const kpis = [
    ["Fleet", "20 study units"], ["Running", halted ? "18" : "19"], ["Halted", halted ? "1" : "0"],
    ["Picks/h", String(k ? k.picks : 241)], ["Sort/h", String(k ? k.sort : 312)], ["OEE", (k ? k.oee : 81) + "%"]
  ];
  const kEl = document.getElementById("concKpis");
  if (kEl) kEl.innerHTML = kpis.map(x => `<span class="conc-kpi"><b>${concEsc(x[1])}</b><i>${concEsc(x[0])}</i></span>`).join("");

  const orderEl = document.getElementById("concOrder");
  if (orderEl) {
    if (d) {
      const note = post.length ? post[0] : null;
      const gateOk = !!(g && g.pass && h && g.ts && Date.parse(g.ts) >= Date.parse(h.ts));
      orderEl.innerHTML = `<h3>${concEsc(d.label)} · ${concEsc(d.family || "Grab")} · ${concEsc(h.unit || "CP-007")}</h3>` +
        `<p><b>Diagnosis:</b> ${concEsc(d.root)}</p>` +
        `<p><b>Theory:</b> ${d.theory.map(x => concEsc(x.t)).join(" · ")}</p>` +
        `<p><b>Repair now:</b> ${d.repair.map(x => concEsc(x.a)).join("; ")}</p>` +
        `<p><b>Long-term assembly:</b> ${d.longTerm.map(x => concEsc(x.a)).join("; ")}</p>` +
        `<p><b>Order:</b> ${concEsc(d.order || "")}</p>` +
        `<p class="small">Release check: gate ${gateOk ? "PASS after halt" : "not verified after this halt (run gate in console)"} · FRACAS note ${note ? "saved " + concEsc(note.id) : "missing (write it in console)"}. <a href="console.html#halt=${encodeURIComponent(h.mode)}">Open console workbench</a> · <a href="telemetry.html#halt=${encodeURIComponent(h.mode)}">Open telemetry</a></p>`;
    } else {
      orderEl.innerHTML = `<p>No active scenario. Pick one above, or inject a failure on the bench below. The same halt, diagnosis, theory, repair and long-term assembly fix appear in the <a href="console.html">console</a> and on the <a href="telemetry.html">telemetry console</a>.</p>`;
    }
  }
  const pEl = document.getElementById("concPareto");
  if (pEl) {
    const rows = (typeof PARETO === "object" && Array.isArray(PARETO)) ? PARETO : [];
    pEl.innerHTML = rows.map(r => `<span class="conc-tag" data-mode="${concEsc(r.mode)}">${concEsc(r.mode)} · ${r.events} ev · cum ${Math.round(r.cum * 100)}% · lever ${concEsc(r.leverLabel)}</span>`).join("");
  }
  const btn = document.getElementById("concRecover");
  if (btn) btn.disabled = !halted;
}
function concInit() {
  if (typeof BroadcastChannel === "function") {
    try { concChannel = new BroadcastChannel("warehouse_bus"); concChannel.onmessage = concRender; } catch (_) { concChannel = null; }
  }
  window.addEventListener("storage", e => { if (!e.key || e.key === CONC_KEYS.halt || e.key === CONC_KEYS.gate || e.key === CONC_KEYS.fracas || e.key === CONC_KEYS.bus) concRender(); });
  const wrap = document.getElementById("concScenarios");
  if (wrap && typeof SCENARIO_MODES === "object") {
    wrap.innerHTML = (typeof SCENARIO_LIST === "object" ? SCENARIO_LIST : Object.keys(SCENARIO_MODES)).map(k => {
      const d = SCENARIO_MODES[k];
      return `<button type="button" data-scenario="${concEsc(k)}" title="${concEsc(d.root)}"><b>${concEsc(d.label)}</b><span>${concEsc(d.family || "Grab")} · ${concEsc(d.unit || "CP-007")}</span></button>`;
    }).join("");
    wrap.querySelectorAll("[data-scenario]").forEach(b => b.addEventListener("click", () => concStartScenario(b.dataset.scenario)));
  }
  const rec = document.getElementById("concRecover");
  if (rec) rec.addEventListener("click", concRecover);
  const pEl = document.getElementById("concPareto");
  if (pEl) pEl.addEventListener("click", e => {
    const tag = e.target.closest("[data-mode]");
    if (!tag) return;
    const d = concMode(tag.dataset.mode);
    const order = document.getElementById("concOrder");
    if (d && order) order.innerHTML = `<h3>${concEsc(d.label)} · Pareto preview</h3><p><b>Diagnosis:</b> ${concEsc(d.root)}</p><p><b>Theory:</b> ${d.theory.map(x => concEsc(x.t)).join(" · ")}</p><p><b>Repair now:</b> ${d.repair.map(x => concEsc(x.a)).join("; ")}</p><p><b>Long-term assembly:</b> ${d.longTerm.map(x => concEsc(x.a)).join("; ")}</p><p class="small">Preview only, no halt. Open the <a href="console.html">console</a> to start work on it.</p>`;
  });
  concRender();
}
concInit();
