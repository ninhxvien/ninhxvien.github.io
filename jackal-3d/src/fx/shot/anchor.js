// A barrel tip that moves with its owner: kept one step back as well, so flashes and jets stay on
// the gun at any refresh rate.

import { mix, turnTo } from './tools.js';

export class Anchor {
  constructor(units, who = null, options = {}) {
    this.units = units;
    this.now = { x: 0, y: 0, z: 0, a: 0 };
    this.was = { x: 0, y: 0, z: 0, a: 0 };
    this.out = { x: 0, y: 0, z: 0, a: 0 };
    this.fresh = true;
    this.hang(who, options);
  }

  /** who: 'gun', 'heavy', 'side', 'rack' or an enemy. options as in units.tip(). */
  hang(who, options) {
    this.who = who;
    this.options = options;
    this.body = null;
    this.fresh = true;
  }

  /** Follows a thing without a barrel of its own (a drone beside the jeep) at a fixed offset. */
  ride(body, dx, y, dz, a) {
    this.body = body;
    this.dx = dx;
    this.dz = dz;
    this.out.a = this.was.a = this.now.a = a;
    this.now.y = y;
    this.fresh = true;
  }

  step(world) {
    const { was, now } = this;
    was.x = now.x; was.y = now.y; was.z = now.z; was.a = now.a;
    if (this.body) {
      now.x = this.body.x + this.dx;
      now.z = this.body.y + this.dz;
    } else {
      const t = this.units.tip(world, this.who, this.options);
      now.x = t.x; now.y = t.y; now.z = t.z; now.a = t.a;
    }
    if (this.fresh || Math.hypot(now.x - was.x, now.z - was.z) > 60) {
      was.x = now.x; was.y = now.y; was.z = now.z; was.a = now.a;
      this.fresh = false;
    }
  }

  at(alpha) {
    const { was, now, out } = this;
    out.x = mix(was.x, now.x, alpha);
    out.y = mix(was.y, now.y, alpha);
    out.z = mix(was.z, now.z, alpha);
    out.a = turnTo(was.a, now.a, alpha);
    return out;
  }
}
