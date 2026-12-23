// ASDW/arrow keyboard (safe with Vietnamese Telex input), floating joystick, mouse aim. Copied from GameH5
// and extended with the dash, held action buttons and touch-friendly manual aim.

import { VIEW_H, VIEW_W } from '../sim/data.js';
import { clamp } from '../sim/rng.js';

export class InputManager {
  constructor(canvas, onUnlockAudio) {
    this.canvas = canvas;
    this.onUnlockAudio = onUnlockAudio;
    this.keys = new Set();
    this.keyChars = new Set();
    this.manualAim = false;
    this.mouseDown = false;
    this.aimScreen = { x: VIEW_W / 2, y: VIEW_H / 2 };

    // Always-visible dock position raised higher for generous downward reverse travel
    this.dock = {
      x: VIEW_W * 0.5,
      y: VIEW_H - 134,
      radius: 40,
    };

    // Active pointer Virtual Joystick state (in canvas logical coords 0..540, 0..960)
    this.joy = {
      active: false,
      pointerId: null,
      ox: this.dock.x,
      oy: this.dock.y,
      kx: this.dock.x,
      ky: this.dock.y,
      radius: this.dock.radius,
      alpha: 0.94,
      dx: 0,
      dy: 0,
      angle: -Math.PI / 2,
    };

    this.lastMove = { x: 0, y: 0 };
    this.lastAxis = { x: 0, y: 0 };
    this.lastBackspaceTs = 0;
    this.deferredRelease = new Map();
    this.heavyQueued = false;
    this.skillQueued = false;
    this.dashQueued = false;
    this.heavyHeld = false;
    this.pausePressed = false;
    this.selectGunQueued = null;
    this.cycleGunQueued = false;
    this.cycleHeavyQueued = false;

    this._bindEvents();
  }

