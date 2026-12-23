// What the hands and eyes feel: camera shake with direction, zoom punches, hit-stop, slow motion,
// screen flashes and phone vibration. Driven by sim events; the sim itself never slows down here,
// main.js scales the real time it feeds in by `timeScale`.

const DT = 1 / 60;
const SHAKE = { offset: 8, roll: 0.009 }; // sim units and radians at full trauma
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wave = (t, a, b) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.3) * 0.4;

export class Feel {
  constructor() {
    this.shakeScale = 1; // options: 0 turns it off
    this.vibrate = true;
    this.reset();
  }

  reset() {
    this.t = 0;
    this.trauma = 0;
    this.kick = { x: 0, y: 0, vx: 0, vy: 0 };
    this.punch = { x: 0, v: 0 }; // zoom spring
    this.stop = 0; // seconds of real time still frozen
    this.stopGap = 0;
    this.slow = { scale: 1, left: 0, ease: 0 };
    this.flash = { color: [1, 1, 1], level: 0, decay: 6 };
    this.out = { x: 0, y: 0, roll: 0, zoom: 0 };
  }

  // ---------- building blocks, also used by the effect recipes ----------

  /** amount 0..1; distance (sim units from the view centre) makes far blasts gentler. */
  shake(amount, distance = 0) {
    const near = clamp(1.25 - distance / 620, 0.15, 1);
    this.trauma = clamp(this.trauma + amount * near, 0, 1);
  }

  /** Pushes the camera along a direction, in sim units. */
  push(angle, units) {
    this.kick.vx += Math.cos(angle) * units * 22;
    this.kick.vy += Math.sin(angle) * units * 22;
  }

  zoom(amount) {
    this.punch.v += amount * 14;
  }

  /** Freezes the picture for a few frames. Rate-limited, or machine-gun kills would stutter. */
  hitStop(seconds, force = false) {
    if (!force && this.stopGap > 0) return;
    this.stop = Math.max(this.stop, seconds);
    this.stopGap = 0.35;
  }

  slowMotion(scale, seconds) {
    this.slow = { scale, left: seconds, ease: 0.35 };
  }

  screenFlash(color, level, decay = 6) {
    if (level < this.flash.level) return;
    this.flash = { color, level, decay };
  }

  buzz(ms) {
    // Browsers refuse (and log) a vibration before the first tap on the page.
    if (this.vibrate && globalThis.navigator?.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(ms);
  }

  // ---------- events ----------

  hear(e, world) {
    const p = world.player;
    const far = e.x === undefined ? 0 : Math.hypot(e.x - p.x, e.y - p.y);
    switch (e.type) {
      case 'explosion':
        if (e.size < 60) break;
        this.shake(Math.min(0.5, 0.2 + (e.size - 60) / 220), far);
        if (e.big) this.zoom(0.01 * Math.max(0, 1 - far / 420));
        break;
      case 'muzzle': // ordinary fire never moves the camera: it goes on for minutes
        if (e.gun === 'cannon') this.push(e.angle + Math.PI, 1.8);
        break;
      case 'heavyFire':
        this.push(e.angle + Math.PI, 2.5);
        break;
      case 'crush':
        this.shake(0.12);
        break;
      case 'dash':
        this.push(e.angle, 3);
        this.zoom(-0.018);
        break;
      case 'playerHit':
        this.shake(0.5);
        this.screenFlash([0.86, 0.1, 0.06], 0.45, 3.4);
        this.buzz(35);
        if ((e.dmg ?? 0) > 20) this.hitStop(0.05);
        break;
      case 'shieldBreak':
        this.screenFlash([0.3, 0.9, 1], 0.25, 4);
        this.buzz([20, 30, 20]);
        break;
      case 'gateOpen':
        this.shake(0.45);
        this.slowMotion(0.6, 0.45);
        break;
      case 'bossStart':
        this.shake(0.5);
        break;
      case 'stun':
        this.shake(0.7);
        this.hitStop(0.06, true);
        this.buzz(40);
        break;
      case 'twinDown':
        this.hitStop(0.08, true);
        this.slowMotion(0.45, 0.7);
        this.screenFlash([1, 0.88, 0.69], 0.2, 4);
        break;
      case 'touchdown':
        if (e.heavy) this.shake(0.45, far);
        break;
      case 'secret':
        this.zoom(0.02);
        break;
      case 'secretLoot':
        this.screenFlash([1, 0.82, 0.36], 0.22, 4);
        this.buzz(30);
        break;
      case 'nova':
        this.shake(0.35);
        this.zoom(-0.02);
        break;
      case 'batter':
        this.shake(0.45);
        this.push(e.angle, 4);
        this.hitStop(0.05);
        this.buzz(30);
        break;
      case 'siege':
        if (e.phase === 'won') this.screenFlash([1, 0.82, 0.36], 0.2, 4);
        break;
      case 'gunBuilt':
        this.shake(0.15, far);
        break;
      case 'bossPhase':
        this.shake(0.8);
        this.hitStop(0.1, true);
        this.slowMotion(0.4, 0.8);
        this.screenFlash([1, 0.88, 0.69], 0.25, 3);
        this.buzz([40, 30, 60]);
        break;
      case 'bossDie': // the long part of the show is in fx/, this is only the first blow
        this.shake(1);
        this.hitStop(0.08, true);
        this.slowMotion(0.45, 1.1);
        this.buzz([80, 40, 160]);
        break;
      default:
    }
  }

  /** Real seconds. Returns how fast sim time should run this frame (0 while frozen). */
  frame(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    this.stopGap = Math.max(0, this.stopGap - dt);
    this.flash.level = Math.max(0, this.flash.level - dt * this.flash.decay * (0.2 + this.flash.level));

    for (let left = Math.min(dt, 0.1); left > 0; left -= DT) { // springs in fixed steps, so they feel the same at any rate
      const h = Math.min(left, DT);
      const k = this.kick;
      k.vx += (-k.x * 420 - k.vx * 30) * h;
      k.vy += (-k.y * 420 - k.vy * 30) * h;
      k.x += k.vx * h;
      k.y += k.vy * h;
      const z = this.punch;
      z.v += (-z.x * 260 - z.v * 20) * h;
      z.x += z.v * h;
    }

    const s = this.trauma * this.trauma * this.shakeScale;
    this.out.x = wave(this.t, 61, 97) * SHAKE.offset * s + this.kick.x * this.shakeScale;
    this.out.y = wave(this.t, 73, 53) * SHAKE.offset * s + this.kick.y * this.shakeScale;
    this.out.roll = wave(this.t, 47, 31) * SHAKE.roll * s;
    this.out.zoom = clamp(this.punch.x, -0.06, 0.06) * this.shakeScale;

    if (this.stop > 0) {
      this.stop -= dt;
      return 0;
    }
    if (this.slow.left > 0) {
      this.slow.left -= dt;
      return this.slow.left < this.slow.ease ? 1 - (1 - this.slow.scale) * Math.max(0, this.slow.left / this.slow.ease) : this.slow.scale;
    }
    return 1;
  }
}
