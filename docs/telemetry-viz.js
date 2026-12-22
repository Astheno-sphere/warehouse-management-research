/* Fleet reliability console - fleet, Pareto, alerts, API feed, legend, events and boot. */
/* ---------- reliability views: Pareto, fleet, alerts ---------- */
function healthClass(h) { return h >= 80 ? "ok" : h >= 65 ? "watch" : "crit"; }
function renderPareto(rows) {
  const el = $("pareto"); if (!el) return;
  if (!rows || !rows.length) { el.innerHTML = `<div class="small">No failure data.</div>`; return; }
  let cum = 0;
  el.innerHTML = rows.map(r => {
    cum = r.cumulative_share != null ? r.cumulative_share : cum + (r.share || 0);
    const share = Math.max(0, Math.min(100, Math.round((r.share != null ? r.share : cum) * 100)));
    return `<div class="pbar-row"><span class="pbar-label"><b>${esc(r.mode)}</b> <span class="small">${r.events} events</span></span>` +
      `<span class="pbar-track"><i style="width:${share}%"></i></span><span class="pbar-val">${share}%</span></div>`;
  }).join("");
}
function renderFleet(rows) {
  const el = $("fleet"); if (!el) return;
  if (!rows || !rows.length) { el.innerHTML = "<div class='small'>No assets.</div>"; return; }
  const sorted = rows.slice().sort((a, b) => (a.health_score || 0) - (b.health_score || 0));
  el.innerHTML = `<table class="fleet"><thead><tr><th>Unit</th><th>Health</th><th>RUL proxy</th><th>Status</th><th>Top mode</th></tr></thead><tbody>` +
    sorted.map(r => {
      const cls = healthClass(r.health_score || 0);
      return `<tr><td><b>${esc(r.asset_id)}</b></td><td class="${cls}">${r.health_score != null ? r.health_score + " / 100" : "–"}</td>` +
        `<td>${r.rul_days_proxy != null ? r.rul_days_proxy + " d" : "–"}</td><td class="${cls}">${esc(r.status || "–")}</td><td>${esc(r.top_mode || "–")}</td></tr>`;
    }).join("") + `</tbody></table>`;
}
function renderAlerts(rows) {
  const el = $("alerts"); if (!el) return;
  if (!rows || !rows.length) { el.innerHTML = `<div class="small">No alerts on the last snapshot.</div>`; return; }
  el.innerHTML = rows.map(a => {
    const cls = String(a.status || "").toUpperCase() === "CRITICAL" ? "crit" : "watch";
    return `<div class="alert ${cls}"><b>${esc(a.status || "ALERT")}</b> · <b>${esc(a.asset_id)}</b> · health ${esc(a.health_score)} / 100 · RUL proxy ${esc(a.rul_days_proxy)} d · top mode <b>${esc(a.top_mode)}</b></div>`;
  }).join("");
}
function renderReliability(data) {
  const d = data || fallback;
  $("relEvents").textContent = d.events != null ? String(d.events) : "–";
  $("relAssets").textContent = d.assets != null ? String(d.assets) : "–";
  const src = $("relSource");
  if (src) src.textContent = apiLive ? "local API snapshot" : "labelled synthetic snapshot";
  renderPareto(d.pareto); renderFleet(d.fleet); renderAlerts(d.alerts);
  window.__relData = { live: apiLive, ts: Date.now(), data: d };
}

