// Ridgeline Run — the renderer: a software 3D camera over the valley, drawn
// on one 2D canvas. No library, no assets: every pixel is computed here.

import { WORLD, CAMERA, PALETTE } from './config.js';
import {
  groundHeight, onRunway, riverX, buildTerrain, buildClouds, buildTrees,
  buildAirfield, terrainColour, shade, fogMix,
} from './world.js';

const FOV_RAD = (CAMERA.fov * Math.PI) / 180;

/** A camera basis built from heading / pitch / roll, looking forward. */
export class Camera {
  constructor() {
    this.pos = { x: 0, y: 0, z: 0 };
    this.f = { x: 0, y: 1, z: 0 };
    this.r = { x: 1, y: 0, z: 0 };
    this.u = { x: 0, y: 0, z: 1 };
    this.focal = 600;
    this.w = 1280;
    this.h = 720;
  }

  /** Aim the camera from `pos`, looking along heading/pitch with roll. */
  aim(pos, heading, pitch, roll, w, h) {
    this.pos = pos;
    this.w = w;
    this.h = h;
    this.focal = (h / 2) / Math.tan(FOV_RAD / 2);
    const sh = Math.sin(heading);
    const ch = Math.cos(heading);
    const sp = Math.sin(pitch);
    const cp = Math.cos(pitch);
    const fx = sh * cp;
    const fy = ch * cp;
    const fz = sp;
    // Right and up before roll, then roll them around the forward axis.
    const rx = ch;
    const ry = -sh;
    const rz = 0;
    const ux = -sh * sp;
    const uy = -ch * sp;
    const uz = cp;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    this.roll = roll;
    this.f = { x: fx, y: fy, z: fz };
    // Rolling right (positive roll) leans the camera's up vector toward its
    // right, so the horizon tips the way a pilot sees it in a right bank.
    this.r = { x: rx * cr - ux * sr, y: ry * cr - uy * sr, z: rz * cr - uz * sr };
    this.u = { x: rx * sr + ux * cr, y: ry * sr + uy * cr, z: rz * sr + uz * cr };
  }

  /** Project a world point to screen. Null when behind the camera. */
  project(x, y, z) {
    const vx = x - this.pos.x;
    const vy = y - this.pos.y;
    const vz = z - this.pos.z;
    const cx = vx * this.r.x + vy * this.r.y + vz * this.r.z;
    const cy = vx * this.f.x + vy * this.f.y + vz * this.f.z;
    const cz = vx * this.u.x + vy * this.u.y + vz * this.u.z;
    if (cy < CAMERA.near) return null;
    const s = this.focal / cy;
    return { x: this.w / 2 + cx * s, y: this.h / 2 - cz * s, d: cy, s };
  }
}

/** Chase camera position: behind and above the plane, eased with the roll. */
export function chaseCamera(flight, w, h) {
  const cam = new Camera();
  const heading = flight.heading;
  const pitch = flight.pitch * 0.55;
  const roll = flight.roll * 0.85;
  const back = CAMERA.chaseBack;
  const up = CAMERA.chaseUp;
  const fx = Math.sin(heading) * Math.cos(pitch);
  const fy = Math.cos(heading) * Math.cos(pitch);
  const fz = Math.sin(pitch);
  const pos = {
    x: flight.x - fx * back,
    y: flight.y - fy * back,
    z: Math.max(flight.z - fz * back + up, groundHeight(flight.x - fx * back, flight.y - fy * back) + 3),
  };
  // Aim at a point ahead of the plane so the nose sits below centre frame.
  const look = {
    x: flight.x + fx * CAMERA.lookAhead,
    y: flight.y + fy * CAMERA.lookAhead,
    z: flight.z + fz * CAMERA.lookAhead,
  };
  const dx = look.x - pos.x;
  const dy = look.y - pos.y;
  const dz = look.z - pos.z;
  const aimHeading = Math.atan2(dx, dy);
  const aimPitch = Math.atan2(dz, Math.hypot(dx, dy));
  cam.aim(pos, aimHeading, aimPitch, roll, w, h);
  return cam;
}

/** Cockpit camera: at the pilot's seat, looking out over the nose. */
export function cockpitCamera(flight, w, h) {
  const cam = new Camera();
  const pos = {
    x: flight.x + Math.sin(flight.heading) * 1.2,
    y: flight.y + Math.cos(flight.heading) * 1.2,
    z: flight.z + 1.1,
  };
  cam.aim(pos, flight.heading, flight.pitch, flight.roll, w, h);
  return cam;
}

