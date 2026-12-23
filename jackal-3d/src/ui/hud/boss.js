// Boss plate: name, life with a notch where the second phase starts.

import { h, play, setText } from '../dom.js';
import { Bar } from './gauges.js';

const BIG_HIT = 60;
const FILL_TIME = 0.6; // the bar fills up when the boss drives in

export class BossBar {
  constructor() {
    this.name = h('b');
    this.phase = h('em', 'Enraged');
    this.bar = new Bar('boss-life');
    this.white = h('i.white');
    this.bar.node.append(this.white, h('i.notch'));
    this.node = h('div.boss.slab', h('div.boss-name', this.name, this.phase), this.bar.node);
    this.node.hidden = true;
  }

  reset() {
    this.node.hidden = true;
    this.node.classList.remove('rage', 'gone');
    this.boss = null;
    this.age = 0;
  }

  start(boss) {
    this.boss = boss;
    this.age = 0;
    this.hp = null;
    setText(this.name, boss.title);
    this.bar.set(0);
    this.node.hidden = false;
    play(this.node, [{ transform: 'translateY(-30px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 240);
  }

  rage() {
    this.node.classList.add('rage');
    play(this.node, [0, -3, 3, -3, 2, 0].map(x => ({ transform: `translateX(${x}px)` })), 220, { easing: 'linear' });
    play(this.phase, [1, 0.15, 1, 0.15, 1, 0.15, 1].map(opacity => ({ opacity })), 1200, { easing: 'linear' });
  }

  update(world, dt) {
    if (!this.boss) {
      if (!world.bossActive) return;
      this.start(world.boss); // also covers a HUD that missed the event
      if (world.boss.phase === 2) this.rage();
    }
    this.age += dt;
    const life = world.bossLife; // twins share one bar
    this.bar.set(life * Math.min(1, this.age / FILL_TIME));
    const hp = life * (world.boss.maxHp + (world.boss.partner?.maxHp ?? 0));
    if (this.hp - hp >= BIG_HIT) play(this.white, [{ opacity: 0.45 }, { opacity: 0 }], 90);
    this.hp = hp;
    if (world.bossDefeated && !this.node.classList.contains('gone')) this.node.classList.add('gone');
  }
}
