// What happens at a barrel when it fires: the flash (glued to the moving gun), spent casings,
// powder smoke, light. Each gun of the player has its own; enemies flash in powder colours, because
// red is kept for what can hurt.

import { OPTIONS } from '../config.js';
import { HEAT, OVER, S } from '../sprites.js';
import { CARD, GROUND, PUFF, rand } from './engine.js';
import { Anchor } from './shot/anchor.js';
import { clamp, INK, LIT, TAU } from './shot/tools.js';

const POOL = 28;
const POWDER = { drag: 4 };
/** Length, width and time of a flash. */
const FLASH = {
  vulcan: [36, 24, 0.07], plasma: [42, 26, 0.075], gatling: [36, 21, 0.05], drone: [18, 12, 0.055],
  cannon: [56, 36, 0.085], heavy: [44, 32, 0.08],
  side: [23, 14, 0.055], small: [28, 18, 0.066], big: [46, 31, 0.075], boss: [64, 42, 0.08],
};
const LIGHT = {
  vulcan: [LIT.powder, 1, 100], gatling: [LIT.powder, 0.8, 95], cannon: [LIT.powder, 1.7, 160], plasma: [LIT.plasma, 1.1, 120],
};

export class Muzzle {
  constructor(fx) {
    this.fx = fx;
    this.engine = fx.engine;
    this.pool = Array.from({ length: POOL }, () => ({ anchor: new Anchor(fx.units), born: -9, size: FLASH.small, family: 0, slope: 0, seed: 0, over: 0 }));
    this.barrels = new Anchor(fx.units, 'gun', { index: 0 });
    this.glow = { alpha: 0, over: OVER.MINE };
    this.next = 0;
    this.heat = 0; // of the Gatling barrels, 0..1
    this.shots = 0;
  }

  reset() {
    this.next = 0;
    this.heat = 0;
    this.lastShot = -9;
    for (const f of this.pool) f.born = -9;
  }

  /** who, index and angle as in units.tip(). */
  flash(world, who, size, { index = null, angle = null, family = HEAT.FIRE, slope = 0, scale = 1 } = {}) {
    const f = this.light(size, family, scale, slope);
    f.anchor.hang(who, { index, angle });
    f.anchor.step(world);
    f.over = typeof who === 'string' ? OVER.MINE : OVER.HOSTILE;
    return f.anchor.now;
  }

  light(size, family, scale, slope) {
    const f = this.pool[this.next++ % POOL];
    f.born = this.fx.now;
    f.size = size;
    f.scale = scale * rand(0.86, 1.14);
    f.family = family;
    f.slope = slope;
    f.seed = Math.random();
    return f;
  }

  hear(e, world) {
    if (e.type === 'muzzle') this.playerGun(e, world);
    else if (e.type === 'heavyFire') this.playerHeavy(e, world);
    else if (e.type === 'droneFire') this.drone(e, world);
    else if (e.type === 'enemyMuzzle') this.enemy(e, world);
    else if (e.type === 'strafeHit') this.gunRun(e, world);
  }

  // ---------- the player ----------

  playerGun(e, world) {
    const gun = e.gun ?? world.player.mainGun;
    this.shots++;
    this.lastShot = this.fx.now;
    const light = LIGHT[gun];
    let tip = null;
    if (gun === 'cannon') tip = this.cannon(e, world);
    else if (gun === 'plasma') tip = this.plasma(e, world);
    else if (gun === 'gatling') tip = this.gatling(world);
    else if (gun === 'vulcan') tip = this.vulcan(e, world);
    // The autocannons of gun level 4 fire in turn with the main gun.
    if (tip && world.player.gunLv >= 4) this.flash(world, 'side', FLASH.side, { index: this.shots % 2, family: gun === 'plasma' ? HEAT.PLASMA : HEAT.FIRE });
    if (light && tip) this.fx.lights.flash(tip.x, tip.y + 6, tip.z, light[0], { power: light[1], radius: light[2], life: 0.11 });
  }

