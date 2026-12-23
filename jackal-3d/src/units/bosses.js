// How the bosses move and look: tanks on tracks, the gunship in the air, the spider on eight legs.
// step() runs once per sim step, draw() once per picture, kill() and wreck() when it is over.

import { angleDiff } from '../sim/rng.js';
import { attach } from './attach.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = t => 1 - (1 - t) * (1 - t);

// ---------- what the model does during an attack ----------

const act = { wind: 0, open: 0, nose: 0 };
function acting(wind, open = wind, nose = 0) {
  act.wind = wind;
  act.open = open;
  act.nose = nose;
  return act;
}

/** wind = guns charging up, open = lids and hatches, nose = lean (positive lifts the nose). k = share of the attack that is over. */
const ACTS = {
  charge: (e, a, k) => acting(k, 0.25, -0.07 * k),
  ram: () => acting(0, 0, 0.075),
  stun: () => acting(0, 0, -0.05),
  cross: (e, a) => acting(Math.min(1, a.t / a.warn), 0.6),
  rail: e => acting(e.aimProgress),
  missiles: () => acting(0, 1),
  ring: () => acting(0, 1),
  drop: () => acting(0, 1),
  carpet: () => acting(0, 1),
  // gunship
  strafe: (e, a, k) => acting(k, 0, 0.1 * k),
  gunrun: () => acting(1, 0, -0.2),
  sweep: (e, a) => acting(Math.min(1, a.t / a.warn), 0),
  salvo: () => acting(0, 1, 0.08),
  drones: () => acting(0, 1),
  // spider
  needles: (e, a) => acting(Math.min(1, a.t / a.warn), 0),
  web: (e, a) => acting(Math.min(1, a.t / a.warn), 0),
  leap: (e, a, k) => acting(k, 0, 0.12 * k),
  stomp: (e, a) => (a.t < a.hit ? acting(1, 0, 0.34 * ease(a.t / a.hit)) : acting(0, 0, -0.1)),
  brood: () => acting(0, 1, -0.1),
  // twins
  flame: (e, a) => acting(Math.min(1, a.t / a.warn)),
  firebombs: () => acting(0.6),
  bolts: (e, a) => acting(Math.min(1, a.t / a.warn)),
  link: (e, a) => acting(Math.min(1, a.t / a.warn)),
  linked: () => acting(1),
};

export function step(units, e, r) {
  const a = e.attack;
  const kind = a?.kind;
  r.whirl += angleDiff(r.whirl, kind === 'spiral' ? a.angle : e.turretAngle) * (kind === 'spiral' ? 0.24 : 0.3);
  const want = ACTS[kind]?.(e, a, clamp(a.t / Math.max(1, a.dur), 0, 1)) ?? acting(0);
  r.wind = want.wind;
  r.open += (want.open - r.open) * 0.14;
  r.lean += (want.nose - r.lean) * (kind === 'stomp' ? 0.4 : 0.16);
  r.highWas = r.high;
  BODY[r.spec.paint]?.step(units, e, r, kind);
}

const look = { flash: 0, phase: 0, open: 0, tint: null, tilt: 0, roll: 0, spin: 0, recoil: 0, steer: 0, char: 0, sy: 1 };
const top = { flash: 0, recoil: 0, spin: 0, open: 0, tilt: 0, roll: 0, tint: null, char: 0 };
const STUNNED = [1.16, 1.06, 0.86];
const ANGRY = [1.1, 0.92, 0.88];

/** at = { x, z, body, aim, flash, recoil, rock, phase, alpha, time } */
export function draw(units, e, r, at) {
  const { time } = at;
  const kind = e.attack?.kind;
  const shiver = kind === 'phase' ? 2 : r.wind * (r.spec.paint === 'tank' ? 1.5 : 0.7);
  at.x += Math.sin(time * 83) * shiver;
  at.z += Math.cos(time * 71) * shiver;
  at.stunned = kind === 'stun' ? 1 : 0;
  look.flash = Math.max(at.flash, kind === 'phase' ? 0.18 + 0.14 * Math.sin(time * 38) : 0);
  look.phase = at.phase;
  look.open = r.open;
  look.tint = at.stunned ? STUNNED : e.phase === 2 ? ANGRY : null;
  look.spin = time * 2;
  look.steer = clamp(r.turn * 9, -0.4, 0.4);
  look.char = 0;
  look.sy = 1;
  top.flash = look.flash;
  top.tint = look.tint;
  top.recoil = at.recoil;
  top.char = 0;
  BODY[r.spec.paint].draw(units, e, r, at);
}

