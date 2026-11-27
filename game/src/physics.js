// Ridgeline Run — the flight model: an arcade plane that rewards throttle
// and turn discipline. Speeds in m/s, angles in radians, positions in metres.

import { PLANE, WORLD } from './config.js';
import { groundHeight, onRunway } from './world.js';

const G = 9.81;

/** Fresh flight state for a sortie start, parked on the runway. */
export function newFlight(fuel) {
  return {
    x: 0, y: -480, z: WORLD.runwayAlt + 1.5,
    heading: 0,          // 0 = north, along the runway
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel,
    damage: 0,
    vs: 0,               // vertical speed, m/s
    airborne: false,
    landed: false,
    crashed: false,
    crashReason: '',
    gearDown: true,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance the plane one step. `ctl` is {pitch, roll, throttle} in -1..1
 * (throttle 0..1). `wind` is a crosswind in m/s from the west. Returns an
 * event string ('stall', 'terrain', 'landed', 'crash', 'fuel-empty') or ''.
 */
export function stepFlight(f, ctl, wind, dt) {
  if (f.crashed || f.landed) return '';

  f.throttle = clamp(ctl.throttle, 0, 1);
  const targetSpeed = PLANE.minSpeed + f.throttle * (PLANE.maxSpeed - PLANE.minSpeed);

  // Pitch and roll chase the stick, eased so the plane feels weighty.
  const pitchTarget = clamp(ctl.pitch, -1, 1) * PLANE.maxPitch;
  const rollTarget = clamp(ctl.roll, -1, 1) * PLANE.maxRoll;
  f.pitch += (pitchTarget - f.pitch) * Math.min(1, PLANE.pitchRate * 2.2 * dt);
  f.roll += (rollTarget - f.roll) * Math.min(1, PLANE.rollRate * 2.2 * dt);

  // A banked wing turns the plane; the turn tightens with bank, not speed.
  // (Arcade-leaning: a 1.5x authority boost keeps the ring course flyable
  // at cruise speed instead of demanding a crawl through every turn.)
  const turnRate = (G * Math.tan(f.roll) * 1.5) / Math.max(f.speed, 22);
  f.heading += turnRate * dt;

  // Speed chases the throttle; climbing bleeds it, descending feeds it.
  f.speed += (targetSpeed - f.speed) * Math.min(1, PLANE.accel * dt);
  f.speed -= Math.sin(f.pitch) * G * 0.55 * dt;
  f.speed = Math.max(0, f.speed);

  // Vertical speed: pitch carries the plane, and a slow wing sinks.
  let vs = f.speed * Math.sin(f.pitch);
  if (f.speed < PLANE.stallSpeed) vs -= (PLANE.stallSpeed - f.speed) * 0.55;
  // On the runway she stays planted until she has flying speed: pulling
  // up early only scrubs speed, it never lifts a slow wing.
  if (!f.airborne) vs = 0;
  f.vs = vs;

  // Move: forward along heading and pitch, plus the crosswind drift.
  const cp = Math.cos(f.pitch);
  const sp = Math.sin(f.pitch);
  const fx = Math.sin(f.heading) * cp;
  const fy = Math.cos(f.heading) * cp;
  f.x += fx * f.speed * dt + wind * dt;
  f.y += fy * f.speed * dt;
  f.z += vs * dt;
  // She is flying once the wing has speed; before that she is rolling.
  if (f.speed > PLANE.stallSpeed * 0.85) f.airborne = true;

  // Fuel burns with the throttle; an empty tank glides, then it is over.
  f.fuel -= (PLANE.fuelDrainBase + f.throttle * PLANE.fuelDrainFull) * dt;
  if (f.fuel <= 0) {
    f.fuel = 0;
    f.throttle = 0;
  }

  // Ground contact.
  const ground = groundHeight(f.x, f.y);
  if (f.z <= ground + 1.2) {
    f.z = ground + 1.2;
    if (onRunway(f.x, f.y)) {
      // A landing: gentle, slow and level, or it is a crash.
      if (Math.abs(f.vs) <= PLANE.landMaxSink && f.speed <= PLANE.landMaxSpeed && Math.abs(f.roll) < 0.3) {
        if (f.airborne) {
          f.landed = true;
          f.speed *= 0.4;
          return 'landed';
        }
        // Still rolling on the runway: bleed speed, stay put.
        f.speed = Math.max(0, f.speed - 26 * dt);
        return '';
      }
      // Too fast or too hard on the pavement: a bounce that costs the airframe.
      f.damage += 45;
      f.z = ground + 6;
      f.vs = 3;
      f.pitch = 0.12;
      if (f.damage >= 100) {
        f.crashed = true;
        f.crashReason = 'You came down too hard on the runway.';
        return 'crash';
      }
      return 'bounce';
    }
    // Off the runway the ground is never forgiving — unless it is a
    // feather-light belly landing at walking pace.
    if (Math.abs(f.vs) < 2 && f.speed < 32) {
      f.damage += 35;
      f.speed = 0;
      f.crashed = true;
      f.crashReason = 'Belly landing in the fields — the plane will not fly again today.';
      return 'crash';
    }
    f.crashed = true;
    f.crashReason = f.speed > 60
      ? 'You flew into the hillside.'
      : 'You stalled into the ground.';
    return 'crash';
  }

  if (f.fuel <= 0 && f.speed < 12 && f.z - ground < 30) {
    f.crashed = true;
    f.crashReason = 'Out of fuel — she glided down into the valley.';
    return 'crash';
  }
  if (f.speed < PLANE.stallSpeed && f.airborne && f.vs < -1) return 'stall';
  return '';
}

/** Distance from the plane to a ring centre, and whether it flew through. */
export function ringCheck(f, ring) {
  const dx = f.x - ring.x;
  const dy = f.y - ring.y;
  const dz = f.z - ring.z;
  const d = Math.hypot(dx, dy, dz);
  if (d > ring.radius) return false;
  // The ring's face points along the course: flying through means the
  // plane is close to the ring's plane, not just near its centre.
  const nx = Math.sin(ring.heading);
  const ny = Math.cos(ring.heading);
  const along = Math.abs(dx * nx + dy * ny);
  return along < ring.radius * 0.9;
}

export function fmtKnots(ms) {
  return Math.round(ms * 1.94384);
}

export function fmtFeet(m) {
  return Math.round(m * 3.28084);
}

export function fmtHeading(rad) {
  let deg = ((rad * 180) / Math.PI) % 360;
  if (deg < 0) deg += 360;
  return Math.round(deg);
}