// ---------------------------------------------------------------- sky

const SUN_DIR = { x: -0.62, y: -0.45, z: 0.55 }; // low afternoon sun, west

export function drawSky(ctx, cam, w, h, time) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(0.55, PALETTE.skyMid);
  g.addColorStop(0.78, PALETTE.skyHorizon);
  g.addColorStop(1, PALETTE.skyHorizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Sun disc with a soft halo, where the fixed sun direction projects.
  const sun = cam.project(
    cam.pos.x + SUN_DIR.x * 9000,
    cam.pos.y + SUN_DIR.y * 9000,
    cam.pos.z + SUN_DIR.z * 9000,
  );
  if (sun) {
    const r = Math.max(18, h * 0.045);
    const halo = ctx.createRadialGradient(sun.x, sun.y, r * 0.2, sun.x, sun.y, r * 4);
    halo.addColorStop(0, 'rgba(255, 243, 196, 0.85)');
    halo.addColorStop(0.25, 'rgba(255, 230, 160, 0.35)');
    halo.addColorStop(1, 'rgba(255, 230, 160, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sun.x - r * 4, sun.y - r * 4, r * 8, r * 8);
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Haze band hugging the horizon line, rotated with the camera roll: in a
  // right bank the horizon's right end rides up, so the band turns by -roll.
  const pitch = Math.asin(Math.max(-1, Math.min(1, cam.f.z)));
  const horizonY = h / 2 + Math.tan(pitch) * cam.focal;
  ctx.save();
  ctx.translate(w / 2, horizonY);
  ctx.rotate(-(cam.roll || 0));
  const hg = ctx.createLinearGradient(0, -h * 0.06, 0, h * 0.06);
  hg.addColorStop(0, 'rgba(207, 230, 242, 0)');
  hg.addColorStop(0.5, 'rgba(207, 230, 242, 0.55)');
  hg.addColorStop(1, 'rgba(207, 230, 242, 0)');
  ctx.fillStyle = hg;
  ctx.fillRect(-w, -h * 0.06, w * 2, h * 0.12);
  ctx.restore();
}

// ---------------------------------------------------------------- terrain

let terrainCache = null;

export function getTerrain() {
  if (!terrainCache) {
    const t = buildTerrain();
    const quads = [];
    const n = t.grid + 1;
    for (let j = 0; j < t.grid; j++) {
      for (let i = 0; i < t.grid; i++) {
        const x0 = -t.half + i * t.cell;
        const y0 = -t.half + j * t.cell;
        const h00 = t.heights[j * n + i];
        const h10 = t.heights[j * n + i + 1];
        const h01 = t.heights[(j + 1) * n + i];
        const h11 = t.heights[(j + 1) * n + i + 1];
        const cx = x0 + t.cell / 2;
        const cy = y0 + t.cell / 2;
        const hAvg = (h00 + h10 + h01 + h11) / 4;
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00), Math.abs(h11 - h10), Math.abs(h11 - h01)) / t.cell;
        let colour = terrainColour(hAvg, slope, cx, cy);
        quads.push({ x0, y0, x1: x0 + t.cell, y1: y0 + t.cell, h00, h10, h01, h11, cx, cy, hAvg, colour });
      }
    }
    // The runway is its own strip, 52 m wide, laid over the terrain in
    // 50 m slabs: the 100 m terrain cells never line up with it, so it is
    // drawn as a separate mesh on top of the quads.
    const runway = [];
    for (let y = WORLD.runwayY0; y < WORLD.runwayY1; y += 50) {
      runway.push({
        x0: -WORLD.runwayHalfWidth, y0: y, x1: WORLD.runwayHalfWidth, y1: y + 50,
        h: WORLD.runwayAlt + 0.3, colour: PALETTE.runway,
      });
    }
    // The river is a ribbon too, following its winding course, for the
    // same reason: the terrain cells would leave it in dashes.
    const river = [];
    const half = WORLD.size / 2;
    for (let y = -half; y < half; y += 50) {
      const rx = riverX(y);
      const h = Math.min(groundHeight(rx - 30, y), groundHeight(rx + 30, y));
      if (h > 120) continue;
      river.push({
        x0: rx - 42, y0: y, x1: rx + 42, y1: y + 50,
        h: h + 0.3, colour: PALETTE.water,
      });
    }
    // Runway centreline dashes and thresholds, as thin quads.
    const marks = [];
    for (let y = WORLD.runwayY0 + 60; y < WORLD.runwayY1 - 40; y += 80) {
      marks.push({ x0: -2, y0: y, x1: 2, y1: y + 36, h: WORLD.runwayAlt + 0.4, colour: PALETTE.runwayMark });
    }
    for (const ty of [WORLD.runwayY0 + 18, WORLD.runwayY1 - 30]) {
      marks.push({ x0: -20, y0: ty, x1: 20, y1: ty + 10, h: WORLD.runwayAlt + 0.4, colour: PALETTE.runwayMark });
    }
    terrainCache = { quads, marks, runway, river };
  }
  return terrainCache;
}

