// Surprise attacks from the sky: where units under parachutes come down, how hard, and what beating them
// looks like. Also the ring under an elite and the secret cards that strike on their own (nova, ram, scrap).
// The bodies in the air are drawn by units/raids.js, falling shells by markers.js and shot/sky.js.

import { OVER, S } from '../sprites.js';
import { RECIPES } from './blast/recipes.js';
import { CARD, GROUND, PUFF, rand } from './engine.js';
import { clamp, ease, INK, LIT, mix, TAU } from './shot/tools.js';

const SLAM = 46; // reach of a tank coming down, as in sim/director.js
const PLANE_HIGH = 262;
const SPARK = { grav: 420 };
const SOFT = { drag: 3 };
const RAM = { size: 20, color: INK.gold, life: 0.7, rise: 30, punch: 1, dx: 0 };

export class Raids {
  constructor(fx) {
    this.fx = fx;
  }

  hear(e, world) {
    this[e.type]?.(e, world);
  }

  siege({ phase, x, y }) {
    if (phase !== 'won') return;
    const { ground, cards } = this.fx.engine;
    ground.add(GROUND.SOLID_RING, x, 3, y, 30, 190, 0.45, INK.gold, INK.goldDark, 0.8);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      cards.add(CARD.CHEVRON, x + Math.cos(a) * 34, 12, y + Math.sin(a) * 34, 0, rand(120, 190), 0, 18, 14, rand(0.5, 0.7), INK.hot, INK.goldDark, { delay: i * 0.02 });
    }
  }

  jump({ x, y, enemy }) {
    if (!this.fx.sees(x, y, 240)) return;
    const n = enemy.infantry ? 2 : 5;
    for (let i = 0; i < n; i++) this.fx.engine.puffs.add(PUFF.PALE, x + rand(-12, 12), 212, y + rand(-10, 10), rand(-40, 40), rand(-30, 20), rand(-30, 30), 5, rand(10, 15), rand(0.35, 0.5), SOFT);
  }

  touchdown({ x, y, heavy }) {
    if (!this.fx.sees(x, y, 60)) return;
    if (!heavy) {
      this.fx.dust.ring(x, y, 5, 6, 80, [3, 9]);
      return;
    }
    this.fx.blasts.pyro.play(RECIPES.slam, x, y, { scale: 0.6, reach: SLAM + 14 });
    this.fx.dust.ring(x, y, 10, 26, 210, [6, 17]);
  }

  /** A tank that was shot down under its parachute. */
  crash(x, z) {
    const { pyro } = this.fx.blasts;
    pyro.play(RECIPES.slam, x, z, { scale: 0.5, reach: 70 });
    pyro.play(RECIPES.pop, x, z, { y: 12, mark: false });
    if (this.fx.sees(x, z)) this.fx.feel.shake(0.3);
  }

  // ---------- secret cards ----------

  nova({ x, y, r }) {
    const { ground, cards, puffs } = this.fx.engine;
    ground.add(GROUND.SOLID_RING, x, 3, y, 24, r, 0.32, INK.cyan, INK.cyanDeep, 0.95);
    ground.add(GROUND.GLOW, x, 3, y, r * 0.9, r * 1.1, 0.3, INK.cyan, INK.cyanDeep, 0.5);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + rand(-0.2, 0.2);
      const far = r * rand(0.55, 0.95);
      cards.add(CARD.ARC, x + Math.cos(a) * 18, 22, y + Math.sin(a) * 18, Math.cos(a) * far, -14, Math.sin(a) * far, 22, 22, 0.09, INK.ice, INK.cyanDeep, { delay: rand(0, 0.12) });
      puffs.add(PUFF.PLASMA, x + Math.cos(a) * 24, 10, y + Math.sin(a) * 24, Math.cos(a) * r * 3, 20, Math.sin(a) * r * 3, 6, 12, 0.34, { drag: 4 });
    }
    this.fx.lights.flash(x, 30, y, LIT.plasma, { power: 2.4, radius: r * 1.7, life: 0.3 });
  }

  batter({ x, y, angle }) {
    const { cards, chips } = this.fx.engine;
    cards.add(CARD.STAR, x, 24, y, 0, 0, 0, 60, 84, 0.12, INK.cream, INK.gold);
    for (let i = 0; i < 9; i++) {
      const a = angle + rand(-0.9, 0.9);
      const v = rand(200, 420);
      cards.add(CARD.STREAK, x, 20, y, Math.cos(a) * v, rand(60, 240), Math.sin(a) * v, 22, 5, rand(0.22, 0.36), INK.hot, INK.orange, SPARK);
    }
    for (let i = 0; i < 3; i++) chips.add(x, 20, y, Math.cos(angle + rand(-0.8, 0.8)) * 170, rand(180, 280), Math.sin(angle + rand(-0.8, 0.8)) * 170, 8, 2, 6, INK.steel, 1.2, 0.6);
    this.fx.text.say('RAM!', x, 60, y, this.fx.now, RAM);
  }

  scrap({ x, y }) {
    if (!this.fx.sees(x, y)) return;
    const { jeep } = this.fx;
    const time = 0.32;
    for (let i = 0; i < 3; i++) {
      this.fx.engine.cards.add(CARD.PLUS, x + rand(-8, 8), 18, y + rand(-8, 8), (jeep.x - x) / time, 40, (jeep.z - y) / time, 13, 8, time, INK.green, INK.greenDark, { delay: i * 0.05 });
    }
  }

  // ---------- once per picture ----------

  draw(world, rig, alpha, time) {
    for (const e of world.near) {
      if (e.dead) continue;
      if (e.air > 0) this.landing(e, alpha, time);
      else if (e.elite) this.crown(e, alpha, time);
    }
    if (world.plane) this.trails(world.plane, alpha);
  }

  /** Red and filling where a tank slams down, a thin ring for a man. */
  landing(e, alpha, time) {
    if (!this.fx.sees(e.toX, e.toY, 60)) return;
    const { marks, alerts } = this.fx.sprites;
    const k = clamp(1 - (e.air - alpha) / e.airMax, 0, 1);
    if (e.infantry) {
      marks.dashes(e.toX, e.toY, mix(34, 17, ease(k)), 3.6, INK.red, 0.35 + 0.5 * k, 4, 0.55, time * 1.6, 0.2);
      return;
    }
    const color = e.air < 14 && (time * 12) % 1 < 0.5 ? INK.white : INK.red;
    marks.disc(e.toX, e.toY, SLAM - 2, INK.red, mix(0.25, 0.6, k), k);
    marks.ring(e.toX, e.toY, SLAM, 5.4, color, 1, 0.35);
    marks.ring(e.toX, e.toY, SLAM * (2.1 - 1.1 * k), 4, color, 0.35 + 0.6 * k);
    alerts.ring(e.toX, e.toY, SLAM, 3.4, color, 0.45, 0.35);
  }

  /** An elite stands on a ring of its own: it is worth more, and it is worse. */
  crown(e, alpha, time) {
    if (!this.fx.sees(e.x, e.y) || e.emerge < 1) return;
    const { marks } = this.fx.sprites;
    const r = e.r + 14;
    marks.glow(e.x, e.y, r * 1.7, INK.amber, 0.3 + 0.08 * Math.sin(time * 5));
    marks.dashes(e.x, e.y, r, 4.4, INK.amber, 0.9, 5, 0.6, time * 0.9, 0.45);
  }

  trails({ x, y, dir }, alpha) {
    const px = x + (alpha - 1) * 7.4 * dir - dir * 6;
    for (const side of [-113, 113]) this.fx.sprites.from(OVER.MINE, S.TRAIL, px - dir * 170, PLANE_HIGH + 25, y + side, dir > 0 ? 0 : Math.PI, 0, 170, 6, INK.cream, 0.45, 1);
  }
}
