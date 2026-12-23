// Warnings before something hurts, and the beams that follow them. Enemies about to fire charge a
// red spark at the muzzle; snipers show their line; every boss attack marks where it will hit.
// The geometry comes from boss.attack and world.beams (src/sim/bosses.js).

import { OPTIONS } from '../config.js';
import { OVER, S } from '../sprites.js';
import { DIVE_LOCK, DIVE_LONG, DIVE_WARN, ORDER_CALL } from '../sim/elites.js';
import * as Attacks from './attacks.js';
import { CARD, GROUND, PUFF, rand } from './engine.js';
import { Anchor } from './shot/anchor.js';
import { clamp, ease, INK, LIT, mix, TAU, turnTo } from './shot/tools.js';

const BEAM_Y = 15; // hull height of the jeep: low enough to lie on the burning strip below it
const LINE_Y = 4;
const SOFT = { drag: 3 };
const SPARK = { grav: 420 };
const BLINK = 12; // per second, once an attack can no longer be stopped
const RAIL_FADE = 13; // steps a spent rail beam takes to close

export class Tells {
  constructor(fx) {
    this.fx = fx;
    this.engine = fx.engine;
    this.fighters = [0, 1].map(() => ({ boss: null, tips: [new Anchor(fx.units), new Anchor(fx.units)] })); // the boss, and its twin if it has one
    this.tips = this.fighters[0].tips; // the barrels of the boss that is being drawn
    this.beams = new Map(); // id -> ends one step ago and now
    this.stamp = 0;
  }

  reset() {
    this.beams.clear();
    for (const f of this.fighters) f.boss = null;
    this.stunAt = -9;
  }

  hear(e) {
    if (e.type === 'stun') this.stunned(e);
    else if (e.type === 'bossAttack' && e.phase === 'fire' && (e.kind === 'charge' || e.kind === 'strafe')) this.laneLocked(e.boss);
  }

  after(world) {
    const main = world.bossActive ? world.boss : null;
    this.watch(this.fighters[0], main);
    this.watch(this.fighters[1], main?.partner);
    for (const { boss, tips } of this.fighters) {
      if (!boss) continue;
      this.tips = tips;
      for (const t of tips) t.step(world);
      this.stepAttack(world, boss, boss.attack);
    }
    this.stepBeams(world);
  }

  watch(f, boss) {
    const b = boss && !boss.dead ? boss : null;
    if (f.boss === b) return;
    f.boss = b;
    if (b) f.tips.forEach((t, index) => t.hang(b, { index }));
  }

  draw(world, rig, alpha, time) {
    this.drawUnits(world, alpha, time);
    for (const { boss, tips } of this.fighters) {
      const a = boss?.attack;
      if (!a) continue;
      this.tips = tips;
      DRAW[a.kind]?.(this, boss, a, a.t - 1 + alpha, alpha, time);
    }
    this.drawWebs(world, alpha, time);
    this.drawBeams(world, alpha, time);
  }

  /** The barrel of the storm twin, whichever of the two is being drawn. */
  stormTip(alpha) {
    return (this.fighters.find(f => f.boss?.type === 'boss_storm')?.tips ?? this.tips)[0].at(alpha);
  }

  // ---------- ordinary enemies ----------

  drawUnits(world, alpha, time) {
    for (const e of world.near) {
      if (e.dead || !this.fx.sees(e.x, e.y)) continue;
      if (e.dive) this.diveLane(e, alpha, time);
      else if (e.role === 'officer') {
        if (e.order) this.signal(e, alpha, time);
      } else if (e.role === 'crawler') {
        if (e.fuse > 0) this.fuse(e, alpha, time);
      } else if (e.role === 'sniper') {
        if (e.aimProgress > 0) this.sniperLine(world, e, alpha, time);
      } else if (e.windup > 0) {
        this.windup(world, e, 1 - clamp((e.windup - alpha) / Math.max(1, e.windupMax), 0, 1), time);
      }
    }
  }

