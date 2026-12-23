// How the clever units move and look: soldiers that roll, duck and work; the raider's bike; the hunter drone; the crawler.
// step() runs once per sim step for the last three, the draw functions once per picture.

import { angleDiff } from '../sim/rng.js';
import { BUILD_FRAMES, DIVE_WARN } from '../sim/elites.js';
import { attach } from './attach.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = t => 1 - (1 - t) * (1 - t);

const ROLL = 12; // steps of a roll, see sim/brain.js
const BALL = 13; // height of the middle of a rolling soldier

// ---------- on foot ----------

/** Runs with his face away from the jeep, instead of backwards. */
export function turnsAway(e) {
  return e.panic > 0 || e.fleeT > 0 || (e.busy && !e.mending && !e.build && !(e.roll > 0));
}

const move = { x: 0, y: 0, z: 0 };

/** Changes the pose of a soldier who rolls, gives an order or works; returns the shift of his feet. */
export function soldierPose(e, r, o, face, alpha, time) {
  move.x = move.y = move.z = 0;
  if (e.roll > 0) { // a full turn about the middle of his body, towards where he goes
    const side = -Math.sin(face) * e.rollX + Math.cos(face) * e.rollY >= 0 ? 1 : -1;
    const turn = clamp((ROLL - e.roll + alpha) / ROLL, 0, 1) * Math.PI * 2 * side;
    o.roll = turn;
    o.sy = 0.82;
    move.x = Math.sin(face) * Math.sin(turn) * BALL;
    move.z = -Math.cos(face) * Math.sin(turn) * BALL;
    move.y = BALL - Math.cos(turn) * BALL;
  } else if (e.order) { // up on his toes, arm in the air
    const k = Math.min(1, e.order.t / 10);
    o.tilt += 0.1 * k;
    o.recoil = k * (0.7 + 0.3 * Math.sin(time * 26));
    o.open = 1;
    move.y = 2.5 * k * Math.abs(Math.sin(time * 9));
  } else if (e.mending || e.build) { // bends over his work
    o.tilt -= 0.16;
    o.recoil = 0.3 + 0.3 * Math.sin(time * 37 + r.seed * 9);
    o.open = 0.7 + 0.3 * Math.sin(time * 60);
  } else if (e.panic > 0) {
    o.tilt -= 0.14;
    o.stride *= 1.35;
  }
  return move;
}

/** The gun an engineer is putting up: the base first, then the barrels come out of it. */
export function drawBuild(units, e, alpha) {
  const { x, y, t } = e.build;
  const k = clamp((t + alpha) / BUILD_FRAMES, 0, 1);
  units.put('turret.base', x, 0, y, 0, { sy: 0.2 + 0.8 * ease(Math.min(1, k * 2)), scale: 1 });
  if (k > 0.45) units.put('flak.gun', x, -30 * (1 - ease((k - 0.45) / 0.55)), y, e.turretAngle, { flash: 0.12 });
}

// ---------- raider ----------

/** The gun stands in the sidecar on the right: it cannot point through the driver. */
export function bikeAim(body, aim) {
  const off = angleDiff(body, aim);
  if (off >= -0.5 && off <= 3.1) return aim;
  return body + (off > -1.8 ? -0.5 : 3.1);
}

export const STEP = {
  bike(units, e, r) {
    r.turn += (angleDiff(r.a, e.angle) - r.turn) * 0.22;
  },
  crawler() {},
  flyer(units, e, r) {
    const c = Math.cos(e.turretAngle);
    const s = Math.sin(e.turretAngle);
    const vx = e.x - r.x;
    const vz = e.y - r.y;
    const t = e.dive?.t ?? 0;
    const want = !t ? r.spec.hover : t < DIVE_WARN ? r.spec.hover + 16 : 9;
    r.high += (want - r.high) * (t >= DIVE_WARN ? 0.3 : 0.1);
    r.leanF += (clamp(-(vx * c + vz * s) * 0.07, -0.5, 0.35) + (t && t < DIVE_WARN ? 0.3 : 0) - r.leanF) * 0.2;
    r.leanS += (clamp((vz * c - vx * s) * 0.13, -0.7, 0.7) - r.leanS) * 0.2;
    r.open += ((t ? Math.min(1, t / DIVE_WARN) : 0.2) - r.open) * 0.3;
  },
};

const body = { flash: 0, phase: 0, stride: 0, tilt: 0, roll: 0, steer: 0, open: 0, recoil: 0, char: 0 };