/* ---------- API polling (same-origin local server) ---------- */
async function fetchJson(path, ms) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms || 3500);
  try {
    const r = await fetch(path, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
async function pollReliability() {
  if (frozen) { pollTimer = setTimeout(pollReliability, pollDelay); return; }
  try {
    const rel = await fetchJson("api/reliability", 3500);
    lastApiOk = performance.now(); apiLive = true; pollDelay = 2000;
    renderReliability(rel);
    try {
      const alerts = await fetchJson("api/alerts", 3500);
      lastApiAlerts = alerts.alerts || [];
    } catch (_) { /* keep previous alerts */ }
  } catch (_) {
    if (!apiLive) renderReliability(fallback);
    pollDelay = Math.min(pollDelay * 1.6, 15000);
  }
  paintMode();
  pollTimer = setTimeout(pollReliability, pollDelay);
}

/* ---------- legend ---------- */
function buildLegend() {
  const el = $("legend"); if (!el) return;
  el.innerHTML = SIGNALS.map(s => {
    const lim = limitText(s);
    return `<button type="button" class="leg on" data-key="${s.key}" aria-pressed="true" title="Show or hide track · limit ${esc(lim)}"><i style="background:${s.color}"></i>${esc(s.label)} <em>${esc(s.unit)}</em></button>`;
  }).join("");
  el.querySelectorAll(".leg").forEach(btn => {
    btn.addEventListener("click", () => {
      const s = byKey[btn.dataset.key]; if (!s) return;
      s.visible = !s.visible; btn.classList.toggle("on", s.visible); btn.setAttribute("aria-pressed", String(s.visible));
      scheduleRender();
    });
  });
}

/* ---------- chart pointer + keyboard interaction ---------- */
function eventTime(ev) {
  const rect = cv.getBoundingClientRect(); const { plotW } = plotSize();
  const x = Math.min(rect.left + PAD_L + plotW, Math.max(rect.left + PAD_L, ev.clientX));
  const t1 = follow ? performance.now() : viewEnd, t0 = t1 - viewSpan;
  return { time: t0 + (x - rect.left - PAD_L) / plotW * viewSpan, xRel: (ev.clientX - rect.left) / (rect.width || 1) };
}
cv.addEventListener("pointerdown", ev => {
  cv.setPointerCapture(ev.pointerId);
  drag = { x: ev.clientX, t1: follow ? performance.now() : viewEnd, moved: false, time: eventTime(ev).time };
});
cv.addEventListener("pointermove", ev => {
  if (drag) {
    const dx = ev.clientX - drag.x; const { plotW } = plotSize();
    if (Math.abs(dx) > 3) drag.moved = true;
    if (drag.moved) {
      viewEnd = drag.t1 - dx / plotW * viewSpan;
      const now = performance.now(), maxEnd = now;
      viewEnd = Math.min(maxEnd, viewEnd);
      if (viewEnd < maxEnd - 150) { follow = false; $("btnFollow").setAttribute("aria-pressed", "false"); }
      hover = null; scheduleRender(); return;
    }
  }
  hover = eventTime(ev); scheduleRender();
});
cv.addEventListener("pointerup", ev => {
  if (drag && !drag.moved) { hover = eventTime(ev); }
  drag = null; if (!shouldAnimate()) scheduleRender();
});
cv.addEventListener("pointerleave", () => { if (!drag) { hover = null; scheduleRender(); } });
cv.addEventListener("dblclick", () => { follow = true; viewSpan = DEFAULT_SPAN; $("btnFollow").setAttribute("aria-pressed", "true"); scheduleRender(); });
cv.addEventListener("wheel", ev => {
  ev.preventDefault();
  const e = eventTime(ev); const factor = ev.deltaY > 0 ? 1.18 : 1 / 1.18;
  const newSpan = Math.min(MAX_SPAN, Math.max(MIN_SPAN, viewSpan * factor));
  const t1 = follow ? performance.now() : viewEnd, t0 = t1 - viewSpan;
  viewEnd = e.time + (t1 - e.time) * (newSpan / viewSpan);
  viewSpan = newSpan;
  if (viewEnd < t1 - 150) { follow = false; $("btnFollow").setAttribute("aria-pressed", "false"); }
  scheduleRender();
}, { passive: false });
cv.addEventListener("keydown", ev => {
  const now = performance.now();
  if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
    ev.preventDefault(); follow = false; $("btnFollow").setAttribute("aria-pressed", "false");
    viewEnd += (ev.key === "ArrowLeft" ? -0.1 : 0.1) * viewSpan; scheduleRender();
  } else if (ev.key === "+" || ev.key === "=") { viewSpan = Math.max(MIN_SPAN, viewSpan / 1.25); scheduleRender(); }
  else if (ev.key === "-") { viewSpan = Math.min(MAX_SPAN, viewSpan * 1.25); scheduleRender(); }
  else if (ev.key === "Home") { follow = true; $("btnFollow").setAttribute("aria-pressed", "true"); scheduleRender(); }
});

/* ---------- controls + ingest wiring ---------- */
const feedInput = $("feedInput"), feedOut = $("feedOut");
function parseFeedBox() {
  const raw = (feedInput.value || "").trim(); if (!raw) return;
  const lines = raw.split(/\r?\n/).filter(x => x.trim());
  let ok = 0; const out = [];
  for (const line of lines) { const msg = ingestLine(line); if (msg) { ok++; out.push(`<div class="ok">${esc(msg)}</div>`); } }
  if (!ok) out.push(`<div class="watch">Nothing parsed. Use names like clamp, temp, batt, picks, or a numeric row after a # header.</div>`);
  feedOut.innerHTML = out.slice(-8).join("");
  scheduleRender();
}
if (feedInput) feedInput.addEventListener("input", parseFeedBox);
if (feedOut) feedOut.innerHTML = `<div class="small">Paste Teleplot lines (clamp:1200, temp:58) or CSV rows under a # header. Applied to the same buffers.</div>`;
const simControls = ["unitSel", "btnFollow", "btnFault", "btnFreeze", "btnAuto", "btnReset", "btnDemo"];
function bootTelemetry() {
  buildGauges(); buildLegend(); renderReliability(fallback); renderEventLog();
  for (const s of SIGNALS) SIGNALS.forEach(() => { });
  const unitSel = $("unitSel");
  if (unitSel) {
    unitSel.innerHTML = Object.keys(UNITS).map(u => `<option value="${u}">${u}</option>`).join("");
    unitSel.addEventListener("change", () => resetUnit(unitSel.value));
  }
  const wire = (id, fn, ev) => { const el = $(id); if (el) el.addEventListener(ev || "click", fn); };
  wire("btnFollow", () => {
    follow = !follow;
    if (follow) viewEnd = performance.now();
    $("btnFollow").setAttribute("aria-pressed", String(follow)); scheduleRender();
  });
  wire("btnFault", injectFault);
  wire("btnFreeze", () => {
    frozen = !frozen; $("btnFreeze").setAttribute("aria-pressed", String(frozen));
    $("btnFreeze").textContent = frozen ? "Resume" : "Freeze"; paintMode(); scheduleRender();
  });
  wire("btnAuto", () => {
    autoscale = !autoscale; $("btnAuto").setAttribute("aria-pressed", String(autoscale)); scheduleRender();
  });
  wire("btnReset", () => { follow = true; viewSpan = DEFAULT_SPAN; autoscale = true; hover = null; $("btnFollow").setAttribute("aria-pressed", "true"); scheduleRender(); });
  wire("btnDemo", () => injectDemoLine());
  wire("btnParse", parseFeedBox);
  const unitIn = $("feInUnit"), parse = $("btnFeParse");
  const unitNames = Object.keys(UNITS);
  if (unitIn) {
    unitIn.innerHTML = unitNames.map(u => `<option value="${u}">${u}</option>`).join("");
    if (unitSel) unitIn.value = unitSel.value || unitNames[0];
    unitIn.addEventListener("change", () => { if (unitSel) unitSel.value = unitIn.value; });
  }
  if (parse) parse.addEventListener("click", () => {
    if (unitIn && unitSel && unitIn.value !== unitSel.value) { unitSel.value = unitIn.value; resetUnit(unitIn.value); }
    parseFeedBox();
  });
  window.addEventListener("resize", () => scheduleRender());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { scheduleRender(); } });
  if (window.matchMedia) {
    const mq = window.matchMedia("prefers-reduced-motion: reduce");
    const onChange = () => { motionReducedCache = mq.matches; scheduleRender(); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
  }
  resetUnit("CP-007", true);
  setInterval(genTick, 200);
  pollReliability();
  scheduleRender();
  window.__telemetry = { sim, SIGNALS, buffers, pushSample, ingestLine, resetUnit };
}
function injectDemoLine() {
  const u = currentUnit, t = new Date().toISOString().slice(11, 19);
  stringLineInject(u, t);
}
function stringLineInject(u, t) {
  const s = UNITS[u];
  const clamp = 1195 + 3.8 * 12 + s.trim, temp = Math.round((55 + (s.ambient - 27.5)) * 10) / 10, batt = Math.round(s.batt0), picks = Math.round(3600 / (16 * s.pace));
  const raw = `# time,unit,clamp,temp,batt,picks\n${t},${u},${Math.round(clamp)},${temp},${batt},${picks}`;
  if (feedInput) { feedInput.value = raw; parseFeedBox(); }
  scheduleRender();
}
window.addEventListener("DOMContentLoaded", bootTelemetry);
