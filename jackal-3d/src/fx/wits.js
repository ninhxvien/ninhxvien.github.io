// The clever enemies at work: shouts and rolls, welding, a gun going up, dives, webs. What they threaten with
// (lanes, rings) is drawn by tells.js; how they move is in units/elites.js.

import { CARD, GROUND, PUFF, rand } from './engine.js';
import { INK, TAU } from './shot/tools.js';

const SOFT = { drag: 3 };
const FALL = { grav: 420 };
const SHOUT = { size: 17, color: INK.redHot, life: 1, rise: 20, punch: 0.9, dx: 0 };
const GOOD = { size: 17, color: INK.gold, life: 0.9, rise: 26, punch: 0.9, dx: 0 };
const ORDERS = { charge: 'CHARGE!', surround: 'SURROUND!', mortar: 'FIRE MORTARS!' };
const GRIT = [0.42, 0.31, 0.18];

export class Wits {
  constructor(fx) {
    this.fx = fx;
    this.sites = []; // guns being put up: { e, x, z, t }
  }

  reset() {
    this.sites.length = 0;
  }

  hear(e) {
    if (e.x !== undefined && !this.fx.sees(e.x, e.y, 60)) return;
    this[e.type]?.(e);
  }

  // ---------- soldiers ----------

  // The shout, its end and the panic may come within a second: each has its own line.
  order({ phase, kind, x, y }) {
    if (phase === 'call') this.fx.text.say(ORDERS[kind], x, 66, y, this.fx.now, SHOUT);
    else if (phase === 'cut') this.fx.text.say('ORDER CUT!', x, 66, y - 28, this.fx.now, GOOD);
    else this.fx.engine.ground.add(GROUND.SOLID_RING, x, 3, y, 34, 210, 0.42, INK.amber, INK.goldDark, 0.75);
  }

  panic({ x, y }) {
    this.fx.text.say('PANIC!', x, 66, y - 56, this.fx.now, GOOD);
  }

  dodge({ x, y, angle, enemy }) {
    if (enemy.fly) return;
    for (let i = 0; i < 4; i++) {
      const a = angle + Math.PI + rand(-0.8, 0.8);
      this.fx.engine.puffs.add(PUFF.DUST, x, 3, y, Math.cos(a) * rand(50, 120), rand(10, 30), Math.sin(a) * rand(50, 120), 3, rand(7, 10), rand(0.26, 0.4), SOFT);
    }
  }

  // ---------- the engineer ----------

  mend({ x, y, enemy, patient }) {
    const a = Math.atan2(patient.y - enemy.y, patient.x - enemy.x);
    const { cards } = this.fx.engine;
    const px = enemy.x + Math.cos(a) * 34;
    const pz = enemy.y + Math.sin(a) * 34;
    cards.add(CARD.STAR, px, 20, pz, 0, 0, 0, 26, 14, 0.08, INK.white, INK.cyan);
    for (let i = 0; i < 2; i++) cards.add(CARD.STREAK, px, 20, pz, rand(-120, 120), rand(60, 200), rand(-120, 120), 11, 3, 0.26, INK.white, INK.cyanDeep, FALL);
    if (Math.random() < 0.34) cards.add(CARD.PLUS, patient.x + rand(-18, 18), 34, patient.y + rand(-14, 14), 0, 62, 0, 13, 9, 0.6, INK.redHot, INK.maroon); // red: it helps the enemy
  }

  building({ enemy, x, y, frames }) {
    this.sites.push({ e: enemy, x, z: y, t: frames });
  }

  gunBuilt({ x, y }) {
    this.fx.dust.ring(x, y, 8, 16, 120, [4, 12]);
    this.fx.engine.ground.add(GROUND.RING, x, 3, y, 16, 62, 0.26, INK.redHot, INK.maroon, 0.8);
  }

  after() {
    for (let i = this.sites.length - 1; i >= 0; i--) {
      const s = this.sites[i];
      if (--s.t <= 0 || !s.e.build || s.e.dead) {
        this.sites.splice(i, 1);
        continue;
      }
      if (s.t % 9 === 0) {
        const a = rand(0, TAU);
        const { cards, puffs, chips } = this.fx.engine;
        cards.add(CARD.STREAK, s.x + Math.cos(a) * 12, 16, s.z + Math.sin(a) * 12, Math.cos(a) * 130, rand(90, 210), Math.sin(a) * 130, 12, 3.5, 0.28, INK.hot, INK.ember, FALL);
        puffs.add(PUFF.DUST, s.x + Math.cos(a) * 18, 3, s.z + Math.sin(a) * 18, Math.cos(a) * 60, 16, Math.sin(a) * 60, 3, 9, 0.4, SOFT);
        if (s.t % 18 === 0) chips.add(s.x, 8, s.z, Math.cos(a) * 80, rand(120, 200), Math.sin(a) * 80, 4, 3, 4, GRIT, 0.7);
      }
    }
  }

  // ---------- raider, hunter, crawler, spider ----------

  mineDropped({ x, y }) {
    this.fx.dust.ring(x, y, 4, 6, 60, [3, 7]);
    this.fx.engine.ground.add(GROUND.RING, x, 3, y, 8, 34, 0.24, INK.redHot, INK.maroon, 0.8);
  }

  dive({ enemy, x, y, angle }) {
    const { cards } = this.fx.engine;
    const high = this.fx.units.heightOf(enemy);
    cards.add(CARD.STAR, x, high, y, 0, 0, 0, 54, 34, 0.12, INK.cream, INK.red);
    for (const side of [-1, 1]) cards.add(CARD.FLAME, x - Math.cos(angle) * 12 - Math.sin(angle) * side * 8, high, y - Math.sin(angle) * 12 + Math.cos(angle) * side * 8, 0, 0, 0, 12, 24, 0.24, INK.hot, INK.ember);
  }

  webLand({ x, y, r }) {
    const { puffs, ground } = this.fx.engine;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rand(-0.3, 0.3);
      puffs.add(PUFF.PALE, x + Math.cos(a) * 10, 5, y + Math.sin(a) * 10, Math.cos(a) * r * 2.6, rand(20, 60), Math.sin(a) * r * 2.6, 4, rand(9, 13), 0.36, { drag: 4 });
    }
    ground.add(GROUND.RING, x, 3, y, 10, r, 0.18, INK.web, INK.steel, 0.9);
  }
}