  /** The laser runs down from the tower to the jeep; it stops following and blinks before the shot. */
  sniperLine(world, e, alpha, time) {
    const { sprites, units } = this.fx;
    const t = units.tip(world, e);
    const dx = e.aimX - t.x;
    const dz = e.aimY - t.z;
    const flat = Math.hypot(dx, dz);
    const drop = t.y - 14;
    const k = clamp(e.aimProgress + alpha / e.aimDur, 0, 1);
    sprites.from(OVER.HOSTILE, S.LINE, t.x, t.y, t.z, Math.atan2(dz, dx), -Math.atan2(drop, flat), Math.hypot(flat, drop), 3.4 + 2 * k, INK.red, 0.6 + 0.4 * k, k);
    const locked = k >= 0.78;
    const r = locked ? 24 : mix(52, 26, k / 0.78);
    const color = locked && (time * 14) % 1 < 0.5 ? INK.white : INK.red;
    sprites.alerts.dashes(e.aimX, e.aimY, r, 4, color, 0.75 + 0.25 * k, 4, 0.62, time * 2, 0.3);
    if (locked) sprites.alerts.dashes(e.aimX, e.aimY, 7, 7, color, 0.95, 0, 1);
  }

  /** A hostile spark grows at the muzzle until the shot leaves it. */
  windup(world, e, k, time) {
    const { sprites, units } = this.fx;
    if (e.windupMax < 14) return; // riflemen: the raised gun says enough
    const size = (e.r >= 18 ? 17 : 12) * (0.35 + 0.65 * k) * (1 + 0.08 * Math.sin(time * 40));
    const many = e.role === 'circle' ? 5 : e.role === 'quad' || e.role === 'hidden' ? 2 : 1;
    for (let i = 0; i < many; i++) {
      const t = units.tip(world, e, e.role === 'circle' ? { angle: e.turretAngle + (i / 5) * TAU } : { index: i });
      sprites.along(OVER.HOSTILE, S.ROUND, t.x, t.y, t.z, t.a, 0, size, size, undefined, 1);
    }
    if (e.role === 'shotgun') sprites.marks.disc(e.x, e.y, 150, INK.red, 0.18 + 0.3 * k, k, e.turretAngle, 0.36);
  }

  /** The hunter shows the line it is going to dive along: it follows, locks, and is empty behind the drone. */
  diveLane(e, alpha, time) {
    const { marks, alerts } = this.fx.sprites;
    const d = e.dive;
    const t = d.t - 1 + alpha;
    const locked = t >= DIVE_LOCK;
    const color = locked ? INK.red : INK.amber;
    if (t < DIVE_WARN) {
      const k = locked ? (t - DIVE_LOCK) / (DIVE_WARN - DIVE_LOCK) : 0;
      marks.lane(d.x0, d.y0, d.angle, DIVE_LONG, 34, color, 0.55 + 0.35 * k, k, locked ? 3 : 1.4);
      if (locked) alerts.lane(d.x0, d.y0, d.angle, DIVE_LONG, 34, (time * BLINK) % 1 < 0.5 ? INK.white : INK.red, 0.3, k, 3);
      return;
    }
    const left = Math.hypot(d.x1 - e.x, d.y1 - e.y);
    if (left > 24) marks.lane(e.x, e.y, d.angle, left, 34, INK.red, 0.85, 1, 3.4);
    this.fx.sprites.from(OVER.HOSTILE, S.TRAIL, e.x, 14, e.y, d.angle + Math.PI, 0, 90, 16, INK.redHot, 0.8, 1);
  }

  /** An officer calls: a ring runs out to his men while he shouts. Shoot him before it is over. */
  signal(e, alpha, time) {
    const { marks, alerts } = this.fx.sprites;
    const k = clamp((e.order.t - 1 + alpha) / ORDER_CALL, 0, 1);
    if (k >= 1) return;
    marks.dashes(e.x, e.y, 30, 4.5, INK.amber, 0.95, 6, 0.6, time * 3, 0.4);
    marks.ring(e.x, e.y, mix(30, 190, (k * 2) % 1), 4, INK.amber, 0.7 * (1 - ((k * 2) % 1)));
    alerts.arc(e.x, e.y, 38, 5, INK.gold, 0.95, -Math.PI / 2, Math.PI * k, 0.4); // how far he has got
  }

  /** A crawler has lit its fuse. */
  fuse(e, alpha, time) {
    const { marks, alerts } = this.fx.sprites;
    const k = 1 - clamp((e.fuse + 1 - alpha) / 24, 0, 1);
    const r = e.explosiveRadius;
    const color = (time * (6 + 10 * k)) % 1 < 0.5 ? INK.white : INK.red;
    marks.disc(e.x, e.y, r - 2, INK.red, mix(0.3, 0.6, k), k);
    marks.ring(e.x, e.y, r, 5, color, 1, 0.35);
    alerts.ring(e.x, e.y, r, 3.4, color, 0.5, 0.35);
  }

