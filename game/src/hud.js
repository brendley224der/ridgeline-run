// Ridgeline Run — the HUD: every instrument a pilot reads, drawn lit on
// the canvas so it is part of every screenshot: altitude, speed, heading,
// throttle, fuel, damage, the next ring and the sortie clock.

import { PALETTE, FONT } from './config.js';
import { fmtFeet, fmtHeading, fmtKnots } from './physics.js';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour) {
  ctx.fillStyle = colour || PALETTE.muted;
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function value(ctx, text, x, y, size, colour) {
  ctx.fillStyle = colour || PALETTE.text;
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, colour, bg) {
  ctx.fillStyle = bg || 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  const f = Math.max(0, Math.min(1, frac));
  if (f > 0) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(h, w * f), h, h / 2);
    ctx.fill();
  }
}

/** Compass tape: heading numbers sliding past a centre caret. */
function compassStrip(ctx, cx, y, w, headingDeg) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2, y - 16, w, 34);
  ctx.clip();
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(cx - w / 2, y - 16, w, 34);
  const pxPerDeg = w / 120;
  const start = Math.floor((headingDeg - 60) / 10) * 10;
  for (let d = start; d <= headingDeg + 60; d += 10) {
    const dd = ((d - headingDeg + 540) % 360) - 180;
    const x = cx + dd * pxPerDeg;
    const major = ((d % 90) + 360) % 360 === 0;
    ctx.fillStyle = major ? PALETTE.hudAmber : PALETTE.muted;
    ctx.font = `700 ${major ? 15 : 12}px ${FONT}`;
    ctx.textAlign = 'center';
    const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[((d % 360) + 360) % 360];
    ctx.fillText(name || String(((d % 360) + 360) % 360), x, y + 5);
    ctx.fillRect(x - 0.5, y + 10, 1, 5);
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.beginPath();
  ctx.moveTo(cx, y - 18);
  ctx.lineTo(cx - 6, y - 28);
  ctx.lineTo(cx + 6, y - 28);
  ctx.closePath();
  ctx.fill();
  // The heading number rides on its own dark chip: the sky behind it is
  // bright, and bare text over a cloud is unreadable.
  const hdg = String(headingDeg).padStart(3, '0') + '°';
  ctx.font = '700 15px ' + FONT;
  const tw = ctx.measureText(hdg).width + 18;
  ctx.fillStyle = PALETTE.panel;
  ctx.beginPath();
  ctx.roundRect(cx - tw / 2, y - 52, tw, 22, 8);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'center';
  ctx.fillText(hdg, cx, y - 36);
}

/** Small artificial horizon dial for the chase view. */
function attitudeDial(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchPx = (pitch / 0.5) * r * 0.7;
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
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudAmber;
  ctx.fillRect(cx - r * 0.45, cy - 2, r * 0.9, 4);
}

/**
 * Draw the whole HUD. `s` carries the game state the instruments read:
 * flight, rings, nextRing, score, timeLeft, messages, warnings, sortie.
 */
