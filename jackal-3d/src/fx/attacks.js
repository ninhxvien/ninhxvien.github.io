// What the attacks of the gunship, the spider and the twins look like: the warning on the ground, the light in the
// barrels, the fire itself. Two tables by attack name, both called by tells.js for every boss that is fighting:
//   STEP  once per sim step, throws particles          (s, boss, attack)
//   DRAW  once per picture, draws what lives one frame  (s, boss, attack, t, alpha, time)
// s = the Tells; s.tips = the two barrels of that boss.

import { OPTIONS } from '../config.js';
import { HEAT, OVER, S } from '../sprites.js';
import { CARD, PUFF, rand } from './engine.js';
import { clamp, ease, INK, LIT, mix, TAU } from './shot/tools.js';

const BLINK = 12;
const HOT = { drag: 1.6 };
const HOT_SMOKE = { drag: 1.2, delay: 0.16 };
const FALL = { grav: 420 };
const RAISED = { alpha: 0.8, over: OVER.HOSTILE };
/** The storm twin's coil above its turret, turret space. */
const COIL = [-18.5, 46.6];

const blink = time => (time * BLINK) % 1 < 0.5;
const coil = (b, tip) => ({ x: b.x + Math.cos(tip.a) * COIL[0], y: COIL[1], z: b.y + Math.sin(tip.a) * COIL[0] });

/** Lightning that jumps about the coil. */
function crackle(s, b, tip, k, time) {
  const { sprites } = s.fx;
  const c = coil(b, tip);
  RAISED.alpha = 0.5 + 0.5 * k;
  sprites.add(S.GLOW, c.x, c.y, c.z, 40 + 46 * k, 40 + 46 * k, INK.volt, RAISED);
  const n = 2 + Math.round(3 * k);
  for (let i = 0; i < n; i++) {
    const turn = Math.floor(time * 14 + i * 0.37);
    const a = (i / n) * TAU + turn * 2.1;
    sprites.from(OVER.HOSTILE, S.BOLT, c.x, c.y, c.z, a, Math.sin(turn * 5.3) * 0.7, 26 + 26 * k, 8, INK.volt, 1, 0, 0, (turn * 0.37) % 1);
  }
  s.fx.lights.hold(c.x, c.y + 10, c.z, LIT.volt, 0.8 + 1.2 * k, 170);
}

function reticle(marks, alerts, x, z, r, k, locked, time) {
  const color = locked ? (blink(time) ? INK.white : INK.red) : INK.amber;
  marks.disc(x, z, r - 2, locked ? INK.red : INK.amber, locked ? mix(0.36, 0.62, k) : 0.24, locked ? k : 0);
  marks.ring(x, z, r, 5.6, color, 1, 0.35);
  marks.dashes(x, z, r * (locked ? 1.5 - 0.42 * k : 1.36), 5, color, 0.85, 4, 0.5, time * (locked ? 5 : 2), 0.3);
  alerts.ring(x, z, r, locked ? 5 : 3, color, locked ? 0.8 : 0.4, 0.35);
}

export const STEP = {
  // ---------- gunship ----------
  strafe(s, b, a) {
    if (a.t % 3 === 0) for (const t of s.tips) s.pullIn(t.now, 44);
  },
  sweep(s, b, a) {
    if (a.t < a.warn && a.t % 3 === 0) for (const t of s.tips) s.pullIn(t.now, 50);
  },

  // ---------- spider ----------
  needles(s, b, a) {
    if (a.t < a.warn && a.t % 3 === 0) for (const t of s.tips) s.pullIn(t.now, 46);
  },
  /** Loads its springs: dust creeps out from under the belly. */
  leap(s, b, a) {
    if (a.t % 6) return;
    const g = rand(0, TAU);
    s.engine.puffs.add(PUFF.DUST, b.x + Math.cos(g) * 50, 4, b.y + Math.sin(g) * 50, Math.cos(g) * 60, rand(10, 30), Math.sin(g) * 60, 5, rand(12, 17), 0.5, HOT);
  },

  // ---------- twins ----------
  flame(s, b, a) {
    if (a.t < a.warn) {
      if (a.t % 3 === 0) for (const t of s.tips) s.pullIn(t.now, 50);
      return;
    }
    const { puffs, cards } = s.engine;
    const life = 0.34;
    const v = (a.long - 40) / life;
    s.tips.forEach((tip, i) => {
      if (OPTIONS.touch && (a.t + i) % 2) return;
      const g = a.angle + rand(-0.8, 0.8) * a.half;
      puffs.add(PUFF.FIRE, tip.now.x, tip.now.y - 4, tip.now.z, Math.cos(g) * v, rand(-60, -10), Math.sin(g) * v, 7, rand(26, 36), life * rand(0.9, 1.15), HOT);
    });
    if (a.t % 5 === 0) puffs.add(PUFF.SMOKE, b.x + Math.cos(a.angle) * a.long * 0.8, 26, b.y + Math.sin(a.angle) * a.long * 0.8, rand(-20, 30), rand(80, 130), rand(-30, 10), 9, 24, 0.8, HOT_SMOKE);
    if (a.t % 3 === 0) { // the ground burns where the stream has passed
      const g = a.angle + rand(-0.9, 0.9) * a.half;
      const d = rand(70, Math.max(71, a.reach));
      cards.add(CARD.FLAME, b.x + Math.cos(g) * d, 0.5, b.y + Math.sin(g) * d, 0, 0, 0, rand(16, 24), rand(26, 38), rand(0.4, 0.7), INK.cream, INK.cream);
    }
  },
  link(s, b, a) {
    if (a.t < a.warn || a.t % 2) return;
    const { x0, y0, x1, y1 } = a.beam;
    const k = Math.random();
    const x = mix(x0, x1, k);
    const z = mix(y0, y1, k);
    s.engine.cards.add(CARD.STREAK, x, 16, z, rand(-190, 190), rand(80, 260), rand(-190, 190), 18, 4, 0.3, INK.white, INK.volt, FALL);
  },
};

