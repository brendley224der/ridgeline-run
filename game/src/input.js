// Ridgeline Run — input: keyboard and mouse, read as one control state.
// Arrow keys / WASD fly the plane, W/S (or Shift/Ctrl) work the throttle,
// the mouse steers while its button is held, and single keys pause, switch
// the camera, mute, and restart.

const keys = new Set();
let mouse = { down: false, x: 0.5, y: 0.5 };
let canvasRect = null;

export function attachInput(canvas, actions) {
  canvasRect = canvas.getBoundingClientRect();
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.key)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') actions.onPause();
    if (e.key === 'v' || e.key === 'V' || e.key === 'c' || e.key === 'C') actions.onCamera();
    if (e.key === 'm' || e.key === 'M') actions.onMute();
    if (e.key === 'r' || e.key === 'R') actions.onRestart();
    if (e.key === 'Enter') actions.onConfirm();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  });
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('mousedown', (e) => {
    mouse.down = true;
    updateMouse(e);
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  window.addEventListener('mousemove', (e) => {
    if (mouse.down) updateMouse(e);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

function updateMouse(e) {
  if (!canvasRect) return;
  mouse.x = (e.clientX - canvasRect.left) / Math.max(1, canvasRect.width);
  mouse.y = (e.clientY - canvasRect.top) / Math.max(1, canvasRect.height);
}

function held(...names) {
  return names.some((n) => keys.has(n));
}

/** Read the current stick: pitch and roll in -1..1, throttle keys held. */
export function readControl() {
  let pitch = 0;
  let roll = 0;
  if (held('ArrowUp')) pitch += 1;
  if (held('ArrowDown')) pitch -= 1;
  if (held('ArrowLeft', 'a')) roll -= 1;
  if (held('ArrowRight', 'd')) roll += 1;
  // Mouse: while the button is held, the cursor is a virtual stick.
  if (mouse.down) {
    roll = Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.4));
    pitch = Math.max(-1, Math.min(1, (0.5 - mouse.y) * 2.4));
  }
  const throttleUp = held('w') || held('Shift') || held('e') || held('E');
  const throttleDown = held('s') || held('Control') || held('q') || held('Q');
  return { pitch, roll, throttleUp, throttleDown };
}

export function anyKey() {
  return keys.size > 0;
}
