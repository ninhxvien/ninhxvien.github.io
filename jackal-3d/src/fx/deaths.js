// How each kind of enemy dies. The unit layer burns the hull and throws the turret or the body; this
// adds the blast, the pieces and what makes the kinds different: rockets that fly off, ammunition that
// keeps cracking, a tower that folds. All of it is thrown at once with birth delays, so nothing here
// has to be remembered between steps.

import { RECIPES } from './blast/recipes.js';
import { CARD, PUFF, rand, rgb } from './engine.js';

const TAU = Math.PI * 2;
const HOT = rgb(0xffe87a);
const ORANGE = rgb(0xfa7c1e);
const RED = rgb(0xe24618);
const CREAM = rgb(0xfffcea);
const BRASS = rgb(0xe0a93b);
const STEEL = rgb(0x6a8199);
const CYAN = rgb(0x70f0ff);
const CYAN_DEEP = rgb(0x229ed6);

const LOOK = {
  tank: 'tank', rocket_tank: 'tank', turret: 'gun', hidden_turret: 'gun', wall_cannon: 'gun', circle_tower: 'dome', sniper: 'sniperTower',
  power_station: 'power', prison_bunker: 'bunker', supply_warehouse: 'warehouse', wood_fence: 'wood', crate: 'wood',
  red_barrel: 'barrel', exp_crate: 'ammo', landmine: 'artillery', raider: 'bike', hunter: 'missile', crawler: 'artillery', cracked_rock: 'boulder',
};
const SOLDIERS = new Set(['soldier', 'tunnel_soldier', 'bazooka_soldier', 'officer', 'engineer']);
/** Kinds whose own fireball replaces the fireball of the shell that killed them. */
const FIREBALL = new Set(['tank', 'gun', 'dome', 'power', 'warehouse', 'bike']);
const MOST_WAIT = 0.05; // a hull burns at once, so its blast may not come later than this
const FUSE_SHOWS = 0.05; // a barrel that has to wait longer is seen burning until then

export class Deaths {
  constructor(fx) {
    this.fx = fx;
    this.list = []; // this step: { enemy, x, z, angle, cause, delay, reach }
    this.extras = {
      rocket_tank: d => this.looseRockets(d),
      circle_tower: d => this.gunPorts(d),
      sniper: d => this.fire(d.x, 20, d.z, 14, 26, 0.5, d.delay + 0.25),
      power_station: (d, world) => this.shortCircuit(d, world),
      supply_warehouse: d => this.pops(d, 2, [0.15, 0.32], 44),
      red_barrel: d => this.spillFuel(d),
      exp_crate: d => this.cookOff(d),
    };
  }

  reset() {
    this.list.length = 0;
  }

  hear(e, world) {
    if (e.type === 'kill' && !e.enemy.isBoss) {
      const chained = e.cause === 'blast' ? this.fx.blasts.arrival(e.x, e.y) : 0;
      this.list.push({ enemy: e.enemy, x: e.x, z: e.y, angle: e.angle, cause: e.cause, delay: e.enemy.explosiveRadius ? chained : Math.min(chained, MOST_WAIT), reach: 0 });
    } else if (e.type === 'explosion' && e.player) {
      this.jeep(e.x, e.y, world.player.bodyAngle);
    }
  }

