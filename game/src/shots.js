// Ridgeline Run — screenshot states: ?shot=start|play|cockpit|end&seed=1
// puts the game in one fixed, good-looking moment so the screenshots the
// entry ships are real renders of the game's own code, taken the same way
// every time. Nothing here changes how the game plays.

import { SORTIES } from './config.js';
import { newFlight } from './physics.js';
import { buildRings } from './world.js';

/** The fixed clock every shot runs on, so light and pulse never drift. */
export const SHOT_TIME = 12.5;

function placeBeforeRing(flight, ring, back) {
  const nx = Math.sin(ring.heading);
  const ny = Math.cos(ring.heading);
  flight.x = ring.x - nx * back;
  flight.y = ring.y - ny * back;
  flight.z = ring.z + 12;
  flight.heading = ring.heading;
  flight.pitch = 0.02;
  flight.roll = -0.32;
  flight.speed = 78;
  flight.throttle = 0.75;
  flight.airborne = true;
}

/**
 * Configure the mutable game state `g` for a shot. Returns false for an
 * unknown shot name. `g` is the state object main.js owns.
 */
export function applyShot(g, shot) {
  const sortie = SORTIES[0];
  const rings = buildRings(sortie);
  g.sortieIndex = 0;
  g.sortie = sortie;
  g.rings = rings;
  g.time = SHOT_TIME;
  g.shotMode = true;

  if (shot === 'start') {
    g.mode = 'title';
    g.flight = newFlight(sortie.fuel);
    g.flight.y = -480;
    g.flight.z = 21.5;
    g.nextRing = 0;
    g.score = 0;
    g.totalScore = 0;
    g.cameraMode = 'chase';
    return true;
  }

  if (shot === 'play' || shot === 'cockpit') {
    g.mode = 'flying';
    g.flight = newFlight(sortie.fuel);
    rings[0].passed = true;
    rings[1].passed = true;
    placeBeforeRing(g.flight, rings[2], 300);
    g.nextRing = 2;
    g.score = 200;
    g.totalScore = 200;
    g.cameraMode = shot === 'cockpit' ? 'cockpit' : 'chase';
    g.messages = [{
      text: 'RING 3 AHEAD — THREAD IT',
      colour: '#ffb52e',
      big: false,
      alpha: 1,
      ttl: 99,
    }];
    return true;
  }

  if (shot === 'end') {
    g.mode = 'landed';
    g.flight = newFlight(sortie.fuel);
    g.flight.x = 0;
    g.flight.y = 120;
    g.flight.z = 21.5;
    g.flight.speed = 14;
    g.flight.throttle = 0;
    g.flight.airborne = true;
    g.flight.landed = true;
    for (const r of rings) r.passed = true;
    g.nextRing = rings.length;
    g.score = 1150;
    g.totalScore = 1150;
    g.landedBonus = 550;
    g.cameraMode = 'chase';
    g.messages = [];
    return true;
  }

  return false;
}
