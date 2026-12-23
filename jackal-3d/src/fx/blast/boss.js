// Bosses: smoke and sparks that tell how badly one is hurt, the break into its second phase, and its
// end. The end is played on the game clock, so the slow motion of the kill stretches the first blast
// and the pops of the sim, and the last explosion comes at full speed.

import { CARD, GROUND, PUFF, rand, rgb } from '../engine.js';
import { RECIPES } from './recipes.js';

const TAU = Math.PI * 2;
const CREAM = rgb(0xfffcea);
const HOT = rgb(0xffe87a);
const RED = rgb(0xe24618);
const ALARM = rgb(0xe22822);
const ALARM_DARK = rgb(0x8a121c);
const FLASH = [1, 0.945, 0.86];

const GATHER = 0.62; // seconds after the kill at which everything is drawn in
const END = 0.76; // and at which it goes up
const LATER = [0.16, 0.28, 0.43]; // smaller blasts after that
const EXHAUST = 5; // flames that shoot out of the hull while it dies

/** Vents of each boss, hull space [forward, height, right]. */
const VENTS = {
  boss_bulldozer: [[-46, 50, 16], [-46, 50, -16], [-10, 52, 30]],
  boss_railtank: [[-58, 40, 14], [-58, 40, -14], [-20, 44, -24]],
  boss_citadel: [[-50, 48, 26], [-50, 48, -26], [10, 56, 34]],
  boss_gunship: [[-10, 37, 17], [-10, 37, -17], [-43, 29, 20]], // above the hull, which hovers
  boss_spider: [[-37, 32, 12], [-37, 32, -12], [-72, 17, 0]],
  boss_flame: [[-51, 18, 15], [-51, 18, -15], [-10, 40, 14]],
  boss_storm: [[-51, 18, 15], [-51, 18, -15], [-18, 46, 0]],
};
const SMOKE = Object.freeze({ drag: 0.6 });
const SMOULDER = Object.freeze({ drag: 0.6, heat: 0.45 });

export class BossFx {
  constructor(fx) {
    this.fx = fx;
    this.reset();
  }

  reset() {
    this.end = null; // { x, z, at, step } once it is dying
    this.tick = 0;
  }

  hear(e) {
    if (e.type === 'slam') this.slam(e);
    else if (e.type === 'bossPhase') this.breakOpen(e.boss);
    else if (e.type === 'stun') this.steam(e.boss);
    else if (e.type === 'kill' && e.enemy.isBoss) this.kill(e.enemy);
  }

  after(world) {
    this.tick++;
    if (this.end) return this.stepEnd();
    if (!world.bossActive || !world.boss) return;
    for (const b of [world.boss, world.boss.partner]) if (b && !b.dead) this.wounds(b);
  }

  vent(b, i) {
    const list = VENTS[b.type] ?? VENTS.boss_bulldozer;
    const [along, y, across] = list[i % list.length];
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    at.x = b.x + along * c - across * s;
    at.y = y + (this.fx.units.heightOf(b) ?? 0);
    at.z = b.y + along * s + across * c;
    return at;
  }

  /** One smoking vent under 75%, fire out of it in phase 2, black smoke and sparks at the end. */
  wounds(b) {
    const left = b.hp / b.maxHp;
    const { puffs, cards } = this.fx.engine;
    if (left < 0.75 && this.tick % 10 === 0 && this.fx.blasts.pyro.crowd() < 2) {
      const v = this.vent(b, 0);
      const bad = left < 0.25;
      puffs.add(b.phase === 2 ? PUFF.FIRE : PUFF.SMOKE, v.x, v.y, v.z, 12 + rand(-6, 6), 80, -18, bad ? 7 : 4, bad ? 21 : 13, bad ? 1.1 : 0.85, b.phase === 2 ? SMOULDER : SMOKE);
    }
    if (b.phase === 2 && this.tick % 20 === 0) {
      const v = this.vent(b, 1);
      cards.add(CARD.FLAME, v.x, v.y - 4, v.z, b.vx * 60, 0, b.vy * 60, 15, 26, 0.7, CREAM, CREAM);
    }
    if (left < 0.25 && this.tick % 25 === 0) {
      const v = this.vent(b, 2);
      this.sparks(v, 5, 260);
    }
  }

