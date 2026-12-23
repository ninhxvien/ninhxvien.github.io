// Teaching by doing: five one-line tips, each shown the first time it matters and gone for good once
// the player has done the thing.

import { OPTIONS } from '../../config.js';
import { h, play, setText } from '../dom.js';
import { icon } from '../icons.js';

const LEAST = 1.6; // seconds a tip stays readable even if the player is quick
const MOST = 14;
const PAUSE = 1.4; // quiet time between two tips

const TIPS = [
  { id: 'move', touch: 'Touch and drag to drive', keys: 'Drive with WASD or the arrow keys', symbol: 'jeep' },
  { id: 'fire', touch: 'The gun aims and fires by itself. Get close', symbol: 'gun' },
  { id: 'rocket', touch: 'Hold the red button to fire rockets', keys: 'Hold Space to fire rockets', symbol: 'he_rocket', mark: 'heavy' },
  { id: 'dash', touch: 'Tap the blue button to dash through fire', keys: 'Press Shift to dash through fire', symbol: 'dash', mark: 'dash' },
  { id: 'secret', touch: 'Something is hidden here. More bars: closer', symbol: 'chest' },
  { id: 'rescue', touch: 'Take the prisoners to the helipad', symbol: 'heli' },
];

export class Tips {
  constructor(hud) {
    this.hud = hud;
    this.symbol = h('span');
    this.text = h('b');
    this.node = h('div.tip-line', this.symbol, this.text);
    this.tip = null;
  }

  start(world) {
    this.world = world;
    this.close();
    this.quiet = 1.8; // the title card goes first
    this.done = new Set();
    this.due = new Set(['move']);
    this.kills = 0;
    this.from = { x: world.player.x, y: world.player.y };
  }

  get seen() {
    return this.hud.save.data.seen;
  }

  hear(e) {
    switch (e.type) {
      case 'muzzle': this.due.add('fire'); break;
      case 'kill':
        if (++this.kills === 1) this.done.add('fire');
        if (this.kills === 4) this.due.add('rocket');
        break;
      case 'heavyFire': this.done.add('rocket'); break;
      case 'playerHit': this.due.add('dash'); break;
      case 'dash': this.done.add('dash'); break;
      case 'rescue': this.due.add('rescue'); break;
      case 'secret': this.done.add('secret'); break;
      case 'extract': this.done.add('rescue'); break;
      default:
    }
  }

  update(p, dt) {
    if (OPTIONS.auto) return;
    if (this.hud.mission.radar.level >= 2) this.due.add('secret');
    if (!this.done.has('move') && Math.hypot(p.x - this.from.x, p.y - this.from.y) > 90) this.done.add('move');
    if (this.tip) {
      this.age += dt;
      if ((this.done.has(this.tip.id) && this.age > LEAST) || this.age > MOST) this.finish();
      return;
    }
    if ((this.quiet -= dt) > 0 || this.world.bossActive) return;
    for (const tip of TIPS) {
      if (this.seen[tip.id] || !this.due.has(tip.id)) continue;
      if (this.done.has(tip.id)) this.remember(tip.id); // found out alone
      else this.open(tip);
      return;
    }
  }

  open(tip) {
    this.tip = tip;
    this.age = 0;
    this.symbol.replaceChildren(icon(tip.symbol));
    setText(this.text, (!OPTIONS.touch && tip.keys) || tip.touch);
    this.node.classList.add('on');
    this.mark(tip.mark, true);
  }

  finish() {
    this.remember(this.tip.id);
    if (this.done.has(this.tip.id)) {
      this.symbol.replaceChildren(icon('check'));
      play(this.symbol, [{ transform: 'scale(1.8)' }, { transform: 'scale(1)' }], 220);
      this.hud.sound('ui.tap');
    }
    this.quiet = PAUSE;
    this.close();
  }

  close() {
    if (this.tip) this.mark(this.tip.mark, false);
    this.tip = null;
    this.node.classList.remove('on');
  }

  /** Lights up the button the tip talks about. */
  mark(name, on) {
    if (name) this.hud.actions[name].node.classList.toggle('teach', on);
  }

  remember(id) {
    this.seen[id] = true;
    this.hud.save.write();
  }
}
