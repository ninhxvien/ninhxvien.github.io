// Keeps one record per projectile, so the picture can move it smoothly between steps and let it
// leave the barrel tip although the sim starts it inside the vehicle.

import { COMBAT_Y } from '../../config.js';
import { airHeight } from '../../sim/director.js';
import { angleDiff } from '../../sim/rng.js';
import { mix } from './tools.js';

const LEAVE_PLAYER = 4; // steps until a shot has moved from the barrel onto its true path
const LEAVE_ENEMY = 6;
const LEAVE_RACK = 11; // rockets swing in from the rack on the side of the hull
const CATCH_UP = 0.6; // share of its speed a round loses until it is where the sim has it
const SKYWARD = 46; // a shot that will pass this close to a unit in the air flies up to it
const LOB = { player_napalm: 74, player_napalm_sub: 40 }; // height of the arc

function blank() {
  return {
    b: null, id: 0, kind: '', mine: true, gun: '', side: false, seed: 0, age: 0, seen: 0,
    x0: 0, y0: 0, z0: 0, x: 0, y: 0, z: 0, // one step ago, now
    ox: 0, oy: 0, oz: 0, ahead: 0, // barrel tip minus the sim's starting point: sideways, up, and along the flight
    a0: 0, a: 0, slope: 0, run: 0, stride: 0, fromY: COMBAT_Y, leave: LEAVE_PLAYER, prey: null, far: 1, lift: 0,
  };
}

export class Flights {
  /** hooks: born(flight, world), step(flight, world), gone(flight, world) */
  constructor(units, hooks) {
    this.units = units;
    this.hooks = hooks;
    this.live = [];
    this.byId = new Map();
    this.spare = [];
    this.muzzles = []; // enemies that fired in this step
    this.stamp = 0;
    this.volley = 0; // rounds of the main gun, and rockets, that left in this step
    this.salvo = 0;
  }

  reset() {
    for (const f of this.live) this.spare.push(f);
    this.live.length = 0;
    this.byId.clear();
    this.muzzles.length = 0;
  }

  fired(enemy) {
    this.muzzles.push(enemy);
  }

  step(world) {
    this.stamp++;
    this.volley = 0;
    this.salvo = 0;
    for (const b of world.bullets) {
      let f = this.byId.get(b.id);
      const fresh = !f;
      if (fresh) f = this.add(b, world);
      f.seen = this.stamp;
      this.move(f, b);
      if (fresh) this.hooks.born(f, world);
      else this.hooks.step(f, world);
    }
    this.muzzles.length = 0;
    let keep = 0;
    for (const f of this.live) {
      if (f.seen === this.stamp) {
        this.live[keep++] = f;
        continue;
      }
      this.byId.delete(f.id);
      this.hooks.gone(f, world);
      f.b = null;
      this.spare.push(f);
    }
    this.live.length = keep;
  }

  add(b, world) {
    const f = this.spare.pop() ?? blank();
    const p = world.player;
    f.b = b;
    f.id = b.id;
    f.kind = b.kind;
    f.mine = b.fromPlayer;
    f.seed = (b.id * 0.618034) % 1;
    f.age = 0;
    f.run = 0;
    f.slope = 0;
    f.a = f.a0 = b.angle;
    f.leave = f.mine ? LEAVE_PLAYER : LEAVE_ENEMY;
    const x = b.arc ? b.startX : b.x - b.vx;
    const z = b.arc ? b.startY : b.y - b.vy;
    const from = this.origin(f, b, world, x, z);
    f.gun = b.gun ? p.mainGun : '';
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    f.ahead = (from.x - x) * c + (from.z - z) * s;
    f.ox = from.x - x - f.ahead * c;
    f.oy = from.y - COMBAT_Y;
    f.oz = from.z - z - f.ahead * s;
    f.fromY = from.y;
    f.prey = f.mine && !b.arc ? this.prey(b, world, x, z) : null;
    f.far = f.prey ? Math.max(30, Math.hypot(f.prey.x - x, f.prey.y - z)) : 1;
    f.lift = 0;
    f.x = from.x;
    f.y = from.y;
    f.z = from.z;
    this.live.push(f);
    this.byId.set(b.id, f);
    return f;
  }

