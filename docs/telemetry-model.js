/* Fleet reliability console - synthetic mission model, mission UI, render loop, unit control. */
/* ---------- synthetic mission model (labelled demo, seeded) ---------- */
const UNITS = {
  "CP-007": { pace: 1.00, ambient: 27.5, batt0: 74, trim: 0, note: "study unit · nominal pace" },
  "CP-014": { pace: 0.93, ambient: 29.0, batt0: 66, trim: -25, note: "study unit · slower cycle, warmer drive" },
  "CP-003": { pace: 1.06, ambient: 26.5, batt0: 82, trim: 10, note: "study unit · faster cycle" },
  "CP-011": { pace: 0.88, ambient: 30.0, batt0: 58, trim: -40, note: "study unit · slower, derated clamp" }
};
const PHASES = [
  { id: "travel_pick", label: "Travel" },
  { id: "scan", label: "Scan" },
  { id: "clamp", label: "Clamp" },
  { id: "lift", label: "Lift" },
  { id: "travel_place", label: "To pallet" },
  { id: "place", label: "Place" },
  { id: "return", label: "Return" }
];
const PHASE_BASE = { travel_pick: 2.9, scan: 1.5, clamp: 1.6, lift: 2.5, travel_place: 3.1, place: 1.7, return: 2.9 };
const PHASE_TOTAL = Object.values(PHASE_BASE).reduce((a, b) => a + b, 0);
const DUTY = { clamp: Math.round(PHASE_BASE.clamp / PHASE_TOTAL * 100), lift: Math.round(PHASE_BASE.lift / PHASE_TOTAL * 100) };
const TEMP_TARGET = { travel_pick: 57, scan: 49, clamp: 53, lift: 66, travel_place: 59, place: 47, return: 57, charge: 38 };
const DRAIN = { travel_pick: 0.030, scan: 0.012, clamp: 0.020, lift: 0.040, travel_place: 0.030, place: 0.016, return: 0.030, charge: 0 };
let currentUnit = "CP-007";
let faultUntil = 0;
const sim = { t: 0, cycleStart: 0, cycleLen: 16, segs: [], phase: null, caseMass: 12, clamp: 95, temp: 55, batt: 74, picks: 0, pickTimes: [], lastCycle: null, lastPickT: null, picksTotal: 0, charging: false, chargeStart: 0, chargeLen: 45, quiet: true, rng: Math.random, noiseClamp: 0, noiseTemp: 0, noiseBatt: 0, noisePicks: 0, backfillPicks: [] };