  /** The barrel, ammo box or mine that just died here, if one did. */
  explosive(x, z) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      if (d.enemy.explosiveRadius && d.x === x && d.z === z) return d;
    }
    return null;
  }

  after(world) {
    for (const d of this.list) {
      if (SOLDIERS.has(d.enemy.type)) this.soldier(d);
      else this.object(d, world);
    }
    this.list.length = 0;
  }

  object(d, world) {
    const { fx } = this;
    const { pyro } = fx.blasts;
    const name = LOOK[d.enemy.type] ?? 'wood';
    const recipe = RECIPES[name];
    // Killed by a shell or a rocket: one blast, with the shock wave of whichever is bigger.
    let ring = true;
    if (FIREBALL.has(name)) {
      const shell = fx.blasts.around(d.x, d.z);
      if (shell) {
        shell.taken = true;
        if (shell.size > recipe.size) d.reach = shell.r;
      }
    } else if (d.cause === 'blast' && !d.enemy.explosiveRadius) {
      ring = false;
    }
    if (d.delay > FUSE_SHOWS && d.enemy.explosiveRadius) this.fire(d.x, 4, d.z, 18, 30, d.delay + 0.06, 0);
    if (fx.groundAt(d.x, d.z) === 'water' && !(d.enemy.air > 0)) pyro.play(RECIPES.water, d.x, d.z, { delay: d.delay, mark: false });
    const high = d.enemy.air > 0 ? fx.units.heightOf(d.enemy) : 0; // under its parachute
    pyro.play(recipe, d.x, d.z, { delay: d.delay, angle: d.angle, ring: ring && !high, reach: d.reach, y: high || (d.enemy.fly ? 14 : 0), mark: !high });
    if (high) return;
    if (recipe.crater > 60) fx.blasts.breakGround(fx.groundAt(d.x, d.z), d.x, d.z, d.delay);
    if (fx.sees(d.x, d.z, 120)) this.extras[d.enemy.type]?.(d, world);
  }

  // ---------- soldiers ----------

  soldier(d) {
    const { fx } = this;
    const { pyro } = fx.blasts;
    const { cards, chips } = fx.engine;
    const { x, z, angle, cause } = d;
    if (!fx.sees(x, z)) return;
    if (cause === 'flame' && !(d.enemy.air > 0)) return this.runsBurning(d);
    if (cause === 'lightning') return pyro.play(RECIPES.shocked, x, z);
    const high = d.enemy.air > 0 ? fx.units.heightOf(d.enemy) : 0;
    cards.add(CARD.STAR, x, 20 + high, z, 0, 0, 0, 26, 32, 0.08, CREAM, ORANGE);
    pyro.play(cause === 'crush' || cause === 'dash' ? RECIPES.crushed : RECIPES.soldier, x, z, { angle, y: high });
    if (high) return;
    if (d.enemy.visual === 'shield') chips.add(x, 24, z, Math.cos(angle) * 110, 250, Math.sin(angle) * 110, 18, 2.4, 13, STEEL, 2.2, 0.4);
  }

  /** The unit layer lets him run 30 units in 34 frames, then drop: the flames go with him. */
  runsBurning({ x, z, angle }) {
    const { cards, puffs } = this.fx.engine;
    const run = 30 / (34 / 60);
    const vx = Math.cos(angle) * run;
    const vz = Math.sin(angle) * run;
    for (let i = 0; i < 2; i++) cards.add(CARD.FLAME, x + rand(-3, 3), 8 + i * 9, z, vx, 0, vz, 15 - i * 3, 30, 0.62, CREAM, CREAM, { delay: i * 0.05 });
    this.fire(x + vx * 0.57, 2, z + vz * 0.57, 20, 22, 0.9, 0.5);
    for (let i = 0; i < 3; i++) puffs.add(PUFF.SMOKE, x + vx * 0.2 * i, 34, z + vz * 0.2 * i, 8, 70, -8, 4, 11, 0.6, { delay: 0.2 * i, drag: 0.5 });
  }

  // ---------- things that make a kind special ----------

  fire(x, y, z, width, height, life, delay = 0) {
    this.fx.engine.cards.add(CARD.FLAME, x, y, z, 0, 0, 0, width, height, life, CREAM, CREAM, { delay });
  }

  pops(d, n, at, spread) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.fx.blasts.pyro.play(RECIPES.pop, d.x + Math.cos(a) * spread * 0.7, d.z + Math.sin(a) * spread * 0.5, { delay: d.delay + (at[i] ?? rand(...at)), y: rand(4, 26), mark: false });
    }
  }

  /** Its own rockets light up and corkscrew away. */
  looseRockets(d) {
    const { cards, puffs } = this.fx.engine;
    const turn = rand(0, TAU);
    for (let i = 0; i < 5; i++) {
      const a = turn + (i / 5) * TAU + rand(-0.3, 0.3);
      const start = d.delay + 0.07 + i * 0.065;
      const far = rand(70, 125);
      const time = rand(0.22, 0.32);
      const v = far / time;
      const vx = Math.cos(a) * v;
      const vz = Math.sin(a) * v;
      cards.add(CARD.STREAK, d.x, 28, d.z, vx * 1.4, 20, vz * 1.4, 34, 8, time, CREAM, ORANGE, { delay: start });
      for (let k = 1; k <= 4; k++) {
        const t = (k / 5) * time;
        const swing = Math.sin(k * 2.4 + i) * 9;
        puffs.add(PUFF.PALE, d.x + vx * t - Math.sin(a) * swing, 28 + Math.cos(k * 2.4 + i) * 7, d.z + vz * t + Math.cos(a) * swing, vx * 0.06, 16, vz * 0.06, 2.6, 8.5, 0.42, { delay: start + t });
      }
      this.fx.blasts.pyro.play(RECIPES.pop, d.x + vx * time, d.z + vz * time, { delay: start + time, scale: 0.8, y: 8, mark: false });
    }
  }

  /** Flames shoot out of the ports one after the other, all the way round. */
  gunPorts(d) {
    const { cards } = this.fx.engine;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      cards.add(CARD.MUZZLE, d.x + Math.cos(a) * 24, 14, d.z + Math.sin(a) * 24, Math.cos(a), 0.05, Math.sin(a), 46, 30, 0.13, HOT, RED, { delay: d.delay + i * 0.02 });
    }
  }

  shortCircuit(d, world) {
    const { cards } = this.fx.engine;
    for (let k = 0; k < 11; k++) {
      for (let i = 0; i < 2; i++) {
        const a = rand(0, TAU);
        const far = rand(34, 62);
        cards.add(CARD.ARC, d.x + rand(-10, 10), rand(30, 52), d.z + rand(-10, 10), Math.cos(a) * far, -30, Math.sin(a) * far, 20, 20, 0.05, CYAN, CYAN_DEEP, { delay: d.delay + k * 0.045 });
      }
    }
    this.fx.lights.flash(d.x, 26, d.z, [0.3, 0.9, 1], { power: 1.8, radius: 220, life: 0.3, delay: d.delay + 0.18 });
    for (const g of world.gates) { // the last of the current runs to the gate it fed
      if (!g.powerIds?.includes(d.enemy.id)) continue;
      const x = g.x + g.w / 2;
      const z = g.y + g.h / 2;
      if (Math.hypot(x - d.x, z - d.z) > 700) continue;
      for (let k = 0; k < 5; k++) cards.add(CARD.ARC, d.x, 34, d.z, x - d.x, -10, z - d.z, 34, 34, 0.06, CYAN, CYAN_DEEP, { delay: d.delay + 0.12 + k * 0.05 });
    }
  }

  /** Burning fuel lands around the barrel. */
  spillFuel(d) {
    const { puffs } = this.fx.engine;
    const turn = rand(0, TAU);
    for (let i = 0; i < 6; i++) {
      const a = turn + (i / 6) * TAU + rand(-0.4, 0.4);
      const far = rand(38, 80);
      const time = rand(0.24, 0.34);
      puffs.add(PUFF.FIRE, d.x, 20, d.z, (Math.cos(a) * far) / time, 60, (Math.sin(a) * far) / time, 4.5, 3, time, { delay: d.delay + 0.02, grav: 700, heat: 0.95, stretch: 1.8 });
      const s = rand(0.8, 1.25);
      this.fire(d.x + Math.cos(a) * far, 1, d.z + Math.sin(a) * far, 17 * s, 25 * s, rand(0.8, 1.15), d.delay + time);
    }
  }

  /** Rounds keep going off in the fire, tracers fly out. */
  cookOff(d) {
    const { cards } = this.fx.engine;
    for (let i = 0; i < 10; i++) {
      const a = rand(0, TAU);
      const far = rand(8, 40);
      cards.add(CARD.STAR, d.x + Math.cos(a) * far, rand(10, 40), d.z + Math.sin(a) * far, 0, 40, 0, 14, 20, 0.07, CREAM, ORANGE, { delay: d.delay + 0.06 + i * 0.064 });
    }
    for (let i = 0; i < 8; i++) {
      const a = rand(0, TAU);
      cards.add(CARD.STREAK, d.x, 16, d.z, Math.cos(a) * 560, rand(80, 260), Math.sin(a) * 560, 26, 4, 0.26, HOT, BRASS, { delay: d.delay + 0.05 + i * 0.07, grav: 260 });
    }
  }

  // ---------- the player ----------

  jeep(x, z, angle) {
    const { pyro } = this.fx.blasts;
    pyro.play(RECIPES.jeep, x, z, { angle });
    pyro.play(RECIPES.barrel, x + 8, z - 6, { delay: 0.18, scale: 0.9, mark: false });
    this.pops({ x, z, delay: 0 }, 3, [0.32, 0.46, 0.6], 34);
    this.fx.wrecks.add({ x, z, angle, kind: 'jeep', delay: 0.4 });
  }
}
