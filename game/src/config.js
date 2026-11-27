// Ridgeline Run — every tuning number, colour and mission in one place.
// The world is metres: x east, y north, z up. The runway lies along the y
// axis at x = 0, flat at RUNWAY_ALT. Speeds are m/s in the model; the HUD
// shows knots and feet, the way a pilot reads them.

export const WORLD = {
  seed: 20261126,
  size: 6400,          // terrain spans -3200..3200 m on x and y
  cell: 100,           // terrain grid cell, metres
  runwayAlt: 20,       // flat valley floor the runway sits on
  runwayHalfWidth: 26,
  runwayY0: -650,
  runwayY1: 650,
  maxView: 5200,       // quads farther than this are not drawn
  fogNear: 1400,       // fog starts to bite past this distance
  fogFar: 4800,
};

export const PLANE = {
  minSpeed: 24,        // below this the wing stops flying: stall sink
  cruiseSpeed: 78,
  maxSpeed: 128,
  accel: 0.55,         // how fast speed chases the throttle target
  pitchRate: 0.85,     // rad/s at full stick
  rollRate: 1.9,       // rad/s at full stick
  maxPitch: 0.55,
  maxRoll: 1.15,
  stallSpeed: 30,
  landMaxSpeed: 58,    // touchdown speed limit on the runway
  landMaxSink: 4.2,    // touchdown vertical-speed limit, m/s
  fuelDrainBase: 0.16, // fuel %/s at idle
  fuelDrainFull: 0.42, // fuel %/s at full throttle
  fuelRingBonus: 35,
  ringRadius: 26,
  ringScore: 100,
  landScore: 400,
};

export const CAMERA = {
  chaseBack: 26,       // metres behind the plane
  chaseUp: 7.5,        // metres above the plane
  lookAhead: 60,       // metres ahead of the plane the camera aims at
  fov: 68,             // vertical field of view, degrees
  near: 1.5,
};

export const PALETTE = {
  skyTop: '#2f6fb4',
  skyMid: '#7db3dd',
  skyHorizon: '#cfe6f2',
  sun: '#fff3c4',
  fog: '#cfe0ea',
  grassLow: '#5d8a4a',
  grassHigh: '#7fae5e',
  fieldGold: '#c2a95e',
  fieldGreen: '#4f7d43',
  rock: '#8a7d6d',
  snow: '#e8eef2',
  water: '#3f7fb8',
  forest: '#2f5d33',
  runway: '#3a3f46',
  runwayMark: '#e8e4d2',
  ringNext: '#ffb52e',
  ringLater: '#37c8e8',
  ringPassed: '#58d68d',
  planeBody: '#e8542f',
  planeWing: '#f2ede2',
  planeTrim: '#1f2a3a',
  hud: '#7df9ff',
  hudAmber: '#ffb52e',
  hudRed: '#ff5a4e',
  hudGreen: '#58d68d',
  panel: 'rgba(8, 18, 30, 0.62)',
  text: '#eef6fa',
  muted: '#9fb8c8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const BEST_KEY = 'ridgeline-run.best';

// Three sorties, each a ring course over the same valley. Waypoints are
// [x, y, z]; rings are spaced along the path between them. The last leg
// always returns to the runway threshold for the landing.
export const SORTIES = [
  {
    name: 'Sortie 1 — Valley Rings',
    briefing: 'Six rings down the valley, then put her down on runway 18.',
    wind: 0,
    fuel: 100,
    waypoints: [
      [0, -500, 90], [260, 100, 150], [520, 700, 190], [180, 1300, 220],
      [-320, 1700, 240], [-620, 1100, 200], [-420, 400, 160], [0, -350, 90],
    ],
  },
  {
    name: 'Sortie 2 — Canyon Run',
    briefing: 'Eight rings through the east canyon. Watch the rock walls.',
    wind: 2.5,
    fuel: 100,
    waypoints: [
      [0, -500, 90], [700, 200, 170], [1250, 800, 230], [1500, 1600, 290],
      [900, 2200, 330], [150, 2400, 300], [-650, 1900, 250], [-900, 1100, 210],
      [-350, 300, 150], [0, -350, 90],
    ],
  },
  {
    name: 'Sortie 3 — Ridge Storm',
    briefing: 'Eight rings over the high ridge in a crosswind. Fuel is tight.',
    wind: 6,
    fuel: 85,
    waypoints: [
      [0, -500, 90], [-800, 300, 260], [-1500, 1100, 380], [-1200, 2000, 430],
      [-300, 2500, 420], [700, 2300, 380], [1400, 1500, 340], [900, 700, 260],
      [200, 0, 170], [0, -350, 90],
    ],
  },
];
