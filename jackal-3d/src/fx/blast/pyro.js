// Turns a recipe (plain data, see recipes.js) into particles, light and a mark on the ground, and
// decides how much of it the screen can take: many blasts at once each get smaller, never the frame rate.

import { OPTIONS } from '../../config.js';
import { CARD, GROUND } from './cards.js';
import { rand } from './layer.js';

const TAU = Math.PI * 2;
const PHONE_BALLS = 0.75;
const PHONE_CHIPS = 0.6;
/** Balls alive -> how crowded the screen is: 0 all, 1 no skirts, 2 no smoke caps either, 3 hardly any balls. */
const CROWD = OPTIONS.touch ? [80, 115, 145] : [120, 165, 200];
const SHARE = [1, 0.65, 0.4, 0.15];
const FULL_FLASHES = 3; // per second; more would strobe
const CLEAR_OF_JEEP = 60; // a blast this close to the jeep sends up no smoke

const NOTHING = Object.freeze({});
const opt = { delay: 0, drag: 0, grav: 0, stretch: 1, heat: 1 }; // reused: the engine copies it at once
const cardOpt = { delay: 0, grav: 0, add: 0 };
const pick = v => (Array.isArray(v) ? rand(v[0], v[1]) : v);

export class Pyro {
  constructor(fx) {
    this.fx = fx;
    this.reset();
  }

  reset() {
    this.flashes = []; // times of the latest full flashes
    this.alive = 0;
  }

  /** Once per step: the count is needed many times when a chain of barrels goes up. */
  measure() {
    this.alive = this.fx.engine.puffs.alive();
  }

  crowd() {
    let level = 0;
    while (level < 3 && this.alive > CROWD[level]) level++;
    return level;
  }

  /**
   * at: { delay s, scale, angle (heading things are thrown along), y (lift), ring, light, mark: false to
   * leave them out, reach (radius the shock ring must stop at) }
   */
  play(recipe, x, z, { delay = 0, scale = 1, angle = 0, y = 0, ring = true, light = true, mark = true, reach = 0 } = NOTHING) {
    const { fx } = this;
    if (!fx.sees(x, z, (recipe.size ?? 40) * scale + 30)) {
      if (mark) this.mark(recipe, x, z, scale, delay);
      return;
    }
    const level = this.crowd();
    const jeep = fx.jeep;
    const quiet = Math.hypot(jeep.x - x, jeep.z - z) < CLEAR_OF_JEEP;
    const bright = !recipe.flash || this.mayFlash(delay);
    if (recipe.flash && bright) this.flash(recipe.flash, x, y, z, scale, delay);
    if (recipe.balls) {
      for (const b of recipe.balls) {
        if (b.tag === 'skirt' && level > 0) continue;
        if (b.tag === 'cap' && (level > 1 || quiet)) continue;
        this.balls(b, x, y, z, scale, angle, delay, SHARE[level]);
      }
    }
    if (recipe.chips) for (const c of recipe.chips) this.chips(c, x, y, z, scale, angle, delay, level);
    if (recipe.sparks) for (const s of recipe.sparks) this.sparks(s, x, y, z, scale, angle, delay, level);
    if (recipe.rings && ring) for (const r of recipe.rings) this.ring(r, x, z, scale, delay, reach);
    if (recipe.light && light) this.light(recipe.light, x, y, z, scale, delay, bright);
    if (mark) this.mark(recipe, x, z, scale, delay);
  }

  mayFlash(delay) {
    const now = this.fx.now + delay;
    this.flashes = this.flashes.filter(t => now - t < 1);
    if (this.flashes.length >= FULL_FLASHES) return false;
    this.flashes.push(now);
    return true;
  }

  flash({ r, life, rays = 0, len = [28, 62], width = 8, color, edge }, x, y, z, scale, delay) {
    const { cards } = this.fx.engine;
    cardOpt.delay = delay;
    cardOpt.grav = 0;
    cardOpt.add = 0;
    cards.add(CARD.FLASH, x, 24 + y, z, 0, 0, 0, r[0] * 2 * scale, r[1] * 2 * scale, life, color, edge, cardOpt);
    const turn = rand(0, TAU);
    for (let i = 0; i < rays; i++) {
      const a = turn + (i / rays) * TAU + rand(-0.25, 0.25);
      cards.add(CARD.RAY, x, 22 + y, z, Math.cos(a), rand(0.1, 0.7), Math.sin(a), pick(len) * scale, width * scale, life + 0.016, color, edge, cardOpt);
    }
  }

