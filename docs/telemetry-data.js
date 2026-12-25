/* Fleet reliability console - data layer: signals, buffers, console, ingest, strip, stats. */
"use strict";
/* Fleet reliability operator console.
   All demo signals come from a labelled synthetic mission model (seeded, 5 Hz).
   A local telemetry API is polled when this page is served by
   scripts/telemetry_server.py; otherwise a labelled synthetic snapshot is shown.
   Signal views follow Teleplot (MIT) and Web Serial Plotter (GPL-3.0) ideas only;
   no code is copied from either project. */
const esc = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = id => document.getElementById(id);
const C = { ok: "#5fd08a", watch: "#e6b450", crit: "#f0746a", idle: "#8f9aa8", text: "#e9edf2", muted: "#8f9aa8", line: "#222a35", panel: "#0c1016", grid: "#1a222d" };
const EMPTY = "off";

/* ---------- reliability snapshot (labelled synthetic fallback) ---------- */
const fallback = {
  events: 237, assets: 20,
  pareto: [
    { mode: "scanner_false_stop", events: 74, cumulative_share: 74/237 },
    { mode: "case_drop", events: 43, cumulative_share: 117/237 },
    { mode: "vacuum_loss", events: 35, cumulative_share: 152/237 },
    { mode: "throughput_miss", events: 33, cumulative_share: .78 }],
  alerts: [
    { asset_id: "CP-007", status: "CRITICAL", health_score: 62, rul_days_proxy: 18, top_mode: "vacuum_loss" },
    { asset_id: "CP-014", status: "WATCH", health_score: 66, rul_days_proxy: 24, top_mode: "throughput_miss" }],
  fleet: [
    { asset_id: "CP-007", health_score: 62, status: "CRITICAL", top_mode: "vacuum_loss" },
    { asset_id: "CP-014", health_score: 66, status: "WATCH", top_mode: "throughput_miss" },
    { asset_id: "CP-003", health_score: 83, status: "OK", top_mode: "case_drop" }]
};

/* ---------- feed state (API polling with timeout + backoff) ---------- */
let apiLive = false, frozen = false, lastApiOk = 0, lastApiAlerts = [], pollDelay = 2000, pollTimer = null;
const wallStart = Date.now() - performance.now();
function paintMode() {
  const m = $("mode");
  if (!m) return;
  m.classList.toggle("live", apiLive);
  m.classList.toggle("stale", apiLive && performance.now() - lastApiOk > 6000);
  $("modeText").textContent = (apiLive ? "Local API connected" : "Browser demo data") + (frozen ? " · frozen" : "");
}
function clockOf(t) { return new Date(wallStart + t).toISOString().slice(11, 19); }

/* ---------- signals ---------- */
const SIGNALS = [
  { key: "clamp", label: "Clamp force", unit: "N", color: "#e0b24f", alias: ["clamp", "clamp_n", "clamp_force", "grip_force"], gaugeMin: 900, gaugeMax: 1500, direction: "low", watch: 1050, crit: 950, decimals: 0, valueId: "gClamp", idleBelow: 600 },
  { key: "temp", label: "Motor temp", unit: "°C", color: "#6fa8ff", alias: ["temp", "motor_temp", "temperature", "motor_temperature"], gaugeMin: 20, gaugeMax: 110, direction: "high", watch: 72, crit: 85, decimals: 1, valueId: "gTemp" },
  { key: "batt", label: "Battery", unit: "%", color: "#35b8aa", alias: ["batt", "battery", "battery_pct", "soc", "battery_state"], gaugeMin: 0, gaugeMax: 100, direction: "low", watch: 30, crit: 15, decimals: 0, valueId: "gBatt" },
  { key: "picks", label: "Throughput", unit: "picks/h", color: "#9d8df1", alias: ["picks", "picks_h", "picks_per_h", "throughput"], gaugeMin: 0, gaugeMax: 400, direction: "low", watch: 150, crit: 100, decimals: 0, valueId: "gPick" }
];
const byKey = Object.fromEntries(SIGNALS.map(s => [s.key, s]));
SIGNALS.forEach(s => { s.visible = true; s.current = NaN; s.currentT = null; s.lastState = null; s.shown = NaN; });
const ALIAS = {};
SIGNALS.forEach(s => { ALIAS[s.key] = s.key; s.alias.forEach(a => ALIAS[a] = s.key); ALIAS[s.label.toLowerCase().replace(/\s+/g, "_")] = s.key; });
const RANK = { off: -2, idle: -1, ok: 0, watch: 1, crit: 2 };

function stateOf(sig, v, prev) {
  if (!Number.isFinite(v)) return EMPTY;
  if (sig.idleBelow != null && v < sig.idleBelow) return "idle";
  // Actuator closing: leave OPEN without flagging the rise through the low limit.
  // If the force stalls below the limit, the next sample flags it from OK.
  if (sig.idleBelow != null && prev === "idle") return "ok";
  const band = (sig.gaugeMax - sig.gaugeMin) * 0.02;
  if (sig.direction === "low") {
    if (v <= sig.crit) return "crit";
    if (prev === "crit" || prev === "watch") return v > sig.watch + band ? "ok" : "watch";
    return v <= sig.watch ? "watch" : "ok";
  }
  if (v >= sig.crit) return "crit";
  if (prev === "crit" || prev === "watch") return v < sig.watch - band ? "ok" : "watch";
  return v >= sig.watch ? "watch" : "ok";
}
function fmt(v, d) { return Number.isFinite(v) ? Number(v).toFixed(d == null ? 1 : d) : "–"; }
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
function limitText(s) { return (s.direction === "low" ? "min" : "max") + " " + s.watch + " " + s.unit; }

