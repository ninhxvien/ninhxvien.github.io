// Top of the screen: hull and shield, the gun in hand with its stars, coins, score.

import { MAIN_GUNS } from '../../sim/data.js';
import { h, number, play, pop } from '../dom.js';
import { icon } from '../icons.js';
import { coin } from '../parts.js';

/** Text cell that remembers its number, so nothing is formatted or written while it stays the same. */
export class Cell {
  constructor(node, format = String) {
    this.node = node;
    this.format = format;
    this.value = NaN;
  }

  /** Returns true when the value changed. */
  set(value) {
    if (value === this.value) return false;
    this.value = value;
    this.node.textContent = this.format(value);
    return true;
  }
}

/** Bar with a pale ghost that shows for a moment how much was just lost. */
export class Bar {
  constructor(kind) {
    this.ghost = h('i.ghost');
    this.fill = h('i.fill');
    this.node = h(`div.gauge.${kind}`, this.ghost, this.fill);
    this.share = -1;
  }

  set(share) {
    const q = Math.round(Math.max(0, Math.min(1, share)) * 250) / 250;
    if (q === this.share) return;
    this.share = q;
    this.fill.style.transform = this.ghost.style.transform = `scaleX(${q})`;
  }
}

const MAX_STARS = 4;

export class Vitals {
  constructor() {
    this.hp = new Bar('hull');
    this.shield = new Bar('shield');
    this.count = new Cell(h('b'));
    this.hp.node.append(this.count.node);
    this.gunIcon = h('span.gun-icon');
    this.gunName = h('b');
    this.pips = Array.from({ length: MAX_STARS }, () => icon('star'));
    this.node = h('div.vitals.slab', icon('heart', 'heart'), h('div.bars', this.hp.node, this.shield.node), h('div.arm', this.gunIcon, this.gunName, h('span.pips', this.pips)));
    this.reset();
  }

  reset() {
    this.gun = null;
    this.stars = -1;
    this.mood = '';
  }

  update(p) {
    const share = p.hp / p.maxHp;
    this.hp.set(share);
    this.count.set(Math.ceil(p.hp));
    this.shield.set(p.maxShield ? p.shield / p.maxShield : 0);
    const mood = share < 0.28 ? 'low' : share < 0.5 ? 'mid' : 'good';
    if (mood !== this.mood) this.node.dataset.mood = this.mood = mood;
    if (p.mainGun !== this.gun) {
      this.gun = p.mainGun;
      this.gunIcon.replaceChildren(icon(p.mainGun));
      this.gunName.textContent = MAIN_GUNS[p.mainGun].short;
      pop(this.gunIcon, 1.6, 240);
    }
    if (p.stars !== this.stars) {
      const grew = this.stars > 0 && p.stars > this.stars;
      this.stars = p.stars;
      this.pips.forEach((pip, i) => pip.classList.toggle('on', i < p.stars));
      if (grew) pop(this.pips[p.stars - 1], 2.8, 320);
    }
  }

  shieldBroke() {
    play(this.shield.node, [1, 0.2, 1, 0.2, 1].map(opacity => ({ opacity })), 420, { easing: 'linear' });
  }
}

export class Tally {
  constructor() {
    this.coins = new Cell(h('b'), number);
    this.score = new Cell(h('span.score'), number);
    this.purse = h('div.coins', coin(), this.coins.node);
    this.node = h('div.tally.slab', this.purse, this.score.node);
  }

  update(p) {
    this.score.set(p.score);
    if (this.coins.set(p.coins) && p.coins > 0) pop(this.purse, 1.1, 120);
  }
}
