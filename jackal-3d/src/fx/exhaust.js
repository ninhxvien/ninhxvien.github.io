// Fire out of the exhausts the garage bolts on with hull level 4: small tongues while driving, a
// volley when the driver steps on it, a long roar during a dash. Turbines burn all the time.

import { exhaustOf, EXHAUST_LEVEL } from '../units/rigs.js';
import { CARD, PUFF, rand } from './engine.js';
import { INK, LIT } from './shot/tools.js';

const VOLLEY_GAP = 24; // steps between two volleys
const SMOKE = { drag: 3 };

export class Exhaust {
  constructor(fx) {
    this.fx = fx;
  }

  reset() {
    this.tick = 0;
    this.next = 0;
    this.slow = 0; // speed, smoothed: the difference to the real one is how hard it accelerates
    this.volley = 0;
  }

  after({ player: p }) {
    if (p.dead || !(p.hullLv >= EXHAUST_LEVEL)) return;
    this.tick++;
    if (this.volley > 0) this.volley--;
    const { mouths, size, jet, cold } = exhaustOf(p.vehicle);
    const speed = Math.hypot(p.vx, p.vy);
    const push = speed - this.slow;
    this.slow += push * 0.12;
    if (p.dashTimer > 0) {
      for (let i = 0; i < 2; i++) this.tongue(p, mouths[this.next++ % mouths.length], size * 1.7, cold);
    } else if (push > 0.9 && !this.volley) {
      this.volley = VOLLEY_GAP;
      for (const m of mouths) this.tongue(p, m, size * 1.35, cold, rand(0, 0.07));
      const back = mouths[0];
      this.fx.lights.flash(p.x + Math.cos(p.bodyAngle) * back[0], back[1], p.y + Math.sin(p.bodyAngle) * back[0], cold ? LIT.plasma : LIT.powder, { power: 0.8, radius: 90, life: 0.14 });
    } else if (speed > 1.2 && this.tick % (jet ? 3 : 7) === 0) {
      this.tongue(p, mouths[this.next++ % mouths.length], size * rand(0.7, 0.95), cold);
    } else if (this.tick % 34 === 0) {
      this.smoke(p, mouths[this.next++ % mouths.length]);
    }
  }

  /** One lick of flame that travels with the vehicle and falls behind it. */
  tongue(p, [forward, up, right, vx, vy, vz], size, cold, delay = 0) {
    const c = Math.cos(p.bodyAngle);
    const s = Math.sin(p.bodyAngle);
    const x = p.x + forward * c - right * s;
    const z = p.y + forward * s + right * c;
    const v = 95 * size;
    const dx = (vx * c - vz * s) * v + p.vx * 48;
    const dz = (vx * s + vz * c) * v + p.vy * 48;
    const { cards, puffs } = this.fx.engine;
    cards.add(CARD.MUZZLE, x, up, z, dx, vy * v, dz, 21 * size, 11 * size, 0.1, cold ? INK.ice : INK.hot, cold ? INK.cyan : INK.orange, { delay });
    puffs.add(cold ? PUFF.PLASMA : PUFF.FIRE, x, up, z, dx, vy * v * 1.2, dz, 2.6 * size, 4.4 * size, 0.2, { delay });
  }

  /** Idling: the engine only breathes. */
  smoke(p, [forward, up, right]) {
    const c = Math.cos(p.bodyAngle);
    const s = Math.sin(p.bodyAngle);
    this.fx.engine.puffs.add(PUFF.PALE, p.x + forward * c - right * s, up, p.y + forward * s + right * c, rand(-8, 8), rand(26, 40), rand(-8, 8), 2, 5.5, 0.5, SMOKE);
  }
}
