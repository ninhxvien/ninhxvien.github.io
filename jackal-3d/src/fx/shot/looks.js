// What each kind of round looks like in flight and what it leaves behind. One entry per sim bullet
// kind: draw() every frame, step() once per game step (trails), born() and gone() at the ends.
// `s` is the Shots module, `f` the flight record, `at` the place of this frame.

import { HEAT, OVER, S } from '../../sprites.js';
import { OPTIONS } from '../../config.js';
import { CARD, GROUND, PUFF, rand } from '../engine.js';
import { INK, LIT, TAU } from './tools.js';

const cos = Math.cos;
const sin = Math.sin;
const EVERY = OPTIONS.touch ? 2 : 1; // phones get half the trail puffs

// Birth options of trail particles, shared so a firefight allocates nothing for them.
const DRIFT = { drag: 2.5 };
const LICK = { drag: 1.5, heat: 0.95 };
const JET_PUFF = { stretch: 1.7, heat: 1.35 };
const SPARK = { grav: 420 };

/** The player's tracer. It grows out of the barrel instead of appearing whole. */
function tracer(s, f, at, length, width, color, light = 0.2) {
  const grown = Math.min(length, 9 + 2 * (f.run - (1 - at.alpha) * f.stride));
  const crit = f.b.crit;
  s.sprites.along(OVER.MINE, S.TRACER, at.x, at.y, at.z, at.a, at.slope, crit ? grown * 1.3 : grown, crit ? width * 1.4 : width, crit ? INK.hot : color);
  if (light) s.marks.glow(at.x, at.z, width * 3, color, light);
}

function model(s, name, at, scale, roll = 0, tilt = at.slope) {
  at.opt.scale = at.opt.sy = scale;
  at.opt.tilt = tilt;
  at.opt.roll = roll;
  s.parts.get(name).add(at.x, at.y, at.z, at.a, at.opt);
}

/** Flame out of the tail of a rocket; back = distance from its middle to the nozzle. */
function exhaust(s, f, at, back, length, width, family) {
  const flicker = 0.85 + 0.3 * ((f.seed * 7 + at.time * 31) % 1);
  const level = cos(at.slope) * back;
  s.sprites.from(f.mine ? OVER.MINE : OVER.HOSTILE, S.FLAME, at.x - cos(at.a) * level, at.y - sin(at.slope) * back, at.z - sin(at.a) * level, at.a + Math.PI, -at.slope, length * flicker, width, undefined, 1, family, 0, f.seed);
}

function trailPuff(s, f, look, back, from, to, life, spread = 5) {
  // Born where the round was when this step began: that is the time new particles are stamped with.
  s.engine.puffs.add(look, f.x0 - cos(f.a) * back + rand(-1, 1), f.y0, f.z0 - sin(f.a) * back + rand(-1, 1), rand(-spread, spread), rand(8, 22), rand(-spread, spread), from, to, life, DRIFT);
}

/** Small dust kick where a shot ran out of range. */
function spent(s, f) {
  if (f.b.life > 0) return;
  s.engine.puffs.add(PUFF.DUST, f.x, 6, f.z, cos(f.a) * 60, 24, sin(f.a) * 60, 2.5, 6.5, 0.24, DRIFT);
}

function round(s, f, at, size, tail) {
  s.sprites.along(OVER.HOSTILE, S.ROUND, at.x - cos(at.a) * tail * 0.5, at.y, at.z - sin(at.a) * tail * 0.5, at.a, 0, size + tail, size, undefined, 1, 0, 0, f.seed);
  s.marks.glow(at.x, at.z, size * 1.35, INK.red, 0.5);
}

/** Corkscrew of the swarm: offsets the drawn missile around its true path. */
function corkscrew(f, at) {
  const turn = at.time * TAU * 4 + f.seed * TAU;
  const wide = Math.min(6, f.run * 0.09);
  at.x += -sin(at.a) * cos(turn) * wide;
  at.z += cos(at.a) * cos(turn) * wide;
  at.y += sin(turn) * wide;
}