export const DRAW = {
  bike(units, e, r, { x, z, angle, aim, flash, recoil, phase }) {
    const { spec } = r;
    body.flash = flash;
    body.phase = phase;
    body.tilt = r.sway * 1.4;
    body.roll = clamp(r.turn * 4.5, -0.26, 0.26) + (r.jz * Math.cos(angle) - r.jx * Math.sin(angle)) * 0.03;
    body.steer = clamp(r.turn * 8, -0.5, 0.5);
    body.open = body.recoil = body.stride = 0;
    const hop = Math.abs(Math.sin(phase * 0.11)) * 1.4; // rough ground
    units.put(spec.body, x, hop, z, angle, body);
    const p = attach(x, hop, z, angle, body.tilt, body.roll, spec.topX, spec.topY, spec.topZ);
    const gun = bikeAim(angle, aim);
    const facing = angleDiff(angle, gun);
    const { tilt, roll } = body;
    body.recoil = recoil;
    body.tilt = tilt * Math.cos(facing) + roll * Math.sin(facing);
    body.roll = roll * Math.cos(facing) - tilt * Math.sin(facing);
    body.steer = 0;
    units.put(spec.top, p.x, p.y, p.z, gun, body);
  },

  flyer(units, e, r, { x, z, aim, flash, alpha, time }) {
    body.flash = flash;
    body.phase = body.stride = body.steer = body.recoil = 0;
    body.tilt = r.leanF;
    body.roll = r.leanS + Math.sin(time * 5 + r.seed * 9) * 0.05;
    body.open = r.open;
    units.put(r.spec.body, x, mix(r.highWas, r.high, alpha) + Math.sin(time * 4 + r.seed * 20) * 1.6, z, aim, body);
  },

  crawler(units, e, r, { x, z, angle, flash, phase, alpha, time }) {
    let y = 0;
    if (e.emerge < 1) {
      units.put('hatch', e.hatchX, 0, e.hatchY, 0, { scale: 0.5, open: clamp(e.emerge * 3, 0, 1) });
      if (e.emerge <= 0.02) return;
      y = -(1 - ease(e.emerge)) * 18;
    } else if (e.minion) { // thrown out of the hatch on the spider's back
      const t = (units.ticks - r.born + alpha) / 22;
      if (t < 1) y = 40 * (1 - t) + Math.sin(t * Math.PI) * 26;
    }
    const lit = e.fuse > 0;
    body.flash = lit && Math.floor(time * 16) % 2 ? 0.7 : flash;
    body.phase = phase * 0.5;
    body.stride = lit ? 0 : 1;
    body.tilt = lit ? Math.sin(time * 70) * 0.06 : 0;
    body.roll = 0;
    body.steer = body.recoil = 0;
    body.open = lit ? 1 : 0.25 + 0.2 * Math.sin(time * 8 + r.seed * 9);
    units.put(r.spec.body, x, y, z, angle, body);
  },
};

// ---------- the end ----------

/** None of them leaves a wreck standing: the bike flips, the drone tumbles, the crawler bursts. */
export function kill(units, e, r, angle) {
  const { spec } = r;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rnd = () => Math.random() - 0.5;
  if (spec.kind === 'bike') {
    const v = clamp(e.pace ?? 2, 0, 3.6) * 0.8;
    units.flyers.add(spec.body, { x: e.x, y: 4, z: e.y, angle: e.angle, vx: Math.cos(e.angle) * v + c * 0.7, vz: Math.sin(e.angle) * v + s * 0.7, vy: 5.4, spinRate: 0.13, rest: 1, roof: 24, hold: 460, heavy: 1, char: 0.9, heat: 1 });
    units.flyers.add(spec.top, { x: e.x, y: 18, z: e.y, angle: e.turretAngle, vx: c * 1.4 + rnd() * 2, vz: s * 1.4 + rnd() * 2, vy: 7.5, spinRate: 0.2, rest: 2, roof: 20, hold: 300, char: 0.8, heat: 0.8 });
  } else if (spec.kind === 'flyer') {
    units.flyers.add(spec.body, { x: e.x, y: r.high, z: e.y, angle: e.turretAngle, vx: (e.vx ?? 0) * 0.5 + c * 1.6, vz: (e.vy ?? 0) * 0.5 + s * 1.6, vy: 2.6, spinRate: 0.26, rest: 1, roof: 12, hold: 150, char: 0.85, heat: 1 });
  } else {
    for (let i = 0; i < 3; i++) {
      units.flyers.add('debris.plate', { x: e.x, y: 8, z: e.y, angle: i * 2, vx: c + rnd() * 5, vz: s + rnd() * 5, vy: 4 + Math.random() * 3, spinRate: 0.35, rest: 1, roof: 1, hold: 90, scale: 0.8, heat: 1, char: 0.6 });
    }
  }
}