  /** The unit under a parachute this shot is meant for. In the sim everything is flat, so it only looks higher. */
  prey(b, world, x, z) {
    let best = null;
    let least = SKYWARD;
    for (const e of world.near) {
      if (!(e.air > 0) || e.dead) continue;
      const dx = e.x - x;
      const dz = e.y - z;
      if (dx * b.vx + dz * b.vy <= 0) continue;
      const off = Math.abs(dx * Math.sin(b.angle) - dz * Math.cos(b.angle));
      if (off < least) {
        least = off;
        best = e;
      }
    }
    return best;
  }

  /** Extra height of a shot on its way up; past its prey it keeps the height it has. */
  climb(f, b) {
    const e = f.prey;
    if (!e) return f.lift;
    const left = Math.hypot(e.x - b.x, e.y - b.y);
    const passed = (e.x - b.x) * b.vx + (e.y - b.y) * b.vy <= 0;
    if (e.dead || passed) f.prey = null;
    else f.lift = Math.max(f.lift, (airHeight(e) + 8) * Math.max(0, 1 - left / f.far));
    return f.lift;
  }

  /** Where the shot really comes out. */
  origin(f, b, world, x, z) {
    f.side = false;
    if (b.fromPlayer) {
      const p = world.player;
      if (b.gun) {
        const off = angleDiff(p.turretAngle, b.angle);
        f.side = Math.abs(off) > 0.33;
        if (!f.side) return this.units.tip(world, 'gun', { index: Math.abs(off) < 0.002 ? this.volley++ : off > 0 ? 1 : 0 });
        return { x, y: COMBAT_Y + 2, z };
      }
      if (b.kind === 'player_napalm_sub') return { x, y: 14, z };
      if (b.kind.startsWith('player_') && p.heavyLv > 1) {
        f.leave = LEAVE_RACK;
        return this.units.tip(world, 'rack', { angle: b.angle, index: this.units.rackTurn + this.salvo++ });
      }
      if (b.kind.startsWith('player_')) return { x, y: this.units.tip(world, 'heavy', { angle: b.angle }).y, z };
      return { x, y: 42, z }; // drones hover above the jeep
    }
    let shooter = null;
    let best = 80;
    for (const e of this.muzzles) {
      const d = Math.hypot(e.x - x, e.y - z);
      if (d < best) {
        best = d;
        shooter = e;
      }
    }
    if (!shooter) return { x, y: 24, z };
    if (Math.abs(angleDiff(shooter.turretAngle, b.angle)) > 0.9) return shooter.isBoss ? { x, y: 30, z } : this.units.tip(world, shooter, { angle: b.angle });
    // Twin guns: take the barrel on the side the sim used.
    const across = (x - shooter.x) * -Math.sin(b.angle) + (z - shooter.y) * Math.cos(b.angle);
    return this.units.tip(world, shooter, { index: across > 1 ? 1 : 0 });
  }

  move(f, b) {
    f.age++;
    f.x0 = f.x;
    f.y0 = f.y;
    f.z0 = f.z;
    f.a0 = f.a;
    if (b.arc) {
      const t = Math.min(1, b.t);
      const left = f.mine ? Math.max(0, 1 - f.age / f.leave) ** 2 : 0;
      f.a = Math.atan2(b.endY - b.startY, b.endX - b.startX);
      f.x = b.x + (f.ox + Math.cos(f.a) * f.ahead) * left;
      f.z = b.y + (f.oz + Math.sin(f.a) * f.ahead) * left;
      f.y = mix(f.fromY, 5, t * t) + 4 * (LOB[b.kind] ?? 60) * t * (1 - t);
    } else {
      const left = Math.max(0, 1 - f.age / f.leave) ** 2;
      const speed = Math.hypot(b.vx, b.vy);
      // A barrel longer than the sim thinks: the round waits for its true place, it never flies back.
      const ahead = f.ahead > 0 ? Math.max(0, f.ahead - speed * f.age * CATCH_UP) : f.ahead * left;
      f.x = b.x + f.ox * left + (b.vx / speed) * ahead;
      f.y = COMBAT_Y + f.oy * left + this.climb(f, b);
      f.z = b.y + f.oz * left + (b.vy / speed) * ahead;
      f.a = Math.atan2(b.vy, b.vx);
    }
    const flat = Math.hypot(f.x - f.x0, f.z - f.z0);
    f.stride = flat;
    f.run += flat;
    f.slope = Math.atan2(f.y - f.y0, Math.max(1, flat));
  }
}