function hull(units, r, x, y, z, a) {
  units.put(`${r.spec.family}.hull`, x, y, z, a, look);
  if (r.armor) units.put(`${r.spec.family}.armor`, x, y, z, a, look);
}

const BODY = {
  tank: {
    step() {},
    draw(units, e, r, { x, z, body, aim, recoil, rock, time, stunned }) {
      const facing = angleDiff(body, aim);
      look.tilt = r.lean + r.sway * 0.5 + rock * 0.03 * Math.cos(facing) + stunned * Math.sin(time * 9) * 0.015;
      look.roll = rock * 0.03 * Math.sin(facing) + stunned * Math.sin(time * 6.3) * 0.012;
      hull(units, r, x, 0, z, body);
      top.spin = time * 2;
      top.open = Math.max(r.wind, r.open * 0.5);
      top.tilt = rock * 0.035 - stunned * 0.06;
      top.roll = 0;
      units.put(r.spec.turret, x, rock, z, (e.attack?.kind === 'spiral' ? r.whirl : aim) + stunned * Math.sin(time * 5) * 0.25, top);
    },
  },

  // ---------- the gunship: leans into its flight, sinks when it is stunned ----------

  gunship: {
    step(units, e, r, kind) {
      const c = Math.cos(e.angle);
      const s = Math.sin(e.angle);
      const vx = e.x - r.x;
      const vz = e.y - r.y;
      const jumped = Math.abs(vx) + Math.abs(vz) > 40;
      const ahead = jumped ? 0 : vx * c + vz * s;
      const aside = jumped ? 0 : vz * c - vx * s;
      r.leanF += (clamp(-ahead * 0.055, -0.3, 0.2) - r.leanF) * 0.09;
      r.leanS += (clamp(aside * 0.1, -0.38, 0.38) - r.leanS) * 0.09;
      const bob = Math.sin(units.ticks * 0.04) * 2.5;
      const want = r.spec.hover + bob + (kind === 'stun' ? -13 : kind === 'gunrun' ? -6 : kind === 'strafe' ? 8 : kind === 'enter' ? 26 * (1 - e.attack.t / e.attack.dur) : 0);
      r.high += (want - r.high) * 0.12;
      const firing = kind === 'gunrun' || (kind === 'sweep' && e.attack.t > e.attack.warn);
      r.spin += r.spinV += ((firing ? 0.8 : 0) - r.spinV) * 0.12;
      if (kind === 'gunrun' && units.ticks % 4 === 0) {
        r.kick = 0.8;
        r.barrel++;
      }
    },
    draw(units, e, r, { x, z, body, aim, rock, alpha, time, stunned }) {
      const y = mix(r.highWas, r.high, alpha);
      const tilt = look.tilt = r.leanF + r.lean + rock * 0.02 + stunned * Math.sin(time * 7) * 0.05;
      const roll = look.roll = r.leanS + stunned * Math.sin(time * 5.1) * 0.12;
      hull(units, r, x, y, z, body);
      gunshipRotors(units, x, y, z, body, tilt, roll, time);
      const p = attach(x, y, z, body, tilt, roll, ...r.spec.pivot);
      const facing = angleDiff(body, aim);
      top.spin = r.spin;
      top.open = r.wind;
      top.tilt = tilt * Math.cos(facing) + roll * Math.sin(facing);
      top.roll = roll * Math.cos(facing) - tilt * Math.sin(facing);
      units.put(r.spec.turret, p.x, p.y, p.z, aim, top);
    },
  },

  // ---------- the spider: every foot stays where it stands until the body has moved on ----------

  spider: {
    step(units, e, r, kind) {
      const a = e.attack;
      const crouch = kind === 'leap' ? -13 * ease(a.t / a.dur) : kind === 'stun' ? -9 : kind === 'brood' ? -6 : 0;
      const walk = Math.min(1, Math.hypot(e.x - r.x, e.y - r.y) / 1.5);
      const want = r.spec.hover + crouch + Math.sin(units.ticks * 0.42) * 1.3 * walk + Math.sin(units.ticks * 0.05) * 0.8;
      r.high = e.lift > 0 ? r.spec.hover + e.lift * 150 : r.air ? r.spec.hover - 13 : r.high + (want - r.high) * 0.2; // lands deep in its springs
      r.air = e.lift > 0;
      stepLegs(units, e, r);
    },
    draw(units, e, r, { x, z, body, aim, rock, alpha, time, stunned }) {
      const y = mix(r.highWas, r.high, alpha);
      const facing = angleDiff(body, aim);
      const tilt = look.tilt = r.lean + r.sway * 0.4 + rock * 0.03 * Math.cos(facing) + (e.lift > 0 ? 0.25 * Math.cos(Math.PI * (e.attack?.t ?? 0) / 32) : 0);
      const roll = look.roll = rock * 0.03 * Math.sin(facing) + stunned * Math.sin(time * 6.3) * 0.05;
      hull(units, r, x, y, z, body);
      r.legs ??= makeLegs(e);
      drawLegs(units, r, x, y, z, body, tilt, roll, alpha, 1);
      const p = attach(x, y, z, body, tilt, roll, ...r.spec.pivot);
      top.spin = 0;
      top.open = Math.max(r.wind, 0.15 + 0.15 * Math.sin(time * 3));
      top.tilt = tilt * Math.cos(facing) - stunned * 0.12;
      top.roll = -tilt * Math.sin(facing);
      units.put(r.spec.turret, p.x, p.y, p.z, aim + stunned * Math.sin(time * 5) * 0.3, top);
    },
  },
};

