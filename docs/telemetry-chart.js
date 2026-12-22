/* Fleet reliability console - gauges and time-series chart. Loaded after telemetry-data.js. */
/* ---------- gauges ---------- */
const gaugeEls = {};
function arcPoint(frac) { const a = Math.PI + Math.PI * Math.min(1, Math.max(0, frac)); return { x: 60 + 46 * Math.cos(a), y: 58 + 46 * Math.sin(a) }; }
function gaugeTicks() { return [0.2, 0.4, 0.6, 0.8].map(f => { const a = Math.PI + Math.PI * f, x1 = 60 + 38 * Math.cos(a), y1 = 58 + 38 * Math.sin(a), x2 = 60 + 42 * Math.cos(a), y2 = 58 + 42 * Math.sin(a); return `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`; }).join(" "); }
function motionReduced() { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
function buildGauges() {
  const wrap = $("gauges"); wrap.innerHTML = "";
  for (const s of SIGNALS) {
    const el = document.createElement("div"); el.className = "gauge"; el.dataset.signal = s.key;
    el.innerHTML = `<div class="g-head"><span class="g-name">${esc(s.label)}</span><span class="g-state" data-state>–</span></div>` +
      `<svg viewBox="0 0 120 70" aria-hidden="true"><path class="g-track" d="M14 58 A46 46 0 0 1 106 58"/><path class="g-ticks" d="${gaugeTicks()}"/><path class="g-fill" data-fill d=""/><line data-limit stroke="${C.muted}" stroke-width="2" stroke-linecap="round"/></svg>` +
      `<div class="g-val"><b id="${s.valueId}">–</b><span>${esc(s.unit)}</span></div>` +
      `<div class="g-lim">${esc(limitText(s))}${s.idleBelow != null ? " · open below " + s.idleBelow + " N" : ""}</div>`;
    wrap.appendChild(el);
    const lim = el.querySelector("[data-limit]");
    const lf = Math.min(1, Math.max(0, (s.watch - s.gaugeMin) / (s.gaugeMax - s.gaugeMin)));
    const a = Math.PI + Math.PI * lf, x1 = 60 + 36 * Math.cos(a), y1 = 58 + 36 * Math.sin(a), x2 = 60 + 54 * Math.cos(a), y2 = 58 + 54 * Math.sin(a);
    lim.setAttribute("x1", x1.toFixed(1)); lim.setAttribute("y1", y1.toFixed(1)); lim.setAttribute("x2", x2.toFixed(1)); lim.setAttribute("y2", y2.toFixed(1));
    gaugeEls[s.key] = { box: el, fill: el.querySelector("[data-fill]"), state: el.querySelector("[data-state]"), val: el.querySelector("b") };
  }
}
function updateGauges(dt) {
  const reduce = motionReduced();
  for (const s of SIGNALS) {
    const g = gaugeEls[s.key], v = s.current, st = s.lastState || stateOf(s, v);
    if (Number.isFinite(v)) {
      if (!Number.isFinite(s.shown) || reduce || !dt) s.shown = v;
      else s.shown += (v - s.shown) * (1 - Math.exp(-dt / 130));
    }
    const sv = Number.isFinite(s.shown) ? s.shown : v;
    const frac = Number.isFinite(sv) ? (sv - s.gaugeMin) / (s.gaugeMax - s.gaugeMin) : 0;
    if (frac <= 0.001) { g.fill.setAttribute("d", "M14 58"); }
    else { const p = arcPoint(frac); g.fill.setAttribute("d", `M14 58 A46 46 0 ${frac > 0.999 ? 1 : 0} 1 ${p.x.toFixed(2)} ${p.y.toFixed(2)}`); }
    g.fill.style.stroke = st === "crit" ? C.crit : st === "watch" ? C.watch : s.color;
    g.box.classList.toggle("crit", st === "crit");
    g.box.classList.toggle("watch", st === "watch");
    g.state.textContent = Number.isFinite(v) ? (st === EMPTY ? "–" : st === "idle" ? "OPEN" : st.toUpperCase()) : "–";
    g.state.className = "g-state " + (st === EMPTY ? "" : st);
    g.val.textContent = fmt(sv, s.decimals);
  }
}

/* ---------- chart: stacked tracks, pan, zoom, hover ---------- */
const cv = $("liveChart"), ctx = cv.getContext("2d"), tip = $("chartTip");
const PAD_L = 56, PAD_R = 14, PAD_T = 8, PAD_B = 24;
const DEFAULT_SPAN = 24000, MIN_SPAN = 3000, MAX_SPAN = 180000;
let viewSpan = DEFAULT_SPAN, viewEnd = performance.now(), follow = true, autoscale = true;
let hover = null, drag = null;
function plotSize() { const w = cv.clientWidth || 900, h = cv.clientHeight || 380; return { w, h, plotW: Math.max(50, w - PAD_L - PAD_R), plotH: Math.max(60, h - PAD_T - PAD_B) }; }
function lowerBound(arr, t) { let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid].t < t) lo = mid + 1; else hi = mid; } return lo; }
function clampView() {
  const now = performance.now();
  if (viewEnd > now) viewEnd = now;
  let earliest = Infinity; for (const arr of buffers.values()) if (arr.length) earliest = Math.min(earliest, arr[0].t);
  if (earliest !== Infinity && viewEnd - viewSpan < earliest - 2000) viewEnd = earliest - 2000 + viewSpan;
  viewSpan = Math.min(MAX_SPAN, Math.max(MIN_SPAN, viewSpan));
}
function resizeChart() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = cv.clientWidth || 900, h = cv.clientHeight || 380;
  const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}
