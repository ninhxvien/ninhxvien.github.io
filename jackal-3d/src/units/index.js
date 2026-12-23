// Draws every solid thing in the sim (vehicles, soldiers, guns, buildings, props, wreckage) and
// animates it: suspension, recoil, tracks, running, dying. Reads the world, never writes to it.
// Shots, explosions and ground markers live in src/fx/.

import { Track } from '../app/pace.js';
import { angleDiff } from '../sim/rng.js';
import { S } from '../sprites.js';
import * as Bosses from './bosses.js';
import * as Elites from './elites.js';
import { Flyers } from './flyers.js';
import { Hoards } from './hoards.js';
import { Parts } from './parts.js';
import { airHeight, ELITE, Raids } from './raids.js';
import { rackMouth, rigOf, SIDE_GUNS } from './rigs.js';
import { modelsOf, RING_X, specOf, VEHICLE, WRECK_COOL } from './specs.js';

const TAU = Math.PI * 2;
const RED = [1, 0.2, 0.18];
const ORANGE = [1, 0.55, 0.16];
const HIT_FLASH = { soldier: 0.42, vehicle: 0.42, fort: 0.36, dome: 0.32, tower: 0.32, building: 0.22, boss: 0.22, prop: 0.42, bike: 0.42, flyer: 0.42, crawler: 0.42 }; // added light
const PLAYER_KEYS = ['x', 'y', 'bodyAngle', 'turretAngle'];
const HELI_KEYS = ['x', 'y', 'alt', 'rotorAngle'];
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = t => 1 - (1 - t) * (1 - t);

/** Damped spring for one value; `hit` kicks it. */
class Spring {
  constructor(stiff, damp) {
    this.stiff = stiff;
    this.damp = damp;
    this.reset();
  }

  reset() {
    this.x = 0;
    this.v = 0;
    this.was = 0;
  }

  step(goal = 0) {
    this.was = this.x;
    this.v = (this.v + (goal - this.x) * this.stiff) * this.damp;
    this.x += this.v;
  }

  at(alpha) {
    return this.was + (this.x - this.was) * alpha;
  }
}

// put() copies everything at once, so the units of a crowd can share one options object.
const POSE = { flash: 0, recoil: 0, tilt: 0, roll: 0, phase: 0, stride: 0, open: 0, sy: 1, scale: 1, sx: 1, tint: null };
function pose(flash, recoil, tilt, roll, elite = false) {
  POSE.flash = flash;
  POSE.recoil = recoil;
  POSE.tilt = tilt;
  POSE.roll = roll;
  POSE.phase = POSE.stride = POSE.open = 0;
  POSE.scale = POSE.sx = POSE.sy = elite ? ELITE.scale : 1;
  POSE.tint = elite ? ELITE.tint : null;
  return POSE;
}

export class Units {
  /** game.js sets fx and sprites once they exist. */
  constructor(scene, { lights }) {
    this.lights = lights;
    this.sprites = null; // life bars go into the effect layer's quads
    this.fx = null;
    this.parts = new Parts(scene);
    this.rig = {}; // the player's loadout and the names of its two meshes, see rigFor()
    this.flyers = new Flyers(this.parts, (f, speed) => this.fx?.landed?.(f, speed));
    this.raids = new Raids(this);
    this.hoards = new Hoards(this);
    this.pitch = new Spring(0.05, 0.77); // about 2 Hz with one soft overshoot: a heavy car on soft springs
    this.roll = new Spring(0.05, 0.77);
    this.heave = new Spring(0.1, 0.76);
    this.stretch = new Spring(0.14, 0.7);
    this.view = { x0: 0, x1: 0, z0: 0, z1: 0 };
    this.sees = (x, z, pad = 90) => x > this.view.x0 - pad && x < this.view.x1 + pad && z > this.view.z0 - pad && z < this.view.z1 + pad + 60;
  }

  reset(world) {
    this.world = world;
    this.rec = [];
    this.track = new Track();
    this.flyers.clear();
    this.raids.reset();
    this.hoards.reset();
    this.runners = [];
    for (const s of [this.pitch, this.roll, this.heave, this.stretch]) s.reset();
    this.rackTurn = 0; // which rocket rack fires next
    this.hero = { phase: 0, was: 0, steer: 0, speed: 0, spin: 0, spinV: 0, kick: 0, charge: 0, barrel: 0, turn: 0, lastBody: world.player.bodyAngle, diedAt: -1 };
    this.ticks = 0; // own clock: wrecks keep burning after the sim has stopped
    this.before(world);
    this.after(world);
  }

  /** View state of enemy i. */
  record(world, i) {
    let r = this.rec[i];
    if (!r) {
      const e = world.enemies[i];
      const spec = specOf(e);
      const high = e.air > 0 ? airHeight(e) : spec.hover ? (e.minion ? 60 : spec.hover) : 0; // drones start from the gunship's back
      r = {
        spec, x: e.x, y: e.y, a: e.angle, t: e.turretAngle, phase: 0, was: 0, stride: 0, away: 0, kick: 0, kickWas: 0, rock: 0, rockWas: 0, jx: 0, jz: 0, flash: 0, barrel: 0, seed: (i * 0.618) % 1, death: null, armor: true,
        open: 0, run: 0, sway: 0, lean: 0, leanF: 0, leanS: 0, turn: 0, high, highWas: high, air: false, wind: 0, spin: 0, spinV: 0, whirl: e.turretAngle, legs: null, born: this.ticks, slam: 0,
      };
      this.rec[i] = r;
    }
    return r;
  }

  // ---------- once per sim step ----------

