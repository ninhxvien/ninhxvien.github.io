// Every round in the air, the player's and the enemy's: bullets, shells, flames, bolts, rockets and
// their trails, plus what falls from the sky. Looks per weapon are in shot/looks.js.

import { HEAT, OVER, S } from '../sprites.js';
import { Parts } from '../units/parts.js';
import { Anchor } from './shot/anchor.js';
import { Flights } from './shot/flight.js';
import { JET_REACH, LOOK } from './shot/looks.js';
import { Sky } from './shot/sky.js';
import { INK, LIT, mix, turnTo } from './shot/tools.js';

const GHOSTS = 24;

export class Shots {
  constructor(fx) {
    this.fx = fx;
    this.sprites = fx.sprites;
    this.marks = fx.sprites.marks;
    this.engine = fx.engine;
    this.parts = new Parts(fx.scene);
    this.flights = new Flights(fx.units, this);
    this.sky = new Sky(this);
    this.nozzle = new Anchor(fx.units, 'gun');
    this.halo = { alpha: 0.55, over: OVER.MINE };
    this.at = { x: 0, y: 0, z: 0, a: 0, slope: 0, alpha: 0, time: 0, opt: { scale: 1, sy: 1, tilt: 0, roll: 0 } };
    this.ghosts = Array.from({ length: GHOSTS }, () => ({ x: 0, y: 0, z: 0, a: 0, long: 0, wide: 0, color: null, born: -9, life: 1 }));
    this.reset();
  }

  reset() {
    this.flights.reset();
    this.sky.reset();
    this.ghostAt = 0;
    for (const g of this.ghosts) g.born = -9;
    this.jet = this.jetWas = 0; // how far the flame gun is open, 0..1
    this.jetTill = -1;
  }

  hear(e, world) {
    if (e.type === 'enemyMuzzle' && e.enemy) this.flights.fired(e.enemy);
    else if (e.type === 'muzzle' && e.gun === 'flamer') this.jetTill = this.fx.now + 0.11;
    else if (e.type === 'airstrike') this.sky.call(world);
  }

  after(world) {
    this.flights.step(world);
    this.sky.step(world);
    this.jetWas = this.jet;
    const open = !world.player.dead && this.fx.now < this.jetTill ? 1 : 0;
    this.jet += (open - this.jet) * (open ? 0.45 : 0.3);
    if (world.player.mainGun === 'flamer') this.nozzle.step(world);
  }

  // ---------- called by Flights ----------

  born(f, world) {
    LOOK[f.kind]?.born?.(this, f, world);
  }

  step(f, world) {
    LOOK[f.kind]?.step?.(this, f, world);
  }

  gone(f, world) {
    LOOK[f.kind]?.gone?.(this, f, world);
  }

  /** The light a fast round leaves on its path for a moment after it is gone. */
  ghost(f, long, wide, color, life) {
    const g = this.ghosts[this.ghostAt++ % GHOSTS];
    g.x = f.x;
    g.y = f.y;
    g.z = f.z;
    g.a = f.a;
    g.long = Math.min(long, f.run);
    g.wide = wide;
    g.color = color;
    g.born = this.fx.now;
    g.life = life;
  }

  // ---------- drawing ----------

  draw(world, rig, alpha, time) {
    const { at } = this;
    this.parts.begin();
    at.alpha = alpha;
    at.time = time;
    const v = rig.view;
    for (const f of this.flights.live) {
      const look = LOOK[f.kind];
      if (!look?.draw) continue;
      at.x = mix(f.x0, f.x, alpha);
      at.z = mix(f.z0, f.z, alpha);
      if (at.x < v.x0 - 60 || at.x > v.x1 + 60 || at.z < v.z0 - 60 || at.z > v.z1 + 90) continue;
      at.y = mix(f.y0, f.y, alpha);
      at.a = turnTo(f.a0, f.a, alpha);
      at.slope = f.slope;
      look.draw(this, f, at);
    }
    for (const g of this.ghosts) {
      const u = (time - g.born) / g.life;
      if (u < 0 || u >= 1) continue;
      this.sprites.from(OVER.MINE, S.TRAIL, g.x - Math.cos(g.a) * g.long, g.y, g.z - Math.sin(g.a) * g.long, g.a, 0, g.long, g.wide * (1 - u * 0.7), g.color, 0.8 * (1 - u), 1);
    }
    this.drawJet(world, alpha, time);
    this.sky.draw(world, alpha, time);
    this.parts.end();
  }

  /** The flame gun: a roaring jet at the nozzle; the fire balls further out are ordinary puffs. */
  drawJet(world, alpha, time) {
    if (world.player.mainGun !== 'flamer' || world.player.dead) return;
    const tip = this.nozzle.at(alpha);
    const open = mix(this.jetWas, this.jet, alpha);
    if (open < 0.06) {
      this.sprites.from(OVER.MINE, S.FLAME, tip.x, tip.y, tip.z, tip.a, 0.5, 9, 5, undefined, 1, HEAT.FIRE, 0, 0.3); // pilot light
      return;
    }
    const long = JET_REACH * open;
    this.sprites.from(OVER.MINE, S.JET, tip.x, tip.y - 1, tip.z, tip.a, -0.06, long, 36 * (0.4 + 0.6 * open), undefined, 1, HEAT.FIRE, 0, 0.1);
    this.marks.glow(tip.x + Math.cos(tip.a) * 90, tip.z + Math.sin(tip.a) * 90, 110, INK.orange, 0.3 * open);
    const beat = 1 + 0.2 * Math.sin(time * 88);
    this.fx.lights.hold(tip.x + Math.cos(tip.a) * 60, 25, tip.z + Math.sin(tip.a) * 60, LIT.fire, 1.15 * open * beat, 160);
  }

  /** One of each model, so nothing is uploaded in the middle of a fight. */
  warmUp(point) {
    const names = ['rocket', 'swarm', 'torpedo', 'napalm', 'shell', 'enemy', 'missile', 'grenade', 'airbomb'].map(n => `shot.${n}`);
    this.parts.begin();
    for (const n of [...names, 'jet']) this.parts.get(n).add(point.x, 0, point.z, 0, {});
    this.parts.end();
  }
}
