// The particle engine: four layers that every effect writes into, one draw call each.
//   puffs   solid balls of fire, smoke, dust, water   (opaque, never hide the player's vehicle)
//   chips   small tumbling solids: plates, splinters, stones, casings (opaque, bounce twice)
//   cards   flat shapes facing the camera: flashes, streaks, stars, tongues of flame, arcs
//   ground  flat shapes lying on the ground: shock rings, glows, ripples
// A particle is a pure function of its birth data and the clock, so it costs the CPU only when it is
// born, and pausing or slowing the clock pauses or slows every effect. Colours are display colours.

import { CARD, Cards, GROUND, GroundCards } from './blast/cards.js';
import { Chips } from './debris.js';
import { PUFF, Puffs } from './puffs.js';

export { rand, rgb } from './blast/layer.js';
export { CARD, GROUND, PUFF };

/** `tick()` once per game step, `frame()` once per picture. */
export class Engine {
  constructor(scene) {
    this.puffs = new Puffs(scene);
    this.chips = new Chips(scene);
    this.cards = new Cards(scene);
    this.ground = new GroundCards(scene);
    this.layers = [this.puffs, this.chips, this.cards, this.ground];
  }

  reset() {
    for (const l of this.layers) l.clear();
  }

  /** New particles are born at `now`, in the same clock the shaders read (game seconds). */
  tick(now) {
    for (const l of this.layers) l.tick(now);
  }

  frame() {
    for (const l of this.layers) l.flush();
  }

  /** One of each, so every shader has really been drawn once before the first fight. */
  warmUp(x, z) {
    const white = [1, 1, 1];
    this.puffs.add(PUFF.FIRE, x, 10, z, 0, 0, 0, 10, 10, 1);
    this.chips.add(x, 10, z, 0, 0, 0, 5, 5, 5, white, 1);
    this.cards.add(CARD.FLASH, x, 10, z, 0, 0, 0, 10, 10, 1, white, white);
    this.ground.add(GROUND.RING, x, 3, z, 10, 20, 1, white, white);
  }
}
