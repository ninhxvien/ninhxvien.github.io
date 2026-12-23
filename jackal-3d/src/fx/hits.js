// What a hit looks like: sparks off steel, dust off cloth, splinters off wood, arcs of plasma,
// burning targets, and everything that happens to the player's own vehicle when it is struck.

import { OPTIONS } from '../config.js';
import { HEAT, OVER, S } from '../sprites.js';
import { CARD, GROUND, PUFF, rand } from './engine.js';
import { Struck } from './shot/struck.js';
import { INK, LIT, mix, TAU } from './shot/tools.js';

const PER_TARGET = 6; // hit effects per target in WINDOW seconds
const WINDOW = 0.1;
const BURN = 0.6; // seconds a target keeps burning after the last lick of flame
const ARCS = 0.18;
const CHAINS = 12;
const UP = Math.PI / 2;

const SPARK = { grav: 380 };
const SLOW = { drag: 5 };
const LICK = { drag: 2, heat: 1 };

export class Hits {
  constructor(fx) {
    this.fx = fx;
    this.engine = fx.engine;
    this.struck = new Struck(fx);
    this.rate = new WeakMap();
    this.wall = {}; // stands for everything that is not an enemy
    this.lit = new Map(); // enemies on fire or crackling: { until, arcs, x0, z0, x, z, seed }
    this.chains = Array.from({ length: CHAINS }, () => ({ x: 0, z: 0, a: 0, long: 0, born: -9, seed: 0 }));
    this.next = 0;
    this.count = 0;
  }

  reset(world) {
    this.lit.clear();
    this.next = this.count = 0;
    this.rate = new WeakMap(); // times start again at 0
    for (const c of this.chains) c.born = -9;
    this.struck.reset(world);
  }

  hear(e, world) {
    switch (e.type) {
      case 'hitSpark':
        this.spark(e);
        break;
      case 'chain':
        this.chain(e);
        break;
      case 'shieldBlock':
        this.block(e);
        break;
      case 'crush':
        this.crush(e);
        break;
      default:
        this.struck.hear(e, world);
    }
  }

  /** False when this target already has enough going on. */
  allowed(target) {
    const key = target ?? this.wall;
    const { now } = this.fx;
    let r = this.rate.get(key);
    if (!r) this.rate.set(key, r = { from: -9, n: 0 });
    if (now - r.from > WINDOW) {
      r.from = now;
      r.n = 0;
    }
    return ++r.n <= PER_TARGET;
  }

  spark(e) {
    if (e.kind === 'flame') this.scorch(e);
    if (!this.fx.sees(e.x, e.y) || !this.allowed(e.enemy)) return;
    this.count++;
    if (e.kind === 'flame') return;
    const y = (e.enemy?.infantry ? 22 : 20) + (e.enemy?.air > 0 ? this.fx.units.heightOf(e.enemy) : 0);
    if (e.kind === 'lightning') this.plasma(e, y);
    else if (e.kind === 'player_torpedo') this.pierce(e, y);
    else (this[e.surface] ?? this.metal).call(this, e, y);
    if (e.crit) this.crit(e, y);
  }

  star(e, y, size, color, edge, life = 0.09) {
    this.engine.cards.add(CARD.STAR, e.x - Math.cos(e.angle) * 4, y, e.y - Math.sin(e.angle) * 4, 0, 0, 0, size, size * 0.8, life, color, edge);
  }

  /** n streaks inside a cone around `angle`. */
  streaks(x, y, z, angle, cone, n, slow, fast, long, color, edge) {
    for (let i = 0; i < n; i++) {
      const a = angle + rand(-cone, cone);
      const v = rand(slow, fast);
      this.engine.cards.add(CARD.STREAK, x, y, z, Math.cos(a) * v, rand(40, 200), Math.sin(a) * v, long * rand(0.8, 1.2), 3.6, rand(0.14, 0.22), color, edge, SPARK);
    }
  }

  // ---------- by surface ----------

