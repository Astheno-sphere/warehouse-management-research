"use strict";
/* Shared loop on the telemetry console: engineer orders for the active halt or a
   Pareto row, the design lever linked to each failure mode, and the release rule:
   engine note saved in FRACAS demo store + gate PASS after the halt, then human release.
   Uses the same browser keys as docs/console.html and docs/index.html.
   Labelled synthetic demo. No production telemetry, FRACAS or ECN system is connected. */
const LOOP_KEYS = { halt: "warehouse_halt", gate: "warehouse_gate", fracas: "warehouse_fracas", bus: "warehouse_bus" };
let loopPreview = null;
let loopChannel = null;
let loopLastHalt = "";

function loopRead(key, dflt) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : dflt; } catch (_) { return dflt; } }
function loopWrite(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) { } }
function loopHalt() { const h = loopRead(LOOP_KEYS.halt, null); return h && h.mode ? h : null; }
function loopGate() { return loopRead(LOOP_KEYS.gate, null); }
function loopNotes() { const n = loopRead(LOOP_KEYS.fracas, []); return Array.isArray(n) ? n : []; }
function loopHaltedHere() { const h = loopHalt(); return !!(h && (h.unit || "CP-007") === currentUnit); }
function loopData(mode) { return (typeof CONSOLE_MODES === "object" && mode && CONSOLE_MODES[mode]) || null; }
function loopBusPush(type, detail) {
  const h = loopHalt();
  const list = loopRead(LOOP_KEYS.bus, []);
  const arr = Array.isArray(list) ? list : [];
  arr.push({ ts: new Date().toISOString(), type, mode: h ? h.mode : (loopPreview || ""), unit: h ? (h.unit || "CP-007") : currentUnit, detail: detail || "" });
  loopWrite(LOOP_KEYS.bus, arr.slice(-60));
  if (loopChannel) { try { loopChannel.postMessage({ type: "bus" }); } catch (_) { } }
}
function loopHhmmss(iso) { const d = new Date(iso); return isNaN(d) ? "—" : d.toISOString().slice(11, 19); }

/* Gate must PASS and its timestamp must be at or after the halt time. */
function loopGateState(h) {
  const g = loopGate();
  if (!g) return { ok: false, why: "Gate not verified. Open the merged console and run the gate." };
  if (!g.pass) return { ok: false, why: "Gate FAIL (SF " + (g.sf != null ? g.sf : "–") + "). Fix the lever in the merged console." };
  if (h && h.ts && g.ts && Date.parse(g.ts) < Date.parse(h.ts)) return { ok: false, why: "Gate result predates this halt. Re-verify the gate in the merged console." };
  if (!repairKey(h,g)) return {ok:false, why:"Recheck this incident in the engineering console."};
  return { ok: true, why: "Gate PASS (SF " + (g.sf != null ? g.sf : "–") + ")" };
}
function loopNoteFor(h) {
  return verifiedRepair(h, loopGate(), loopNotes()) || null;
}
function loopLeverSignal(mode) {
  const d = loopData(mode);
  if (!d) return null;
  if (d.lever === "clamp" || d.lever === "friction") return "clamp";
  if (d.lever === "lift" || d.lever === "payload") return "picks";
  return null;
}
function loopHighlightGauge(mode) {
  const sig = loopLeverSignal(mode);
  document.querySelectorAll("#gauges .gauge").forEach(g => g.classList.toggle("linked", !!sig && g.dataset.signal === sig));
}