/* ---------- ring buffers, markers, console, event log ---------- */
const MAX_POINTS = 900;
const buffers = new Map(SIGNALS.map(s => [s.key, []]));
const markers = [];
const logs = [];
const unitEvents = [];
const seenAlerts = new Set();
const MAX_EVENT_ROWS = 60;

function pushLog(msg, level) {
  logs.push({ t: (performance.now() / 1000).toFixed(1), msg, level: level || "info" });
  if (logs.length > 60) logs.shift();
  const el = $("console");
  if (!el) return;
  el.innerHTML = logs.slice(-30).map(l => `<div class="${esc(l.level)}">[${esc(l.t)}s] ${esc(l.msg)}</div>`).join("");
  el.scrollTop = el.scrollHeight;
}
function addUnitEvent(msg, level) {
  unitEvents.unshift({ t: clockOf(performance.now()), msg, level: level || "info" });
  if (unitEvents.length > MAX_EVENT_ROWS) unitEvents.pop();
  renderEventLog();
}
function renderEventLog() {
  const el = $("eventLog");
  if (!el) return;
  if (!unitEvents.length) { el.innerHTML = `<div><span class="ev-msg info">No events yet. The mission model logs picks and limit changes here.</span></div>`; return; }
  el.innerHTML = unitEvents.slice(0, 40).map(e =>
    `<div><span class="ev-time">${esc(e.t)}</span><span class="ev-msg ${esc(e.level)}">${esc(e.msg)}</span></div>`).join("");
}
function pushSample(key, v, t, smooth, forcedState) {
  const s = byKey[key]; if (!s || !Number.isFinite(v)) return false;
  const arr = buffers.get(key);
  const st = forcedState || stateOf(s, v, s.lastState);
  arr.push({ t, v, st }); if (arr.length > MAX_POINTS) arr.shift();
  s.current = v; s.currentT = t;
  if (!smooth || !Number.isFinite(s.shown)) s.shown = v;
  if (!sim.quiet && st !== s.lastState) {
    if (s.lastState !== null && s.lastState !== EMPTY) {
      if (st === "ok") {
        if (s.lastState === "watch" || s.lastState === "crit") {
          pushLog(`${s.label} back to OK (${fmt(v, s.decimals)} ${s.unit})`, "ok");
          addUnitEvent(`${s.label} back to OK · ${fmt(v, s.decimals)} ${s.unit}`, "ok");
        }
      } else if (st === "watch" || st === "crit") {
        pushLog(`${s.label} ${st.toUpperCase()}: ${fmt(v, s.decimals)} ${s.unit} · ${limitText(s)}`, st);
        addUnitEvent(`${s.label} ${st.toUpperCase()}: ${fmt(v, s.decimals)} ${s.unit} · limit ${limitText(s)}`, st);
        markers.push({ t, label: s.label.split(" ")[0], state: st }); if (markers.length > 40) markers.shift();
      }
    }
  }
  s.lastState = st;
  return true;
}