  vulcan(e, world) {
    const hot = (e.stars ?? 1) >= 4;
    const family = hot ? HEAT.PLASMA : HEAT.FIRE;
    const size = hot ? FLASH.plasma : FLASH.vulcan;
    this.flash(world, 'gun', size, { index: 0, family });
    const tip = this.flash(world, 'gun', size, { index: 1, family });
    this.casing(tip, 30, this.shots % 2 ? 1 : -1);
    return tip;
  }

  gatling(world) {
    this.heat = Math.min(1, this.heat + 0.055);
    const tip = this.flash(world, 'gun', FLASH.gatling, { scale: rand(0.85, 1.2) });
    if (this.shots % 2) this.casing(tip, 32, 1);
    return tip;
  }

  cannon(e, world) {
    const tip = this.flash(world, 'gun', FLASH.cannon, { index: 0 });
    const c = Math.cos(tip.a);
    const s = Math.sin(tip.a);
    const { puffs } = this.engine;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      const v = rand(60, 150);
      puffs.add(PUFF.PALE, tip.x + c * 6, tip.y, tip.z + s * 6, c * v - s * side * rand(20, 70), rand(8, 30), s * v + c * side * rand(20, 70), 4, rand(8, 12), rand(0.3, 0.45), POWDER);
    }
    this.kickDust(world.player, tip.a, 4);
    this.casing(tip, 34, 1, 2);
    return tip;
  }

  plasma(e, world) {
    const n = (e.stars ?? 1) >= 3 ? 2 : 1;
    let tip = null;
    for (let i = 0; i < n; i++) tip = this.flash(world, 'gun', FLASH.plasma, { index: i, family: HEAT.PLASMA });
    const { cards, ground } = this.engine;
    cards.add(CARD.STAR, tip.x, tip.y, tip.z, 0, 0, 0, 40, 30, 0.09, INK.cyan, INK.cyanDeep);
    ground.add(GROUND.RING, tip.x, 3, tip.z, 5, 26, 0.2, INK.cyan, INK.cyanDeep, 0.7);
    return tip;
  }

  playerHeavy(e, world) {
    const p = world.player;
    const racks = p.heavyLv > 1;
    if (racks) this.fx.units.rackTurn ^= 1;
    const tip = this.flash(world, racks ? 'rack' : 'heavy', FLASH.heavy, { angle: e.angle, family: e.weapon === 'pierce_torpedo' ? HEAT.PLASMA : HEAT.FIRE, slope: e.weapon === 'napalm_mortar' ? 0.8 : 0 });
    const c = Math.cos(e.angle);
    const s = Math.sin(e.angle);
    const { puffs } = this.engine;
    // Back-blast: the launcher throws its smoke out behind it.
    const [bx, by, bz] = racks ? [tip.x - c * 22, tip.y, tip.z - s * 22] : [p.x - c * 18, 16, p.y - s * 18];
    for (let i = 0; i < (OPTIONS.touch ? 4 : 6); i++) {
      const v = rand(90, 230);
      const side = rand(-60, 60);
      puffs.add(PUFF.PALE, bx, by, bz, -c * v - s * side, rand(6, 40), -s * v + c * side, 5, rand(10, 15), rand(0.36, 0.55), POWDER);
    }
    this.kickDust(p, e.angle + Math.PI, 3);
    this.fx.lights.flash(tip.x, tip.y + 8, tip.z, e.weapon === 'pierce_torpedo' ? LIT.plasma : LIT.powder, { power: 1.6, radius: 150, life: 0.16 });
  }

  drone(e, world) {
    const p = world.player;
    const f = this.light(FLASH.drone, e.kind === 'laser' ? HEAT.PLASMA : HEAT.FIRE, 1, 0);
    f.over = OVER.MINE;
    f.anchor.ride(p, e.x - p.x + Math.cos(e.angle) * 8, 39, e.y - p.y + Math.sin(e.angle) * 8, e.angle);
    f.anchor.step(world);
  }

  kickDust(p, angle, n) {
    for (let i = 0; i < n; i++) {
      const a = angle + Math.PI * 0.5 * (i % 2 ? 1 : -1) + rand(-0.6, 0.6);
      this.engine.puffs.add(PUFF.DUST, p.x + Math.cos(a) * 14, 4, p.y + Math.sin(a) * 14, Math.cos(a) * 110, 14, Math.sin(a) * 110, 4, rand(8, 12), rand(0.3, 0.42), POWDER);
    }
  }

  /** back = distance from the barrel tip to the breech; scale 2 = a cannon case. */
  casing(tip, back, side, scale = 1) {
    if (OPTIONS.touch && this.shots % 2) return;
    const c = Math.cos(tip.a);
    const s = Math.sin(tip.a);
    const out = side * rand(55, 95);
    this.engine.chips.add(tip.x - c * back, tip.y + 2, tip.z - s * back, -s * out - c * 20, rand(110, 160), c * out - s * 20, 4.6 * scale, 2 * scale, 2 * scale, INK.casing, rand(0.7, 1), 0.35);
  }

  // ---------- enemies ----------

  enemy(e, world) {
    const who = e.enemy;
    if (!who || !this.near(world, e)) return;
    const size = who.isBoss ? FLASH.boss : e.big ? FLASH.big : FLASH.small;
    if (e.kind === 'beam') return; // the beam brings its own light
    if (e.kind === 'web') {
      this.smoke(this.flash(world, who, FLASH.small, { slope: 0.7 }), 4, 0.6);
      return;
    }
    if (e.kind === 'flame') { // both nozzles catch fire
      for (const index of [0, 1]) this.flash(world, who, FLASH.boss, { index });
      return;
    }
    if (e.kind === 'shell') {
      const tip = this.flash(world, who, size, { slope: 1.1 });
      this.smoke(tip, 3, 0.2);
      return;
    }
    if (who.role === 'circle') {
      for (let i = 0; i < 5; i++) this.flash(world, who, FLASH.small, { angle: who.turretAngle - 0.42 + (i / 5) * TAU });
      return;
    }
    const twin = who.role === 'quad' || who.role === 'hidden';
    let tip = this.flash(world, who, size, twin ? { index: 0 } : undefined);
    if (twin) tip = this.flash(world, who, size, { index: 1 });
    if (e.kind === 'missile' || e.kind === 'enemy_rocket') this.backBlast(who, tip);
    else if (e.big) this.smoke(tip, 2, 1);
    if (e.big) this.fx.lights.flash(tip.x, 26, tip.z, LIT.powder, { power: who.isBoss ? 1.8 : 1.1, radius: who.isBoss ? 190 : 120, life: 0.12 });
  }

  /** The gunship's gun run: both barrels, and the ground torn up across the strip. */
  gunRun({ x, y, angle, width }, world) {
    if (world.boss) for (const index of [0, 1]) this.flash(world, world.boss, FLASH.big, { index, angle, slope: -0.5 });
    if (!this.fx.sees(x, y, 60)) return;
    const { puffs, cards, chips } = this.engine;
    const water = this.fx.groundAt(x, y) === 'water';
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < (OPTIONS.touch ? 3 : 4); i++) {
      const side = (Math.random() - 0.5) * width * 0.9;
      const on = rand(-14, 14);
      const px = x - s * side + c * on;
      const pz = y + c * side + s * on;
      const delay = rand(0, 0.05);
      puffs.add(water ? PUFF.WATER : PUFF.SOIL, px, 3, pz, c * 60, rand(240, 380), s * 60, 7, rand(13, 19), rand(0.4, 0.55), { grav: 720, delay });
      cards.add(CARD.STREAK, px, 6, pz, rand(-90, 90), rand(180, 340), rand(-90, 90), 15, 4, 0.22, INK.hot, INK.ember, { grav: 420, delay });
      if (i === 0 && !water) chips.add(px, 5, pz, rand(-90, 90), rand(180, 280), rand(-90, 90), 5, 4, 5, [0.42, 0.31, 0.18], 0.8);
    }
    for (const side of [-0.3, 0.3]) cards.add(CARD.FLASH, x - s * side * width, 8, y + c * side * width, 0, 0, 0, 20, 33, 0.066, INK.cream, INK.orange);
    for (const side of [-1, 1]) { // the dust it leaves behind keeps the strip on the ground for a moment
      puffs.add(PUFF.DUST, x - s * side * width * 0.4, 4, y + c * side * width * 0.4, -s * side * 90, rand(20, 60), c * side * 90, 6, rand(15, 21), rand(0.6, 0.85), { drag: 3 });
    }
    if (!water && Math.random() < 0.5) this.fx.decals.scorch(x - s * rand(-24, 24), y + c * rand(-24, 24), 34, 0.45);
    this.fx.lights.flash(x, 20, y, LIT.powder, { power: 0.9, radius: 130, life: 0.1 });
  }

  smoke(tip, n, forward) {
    const c = Math.cos(tip.a) * forward;
    const s = Math.sin(tip.a) * forward;
    for (let i = 0; i < n; i++) {
      const v = rand(40, 110);
      this.engine.puffs.add(PUFF.PALE, tip.x, tip.y, tip.z, c * v + rand(-26, 26), rand(20, 50), s * v + rand(-26, 26), 3, rand(7, 10), rand(0.3, 0.42), POWDER);
    }
  }

  backBlast(who, tip) {
    const c = Math.cos(tip.a);
    const s = Math.sin(tip.a);
    const back = who.r + 6;
    for (let i = 0; i < 4; i++) {
      const v = rand(70, 180);
      this.engine.puffs.add(PUFF.PALE, who.x - c * back, tip.y, who.y - s * back, -c * v + rand(-24, 24), rand(4, 26), -s * v + rand(-24, 24), 4, rand(8, 12), rand(0.34, 0.5), POWDER);
    }
  }

  near(world, e) {
    return Math.abs(e.x - world.player.x) < 520 && Math.abs(e.y - world.player.y) < 820;
  }

  // ---------- every step, every frame ----------

  after(world) {
    const { now } = this.fx;
    for (const f of this.pool) if (now - f.born < 0.12) f.anchor.step(world);
    if (this.heat > 0) this.barrels.step(world);
    const cooling = now - this.lastShot > 0.12;
    if (cooling && this.heat > 0) {
      if (this.heat > 0.5 && now - this.lastShot < 0.6 && Math.random() < 0.16) this.steam(world);
      this.heat = Math.max(0, this.heat - 0.012);
    }
  }

  /** Hot barrels smoke for a moment after a long burst. */
  steam(world) {
    if (world.player.mainGun !== 'gatling' || world.player.dead) return;
    const t = this.fx.units.tip(world, 'gun');
    this.engine.puffs.add(PUFF.PALE, t.x, t.y + 2, t.z, rand(-8, 8), 46, rand(-8, 8), 2, 5.5, 0.6);
  }

  draw(world, rig, alpha, time) {
    for (const f of this.pool) {
      const age = (time - f.born) / f.size[2];
      if (age < 0 || age >= 1) continue;
      const t = f.anchor.at(alpha);
      this.fx.sprites.flash(f.over, t.x, t.y, t.z, t.a, f.slope, f.size[0] * f.scale, f.size[1] * f.scale, f.family, clamp(age, 0, 1), f.seed);
    }
    if (this.heat > 0.25 && world.player.mainGun === 'gatling' && !world.player.dead) this.glowBarrels(alpha);
  }

  glowBarrels(alpha) {
    const t = this.barrels.at(alpha);
    this.glow.alpha = 0.7 * this.heat;
    this.fx.sprites.add(S.GLOW, t.x - Math.cos(t.a) * 4, t.y, t.z - Math.sin(t.a) * 4, 24, 24, INK.ember, this.glow);
  }
}
