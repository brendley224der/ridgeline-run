// Ridgeline Run — the game: a courier plane, three sorties over one valley,
// rings to thread and a runway to come home to. Keyboard and mouse, desktop
// browser, static files, no network. Fly with the arrow keys, throttle with
// W/S, steer with the mouse while its button is held.

import { SORTIES, PLANE, BEST_KEY, PALETTE, FONT } from './config.js';
import { newFlight, stepFlight, ringCheck, fmtHeading } from './physics.js';
import { buildRings, groundHeight } from './world.js';
import {
  chaseCamera, cockpitCamera, drawSky, drawTerrain, drawClouds,
  drawTrees, drawAirfield, drawRings, drawPlane, drawCockpit,
} from './render.js';
import { drawHud } from './hud.js';
import { attachInput, readControl } from './input.js';
import {
  unlockAudio, updateEngine, ringChime, landFanfare, crashThud, warnBeep, toggleMute,
} from './audio.js';
import { applyShot, SHOT_TIME } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const g = {
  mode: 'title',           // title | briefing | flying | landed | crashed | complete
  sortieIndex: 0,
  sortie: SORTIES[0],
  rings: [],
  nextRing: 0,
  flight: newFlight(SORTIES[0].fuel),
  score: 0,                // this sortie
  totalScore: 0,           // the campaign
  landedBonus: 0,
  time: 0,                 // sortie clock, seconds
  messages: [],
  cameraMode: 'chase',     // chase | cockpit
  shotMode: false,
  muted: false,
  best: 0,
  warnCooldown: 0,
};

try {
  g.best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
} catch {
  g.best = 0;
}

let W = 1280;
let H = 720;
let dpr = 1;

