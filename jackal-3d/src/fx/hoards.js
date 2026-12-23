// The secrets: a glint that gives a place away to a sharp eye, digging, the vault's alarm, and gold when a
// chest springs open. The covers and the chest themselves are drawn by units/hoards.js.

import { DIG_FRAMES } from '../sim/secrets.js';
import { reveal } from '../units/hoards.js';
import { CARD, GROUND, PUFF, rand } from './engine.js';
import { clamp, INK, LIT, mix, TAU } from './shot/tools.js';

const GLINT = { every: 80, reach: 330 };
const SHINE = [1, 0.7, 0.18];
const DROP = { grav: 420 };
const SOFT = { drag: 3.4 };
const EARTH = [0.42, 0.29, 0.17];
const ALARM = { size: 22, color: INK.redHot, life: 1, rise: 22, punch: 1, dx: 0 };

export class Hoards {
  constructor(fx) {
    this.fx = fx;
    this.ticks = 0;
  }

  hear(e, world) {
    this[e.type]?.(e, world);
  }

  dig({ x, y, k }) {
    const { puffs, chips } = this.fx.engine;
    const { jeep } = this.fx;
    for (let i = 0; i < 2; i++) {
      const a = rand(0, TAU);
      puffs.add(PUFF.SOIL, jeep.x + Math.cos(a) * 14, 4, jeep.z + Math.sin(a) * 14, Math.cos(a) * rand(70, 150), rand(90, 190), Math.sin(a) * rand(70, 150), 3, rand(6, 10), rand(0.34, 0.5), { grav: 420 });
    }
    chips.add(x, 6, y, rand(-120, 120), rand(160, 260), rand(-120, 120), rand(4, 7), rand(3, 5), rand(4, 6), EARTH, 0.9);
    if (k > 0.5) this.fx.engine.cards.add(CARD.STAR, x + rand(-12, 12), 14, y + rand(-10, 10), 0, 0, 0, 12, 24, 0.16, INK.cream, INK.gold);
  }

  secret({ kind, x, y }) {
    const { puffs, chips, ground, cards } = this.fx.engine;
    ground.add(GROUND.SOLID_RING, x, 3, y, 24, 130, 0.42, INK.gold, INK.goldDark, 0.85);
    this.fx.signals.column(x, y, INK.gold);
    if (kind === 'rock') return; // its own blast is in deaths.js
    if (kind === 'net') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        puffs.add(PUFF.GRASS, x + Math.cos(a) * 24, 10, y + Math.sin(a) * 20, Math.cos(a) * 120, rand(40, 110), Math.sin(a) * 120, 4, rand(8, 13), rand(0.36, 0.5), SOFT);
        if (i % 3 === 0) chips.add(x, 16, y, Math.cos(a) * 130, rand(180, 280), Math.sin(a) * 130, 12, 1.2, 5, i % 2 ? [0.36, 0.42, 0.2] : [0.45, 0.5, 0.25], 1.3);
      }
    } else if (kind === 'mound') {
      this.fx.dust.ring(x, y, 11, 16, 170, [6, 15], PUFF.SOIL);
      for (let i = 0; i < 5; i++) chips.add(x, 6, y, rand(-160, 160), rand(200, 330), rand(-160, 160), 13, 1.6, 4, INK.wood, 1.5);
    } else {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        cards.add(CARD.RAY, x + Math.cos(a) * 24, 6, y + Math.sin(a) * 24, Math.cos(a), 0.5, Math.sin(a), 60, 9, 0.3, INK.white, INK.web);
        puffs.add(PUFF.PALE, x + Math.cos(a) * 26, 5, y + Math.sin(a) * 26, Math.cos(a) * 150, rand(30, 70), Math.sin(a) * 150, 5, rand(11, 16), rand(0.45, 0.65), SOFT);
      }
    }
  }

  secretLoot({ x, y }, world) {
    const q = world.secrets.find(s => s.x === x && s.y === y);
    const at = q ? this.fx.units.hoards.at(q) : { x, z: y };
    const { cards, ground } = this.fx.engine;
    cards.add(CARD.STAR, at.x, 26, at.z, 0, 0, 0, 70, 110, 0.16, INK.cream, INK.gold);
    ground.add(GROUND.RING, at.x, 3, at.z, 16, 96, 0.34, INK.gold, INK.goldDark, 0.9);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      cards.add(CARD.RAY, at.x, 20, at.z, Math.cos(a), 1.3, Math.sin(a), rand(50, 90), 9, rand(0.24, 0.4), INK.cream, INK.gold);
      cards.add(CARD.STREAK, at.x, 20, at.z, Math.cos(a) * rand(80, 200), rand(260, 420), Math.sin(a) * rand(80, 200), 15, 5, rand(0.5, 0.8), INK.hot, INK.goldDark, DROP);
    }
    this.fx.lights.flash(at.x, 34, at.z, SHINE, { power: 2.6, radius: 240, life: 0.55 });
  }

  vault({ phase, x, y }) {
    if (phase === 'alarm') this.fx.text.say('ALARM!', x, 60, y, this.fx.now, ALARM);
    if (phase === 'off') return;
    this.fx.engine.ground.add(GROUND.SOLID_RING, x, 3, y, 34, 240, 0.5, INK.red, INK.maroon, 0.7);
  }

  after(world) {
    this.ticks++;
    for (const q of world.secrets) {
      if (q.state === 'alarm' && this.ticks % 26 === 0) this.fx.lights.flash(q.x, 40, q.y, LIT.alarm, { power: 1.5, radius: 260, life: 0.34 });
      if (q.found || (this.ticks + q.index * 23) % GLINT.every) continue;
      const { jeep } = this.fx;
      if (Math.hypot(jeep.x - q.x, jeep.z - q.y) > GLINT.reach) continue;
      const high = { net: 24, rock: 34, mound: 8, vault: 9 }[q.kind];
      this.fx.engine.cards.add(CARD.STAR, q.x + rand(-14, 14), high, q.y + rand(-8, 10), 0, 6, 0, 8, 30, 0.34, INK.cream, INK.gold);
    }
  }

  draw(world, rig, alpha, time) {
    const { marks } = this.fx.sprites;
    for (const q of world.secrets) {
      if (!this.fx.sees(q.x, q.y, 200)) continue;
      if (q.state === 'alarm') {
        for (const side of [0, Math.PI]) marks.disc(q.x, q.y, 170, INK.red, 0.4, 0, time * 4.4 + side, 0.32);
        marks.ring(q.x, q.y, 42, 4, INK.red, 0.6 + 0.4 * Math.sin(time * 16), 0.3);
      } else if (q.kind === 'mound' && q.t > 0 && !q.found) {
        const k = clamp((q.t + alpha) / DIG_FRAMES, 0, 1);
        marks.ring(q.x, q.y, 46, 6, INK.goldDark, 0.6);
        marks.arc(q.x, q.y, 46, 6, INK.gold, 1, -Math.PI / 2, Math.PI * k, 0.5);
      } else if (q.found && q.loot > 0) {
        const at = this.fx.units.hoards.at(q);
        const k = reveal(q, alpha);
        marks.glow(at.x, at.z, mix(30, 92, k), INK.gold, 0.7 * k);
      } else if (q.found) {
        const at = this.fx.units.hoards.at(q);
        marks.glow(at.x, at.z, 40, INK.gold, 0.35 + 0.06 * Math.sin(time * 4));
      }
    }
  }
}
