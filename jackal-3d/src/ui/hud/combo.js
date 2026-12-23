// Kill chain at the right edge: how many, what it pays, how long it still lasts.

import { comboMultiplier, PLAYER_BASE } from '../../sim/data.js';
import { h, play, pop, setText } from '../dom.js';
import { Cell } from './gauges.js';

const FROM = 3;
const HEAT = [[20, 'blaze'], [12, 'hot'], [8, 'warm'], [0, 'calm']];
const PRAISE_TIME = 1.3;

export class Combo {
  constructor() {
    this.count = new Cell(h('b'));
    this.pay = new Cell(h('small'), m => (m > 1 ? `coins ×${m.toFixed(1)}` : 'combo'));
    this.bar = h('i');
    this.praise = h('em');
    this.node = h('div.combo', h('div.combo-count', this.count.node, h('span', 'kills')), h('div.combo-bar', this.bar), this.pay.node, this.praise);
    this.reset();
  }

  reset() {
    this.node.classList.remove('on');
    this.shown = false;
    this.left = 0;
    this.count.value = NaN;
    setText(this.praise, '');
  }

  cheer(text) {
    setText(this.praise, text);
    this.left = PRAISE_TIME;
    play(this.praise, [{ transform: 'scale(1.7)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], 170);
  }

  update(p, dt) {
    const on = p.combo >= FROM;
    if (on !== this.shown) {
      this.shown = on;
      this.node.classList.toggle('on', on);
    }
    if (this.left > 0 && (this.left -= dt) <= 0) setText(this.praise, '');
    if (!on) return;
    if (this.count.set(p.combo)) {
      pop(this.count.node, 1.35, 140);
      const heat = HEAT.find(([least]) => p.combo >= least)[1];
      if (heat !== this.heat) this.node.dataset.heat = this.heat = heat;
    }
    this.pay.set(p.comboMult ?? comboMultiplier(p.combo));
    this.bar.style.transform = `scaleX(${Math.round((p.comboTimer / PLAYER_BASE.comboWindow) * 100) / 100})`;
  }
}
