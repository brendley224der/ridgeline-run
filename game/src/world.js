// Ridgeline Run — the valley: terrain height, the runway, ring courses,
// clouds, trees and the river. Everything is a pure function of the seed,
// so the world never changes between loads.

import { WORLD, PALETTE, PLANE } from './config.js';
import { fbm, hash2, mulberry32 } from './random.js';

const SEED = 20261126;
const HALF = WORLD.size / 2;
const GRID = Math.round(WORLD.size / WORLD.cell); // 64 cells a side

/** Height of the ground at world (x, y), metres above sea level. */
export function groundHeight(x, y) {
  // Valley floor: flat near the runway line, hills rising to the sides.
  const valley = Math.min(1, Math.abs(x) / 700);
  const edge = Math.min(1, (Math.abs(x) + Math.abs(y)) / 4200);
  const hills = fbm(x / 900 + 11, y / 900 + 5, SEED);
  const ridge = fbm(x / 420 + 31, y / 420 + 17, SEED + 55);
  let h = WORLD.runwayAlt + hills * 130 * valley + ridge * ridge * 260 * edge;
  // The runway strip itself is dead flat.
  if (Math.abs(x) < WORLD.runwayHalfWidth + 60 && y > WORLD.runwayY0 - 80 && y < WORLD.runwayY1 + 80) {
    const t = Math.min(1, (Math.abs(x) - WORLD.runwayHalfWidth) / 60);
    h = WORLD.runwayAlt + (h - WORLD.runwayAlt) * t * t;
  }
  return h;
}

/** Is (x, y) on the paved runway strip? */
export function onRunway(x, y) {
  return Math.abs(x) <= WORLD.runwayHalfWidth && y >= WORLD.runwayY0 && y <= WORLD.runwayY1;
}

/** The river winds down the west side of the valley. */
export function riverX(y) {
  return -1150 + 320 * Math.sin(y / 900) + 140 * Math.sin(y / 310 + 2);
}

/** Build the terrain grid once: heights at every lattice point. */
export function buildTerrain() {
  const heights = new Float32Array((GRID + 1) * (GRID + 1));
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      heights[j * (GRID + 1) + i] = groundHeight(-HALF + i * WORLD.cell, -HALF + j * WORLD.cell);
    }
  }
  return { heights, grid: GRID, half: HALF, cell: WORLD.cell };
}

function ringCourse(waypoints, count) {
  // Walk the waypoint polyline and drop `count` rings evenly along it.
  const pts = [];
  let total = 0;
  const segs = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    segs.push({ a, b, len });
    total += len;
  }
  for (let k = 0; k < count; k++) {
    const target = (total * (k + 0.5)) / count;
    let walked = 0;
    for (const s of segs) {
      if (walked + s.len >= target || s === segs[segs.length - 1]) {
        const t = Math.min(1, Math.max(0, (target - walked) / s.len));
        const x = s.a[0] + (s.b[0] - s.a[0]) * t;
        const y = s.a[1] + (s.b[1] - s.a[1]) * t;
        const z = s.a[2] + (s.b[2] - s.a[2]) * t;
        // Face the ring along the course direction.
        const dx = s.b[0] - s.a[0];
        const dy = s.b[1] - s.a[1];
        const heading = Math.atan2(dx, dy);
        pts.push({ x, y, z, heading, radius: PLANE.ringRadius, passed: false, fuel: (k + 1) % 3 === 0 });
        break;
      }
      walked += s.len;
    }
  }
  return pts;
}

/** Rings for one sortie: count depends on the briefing length. */
export function buildRings(sortie) {
  const count = sortie.waypoints.length >= 10 ? 8 : 6;
  return ringCourse(sortie.waypoints, count);
}

/** Scattered clouds: fixed positions, drawn as soft billboards. */
export function buildClouds() {
  const rng = mulberry32(SEED + 7);
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    const x = (rng() * 2 - 1) * 3000;
    const y = (rng() * 2 - 1) * 3000;
    const z = 520 + rng() * 260;
    const s = 90 + rng() * 160;
    const puffs = [];
    const n = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < n; p++) {
      puffs.push({ dx: (rng() * 2 - 1) * s * 0.55, dz: (rng() * 2 - 1) * s * 0.16, r: s * (0.32 + rng() * 0.3) });
    }
    clouds.push({ x, y, z, s, puffs });
  }
  return clouds;
}

/** Trees on the low ground, kept off the runway and the river. */
export function buildTrees() {
  const rng = mulberry32(SEED + 21);
  const trees = [];
  let tries = 0;
  while (trees.length < 320 && tries < 4000) {
    tries++;
    const x = (rng() * 2 - 1) * 2900;
    const y = (rng() * 2 - 1) * 2900;
    if (onRunway(x, y)) continue;
    if (Math.abs(x - riverX(y)) < 55) continue;
    const h = groundHeight(x, y);
    if (h > 150) continue;
    const clump = hash2(Math.floor(x / 260), Math.floor(y / 260), SEED + 3);
    if (clump < 0.45) continue;
    trees.push({ x, y, z: h, s: 9 + rng() * 9 });
  }
  return trees;
}

/** A few hangars and a windsock beside the runway for a recognisable field. */
export function buildAirfield() {
  return {
    hangars: [
      { x: 95, y: -420, w: 46, d: 34, h: 16, rot: 0.12 },
      { x: 100, y: -330, w: 38, d: 30, h: 13, rot: 0.12 },
      { x: -95, y: 480, w: 42, d: 32, h: 14, rot: -0.1 },
    ],
    windsock: { x: -70, y: -580 },
  };
}

/** Colour of a terrain quad from its height, slope and field noise. */
export function terrainColour(h, slope, x, y) {
  const field = hash2(Math.floor(x / 340), Math.floor(y / 340), SEED + 77);
  let c;
  if (h > 330) c = PALETTE.snow;
  else if (h > 240) c = PALETTE.rock;
  else if (field > 0.82) c = PALETTE.fieldGold;
  else if (field > 0.68) c = PALETTE.fieldGreen;
  else c = h > 120 ? PALETTE.grassHigh : PALETTE.grassLow;
  // Slope darkens the face a touch, so ridges read in the light.
  if (slope > 0.45) return shade(c, 0.82);
  if (slope > 0.28) return shade(c, 0.92);
  return c;
}

/** Darken (f < 1) or lighten (f > 1) a #rrggbb colour, returned as #rrggbb. */
export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Mix a colour toward the fog colour by t (0..1). */
export function fogMix(hex, t) {
  if (t <= 0) return hex;
  if (t >= 1) return PALETTE.fog;
  const n = parseInt(hex.slice(1), 16);
  const fn = parseInt(PALETTE.fog.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) + (((fn >> 16) & 255) - ((n >> 16) & 255)) * t);
  const g = Math.round(((n >> 8) & 255) + (((fn >> 8) & 255) - ((n >> 8) & 255)) * t);
  const b = Math.round((n & 255) + ((fn & 255) - (n & 255)) * t);
  return `rgb(${r},${g},${b})`;
}