  /**
   * One group of balls. Flung evenly around, or along the heading inside `cone` radians.
   * cluster: the whole group sits this far off centre, in one random direction.
   */
  balls(b, x, y, z, scale, angle, delay, share) {
    const { puffs } = this.fx.engine;
    const n = Math.max(b.n > 1 ? 2 : 1, Math.round(b.n * share * (OPTIONS.touch ? PHONE_BALLS : 1)));
    const turn = rand(0, TAU);
    let cx = x;
    let cz = z;
    if (b.cluster) {
      cx += Math.cos(turn * 3) * b.cluster * scale;
      cz += Math.sin(turn * 3) * b.cluster * scale;
    }
    opt.drag = b.drag ?? 0;
    opt.grav = b.grav ?? 0;
    opt.stretch = b.stretch ?? 1;
    for (let i = 0; i < n; i++) {
      const a = b.cone ? angle + (n > 1 ? i / (n - 1) - 0.5 : 0) * b.cone + rand(-0.12, 0.12) : turn + (i / n) * TAU + rand(-0.35, 0.35);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const v = pick(b.speed) * scale;
      const off = pick(b.off ?? 0) * scale;
      const size = rand(0.78, 1.2) * scale;
      opt.delay = delay + (b.delay ?? 0) + (b.stagger ? (i / n) * b.stagger : 0);
      opt.heat = pick(b.heat ?? 1);
      const wind = b.wind;
      puffs.add(
        b.look, cx + c * off, y + pick(b.y ?? 12), cz + s * off,
        c * v + (wind ? wind[0] : 0) + (b.push ? Math.cos(angle) * b.push : 0), pick(b.rise ?? 0) * (b.grav ? Math.sqrt(scale) : scale), s * v + (wind ? wind[1] : 0) + (b.push ? Math.sin(angle) * b.push : 0),
        b.r[0] * size, b.r[1] * size, pick(b.life), opt,
      );
    }
    this.alive += n;
  }

  chips(c, x, y, z, scale, angle, delay, level) {
    const { chips } = this.fx.engine;
    let n = c.n;
    if (n > 2) n = Math.max(2, Math.round(n * (OPTIONS.touch ? PHONE_CHIPS : 1) * (level > 1 ? 0.5 : 1)));
    const turn = rand(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = c.cone ? angle + rand(-0.5, 0.5) * c.cone : turn + (i / n) * TAU + rand(-0.4, 0.4);
      const v = pick(c.speed) * scale;
      const size = pick(c.size);
      const off = pick(c.off ?? 0) * scale;
      chips.add(
        x + Math.cos(a) * off, y + pick(c.y ?? 16), z + Math.sin(a) * off, Math.cos(a) * v, pick(c.up) * Math.sqrt(scale), Math.sin(a) * v,
        size, size * (c.thick ?? 0.28), size * (c.wide ?? 0.8), c.colors[i % c.colors.length], c.life ?? rand(1.5, 2), c.heat ?? 0, delay + (c.delay ?? 0),
      );
    }
  }

  sparks({ n, speed, up, len, wide = 4, life, color, edge, cone = 0, y: high = 18, grav = 420, delay: later = 0 }, x, y, z, scale, angle, delay, level) {
    const { cards } = this.fx.engine;
    cardOpt.grav = grav;
    cardOpt.add = 0;
    cardOpt.delay = delay + later;
    const count = level > 1 ? Math.ceil(n / 2) : n;
    for (let i = 0; i < count; i++) {
      const a = cone ? angle + rand(-0.5, 0.5) * cone : rand(0, TAU);
      const v = pick(speed) * scale;
      cards.add(CARD.STREAK, x, y + high, z, Math.cos(a) * v, pick(up), Math.sin(a) * v, pick(len), wide, pick(life), color, edge, cardOpt);
    }
  }

  /** With `reach` the ring stops exactly there: the radius that hurts. */
  ring({ r, life, alpha = 0.6, color, edge, delay: later = 0, solid = false, ripple = false }, x, z, scale, delay, reach) {
    const k = reach ? reach / r[1] : scale;
    this.fx.engine.ground.add(ripple ? GROUND.RIPPLE : solid ? GROUND.SOLID_RING : GROUND.RING, x, 3, z, r[0] * k, r[1] * k, life, color, edge, alpha, delay + later);
  }

  light({ color, power, radius, life, glow = 0.4, tint }, x, y, z, scale, delay, bright) {
    const k = bright ? 1 : 0.45;
    this.fx.lights.flash(x, y + 25, z, color, { power: power * k, radius: radius * scale, life, delay });
    if (glow) this.fx.engine.ground.add(GROUND.GLOW, x, 2, z, radius * 0.42 * scale, radius * 0.36 * scale, life * 0.8, tint, tint, glow * k, delay);
  }

  mark({ crater, scorch }, x, z, scale, delay) {
    const { fx } = this;
    const over = fx.groundAt(x, z);
    if (crater) fx.decals.crater(x, z, crater * scale * rand(0.92, 1.08), over, { delay: delay + 0.06 });
    else if (scorch && over !== 'water') fx.decals.scorch(x, z, scorch * scale);
  }
}