export const LOOK = {
  bullet: {
    draw(s, f, at) {
      if (!f.gun) tracer(s, f, at, 20, 5.8, INK.brass, 0);
      else if (f.side) tracer(s, f, at, 24, 6.6, INK.brass, 0);
      else if (f.gun === 'gatling') tracer(s, f, at, 46, 6.2, INK.amber, 0.12);
      else tracer(s, f, at, 34, 8.6, INK.brass, 0.2);
    },
    gone: spent,
  },

  plasma: { // the four-star Vulcan
    draw(s, f, at) {
      tracer(s, f, at, 32, 8.4, INK.cyan, 0.26);
    },
    gone: spent,
  },

  cannon_shell: {
    draw(s, f, at) {
      model(s, 'shot.shell', at, 2.1);
      exhaust(s, f, at, 11, 20, 11, HEAT.FIRE);
      s.marks.glow(at.x, at.z, 30, INK.orange, 0.3);
    },
    step(s, f) {
      if (f.age % EVERY === 0) trailPuff(s, f, PUFF.PALE, 14, 3, 6.5, 0.26);
    },
  },

  flame: {
    born(s, f) {
      const { b } = f;
      const life = (b.maxLife / 60) * 1.12;
      const n = OPTIONS.touch ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const v = rand(0.86, 1.02) * 60;
        const lean = rand(-0.05, 0.05);
        const vx = (b.vx - b.vy * lean) * v;
        const vz = (b.vy + b.vx * lean) * v;
        s.engine.puffs.add(PUFF.FIRE, f.x0 + vx * 0.03, f.y0, f.z0 + vz * 0.03, vx, rand(-14, 16), vz, rand(3, 5), rand(14, 19), life * rand(0.85, 1), JET_PUFF);
      }
    },
    gone(s, f) {
      const late = f.b.life <= 0;
      if (late && f.id % 4 === 0) s.engine.puffs.add(PUFF.SMOKE, f.x, 16, f.z, cos(f.a) * 40, 70, sin(f.a) * 40, 7, 14, 0.5, DRIFT);
      if (late && f.id % 16 === 0) s.fx.decals.scorch?.(f.x - cos(f.a) * 40, f.z - sin(f.a) * 40, 30, 0.2);
    },
  },

  lightning: {
    draw(s, f, at) {
      const gun = !!f.gun;
      const long = Math.min(gun ? 54 : 32, 10 + f.run);
      const wide = gun ? 13 : 8;
      const behind = long * 0.5 - 12;
      const trail = Math.min(gun ? 84 : 40, Math.max(0, f.run - long * 0.6));
      if (trail > 6) {
        const x = at.x - cos(at.a) * (long * 0.6 + trail);
        const z = at.z - sin(at.a) * (long * 0.6 + trail);
        s.sprites.from(OVER.MINE, S.TRAIL, x, at.y, z, at.a, 0, trail + 10, wide * 0.62, INK.cyan, 0.85, 1);
        if (gun) s.sprites.from(OVER.MINE, S.BOLT, x, at.y, z, at.a, 0, trail + 16, 6, INK.cyan, 0.9, 0, 0, f.seed + 0.5); // the air still crackles
      }
      s.sprites.along(OVER.MINE, S.BOLT, at.x - cos(at.a) * behind, at.y, at.z - sin(at.a) * behind, at.a, at.slope, f.b.crit ? long * 1.2 : long, f.b.crit ? wide * 1.3 : wide, INK.cyan, 1, 0, 0, f.seed);
      s.marks.glow(at.x, at.z, wide * 2.6, INK.cyan, 0.34);
    },
    gone(s, f) {
      s.ghost(f, f.gun ? 90 : 44, f.gun ? 6 : 4, INK.cyan, 0.13);
    },
  },

  player_rocket: {
    draw(s, f, at) {
      model(s, 'shot.rocket', at, 1.35, at.time * 7 + f.seed * 6);
      exhaust(s, f, at, 14, 34, 15, HEAT.FIRE);
      s.marks.glow(at.x, at.z, 40, INK.orange, 0.4);
      s.fx.lights.hold(at.x, 22, at.z, LIT.fire, 0.7, 110);
    },
    step(s, f) {
      if (f.age % EVERY === 0) trailPuff(s, f, PUFF.PALE, 22, 5, 11, rand(0.42, 0.56), 9);
    },
  },

  player_swarm: {
    draw(s, f, at) {
      corkscrew(f, at);
      model(s, 'shot.swarm', at, 1.55, at.time * 11 + f.seed * 6);
      exhaust(s, f, at, 9, 18, 8, HEAT.FIRE);
      s.marks.glow(at.x, at.z, 20, INK.orange, 0.26);
    },
    step(s, f) {
      if (f.age % EVERY === 0) trailPuff(s, f, PUFF.PALE, 13, 3, 5.4, 0.25, 3);
    },
  },

  player_napalm: {
    draw(s, f, at) {
      canister(s, f, at, 1.6);
      const { b } = f;
      const k = Math.min(1, b.t * 2.5);
      s.marks.dashes(b.endX, b.endY, b.splash * (1.35 - 0.35 * k), 4, INK.amber, 0.85 * k, 10, 0.6, at.time * 2, 0.4);
    },
    step(s, f) {
      s.engine.puffs.add(PUFF.FIRE, f.x0, f.y0, f.z0, rand(-14, 14), rand(-10, 20), rand(-14, 14), 6, 3, 0.3, LICK);
      s.engine.cards.add(CARD.STREAK, f.x0, f.y0, f.z0, rand(-90, 90), rand(20, 120), rand(-90, 90), 12, 3, 0.28, INK.hot, INK.ember, SPARK);
    },
  },

  player_napalm_sub: {
    draw(s, f, at) {
      canister(s, f, at, 0.85);
    },
    step(s, f) {
      s.engine.puffs.add(PUFF.FIRE, f.x0, f.y0, f.z0, rand(-10, 10), rand(-10, 20), rand(-10, 10), 4, 2, 0.24, LICK);
    },
  },

  player_torpedo: {
    draw(s, f, at) {
      const trail = Math.min(170, f.run);
      if (trail > 8) s.sprites.from(OVER.MINE, S.TRAIL, at.x - cos(at.a) * (trail + 14), at.y, at.z - sin(at.a) * (trail + 14), at.a, 0, trail, 10, INK.cyan, 0.85, 1);
      model(s, 'shot.torpedo', at, 1.4, at.time * 10);
      exhaust(s, f, at, 19, 32, 14, HEAT.PLASMA);
      s.marks.glow(at.x, at.z, 48, INK.cyan, 0.42);
      s.fx.lights.hold(at.x, 22, at.z, LIT.plasma, 0.7, 110);
    },
    step(s, f) {
      if (f.age % 5 === 2) s.engine.ground.add(GROUND.RING, f.x0, 3, f.z0, 6, 24, 0.24, INK.cyan, INK.cyanDeep, 0.8);
    },
    gone(s, f) {
      s.ghost(f, 170, 10, INK.cyan, 0.2);
    },
  },

  enemy_orb: {
    draw(s, f, at) {
      if (!f.b.heavy) {
        round(s, f, at, 18, 8);
        return;
      }
      const beat = 1 + 0.06 * sin(at.time * 50 + f.seed * 9);
      s.sprites.along(OVER.HOSTILE, S.SHELL, at.x, at.y, at.z, at.a, 0, 33 * beat, 18 * beat);
      s.marks.glow(at.x, at.z, 38, INK.red, 0.6);
    },
  },

  sniper_bolt: {
    draw(s, f, at) {
      const trail = Math.min(110, f.run);
      if (trail > 8) s.sprites.from(OVER.HOSTILE, S.TRAIL, at.x - cos(at.a) * (trail + 12), at.y, at.z - sin(at.a) * (trail + 12), at.a, 0, trail, 7, INK.redHot, 0.8, 0.5);
      s.sprites.along(OVER.HOSTILE, S.SHELL, at.x, at.y, at.z, at.a, at.slope, 44, 11);
      s.marks.glow(at.x, at.z, 26, INK.red, 0.5);
    },
    gone(s, f) {
      s.ghost(f, 110, 6, INK.redHot, 0.12);
    },
  },

  enemy_rocket: {
    draw(s, f, at) {
      hostileRocket(s, f, at, 'shot.enemy', 1.35, 12);
    },
    step(s, f) {
      if (f.age % (EVERY * 2) === 0) trailPuff(s, f, PUFF.SMOKE, 18, 3, 7, 0.36);
    },
  },

  missile: {
    draw(s, f, at) {
      const lift = Math.max(0, 1 - f.age / 9) * 0.24; // noses up as it leaves the tube
      hostileRocket(s, f, at, 'shot.missile', 1.2, 14, lift);
      s.marks.dashes(at.x, at.z, 24, 3, INK.red, 0.8, 3, 0.6, at.time * 5, 0.3); // can be shot down: marked like a target
    },
    step(s, f) {
      if (f.age % (EVERY * 2) === 0) trailPuff(s, f, PUFF.PALE, 20, 3.2, 7.5, 0.42);
    },
  },
};

function canister(s, f, at, scale) {
  const tumble = at.time * 9 + f.seed * 6;
  model(s, 'shot.napalm', at, scale, 0, -tumble);
}

function hostileRocket(s, f, at, name, scale, back, lift = 0) {
  s.sprites.add(S.GLOW, at.x, at.y, at.z, 46, 46, INK.red, s.halo);
  model(s, name, at, scale, at.time * 3 + f.seed * 6, at.slope + lift);
  exhaust(s, f, at, back, 24, 14, HEAT.HOSTILE);
  s.marks.glow(at.x, at.z, 32, INK.red, 0.6);
}

/** How far the flame gun's jet reaches before it breaks up into balls of fire. */
export const JET_REACH = 118;
