// Burning ground (napalm, the fire a dash can leave) and enemies that carry a flame. The sim keeps
// the patches in world.fires; here they get flames that thin out before the patch dies.

import { CARD, rand, rgb } from '../engine.js';
import { INK } from '../shot/tools.js';

const CREAM = rgb(0xfffcea);
const GLOW = [1, 0.42, 0.1];
const DENSITY = 0.0045; // flames per square unit of burning ground
const LIFE = 0.8;
const FADE = 40; // steps before the end in which it gets sparse
const LIT = 2;

export class Fires {
  constructor(fx) {
    this.fx = fx;
    this.known = 0; // highest patch id that already has its scorch mark
  }

  reset() {
    this.known = 0;
  }

  after(world) {
    for (const f of world.fires) {
      if (f.id > this.known) {
        this.known = f.id;
        this.fx.decals.scorch(f.x, f.y, f.r * 2, 0.6, 14);
      }
      if (!this.fx.sees(f.x, f.y, 30)) continue;
      const alive = DENSITY * f.r * f.r * Math.PI * Math.min(1, f.life / FADE);
      for (let n = alive / (LIFE * 60); n > 0; n--) if (Math.random() < n) this.flame(f);
    }
    if (world.frame % 9 === 0) for (const e of world.near) if (e.burn > 0 && !e.dead) this.onUnit(e);
  }

  flame(f) {
    const a = rand(0, 6.283);
    const d = Math.sqrt(Math.random()) * f.r * 0.92;
    const k = rand(0.75, 1.25) * (1.15 - (0.4 * d) / f.r); // taller in the middle
    this.fx.engine.cards.add(CARD.FLAME, f.x + Math.cos(a) * d, 0.5, f.y + Math.sin(a) * d, 0, 0, 0, 17 * k, 27 * k, LIFE * rand(0.8, 1.2), CREAM, CREAM);
  }

  onUnit(e) {
    this.fx.engine.cards.add(CARD.FLAME, e.x + rand(-6, 6), 12, e.y + rand(-4, 4), e.vx * 60, 0, e.vy * 60, 14, 25, 0.42, CREAM, CREAM);
  }

  draw(world, rig, alpha, time) {
    const { marks } = this.fx.sprites;
    for (const f of world.fires) { // fire that burns the player has a red edge
      if (!f.hostile || !this.fx.sees(f.x, f.y, f.r)) continue;
      const k = Math.min(1, f.life / FADE);
      marks.disc(f.x, f.y, f.r - 1, INK.red, 0.4 * k, 0);
      marks.dashes(f.x, f.y, f.r + 2, 4, INK.red, 0.95 * k, 10, 0.66, time * 0.8, 0.3);
    }
    let lit = 0;
    for (let i = world.fires.length - 1; i >= 0 && lit < LIT; i--) {
      const f = world.fires[i];
      if (!this.fx.sees(f.x, f.y, 30)) continue;
      this.fx.lights.hold(f.x, 22, f.y, GLOW, 0.9 * Math.min(1, f.life / FADE) * (1 + 0.2 * Math.sin(time * 29 + f.id)), f.r * 2.6);
      lit++;
    }
  }
}
