// Loose bodies: blown-off turrets, thrown soldiers, plates, wheels. Real little rigid bodies on the
// flat ground, stepped with the sim at 60 Hz. They settle flat, stay a while, then sink away.

import { Quaternion, Vector3 } from 'three';

const GRAVITY = 0.3; // sim units per frame^2
const CAP = 56;
const axis = new Vector3();
const spin = new Quaternion();
const settle = new Quaternion();
const forward = new Vector3();
const up = new Vector3();

export class Flyers {
  constructor(parts, onLand) {
    this.parts = parts;
    this.onLand = onLand;
    this.list = [];
  }

  clear() {
    this.list = [];
  }

  /**
   * lie: 'side' (a body, ends on its back or belly), 'flat' (a turret, ends upright or upside down).
   * hold = frames it stays after landing; 0 keeps it for the whole stage.
   */
  add(name, { x, y, z, angle = 0, vx = 0, vy = 5, vz = 0, spinRate = 0.12, lie = 'flat', rest = 4, roof = 16, hold = 240, heavy = 0, scale = 1, char = 0, heat = 0, draw = {}, onRest = null }) {
    if (this.list.length >= CAP) {
      const i = this.list.findIndex(f => f.hold > 0);
      if (i < 0) return null;
      this.list.splice(i, 1);
    }
    const q = new Quaternion().setFromAxisAngle(axis.set(0, 1, 0), -angle);
    // Tumble around the horizontal axis across the flight direction, plus a bit of everything.
    const run = Math.hypot(vx, vz) || 1;
    const w = new Vector3(vz / run, (Math.random() - 0.5) * 0.7, -vx / run).multiplyScalar(spinRate * (0.75 + Math.random() * 0.5));
    const f = { name, x, y, z, px: x, py: y, pz: z, vx, vy, vz, q, w, lie, rest, roof, hold, heavy, scale, char, heat, draw, onRest, age: 0, down: 0, bounces: 0 };
    this.list.push(f);
    return f;
  }

  step() {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.age++;
      f.px = f.x;
      f.py = f.y;
      f.pz = f.z;
      f.heat = Math.max(0, f.heat - 0.0032);
      if (f.down) {
        f.down++;
        if (f.down < 20) this.flatten(f, 0.24);
        if (f.hold && f.down > f.hold) {
          f.y -= 0.35;
          if (f.y < -26) this.list.splice(i, 1);
        }
        continue;
      }
      f.vy -= GRAVITY;
      f.x += f.vx;
      f.y += f.vy;
      f.z += f.vz;
      const speed = f.w.length();
      if (speed > 1e-4) f.q.premultiply(spin.setFromAxisAngle(axis.copy(f.w).divideScalar(speed), speed)).normalize();
      if (f.y > f.rest || f.vy > 0) continue;
      f.y = f.rest;
      f.bounces++;
      this.onLand?.(f, -f.vy);
      if (-f.vy > 1.7 && f.bounces < 4) {
        f.vy *= -0.36;
        f.vx *= 0.58;
        f.vz *= 0.58;
        f.w.multiplyScalar(0.6);
      } else {
        f.down = 1;
        f.vx = f.vz = f.vy = 0;
        f.onRest?.(f);
      }
    }
  }

  /** Turns the body towards the nearest stable pose. */
  flatten(f, k) {
    if (f.lie === 'side') {
      up.set(0, 1, 0).applyQuaternion(f.q); // the spine must end up horizontal
      axis.set(up.x, 0, up.z);
      if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0);
      axis.normalize();
      settle.setFromUnitVectors(up, axis);
    } else {
      up.set(0, 1, 0).applyQuaternion(f.q);
      settle.setFromUnitVectors(up, axis.set(0, up.y >= 0 ? 1 : -1, 0));
    }
    settle.multiply(f.q);
    f.q.slerp(settle, k).normalize();
  }

  draw(alpha, sees) {
    for (const f of this.list) {
      if (!sees(f.x, f.z)) continue;
      const m = (a, b) => a + (b - a) * alpha;
      // Things that end upside down rest on their roof, so lift them by their height.
      up.set(0, 1, 0).applyQuaternion(f.q);
      const lift = f.lie === 'flat' && up.y < 0 ? -up.y * f.roof * f.scale : 0;
      this.parts.get(f.name).addTurned(m(f.px, f.x), m(f.py, f.y) + lift, m(f.pz, f.z), f.q, { scale: f.scale, char: f.char, flash: f.heat, ...f.draw });
    }
  }
}

export const headingOf = q => {
  forward.set(1, 0, 0).applyQuaternion(q);
  return Math.atan2(forward.z, forward.x);
};