  /** Webs on the ground: they hold the jeep, they do not hurt it. */
  drawWebs(world, alpha, time) {
    const { marks } = this.fx.sprites;
    for (const w of world.webs) {
      if (!this.fx.sees(w.x, w.y, w.r)) continue;
      const age = w.maxLife - w.life + alpha;
      const open = 1 - (1 - clamp(age / 9, 0, 1)) ** 3;
      const left = clamp(w.life / 50, 0, 1);
      marks.web(w.x, w.y, w.r * open * (1 + 0.012 * Math.sin(time * 3 + w.id)), INK.web, 0.95 * left, w.id * 0.7);
    }
  }

  /** Hostile energy gathering at a barrel. */
  orb(tip, size, time) {
    const beat = size * (1 + 0.07 * Math.sin(time * 45));
    this.fx.sprites.along(OVER.HOSTILE, S.ROUND, tip.x, tip.y, tip.z, tip.a, 0, beat, beat);
  }

  // ---------- boss, once per step ----------

  stepAttack(world, b, a) {
    if (!a) return;
    Attacks.STEP[a.kind]?.(this, b, a);
    const { cards, puffs, chips } = this.engine;
    if (a.kind === 'fan' || a.kind === 'spiral' || a.kind === 'cross') { // light is pulled into the guns
      const before = a.kind === 'fan' ? 28 : a.kind === 'cross' ? a.warn : 30;
      if (a.t < before && a.t % 3 === 0) {
        for (const t of this.tips) this.pullIn(t.now, 50);
      }
    } else if (a.kind === 'rail') {
      if (b.aimProgress > 0.1 && a.t % 2 === 0) this.pullIn(this.tips[a.t % 4 ? 0 : 1].now, 60);
    } else if (a.kind === 'missiles' || a.kind === 'ring') {
      const fire = a.kind === 'ring' ? 36 : 28;
      if (a.t < fire && a.t % 5 === 0) puffs.add(PUFF.PALE, b.x + rand(-26, 26), 52, b.y + rand(-22, 22), rand(-14, 14), rand(60, 100), rand(-14, 14), 4, 11, 0.5, SOFT);
    } else if (a.kind === 'charge') {
      if (a.t % 3 === 0) this.revUp(b);
    } else if (a.kind === 'ram') {
      for (const side of [-1, 1]) {
        const x = b.x + Math.cos(a.angle) * 62 - Math.sin(a.angle) * side * 40;
        const z = b.y + Math.sin(a.angle) * 62 + Math.cos(a.angle) * side * 40;
        if (a.t % 2 === 0) cards.add(CARD.STREAK, x, 6, z, Math.cos(a.angle + side * 1.1) * 300, rand(80, 260), Math.sin(a.angle + side * 1.1) * 300, 22, 4.5, 0.3, INK.hot, INK.ember, SPARK);
        if (a.t % 3 === 0) puffs.add(PUFF.DUST, x, 6, z, Math.cos(a.angle + side * 1.3) * 150, rand(20, 50), Math.sin(a.angle + side * 1.3) * 150, 8, rand(20, 26), 0.6, SOFT);
        if (a.t % 5 === 0) chips.add(x, 8, z, Math.cos(a.angle + side) * 170, rand(140, 260), Math.sin(a.angle + side) * 170, 6, 4, 5, [0.55, 0.40, 0.22], 1);
      }
    }
  }

  /** A streak that starts on a circle around the point and ends in it. */
  pullIn(t, radius) {
    const a = rand(0, TAU);
    const life = rand(0.14, 0.2);
    const x = t.x + Math.cos(a) * radius;
    const z = t.z + Math.sin(a) * radius;
    this.engine.cards.add(CARD.RAY, x, t.y, z, -Math.cos(a), 0, -Math.sin(a), radius * 0.55, 5, life, INK.pink, INK.red);
  }