/* ---------- telemetry input: Teleplot text + CSV header rows ---------- */
let pendingHeader = null;
function tokensOf(line) { return line.trim().replace(/^#+\s*/, "").split(/[,\s\t]+/).filter(Boolean); }
function ingestLine(rawLine) {
  const trimmed = String(rawLine || "").trim(); if (!trimmed) return "";
  if (trimmed.startsWith("#")) { pendingHeader = tokensOf(trimmed); pushLog("Header set: " + pendingHeader.join(", "), "info"); return "header: " + pendingHeader.join(", "); }
  const now = performance.now(); let count = 0; const unknown = [];
  const parsePairs = text => {
    for (const part of text.replace(/^>\s*/, "").split(",")) {
      const m = part.trim().match(/^([A-Za-z_][\w \-]*)\s*:\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/);
      if (!m) continue;
      const key = ALIAS[m[1].trim().toLowerCase().replace(/\s+/g, "_")];
      if (!key) { unknown.push(m[1]); continue; }
      if (pushSample(key, Number(m[2]), now)) count++;
    }
  };
  const numericTokens = trimmed.replace(/^>\s*/, "").split(/[,\s\t]+/).filter(x => x !== "");
  const numeric = numericTokens.map(Number);
  const looksNumeric = numeric.length > 0 && numeric.every(Number.isFinite);
  if (looksNumeric && (pendingHeader || !/^>?\s*[A-Za-z_]/.test(trimmed))) {
    const cols = pendingHeader || ["clamp", "temp", "batt", "picks"];
    let start = 0;
    if (/^(t|time|time_ms|time\(ms\)|ms)$/i.test(String(cols[0]))) start = 1;
    for (let i = start; i < cols.length && i < numeric.length; i++) {
      const cname = String(cols[i]).toLowerCase().replace(/[^a-z0-9_]/g, "");
      const key = ALIAS[cname];
      if (!key) { unknown.push(cols[i]); continue; }
      if (pushSample(key, numeric[i], now)) count++;
    }
  } else if (/^>?\s*[A-Za-z_][\w \-]*\s*:/.test(trimmed)) {
    parsePairs(trimmed);
  } else {
    pushLog("Could not parse line: " + trimmed.slice(0, 80), "watch"); return "";
  }
  if (!count) { pushLog("No known signal in line: " + trimmed.slice(0, 80), "watch"); return ""; }
  const msg = `Parsed ${count} value${count === 1 ? "" : "s"}${unknown.length ? " · ignored: " + unknown.join(", ") : ""}`;
  pushLog(msg, unknown.length ? "watch" : "ok");
  return msg;
}

/* ---------- state timeline ---------- */
const strip = $("stateStrip"), sctx = strip.getContext("2d");
let lastStripKey = "";
function drawStrip() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = strip.clientWidth || 600, h = 24;
  if (strip.width !== Math.round(w * dpr) || strip.height !== Math.round(h * dpr)) { strip.width = Math.round(w * dpr); strip.height = Math.round(h * dpr); }
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0); sctx.clearRect(0, 0, w, h);
  const now = performance.now(), span = 24000, t0 = now - span, cols = 120;
  const bucket = new Array(cols).fill("off");
  for (const s of SIGNALS) {
    const arr = buffers.get(s.key); const i0 = lowerBound(arr, t0);
    for (let i = i0; i < arr.length; i++) {
      const p = arr[i]; if (p.t > now) break;
      const b = Math.min(cols - 1, Math.max(0, Math.floor((p.t - t0) / span * cols)));
      const st = p.st || stateOf(s, p.v);
      if (RANK[st] > RANK[bucket[b]]) bucket[b] = st;
    }
  }
  const bw = w / cols;
  for (let b = 0; b < cols; b++) {
    const st = bucket[b];
    sctx.fillStyle = st === "crit" ? C.crit : st === "watch" ? C.watch : st === "ok" ? "#2f6f5f" : st === "idle" ? "#27313e" : "#1a2029";
    sctx.fillRect(b * bw, 0, Math.ceil(bw) + 0.5, h);
  }
  const counts = { ok: 0, idle: 0, watch: 0, crit: 0 };
  bucket.forEach(st => { if (counts[st] != null) counts[st]++; });
  const note = `State timeline, last 24 s · OK ${counts.ok}/${cols} · WATCH ${counts.watch} · CRITICAL ${counts.crit}`;
  if (note !== lastStripKey) { $("stripNote").textContent = note; lastStripKey = note; }
}

/* ---------- statistics + histograms ---------- */
function statsOf(arr) {
  const vals = arr.map(p => p.v).filter(Number.isFinite); if (!vals.length) return null;
  const sorted = vals.slice().sort((a, b) => a - b), n = vals.length;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const mid = Math.floor(n / 2), median = n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const std = Math.sqrt(vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, n));
  return { now: vals[n - 1], min: sorted[0], max: sorted[n - 1], mean, median, std, n };
}
function updateStats() {
  const rows = SIGNALS.map(s => {
    const st = statsOf(buffers.get(s.key)); const d = s.decimals;
    return `<tr><td><span style="color:${s.color}">●</span> ${esc(s.label)}</td>` +
      (st ? [st.now, st.min, st.max, st.mean, st.median, st.std].map(v => `<td>${fmt(v, d)}</td>`).join("") : `<td colspan="6" class="small">waiting</td>`) + `</tr>`;
  }).join("");
  $("stats").innerHTML = `<table class="stats"><thead><tr><th>Signal</th><th>Now</th><th>Min</th><th>Max</th><th>Mean</th><th>Median</th><th>Std</th></tr></thead><tbody>${rows}</tbody></table>`;
  const html = SIGNALS.map(s => {
    const arr = buffers.get(s.key).map(p => p.v).filter(Number.isFinite);
    let lo = s.gaugeMin, hi = s.gaugeMax; if (arr.length) { lo = Math.min(...arr); hi = Math.max(...arr); }
    if (hi <= lo) hi = lo + 1;
    const bins = new Array(20).fill(0);
    for (const v of arr) { const b = Math.min(19, Math.max(0, Math.floor((v - lo) / (hi - lo) * 20))); bins[b]++; }
    const peak = Math.max(1, ...bins);
    return `<div class="hist-row"><span>${esc(s.label)}</span><span>${fmt(lo, s.decimals)} – ${fmt(hi, s.decimals)} ${esc(s.unit)}</span></div>` +
      `<div class="hist" aria-hidden="true">${bins.map(n => `<i class="${n ? "on" : ""}" style="height:${Math.max(2, Math.round(n / peak * 100))}%"></i>`).join("")}</div>`;
  }).join("");
  $("hists").innerHTML = html;
}
