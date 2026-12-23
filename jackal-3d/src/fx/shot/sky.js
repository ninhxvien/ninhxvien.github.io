// Things that come from above: the captain's jets and their bombs, enemy artillery shells, lobbed
// grenades. The marks on the ground they fall on are drawn by markers.js.

import { OVER, S } from '../../sprites.js';
import { INK, mix } from './tools.js';

const NORTH = -Math.PI / 2;
const JETS = { height: 190, speed: 55, start: 605, steps: 44, apart: 82, clear: 96, scale: 0.72 };
const BOMB = { height: 190, steps: 22, glide: 78, scale: 1.25 };
const SHELL = { drop: 14, steps: 24, climb: 36, climbSteps: 9, scale: 1.6 };
const GRENADE = { height: 105, scale: 2 };
const WEB = { height: 60, size: 17 };

export class Sky {
  constructor(shots) {
    this.shots = shots;
    this.jets = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
    this.opt = { scale: 1, sy: 1, tilt: 0, roll: 0 };
    this.glow = { alpha: 0.6, over: OVER.MINE };
    this.reset();
  }

  reset() {
    this.t = Infinity; // steps since the jets were called
  }

  /** Two jets cross from south to north over the bombs, never right over the player's vehicle. */
  call(world) {
    const list = world.airstrikes;
    let x = 0;
    let z = 0;
    for (const s of list) {
      x += s.x / list.length;
      z += s.y / list.length;
    }
    this.t = 0;
    this.jets.forEach((jet, i) => {
      const side = i ? 1 : -1;
      jet.x = x + side * JETS.apart;
      const off = jet.x - world.player.x;
      if (Math.abs(off) < JETS.clear) jet.x = world.player.x + (Math.sign(off) || side) * JETS.clear;
      jet.z = z + JETS.start + i * 120;
    });
  }

  step() {
    this.t++;
  }

  put(name, x, y, z, a, scale, tilt, roll = 0) {
    const { opt } = this;
    opt.scale = opt.sy = scale;
    opt.tilt = tilt;
    opt.roll = roll;
    this.shots.parts.get(name).add(x, y, z, a, opt);
  }

  draw(world, alpha, time) {
    if (this.t < JETS.steps) this.drawJets(alpha, time);
    for (const s of world.airstrikes) this.drawBomb(s, s.timer + 1 - alpha);
    for (const r of world.reticles) {
      const left = r.timer + 1 - alpha;
      if (r.cause === 'grenade') this.drawGrenade(r, left, time);
      else if (r.web) this.drawWebBall(r, left, time);
      else if (r.cause === 'bolt') continue; // lightning gives no warning in the sky, only on the ground
      else this.drawShell(r, left);
    }
  }

  drawJets(alpha, time) {
    const { sprites } = this.shots;
    for (const jet of this.jets) {
      const z = jet.z - (this.t - 1 + alpha) * JETS.speed;
      const y = JETS.height + Math.sin(time * 9 + jet.x) * 3;
      this.put('jet', jet.x, y, z, NORTH, JETS.scale, 0.03, Math.sin(time * 5 + jet.x) * 0.06);
      for (const side of [-10, 10]) sprites.from(OVER.MINE, S.TRAIL, jet.x + side, y, z + 330, NORTH, 0, 270, 9, INK.cream, 0.6, 1);
    }
  }

  drawBomb(s, left) {
    if (left > BOMB.steps) return;
    const k = left / BOMB.steps; // 1 = just dropped, 0 = impact
    const fallen = 1 - k;
    const y = BOMB.height * (1 - fallen * (0.35 + 0.65 * fallen)) + 6;
    const z = s.y + k * BOMB.glide;
    this.put('shot.airbomb', s.x, y, z, NORTH, BOMB.scale, -0.35 - fallen * 0.85, fallen * 2);
  }

  drawShell(r, left) {
    const { sprites } = this.shots;
    const age = r.maxTimer - left;
    if (age < SHELL.climbSteps && r.fromX !== undefined) {
      const y = 34 + age * SHELL.climb;
      sprites.from(OVER.HOSTILE, S.TRAIL, r.fromX, Math.max(30, y - 90), r.fromY, 0, Math.PI / 2, Math.min(90, y - 30), 9, INK.redHot, 0.8, 1);
    }
    if (left > SHELL.steps) return;
    const y = left * SHELL.drop + 8;
    this.put('shot.enemy', r.x, y, r.y, NORTH, SHELL.scale, NORTH, left * 0.2);
    sprites.from(OVER.HOSTILE, S.TRAIL, r.x, y + 96, r.y, 0, NORTH, 84, 11, INK.redHot, 0.85, 1);
  }

  /** A ball of thread the spider spits; it opens in the last steps. */
  drawWebBall(r, left, time) {
    const k = 1 - left / r.maxTimer;
    const x = mix(r.fromX ?? r.x, r.x, k);
    const z = mix(r.fromY ?? r.y, r.y, k);
    const y = mix(52, 4, k) + 4 * WEB.height * k * (1 - k);
    const wide = WEB.size * (1 + 1.2 * Math.max(0, k - 0.8) * 5);
    this.shots.sprites.add(S.GLOW, x, y, z, wide * 1.8, wide * 1.8, INK.web, this.glow);
    this.shots.sprites.along(OVER.HOSTILE, S.SHELL, x, y, z, time * 14, 0, wide, wide, INK.web, 1, 1);
  }

  drawGrenade(r, left, time) {
    const k = 1 - left / r.maxTimer;
    const x = mix(r.fromX ?? r.x, r.x, k);
    const z = mix(r.fromY ?? r.y, r.y, k);
    const y = mix(26, 5, k) + 4 * GRENADE.height * k * (1 - k);
    this.shots.sprites.add(S.GLOW, x, y, z, 40, 40, INK.red, this.glow);
    this.put('shot.grenade', x, y, z, Math.atan2(r.y - (r.fromY ?? 0), r.x - (r.fromX ?? 0)), GRENADE.scale, -time * 11);
  }
}
