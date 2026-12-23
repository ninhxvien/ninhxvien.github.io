// Explosions that are not a death: rockets, shells, mines, artillery. What each looks like is in
// blast/recipes.js; this file decides which recipe an event gets and cleans up what happens at once:
//   - a rocket that destroys a tank must not show two fireballs on top of each other (see deaths.js);
//   - barrels that set each other off in one sim step go up one after the other, as the wave arrives.

import { Pyro } from './blast/pyro.js';
import { RECIPES } from './blast/recipes.js';
import { CARD, rand } from './engine.js';
import { INK } from './shot/tools.js';

const WAVE = 900; // units per second at which one barrel sets off the next
const FUSE = 0.03; // and what it needs to catch fire
const TWIN = 0.6; // a death within this share of a blast's size belongs to it

/** cause -> recipe, `base` = damage radius the recipe is drawn for, `exact` = the ring stops where the damage does. */
const BY_CAUSE = {
  rocket: { recipe: RECIPES.rocket, base: 64, aimed: true },
  shell: { recipe: RECIPES.shell, base: 48, aimed: true, exact: true },
  swarm: { recipe: RECIPES.swarm, base: 44 },
  napalm: { recipe: RECIPES.napalm, base: 74 },
  napalmBit: { recipe: RECIPES.swarm, base: 36 },
  torpedo: { recipe: RECIPES.torpedo, base: 42, aimed: true },
  torpedoEnd: { recipe: RECIPES.torpedoEnd, base: 64, aimed: true },
  airstrike: { recipe: RECIPES.airstrike, base: 76, exact: true },
  barrel: { recipe: RECIPES.rocket, base: 74, exact: true }, // kills that explode; real barrels are deaths
  mine: { recipe: RECIPES.artillery, base: 52, exact: true },
  grenade: { recipe: RECIPES.artillery, base: 44, exact: true },
  artillery: { recipe: RECIPES.artillery, base: 42, exact: true },
  missile: { recipe: RECIPES.missile, base: 40 },
  bolt: { recipe: RECIPES.bolt, base: 39, exact: true },
  boss: { recipe: RECIPES.hullPop, base: 64 },
};

const kindOf = e => {
  if (e.cause === 'torpedo' && e.r > 0) return 'torpedoEnd';
  if (e.cause === 'napalm' && e.r < 50) return 'napalmBit';
  return e.cause;
};

const look = a => BY_CAUSE[a.kind] ?? BY_CAUSE.rocket;

export class Blasts {
  constructor(fx) {
    this.fx = fx;
    this.pyro = new Pyro(fx);
    this.areas = []; // this step's blasts: { x, z, r, size, cause, delay, taken }
  }

  reset() {
    this.areas.length = 0;
    this.pyro.reset();
  }

  before() {
    this.pyro.measure();
  }

  hear(e) {
    if (e.type !== 'explosion' || e.cause === 'death') return;
    const own = this.fx.deaths.explosive(e.x, e.y);
    if (own) own.reach = e.r; // a barrel's blast is drawn as the barrel's death
    this.areas.push({ x: e.x, z: e.y, r: e.r || e.size * 0.6, hurts: e.r || 0, size: e.size, kind: kindOf(e), delay: own ? own.delay : 0, taken: !!own });
  }

  /** Seconds until the blasts of this step reach a place; 0 when none does. */
  arrival(x, z) {
    let best = Infinity;
    for (const a of this.areas) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d <= a.r + 34) best = Math.min(best, a.delay + FUSE + d / WAVE);
    }
    return best === Infinity ? 0 : best;
  }

  /** The blast a destroyed vehicle stands in, if it is not already part of another death. */
  around(x, z) {
    for (const a of this.areas) if (!a.taken && Math.hypot(a.x - x, a.z - z) < a.size * TWIN) return a;
    return null;
  }

  /** After deaths.js has taken what belongs to it. */
  after(world) {
    for (const a of this.areas) if (!a.taken) this.play(a, world);
    this.areas.length = 0;
  }

  /** A shot that hit somebody under a parachute goes off up there. */
  height(a, world) {
    if (!look(a).aimed && a.kind !== 'swarm') return 0;
    for (const e of world.near) if (e.air > 0 && Math.hypot(e.x - a.x, e.y - a.z) < e.r + 26) return this.fx.units.heightOf(e) + 10;
    return 0;
  }

  play(a, world) {
    const { recipe, base, exact, aimed } = look(a);
    const { fx, pyro } = this;
    const y = this.height(a, world);
    const over = fx.groundAt(a.x, a.z);
    const scale = Math.max(0.6, Math.min(1.5, (a.hurts || base) / base));
    if (over === 'water' && !y) {
      pyro.play(RECIPES.water, a.x, a.z, { scale: scale * Math.min(1, (recipe.size ?? 60) / 84), mark: false });
      return;
    }
    if (a.kind === 'bolt') this.strike(a.x, a.z);
    pyro.play(recipe, a.x, a.z, {
      scale, y, mark: !y, ring: !y, delay: a.delay, reach: exact ? a.hurts : 0,
      angle: aimed ? Math.atan2(a.z - world.player.y, a.x - world.player.x) : 0,
    });
    if (recipe.crater > 50 && !y) this.breakGround(over, a.x, a.z, a.delay);
  }

  /** Lightning from the sky, two threads for one tenth of a second. */
  strike(x, z) {
    if (!this.fx.sees(x, z)) return;
    const { cards } = this.fx.engine;
    cards.add(CARD.ARC, x, 3, z, rand(-60, 60), 330, rand(-70, 10), 17, 17, 0.13, INK.white, INK.volt);
    cards.add(CARD.ARC, x, 3, z, rand(-90, 90), 260, rand(-60, 20), 9, 9, 0.18, INK.volt, INK.voltDeep, { delay: 0.04 });
  }

  /** Bridges lose planks, roads lose slabs. */
  breakGround(over, x, z, delay = 0) {
    const extra = over === 'bridge' ? RECIPES.planks : over === 'road' || over === 'concrete' ? RECIPES.slabs : null;
    if (extra) this.pyro.play(extra, x, z, { delay });
  }
}