  metal(e, y) {
    const back = e.angle + Math.PI;
    this.star(e, y, 25, INK.hot, INK.orange);
    this.streaks(e.x, y, e.y, back, 0.65, OPTIONS.touch ? 3 : 4, 230, 430, 17, INK.hot, INK.ember);
    if (this.count % 3 === 0) this.bits(e, y, back, 1, INK.steel, 4.5);
  }

  flesh(e, y) {
    this.star(e, y, 18, INK.cream, INK.amber, 0.07);
    this.puff(e, y, PUFF.DUST, 2, 2.5, 6.5);
  }

  wood(e, y) {
    const n = e.kind === 'crush' ? 5 : 2;
    this.bits(e, y - 6, e.angle + (e.kind === 'crush' ? 0 : Math.PI), n, INK.wood, 9);
    this.puff(e, y - 6, PUFF.DUST, e.kind === 'crush' ? 3 : 1, 3, 8);
    if (e.kind !== 'crush') this.star(e, y, 15, INK.cream, INK.amber, 0.06);
  }

  stone(e, y) {
    this.star(e, y, 16, INK.cream, INK.amber, 0.06);
    this.puff(e, y - 2, PUFF.STONE, 2, 3, 8);
    this.bits(e, y, e.angle + Math.PI, 1, INK.stone, 4);
  }

  /** The round glances off the shield trooper. */
  shield(e, y) {
    this.streaks(e.x, y, e.y, e.angle + Math.PI + (this.count % 2 ? 0.8 : -0.8), 0.25, 2, 320, 460, 24, INK.cream, INK.amber);
  }

  bits(e, y, angle, n, color, size) {
    for (let i = 0; i < n; i++) {
      const a = angle + rand(-0.8, 0.8);
      const v = rand(50, 140);
      this.engine.chips.add(e.x, y, e.y, Math.cos(a) * v, rand(110, 230), Math.sin(a) * v, size * rand(0.8, 1.3), 1.6, size * 0.45, color, rand(0.6, 0.9), 0);
    }
  }

  puff(e, y, look, n, from, to) {
    for (let i = 0; i < n; i++) {
      const a = e.angle + Math.PI + rand(-1, 1);
      const v = rand(30, 80);
      this.engine.puffs.add(look, e.x, y, e.y, Math.cos(a) * v, rand(16, 46), Math.sin(a) * v, from, to * rand(0.85, 1.15), rand(0.22, 0.32), SLOW);
    }
  }

  // ---------- by weapon ----------

  crit(e, y) {
    this.engine.cards.add(CARD.STAR, e.x, y + 4, e.y, 0, 0, 0, 38, 32, 0.12, INK.cream, INK.gold);
    this.engine.ground.add(GROUND.RING, e.x, 4, e.y, 6, 30, 0.18, INK.hot, INK.goldDark, 0.8);
    this.streaks(e.x, y, e.y, e.angle, 1.2, 3, 260, 420, 20, INK.cream, INK.gold);
  }

  plasma(e, y) {
    this.star(e, y, 40, INK.ice, INK.cyanDeep, 0.11);
    this.streaks(e.x, y, e.y, e.angle, 0.5, 5, 260, 480, 20, INK.cyan, INK.cyanDeep);
    this.fx.lights.flash(e.x, 26, e.y, LIT.plasma, { power: 1.2, radius: 110, life: 0.3 });
    if (e.enemy) this.touch(e.enemy).arcs = this.fx.now + ARCS;
  }

  /** The torpedo goes straight through: two crossing cuts and a spray out of the far side. */
  pierce(e, y) {
    for (const lean of [-0.5, 0.5]) {
      const a = e.angle + lean;
      this.engine.cards.add(CARD.RAY, e.x - Math.cos(a) * 24, y, e.y - Math.sin(a) * 24, Math.cos(a), 0, Math.sin(a), 58, 9, 0.13, INK.ice, INK.cyan);
    }
    this.streaks(e.x, y, e.y, e.angle, 0.55, 6, 300, 520, 24, INK.cyan, INK.cyanDeep);
    this.bits(e, y, e.angle, 2, INK.steel, 6);
  }

