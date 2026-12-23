// Fixed 60Hz accumulator + pre/post-step interpolation tracker (position, camera & shortest-arc angles)

import { angleDiff } from '../sim/rng.js';

export const STEP = 1000 / 60;

export class Pace {
  constructor() {
    this.period = STEP;
    this.clear();
  }
  clear() {
    this.ahead = 0;
    this.alpha = 1;
  }
  /** speed: 1 = real time, 0 = frozen, between = slow motion. */
  frame(ms, speed = 1) {
    if (speed !== 1) return this.spend(Math.min(ms, STEP * 5) * speed);
    if (ms < 60 && ms > 2) {
      this.period += (Math.max(4, Math.min(34, ms)) - this.period) * (Math.abs(ms - this.period) < 3 ? 0.05 : 0.004);
    }
    const beats = Math.max(1, Math.round(ms / this.period));
    let dt = Math.abs(ms - beats * this.period) < this.period * 0.3 ? beats * this.period : ms;
    if (Math.abs(this.period - STEP) < 0.6 && dt !== ms) dt = beats * STEP;
    return this.spend(Math.min(dt, STEP * 5));
  }

  spend(dt) {
    this.ahead += dt;
    let steps = 0;
    while (this.ahead > 0.01) {
      this.ahead -= STEP;
      steps++;
    }
    this.alpha = Math.max(0, Math.min(1, 1 + this.ahead / STEP));
    return steps;
  }
}

export class Track {
  constructor() {
    this.was = new WeakMap();
  }

  before(obj, keys = ['x', 'y']) {
    let rec = this.was.get(obj);
    if (!rec) {
      rec = { from: {}, to: {} };
      this.was.set(obj, rec);
    }
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      rec.from[k] = obj[k];
      if (rec.to[k] === undefined) rec.to[k] = obj[k];
    }
  }

  after(obj, keys = ['x', 'y'], jumpLimit = 100) {
    let rec = this.was.get(obj);
    if (!rec) {
      rec = { from: {}, to: {} };
      this.was.set(obj, rec);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        rec.from[k] = rec.to[k] = obj[k];
      }
      return;
    }
    const xk = keys[0];
    const yk = keys[1];
    const jumped =
      xk !== undefined &&
      yk !== undefined &&
      rec.from[xk] !== undefined &&
      rec.from[yk] !== undefined &&
      Math.abs(obj[xk] - rec.from[xk]) + Math.abs(obj[yk] - rec.from[yk]) > jumpLimit;

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      rec.to[k] = obj[k];
      if (jumped || rec.from[k] === undefined) rec.from[k] = obj[k];
    }
  }

  note(obj, keys = ['x', 'y'], jumpLimit = 100) {
    this.before(obj, keys);
    this.after(obj, keys, jumpLimit);
  }

  pos(obj, alpha, kx = 'x', ky = 'y') {
    const rec = alpha < 1 && this.was.get(obj);
    if (!rec || rec.from[kx] === undefined || rec.to[kx] === undefined) {
      return { x: obj[kx], y: obj[ky] };
    }
    return {
      x: rec.from[kx] + (rec.to[kx] - rec.from[kx]) * alpha,
      y: rec.from[ky] + (rec.to[ky] - rec.from[ky]) * alpha,
    };
  }

  angle(obj, key, alpha) {
    const rec = alpha < 1 && this.was.get(obj);
    if (!rec || rec.from[key] === undefined || rec.to[key] === undefined) {
      return obj[key];
    }
    return rec.from[key] + angleDiff(rec.from[key], rec.to[key]) * alpha;
  }
}
