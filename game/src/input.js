// Keyboard, mouse and pointer lock. Nothing here knows what the game does with
// the input; it only reports what happened this frame.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.wheelSteps = 0;
    this.mouseLeft = false;
    this.mouseRight = false;
    this.rightPressed = false;
    this.locked = false;
    this.onPauseKey = null;
    this.onLockLost = null;
    this.onSlot = null;

    window.addEventListener('keydown', (event) => {
      if (event.repeat) {
        if (this.isGameKey(event.code)) event.preventDefault();
        return;
      }
      if (this.isGameKey(event.code)) event.preventDefault();
      this.keys.add(event.code);
      this.pressed.add(event.code);
      if (event.code === 'Escape' || event.code === 'KeyP') {
        if (this.onPauseKey) this.onPauseKey();
      }
      if (event.code.startsWith('Digit')) {
        const n = Number(event.code.slice(5));
        if (n >= 1 && n <= 6) {
          if (this.onSlot) this.onSlot(n - 1);
        }
      }
    });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRight = false;
    });

    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.lookX += event.movementX || 0;
      this.lookY += event.movementY || 0;
    });

    canvas.addEventListener('mousedown', (event) => {
      if (!this.locked) return;
      event.preventDefault();
      if (event.button === 0) this.mouseLeft = true;
      if (event.button === 2) {
        this.mouseRight = true;
        this.rightPressed = true;
      }
    });

    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.mouseLeft = false;
      if (event.button === 2) this.mouseRight = false;
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    canvas.addEventListener(
      'wheel',
      (event) => {
        if (!this.locked) return;
        event.preventDefault();
        this.wheelSteps += Math.sign(event.deltaY);
      },
      { passive: false },
    );

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      const wasLocked = this.locked;
      this.locked = locked;
      if (!locked && wasLocked && this.onLockLost) this.onLockLost();
    });
  }

  isGameKey(code) {
    return (
      code.startsWith('Key') ||
      code.startsWith('Digit') ||
      code === 'Space' ||
      code === 'ShiftLeft' ||
      code === 'ShiftRight' ||
      code === 'Escape' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    );
  }

  requestLock() {
    if (document.pointerLockElement === this.canvas) return;
    const result = this.canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  down(code) {
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  takeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  takeWheel() {
    const steps = this.wheelSteps;
    this.wheelSteps = 0;
    return steps;
  }

  takeRightPress() {
    const pressed = this.rightPressed;
    this.rightPressed = false;
    return pressed;
  }

  endFrame() {
    this.pressed.clear();
  }
}