  /** Winding up for the ram: exhaust fire, black smoke, dirt thrown back by the tracks. */
  revUp(b) {
    const { cards, puffs } = this.engine;
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    for (const side of [-1, 1]) {
      const x = b.x - c * 58 - s * side * 26;
      const z = b.y - s * 58 + c * side * 26;
      cards.add(CARD.FLAME, x, 34, z, -c * 40, 30, -s * 40, 40, 15, 0.2, INK.hot, INK.ember);
      puffs.add(PUFF.SMOKE, x, 40, z, -c * 90, rand(60, 110), -s * 90, 6, rand(15, 20), 0.7, SOFT);
      puffs.add(PUFF.DUST, b.x - c * 50 - s * side * 40, 5, b.y - s * 50 + c * side * 40, -c * rand(140, 240), rand(20, 60), -s * rand(140, 240), 6, rand(14, 19), 0.5, SOFT);
    }
  }

  laneLocked(b) {
    if (!b?.attack) return;
    this.engine.ground.add(GROUND.SOLID_RING, b.x, 3, b.y, 50, 110, 0.3, INK.red, INK.maroon, 0.9);
  }

  stunned(e) {
    this.stunAt = this.fx.now;
    const { cards, puffs, ground } = this.engine;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const v = rand(160, 260);
      puffs.add(PUFF.DUST, e.x + Math.cos(a) * 40, 6, e.y + Math.sin(a) * 40, Math.cos(a) * v, rand(10, 40), Math.sin(a) * v, 8, rand(18, 26), rand(0.5, 0.7), SOFT);
      cards.add(CARD.STREAK, e.x, 40, e.y, Math.cos(a) * 320, rand(120, 320), Math.sin(a) * 320, 24, 5, 0.4, INK.hot, INK.ember, SPARK);
    }
    ground.add(GROUND.RING, e.x, 3, e.y, 50, 170, 0.35, INK.cream, INK.orange, 0.8);
  }

  // ---------- beams ----------

  stepBeams(world) {
    this.stamp++;
    for (const b of world.beams) {
      let r = this.beams.get(b.id);
      const fresh = !r;
      if (fresh) {
        r = { x: 0, z: 0, a: Math.atan2(b.y1 - b.y0, b.x1 - b.x0), long: 0, skip: 0, seed: Math.random(), hotAt: -1, x0: 0, z0: 0, a0: 0, stamp: 0 };
        r.a0 = r.a;
        const tip = b.hot < Infinity && this.fighters.find(f => f.boss?.id === b.owner)?.tips[0].now;
        r.skip = tip ? Math.max(0, (tip.x - b.x0) * Math.cos(r.a) + (tip.z - b.y0) * Math.sin(r.a)) : 0; // a rail beam leaves the barrels, not the middle of the hull
        this.beams.set(b.id, r);
      }
      r.stamp = this.stamp;
      r.x0 = r.x;
      r.z0 = r.z;
      r.a0 = r.a;
      r.a = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
      r.x = b.x0 + Math.cos(r.a) * r.skip;
      r.z = b.y0 + Math.sin(r.a) * r.skip;
      r.long = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) - r.skip;
      if (fresh) {
        r.x0 = r.x;
        r.z0 = r.z;
      }
      if (b.warn) continue;
      if (r.hotAt < 0) {
        r.hotAt = this.fx.now;
        this.ignite(b, r);
      }
      if (b.t <= b.hot) this.burnGround(r, b);
    }
    for (const [id, r] of this.beams) if (r.stamp !== this.stamp) this.beams.delete(id);
  }

  ignite(b, r) {
    const { cards } = this.engine;
    cards.add(CARD.FLASH, r.x, BEAM_Y + 6, r.z, 0, 0, 0, 46, 76, 0.08, INK.cream, INK.redHot);
    cards.add(CARD.STAR, r.x, BEAM_Y + 8, r.z, 0, 0, 0, 120, 90, 0.16, INK.cream, INK.red);
    this.fx.lights.flash(r.x, 34, r.z, LIT.alarm, { power: 2.4, radius: 260, life: 0.35 });
  }

  /** Sparks and flames along the visible part of a beam, a spray where it ends. */
  burnGround(r, b) {
    const { cards, puffs } = this.engine;
    const rail = b.hot < Infinity;
    const n = rail ? 10 : OPTIONS.touch ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const d = rand(30, Math.min(r.long, 720));
      const x = r.x + Math.cos(r.a) * d;
      const z = r.z + Math.sin(r.a) * d;
      if (!this.fx.sees(x, z, 0)) continue;
      const k = rand(0.7, 1.2);
      cards.add(CARD.FLAME, x + rand(-6, 6), 0.5, z + rand(-6, 6), 0, 0, 0, 16 * k, 26 * k, rand(0.35, 0.6), INK.cream, INK.cream);
      if (i % 2 === 0) cards.add(CARD.STREAK, x, 6, z, rand(-150, 150), rand(120, 300), rand(-150, 150), 17, 4, 0.3, INK.hot, INK.ember, SPARK);
      if (rail && i % 3 === 0) this.fx.decals.scorch(x, z, 46, 0.4);
    }
    const ex = r.x + Math.cos(r.a) * r.long;
    const ez = r.z + Math.sin(r.a) * r.long;
    if (b.t % 4 || !this.fx.sees(ex, ez, 0)) return;
    cards.add(CARD.STAR, ex, BEAM_Y, ez, 0, 0, 0, 56, 40, 0.1, INK.cream, INK.red);
    puffs.add(PUFF.DUST, ex, 5, ez, rand(-90, 90), rand(30, 80), rand(-90, 90), 5, rand(11, 15), 0.4, SOFT);
  }

  drawBeams(world, alpha, time) {
    const { sprites, lights } = this.fx;
    for (const b of world.beams) {
      const r = this.beams.get(b.id);
      if (!r) continue;
      const x = mix(r.x0, r.x, alpha);
      const z = mix(r.z0, r.z, alpha);
      const a = turnTo(r.a0, r.a, alpha);
      if (b.warn) {
        const k = clamp(b.t / 45, 0, 1);
        sprites.marks.burn(x, z, a, r.long, b.width * 1.7, INK.red, 0.25 + 0.35 * k);
        sprites.from(OVER.HOSTILE, S.LINE, x, LINE_Y, z, a, 0, r.long, 4 + 3 * k, INK.red, 0.8, 0.5 + 0.5 * k);
        continue;
      }
      const age = b.t - 1 + alpha;
      const open = Math.min(1, (time - r.hotAt) * 22); // snaps open in three frames
      const left = b.hot === Infinity ? 1 : 1 - clamp((age - b.hot) / RAIL_FADE, 0, 1);
      sprites.marks.burn(x, z, a, r.long, b.width * 4.4, INK.orange, 0.75 * open * left);
      sprites.from(OVER.HOSTILE, S.BEAM, x, BEAM_Y, z, a, 0, r.long, b.width * 1.25, undefined, 1, 0, open * left * left, r.seed);
      lights.hold(x + Math.cos(a) * 160, 30, z + Math.sin(a) * 160, LIT.alarm, 1.5 * left, 220);
    }
  }
}