function hashSeed(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss() { let u = 0, v = 0; while (!u) u = sim.rng(); while (!v) v = sim.rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function arNoise(prev, sigma, rho) { return rho * prev + gauss() * sigma; }

function newCycle() {
  const u = UNITS[currentUnit];
  let t = 0; const segs = [];
  for (const p of PHASES) {
    const dur = PHASE_BASE[p.id] * u.pace * (0.9 + 0.2 * sim.rng());
    segs.push({ id: p.id, label: p.label, t0: t, t1: t + dur });
    t += dur;
  }
  sim.segs = segs; sim.cycleLen = t; sim.caseMass = 6 + sim.rng() * 16;
}
function phaseNow() {
  if (sim.charging) return { id: "charge", label: "Charge", el: sim.t - sim.chargeStart, total: sim.chargeLen };
  const el = sim.t - sim.cycleStart;
  const seg = sim.segs.find(s => el >= s.t0 && el < s.t1) || sim.segs[sim.segs.length - 1];
  return { id: seg.id, label: seg.label, el, total: sim.cycleLen, seg };
}
function missionStep(dt, t) {
  const u = UNITS[currentUnit];
  /* Active halt on this unit: mission paused, picks drop to zero for the fault trace. */
  if (typeof loopHaltedHere === "function" && loopHaltedHere()) {
    sim.picks = 0;
    pushSample("picks", 0, t, true, "crit");
    return;
  }
  sim.t += dt;
  if (sim.charging) {
    sim.batt = Math.min(100, sim.batt + 0.16 * dt);
    if (sim.batt >= 88) {
      sim.charging = false; sim.cycleStart = sim.t; newCycle();
      if (!sim.quiet) addUnitEvent("Charge complete · mission resumed", "ok");
    }
    signalsStep(dt, t, u, phaseNow(), true);
    return;
  }
  let guard = 0;
  while (!sim.charging && sim.t >= sim.cycleStart + sim.cycleLen && guard++ < 4) {
    sim.cycleStart += sim.cycleLen;
    sim.pickTimes.push(t); if (sim.pickTimes.length > 120) sim.pickTimes.shift();
    sim.picksTotal++; sim.lastCycle = sim.cycleLen; sim.lastPickT = t;
    if (sim.quiet) sim.backfillPicks.push({ t, n: sim.picksTotal, cycle: sim.cycleLen });
    else addUnitEvent(`Pick #${sim.picksTotal} complete · cycle ${sim.cycleLen.toFixed(1)} s · ${Math.round(3600 / sim.cycleLen)} picks/h`, "ok");
    if (sim.batt <= 20) {
      sim.charging = true; sim.chargeStart = sim.t;
      if (!sim.quiet) addUnitEvent("Battery 20% · mission paused for charging", "watch");
      break;
    }
    newCycle();
  }
  signalsStep(dt, t, u, phaseNow(), false);
}
function signalsStep(dt, t, u, ph, charging) {
  sim.phase = ph;
  const id = ph.id;
  const fault = faultUntil > 0 && t < faultUntil;
  const segDur = ph.seg ? (ph.seg.t1 - ph.seg.t0) : 1;
  const holding = id === "lift" || id === "travel_place" || (id === "place" && ph.el - (ph.seg ? ph.seg.t0 : 0) < segDur * 0.5);
  let clampTarget = 0;
  if (fault && holding) clampTarget = 918 + 9 * Math.sin(sim.t * 2.2);
  else if (id === "clamp") {
    const base = 1195 + 3.8 * sim.caseMass + u.trim;
    clampTarget = base * (ph.el - (ph.seg ? ph.seg.t0 : 0) < segDur * 0.45 ? 1.045 : 1.0);
  } else if (holding) {
    clampTarget = 1212 + 3.8 * sim.caseMass + u.trim + (id === "lift" ? 12 * Math.sin(sim.t * 1.7) : 0);
  }
  if (clampTarget <= 0) sim.clamp += (95 - sim.clamp) * Math.min(1, dt / 0.24);
  else sim.clamp += (clampTarget - sim.clamp) * Math.min(1, dt / 0.28);
  sim.noiseClamp = arNoise(sim.noiseClamp, 5.5, 0.86);
  const clampV = Math.max(0, sim.clamp + sim.noiseClamp);
  // Clamp state follows the actuator command, not raw value crossings:
  // opening is OPEN, closing is OK unless a fault holds it below the limit.
  let clampState = null;
  if (clampTarget <= 0) clampState = "idle";
  else if (id === "clamp") {
    if (clampV < byKey.clamp.idleBelow) clampState = "idle";
    else if (fault && ph.el - (ph.seg ? ph.seg.t0 : 0) > segDur * 0.3) clampState = clampV <= byKey.clamp.crit ? "crit" : (clampV <= byKey.clamp.watch ? "watch" : "ok");
    else clampState = "ok";
  }
  pushSample("clamp", clampV, t, true, clampState);

  const tempTarget = (TEMP_TARGET[id] != null ? TEMP_TARGET[id] : 50) + (u.ambient - 27.5) + (fault ? 7 : 0);
  const tau = tempTarget > sim.temp ? 38 : 58;
  sim.temp += (tempTarget - sim.temp) * (1 - Math.exp(-dt / tau));
  sim.noiseTemp = arNoise(sim.noiseTemp, 0.09, 0.9);
  pushSample("temp", sim.temp + sim.noiseTemp, t, true);

  const drain = (DRAIN[id] != null ? DRAIN[id] : 0.015) * (fault ? 1.25 : 1);
  sim.batt = Math.max(0, sim.batt - drain * dt);
  sim.noiseBatt = arNoise(sim.noiseBatt, 0.02, 0.9);
  pushSample("batt", Math.max(0, Math.min(100, sim.batt + sim.noiseBatt)), t, true);

  const recent = sim.pickTimes.filter(x => x >= t - 60000 && x <= t).length;
  const raw = charging ? recent * 60 : recent * 60;
  sim.picks += (raw - sim.picks) * Math.min(1, dt / 2.5);
  sim.noisePicks = arNoise(sim.noisePicks, 1.4, 0.9);
  pushSample("picks", Math.max(0, sim.picks + sim.noisePicks), t, true);
}

/* ---------- mission + unit UI ---------- */
let phaseBuilt = false;
function buildPhaseList() {
  const el = $("phaseList"); if (!el) return;
  el.innerHTML = PHASES.map(p => `<li data-phase="${p.id}">${esc(p.label)}</li>`).join("") + `<li data-phase="charge">Charge</li>`;
  phaseBuilt = true;
}
const missionCache = {};
function setText(id, text) {
  if (missionCache[id] === text) return;
  const el = $(id); if (!el) return;
  el.textContent = text; missionCache[id] = text;
}
function computeAlarm() {
  const now = performance.now();
  if (typeof loopHalt === "function") {
    const lh = loopHalt();
    if (lh) {
      const d = typeof CONSOLE_MODES === "object" ? CONSOLE_MODES[lh.mode] : null;
      const hu = lh.unit || "CP-007";
      if (hu === currentUnit) return { level: "crit", text: `SYSTEM HALT: ${d ? d.label : lh.mode} on ${currentUnit} · ${d ? d.subsystem : "diagnosis ready"}` };
      return { level: "crit", text: `FLEET HALT: ${hu} stopped · ${d ? d.label : lh.mode} · viewing ${currentUnit}` };
    }
  }
  if (faultUntil && now < faultUntil) return { level: "crit", text: `ALARM: vacuum loss on ${currentUnit} (synthetic fault)` };
  for (const s of SIGNALS) {
    if (s.lastState === "crit") return { level: "crit", text: `ALARM: ${s.label} ${s.direction==="high"?"above":"below"} limit on ${currentUnit}` };
  }
  if (apiLive) {
    const a = lastApiAlerts.find(x => String(x.asset_id) === currentUnit);
    if (a && a.status === "CRITICAL") return { level: "crit", text: `ALARM: ${a.top_mode || "critical"} on ${a.asset_id}, health ${a.health_score}` };
    if (a && a.status === "WATCH") return { level: "watch", text: `WATCH: ${a.top_mode || "degraded"} on ${a.asset_id}, health ${a.health_score}` };
  }
  for (const s of SIGNALS) {
    if (s.lastState === "watch") return { level: "watch", text: `WATCH: ${s.label} near limit on ${currentUnit}` };
  }
  return { level: "ok", text: `OK: ${currentUnit} nominal` };
}
function updateMission() {
  if (!phaseBuilt) buildPhaseList();
  const now = performance.now();
  if (faultUntil && now >= faultUntil) {
    faultUntil = 0;
    const fb = $("btnFault"); if (fb) fb.setAttribute("aria-pressed", "false");
  }
  const ph = sim.phase || phaseNow();
  const activeIdx = PHASES.findIndex(p => p.id === ph.id);
  document.querySelectorAll("#phaseList li").forEach((li, i) => {
    const on = li.dataset.phase === ph.id;
    li.classList.toggle("active", on);
    li.classList.toggle("done", activeIdx >= 0 && i < activeIdx);
  });
  const fill = $("cycleFill");
  if (fill) {
    const frac = ph.id === "charge" ? 1 : Math.min(1, Math.max(0, ph.el / (ph.total || sim.cycleLen)));
    const w = (frac * 100).toFixed(1) + "%";
    if (missionCache.fill !== w) { fill.style.width = w; missionCache.fill = w; }
  }
  const alarm = computeAlarm();
  const chip = $("alarmState");
  if (chip && missionCache.alarm !== alarm.text + alarm.level) {
    chip.textContent = alarm.text;
    chip.className = "alarm-chip " + alarm.level;
    missionCache.alarm = alarm.text + alarm.level;
  }
  setText("unitNote", UNITS[currentUnit].note);
  setText("cycleTime", sim.lastCycle ? sim.lastCycle.toFixed(1) + " s" : "–");
  setText("pickTotal", String(sim.picksTotal));
  setText("lastPick", sim.lastPickT != null ? clockOf(sim.lastPickT) : "–");
  const haltedNow = typeof loopHaltedHere === "function" && loopHaltedHere();
  setText("dutyClamp", haltedNow ? "0% · halted" : DUTY.clamp + "% of cycle");
  setText("dutyLift", haltedNow ? "0% · halted" : DUTY.lift + "% of cycle");
  const battV = byKey.batt.current;
  setText("battMeta", Number.isFinite(battV) ? fmt(battV, 0) + " %" + (sim.charging ? " · charging" : "") : "–");
  const updated = clockOf(now);
  setText("feedMeta", (apiLive ? "synthetic signals · local API fleet snapshot" : "synthetic feed") + " · " + currentUnit + " · " + updated);
}
let motionReducedCache = false;

/* ---------- render loop ---------- */
let raf = null, lastHeavy = -1000, lastFrame = 0;
function shouldAnimate() { return !motionReduced() && !frozen && !document.hidden && follow; }
function scheduleRender() { if (raf) return; raf = requestAnimationFrame(frame); }
function frame(ts) {
  raf = null;
  const dt = lastFrame ? Math.min(80, Math.max(8, ts - lastFrame)) : 16; lastFrame = ts;
  drawChart(); updateGauges(dt); drawStrip(); updateMission(); paintMode();
  if (ts - lastHeavy > 500) { lastHeavy = ts; updateStats(); }
  if (shouldAnimate()) scheduleRender(); else lastFrame = 0;
}

/* ---------- simulation unit control ---------- */
function resetUnit(name, initial) {
  if (!UNITS[name]) name = "CP-007";
  currentUnit = name;
  const sel = $("unitSel"); if (sel) sel.value = name;
  const u = UNITS[name];
  for (const arr of buffers.values()) arr.length = 0;
  markers.length = 0;
  if (!initial) { unitEvents.length = 0; }
  faultUntil = 0;
  const fb = $("btnFault"); if (fb) fb.setAttribute("aria-pressed", "false");
  Object.assign(sim, {
    t: 0, cycleStart: 0, cycleLen: 16, segs: [], phase: null, caseMass: 12,
    clamp: 95, temp: 52 + (u.ambient - 27.5), batt: u.batt0, picks: 0, pickTimes: [],
    lastCycle: null, lastPickT: null, picksTotal: 0, charging: false, chargeStart: 0,
    quiet: true, rng: mulberry32(hashSeed("warehouse-demo|" + name)),
    noiseClamp: 0, noiseTemp: 0, noiseBatt: 0, noisePicks: 0, backfillPicks: []
  });
  for (const k in missionCache) delete missionCache[k];
  SIGNALS.forEach(s => { s.current = NaN; s.currentT = null; s.lastState = null; s.shown = NaN; });
  viewSpan = DEFAULT_SPAN; follow = true; autoscale = true; hover = null;
  newCycle();
  const boot = performance.now();
  for (let i = 0; i < 450; i++) missionStep(0.2, boot - (450 - i) * 200);
  sim.quiet = false;
  for (const p of sim.backfillPicks.slice(-4)) {
    unitEvents.unshift({ t: clockOf(p.t), msg: `Pick #${p.n} complete · cycle ${p.cycle.toFixed(1)} s · ${Math.round(3600 / p.cycle)} picks/h`, level: "ok" });
  }
  renderEventLog();
  if (!initial) addUnitEvent(`Switched demo unit to ${name} · ${u.note}`, "info");
  scheduleRender();
}
function injectFault() {
  if (faultUntil && performance.now() < faultUntil) { faultUntil = 0; addUnitEvent("Synthetic fault cleared by operator", "info"); }
  else {
    faultUntil = performance.now() + 11000;
    addUnitEvent(`Synthetic fault injected: vacuum loss on ${currentUnit} · clamp target derated for 11 s`, "crit");
    pushLog(`Fault injection: vacuum loss on ${currentUnit} · clamp limit ${limitText(byKey.clamp)}`, "crit");
  }
  $("btnFault").setAttribute("aria-pressed", String(!!faultUntil));
  scheduleRender();
}
function genTick() {
  if (frozen || document.hidden) return;
  missionStep(0.2, performance.now());
  if (!follow || motionReduced()) scheduleRender();
}
