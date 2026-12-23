// Fire and smoke on whatever was destroyed: flames for eight seconds, then thin wisps, then nothing.
// Flames are short overlapping cards, so a wreck off screen costs nothing and a revived jeep stops burning.

import { CARD, PUFF, rand, rgb } from './engine.js';

const CREAM = rgb(0xfffcea);
const HOT = rgb(0xffe87a);
const RED = rgb(0xe24618);
const GLOW = [1, 0.36, 0.09];

const BURN = 8; // seconds of open fire
const DYING = 1.8; // of these, the last ones, in which the flames shrink
const WISPS = 3; // smoke after the fire
const SMOKING = 4; // wrecks that may smoke at the same time
const LIT = 3; // wrecks that throw light
const FLAME_LIFE = 0.95;
const FLAME_EVERY = 0.4;

/** Where the hull burns: [forward, right, width, height] of each flame, and how much smoke it makes. */
const HULLS = {
  tank: { flames: [[-6, 2, 27, 42], [11, 10, 18, 28]], smoke: 1 },
  gun: { flames: [[0, 2, 22, 34]], smoke: 0.8 },
  dome: { flames: [[-9, 4, 24, 34], [11, 9, 17, 26]], smoke: 1 },
  power: { flames: [[0, 4, 24, 40], [16, 14, 15, 22]], smoke: 0.9 },
  warehouse: { flames: [[-22, 8, 28, 44], [18, 14, 24, 36], [2, -8, 20, 30]], smoke: 1.3 },
  jeep: { flames: [[-8, 2, 22, 38], [12, 8, 15, 25]], smoke: 1, player: true },
  boss: { flames: [[-26, -8, 34, 56], [24, -14, 29, 46], [2, 26, 38, 62]], smoke: 2, burn: 22 },
};
const BY_TYPE = {
  tank: 'tank', rocket_tank: 'tank', turret: 'gun', hidden_turret: 'gun', wall_cannon: 'gun', circle_tower: 'dome', power_station: 'power', supply_warehouse: 'warehouse',
};

export class Wrecks {
  constructor(fx) {
    this.fx = fx;
    this.list = [];
  }

  reset() {
    this.list.length = 0;
  }

  /** delay: seconds until the first blast has cleared and the flames show. */
  add({ x, z, angle = 0, kind = 'tank', delay = 0.3 }) {
    const hull = HULLS[kind];
    this.list.push({ x, z, c: Math.cos(angle), s: Math.sin(angle), hull, born: this.fx.now + delay, burn: hull.burn ?? BURN, flame: 0, smoke: 0, ember: 0, seed: Math.random() * 9 });
  }

  hear(e) {
    if (e.type !== 'kill') return;
    const kind = BY_TYPE[e.enemy.type];
    if (kind) this.add({ x: e.x, z: e.y, angle: e.enemy.angle, kind });
  }

  after(world) {
    const { now } = this.fx;
    let smoking = 0;
    for (let i = this.list.length - 1; i >= 0; i--) { // newest first: they have the right to smoke
      const w = this.list[i];
      const age = now - w.born;
      if (age > w.burn + WISPS || (w.hull.player && !world.player.dead)) {
        this.list.splice(i, 1);
        continue;
      }
      if (age < 0 || !this.fx.sees(w.x, w.z, 40)) continue;
      const strength = Math.min(1, (w.burn - age) / DYING);
      if (strength > 0) this.burn(w, now, strength);
      if (smoking < SMOKING) {
        smoking++;
        this.fume(w, now, strength);
      }
    }
  }

  burn(w, now, strength) {
    const { cards } = this.fx.engine;
    if (now >= w.flame) {
      w.flame = now + FLAME_EVERY * rand(0.85, 1.15);
      for (const [along, across, width, height] of w.hull.flames) {
        const k = (0.35 + 0.65 * strength) * rand(0.85, 1.15);
        cards.add(CARD.FLAME, w.x + along * w.c - across * w.s + rand(-2, 2), 7, w.z + along * w.s + across * w.c, 0, 0, 0, width * k, height * k, FLAME_LIFE, CREAM, CREAM);
      }
    }
    if (now >= w.ember) {
      w.ember = now + rand(0.3, 0.55);
      cards.add(CARD.STREAK, w.x + rand(-12, 12), 24, w.z + rand(-8, 8), rand(-10, 34), rand(70, 130), rand(-30, 0), 7, 3.4, rand(0.7, 1.1), HOT, RED, RISING);
    }
  }

  fume(w, now, strength) {
    if (now < w.smoke || this.fx.blasts.pyro.crowd() > 0) return;
    const open = strength > 0;
    w.smoke = now + (open ? 0.21 / w.hull.smoke : 0.4) * rand(0.85, 1.15);
    const k = Math.min(1.5, 0.7 + 0.3 * w.hull.smoke);
    const [along, across] = w.hull.flames[0];
    const x = w.x + along * w.c - across * w.s + rand(-5, 5);
    const z = w.z + along * w.s + across * w.c + rand(-4, 4);
    if (open) this.fx.engine.puffs.add(PUFF.SMOKE, x, 34 * k, z, 14, 95, -20, 6 * k, 17 * k, 1.4, FUMES);
    else this.fx.engine.puffs.add(PUFF.SMOKE, x, 14, z, 12, 70, -14, 3, 10, 1.1, FUMES);
  }

  draw(world, rig, alpha, time) {
    let lit = 0;
    for (let i = this.list.length - 1; i >= 0 && lit < LIT; i--) {
      const w = this.list[i];
      const age = time - w.born;
      if (age < 0 || age > w.burn || !this.fx.sees(w.x, w.z, 40)) continue;
      const flicker = 1 + 0.25 * Math.sin(time * 23 + w.seed) * Math.sin(time * 37 + w.seed * 2);
      this.fx.lights.hold(w.x, 24, w.z, GLOW, 0.8 * flicker * Math.min(1, (w.burn - age) / DYING), w.hull.burn ? 170 : 95);
      lit++;
    }
  }
}

const RISING = Object.freeze({ grav: -60 });
const FUMES = Object.freeze({ drag: 0.5 });
