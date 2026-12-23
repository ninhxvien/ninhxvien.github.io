// The strip under the gauges: what to do next, prisoners, the clock.

import { clock, h, pop, setText } from '../dom.js';
import { icon } from '../icons.js';
import { Cell } from './gauges.js';
import { Radar } from './radar.js';

const LOOK = 0.25; // seconds between two looks at the state of the mission

export class Mission {
  constructor() {
    this.goalIcon = h('span');
    this.goalText = h('b');
    this.goal = h('div.chip.goal', this.goalIcon, this.goalText);
    this.saved = new Cell(h('b'));
    this.aboard = new Cell(h('em'), n => `+${n}`);
    this.pow = h('div.chip.pow', icon('prisoner'), this.saved.node, this.aboard.node);
    this.time = new Cell(h('b'), clock);
    this.watch = h('div.chip.watch', icon('clock'), this.time.node);
    this.radar = new Radar();
    this.node = h('div.mission', this.goal, this.pow, this.watch, this.radar.node);
  }

  start(world) {
    this.next = 0;
    this.symbol = '';
    this.gates = [...world.gates].sort((a, b) => b.y - a.y); // in the order the jeep meets them
    this.powers = world.enemies.filter(e => e.type === 'power_station');
    this.powGoal = world.objectives.find(o => o.id === 'pow');
    this.limit = world.objectives.find(o => o.id === 'time') ?? null;
    this.saved.format = n => `${n}/${this.powGoal?.need ?? world.totalPrisoners}`;
    this.saved.value = this.aboard.value = this.time.value = NaN;
    this.pow.classList.remove('done');
    this.watch.classList.toggle('race', !!this.limit);
    this.watch.classList.remove('late', 'hurry');
    this.radar.start(world);
  }

  /** The first gate still shut, or null when the way to the boss is open. */
  get shut() {
    for (const g of this.gates) if (!g.open) return g;
    return null;
  }

  update(world, dt) {
    if ((this.next -= dt) > 0) return;
    this.next = LOOK;
    const p = world.player;
    if (this.saved.set(p.extractedCount)) {
      if (p.extractedCount) pop(this.pow, 1.18);
      this.pow.classList.toggle('done', !!this.powGoal?.done);
    }
    if (this.aboard.set(p.cargo.length)) {
      this.aboard.node.hidden = !p.cargo.length;
      if (p.cargo.length) pop(this.aboard.node, 1.5);
    }
    this.radar.update(world);
    this.clock(world);
    this.showGoal(world);
  }

  clock(world) {
    const { limit } = this;
    const now = Math.floor(world.time);
    if (!limit || limit.failed) {
      this.time.set(now);
      if (limit?.failed) this.watch.classList.add('late');
      return;
    }
    const left = Math.max(0, limit.need - now);
    if (this.time.set(left) && left <= 30) this.watch.classList.add('hurry');
  }

  showGoal(world) {
    const gate = this.shut;
    let symbol = 'skull';
    let text = 'Reach the boss';
    if (gate) {
      const list = this.powers.filter(e => gate.powerIds?.includes(e.id));
      symbol = 'bolt';
      text = `Stations ${list.filter(e => e.dead).length}/${list.length}`;
    }
    this.goal.hidden = world.bossActive;
    if (symbol !== this.symbol) {
      this.symbol = symbol;
      this.goal.dataset.kind = symbol;
      this.goalIcon.replaceChildren(icon(symbol));
    }
    if (this.goalText.shownText !== text) {
      setText(this.goalText, text);
      pop(this.goal, 1.14);
    }
  }
}