export function drawTerrain(ctx, cam, w, h) {
  const { quads, marks, runway, river } = getTerrain();
  const px = cam.pos.x;
  const py = cam.pos.y;
  const visible = [];
  for (let q = 0; q < quads.length; q++) {
    const quad = quads[q];
    const dx = quad.cx - px;
    const dy = quad.cy - py;
    const d2 = dx * dx + dy * dy;
    if (d2 > WORLD.maxView * WORLD.maxView) continue;
    // Rough frustum cull: keep quads in front of the camera.
    const fwd = dx * cam.f.x + dy * cam.f.y;
    if (fwd < -260) continue;
    const side = Math.abs(dx * cam.r.x + dy * cam.r.y);
    if (side > fwd * 1.9 + 700) continue;
    visible.push(quad);
  }
  visible.sort((a, b) => {
    const da = (a.cx - px) * (a.cx - px) + (a.cy - py) * (a.cy - py);
    const db = (b.cx - px) * (b.cx - px) + (b.cy - py) * (b.cy - py);
    return db - da;
  });
  for (const quad of visible) {
    const p00 = cam.project(quad.x0, quad.y0, quad.h00);
    const p10 = cam.project(quad.x1, quad.y0, quad.h10);
    const p11 = cam.project(quad.x1, quad.y1, quad.h11);
    const p01 = cam.project(quad.x0, quad.y1, quad.h01);
    if (!p00 && !p10 && !p11 && !p01) continue;
    // A quad straddling the near plane: skip it rather than warp it.
    if (!p00 || !p10 || !p11 || !p01) continue;
    const depth = (p00.d + p10.d + p11.d + p01.d) / 4;
    let colour = quad.colour;
    if (depth > WORLD.fogNear) {
      const t = Math.min(1, (depth - WORLD.fogNear) / (WORLD.fogFar - WORLD.fogNear));
      colour = fogMix(colour, t * 0.85);
    }
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.closePath();
    ctx.fill();
    // Stroke in the same colour: neighbouring quads share edges, and the
    // stroke closes the hairline seams antialiasing leaves between them.
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Flat strips laid over the terrain: the runway, then the river.
  for (const strip of runway) drawStrip(ctx, cam, strip);
  for (const strip of river) drawStrip(ctx, cam, strip);
  // Runway markings on top of the asphalt.
  for (const m of marks) {
    const a = cam.project(m.x0, m.y0, m.h);
    const b = cam.project(m.x1, m.y0, m.h);
    const c = cam.project(m.x1, m.y1, m.h);
    const d = cam.project(m.x0, m.y1, m.h);
    if (!a || !b || !c || !d) continue;
    ctx.fillStyle = m.colour;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }
}

/** One flat quad at a fixed height: a runway slab or a river ribbon. */
function drawStrip(ctx, cam, strip) {
  const a = cam.project(strip.x0, strip.y0, strip.h);
  const b = cam.project(strip.x1, strip.y0, strip.h);
  const c = cam.project(strip.x1, strip.y1, strip.h);
  const d = cam.project(strip.x0, strip.y1, strip.h);
  if (!a || !b || !c || !d) return;
  const depth = (a.d + b.d + c.d + d.d) / 4;
  let colour = strip.colour;
  if (depth > WORLD.fogNear) {
    const t = Math.min(1, (depth - WORLD.fogNear) / (WORLD.fogFar - WORLD.fogNear));
    colour = fogMix(colour, t * 0.85);
  }
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------- scenery

let cloudsCache = null;
let treesCache = null;
const airfield = buildAirfield();

export function drawClouds(ctx, cam) {
  if (!cloudsCache) cloudsCache = buildClouds();
  const list = [];
  for (const c of cloudsCache) {
    const p = cam.project(c.x, c.y, c.z);
    if (!p || p.d > 6500) continue;
    list.push({ c, p });
  }
  list.sort((a, b) => b.p.d - a.p.d);
  for (const { c, p } of list) {
    const alpha = Math.max(0, Math.min(0.85, 1.15 - p.d / 6000));
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    for (const puff of c.puffs) {
      const r = Math.max(2, puff.r * p.s);
      ctx.beginPath();
      ctx.ellipse(p.x + puff.dx * p.s, p.y + puff.dz * p.s, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawTrees(ctx, cam) {
  if (!treesCache) treesCache = buildTrees();
  const list = [];
  for (const t of treesCache) {
    const dx = t.x - cam.pos.x;
    const dy = t.y - cam.pos.y;
    if (dx * dx + dy * dy > 2600 * 2600) continue;
    const p = cam.project(t.x, t.y, t.z);
    if (!p) continue;
    list.push({ t, p });
  }
  list.sort((a, b) => b.p.d - a.p.d);
  for (const { t, p } of list) {
    const h = Math.max(2, t.s * p.s * 1.6);
    const wdt = h * 0.55;
    ctx.fillStyle = '#2c4f2a';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x - wdt / 2, p.y);
    ctx.lineTo(p.x + wdt / 2, p.y);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawAirfield(ctx, cam) {
  for (const hg of airfield.hangars) {
    const c = Math.cos(hg.rot);
    const s = Math.sin(hg.rot);
    const hw = hg.w / 2;
    const hd = hg.d / 2;
    // The base sits on the ground where the hangar stands, not on the
    // runway's altitude: the field slopes away from the strip.
    const baseZ = groundHeight(hg.x, hg.y);
    const corners = [
      [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd],
    ].map(([lx, ly]) => ({ x: hg.x + lx * c - ly * s, y: hg.y + lx * s + ly * c }));
    const base = corners.map((p) => cam.project(p.x, p.y, baseZ));
    const top = corners.map((p) => cam.project(p.x, p.y, baseZ + hg.h));
    if (base.some((p) => !p) || top.some((p) => !p)) continue;
    // Walls: front face and side face, then the roof.
    const faces = [
      { pts: [base[0], base[1], top[1], top[0]], colour: shade('#7d8894', 0.85) },
      { pts: [base[1], base[2], top[2], top[1]], colour: shade('#7d8894', 0.7) },
      { pts: [top[0], top[1], top[2], top[3]], colour: shade('#aab4bd', 1) },
    ];
    for (const f of faces) {
      ctx.fillStyle = f.colour;
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Windsock: a pole and an orange cone pointing into the wind.
  const ws = cam.project(airfield.windsock.x, airfield.windsock.y, WORLD.runwayAlt);
  const wsTop = cam.project(airfield.windsock.x, airfield.windsock.y, WORLD.runwayAlt + 12);
  if (ws && wsTop) {
    ctx.strokeStyle = '#d8d8d8';
    ctx.lineWidth = Math.max(1, 2 * wsTop.s);
    ctx.beginPath();
    ctx.moveTo(ws.x, ws.y);
    ctx.lineTo(wsTop.x, wsTop.y);
    ctx.stroke();
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath();
    ctx.moveTo(wsTop.x, wsTop.y);
    ctx.lineTo(wsTop.x + 14 * wsTop.s, wsTop.y - 2 * wsTop.s);
    ctx.lineTo(wsTop.x + 14 * wsTop.s, wsTop.y + 2 * wsTop.s);
    ctx.closePath();
    ctx.fill();
  }
}

// ---------------------------------------------------------------- rings

export function drawRings(ctx, cam, rings, nextIndex, time) {
  const pulse = 0.75 + 0.25 * Math.sin(time * 5);
  const sorted = rings
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !r.passed)
    .sort((a, b) => {
      const da = (a.r.x - cam.pos.x) ** 2 + (a.r.y - cam.pos.y) ** 2;
      const db = (b.r.x - cam.pos.x) ** 2 + (b.r.y - cam.pos.y) ** 2;
      return db - da;
    });
  for (const { r, i } of sorted) {
    const centre = cam.project(r.x, r.y, r.z);
    if (!centre) continue;
    const isNext = i === nextIndex;
    const colour = isNext ? PALETTE.ringNext : PALETTE.ringLater;
    // A faint guide beam from the ground to the ring, so it can be found.
    const groundP = cam.project(r.x, r.y, groundHeight(r.x, r.y));
    if (groundP) {
      ctx.strokeStyle = isNext ? 'rgba(255,181,46,0.22)' : 'rgba(55,200,232,0.12)';
      ctx.lineWidth = Math.max(1, 3 * centre.s);
      ctx.beginPath();
      ctx.moveTo(groundP.x, groundP.y);
      ctx.lineTo(centre.x, centre.y);
      ctx.stroke();
    }
    const e1x = Math.cos(r.heading);
    const e1y = -Math.sin(r.heading);
    const pts = [];
    const N = 22;
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2;
      const wx = r.x + e1x * Math.cos(a) * r.radius;
      const wy = r.y + e1y * Math.cos(a) * r.radius;
      const wz = r.z + Math.sin(a) * r.radius;
      const p = cam.project(wx, wy, wz);
      pts.push(p);
    }
    if (pts.some((p) => !p)) continue;
    const lw = Math.max(2, Math.min(9, r.radius * centre.s * 0.14));
    ctx.lineJoin = 'round';
    ctx.strokeStyle = colour;
    ctx.globalAlpha = isNext ? 0.35 * pulse + 0.3 : 0.22;
    ctx.lineWidth = lw * 3;
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.globalAlpha = isNext ? pulse : 0.75;
    ctx.lineWidth = lw;
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (r.fuel) {
      // Fuel rings wear a green inner rim.
      ctx.strokeStyle = PALETTE.ringPassed;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = Math.max(1.5, lw * 0.5);
      ctx.beginPath();
      ctx.arc(centre.x, centre.y, Math.max(3, r.radius * centre.s * 0.55), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

// ---------------------------------------------------------------- the plane

export function drawPlane(ctx, w, h, roll, throttle, time) {
  const cx = w / 2;
  const cy = h * 0.54;
  const span = Math.min(w, h) * 0.34;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll * 0.9); // right bank tips the right wing down, as seen from behind
  const scale = span / 340;
  ctx.scale(scale, scale);

  // Pusher propeller disc behind the tail, faint and spinning.
  const propA = 0.05 + 0.03 * Math.sin(time * 40);
  ctx.fillStyle = `rgba(200, 220, 235, ${propA.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, 108, 34, 40, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wings: broad and swept, light on top, with red/green tip lights.
  ctx.fillStyle = PALETTE.planeWing;
  ctx.beginPath();
  ctx.moveTo(-185, 8);
  ctx.quadraticCurveTo(-130, -16, -40, -2);
  ctx.lineTo(40, -2);
  ctx.quadraticCurveTo(130, -16, 185, 8);
  ctx.quadraticCurveTo(185, 34, 120, 40);
  ctx.lineTo(46, 44);
  ctx.lineTo(-46, 44);
  ctx.quadraticCurveTo(-120, 40, -185, 34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.planeTrim;
  ctx.fillRect(-187, 10, 8, 12);
  ctx.fillRect(179, 10, 8, 12);
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath(); ctx.arc(-190, 16, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#34e07a';
  ctx.beginPath(); ctx.arc(190, 16, 5, 0, Math.PI * 2); ctx.fill();

  // Fuselage: a stout courier body, nose away from the camera, tail toward it.
  const body = ctx.createLinearGradient(0, -120, 0, 118);
  body.addColorStop(0, shade(PALETTE.planeBody, 0.75));
  body.addColorStop(0.5, PALETTE.planeBody);
  body.addColorStop(1, shade(PALETTE.planeBody, 1.15));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -122);
  ctx.quadraticCurveTo(26, -96, 32, -52);
  ctx.quadraticCurveTo(36, 0, 36, 62);
  ctx.quadraticCurveTo(36, 96, 26, 112);
  ctx.lineTo(-26, 112);
  ctx.quadraticCurveTo(-36, 96, -36, 62);
  ctx.quadraticCurveTo(-36, 0, -32, -52);
  ctx.quadraticCurveTo(-26, -96, 0, -122);
  ctx.closePath();
  ctx.fill();
  // A pale cheatline down the body, so the fuselage reads as built, not flat.
  ctx.fillStyle = 'rgba(242, 237, 226, 0.85)';
  ctx.fillRect(-3, -108, 6, 200);

  // Canopy bubble.
  ctx.fillStyle = '#bfe6f5';
  ctx.beginPath();
  ctx.ellipse(0, -58, 17, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-5, -68, 6, 12, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Tailplane and fin.
  ctx.fillStyle = PALETTE.planeWing;
  ctx.beginPath();
  ctx.moveTo(-84, 86); ctx.lineTo(84, 86); ctx.lineTo(60, 110); ctx.lineTo(-60, 110);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.planeTrim;
  ctx.beginPath();
  ctx.moveTo(0, 84); ctx.lineTo(0, 138); ctx.lineTo(16, 114); ctx.lineTo(-16, 114);
  ctx.closePath();
  ctx.fill();

  // Registration flash on the wing.
  ctx.fillStyle = '#1f2a3a';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N-77RR', 0, 30);
  ctx.restore();
}

// ---------------------------------------------------------------- cockpit

export function drawCockpit(ctx, w, h, flight, time) {
  // Nose cone peeking over the panel.
  const nx = w / 2;
  const ny = h * 0.83;
  const nose = ctx.createLinearGradient(nx - 60, ny, nx + 60, ny);
  nose.addColorStop(0, shade(PALETTE.planeBody, 0.8));
  nose.addColorStop(0.5, PALETTE.planeBody);
  nose.addColorStop(1, shade(PALETTE.planeBody, 0.8));
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.moveTo(nx - 46, h);
  ctx.quadraticCurveTo(nx - 40, ny - 26, nx, ny - 34);
  ctx.quadraticCurveTo(nx + 40, ny - 26, nx + 46, h);
  ctx.closePath();
  ctx.fill();

  // Instrument panel.
  const panelH = h * 0.2;
  const py = h - panelH;
  ctx.fillStyle = '#141a22';
  ctx.fillRect(0, py, w, panelH);
  ctx.fillStyle = '#232c38';
  ctx.fillRect(0, py, w, 3);

  const gauges = [
    { x: w * 0.22, label: 'ATT', draw: (g, r) => drawAttitude(g, r, flight) },
    { x: w * 0.5, label: 'ALT ft', draw: (g, r) => drawDial(g, r, flight.z * 3.28084, 0, 20000, 'ft') },
    { x: w * 0.78, label: 'SPD kt', draw: (g, r) => drawDial(g, r, flight.speed * 1.94384, 0, 260, 'kt') },
  ];
  for (const g of gauges) {
    const r = Math.min(panelH * 0.36, 46);
    const gy = py + panelH * 0.48;
    ctx.save();
    ctx.translate(g.x, gy);
    g.draw(ctx, r);
    ctx.restore();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 ${Math.max(10, panelH * 0.11)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(g.label, g.x, py + panelH * 0.94);
  }

  // Windshield struts.
  ctx.strokeStyle = '#141a22';
  ctx.lineWidth = Math.max(6, w * 0.008);
  ctx.beginPath();
  ctx.moveTo(w * 0.30, 0);
  ctx.lineTo(w * 0.36, py);
  ctx.moveTo(w * 0.70, 0);
  ctx.lineTo(w * 0.64, py);
  ctx.stroke();
}

function drawAttitude(ctx, r, flight) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(-flight.roll);
  const pitchPx = (flight.pitch / 0.5) * r * 0.7;
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-r, -r - pitchPx, r * 2, r + pitchPx);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r, pitchPx, r * 2, r + pitchPx);
  ctx.strokeStyle = '#eef6fa';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#eef6fa';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.fillRect(-r * 0.45, -2, r * 0.9, 4);
}

function drawDial(ctx, r, value, min, max, unit) {
  ctx.fillStyle = '#0c1219';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#39434f';
  ctx.lineWidth = 2;
  ctx.stroke();
  const frac = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const ang = -Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = PALETTE.hud;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(ang) * r * 0.85, Math.sin(ang) * r * 0.85);
  ctx.stroke();
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold ${Math.max(10, r * 0.32)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), 0, r * 0.42);
}
