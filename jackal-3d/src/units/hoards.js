// The four hiding places and the chest in each. The chest never opens under the jeep: it comes out beside it.

import { DIG_FRAMES } from '../sim/secrets.js';

const LID = 34; // frames between `found` and the loot, see sim/secrets.js
const CLEAR = 52; // from the middle of the jeep to the chest
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = t => 1 - (1 - t) * (1 - t);
const opt = { scale: 1, sx: 1, sy: 1, tilt: 0, roll: 0, open: 0, tint: null };
function set(open = 0, sy = 1, tilt = 0, roll = 0, scale = 1) {
  return Object.assign(opt, { scale, sx: scale, sy, tilt, roll, open, tint: null });
}

/** How far the reveal is, 0..1. */
export const reveal = (q, alpha = 0) => (q.found ? clamp(1 - (q.loot - alpha) / LID, 0, 1) : 0);

export class Hoards {
  constructor(units) {
    this.units = units;
    this.places = []; // per secret: where its chest stands
  }

  reset() {
    this.places.length = 0;
  }

  /** Called when a secret is found. */
  place(q, p) {
    let dx = q.x - p.x;
    let dz = q.y - p.y;
    const d = Math.hypot(dx, dz);
    if (d >= CLEAR) return (this.places[q.index] = { x: q.x, z: q.y });
    if (d < 6) {
      dx = 0;
      dz = -1;
    } else {
      dx /= d;
      dz /= d;
    }
    return (this.places[q.index] = { x: p.x + dx * CLEAR, z: p.y + dz * CLEAR });
  }

  at(q) {
    return this.places[q.index] ?? { x: q.x, z: q.y };
  }

  draw(world, alpha, time) {
    const { units } = this;
    for (const q of world.secrets) {
      if (!units.sees(q.x, q.y, 120)) continue;
      const k = reveal(q, alpha);
      this[q.kind](q, k, time);
      if (q.found) this.drawChest(q, k, time);
    }
  }

  drawChest(q, k, time) {
    const at = this.at(q);
    const up = ease(clamp(k / 0.4, 0, 1));
    const lid = clamp((k - 0.62) / 0.38, 0, 1);
    const shake = k > 0.36 && k < 0.7 ? Math.sin(time * 85) * 0.05 : 0;
    const hop = Math.sin(clamp((k - 0.6) / 0.4, 0, 1) * Math.PI) * 5;
    // Its front looks down the screen, at the player.
    this.units.put('chest', at.x, (1 - up) * -26 + hop, at.z, Math.PI / 2 - 0.2, set(lid * lid * (3 - 2 * lid), 1, shake, shake * 0.7, 1.12));
  }

  net(q, k, time) {
    const { units } = this;
    if (!q.found) {
      units.put('secret.net', q.x, 0, q.y, 0, set(0, 1 + Math.sin(time * 1.7 + q.x) * 0.02, 0, Math.sin(time * 1.3) * 0.008));
      return;
    }
    if (k >= 1) return;
    // Torn off: it flies up behind the jeep and is gone.
    const t = ease(k);
    units.put('secret.net', q.x - t * 34, t * 40, q.y + t * 30, t * 0.8, set(0, 1 - 0.7 * k, 0.7 * t, 0.5 * t, 1 - 0.75 * k * k));
  }

  rock() {} // stands as a unit until it breaks, see specs.js

  mound(q, k) {
    const dug = q.found ? 1 : q.t / DIG_FRAMES;
    if (k >= 0.5) return;
    this.units.put('secret.mound', q.x, -dug * 3.4 - k * 10, q.y, 0, set(0, 1, 0, 0, 1 + dug * 0.08));
  }

  vault(q, k) {
    this.units.put('secret.hatch', q.x, 0, q.y, 0, set(ease(clamp(k / 0.5, 0, 1))));
  }
}
