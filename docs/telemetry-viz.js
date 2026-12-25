/* Fleet reliability console - controls, reliability polling and boot. */
/* ---------- legend + controls ---------- */
function buildLegend() {
  const wrap = $("legend"); wrap.innerHTML = "";
  for (const s of SIGNALS) {
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-pressed", "true");
    b.innerHTML = `<i style="background:${s.color}"></i>${esc(s.label)}`;
    b.addEventListener("click", () => { s.visible = !s.visible; b.setAttribute("aria-pressed", String(s.visible)); scheduleRender(); });
    wrap.appendChild(b);
  }
}
function setFrozen(next) {
  if(next && follow)viewEnd=performance.now();
  frozen = next;
  $("btnFreeze").setAttribute("aria-pressed", String(frozen));
  $("btnFreeze").textContent = frozen ? "Resume" : "Freeze";
  paintMode(); pushLog(frozen ? "View frozen · feed paused" : "Live feed resumed", frozen ? "watch" : "ok"); scheduleRender();
}
function resetView() {
  viewSpan = DEFAULT_SPAN; follow = true; autoscale = true; hover = null;
  $("btnAuto").setAttribute("aria-pressed", "true");
  pushLog("View reset · live window, autoscale on", "info"); scheduleRender();
}
function exportCsv() {
  const times = new Set();
  for (const arr of buffers.values()) for (const p of arr) times.add(p.t);
  const sorted = [...times].sort((a, b) => a - b);
  const lookup = new Map(SIGNALS.map(s => [s.key, new Map(buffers.get(s.key).map(p => [p.t, p.v]))]));
  const cols = SIGNALS.map(s => `${s.key}_${s.unit.replace(/[^A-Za-z0-9]/g, "")}`);
  const lines = ["time_ms,time_iso,unit," + cols.join(",")];
  for (const t of sorted) {
    const vals = SIGNALS.map(s => { const v = lookup.get(s.key).get(t); return v == null ? "" : fmt(v, s.decimals); });
    lines.push([t.toFixed(0), new Date(wallStart + t).toISOString(), currentUnit, ...vals].join(","));
  }
  const blob = new Blob(["\ufeff" + lines.join("\n") + "\n"], { type: "text/csv;charset=utf-8" });
  download("fleet-signals-" + currentUnit + "-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".csv", blob);
  pushLog(`CSV export: ${sorted.length} rows, ${SIGNALS.length} signals · ${currentUnit}`, "ok");
}
function download(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function savePng() {
  if (cv.toBlob) cv.toBlob(blob => {
    if (!blob) { pushLog("PNG export failed: empty canvas", "watch"); return; }
    download("fleet-signals-" + currentUnit + "-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".png", blob);
    pushLog("PNG export: " + Math.round(blob.size / 1024) + " KB", "ok");
  }, "image/png");
}
function wireChart() {
  const rect = () => cv.getBoundingClientRect();
  const localX = e => e.clientX - rect().left;
  const timeAt = x => { const { plotW } = plotSize(); const ratio = Math.min(1, Math.max(0, (x - PAD_L) / plotW)); return (viewEnd - viewSpan) + ratio * viewSpan; };
  cv.addEventListener("pointermove", e => {
    const { w } = plotSize(), x = localX(e), y = e.clientY - rect().top;
    if (drag) {
      const dx = x - drag.x; drag.x = x;
      if (Math.abs(dx) > 0) { viewEnd -= dx / (plotSize().plotW) * viewSpan; follow = false; hover = null; }
      scheduleRender(); return;
    }
    if (x >= PAD_L && x <= w - PAD_R && y >= PAD_T) { hover = { x, y, time: timeAt(x) }; scheduleRender(); }
    else if (hover) { hover = null; scheduleRender(); }
  });
  cv.addEventListener("pointerdown", e => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    drag = { x: localX(e), time: timeAt(localX(e)) };
    cv.setPointerCapture(e.pointerId); cv.style.cursor = "grabbing"; hover = null; scheduleRender();
  });
  const endDrag = e => { if (!drag) return; drag = null; cv.style.cursor = "crosshair"; try { cv.releasePointerCapture(e.pointerId); } catch (_) { } scheduleRender(); };
  cv.addEventListener("pointerup", endDrag); cv.addEventListener("pointercancel", endDrag);
  cv.addEventListener("pointerleave", () => { if (!drag) { hover = null; scheduleRender(); } });
  cv.addEventListener("wheel", e => {
    e.preventDefault();
    const { plotW, w } = plotSize(), x = localX(e);
    if (x < PAD_L || x > w - PAD_R) return;
    const ratio = (x - PAD_L) / plotW;
    const t1 = viewEnd, t0 = t1 - viewSpan, anchor = t0 + ratio * viewSpan;
    const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const ns = Math.min(MAX_SPAN, Math.max(MIN_SPAN, viewSpan * factor));
    viewEnd = anchor + (1 - ratio) * ns; viewSpan = ns; follow = false; hover = null;
    clampView(); scheduleRender();
  }, { passive: false });
  cv.addEventListener("dblclick", () => resetView());
  cv.addEventListener("keydown", e => {
    let used = true;
    if (e.key === "ArrowLeft") { viewEnd -= viewSpan * 0.12; follow = false; }
    else if (e.key === "ArrowRight") { viewEnd += viewSpan * 0.12; follow = false; }
    else if (e.key === "+" || e.key === "=") { viewSpan /= 1.25; }
    else if (e.key === "-") { viewSpan *= 1.25; }
    else if (e.key === "Home") { resetView(); return; }
    else if (e.key === " ") { e.preventDefault(); setFrozen(!frozen); return; }
    else used = false;
    if (used) { e.preventDefault(); clampView(); scheduleRender(); }
  });
}
function wireControls() {
  $("btnFreeze").addEventListener("click", () => setFrozen(!frozen));
  $("btnAuto").addEventListener("click", () => { autoscale = !autoscale; $("btnAuto").setAttribute("aria-pressed", String(autoscale)); pushLog(autoscale ? "Autoscale on · Y fits the visible samples" : "Autoscale off · fixed gauge ranges", "info"); scheduleRender(); });
  $("btnLive").addEventListener("click", () => { if(frozen)setFrozen(false); follow = true; hover = null; scheduleRender(); pushLog("Back to live window", "info"); });
  $("btnReset").addEventListener("click", resetView);
  $("btnCsv").addEventListener("click", exportCsv);
  $("btnPng").addEventListener("click", savePng);
  $("btnFault").addEventListener("click", injectFault);
  $("sendForm").addEventListener("submit", e => {
    e.preventDefault();
    const el = $("sendLine");
    if (ingestLine(el.value)) { el.value = ""; scheduleRender(); }
  });
  $("unitSel").addEventListener("change", e => {
    resetUnit(e.target.value, false);
    pushLog("Demo unit switched to " + currentUnit + " · buffers reset, synthetic feed reseeded", "info");
  });
  if (window.ResizeObserver) new ResizeObserver(() => scheduleRender()).observe(cv);
  window.addEventListener("resize", () => scheduleRender());
}

/* ---------- reliability snapshot polling ---------- */
function render(data, live) {
  apiLive = live; lastApiAlerts = live && Array.isArray(data.alerts) ? data.alerts : []; paintMode();
  $("count").textContent = data.events; $("assets").textContent = data.assets;
  $("accepted").textContent = live ? "Polling the local SQLite event API" : "Labelled synthetic fallback snapshot";
  $("pareto").innerHTML = data.pareto.slice(0, 6).map(x => `<div class="row click" data-mode="${esc(x.mode)}" tabindex="0" role="button"><span>${esc(x.mode)}</span><b>${Number(x.events) || 0} events · cum ${Math.round((Number(x.cumulative_share) || 0) * 100)}%</b></div><div class="bar"><i style="width:${Math.min(100, Math.max(0, (Number(x.cumulative_share) || 0) * 100))}%"></i></div>`).join("");
  $("alerts").innerHTML = data.alerts.length ? data.alerts.slice(0, 8).map(x => { const note = x.top_mode || x.action || ""; return `<div class="row"><span class="${x.status === "CRITICAL" ? "crit" : "watch"}">${esc(x.asset_id)} · ${esc(x.status)}</span><span>health ${Number(x.health_score) || 0}${note ? " · " + esc(String(note).length > 42 ? String(note).slice(0, 42) + "…" : note) : ""}</span></div>`; }).join("") : "<div class='ok'>No current alerts</div>";
  $("fleet").innerHTML = data.fleet.slice(0, 10).map(x => `<div class="row"><span>${esc(x.asset_id)}</span><span class="${x.status === "CRITICAL" ? "crit" : x.status === "WATCH" ? "watch" : "ok"}">${Number(x.health_score) || 0} · ${esc(x.top_mode || "")}</span></div>`).join("");
  if (live) {
    for (const a of data.alerts) {
      const key = a.asset_id + "|" + a.status; if (seenAlerts.has(key)) continue; seenAlerts.add(key);
      if (a.status === "OK") continue;
      const level = a.status === "CRITICAL" ? "crit" : "watch";
      pushLog(`Fleet alert ${a.asset_id}: ${a.status} · health ${a.health_score} · ${a.top_mode || ""}`, level);
      if (String(a.asset_id) === currentUnit) addUnitEvent(`Fleet alert stored in API: ${a.status} · health ${a.health_score} · ${a.top_mode || ""}`, level);
      markers.push({ t: performance.now(), label: a.asset_id, state: level });
      if (markers.length > 40) markers.shift();
    }
  }
}
async function tick() {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 4000);
  try {
    const responses = await Promise.all(["/health", "/pareto", "/fleet", "/alerts"].map(u => fetch(u, { cache: "no-store", signal: ctrl.signal })));
    if (responses.some(r => !r.ok || !(r.headers.get("content-type") || "").includes("application/json"))) throw new Error("API unavailable");
    const [h, p, f, a] = await Promise.all(responses.map(r => r.json()));
    const fleet = Array.isArray(f.fleet) ? f.fleet : [];
    const wasLive = apiLive;
    render({ events: Number(h.events) || 0, assets: new Set(fleet.map(x => x.asset_id)).size, pareto: p.pareto || [], alerts: a.alerts || [], fleet }, true);
    lastApiOk = performance.now(); pollDelay = 2000;
    if (!wasLive) pushLog("Local API connected · polling every 2 s", "ok");
  } catch (_) {
    if (apiLive) pushLog("Local API lost · falling back to labelled synthetic snapshot", "watch");
    render(fallback, false);
    pollDelay = Math.min(15000, Math.round(pollDelay * 1.5));
  } finally {
    clearTimeout(timeout);
    clearTimeout(pollTimer);
    pollTimer = setTimeout(tick, pollDelay);
  }
}

/* ---------- boot ---------- */
buildGauges(); buildLegend(); buildPhaseList(); wireControls(); wireChart();
resetUnit("CP-007", true);
pushLog("Browser demo · seeded synthetic mission model, 5 Hz, duty-coupled signals · no production telemetry", "info");
addUnitEvent("Demo started on CP-007 · synthetic mission model, not production telemetry", "info");
render(fallback, false);
if(!location.hostname.endsWith(".github.io"))tick();
setInterval(genTick, 200);
scheduleRender();
if (globalThis.crypto && crypto.subtle) {
  crypto.subtle.digest("SHA-256", new TextEncoder().encode("browser-demo|CP-007|case_drop|synthetic")).then(b => {
    $("digest").textContent = "Digest demonstration only · sha256:" + [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
  });
}
// Freshness is about receipt timing, independent of the equipment alarm state.
function quality44(){
 const now=performance.now();
 for(const s of SIGNALS){
  const node=$('quality-'+s.key);
  if(!node)continue;
  const a=buffers.get(s.key).slice(-50);
  const age=s.currentT==null?null:Math.max(0,now-s.currentT);
  let gaps=0;
  for(let i=1;i<a.length;i++)if(a[i].t-a[i-1].t>600)gaps++;
  const status=frozen?'Paused':age===null?'Missing':age>1000?'Stale':gaps?'Gaps':'Current';
  node.dataset.status=status;
  node.textContent=status+' · '+(age===null?'—':(age/1000).toFixed(1)+' s')+' · '+gaps+' gaps';
 }
 $('source44').textContent=apiLive?'Local fleet snapshot · '+((now-lastApiOk)/1000).toFixed(1)+' s old':location.hostname.endsWith('.github.io')?'Static site · local API disabled':'Local API offline · demo snapshot';
}
quality44();setInterval(quality44,500);