const bare = { tilt: 0, roll: 0, spin: 0, char: 0, flash: 0 };

function gunshipRotors(units, x, y, z, a, tilt, roll, spin, char = 0) {
  let p = attach(x, y, z, a, tilt, roll, 0, 40, 0);
  bare.tilt = tilt;
  bare.roll = roll;
  bare.spin = 0;
  bare.char = char;
  if (!char) units.put('boss4.rotor', p.x, p.y, p.z, a, bare); // a dying one throws it off
  p = attach(x, y, z, a, tilt, roll, -88, 28, 5);
  bare.roll = roll - Math.PI / 2;
  units.put('boss4.tail', p.x, p.y, p.z, a, bare);
}

// ---------- legs ----------

const HIP_Y = 14;
const HIP_Z = 24;
const THIGH = 46;
const SHIN = 62;
const REACH = 72;
/** Front to rear: hip x, resting direction of the leg. */
const LEGS = [[27, 0.73], [9, 1.26], [-9, 1.82], [-27, 2.34]];
const STEP_FAR = 19; // a foot this far from its place takes a step
const STEP_TIME = 7;

function makeLegs(e) {
  const c = Math.cos(e.angle);
  const s = Math.sin(e.angle);
  return Array.from({ length: 8 }, (_, i) => {
    const side = i < 4 ? 1 : -1;
    const [hx, dir] = LEGS[i % 4];
    const leg = { side, hx, lx: hx + Math.cos(dir) * REACH, lz: side * (HIP_Z + Math.sin(dir) * REACH), set: (i + (i < 4 ? 0 : 1)) % 2, front: i % 4 === 0, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, fx: 0, fz: 0, t: 1, air: false };
    leg.x = leg.px = e.x + c * leg.lx - s * leg.lz;
    leg.z = leg.pz = e.y + s * leg.lx + c * leg.lz;
    return leg;
  });
}

function stepLegs(units, e, r) {
  const legs = (r.legs ??= makeLegs(e));
  const c = Math.cos(e.angle);
  const s = Math.sin(e.angle);
  const vx = e.x - r.x;
  const vz = e.y - r.y;
  const lead = Math.hypot(vx, vz) > 20 ? 0 : STEP_TIME * 0.9;
  const rear = e.attack?.kind === 'stomp' && e.attack.t < e.attack.hit ? ease(e.attack.t / e.attack.hit) : 0;
  const busy = [false, false];
  for (const g of legs) if (g.t < 1) busy[g.set] = true;
  for (const g of legs) {
    g.px = g.x;
    g.py = g.y;
    g.pz = g.z;
    const tuck = e.lift > 0 ? 0.72 : 1;
    const hx = e.x + (c * g.lx - s * g.lz) * tuck + vx * lead;
    const hz = e.y + (s * g.lx + c * g.lz) * tuck + vz * lead;
    if (e.lift > 0) { // hangs under the body
      g.x += (hx - g.x) * 0.5;
      g.z += (hz - g.z) * 0.5;
      g.y = Math.max(0, r.high - r.spec.hover - 6);
      g.t = 1;
      g.air = true;
      continue;
    }
    const d = Math.hypot(hx - g.x, hz - g.z);
    if (g.air || d > 120) {
      g.air = false;
      g.x = hx;
      g.z = hz;
      g.y = 0;
      g.t = 1;
      continue;
    }
    if (g.front && rear) {
      g.x += (hx + c * 12 - g.x) * 0.3;
      g.z += (hz + s * 12 - g.z) * 0.3;
      g.y = 44 * rear;
      g.t = 1;
      continue;
    }
    if (g.y > 20 && g.t >= 1) { // the raised front legs come down
      g.y = 0;
      units.fx?.dust.footfall(g.x, g.z, 1.6);
      continue;
    }
    if (g.t < 1) {
      g.t += 1 / STEP_TIME;
      const k = Math.min(1, g.t);
      const w = k * k * (3 - 2 * k);
      g.x = mix(g.fx, hx, w);
      g.z = mix(g.fz, hz, w);
      g.y = Math.sin(k * Math.PI) * 16;
      if (k >= 1) {
        g.y = 0;
        units.fx?.dust.footfall(g.x, g.z, 1);
      }
    } else if (d > STEP_FAR && !busy[1 - g.set]) {
      busy[g.set] = true;
      g.fx = g.x;
      g.fz = g.z;
      g.t = 0;
    }
  }
}