/* ---------- engineer orders panel ---------- */
function loopOrderHtml(d, preview) {
  return `<div class="order-block"><h4>Diagnosis${preview ? " (preview)" : ""}</h4><p><b>${esc(d.label)}</b> · ${esc(d.subsystem)} · ${esc(d.severity)}</p><p>${esc(d.root)}</p><ul>${d.checks.map(c => `<li>${esc(c)}</li>`).join("")}</ul></div>` +
    `<div class="order-block"><h4>Theory</h4><ul>${d.theory.map(x => `<li><b>${esc(x.t)}</b> ${esc(x.w)}</li>`).join("")}</ul></div>` +
    `<div class="order-block"><h4>Repair now</h4><ol>${d.repair.map(r => `<li><b>${esc(r.a)}</b> — ${esc(r.d)}</li>`).join("")}</ol></div>` +
    `<div class="order-block"><h4>Long-term assembly fix</h4><ul>${d.longTerm.map(r => `<li><b>${esc(r.a)}</b> — ${esc(r.d)}</li>`).join("")}</ul></div>`;
}
function loopRenderOrders() {
  const h = loopHalt();
  const orderEl = $("orderState"), wrap = $("engineerOrders"), title = $("orderTitle"), checks = $("orderChecks"), rel = $("btnRelease"), rs = $("releaseState"), link = $("orderConsoleLink");
  if (!wrap) return;
  if (h) {
    const d = loopData(h.mode);
    const pv = loopPreview && loopPreview !== h.mode ? loopData(loopPreview) : null;
    const gate = loopGateState(h), note = loopNoteFor(h);
    if (title) title.textContent = pv ? "Engineer order preview · " + pv.label : "Engineer orders · " + (d ? d.label : h.mode) + " on " + (h.unit || "CP-007");
    if (checks) checks.textContent = "halt " + h.mode + " on " + (h.unit || "CP-007") + " at " + loopHhmmss(h.ts) + " · " + gate.why + " · note " + (note ? note.id : "missing") + (pv ? " · Pareto preview" : "");
    wrap.innerHTML = pv ? loopOrderHtml(pv, true) : (d ? loopOrderHtml(d, false) : `<div class="order-block"><p>Mode ${esc(h.mode)} is not in the shared scenario data.</p></div>`);
    if (orderEl) {
      orderEl.className = "halt-banner " + (note && gate.ok ? "ok" : "crit");
      orderEl.textContent = "SYSTEM HALT: " + h.mode + " on " + (h.unit || "CP-007") + (d ? " · " + d.order : "") +
        " · Release check: " + (gate.ok ? "gate PASS" : "gate blocked") + ", " + (note ? "note " + note.id + " saved" : "FRACAS note missing") + (pv ? " · preview: " + pv.label : "");
    }
    if (link) { link.textContent = "Open note + ECN in merged console"; link.href = "console.html#halt=" + encodeURIComponent(h.mode); }
    if (rel) rel.disabled = false;
    if (rs) { rs.className = "small"; rs.textContent = note && gate.ok ? "Ready: gate PASS and note saved. Human release can proceed." : (!note ? "Blocked: save the FRACAS note in the merged console." : gate.why); }
  } else {
    const mode = loopPreview;
    const d = loopData(mode);
    if (title) title.textContent = d ? "Engineer order preview · " + d.label : "Engineer orders";
    if (checks) checks.textContent = d ? "from Pareto row · no halt active" : "No halt";
    wrap.innerHTML = d ? loopOrderHtml(d, true) : `<div class="order-block"><p class="small">No halt. Trigger a scenario on the home page, the test bench or the merged console, or click a Pareto row to preview the linked design lever and order.</p></div>`;
    if (orderEl) { orderEl.className = "halt-banner ok"; orderEl.textContent = d ? "Preview: " + (d.order || d.root) : "No halt received. Inject from the test bench or the merged console."; }
    if (link) { link.textContent = "Open merged console"; link.href = "console.html"; }
    if (rel) rel.disabled = true;
    if (rs) { rs.className = "small"; rs.textContent = "Release is available after a halt, with gate PASS and a saved FRACAS note."; }
  }
}
function loopSelectMode(mode, fromClick) {
  if (!loopData(mode)) return;
  loopPreview = mode;
  loopHighlightGauge(mode);
  loopRenderOrders();
  const d = loopData(mode);
  if (fromClick) {
    pushLog("Pareto → lever: " + mode + " · " + d.leverLabel + " · order issued", "watch");
    addUnitEvent("Engineer order for " + mode + ": " + d.order, "info");
    markers.push({ t: performance.now(), label: mode.split("_")[0], state: "watch" });
    if (markers.length > 40) markers.shift();
    loopBusPush("PARETO_CLICK", mode + " -> lever " + (d.lever || "order"));
  }
  scheduleRender();
}
function loopRelease() {
  const h = loopHalt();
  const rs = $("releaseState");
  if (!h) { if (rs) { rs.className = "small warn"; rs.textContent = "No active halt to release."; } return; }
  const gate = loopGateState(h);
  if (!gate.ok) {
    if (rs) { rs.className = "small crit"; rs.textContent = "Blocked: " + gate.why; }
    loopBusPush("REPAIR_BLOCKED", "gate: " + gate.why);
    return;
  }
  const note = loopNoteFor(h);
  if (!note) {
    if (rs) { rs.className = "small warn"; rs.textContent = "Blocked: save the engineer note to FRACAS in the merged console before restart."; }
    loopBusPush("REPAIR_BLOCKED", "engineer note missing");
    return;
  }
  try { localStorage.removeItem(LOOP_KEYS.halt); } catch (_) { if (rs) rs.textContent = "Storage unavailable. Release blocked."; return; }
  window.captureStudy?.(h,note);
  loopBusPush("REPAIR", h.mode + " on " + (h.unit || "CP-007") + " · note " + note.id + " · gate PASS · human release");
  addUnitEvent(h.unit + " released after note " + note.id + " and gate PASS", "ok");
  pushLog("Human release: " + h.mode + " on " + h.unit + " · note " + note.id + " · gate PASS", "ok");
  loopPreview = null; loopLastHalt = ""; loopHighlightGauge(null);
  loopRenderOrders();
  scheduleRender();
}
function loopOnHaltChange() {
  const h = loopHalt();
  const key = h ? h.mode + "|" + (h.unit || "") + "|" + h.ts : "";
  loopRenderOrders();
  if (key !== loopLastHalt) {
    loopLastHalt = key;
    if (h) {
      const d = loopData(h.mode);
      loopPreview = null;
      loopHighlightGauge(h.mode);
      pushLog("SYSTEM HALT " + h.mode + " on " + (h.unit || "CP-007") + " · engineer order ready", "crit");
      addUnitEvent("Halt received: " + h.mode + " on " + (h.unit || "CP-007") + (d ? " · " + d.root : ""), "crit");
      markers.push({ t: performance.now(), label: "HALT", state: "crit" });
      if (markers.length > 40) markers.shift();
    } else {
      loopHighlightGauge(loopPreview);
    }
    scheduleRender();
  }
}
function loopInit() {
  if (typeof BroadcastChannel === "function") {
    try { loopChannel = new BroadcastChannel("warehouse_bus"); loopChannel.onmessage = loopOnHaltChange; } catch (_) { loopChannel = null; }
  }
  window.addEventListener("storage", e => {
    if (!e.key || e.key === LOOP_KEYS.halt || e.key === LOOP_KEYS.gate || e.key === LOOP_KEYS.fracas || e.key === LOOP_KEYS.bus) loopOnHaltChange();
  });
  const paretoEl = $("pareto");
  if (paretoEl) paretoEl.addEventListener("click", e => {
    const row = e.target.closest("[data-mode]");
    if (row) loopSelectMode(row.dataset.mode, true);
  });
  const rel = $("btnRelease");
  if (rel) rel.addEventListener("click", loopRelease);
  loopOnHaltChange();
}
loopInit();