  _toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_W,
      y: ((clientY - rect.top) / rect.height) * VIEW_H,
    };
  }

  _updateJoyFromPoint(pt) {
    let dx = pt.x - this.joy.ox;
    let dy = pt.y - this.joy.oy;
    let d = Math.hypot(dx, dy);
    const r = this.joy.radius;

    if (d <= 4) {
      this.joy.kx = this.joy.ox;
      this.joy.ky = this.joy.oy;
      this.joy.dx = 0;
      this.joy.dy = 0;
      return;
    }

    // Dynamic follow-origin: drag past radius pulls origin behind pointer so reversing needs minimal pull-back
    if (d > r) {
      this.joy.ox = clamp(pt.x - (dx / d) * r, 46, VIEW_W - 46);
      this.joy.oy = clamp(pt.y - (dy / d) * r, 76, VIEW_H - 54);
      dx = pt.x - this.joy.ox;
      dy = pt.y - this.joy.oy;
      d = Math.hypot(dx, dy);
    }

    const clamped = Math.min(d, r);
    const nx = d > 1e-4 ? dx / d : 0;
    const ny = d > 1e-4 ? dy / d : 0;
    this.joy.kx = this.joy.ox + nx * clamped;
    this.joy.ky = this.joy.oy + ny * clamped;
    this.joy.dx = dx / Math.max(r, d);
    this.joy.dy = dy / Math.max(r, d);
    this.joy.angle = Math.atan2(dy, dx);
  }

  _bindEvents() {
    window.addEventListener('keydown', e => {
      this.onUnlockAudio?.();
      const k = e.code;
      const ch = (e.key || '').toLowerCase();
      if (k === 'Backspace' || e.keyCode === 229 || e.key === 'Process') {
        this.lastBackspaceTs = performance.now();
      }
      if (k && k !== 'Unidentified') {
        const pending = this.deferredRelease.get(k);
        if (pending) {
          clearTimeout(pending);
          this.deferredRelease.delete(k);
        }
        this.keys.add(k);
      }
      if (ch.length === 1) this.keyChars.add(ch);

      if (k === 'KeyW' || k === 'ArrowUp') this.lastAxis.y = -1;
      else if (k === 'KeyS' || k === 'ArrowDown') this.lastAxis.y = 1;
      if (k === 'KeyA' || k === 'ArrowLeft') this.lastAxis.x = -1;
      else if (k === 'KeyD' || k === 'ArrowRight') this.lastAxis.x = 1;

      if (k === 'Space' || k === 'KeyJ') {
        this.heavyQueued = true;
        this.heavyHeld = true;
      } else if (k === 'ShiftLeft' || k === 'ShiftRight' || k === 'KeyL') {
        if (!e.repeat) this.dashQueued = true;
      } else if (k === 'KeyE' || k === 'KeyK') {
        this.skillQueued = true;
      } else if (k === 'KeyQ') {
        this.cycleGunQueued = true;
      } else if (k === 'KeyR' || k === 'Tab') {
        this.cycleHeavyQueued = true;
      } else if (k === 'Digit1') {
        this.selectGunQueued = 'vulcan';
      } else if (k === 'Digit2') {
        this.selectGunQueued = 'gatling';
      } else if (k === 'Digit3') {
        this.selectGunQueued = 'cannon';
      } else if (k === 'Digit4') {
        this.selectGunQueued = 'flamer';
      } else if (k === 'Digit5') {
        this.selectGunQueued = 'plasma';
      } else if (k === 'Escape' || k === 'KeyP') {
        this.pausePressed = true;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && [
        'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyJ', 'KeyK', 'KeyQ', 'KeyR', 'Tab',
        'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
        'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
      ].includes(k)) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', e => {
      const k = e.code;
      const ch = (e.key || '').toLowerCase();
      this.keyChars.delete(ch);
      // Clear Vietnamese Telex dead/transformed vowel pairs on release so W -> S never stalls
      if (k === 'KeyA') ['a', 'ă', 'â', 'á', 'ắ', 'ấ'].forEach(c => this.keyChars.delete(c));
      if (k === 'KeyW') ['w', 'ư', 'ứ', 's'].forEach(c => this.keyChars.delete(c));
      if (k === 'KeyD') ['d', 'đ'].forEach(c => this.keyChars.delete(c));
      if (k === 'KeyS') ['s', 'ư', 'ứ', 'á', 'ắ', 'ấ', 'é', 'ế', 'ố', 'ớ'].forEach(c => this.keyChars.delete(c));

      const isMoveKey = k === 'KeyW' || k === 'KeyA' || k === 'KeyS' || k === 'KeyD';
      if (isMoveKey && performance.now() - this.lastBackspaceTs < 28) {
        // Defer synthetic Unikey/EVKey Telex replacement pulses; cancelled if repeat keydown arrives
        const prev = this.deferredRelease.get(k);
        if (prev) clearTimeout(prev);
        this.deferredRelease.set(k, setTimeout(() => {
          this.keys.delete(k);
          this.deferredRelease.delete(k);
        }, 32));
      } else {
        this.keys.delete(k);
      }

      if (k === 'Space' || k === 'KeyJ') {
        this.heavyHeld = false;
      }
    });

    window.addEventListener('blur', () => {
      for (const timer of this.deferredRelease.values()) clearTimeout(timer);
      this.deferredRelease.clear();
      this.keys.clear();
      this.keyChars.clear();
      this.joy.active = false;
      this.joy.dx = this.joy.dy = 0;
      this.heavyHeld = false;
      this.mouseDown = false;
    });

    this.canvas.addEventListener('pointerdown', e => {
      this.onUnlockAudio?.();
      this.canvas.focus?.({ preventScroll: true });
      const pt = this._toLogical(e.clientX, e.clientY);
      this.aimScreen = pt;

      if (this.manualAim && e.button === 0 && e.pointerType === 'mouse') {
        this.mouseDown = true;
        return;
      }
      if (this.joy.active) return;

      this.canvas.setPointerCapture?.(e.pointerId);
      const nearDock = Math.hypot(pt.x - this.dock.x, pt.y - this.dock.y) <= this.dock.radius + 46;
      const ox = nearDock ? this.dock.x : clamp(pt.x, 46, VIEW_W - 46);
      const oy = nearDock ? this.dock.y : clamp(pt.y, 76, VIEW_H - 72);
      Object.assign(this.joy, {
        active: true,
        pointerId: e.pointerId,
        ox,
        oy,
        kx: ox,
        ky: oy,
        dx: 0,
        dy: 0,
      });
      if (nearDock) this._updateJoyFromPoint(pt);
    });

    window.addEventListener('pointermove', e => {
      const pt = this._toLogical(e.clientX, e.clientY);
      this.aimScreen = pt;

      if (!this.joy.active || e.pointerId !== this.joy.pointerId) return;
      this._updateJoyFromPoint(pt);
    });

    const release = e => {
      if (e.pointerId === this.joy.pointerId) {
        this.joy.active = false;
        this.joy.pointerId = null;
        this.joy.ox = this.dock.x;
        this.joy.oy = this.dock.y;
        this.joy.kx = this.dock.x;
        this.joy.ky = this.dock.y;
        this.joy.dx = 0;
        this.joy.dy = 0;
      }
      if (e.button === 0) this.mouseDown = false;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  sample(camX = 0, camY = 0) {
    let moveX = 0;
    let moveY = 0;
    const k = this.keys;
    const useChars = k.size === 0;
    const ch = this.keyChars;
    const left = k.has('KeyA') || k.has('ArrowLeft') || (useChars && (ch.has('a') || ch.has('ă') || ch.has('â')));
    const right = k.has('KeyD') || k.has('ArrowRight') || (useChars && (ch.has('d') || ch.has('đ')));
    const up = k.has('KeyW') || k.has('ArrowUp') || (useChars && (ch.has('w') || ch.has('ư')));
    const down = k.has('KeyS') || k.has('ArrowDown') || (useChars && ch.has('s'));

    // SOCD last-direction-wins so pressing S while releasing W immediately reverses
    if (left && right) moveX = this.lastAxis.x || 1;
    else if (left) moveX = -1;
    else if (right) moveX = 1;

    if (up && down) moveY = this.lastAxis.y || 1;
    else if (up) moveY = -1;
    else if (down) moveY = 1;

    if (moveX === 0 && moveY === 0 && this.joy.active) {
      moveX = this.joy.dx;
      moveY = this.joy.dy;
    }

    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }
    this.lastMove = { x: moveX, y: moveY };

    const heavy = this.heavyQueued || this.heavyHeld;
    const skill = this.skillQueued;
    const dash = this.dashQueued;
    const selectGun = this.selectGunQueued;
    const cycleGun = this.cycleGunQueued;
    const cycleHeavy = this.cycleHeavyQueued;
    this.heavyQueued = false;
    this.skillQueued = false;
    this.dashQueued = false;
    this.selectGunQueued = null;
    this.cycleGunQueued = false;
    this.cycleHeavyQueued = false;

    return {
      moveX,
      moveY,
      reverseLock: k.has('KeyC'),
      heavy,
      skill,
      dash,
      selectGun,
      cycleGun,
      cycleHeavy,
      manualAim: this.manualAim,
      shoot: this.manualAim ? (this.mouseDown || k.has('KeyF')) : false,
      aimX: this.aimScreen.x + camX,
      aimY: this.aimScreen.y + camY,
    };
  }

  /** Drops everything pressed or queued, so a menu tap never fires in the next run. */
  clear() {
    this.keys.clear();
    this.keyChars.clear();
    this.joy.active = false;
    this.joy.pointerId = null;
    this.joy.dx = this.joy.dy = 0;
    this.heavyQueued = this.skillQueued = this.dashQueued = this.heavyHeld = false;
    this.selectGunQueued = null;
    this.cycleGunQueued = this.cycleHeavyQueued = false;
    this.mouseDown = false;
    this.pausePressed = false;
  }

  /** From the on-screen buttons: 'heavy' | 'skill' | 'dash' | 'gun' | 'missile'. */
  press(name, down = true) {
    if (name === 'heavy') {
      this.heavyHeld = down;
      if (down) this.heavyQueued = true;
    } else if (down) {
      if (name === 'skill') this.skillQueued = true;
      if (name === 'dash') this.dashQueued = true;
      if (name === 'gun') this.cycleGunQueued = true;
      if (name === 'missile') this.cycleHeavyQueued = true;
    }
  }

  consumePause() {
    const p = this.pausePressed;
    this.pausePressed = false;
    return p;
  }
}