const limb = { tilt: 0, flash: 0, tint: null, char: 0 };

/** down 1 = feet where they are, 0 = every foot on the ground (it fell out of the air). */
function drawLegs(units, r, x, y, z, a, tilt, roll, alpha, down) {
  if (!r.legs) return;
  limb.flash = look.flash;
  limb.tint = look.tint;
  limb.char = look.char;
  for (const g of r.legs) {
    const hip = attach(x, y, z, a, tilt, roll, g.hx, HIP_Y, g.side * HIP_Z);
    const { x: hx, y: hy, z: hz } = hip;
    const fy = mix(g.py, g.y, alpha) * down;
    const dx = mix(g.px, g.x, alpha) - hx;
    const dz = mix(g.pz, g.z, alpha) - hz;
    const flat = Math.hypot(dx, dz);
    const high = hy - fy;
    const d = clamp(Math.hypot(flat, high), SHIN - THIGH + 2, THIGH + SHIN - 1);
    const way = Math.atan2(dz, dx);
    limb.tilt = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1)) - Math.atan2(high, flat);
    const kneeOut = THIGH * Math.cos(limb.tilt);
    const kneeY = hy + THIGH * Math.sin(limb.tilt);
    units.put('boss5.thigh', hx, hy, hz, way, limb);
    limb.tilt = Math.atan2(fy - kneeY, flat - kneeOut);
    units.put('boss5.shin', hx + Math.cos(way) * kneeOut, kneeY, hz + Math.sin(way) * kneeOut, way, limb);
  }
}

// ---------- the end ----------

export function kill(units, e, r) {
  units.shedArmor(e, r);
  r.death.from = r.high;
  const [px, , pz] = r.spec.pivot;
  const c = Math.cos(e.angle);
  const s = Math.sin(e.angle);
  units.flyers.add(r.spec.turret, {
    x: e.x + c * px - s * pz, y: 8 + r.high, z: e.y + s * px + c * pz, angle: e.turretAngle, vx: 0.8, vz: 0.5, vy: 6.2, spinRate: 0.045, rest: r.spec.turretRest, roof: r.spec.roof, hold: 0, char: 1, heat: 1,
  });
  if (r.spec.paint === 'gunship') units.flyers.add('boss4.rotor', { x: e.x, y: r.high + 40, z: e.y, angle: 0.4, vx: -2.4, vz: 1.1, vy: 7, spinRate: 0.09, rest: 2, roof: 5, hold: 0, char: 0.7, heat: 0.6 });
}

const FALL = 40; // steps until a shot down gunship lies on the ground

export function wreck(units, e, r, x, z, age, heat) {
  const { from } = r.death;
  look.char = Math.min(1, age / 30);
  look.flash = heat;
  look.tint = null;
  look.open = r.spec.paint === 'spider' ? 1 : 0;
  look.phase = look.recoil = look.steer = look.spin = 0;
  look.tilt = 0;
  look.sy = 1;
  look.roll = Math.min(1, age / 50) * 0.05;
  let y = 0;
  let a = r.a;
  if (r.spec.paint === 'gunship') {
    const k = Math.min(1, age / FALL);
    y = mix(from, -5, k * k);
    a += 0.9 * ease(k);
    look.tilt = -0.16 * Math.sin(k * Math.PI) - 0.05 * k;
    look.roll = 0.13 * k;
    gunshipRotors(units, x, y, z, a, look.tilt, look.roll, 0, look.char || 0.01);
  } else if (r.spec.paint === 'spider') {
    const k = Math.min(1, age / 26);
    y = mix(from, 3, k * k);
    look.roll = 0.09 * k;
    drawLegs(units, r, x, y, z, a, look.tilt, look.roll, 1, 1 - k);
  }
  units.put(`${r.spec.family}.hull`, x, y, z, a, look);
}
