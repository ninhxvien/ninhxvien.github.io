// What comes down from the sky: the transport plane, units under their parachutes, canopies that come down
// empty, burning tanks that fall. And what marks an elite: bigger, darker, a banner on the back.

import { airHeight } from '../sim/director.js';

const PLANE = { high: 262, scale: 0.92, speed: 7.4 }; // speed as in the sim, for the steps in between
const OPENS = 0.12; // the parachute opens when this share of the way is behind the unit..
const BLOWS_UP = 0.16; // ..and is full after this much more
const HANG = { man: 24, big: 34 }; // where the lines are tied, above the unit's feet
const WIND = { x: 0.55, z: -0.3 };
const LIE = 46; // frames an empty canopy lies on the ground before it is gone
const FALL = 0.42; // burning tank, units per frame^2
export const ELITE = { scale: 1.2, tint: [0.74, 0.62, 0.7] };

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** Overshoots once: cloth that catches the air. */
const pop = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

const opt = { scale: 1, sx: 1, sy: 1, tilt: 0, roll: 0, spin: 0, open: 0, phase: 0, flash: 0, tint: null };
function set(scale, sx = scale, sy = scale, tilt = 0, roll = 0) {
  Object.assign(opt, { scale, sx, sy, tilt, roll, spin: 0, open: 0, phase: 0, flash: 0, tint: null });
  return opt;
}

export class Raids {
  constructor(units) {
    this.units = units;
    this.empty = []; // canopies without a load: { name, x, y, z, was.., a, seed, down }
  }

  reset() {
    this.empty.length = 0;
  }

  step() {
    for (let i = this.empty.length - 1; i >= 0; i--) {
      const c = this.empty[i];
      c.xWas = c.x;
      c.yWas = c.y;
      c.zWas = c.z;
      if (c.y > 0) {
        c.y = Math.max(0, c.y - c.sink);
        c.sink = Math.min(2.6, c.sink + 0.05);
      } else if (++c.down > LIE) {
        this.empty.splice(i, 1);
        continue;
      }
      const drag = c.y > 0 ? 1 : Math.max(0, 1 - c.down / 16);
      c.x += (WIND.x + c.vx) * drag;
      c.z += (WIND.z + c.vz) * drag;
      c.vx *= 0.94;
      c.vz *= 0.94;
    }
  }

  /** The load is down, or dead: its canopy goes on alone. */
  letGo(e, high, { vx = 0, vz = 0 } = {}) {
    const name = e.infantry ? 'chute.man' : 'chute.big';
    const y = high + (e.infantry ? HANG.man : HANG.big);
    this.empty.push({ name, x: e.x, y, z: e.y, xWas: e.x, yWas: y, zWas: e.y, vx, vz, a: (e.x * 0.37) % 6, sink: 0.7, down: 0, from: Math.max(y, 30) });
  }

  /** How a unit hangs in the air: { y, open 0..1, tilt, roll }. */
  hang(e, r, alpha, time) {
    const { hung } = this;
    const k = clamp(1 - (e.air - alpha) / e.airMax, 0, 1);
    hung.y = mix(r.highWas, r.high, alpha);
    hung.open = clamp((k - OPENS) / BLOWS_UP, 0, 1);
    const swing = 0.17 * (1 - k * 0.6) * hung.open;
    hung.tilt = Math.sin(time * 2.1 + r.seed * 20) * swing;
    hung.roll = Math.cos(time * 1.7 + r.seed * 30) * swing;
    return hung;
  }

  hung = { y: 0, open: 0, tilt: 0, roll: 0 };

  drawChute(e, x, z, h) {
    if (h.open <= 0) return;
    const wide = 0.12 + 0.88 * pop(h.open);
    const o = set(wide, wide, 0.55 + 0.45 * h.open, h.tilt * 0.7, h.roll * 0.7);
    this.units.put(e.infantry ? 'chute.man' : 'chute.big', x, h.y + (e.infantry ? HANG.man : HANG.big), z, (e.x * 0.01) % 6, o);
  }

  /** The hull of a tank shot down in the air. Returns its height; 0 once it lies there. */
  fallen(r, age) {
    return r.death.from > 0 ? Math.max(0, r.death.from - 0.5 * FALL * age * age) : 0;
  }

  draw(world, alpha, time) {
    const { units } = this;
    if (world.plane) {
      const { x, y, dir } = world.plane;
      const o = set(PLANE.scale, PLANE.scale, PLANE.scale, 0.02 + Math.sin(time * 2.3) * 0.012, Math.sin(time * 1.6) * 0.05);
      o.spin = time * 34;
      units.put('plane', x + (alpha - 1) * PLANE.speed * dir, PLANE.high + Math.sin(time * 1.9) * 2, y, dir > 0 ? 0 : Math.PI, o);
    }
    for (const c of this.empty) {
      const y = mix(c.yWas, c.y, alpha);
      if (!units.sees(c.x, c.z, 90)) continue;
      const slack = clamp(1 - y / c.from, 0, 1); // the cloth gives way as it comes down
      const gone = clamp((c.down - LIE + 16) / 16, 0, 1);
      const wide = (1 + 0.16 * slack) * (1 - gone);
      const hang = c.name === 'chute.man' ? HANG.man + 12 : HANG.big + 24; // origin to the edge of the cloth
      units.put(c.name, mix(c.xWas, c.x, alpha), y - hang * slack * slack + 1, mix(c.zWas, c.z, alpha), c.a, set(wide, wide, Math.max(0.09, 1 - 0.91 * slack ** 1.5) * (1 - gone * 0.5), 0.5 * slack * (1 - slack) * 2, 0.25 * slack * (1 - slack) * 2));
    }
  }

  /** The banner on an elite's back. */
  drawFlag(e, spec, x, y, z, a, time) {
    const man = spec.kind === 'soldier';
    const back = man ? 7 : 20;
    const up = man ? 14 : 20;
    const o = set(man ? 0.92 : 1.25);
    o.phase = time * 7;
    o.tilt = 0.12;
    this.units.put('elite.flag', x - Math.cos(a) * back, y + up, z - Math.sin(a) * back, a, o);
  }
}

export { airHeight };