export const DRAW = {
  // ---------- gunship ----------

  /** What is left of the gun run: the strip ahead of the impacts, and the rounds on their way down. */
  gunrun(s, b, a, t, alpha, time) {
    const { sprites } = s.fx;
    const c = Math.cos(a.angle);
    const n = Math.sin(a.angle);
    const x = a.x0 + c * a.front;
    const z = a.y0 + n * a.front;
    if (a.long - a.front > 24) sprites.marks.lane(x, z, a.angle, a.long - a.front, a.width, INK.red, 0.95, 1, 3.4);
    for (const tip of s.tips) {
      const at = tip.at(alpha);
      const dx = x - at.x;
      const dz = z - at.z;
      const flat = Math.hypot(dx, dz);
      const beat = 0.5 + 0.5 * Math.sin(time * 90 + at.x);
      sprites.from(OVER.HOSTILE, S.LINE, at.x, at.y, at.z, Math.atan2(dz, dx), -Math.atan2(at.y - 4, flat), Math.hypot(flat, at.y), 4 + 3 * beat, INK.redHot, 0.55 + 0.45 * beat, 1);
    }
  },

  /** The slice it is going to sweep, and an arrow the way the stream will turn. */
  sweep(s, b, a, t, alpha, time) {
    const { marks } = s.fx.sprites;
    const first = a.t <= a.warn;
    const k = first ? clamp(t / a.warn, 0, 1) : 0;
    if (first) {
      marks.disc(b.x, b.y, 300, INK.red, 0.24 + 0.3 * k, 0, a.mid, a.half);
      marks.arc(b.x, b.y, 304, 5, INK.red, 0.5 + 0.5 * k, a.mid, a.half);
      marks.lane(b.x, b.y, a.mid + a.dir * a.half * mix(-1, 1, (time * 1.2) % 1), 300, 26, INK.red, 0.8 * k, 0, 2.4);
      for (const tip of s.tips) s.orb(tip.at(alpha), mix(8, 26, k), time);
    } else {
      marks.lane(b.x, b.y, a.angle, 330, 30, INK.red, 0.5, 0, 3);
    }
  },

  salvo(s, b, a, t, alpha, time) {
    if (t > a.warn) return;
    const k = clamp(t / a.warn, 0, 1);
    s.fx.sprites.marks.dashes(b.x, b.y, mix(150, 96, ease(k)), 6, INK.red, 0.4 + 0.6 * k, 5, 0.6, time * 3, 0.3);
  },

  drones(s, b, a, t, alpha, time) {
    const c = Math.cos(b.angle);
    const n = Math.sin(b.angle);
    for (const side of [-1, 1]) s.fx.sprites.marks.dashes(b.x - n * side * 62, b.y + c * side * 62, 24, 5, INK.red, 0.8, 6, 0.6, time * 3 * side, 0.3);
  },

  // ---------- spider ----------

  needles(s, b, a, t, alpha, time) {
    const at = t - a.warn;
    const k = at < 0 ? clamp(t / a.warn, 0, 1) : clamp(((at % a.step) - 9) / (a.step - 9), 0, 1);
    if (at >= (a.bursts - 1) * a.step + 9 || k <= 0) return;
    for (const tip of s.tips) s.orb(tip.at(alpha), mix(6, 22, k), time);
  },

  leap(s, b, a, t, alpha, time) {
    const { marks, alerts } = s.fx.sprites;
    const locked = t >= a.lock;
    const k = locked ? clamp((t - a.lock) / (a.dur - a.lock + 32), 0, 1) : 0;
    reticle(marks, alerts, a.x1, a.y1, a.r, k, locked, time);
    const far = Math.hypot(a.x1 - b.x, a.y1 - b.y) - a.r - 50;
    if (far > 20) marks.lane(b.x + ((a.x1 - b.x) / (far + a.r + 50)) * 50, b.y + ((a.y1 - b.y) / (far + a.r + 50)) * 50, Math.atan2(a.y1 - b.y, a.x1 - b.x), far, 22, locked ? INK.red : INK.amber, 0.7, 0, 3);
  },

  pounce(s, b, a, t, alpha, time) {
    reticle(s.fx.sprites.marks, s.fx.sprites.alerts, a.x1, a.y1, a.r, clamp(0.3 + (0.7 * t) / a.dur, 0, 1), true, time);
  },

  stomp(s, b, a, t, alpha, time) {
    if (t > a.hit) return;
    reticle(s.fx.sprites.marks, s.fx.sprites.alerts, b.x, b.y, a.r, clamp(t / a.hit, 0, 1), t > a.hit * 0.4, time);
  },

  brood(s, b, a, t, alpha, time) {
    const c = Math.cos(b.angle + Math.PI);
    const n = Math.sin(b.angle + Math.PI);
    s.fx.sprites.marks.dashes(b.x + c * 74, b.y + n * 74, mix(60, 34, ease(clamp(t / 24, 0, 1))), 6, INK.red, 0.85, 6, 0.6, time * 4, 0.3);
  },

  web(s, b, a, t, alpha) {
    if (t > a.warn + a.count * 9) return;
    const k = clamp(t / a.warn, 0, 1);
    RAISED.alpha = 0.9;
    for (const tip of s.tips) {
      const at = tip.at(alpha);
      s.fx.sprites.add(S.GLOW, at.x, at.y, at.z, 14 + 26 * k, 14 + 26 * k, INK.web, RAISED);
    }
  },

  // ---------- twins ----------

  /** First the slice of ground that will burn, then the stream itself. */
  flame(s, b, a, t, alpha, time) {
    const { sprites, lights } = s.fx;
    if (t < a.warn) {
      const k = t / a.warn;
      const color = k > 0.7 && blink(time) ? INK.white : INK.red;
      sprites.marks.disc(b.x, b.y, a.long, INK.red, 0.3 + 0.35 * k, k, a.angle, a.half);
      sprites.marks.arc(b.x, b.y, a.long + 2, 6, color, 0.6 + 0.4 * k, a.angle, a.half, 0.3);
      for (const tip of s.tips) s.orb(tip.at(alpha), mix(6, 20, k), time);
      return;
    }
    sprites.marks.disc(b.x, b.y, a.long, INK.red, 0.42, 1, a.angle, a.half);
    sprites.marks.arc(b.x, b.y, a.long + 2, 5, INK.red, 0.9, a.angle, a.half, 0.3);
    s.tips.forEach((tip, i) => {
      const at = tip.at(alpha);
      const long = Math.max(24, a.reach - 44) * (1 + 0.05 * Math.sin(time * 61 + i * 2));
      sprites.from(OVER.HOSTILE, S.JET, at.x, at.y - 2, at.z, a.angle + (i ? 0.13 : -0.13) * a.half * 2, -0.12, long, 66, undefined, 1, HEAT.FIRE, 0, 0.1 + i * 0.4);
    });
    const d = a.reach * 0.6;
    lights.hold(b.x + Math.cos(a.angle) * d, 40, b.y + Math.sin(a.angle) * d, LIT.fire, 2 + 0.4 * Math.sin(time * 31), 250);
  },

  firebombs(s, b, a, t, alpha, time) {
    if (t > a.warn) return;
    const k = clamp(t / a.warn, 0, 1);
    s.fx.sprites.marks.dashes(b.x, b.y, mix(130, 80, ease(k)), 6, INK.red, 0.4 + 0.6 * k, 4, 0.6, time * 3, 0.3);
    for (const tip of s.tips) s.orb(tip.at(alpha), mix(6, 24, k), time);
  },

  bolts(s, b, a, t, alpha, time) {
    crackle(s, b, s.tips[0].at(alpha), t < a.warn ? t / a.warn : 1 - 0.6 * clamp((t - a.warn) / (a.dur - a.warn), 0, 1), time);
  },

  /** The circle the beam between the twins will sweep; the dashes run the way it turns. */
  link(s, b, a, t, alpha, time) {
    const { sprites, lights } = s.fx;
    const r = Math.hypot(a.beam.x1 - a.beam.x0, a.beam.y1 - a.beam.y0) / 2 + 34;
    const k = clamp(t / a.warn, 0, 1);
    const hot = t >= a.warn;
    sprites.marks.dashes(a.cx, a.cy, hot ? r : 175, 6, INK.red, hot ? 0.7 : 0.4 + 0.6 * k, 10, 0.62, Math.sign(a.spin) * time * 2.4, 0.3);
    crackle(s, b.type === 'boss_storm' ? b : b.partner, s.stormTip(alpha), k, time);
    if (!hot) return;
    const { x0, y0, x1, y1 } = a.beam;
    const long = Math.hypot(x1 - x0, y1 - y0);
    const g = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < 2; i++) sprites.from(OVER.HOSTILE, S.BOLT, x0, 20, y0, g, 0, long, 15 - i * 5, i ? INK.white : INK.volt, 0.95, 0, 0, i * 0.41);
    lights.hold(a.cx, 40, a.cy, LIT.volt, 1.6, 260);
  },
};
