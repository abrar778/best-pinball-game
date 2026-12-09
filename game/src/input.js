// Mahogany Royale — Grand Hall Pinball: input.
//
// One file, one job: turn keys and mouse clicks into game intents — left
// flipper, right flipper, plunger charge and launch, start, pause, mute.
// It never touches the game state itself; it only reports what the player
// is holding, and the main loop acts on it.

export function makeInput(canvas, hooks) {
  const keys = new Set();
  let plungerHeld = false;
  let plungerPressedAt = 0;

  // Which half of the table the pointer is over, for mouse flippers.
  let mouseLeft = false;
  let mouseRight = false;

  function isFlipperKey(code) {
    // M is mute, not a flipper: it used to do both at once, so every
    // right flip also toggled the sound. Right flipper stays
    // ArrowRight / Slash / L.
    return (
      code === 'ArrowLeft' ||
      code === 'KeyZ' ||
      code === 'KeyA' ||
      code === 'ArrowRight' ||
      code === 'Slash' ||
      code === 'KeyL'
    );
  }

  function keyDown(e) {
    // Typing initials into the leaderboard form is not gameplay: while
    // a text field has focus, keys go to the field and nowhere else.
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'Space' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (isFlipperKey(e.code)) hooks.onFlipperTap(e.code);
    if (e.code === 'Space') {
      plungerHeld = true;
      plungerPressedAt = performance.now();
      hooks.onPlungerDown();
    }
    if (e.code === 'Enter') hooks.onStart();
    if (e.code === 'KeyP') hooks.onPause();
    if (e.code === 'KeyM') hooks.onMute();
    if (e.code === 'KeyN') hooks.onNudge();
    if (e.code === 'KeyB') hooks.onBuyBall();
    if (e.code === 'KeyT') hooks.onToggleMode();
  }

  function keyUp(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    keys.delete(e.code);
    if (e.code === 'Space' && plungerHeld) {
      plungerHeld = false;
      const held = (performance.now() - plungerPressedAt) / 1000;
      hooks.onPlungerUp(Math.min(1, held / 1.1));
    }
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function pointerDown(e) {
    hooks.onPointerDown(pointerPos(e));
    const rect = canvas.getBoundingClientRect();
    // The canvas is the table area: left half flips left. Compare in CSS
    // pixels (the rect), not the backing store, so HiDPI stays correct.
    if (pointerPos(e).x < rect.width / 2) mouseLeft = true;
    else mouseRight = true;
  }

  function pointerUp(e) {
    const rect = canvas.getBoundingClientRect();
    if (pointerPos(e).x < rect.width / 2) mouseLeft = false;
    else mouseRight = false;
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('pointerdown', pointerDown);
  window.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);

  return {
    // Held right now, for the flippers: keys or the mouse, either counts.
    leftHeld() {
      return keys.has('ArrowLeft') || keys.has('KeyZ') || keys.has('KeyA') || mouseLeft;
    },
    rightHeld() {
      return (
        keys.has('ArrowRight') ||
        keys.has('Slash') ||
        keys.has('KeyL') ||
        mouseRight
      );
    },
    plungerHeld() {
      return plungerHeld;
    },
    // How long the plunger has been held, 0..1, for the power meter.
    plungerCharge() {
      if (!plungerHeld) return 0;
      return Math.min(1, (performance.now() - plungerPressedAt) / 1100);
    },
  };
}