export function drawHud(ctx, w, h, s) {
  const f = s.flight;
  const pad = 16;
  const topY = pad;

  // -- Left: the flight instruments, lit.
  panel(ctx, pad, topY, 218, 108);
  label(ctx, 'ALT', pad + 12, topY + 24, 12);
  value(ctx, fmtFeet(f.z).toLocaleString('en-US'), pad + 56, topY + 26, 24);
  label(ctx, 'FT', pad + 176, topY + 24, 12);
  label(ctx, 'VSI', pad + 12, topY + 50, 12);
  const vsColour = f.vs < -6 ? PALETTE.hudRed : PALETTE.text;
  value(ctx, (f.vs >= 0 ? '+' : '') + Math.round(f.vs * 196.85), pad + 56, topY + 52, 17, vsColour);
  label(ctx, 'FPM', pad + 150, topY + 50, 12);
  label(ctx, 'SPD', pad + 12, topY + 78, 12);
  value(ctx, String(fmtKnots(f.speed)), pad + 56, topY + 80, 24);
  label(ctx, 'KT', pad + 120, topY + 78, 12);
  label(ctx, 'THR', pad + 150, topY + 78, 12);
  value(ctx, Math.round(f.throttle * 100) + '%', pad + 150, topY + 100, 15, PALETTE.hudAmber);

  // -- Compass tape, top centre.
  compassStrip(ctx, w / 2, topY + 46, 300, fmtHeading(f.heading));

  // -- Right: sortie score, clock, fuel and damage.
  panel(ctx, w - pad - 218, topY, 218, 108);
  label(ctx, 'SCORE', w - pad - 206, topY + 24, 12);
  value(ctx, String(s.score).padStart(6, '0'), w - pad - 140, topY + 26, 22);
  label(ctx, 'TIME', w - pad - 206, topY + 50, 12);
  value(ctx, s.clock, w - pad - 140, topY + 52, 17);
  label(ctx, 'FUEL', w - pad - 206, topY + 74, 12);
  bar(ctx, w - pad - 150, topY + 64, 128, 12, f.fuel / 100,
    f.fuel < 25 ? PALETTE.hudRed : PALETTE.hudGreen);
  label(ctx, 'DMG', w - pad - 206, topY + 96, 12);
  bar(ctx, w - pad - 150, topY + 86, 128, 12, f.damage / 100, PALETTE.hudRed);

  // -- Sortie line under the compass, on a dark chip for the same reason.
  const sortieText = s.sortieName + '  ·  ' + s.objective;
  ctx.font = '600 14px ' + FONT;
  const stw = ctx.measureText(sortieText).width + 22;
  ctx.fillStyle = PALETTE.panel;
  ctx.beginPath();
  ctx.roundRect(w / 2 - stw / 2, topY + 76, stw, 24, 9);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'center';
  ctx.fillText(sortieText, w / 2, topY + 92);

  // -- Attitude dial, bottom left.
  attitudeDial(ctx, pad + 44, h - pad - 44, 40, f.pitch, f.roll);
  label(ctx, 'ATT', pad + 8, h - pad - 92, 11);

  // -- Next-ring pointer. In the cockpit it rides above the instrument
  // panel instead of the bottom edge, where the panel gauges would cover it.
  if (s.nextRing) {
    const { dist, angle } = s.nextRing;
    const ry = s.cameraMode === 'cockpit' ? h * 0.74 : h - pad - 52;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 16px ${FONT}`;
    ctx.textAlign = 'center';
    const ringWord = s.nextRing.fuel ? 'FUEL RING' : 'RING';
    ctx.fillText(`${ringWord} ${s.nextRing.index + 1}/${s.nextRing.total}  ·  ${Math.round(dist)} m`, w / 2, ry);
    // Steering arrow: points where the ring sits relative to the nose.
    const ax = w / 2;
    const ay = ry + 26;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = PALETTE.ringNext;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, 8);
    ctx.lineTo(0, 3);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // -- Centre messages and warnings.
  let my = h * 0.30;
  ctx.textAlign = 'center';
  for (const m of s.messages) {
    ctx.font = `700 ${m.big ? 30 : 19}px ${FONT}`;
    ctx.fillStyle = m.colour || PALETTE.text;
    ctx.globalAlpha = m.alpha;
    ctx.fillText(m.text, w / 2, my);
    ctx.globalAlpha = 1;
    my += m.big ? 40 : 28;
  }
  if (s.warnings.length) {
    ctx.font = '700 22px ' + FONT;
    ctx.fillStyle = s.warnBlink ? PALETTE.hudRed : PALETTE.hudAmber;
    ctx.fillText(s.warnings.join('   '), w / 2, h * 0.22);
  }

  // -- Flight-path marker at the centre of the chase view.
  if (s.showMarker) {
    ctx.strokeStyle = 'rgba(125,249,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.54, 10, 0, Math.PI * 2);
    ctx.moveTo(w / 2 - 16, h * 0.54);
    ctx.lineTo(w / 2 - 8, h * 0.54);
    ctx.moveTo(w / 2 + 8, h * 0.54);
    ctx.lineTo(w / 2 + 16, h * 0.54);
    ctx.moveTo(w / 2, h * 0.54 - 16);
    ctx.lineTo(w / 2, h * 0.54 - 8);
    ctx.stroke();
  }
}
