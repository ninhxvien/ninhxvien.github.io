// The player's own vehicle under fire: sparks and a red arc towards the shooter, the cyan shell of
// the shield, smoke and flames when little health is left.

import { HEAT, OVER, S } from '../../sprites.js';
import { CARD, GROUND, PUFF, rand } from '../engine.js';
import { Anchor } from './anchor.js';
import { INK, LIT, TAU } from './tools.js';

const ARC_TIME = 0.4;
const DOME_TIME = 0.22;
const SPARK = { grav: 420 };
const RISE = { drag: 0.8 };

export class Struck {
  constructor(fx) {
    this.fx = fx;
    this.place = new Anchor(fx.units);
    this.opt = { param: 0, age: 0, over: OVER.MINE };
  }

  reset(world) {
    this.arcBorn = this.domeBorn = -9;
    this.arcAngle = this.domeAngle = 0;
    this.steps = 0;
    this.place.ride(world.player, 0, 0, 0, 0);
    this.place.step(world);
  }

  hear(e, world) {
    if (e.type === 'playerHit') this.hit(e, world.player);
    else if (e.type === 'shieldBreak') this.broken(e);
  }

  hit(e, p) {
    const from = e.angle === null || e.angle === undefined ? null : e.angle + Math.PI; // towards the shooter
    const { cards, chips, ground } = this.fx.engine;
    const side = from ?? rand(0, TAU);
    const x = p.x + Math.cos(side) * 13;
    const z = p.y + Math.sin(side) * 13;
    const blocked = !(e.hp > 0);
    const hot = blocked ? INK.cyan : INK.hot;
    const edge = blocked ? INK.cyanDeep : INK.redHot;
    for (let i = 0; i < 7; i++) {
      const a = from === null ? rand(0, TAU) : from + rand(-1.1, 1.1);
      const v = rand(180, 340);
      cards.add(CARD.STREAK, x, 20, z, Math.cos(a) * v, rand(60, 220), Math.sin(a) * v, 16, 4, rand(0.2, 0.32), hot, edge, SPARK);
    }
    cards.add(CARD.STAR, x, 22, z, 0, 0, 0, 34, 50, 0.1, INK.cream, edge);
    if (blocked) {
      this.domeBorn = this.fx.now;
      this.domeAngle = side;
      ground.add(GROUND.RING, p.x, 3, p.y, 24, 60, 0.24, INK.cyan, INK.cyanDeep, 0.8);
      this.fx.lights.flash(x, 26, z, LIT.plasma, { power: 1.2, radius: 120, life: 0.2 });
      return;
    }
    for (let i = 0; i < 3; i++) chips.add(x, 20, z, Math.cos(side + rand(-1, 1)) * 110, rand(150, 240), Math.sin(side + rand(-1, 1)) * 110, 6, 1.6, 4, INK.steel, 0.9, 0.6);
    ground.add(GROUND.RING, p.x, 3, p.y, 28, 88, 0.24, INK.red, INK.maroon, 0.75);
    this.fx.lights.flash(p.x, 30, p.y, LIT.alarm, { power: 1.6, radius: 130, life: 0.22 });
    if (from !== null) {
      this.arcBorn = this.fx.now;
      this.arcAngle = from;
    }
  }

  /** The last of the shield bursts into splinters of light. */
  broken(e) {
    const { cards, ground } = this.fx.engine;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      const v = rand(90, 210);
      cards.add(CARD.SHARD, e.x + Math.cos(a) * 26, 24, e.y + Math.sin(a) * 26, Math.cos(a) * v, rand(60, 180), Math.sin(a) * v, rand(12, 20), rand(6, 9), rand(0.35, 0.55), INK.ice, INK.cyanDeep, SPARK);
    }
    ground.add(GROUND.SOLID_RING, e.x, 3, e.y, 20, 86, 0.32, INK.cyan, INK.cyanDeep, 0.9);
  }

  after(world) {
    const p = world.player;
    this.place.step(world);
    this.steps++;
    const left = p.hp / p.maxHp;
    this.hurt = !p.dead && left < 0.28;
    if (p.dead || left >= 0.5) return;
    const c = Math.cos(p.bodyAngle);
    const s = Math.sin(p.bodyAngle);
    const { puffs, cards } = this.fx.engine;
    if (this.steps % (this.hurt ? 9 : 17) === 0) {
      puffs.add(this.hurt ? PUFF.SMOKE : PUFF.PALE, p.x + c * 12, 20, p.y + s * 12, rand(-10, 10) + p.vx * 14, rand(52, 74), rand(-10, 10) + p.vy * 14, this.hurt ? 4 : 2.6, this.hurt ? 11 : 7, this.hurt ? 0.8 : 0.6, RISE);
    }
    if (this.hurt && this.steps % 24 === 0) cards.add(CARD.STREAK, p.x + c * 10, 20, p.y + s * 10, rand(-120, 120), rand(120, 240), rand(-120, 120), 13, 3.5, 0.3, INK.hot, INK.ember, SPARK);
  }

  draw(world, alpha, time) {
    const { sprites } = this.fx;
    const at = this.place.at(alpha);
    const p = world.player;
    const arc = (time - this.arcBorn) / ARC_TIME;
    if (arc >= 0 && arc < 1) {
      const out = 44 + 8 * (1 - (1 - arc) * (1 - arc));
      sprites.alerts.arc(at.x, at.z, out, 8 * (1 - arc * 0.5), INK.red, 1 - arc * arc, this.arcAngle, 0.6, 0.5);
    }
    const dome = (time - this.domeBorn) / DOME_TIME;
    if (dome >= 0 && dome < 1) {
      this.opt.param = Math.atan2(-Math.sin(this.domeAngle) * 0.83, Math.cos(this.domeAngle)); // ground heading to screen angle
      this.opt.age = dome;
      sprites.add(S.DOME, at.x, 20, at.z, 78, 78, INK.cyan, this.opt);
    }
    if (this.hurt) {
      const c = Math.cos(p.bodyAngle) * 12;
      const s = Math.sin(p.bodyAngle) * 12;
      sprites.from(OVER.MINE, S.FLAME, at.x + c, 18, at.z + s, 0, Math.PI / 2, 17 + 3 * Math.sin(time * 17), 11, undefined, 1, HEAT.FIRE, 0, 0.7);
    }
  }
}
