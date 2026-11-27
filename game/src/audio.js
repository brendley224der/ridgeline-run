// Ridgeline Run — sound: everything synthesised in WebAudio, no audio
// files. Engine hum follows the throttle, wind follows the speed, and short
// tones mark rings, landings and warnings.

let ctx = null;
let master = null;
let engineOsc = null;
let engineOsc2 = null;
let engineGain = null;
let engineFilter = null;
let windGain = null;
let muted = false;

function ensure() {
  if (ctx) return true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.16;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch with throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 104;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(g2);
    g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    // Wind: looped noise through a band-pass.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(windGain);
    windGain.connect(master);
    noise.start();
    return true;
  } catch {
    return false;
  }
}

/** Call from the first user gesture; also resumes a suspended context. */
export function unlockAudio() {
  if (!ensure()) return;
  if (ctx.state === 'suspended') ctx.resume();
}

/** Continuous engine + wind levels, called every frame while flying. */
export function updateEngine(throttle, speed, flying) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const target = flying ? 0.05 + throttle * 0.10 : 0;
  engineGain.gain.setTargetAtTime(target, t, 0.15);
  engineOsc.frequency.setTargetAtTime(48 + throttle * 46, t, 0.1);
  engineOsc2.frequency.setTargetAtTime(96 + throttle * 92, t, 0.1);
  engineFilter.frequency.setTargetAtTime(320 + throttle * 700, t, 0.1);
  windGain.gain.setTargetAtTime(Math.min(0.12, speed * 0.0009), t, 0.2);
}

function tone(freq, dur, type, vol, when = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type || 'sine';
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol || 0.5, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function ringChime(fuel) {
  tone(880, 0.16, 'sine', 0.5);
  tone(1318, 0.22, 'sine', 0.4, 0.09);
  if (fuel) tone(659, 0.3, 'sine', 0.4, 0.18);
}

export function landFanfare() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.45, i * 0.12));
}

export function crashThud() {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const len = ctx.sampleRate * 0.4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 300;
  const g = ctx.createGain();
  g.gain.value = 0.9;
  src.connect(lp);
  lp.connect(g);
  g.connect(master);
  src.start(t);
  tone(98, 0.5, 'sine', 0.5);
}

export function warnBeep() {
  tone(1175, 0.09, 'square', 0.18);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.16;
  return muted;
}