  before(world) {
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      const r = this.record(world, i);
      r.x = e.x;
      r.y = e.y;
      r.a = e.angle;
      r.t = e.turretAngle;
    }
    this.track.before(world.player, PLAYER_KEYS);
    this.track.before(world.helicopter, HELI_KEYS);
    for (const p of world.prisoners) this.track.before(p);
    for (const p of world.pickups) this.track.before(p);
  }

  after(world) {
    this.ticks++;
    this.track.after(world.player, PLAYER_KEYS);
    const heli = world.helicopter.state;
    if (heli !== this.heliWas && this.heliWas === 'idle') this.track.before(world.helicopter, HELI_KEYS); // comes from far away, not from its last spot
    this.heliWas = heli;
    this.track.after(world.helicopter, HELI_KEYS);
    for (const p of world.prisoners) this.track.after(p);
    for (const p of world.pickups) this.track.after(p);
    this.stepHero(world);
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      const r = this.record(world, i);
      if (e.gone) continue; // it has left the map: no wreck
      if (e.dead && !r.death) this.die(e, r, { angle: e.turretAngle + Math.PI, cause: 'bullet' }); // safety net, 'kill' normally comes first
      if (!this.sees(e.x, e.y, 260)) continue;
      r.kickWas = r.kick;
      r.kick *= 0.8;
      r.rockWas = r.rock;
      r.rock *= 0.84;
      r.jx *= 0.8;
      r.jz *= 0.8;
      r.flash = e.hitFlash > 0 ? 1 : r.flash * 0.62;
      r.was = r.phase;
      if (e.dead) {
        if (r.death?.from > 0 && this.raids.fallen(r, this.ticks - r.death.at) <= 0) this.crash(e, r);
        continue;
      }
      const run = Math.min(12, Math.hypot(e.x - r.x, e.y - r.y)); // a boss is moved to its gate in one step
      const ahead = Math.cos(e.angle) * (e.x - r.x) + Math.sin(e.angle) * (e.y - r.y) >= 0 ? 1 : -1;
      if (r.spec.kind === 'soldier') {
        const walking = e.moving && run > 0.08;
        r.phase += walking ? clamp(run * 0.24, 0.12, 0.42) : 0; // feet keep pace with the ground
        r.stride += ((walking ? 1 : 0) - r.stride) * 0.2;
        r.away += ((Elites.turnsAway(e) ? 1 : 0) - r.away) * 0.25;
      } else {
        r.phase += run * ahead;
        r.sway += (clamp((run * ahead - r.run) * 0.35, -0.08, 0.08) - r.sway) * 0.16; // squats when it pulls away, dips when it brakes
        r.run = run * ahead;
      }
      r.highWas = r.high;
      if (e.airMax) r.high = airHeight(e);
      r.slam *= 0.86;
      if (e.isBoss) {
        r.turn += (angleDiff(r.a, e.angle) - r.turn) * 0.2;
        Bosses.step(this, e, r);
      } else Elites.STEP[r.spec.kind]?.(this, e, r);
    }
    this.flyers.step();
    this.raids.step();
    for (let i = this.runners.length - 1; i >= 0; i--) if (++this.runners[i].t > this.runners[i].dur) this.runners.splice(i, 1);
  }

  /** The player's two meshes; put together again only when the loadout changed (a gun picked up on the way). */
  rigFor(p) {
    const r = this.rig;
    if (r.vehicle !== p.vehicle || r.mainGun !== p.mainGun || r.hullLv !== p.hullLv || r.gunLv !== p.gunLv || r.heavyLv !== p.heavyLv) {
      const { vehicle, mainGun, hullLv, gunLv, heavyLv } = p;
      this.rig = { vehicle, mainGun, hullLv, gunLv, heavyLv, ...rigOf(p) };
    }
    return this.rig;
  }

  stepHero(world) {
    const p = world.player;
    const h = this.hero;
    const spec = VEHICLE[p.vehicle] ?? VEHICLE.jeep;
    const speed = Math.hypot(p.vx, p.vy) * (p.reversing ? -1 : 1);
    const turn = angleDiff(h.lastBody, p.bodyAngle);
    h.lastBody = p.bodyAngle;
    this.pitch.step(clamp((speed - h.speed) * 0.5, -0.16, 0.2) * spec.sway);
    this.roll.step(clamp(-turn * speed * 0.5, -0.17, 0.17) * spec.sway);
    this.stretch.step(p.dashTimer > 0 ? 0.13 : 0);
    this.heave.step(Math.abs(speed) > 0.6 ? Math.sin(this.ticks * 0.52) * 0.25 + Math.sin(this.ticks * 0.22) * 0.3 : 0);
    h.speed = speed;
    h.was = h.phase;
    h.phase += speed;
    h.turn += (clamp(turn * 5, -0.55, 0.55) - h.turn) * 0.3;
    h.kick *= 0.74;
    h.spinV += ((p.fireCd > 0 && p.mainGun === 'gatling' && p.targetId ? 0.9 : 0) - h.spinV) * 0.06;
    h.spin = (h.spin + h.spinV) % TAU;
    h.charge += ((p.mainGun === 'plasma' ? 1 - clamp(p.fireCd / 12, 0, 1) : 0) - h.charge) * 0.4;
    if (p.dead && h.diedAt < 0) this.heroDies(p, spec);
    else if (!p.dead) h.diedAt = -1;
  }

  /** The jeep is thrown up, its gun flies off. Revived, it is whole again. */
  heroDies(p, spec) {
    this.hero.diedAt = this.ticks;
    this.heave.v = 9;
    this.roll.v = Math.random() < 0.5 ? 0.09 : -0.09;
    this.flyers.add(this.rigFor(p).gun, {
      x: p.x, y: spec.ring, z: p.y, angle: p.turretAngle, vx: Math.random() * 3 - 1.5, vz: Math.random() * 2 + 0.6, vy: 7, spinRate: 0.16, rest: 4, roof: 10, hold: 420, char: 0.8, heat: 0.8,
    });
    if (spec.gunner) this.flyers.add('gunner', { x: p.x, y: spec.ring + 6, z: p.y, vx: -2.2, vz: 1.4, vy: 6.5, spinRate: 0.2, lie: 'side', rest: 5, hold: 420, char: 0.4 });
  }

  // ---------- events ----------

  hear(e, world) {
    switch (e.type) {
      case 'muzzle': {
        const h = this.hero;
        h.kick = e.gun === 'cannon' ? 1.5 : e.gun === 'flamer' ? 0.25 : 1;
        h.barrel++;
        const side = Math.cos(angleDiff(world.player.bodyAngle, e.angle));
        const cross = Math.sin(angleDiff(world.player.bodyAngle, e.angle));
        const push = { cannon: 0.034, plasma: 0.02, flamer: 0 }[e.gun] ?? 0.008;
        this.pitch.v += push * side;
        this.roll.v += push * cross;
        break;
      }
      case 'heavyFire':
        this.pitch.v += 0.045;
        this.heave.v -= 0.5;
        break;
      case 'playerHit': { // rock away from the shot
        const from = angleDiff(world.player.bodyAngle, e.angle ?? Math.random() * TAU);
        this.roll.v += Math.sin(from) * 0.05;
        this.pitch.v -= Math.cos(from) * 0.034;
        this.heave.v += 0.9;
        break;
      }
      case 'dash': {
        const side = angleDiff(world.player.bodyAngle, e.angle);
        this.pitch.v += 0.05 * Math.cos(side);
        this.roll.v -= 0.05 * Math.sin(side);
        this.heave.v += 0.8;
        break;
      }
      case 'crush': // the wheels ride over it
        this.heave.v += 1.1;
        this.pitch.v += 0.02;
        break;
      case 'shieldBlock': {
        const r = e.enemy && this.recOf(world, e.enemy);
        if (r) {
          r.kick = 0.8;
          r.jx = clamp(r.jx + Math.cos(e.angle) * 2.4, -5, 5);
          r.jz = clamp(r.jz + Math.sin(e.angle) * 2.4, -5, 5);
        }
        break;
      }
      case 'stun': {
        const r = e.boss && this.recOf(world, e.boss);
        if (r) r.rock = 2.2;
        break;
      }
      case 'enemyMuzzle': {
        const r = e.enemy && this.recOf(world, e.enemy);
        if (r) {
          r.kick = 1;
          r.rock = e.big ? 1 : 0.5;
          r.barrel++;
        }
        break;
      }
      case 'hitSpark': {
        const r = e.enemy && this.recOf(world, e.enemy);
        if (r && e.angle !== undefined) {
          const light = r.spec.kind === 'soldier' ? 3.4 : r.spec.kind === 'prop' ? 1.6 : r.spec.kind === 'vehicle' ? 1 : 0.6;
          r.jx = clamp(r.jx + Math.cos(e.angle) * light, -5, 5);
          r.jz = clamp(r.jz + Math.sin(e.angle) * light, -5, 5);
        }
        break;
      }
      case 'explosion':
        this.jolt(world, e);
        break;
      case 'kill': {
        const r = this.recOf(world, e.enemy);
        if (r && !r.death) this.die(e.enemy, r, e);
        break;
      }
      case 'touchdown': {
        const r = this.recOf(world, e.enemy);
        if (r) {
          r.high = r.highWas = 0;
          r.slam = 1;
          r.kick = e.heavy ? 0.8 : 0;
        }
        this.raids.letGo(e.enemy, 0);
        break;
      }
      case 'secret':
        this.hoards.place(world.secrets[e.index], world.player);
        break;
      case 'bossPhase':
        this.shedArmor(e.boss, this.recOf(world, e.boss));
        break;
      case 'rescue':
        this.runners.push({ kind: 'in', x: e.prisoner.x, z: e.prisoner.y, gold: e.prisoner.gold, t: 0, dur: 16 });
        break;
      case 'extract':
        this.runners.push({ kind: 'out', x: world.player.x, z: world.player.y, tx: e.x, tz: e.y, t: 0, dur: 30 });
        break;
      default:
    }
  }

  recOf(world, enemy) {
    const i = world.enemies.indexOf(enemy);
    return i < 0 ? null : this.record(world, i);
  }

  /** Blast wave: everything nearby hops and rocks. */
  jolt(world, e) {
    const reach = (e.r ?? e.size * 0.7) * 2.4;
    const p = world.player;
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (d < reach) {
      const k = 1 - d / reach;
      this.heave.v += 1.8 * k;
      this.roll.v += Math.sin(angleDiff(p.bodyAngle, Math.atan2(p.y - e.y, p.x - e.x))) * 0.07 * k;
      this.pitch.v += Math.cos(angleDiff(p.bodyAngle, Math.atan2(p.y - e.y, p.x - e.x))) * -0.06 * k;
    }
    for (let i = 0; i < world.enemies.length; i++) {
      const o = world.enemies[i];
      if (o.dead || !this.sees(o.x, o.y)) continue;
      const q = Math.hypot(o.x - e.x, o.y - e.y);
      if (q > reach || q < 1) continue;
      const r = this.record(world, i);
      const k = (1 - q / reach) * (r.spec.kind === 'soldier' || r.spec.kind === 'prop' ? 5 : 2.4);
      r.jx += ((o.x - e.x) / q) * k;
      r.jz += ((o.y - e.y) / q) * k;
    }
  }

  // ---------- dying ----------

  die(e, r, { angle = 0, cause = 'bullet' }) {
    r.death = { at: this.ticks, angle, cause, flew: false, from: 0 };
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const high = e.air > 0 ? r.high : 0;
    if (high) this.raids.letGo(e, high, { vx: c * 1.6, vz: s * 1.6 });
    const { kind } = r.spec;
    if (kind === 'soldier' || r.spec.rider) {
      const model = r.spec.rider ?? r.spec.model;
      const y = r.spec.riderY ?? 2 + high;
      const thrown = high > 0 || cause === 'blast' || cause === 'crush' || cause === 'dash' || cause === 'fuse' || y > 20;
      if (thrown) {
        const force = cause === 'blast' ? 1.25 : 1;
        r.death.flew = true;
        this.flyers.add(model, {
          x: e.x, y: y + 6, z: e.y, angle: e.turretAngle, vx: c * (2 + Math.random() * 1.6) * force, vz: s * (2 + Math.random() * 1.6) * force, vy: high ? 1.5 : (4 + Math.random() * 2.2) * force, scale: e.elite ? ELITE.scale : 1,
          spinRate: 0.17 + Math.random() * 0.1, lie: 'side', rest: 5, hold: 130, char: cause === 'blast' ? 0.45 : 0, heat: cause === 'blast' ? 0.5 : 0,
        });
      }
    } else if (kind === 'vehicle' || kind === 'fort') {
      this.throwTop(e, r, c, s, high);
      r.death.from = high;
    } else if (kind === 'boss') {
      Bosses.kill(this, e, r);
    } else if (Elites.DRAW[kind]) {
      r.death.flew = true;
      Elites.kill(this, e, r, angle);
    }
  }

  /** A tank that was shot under its parachute hits the ground. */
  crash(e, r) {
    r.death.from = 0;
    r.death.landed = this.ticks;
    this.fx?.raids?.crash(e.x, e.y);
  }

  throwTop(e, r, c, s, high = 0) {
    const { spec } = r;
    if (e.type === 'hidden_turret' && e.emerge < 0.4) return;
    const x = e.x + (spec.topX ? Math.cos(e.angle) * spec.topX : 0);
    const z = e.y + (spec.topX ? Math.sin(e.angle) * spec.topX : 0);
    const away = 0.5 + Math.random() * 1.1;
    this.flyers.add(spec.top, {
      x, y: 6 + high, z, angle: e.turretAngle, vx: c * away + (Math.random() - 0.5), vz: s * away + (Math.random() - 0.5), vy: 5.6 + Math.random() * 1.6, scale: e.elite ? ELITE.scale : 1,
      spinRate: 0.1 + Math.random() * 0.06, rest: -13, roof: spec.roof, hold: 0, heavy: 1, char: 1, heat: 1,
    });
  }

  shedArmor(e, r) {
    if (!r?.armor) return;
    r.armor = false;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + Math.random() * 0.5;
      this.flyers.add('debris.plate', {
        x: e.x + Math.cos(a) * 34, y: r.high + 30 + Math.random() * 16, z: e.y + Math.sin(a) * 34, angle: a, vx: Math.cos(a) * (2 + Math.random() * 2), vz: Math.sin(a) * (2 + Math.random() * 2),
        vy: 5 + Math.random() * 3, spinRate: 0.3, rest: 2, roof: 2, hold: 260, scale: 1.7 + Math.random(), heat: 1, char: 0.5,
      });
    }
  }

  // ---------- muzzle positions for the effects ----------

  /**
   * World position of a barrel tip. who: 'gun' | 'heavy' | 'side' (autocannon) | 'rack' (rocket rack) |
   * an enemy object. Multi-barrel guns alternate
   * unless an index is given. angle overrides the heading (heavy weapons, all-round towers).
   */
  tip(world, who, { index = null, angle = null } = {}) {
    if (typeof who === 'string') {
      const p = world.player;
      const ring = VEHICLE[p.vehicle]?.ring ?? 19;
      const cb = Math.cos(p.bodyAngle);
      const sb = Math.sin(p.bodyAngle);
      const cx = p.x + RING_X * cb;
      const cz = p.y + RING_X * sb;
      if (who === 'heavy') {
        const a = angle ?? p.driveAngle;
        return { x: p.x + Math.cos(a) * 20, y: ring - 2, z: p.y + Math.sin(a) * 20, a };
      }
      if (who === 'rack') {
        const [fx, y, fz] = rackMouth(p, index ?? this.rackTurn);
        return { x: p.x + fx * cb - fz * sb, y, z: p.y + fx * sb + fz * cb, a: angle ?? p.bodyAngle };
      }
      if (who === 'side') return this.along(cx, cz, ring + SIDE_GUNS.y, angle ?? p.turretAngle, SIDE_GUNS, index ?? 0);
      const t = this.parts.tip(`gun.${p.mainGun}`);
      return this.along(cx, cz, ring + t.y, angle ?? p.turretAngle, t, index ?? this.hero.barrel);
    }
    const r = this.recOf(world, who);
    const spec = r?.spec ?? specOf(who);
    const barrel = index ?? r?.barrel ?? 0;
    const big = who.elite ? ELITE.scale : 1;
    const a = angle ?? (spec.kind === 'soldier' || spec.rider || who.aimProgress === 0 ? who.turretAngle : Math.atan2(who.aimY - who.y, who.aimX - who.x));
    if (spec.rider) {
      const t = this.parts.tip(spec.rider);
      return this.along(who.x, who.y, spec.riderY + t.y, a, t, 0);
    }
    if (spec.kind === 'dome') return { x: who.x + Math.cos(a) * 40, y: 22, z: who.y + Math.sin(a) * 40, a };
    if (spec.kind === 'boss') {
      const [px, py, pz] = spec.pivot;
      const at = this.point(world, who, px, py, pz);
      const t = this.parts.tip(spec.turret);
      return this.along(at.x, at.z, at.y + t.y, a, t, barrel);
    }
    const name = spec.kind === 'soldier' ? spec.model : spec.top;
    if (!name) return { x: who.x, y: 18, z: who.y, a };
    const t = this.parts.tip(name);
    if (spec.kind === 'bike') {
      const at = this.point(world, who, spec.topX, spec.topY, spec.topZ);
      return { ...this.along(at.x, at.z, at.y + t.y, Elites.bikeAim(who.angle, a), t, barrel), a };
    }
    const dx = spec.topX ? Math.cos(who.angle) * spec.topX : 0;
    const dz = spec.topX ? Math.sin(who.angle) * spec.topX : 0;
    return this.along(who.x + dx * big, who.y + dz * big, t.y * big, a, t, barrel, big);
  }

  /** How high above the ground a unit's hull is right now. */
  heightOf(who) {
    return this.recOf(this.world, who)?.high ?? 0;
  }

  /** World position of a point on a unit's hull: forward, up, right. */
  point(world, who, along, up, right) {
    const c = Math.cos(who.angle);
    const s = Math.sin(who.angle);
    return { x: who.x + c * along - s * right, y: (this.recOf(world, who)?.high ?? 0) + up, z: who.y + s * along + c * right };
  }

  along(x, z, y, a, t, barrel, scale = 1) {
    const side = t.z[Math.abs(barrel) % t.z.length] * scale;
    const ahead = t.x * scale;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: x + c * ahead - s * side, y, z: z + s * ahead + c * side, a };
  }

  // ---------- drawing ----------

  /** One copy of every model a stage can show, so buffers are uploaded behind the loading screen. */
  warmUp(world) {
    const { x, y } = world.player;
    const names = new Set(['prisoner', 'debris.plate', 'coin', 'gem', 'medkit', 'supply', 'capsule.gun', 'capsule.heavy', 'capsule.skill', 'heli.body', 'heli.rotor', 'heli.tail', 'drone.gun', 'drone.laser']);
    for (const e of world.enemies) for (const n of modelsOf(specOf(e))) names.add(n);
    for (const a of world.ambushes) for (const n of modelsOf(specOf({ type: a.of }))) names.add(n);
    if (names.has('crawler')) names.add('hatch');
    for (const n of ['plane', 'chute.man', 'chute.big', 'elite.flag', 'chest', 'hatch', 'miner', 'drone.gun']) names.add(n);
    for (const q of world.secrets) if (q.kind !== 'rock') names.add({ net: 'secret.net', mound: 'secret.mound', vault: 'secret.hatch' }[q.kind]);
    for (const w of world.plan.siege?.waves ?? []) {
      for (const u of w.units ?? []) {
        const [type, visual] = u.replace('*', '').split('/');
        for (const n of modelsOf(specOf({ type, visual }))) names.add(n);
      }
    }
    this.parts.begin();
    for (const n of names) this.put(n, x, 0, y, 0, {});
    const rig = this.rigFor(world.player);
    for (const n of [rig.hull, rig.gun]) this.parts.get(n, true).add(x, 0, y, 0, {});
    this.parts.end();
  }

  draw(world, view, alpha, time) {
    this.view = view;
    this.now = time;
    this.parts.begin();
    this.drawProps(world, time);
    this.hoards.draw(world, alpha, time);
    this.raids.draw(world, alpha, time);
    for (let i = 0; i < world.enemies.length; i++) this.drawEnemy(world, i, alpha, time);
    this.drawPeople(world, alpha, time);
    this.drawPlayer(world, alpha, time);
    this.drawHelicopter(world, alpha);
    this.flyers.draw(alpha, this.sees);
    this.parts.end();
  }

  put(name, x, y, z, a, opt) {
    this.parts.get(name).add(x, y, z, a, opt);
  }

  drawEnemy(world, i, alpha, time) {
    const e = world.enemies[i];
    if (e.gone) return;
    const r = this.record(world, i);
    const x = mix(r.x, e.x, alpha) + r.jx * 0.5;
    const z = mix(r.y, e.y, alpha) + r.jz * 0.5;
    if (!this.sees(x, z, e.isBoss ? 160 : 90)) return;
    if (e.dead) return this.drawDead(world, e, r, x, z, time);
    const { spec } = r;
    const body = r.a + angleDiff(r.a, e.angle) * alpha;
    const aim = r.t + angleDiff(r.t, e.turretAngle) * alpha;
    const flash = r.flash > 0.04 ? r.flash * HIT_FLASH[spec.kind] : 0;
    const recoil = mix(r.kickWas, r.kick, alpha);
    const rock = mix(r.rockWas, r.rock, alpha);
    const phase = mix(r.was, r.phase, alpha);
    // Being hit tips a unit away from the shot.
    const lean = (r.jx * Math.cos(body) + r.jz * Math.sin(body)) * -0.03 + r.sway;
    const side = (-r.jx * Math.sin(body) + r.jz * Math.cos(body)) * 0.03;

    if (spec.kind === 'soldier') {
      let y = 0;
      if (e.type === 'tunnel_soldier') {
        this.put('hatch', e.hatchX, 0, e.hatchY, 0, { scale: 0.66, open: clamp(e.emerge * 3, 0, 1) });
        if (e.emerge <= 0.02) return;
        y = -(1 - ease(e.emerge)) * 40;
      } else if (e.minion) { // jumps out of the boss's pod
        const t = (this.ticks - r.born + alpha) / 20;
        if (t < 1) y = 26 * (1 - t) + Math.sin(t * Math.PI) * 18;
      }
      const breath = 1 + Math.sin(time * 3.1 + r.seed * 9) * 0.014 * (1 - r.stride);
      const face = r.away > 0.02 ? aim + angleDiff(aim, body) * r.away : aim;
      const o = pose(flash, recoil, lean + recoil * 0.12, side, e.elite);
      o.sy *= breath * (1 - 0.35 * r.slam);
      o.phase = phase;
      o.stride = r.stride;
      if (e.air > 0) { // legs kick in the fall, dangle under the parachute
        const h = this.raids.hang(e, r, alpha, time);
        y = h.y;
        o.tilt = h.tilt + (1 - h.open) * 0.9;
        o.roll = h.roll;
        o.phase = time * mix(26, 4, h.open);
        o.stride = mix(1.1, 0.35, h.open);
        this.raids.drawChute(e, x, z, h);
        this.put(spec.model, x, y, z, face, o);
        return;
      }
      o.open = e.aimProgress || 0;
      const by = Elites.soldierPose(e, r, o, face, alpha, time);
      this.put(spec.model, x + by.x, y + by.y, z + by.z, face, o);
      if (e.elite) this.raids.drawFlag(e, spec, x + by.x, y + by.y, z + by.z, face, time);
      if (e.build) Elites.drawBuild(this, e, alpha);
    } else if (spec.kind === 'vehicle') {
      const facing = angleDiff(body, aim);
      const tilt = lean + rock * 0.045 * Math.cos(facing);
      const roll = side + rock * 0.045 * Math.sin(facing);
      const o = pose(flash, 0, tilt, roll, e.elite);
      o.phase = phase;
      o.sy *= 1 - 0.3 * r.slam; // deep in its springs
      let y = 0;
      let swing = 0;
      if (e.air > 0) {
        const h = this.raids.hang(e, r, alpha, time);
        ({ y } = h);
        swing = h.roll * 0.6;
        o.tilt = h.tilt * 0.6;
        o.roll = swing;
        this.raids.drawChute(e, x, z, h);
      }
      this.put(spec.body, x, y, z, body, o);
      const out = (spec.topX ?? 0) * o.scale;
      const top = pose(flash, recoil, lean + rock * 0.05, side + swing, e.elite);
      top.sy *= 1 - 0.3 * r.slam;
      this.put(spec.top, x + Math.cos(body) * out, y + rock * 0.5, z + Math.sin(body) * out, aim, top);
      if (e.elite && !y) this.raids.drawFlag(e, spec, x, 0, z, body, time);
    } else if (spec.kind === 'fort') {
      const hidden = e.type === 'hidden_turret';
      const base = pose(hidden ? 0 : flash, 0, 0, 0);
      base.open = hidden ? clamp(e.emerge * 2.5, 0, 1) : 0;
      this.put(spec.body, hidden ? e.hatchX : x, 0, hidden ? e.hatchY : z, 0, base);
      if (hidden && e.emerge <= 0.02) return;
      const top = pose(flash, recoil, lean + rock * 0.04, side);
      top.sy = 1 - r.flash * 0.06;
      this.put(spec.top, x, hidden ? -(1 - ease(e.emerge)) * 38 : 0, z, aim, top);
    } else if (spec.kind === 'dome') {
      this.put(spec.body, x, 0, z, world.frame * 0.015, { flash, recoil, tilt: lean, roll: side });
    } else if (spec.kind === 'tower') {
      this.put(spec.body, x, 0, z, 0, { flash, tilt: lean * 0.6, roll: side * 0.6 });
      this.put(spec.rider, x, spec.riderY, z, aim, { flash, recoil, open: e.aimProgress || 0 });
    } else if (spec.kind === 'building') {
      const shake = Math.sin(time * 90) * (Math.abs(r.jx) + Math.abs(r.jz)) * 0.08;
      this.put(spec.body, x + shake, 0, z, 0, { flash });
      if (spec.prison) {
        const n = Math.min(3, e.prisonCount || 2);
        for (let k = 0; k < n; k++) this.put('prisoner', x + (k - (n - 1) / 2) * 15, 5, z + 5, Math.PI / 2 + Math.sin(time * 1.4 + k) * 0.4, { phase: time * 6 + k * 2, stride: 0.4, scale: 0.84 });
      }
    } else if (spec.kind === 'boss') {
      Bosses.draw(this, e, r, { x, z, body, aim, flash, recoil, rock, phase, alpha, time });
    } else if (Elites.DRAW[spec.kind]) {
      Elites.DRAW[spec.kind](this, e, r, { x, z, angle: body, aim, flash, recoil, phase, alpha, time });
    } else {
      const lit = e.type === 'landmine' && e.fuse > 0 && e.fuse % 8 < 4 ? 0.8 : flash;
      this.put(spec.body, x, 0, z, 0, { flash: lit, tilt: r.jx * -0.03, roll: r.jz * 0.03 });
    }

    if (e.hp < e.maxHp && spec.bar && e.tier <= 2) {
      const w = Math.min(58, 14 + e.r * 1.5);
      this.sprites.add(S.BAR, x, spec.bar, z, w, e.elite ? 9 : 7, e.tier === 2 || e.elite ? ORANGE : RED, { param: e.hp / e.maxHp });
    }
  }

  drawDead(world, e, r, x, z, time) {
    const { spec, death } = r;
    const age = this.ticks - death.at;
    const heat = clamp(1 - age / WRECK_COOL, 0, 1);
    const char = Math.min(1, 0.35 + age / 8);
    if (spec.kind === 'soldier') {
      if (e.type === 'tunnel_soldier') this.put('hatch', e.hatchX, 0, e.hatchY, 0, { scale: 0.66, open: 1 });
      if (!death.flew) this.drawFallen(spec.model, r, x, z, age, time, e.elite ? ELITE.scale : 1);
    } else if (spec.kind === 'vehicle') {
      const hop = Math.max(0, Math.sin(Math.min(1, age / 16) * Math.PI)) * 9;
      if (death.from > 0) {
        const down = this.raids.fallen(r, age + 1);
        this.put(spec.body, x, down, z, r.a + age * 0.02, { char, flash: heat, tilt: -age * 0.012, roll: (r.seed - 0.5) * age * 0.03, scale: e.elite ? ELITE.scale : 1 });
        return;
      }
      this.put(spec.body, x, death.landed ? 0 : hop, z, r.a, { char, flash: heat, tilt: death.landed ? 0 : Math.sin(Math.min(1, age / 16) * Math.PI) * 0.12, roll: (r.seed - 0.5) * 0.1, scale: e.elite ? ELITE.scale : 1 });
    } else if (spec.kind === 'fort') {
      const hidden = e.type === 'hidden_turret';
      this.put(spec.body, hidden ? e.hatchX : x, 0, hidden ? e.hatchY : z, 0, { char, flash: heat, open: hidden ? 1 : 0 });
    } else if (spec.kind === 'dome') {
      this.put(spec.body, x, -5 * ease(Math.min(1, age / 20)), z, r.seed * 6, { char, flash: heat, sy: 0.72, tilt: 0.1, roll: 0.06 });
    } else if (spec.kind === 'tower') {
      const drop = Math.min(1, age / 26);
      if (drop < 1) this.put(spec.body, x, 0, z, 0, { char: 0.5, flash: heat, tilt: drop * drop * 1.1, sy: 1 - drop * 0.5 });
      if (age > 12) this.put(spec.wreck, x, 0, z, 0, { char: 0.8, flash: heat });
    } else if (spec.kind === 'building') {
      if (spec.prison) this.put(spec.wreck, x, 0, z, 0, { open: clamp(e.openAnim || 0, 0, 1) });
      else this.put(spec.wreck, x, 0, z, 0, { char: 0.55, flash: heat });
    } else if (spec.kind === 'boss') {
      Bosses.wreck(this, e, r, x, z, age, heat);
    }
  }

  /** Shot soldiers stagger back and drop; burnt ones run in panic first; shocked ones shake. */
  drawFallen(model, r, x, z, age, time, scale) {
    const { cause, angle } = r.death;
    const wait = cause === 'flame' ? 34 : cause === 'lightning' ? 14 : 0;
    const sinkFrom = wait + 100;
    if (age > sinkFrom + 40) return;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    if (age < wait) {
      if (cause === 'flame') {
        const k = age / wait;
        const turn = angle + Math.sin(age * 0.35 + r.seed * 6) * 0.9;
        this.put(model, x + c * k * 30 + Math.sin(age * 0.3) * 6, 0, z + s * k * 30, turn, { phase: age * 0.5, stride: 1.2, char: 0.35 + k * 0.6, flash: 0.9, scale });
      } else {
        this.put(model, x + Math.sin(age * 4) * 1.6, 0, z, r.t, { flash: age % 4 < 2 ? 0.9 : 0, tilt: Math.sin(age * 3) * 0.08, scale });
      }
      return;
    }
    const t = age - wait;
    const fall = Math.min(1, t / 13);
    const k = ease(fall);
    const back = Math.cos(angleDiff(r.t, angle)) < 0 ? 1 : -1; // hit from the front falls backwards
    const slide = cause === 'flame' ? 30 : 0;
    const sink = Math.max(0, (age - sinkFrom) / 40) * 16;
    const far = 15 * k + slide;
    this.put(model, x + c * far, Math.sin(fall * Math.PI) * 7 + k * 5 - sink, z + s * far, r.t, {
      tilt: back * k * 1.52, roll: (r.seed - 0.5) * 0.5 * k, char: cause === 'flame' ? 0.95 : cause === 'lightning' ? 0.5 : 0, flash: cause === 'flame' ? Math.max(0, 0.9 - t / 60) : 0, scale,
    });
  }

  // ---------- friends ----------

  drawPeople(world, alpha, time) {
    const p = world.player;
    for (const pr of world.prisoners) {
      if (pr.rescued || pr.extracted) continue;
      const at = this.track.pos(pr, alpha);
      if (!this.sees(at.x, at.y)) continue;
      const near = Math.hypot(p.x - pr.x, p.y - pr.y) < 175;
      this.put('prisoner', at.x, near ? 0 : Math.abs(Math.sin(pr.wavePhase)) * 4, at.y, near ? Math.atan2(p.y - pr.y, p.x - pr.x) : Math.PI / 2, {
        phase: pr.wavePhase * 1.6, stride: near ? 1 : 0.5, tint: pr.gold ? [1.35, 1.05, 0.45] : null,
      });
    }
    const at = this.track.pos(p, alpha);
    for (const q of this.runners) {
      const t = Math.min(1, (q.t + alpha) / q.dur);
      if (q.kind === 'in') {
        const x = mix(q.x, at.x, ease(t));
        const z = mix(q.z, at.y, ease(t));
        this.put('prisoner', x, Math.sin(t * Math.PI) * 26 + t * 12, z, Math.atan2(at.y - q.z, at.x - q.x), { phase: time * 20, stride: 0.8, scale: 1 - t * 0.3, tint: q.gold ? [1.35, 1.05, 0.45] : null });
      } else {
        this.put('prisoner', mix(q.x, q.tx, t), Math.sin(Math.min(1, t * 3) * Math.PI) * 9, mix(q.z, q.tz, t), Math.atan2(q.tz - q.z, q.tx - q.x), { phase: time * 16, stride: 1, scale: 0.94 - Math.max(0, t - 0.8) * 2 });
      }
    }
  }

  drawPlayer(world, alpha, time) {
    const p = world.player;
    const h = this.hero;
    const spec = VEHICLE[p.vehicle] ?? VEHICLE.jeep;
    const { x, y: z } = this.track.pos(p, alpha);
    const body = this.track.angle(p, 'bodyAngle', alpha);
    const aim = this.track.angle(p, 'turretAngle', alpha);
    const rig = this.rigFor(p);
    const hull = this.parts.get(rig.hull, !p.dead);
    if (p.dead) {
      const age = this.ticks - h.diedAt;
      hull.add(x, Math.max(0, this.heave.at(alpha)), z, body, { char: Math.min(1, 0.3 + age / 10), flash: clamp(1 - age / 500, 0.25, 0.9), roll: clamp(this.roll.at(alpha), -0.3, 0.3) + 0.06, tilt: 0.04 });
      return;
    }
    const y = Math.max(-1.5, this.heave.at(alpha));
    const stretch = this.stretch.at(alpha);
    const tilt = clamp(this.pitch.at(alpha), -0.2, 0.24);
    const roll = clamp(this.roll.at(alpha), -0.2, 0.2);
    const flash = p.hitFlash > 0 ? 0.5 : p.inv > 0 ? 0.06 + 0.06 * Math.sin(time * 25) : 0;
    hull.add(x, y, z, body, { flash, tilt, roll, sx: 1 + stretch, sy: 1 - stretch * 0.6, phase: mix(h.was, h.phase, alpha), steer: h.turn * (p.reversing ? -1 : 1) });

    // Things bolted to the hull follow its pitch and roll.
    const c = Math.cos(body);
    const s = Math.sin(body);
    const mount = (lx, ly, lz) => ({ x: x + lx * c - lz * s - ly * tilt * c + ly * roll * -s, y: y + ly + lx * tilt - lz * roll, z: z + lx * s + lz * c - ly * tilt * s + ly * roll * c });
    const ring = mount(RING_X, spec.ring, 0);
    const facing = angleDiff(body, aim);
    const gunTilt = tilt * Math.cos(facing) + roll * Math.sin(facing) + h.kick * 0.03;
    const gunRoll = roll * Math.cos(facing) - tilt * Math.sin(facing);
    this.parts.get(rig.gun, true).add(ring.x, ring.y, ring.z, aim, { flash, recoil: Math.min(1.2, h.kick), spin: h.spin, open: h.charge, tilt: gunTilt, roll: gunRoll });
    if (spec.gunner) this.parts.get('gunner', true).add(ring.x, ring.y, ring.z, aim, { flash, tilt: gunTilt, roll: gunRoll, recoil: h.kick * 0.5 });
    for (let i = 0; i < Math.min(spec.seats.length, p.cargo.length); i++) {
      const seat = mount(spec.seats[i][0], spec.seatY, spec.seats[i][1]);
      this.parts.get('prisoner', true).add(seat.x, seat.y - 4, seat.z, body + (i % 2 ? 1 : -1) * 0.7, { scale: 0.62, phase: time * 5 + i, stride: 0.3 });
    }
    for (const d of p.drones) {
      const dx = x + Math.cos(d.phase) * 38;
      const dz = z + Math.sin(d.phase) * 34;
      this.parts.get(d.kind === 'laser' ? 'drone.laser' : 'drone.gun', true).add(dx, 40 + Math.sin(time * 4 + d.phase) * 2.5, dz, aim, { tilt: -0.08, roll: Math.sin(d.phase) * 0.15 });
    }
  }

  drawHelicopter(world, alpha) {
    const h = world.helicopter;
    if (h.state === 'idle') return;
    const f = this.heli(world, alpha);
    const { x, y, z, a, tilt } = f;
    this.put('heli.body', x, y, z, a, { tilt });
    this.put('heli.rotor', x + Math.cos(a) * 6, y + 44, z + Math.sin(a) * 6, a, { spin: f.spin, tilt });
    const c = Math.cos(a);
    const s = Math.sin(a);
    this.put('heli.tail', x - 91.5 * c - 4.6 * s, y + 45 - 91.5 * tilt, z - 91.5 * s + 4.6 * c, a, { roll: Math.PI / 2, tilt, spin: f.spin * 1.3 });
  }

  /** The sim fakes altitude by shifting y north; here it is a glide path that starts and ends off screen. */
  heli(world, alpha) {
    const h = world.helicopter;
    const at = this.track.pos(h, alpha, 'alt', 'rotorAngle');
    const alt = clamp(at.x, 0, 1);
    const far = Math.max(0, (alt - 0.6) / 0.4) ** 2;
    const landed = h.state === 'landed';
    return {
      x: h.padX - alt * alt * 60, y: alt * 190 + far * 260 + (landed ? 0 : Math.sin(this.now * 3) * 1.5), z: h.padY - alt * 150 - far * 760,
      a: Math.PI / 2 - 0.35 - alt * 0.5, tilt: landed ? 0 : h.state === 'approaching' ? 0.12 * alt : -0.16 * Math.min(1, alt * 4), spin: at.y * 2.4,
    };
  }

  // ---------- props ----------

  drawProps(world, time) {
    for (const g of world.gates) {
      const x = g.x + g.w / 2;
      const z = g.y + g.h / 2;
      if (g.openAnim >= 1 || !this.sees(x, z, 180)) continue;
      const moving = g.openAnim > 0;
      this.put('gate', x + (moving ? Math.sin(time * 60) * 0.9 : 0), -g.openAnim * 46, z, 0, { scale: 1, open: moving ? 0 : 1 });
    }
    for (const t of world.traps) {
      if (!this.sees(t.x, t.y)) continue;
      if (t.kind === 'saw') {
        this.put('saw', t.x, 0, t.y, 0, { scale: (t.r || 16) / 16, spin: time * 16 });
      } else {
        const s = (t.w || 32) / 32;
        this.put('spike.plate', t.x, 0.3, t.y, 0, { scale: s, sy: 1, flash: t.warning && Math.floor(time * 12) % 2 ? 0.45 : 0 });
        if (t.ext > 0.02) this.put('spike.spikes', t.x, -(1 - t.ext) * 18, t.y, 0, { scale: s, sy: 1 });
      }
    }
    for (const pad of world.helipads) if (this.sees(pad.x, pad.y)) this.put('pad', pad.x, 0, pad.y, 0, {});
    for (const k of world.skillBeacons) {
      if (!this.sees(k.x, k.y)) continue;
      if (k.secret) { // the card floats out of the chest
        if (!k.used) this.put('capsule.skill', k.x, 30 + Math.sin(time * 3) * 3, k.y, time * 1.6, { scale: 1.25, tint: [1.5, 1.25, 0.5] });
      } else if (String(k.id).startsWith('sb_drop')) {
        if (!k.used) this.put('supply', k.x, Math.abs(Math.sin(time * 2.5)) * 3, k.y, time * 0.6, {});
      } else {
        this.put('hut', k.x, 0, k.y, 0, { tint: k.used ? [0.5, 0.5, 0.52] : null });
      }
    }
    for (const pk of world.pickups) {
      if (!this.sees(pk.x, pk.y) || (pk.life < 120 && pk.life % 12 < 5)) continue;
      const y = 7 + Math.sin(time * 4 + pk.id) * 2.5;
      if (pk.kind === 'coin') this.put(pk.value >= 30 ? 'gem' : 'coin', pk.x, y, pk.y, time * 3.2 + pk.id, {});
      else if (pk.kind === 'heal') this.put('medkit', pk.x, y, pk.y, time * 0.9, {});
      else this.put(pk.slot === 'gun' ? 'capsule.gun' : pk.slot === 'heavy' ? 'capsule.heavy' : 'capsule.skill', pk.x, y + 2, pk.y, time * 1.4, {});
    }
  }
}