/** Live drawing of a boss attack; t = steps since it began, with fractions between steps. */
const DRAW = {
  ...Attacks.DRAW,

  fan(s, b, a, t, alpha, time) {
    const before = t < 28;
    const k = before ? t / 28 : ((t - 28) % 20) / 20;
    const volley = Math.floor((t - 28) / 20);
    if (!before && volley >= a.volleys - 1) return;
    for (let i = 0; i < 2; i++) {
      if (!before && (volley % 2 ? 0 : 1) !== i) continue; // only the gun that fires next
      s.orb(s.tips[i].at(alpha), mix(8, 24, k), time);
    }
  },

  spiral(s, b, a, t, alpha, time) {
    if (t > 30) return;
    const k = t / 30;
    for (const tip of s.tips) s.orb(tip.at(alpha), mix(8, 22, k), time);
    s.fx.sprites.marks.dashes(b.x, b.y, mix(130, 84, ease(k)), 6, INK.red, 0.5 + 0.5 * k, 8, 0.6, -a.dir * time * 5, 0.3); // turns the way the arms will
  },

  cross(s, b, a, t, alpha, time) {
    if (t > a.warn) return;
    const k = t / a.warn;
    for (const tip of s.tips) s.orb(tip.at(alpha), mix(8, 30, k), time);
    s.fx.sprites.marks.dashes(b.x, b.y, mix(150, 80, ease(k)), 7, INK.red, 0.5 + 0.5 * k, 4, 0.6, -Math.sign(a.spin) * time * 4, 0.3);
  },

  /** The lane follows the jeep in amber, then locks, turns red and fills up. */
  charge(s, b, a, t, alpha, time) {
    const { marks, alerts } = s.fx.sprites;
    const long = Math.hypot(a.x1 - a.x0, a.y1 - a.y0);
    const locked = t >= a.lock;
    const k = locked ? clamp((t - a.lock) / Math.max(1, a.dur - a.lock), 0, 1) : 0;
    const color = locked ? INK.red : INK.amber;
    marks.lane(a.x0, a.y0, a.angle, long, a.width, color, locked ? 1 : 0.75, k, locked ? 2.6 : 1.2);
    if (locked) alerts.lane(a.x0, a.y0, a.angle, long, a.width, (time * BLINK) % 1 < 0.5 ? INK.white : INK.red, 0.3, k, 2.6);
  },

  strafe(...args) {
    DRAW.charge(...args);
  },

  ram(s, b, a) {
    const long = Math.hypot(a.x1 - b.x, a.y1 - b.y);
    if (long > 30) s.fx.sprites.marks.lane(b.x, b.y, a.angle, long, a.width, INK.red, 0.9, 1, 3);
  },

  rail(s, b, a, t, alpha, time) {
    if (a.shot >= a.shots || a.x1 === undefined) return;
    const { sprites } = s.fx;
    const k = clamp((t - a.shot * a.each) / a.each, 0, 1);
    const locked = k >= 0.7;
    const long = Math.hypot(a.x1 - a.x0, a.y1 - a.y0);
    const aim = Math.atan2(a.y1 - a.y0, a.x1 - a.x0);
    sprites.marks.lane(a.x0, a.y0, aim, long, a.width + 4, locked && (time * BLINK) % 1 < 0.5 ? INK.white : INK.red, 0.35 + 0.6 * k, locked ? 1 : 0, 2);
    sprites.from(OVER.HOSTILE, S.LINE, a.x0, LINE_Y, a.y0, aim, 0, long, 3 + 4 * k, INK.red, 0.9, locked ? 0.8 + 0.2 * k : 0.7 * k);
    for (const tip of s.tips) s.orb(tip.at(alpha), mix(6, 26, k), time);
  },

  /** Short arrows show where the missiles will leave. */
  ring(s, b, a, t) {
    if (t > 36) return;
    const k = ease(t / 36);
    for (let i = 0; i < a.count; i++) {
      const ang = a.angle + (i / a.count) * TAU;
      s.fx.sprites.marks.lane(b.x + Math.cos(ang) * 58, b.y + Math.sin(ang) * 58, ang, 30 + 90 * k, 26, INK.red, 0.4 + 0.6 * k, 0, 2.4);
    }
  },

  missiles(s, b, a, t, alpha, time) {
    if (t > 28) return;
    s.fx.sprites.marks.dashes(b.x, b.y, mix(140, 92, ease(t / 28)), 6, INK.red, 0.4 + 0.6 * (t / 28), 3, 0.6, time * 3, 0.3);
  },

  /** The next wall of rounds, drawn as sparks with its hole, before it is fired. */
  wall(s, b, a, t, alpha, time) {
    const next = Math.max(0, Math.ceil((t - 30) / a.step));
    const left = 30 + next * a.step - t;
    if (next >= a.walls || left > 30) return;
    const k = 1 - left / 30;
    const hole = b.dense ? 1.5 : 2;
    for (let i = -7; i <= 7; i++) {
      if (Math.abs(i - a.hole) <= hole) continue;
      const size = 16 * k * (1 + 0.1 * Math.sin(time * 40 + i));
      if (size > 3) s.fx.sprites.along(OVER.HOSTILE, S.ROUND, a.x + i * 40, 20, b.y + a.dir * 34, Math.PI / 2, 0, size, size, undefined, 0.5 + 0.5 * k);
    }
  },

  drop(s, b, a, t, alpha, time) {
    if (t > 40) return;
    for (const side of [-1, 1]) s.fx.sprites.marks.dashes(b.x + side * 62, b.y + 28, 24, 5, INK.red, 0.8, 6, 0.6, time * 3 * side, 0.3);
  },

  /** Stars go round its head: now is the time to shoot. */
  stun(s, b, a, t, alpha, time) {
    const { sprites } = s.fx;
    const left = clamp((a.dur - t) / 12, 0, 1) * clamp(t / 6, 0, 1);
    for (let i = 0; i < 5; i++) {
      const at = time * 4 + (i / 5) * TAU;
      sprites.add(S.SPARKLE, b.x + Math.cos(at) * 46, 84, b.y + Math.sin(at) * 26, 26 * left, 26 * left, INK.gold);
    }
    sprites.alerts.dashes(b.x, b.y, 78 + Math.sin(time * 12) * 4, 7, INK.gold, 0.95 * left, 8, 0.6, time * 2, 0.6);
  },
};
