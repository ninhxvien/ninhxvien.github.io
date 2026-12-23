// Secrets of this stage and the detector for them: more bars, the closer the nearest one is.
// It never points the way; looking for the place is the fun of it.

import { radar } from '../../sim/secrets.js';
import { h, pop, setText } from '../dom.js';
import { icon } from '../icons.js';

const STEPS = [660, 470, 300, 160]; // distance at which each bar lights up

/** 0..4 */
export function signal(world) {
  const near = radar(world);
  return near ? STEPS.filter(d => near.d < d).length : 0;
}

export class Radar {
  constructor() {
    this.count = h('b');
    this.bars = STEPS.map(() => h('i'));
    this.node = h('div.chip.radar', icon('chest'), this.count, h('span.bars', this.bars));
  }

  start(world) {
    this.total = world.secrets.length;
    this.level = -1;
    setText(this.count, `0/${this.total}`);
    this.node.classList.remove('done');
    this.show(0);
  }

  found({ found, total }) {
    setText(this.count, `${found}/${total}`);
    this.node.classList.toggle('done', found === total);
    pop(this.node, 1.3);
  }

  show(level) {
    if (level === this.level) return;
    if (level > this.level && level > 1) pop(this.node, 1.1);
    this.level = level;
    this.node.dataset.level = level;
    this.bars.forEach((bar, i) => bar.classList.toggle('on', i < level));
  }

  update(world) {
    this.show(world.bossActive ? 0 : signal(world));
  }
}