function resize() {
  dpr = Math.min(1.5, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function say(text, colour, big, ttl) {
  g.messages.push({ text, colour: colour || PALETTE.text, big: !!big, alpha: 1, ttl: ttl || 2.6 });
}

function startSortie(index) {
  g.sortieIndex = index;
  g.sortie = SORTIES[index];
  g.rings = buildRings(g.sortie);
  g.nextRing = 0;
  g.flight = newFlight(g.sortie.fuel);
  g.score = 0;
  g.time = 0;
  g.messages = [];
  g.mode = 'briefing';
  statusEl.textContent = `${g.sortie.name}. ${g.sortie.briefing}`;
}

function nextRingInfo() {
  if (g.nextRing >= g.rings.length) return null;
  const r = g.rings[g.nextRing];
  const f = g.flight;
  const dx = r.x - f.x;
  const dy = r.y - f.y;
  const dz = r.z - f.z;
  const dist = Math.hypot(dx, dy, dz);
  // Bearing to the ring relative to the nose, -PI..PI.
  const bearing = Math.atan2(dx, dy);
  let angle = bearing - f.heading;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return { dist, angle, index: g.nextRing, total: g.rings.length, fuel: r.fuel };
}

function fmtClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function update(dt) {
  const f = g.flight;
  g.warnCooldown = Math.max(0, g.warnCooldown - dt);
  for (const m of g.messages) {
    m.ttl -= dt;
    if (m.ttl < 0.8) m.alpha = Math.max(0, m.ttl / 0.8);
  }
  g.messages = g.messages.filter((m) => m.ttl > 0);

  if (g.mode !== 'flying') {
    updateEngine(f.throttle, f.speed, false);
    return;
  }

  g.time += dt;
  const ctl = readControl();
  // Throttle on W/S (Shift/Ctrl, E/Q work too): eased, 0..1.
  if (ctl.throttleUp) f.throttle = Math.min(1, f.throttle + 0.65 * dt);
  if (ctl.throttleDown) f.throttle = Math.max(0, f.throttle - 0.65 * dt);

  const event = stepFlight(f, { pitch: ctl.pitch, roll: ctl.roll, throttle: f.throttle }, g.sortie.wind, dt);
  updateEngine(f.throttle, f.speed, true);

  if (event === 'stall' && g.warnCooldown <= 0) {
    warnBeep();
    g.warnCooldown = 0.7;
  }
  if (event === 'bounce') {
    say('TOO HARD — SHE BOUNCED', PALETTE.hudRed, false, 2.2);
  }
  if (event === 'landed') {
    const timeBonus = Math.max(0, Math.round(240 - g.time * 1.5));
    const fuelBonus = Math.round(f.fuel * 2);
    g.landedBonus = PLANE.landScore + timeBonus + fuelBonus;
    g.score += g.landedBonus;
    g.totalScore += g.score;
    landFanfare();
    g.mode = 'landed';
    statusEl.textContent = `${g.sortie.name} complete. Score ${g.score}.`;
    if (g.totalScore > g.best) {
      g.best = g.totalScore;
      try { localStorage.setItem(BEST_KEY, String(g.best)); } catch { /* private mode */ }
    }
    return;
  }
  if (event === 'crash') {
    crashThud();
    g.mode = 'crashed';
    statusEl.textContent = `Crashed. ${f.crashReason}`;
    return;
  }

  // Rings: only the next one counts.
  if (g.nextRing < g.rings.length) {
    const ring = g.rings[g.nextRing];
    if (ringCheck(f, ring)) {
      ring.passed = true;
      g.score += PLANE.ringScore;
      g.totalScore += PLANE.ringScore;
      if (ring.fuel) {
        f.fuel = Math.min(100, f.fuel + PLANE.fuelRingBonus);
        say(`FUEL RING  +${PLANE.fuelRingBonus}%`, PALETTE.hudGreen, false, 2.2);
      } else {
        say(`RING ${g.nextRing + 1}  +${PLANE.ringScore}`, PALETTE.hudAmber, false, 1.8);
      }
      ringChime(ring.fuel);
      g.nextRing++;
      if (g.nextRing >= g.rings.length) {
        say('ALL RINGS — LAND ON RUNWAY 18', PALETTE.hudGreen, true, 3.5);
        statusEl.textContent = 'All rings cleared. Land on the runway.';
      }
    }
  }

  // Out of fuel with no speed left and nowhere to land: the sortie ends.
  if (f.fuel <= 0 && f.speed < 14 && f.z - groundHeight(f.x, f.y) < 25 && !f.landed) {
    f.crashed = true;
    f.crashReason = 'Out of fuel — she glided down into the valley.';
    crashThud();
    g.mode = 'crashed';
  }
}

function warnings() {
  const f = g.flight;
  const out = [];
  if (g.mode === 'flying') {
    if (f.airborne && f.speed < PLANE.stallSpeed) out.push('STALL');
    if (f.fuel < 25) out.push('LOW FUEL');
    const agl = f.z - groundHeight(f.x, f.y);
    if (f.airborne && agl < 45 && f.vs < -4) out.push('PULL UP');
  }
  return out;
}

function render() {
  const f = g.flight;
  const cam = g.cameraMode === 'cockpit' ? cockpitCamera(f, W, H) : chaseCamera(f, W, H);
  drawSky(ctx, cam, W, H, g.time);
  drawTerrain(ctx, cam, W, H);
  drawAirfield(ctx, cam);
  drawTrees(ctx, cam);
  drawRings(ctx, cam, g.rings, g.nextRing, g.time);
  drawClouds(ctx, cam);
  if (g.cameraMode === 'chase') {
    if (g.mode !== 'crashed') drawPlane(ctx, W, H, f.roll, f.throttle, g.time);
  } else {
    drawCockpit(ctx, W, H, f, g.time);
  }

  const hudState = {
    flight: f,
    score: g.totalScore,
    clock: fmtClock(g.time),
    sortieName: g.sortie.name,
    objective: g.nextRing < g.rings.length
      ? `Thread ring ${g.nextRing + 1} of ${g.rings.length}`
      : 'Land on runway 18',
    nextRing: g.mode === 'flying' ? nextRingInfo() : null,
    cameraMode: g.cameraMode,
    messages: g.messages,
    warnings: warnings(),
    warnBlink: Math.floor(g.time * 3) % 2 === 0,
    showMarker: g.mode === 'flying' && g.cameraMode === 'chase',
  };
  drawHud(ctx, W, H, hudState);

  if (g.mode === 'title') drawTitle();
  if (g.mode === 'briefing') drawBriefing();
  if (g.mode === 'landed') drawLanded();
  if (g.mode === 'crashed') drawCrashed();
  if (g.mode === 'complete') drawComplete();
}

function dimScreen(alpha) {
  ctx.fillStyle = `rgba(6, 14, 24, ${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function centred(text, y, size, colour, weight) {
  ctx.fillStyle = colour || PALETTE.text;
  ctx.font = `${weight || 700} ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, y);
}

function drawTitle() {
  dimScreen(0.35);
  centred('RIDGELINE RUN', H * 0.30, Math.min(84, W * 0.07), PALETTE.text, 800);
  centred('A courier flight over the valley — thread the rings, mind the fuel, bring her home.', H * 0.30 + 44, 19, PALETTE.muted, 500);
  const blink = g.shotMode ? 1 : (Math.floor(g.time * 1.4) % 2 === 0 ? 1 : 0.25);
  ctx.globalAlpha = blink;
  centred('PRESS ENTER TO FLY', H * 0.52, 26, PALETTE.hudAmber, 700);
  ctx.globalAlpha = 1;
  centred('Arrows fly  ·  W / S throttle  ·  hold the mouse button to steer', H * 0.60, 17, PALETTE.text, 500);
  centred('V camera  ·  P pause  ·  M mute  ·  R restart sortie', H * 0.60 + 26, 17, PALETTE.text, 500);
  centred('Three sorties. Rings pay 100. A clean landing pays 400 and more.', H * 0.60 + 52, 17, PALETTE.muted, 500);
  if (g.best > 0) centred(`BEST CAMPAIGN  ${g.best.toLocaleString('en-US')}`, H * 0.60 + 92, 17, PALETTE.hudGreen, 700);
}

function drawBriefing() {
  dimScreen(0.45);
  centred(g.sortie.name.toUpperCase(), H * 0.32, 40, PALETTE.text, 800);
  centred(g.sortie.briefing, H * 0.32 + 40, 19, PALETTE.muted, 500);
  centred(`${g.rings.length} rings  ·  fuel ${g.sortie.fuel}%  ·  wind ${g.sortie.wind} m/s`, H * 0.32 + 74, 17, PALETTE.hudAmber, 600);
  const blink = g.shotMode ? 1 : (Math.floor(g.time * 1.4) % 2 === 0 ? 1 : 0.25);
  ctx.globalAlpha = blink;
  centred('PRESS ENTER — THROTTLE UP AND GO', H * 0.52, 24, PALETTE.hudAmber, 700);
  ctx.globalAlpha = 1;
}

function drawLanded() {
  dimScreen(0.35);
  centred('SORTIE COMPLETE', H * 0.30, 46, PALETTE.hudGreen, 800);
  centred(`Landing bonus  +${g.landedBonus}   ·   sortie score  ${g.score}   ·   campaign  ${g.totalScore}`, H * 0.30 + 42, 19, PALETTE.text, 600);
  const next = g.sortieIndex + 1 < SORTIES.length;
  centred(
    next ? 'PRESS ENTER FOR THE NEXT SORTIE' : 'PRESS ENTER FOR THE CAMPAIGN TOTAL',
    H * 0.52, 24, PALETTE.hudAmber, 700,
  );
}

function drawCrashed() {
  dimScreen(0.5);
  centred('DOWN IN THE VALLEY', H * 0.30, 46, PALETTE.hudRed, 800);
  centred(g.flight.crashReason, H * 0.30 + 42, 19, PALETTE.text, 500);
  centred(`Campaign score so far  ${g.totalScore}`, H * 0.30 + 74, 17, PALETTE.muted, 600);
  centred('PRESS R TO FLY THIS SORTIE AGAIN', H * 0.52, 24, PALETTE.hudAmber, 700);
}

function drawComplete() {
  dimScreen(0.45);
  centred('CAMPAIGN COMPLETE', H * 0.30, 46, PALETTE.hudGreen, 800);
  centred('Three sorties flown. The valley is yours.', H * 0.30 + 42, 19, PALETTE.muted, 500);
  centred(`FINAL SCORE  ${g.totalScore.toLocaleString('en-US')}`, H * 0.42, 30, PALETTE.text, 800);
  centred(`BEST  ${g.best.toLocaleString('en-US')}`, H * 0.42 + 38, 18, PALETTE.hudGreen, 700);
  centred('PRESS ENTER TO FLY IT ALL AGAIN', H * 0.56, 22, PALETTE.hudAmber, 700);
}

// ---------------------------------------------------------------- actions

function confirm() {
  unlockAudio();
  if (g.mode === 'title') {
    startSortie(0);
    return;
  }
  if (g.mode === 'briefing') {
    g.mode = 'flying';
    g.flight.throttle = 0.55;
    statusEl.textContent = 'Flying. Thread the rings, then land on runway 18.';
    return;
  }
  if (g.mode === 'landed') {
    if (g.sortieIndex + 1 < SORTIES.length) startSortie(g.sortieIndex + 1);
    else g.mode = 'complete';
    return;
  }
  if (g.mode === 'complete') {
    g.totalScore = 0;
    startSortie(0);
  }
}

attachInput(canvas, {
  onPause: () => {
    if (g.mode === 'flying') {
      g.mode = 'paused';
      say('PAUSED — P TO RESUME', PALETTE.hudAmber, true, 99);
    } else if (g.mode === 'paused') {
      g.mode = 'flying';
      g.messages = [];
    }
  },
  onCamera: () => {
    g.cameraMode = g.cameraMode === 'chase' ? 'cockpit' : 'chase';
  },
  onMute: () => { g.muted = toggleMute(); },
  onRestart: () => {
    if (g.mode === 'flying' || g.mode === 'crashed' || g.mode === 'paused') startSortie(g.sortieIndex);
  },
  onConfirm: confirm,
});

canvas.addEventListener('mousedown', unlockAudio);
window.addEventListener('keydown', unlockAudio, { once: true });

// ---------------------------------------------------------------- boot

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  startSortie(0);
  if (applyShot(g, shot)) {
    g.mode = shot === 'start' ? 'title' : g.mode;
  }
}

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
let frames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!g.shotMode) g.time += dt;
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < 5) {
    if (g.mode === 'flying' || g.mode === 'paused') update(STEP);
    else if (g.mode === 'title' || g.mode === 'briefing') update(STEP);
    acc -= STEP;
    n++;
  }
  if (g.mode === 'paused') {
    // Frozen world, but keep the frame coming so the pause reads.
  }
  render();
  frames++;
  // Kept current every frame so a test driver (or a screenshot script)
  // can read the live state at any moment.
  window.__ridgeline = { ready: frames >= 3, mode: g.mode, score: g.totalScore };
}

requestAnimationFrame(frame);
