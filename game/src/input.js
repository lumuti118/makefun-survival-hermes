// input.js — keyboard and mouse state for Ashfall Isle.
// One job: tell the game what the player is pressing, this frame and just now.
// The world never reads the DOM events directly; it reads this snapshot.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, worldX: 0, worldY: 0 };

  const KEYMAP = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    KeyE: 'interact',
    Space: 'attack',
    KeyQ: 'eat',
    Digit1: 'craft1', Digit2: 'craft2', Digit3: 'craft3', Digit4: 'craft4',
    KeyP: 'pause',
    KeyM: 'mute',
  };

  function onKeyDown(e) {
    const action = KEYMAP[e.code];
    if (!action) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) pressed.add(action);
    keys.add(action);
  }
  function onKeyUp(e) {
    const action = KEYMAP[e.code];
    if (action) keys.delete(action);
  }
  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
    mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  }
  function onMouseDown(e) {
    onMouseMove(e);
    mouse.down = true;
    mouse.clicked = true;
  }
  function onMouseUp() { mouse.down = false; }
  function onBlur() { keys.clear(); mouse.down = false; }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  // Movement vector from held keys, normalised. Virtual input (autopilot)
  // writes into `virtual` and it is merged here, never the other way round.
  const virtual = { x: 0, y: 0, interact: false, attack: false };

  return {
    keys,
    pressed,
    mouse,
    virtual,
    axis() {
      let x = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + virtual.x;
      let y = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) + virtual.y;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      return { x, y };
    },
    held(action) { return keys.has(action); },
    // True once, on the frame the key went down (or the virtual flag was set).
    tapped(action) {
      if (action === 'interact' && virtual.interact) return true;
      if (action === 'attack' && virtual.attack) return true;
      return pressed.has(action);
    },
    // Clear one-frame edges. Called at the end of every game step.
    endStep() {
      pressed.clear();
      mouse.clicked = false;
      virtual.interact = false;
      virtual.attack = false;
    },
  };
}