  scorch(e) {
    if (!e.enemy) return;
    this.touch(e.enemy).until = this.fx.now + BURN;
    if (this.count++ % 4 === 0) this.engine.puffs.add(PUFF.FIRE, e.x, 18, e.y, Math.cos(e.angle) * 50, 60, Math.sin(e.angle) * 50, 4, 9, 0.26, LICK);
  }

  chain(e) {
    const c = this.chains[this.next++ % CHAINS];
    c.x = e.x0;
    c.z = e.y0;
    c.a = Math.atan2(e.y1 - e.y0, e.x1 - e.x0);
    c.long = Math.hypot(e.x1 - e.x0, e.y1 - e.y0);
    c.born = this.fx.now;
    c.seed = Math.random();
  }

  block(e) {
    if (!this.allowed(e.enemy)) return;
    this.engine.cards.add(CARD.STAR, e.x, 24, e.y, 0, 0, 0, 24, 18, 0.08, INK.white, INK.steel);
  }

  crush(e) {
    this.engine.cards.add(CARD.STAR, e.x, 16, e.y, 0, 0, 0, 34, 28, 0.1, INK.cream, INK.amber);
    for (let i = 0; i < 5; i++) {
      const a = e.angle + (i % 2 ? 1 : -1) * rand(0.5, 1.5);
      const v = rand(70, 150);
      this.engine.puffs.add(PUFF.DUST, e.x, 5, e.y, Math.cos(a) * v, rand(14, 40), Math.sin(a) * v, 4, rand(8, 12), rand(0.3, 0.42), SLOW);
    }
    this.bits(e, 14, e.angle, 2, INK.steel, 5);
  }

  // ---------- targets that burn or crackle ----------

  touch(enemy) {
    let r = this.lit.get(enemy);
    if (!r) {
      r = { until: 0, arcs: 0, x0: enemy.x, z0: enemy.y, x: enemy.x, z: enemy.y, seed: Math.random() };
      this.lit.set(enemy, r);
    }
    return r;
  }

  after(world) {
    const { now } = this.fx;
    for (const [e, r] of this.lit) {
      if (e.dead) r.until = Math.min(r.until, now + 0.12);
      if (now > r.until && now > r.arcs) {
        this.lit.delete(e);
        continue;
      }
      r.x0 = r.x;
      r.z0 = r.z;
      r.x = e.x;
      r.z = e.y;
    }
    this.struck.after(world);
  }

  draw(world, rig, alpha, time) {
    const { sprites } = this.fx;
    for (const [e, r] of this.lit) {
      const x = mix(r.x0, r.x, alpha);
      const z = mix(r.z0, r.z, alpha);
      if (!this.fx.sees(x, z)) continue;
      if (time < r.until) {
        const high = (e.infantry ? 26 : 34) * Math.min(1, (r.until - time) * 5);
        const wide = e.r * 0.45;
        sprites.from(OVER.MINE, S.FLAME, x - wide, 10, z + 3, 0, UP, high, 17, undefined, 1, HEAT.FIRE, 0, r.seed);
        sprites.from(OVER.MINE, S.FLAME, x + wide, 14, z - 3, 0, UP, high * 0.8, 14, undefined, 1, HEAT.FIRE, 0, r.seed + 0.4);
      }
      if (time < r.arcs) {
        const beat = Math.floor(time * 30);
        for (let i = 0; i < 3; i++) {
          const a = beat * 2.4 + i * (TAU / 3) + r.seed * 6;
          sprites.along(OVER.MINE, S.BOLT, x + Math.cos(a) * e.r * 0.5, 24, z + Math.sin(a) * e.r * 0.5, a + 1.2, 0.3, e.r * 1.7, 9, INK.cyan, 1, 0, 0, r.seed + i * 0.3);
        }
      }
    }
    for (const c of this.chains) {
      const u = (time - c.born) / 0.17;
      if (u < 0 || u >= 1) continue;
      sprites.from(OVER.MINE, S.BOLT, c.x, 24, c.z, c.a, 0, c.long + 8, 12 * (1 - u * 0.6), INK.cyan, 1, 0, 0, c.seed);
    }
    this.struck.draw(world, alpha, time);
  }
}