function drawChart() {
  const { w, h } = resizeChart();
  const { plotW, plotH } = plotSize();
  const now = performance.now();
  if (follow) viewEnd = now;
  clampView();
  const t1 = viewEnd, t0 = t1 - viewSpan;
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = C.panel; ctx.fillRect(0, 0, w, h);
  const vis = SIGNALS.filter(s => s.visible);
  ctx.font = "10px ui-monospace,Menlo,monospace"; ctx.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    const tt = t0 + viewSpan * k / 4, x = PAD_L + plotW * k / 4;
    ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(x, PAD_T); ctx.lineTo(x, PAD_T + plotH); ctx.stroke();
    ctx.fillStyle = C.muted; ctx.textAlign = k === 0 ? "left" : k === 4 ? "right" : "center";
    ctx.fillText(k === 4 && follow ? "now" : Math.round((tt - t1) / 1000) + " s", x, h - 8);
  }
  if (!vis.length) {
    ctx.fillStyle = C.muted; ctx.textAlign = "center"; ctx.font = "13px ui-sans-serif,system-ui,sans-serif";
    ctx.fillText("No signals selected. Turn one on in the legend.", w / 2, h / 2);
    if (tip) tip.hidden = true;
    return;
  }
  const trackH = plotH / vis.length;
  const tips = [];
  vis.forEach((s, idx) => {
    const top = PAD_T + idx * trackH + 16, bot = PAD_T + (idx + 1) * trackH - 6, rowH = bot - top;
    const arr = buffers.get(s.key);
    const i0 = lowerBound(arr, t0), inView = arr.slice(i0);
    let lo = Infinity, hi = -Infinity;
    for (const p of inView) { if (p.t > t1) break; if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
    if (!Number.isFinite(lo)) { lo = autoscale ? s.gaugeMin : 0; hi = autoscale ? s.gaugeMax : 1; }
    if (autoscale) {
      if (s.idleBelow != null && hi > s.idleBelow) lo = Math.max(lo, s.idleBelow * 0.8);
      if (s.key !== "clamp") lo = Math.min(lo, s.watch); else hi = Math.max(hi, s.watch);
      hi = Math.max(hi, s.watch);
      const span = Math.max(hi - lo, 1e-6), pad = span * 0.08; lo -= pad; hi += pad;
    } else { lo = s.gaugeMin; hi = s.gaugeMax; }
    const yOf = v => bot - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * rowH;
    const xOf = t => PAD_L + (t - t0) / viewSpan * plotW;
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, PAD_T + idx * trackH); ctx.lineTo(w, PAD_T + idx * trackH); ctx.stroke();
    ctx.fillStyle = s.color; ctx.textAlign = "left"; ctx.font = "700 11px ui-monospace,Menlo,monospace";
    ctx.fillText(s.label + " · " + s.unit, PAD_L + 2, PAD_T + idx * trackH + 11);
    ctx.fillStyle = C.muted; ctx.textAlign = "right"; ctx.font = "10px ui-monospace,Menlo,monospace";
    ctx.fillText(fmt(s.current, s.decimals) + " " + s.unit, w - PAD_R, PAD_T + idx * trackH + 11);
    ctx.textAlign = "right"; ctx.fillStyle = C.muted;
    ctx.fillText(fmt(hi, s.decimals), PAD_L - 8, top + 8);
    ctx.fillText(fmt(lo, s.decimals), PAD_L - 8, bot);
    if (s.watch >= lo && s.watch <= hi) {
      const ly = yOf(s.watch);
      ctx.save(); ctx.strokeStyle = C.watch; ctx.globalAlpha = .5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(PAD_L, ly); ctx.lineTo(PAD_L + plotW - PAD_R, ly); ctx.stroke(); ctx.restore();
    }
    const pts = [];
    for (const p of inView) { if (p.t > t1) break; pts.push({ x: xOf(p.t), y: yOf(p.v), t: p.t, v: p.v, st: p.st }); }
    if (pts.length > 1) {
      const last = pts[pts.length - 1];
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i], n = pts[i + 1], mx = (p.x + n.x) / 2, my = (p.y + n.y) / 2;
        ctx.quadraticCurveTo(p.x, p.y, mx, my);
      }
      ctx.lineTo(last.x, last.y);
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.6; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.stroke();
      ctx.lineTo(last.x, bot); ctx.lineTo(pts[0].x, bot); ctx.closePath();
      const grad = ctx.createLinearGradient ? ctx.createLinearGradient(0, top, 0, bot) : null;
      if (grad) { grad.addColorStop(0, rgba(s.color, .13)); grad.addColorStop(1, rgba(s.color, 0)); ctx.fillStyle = grad; }
      else { ctx.globalAlpha = .08; ctx.fillStyle = s.color; }
      ctx.fill(); ctx.globalAlpha = 1;
    }
    if (pts.length) { const last = pts[pts.length - 1]; ctx.beginPath(); ctx.arc(last.x, last.y, 3, 0, Math.PI * 2); ctx.fillStyle = s.color; ctx.fill(); }
    if (hover) {
      const ht = hover.time; let pick = null;
      if (ht >= t0 && ht <= t1) {
        const j = lowerBound(arr, ht);
        const a = arr[j - 1], b = arr[j];
        if (a && b) pick = Math.abs(a.t - ht) <= Math.abs(b.t - ht) ? a : b; else pick = a || b;
      }
      if (pick && pick.t >= t0 && pick.t <= t1) {
        const px = xOf(pick.t), py = yOf(pick.v);
        ctx.beginPath(); ctx.arc(px, py, 3.5, 0, Math.PI * 2); ctx.fillStyle = s.color; ctx.fill();
        ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.strokeStyle = s.color; ctx.globalAlpha = .35; ctx.stroke(); ctx.globalAlpha = 1;
        tips.push({ s, v: pick.v, t: pick.t, st: pick.st || stateOf(s, pick.v) });
      }
    }
  });
  const shownMarkers = markers.filter(m => m.t >= t0 && m.t <= t1).slice(-6);
  for (const m of shownMarkers) {
    const mx = PAD_L + (m.t - t0) / viewSpan * plotW;
    ctx.save(); ctx.strokeStyle = m.state === "crit" ? C.crit : C.watch; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx, PAD_T); ctx.lineTo(mx, PAD_T + 8); ctx.stroke(); ctx.restore();
  }
  if (hover && tips.length) {
    const hx = PAD_L + (hover.time - t0) / viewSpan * plotW;
    ctx.strokeStyle = "#c9ccd1"; ctx.globalAlpha = .5; ctx.beginPath(); ctx.moveTo(hx, PAD_T); ctx.lineTo(hx, PAD_T + plotH); ctx.stroke(); ctx.globalAlpha = 1;
    tip.hidden = false;
    tip.innerHTML = `<div><b>${esc(clockOf(hover.time))}</b> · ${((hover.time - t1) / 1000).toFixed(1)} s</div>` +
      `<table>${tips.map(x => `<tr><td><span style="color:${x.s.color}">●</span> ${esc(x.s.label)}</td><td>${fmt(x.v, x.s.decimals)} ${esc(x.s.unit)} <span class="${x.st}">${x.st.toUpperCase()}</span></td></tr>`).join("")}</table>`;
    const wrap = cv.parentElement.getBoundingClientRect();
    const tw = tip.offsetWidth || 200;
    tip.style.left = Math.min(Math.max(8, hx + 12), Math.max(8, wrap.width - tw - 8)) + "px";
    tip.style.top = "12px";
  } else if (tip) { tip.hidden = true; }
}