  sparks(v, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.fx.engine.cards.add(CARD.STREAK, v.x, v.y, v.z, Math.cos(a) * speed * rand(0.6, 1), rand(80, 260), Math.sin(a) * speed * rand(0.6, 1), 14, 4, rand(0.25, 0.45), HOT, RED, { grav: 420 });
    }
  }

  /** The spider comes down. */
  slam({ x, y, r }) {
    const { fx } = this;
    fx.blasts.pyro.play(RECIPES.slam, x, y, { scale: r / 138 + 0.15, reach: r });
    fx.blasts.breakGround(fx.groundAt(x, y), x, y);
    fx.feel.shake(r > 100 ? 0.45 : 0.6);
    fx.feel.zoom(0.015);
    fx.feel.buzz(45);
  }

  breakOpen(b) {
    const { fx } = this;
    fx.engine.ground.add(GROUND.SOLID_RING, b.x, 4, b.y, 40, 200, 0.35, ALARM, ALARM_DARK, 0.9);
    for (let i = 0; i < 3; i++) {
      const v = this.vent(b, i);
      fx.blasts.pyro.play(RECIPES.hullPop, v.x, v.z, { delay: i * 0.07, mark: false });
      this.sparks(v, 5, 380);
    }
    this.dustRing(b.x, b.y, 14, 70, 260);
  }

  dustRing(x, z, n, radius, speed) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.15, 0.15);
      this.fx.engine.puffs.add(PUFF.DUST, x + Math.cos(a) * radius, 5, z + Math.sin(a) * radius, Math.cos(a) * speed, rand(10, 34), Math.sin(a) * speed, 8, 21, rand(0.45, 0.6), { drag: 5 });
    }
  }

  /** Overheated after a charge: pale steam from every vent. */
  steam(b) {
    for (let i = 0; i < 9; i++) {
      const v = this.vent(b, i);
      this.fx.engine.puffs.add(PUFF.PALE, v.x, v.y, v.z, rand(-50, 50), rand(90, 150), rand(-40, 20), 5, 17, rand(0.5, 0.75), { delay: i * 0.05, drag: 1.6 });
    }
    this.dustRing(b.x, b.y, 8, 60, 180);
  }

  // ---------- the end ----------

  kill(b) {
    const { fx } = this;
    if (this.end || (b.partner && !b.partner.dead)) return this.twinDown(b);
    this.end = { boss: b, x: b.x, z: b.y, at: fx.now, step: 0 };
    fx.blasts.pyro.play(RECIPES.bossBreak, b.x, b.y);
    for (let i = 0; i < EXHAUST; i++) {
      const v = this.vent(b, i);
      fx.engine.cards.add(CARD.FLAME, v.x + rand(-8, 8), v.y * 0.6, v.z + rand(-8, 8), 0, 0, 0, 22, 66, END - i * 0.03, CREAM, CREAM, { delay: 0.05 + i * 0.03 });
    }
  }

  /** The other one fights on, so this one goes up at once and leaves the stage. */
  twinDown(b) {
    const { fx } = this;
    fx.blasts.pyro.play(RECIPES.twinEnd, b.x, b.y);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.2 + 0.4;
      fx.blasts.pyro.play(RECIPES.pop, b.x + Math.cos(a) * 44, b.y + Math.sin(a) * 34, { delay: 0.14 + i * 0.13, scale: 1.3, y: 10, mark: false });
    }
    fx.wrecks.add({ x: b.x, z: b.y, angle: b.angle, kind: 'boss', delay: 0.4 });
    fx.feel.shake(0.8);
    fx.feel.zoom(0.02);
    fx.feel.buzz([50, 20, 80]);
  }

  stepEnd() {
    const { fx, end } = this;
    const age = fx.now - end.at;
    if (end.step === 0 && age >= GATHER) {
      end.step++;
      for (let i = 0; i < 12; i++) { // the air is pulled in
        const a = (i / 12) * TAU + rand(-0.2, 0.2);
        fx.engine.cards.add(CARD.STREAK, end.x + Math.cos(a) * 120, rand(20, 60), end.z + Math.sin(a) * 120, Math.cos(a) * -1000, 0, Math.sin(a) * -1000, 60, 6, END - GATHER, CREAM, HOT);
      }
    } else if (end.step === 1 && age >= END) {
      end.step++;
      const { pyro } = fx.blasts;
      pyro.play(RECIPES.bossEnd, end.x, end.z);
      LATER.forEach((delay, i) => {
        const a = i * 2.3 + 0.8;
        pyro.play(RECIPES.pop, end.x + Math.cos(a) * 62, end.z + Math.sin(a) * 48, { delay, scale: 1.7, y: 10, mark: false });
      });
      fx.wrecks.add({ x: end.x, z: end.z, angle: end.boss.angle, kind: 'boss', delay: 0.45 });
      fx.feel.shake(1);
      fx.feel.zoom(0.03);
      fx.feel.screenFlash(FLASH, 0.22, 5);
      fx.feel.buzz([60, 30, 120]);
    }
  }
}

const at = { x: 0, y: 0, z: 0 }; // reused by vent()
