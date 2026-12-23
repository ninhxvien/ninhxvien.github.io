// Arrows at the edge of the screen towards what matters and cannot be seen: prisoners, power
// stations, the helipad when somebody is aboard, the boss.

import { h } from '../dom.js';
import { icon } from '../icons.js';

const KINDS = ['prisoner', 'bolt', 'heli', 'skull'];
const PRISON_REACH = 1500; // prisons further away than this are not worth a detour yet
const SEEN = 0.9; // inside this share of the view a target needs no arrow
const EDGE = { side: 27, top: 150, bottom: 178 }; // pixels at a 390 wide phone, clear of gauges and buttons
const CORNER = { width: 128, bottom: 250, lower: 20 }; // the kill chain lives there; it moves down in a boss fight
const LOOK = 0.2;

export class Arrows {
  constructor(mission, combo) {
    this.mission = mission;
    this.combo = combo;
    this.items = KINDS.map(kind => {
      const point = h('i.point');
      const node = h(`div.arrow.${kind}`, point, icon(kind));
      return { kind, node, point, target: null, on: false };
    });
    this.node = h('div.arrows', this.items.map(a => a.node));
    this.next = 0;
  }

  start(world) {
    this.prisons = world.enemies.filter(e => e.type === 'prison_bunker');
    this.next = 0;
    for (const a of this.items) a.target = null;
  }

  /** above, below: the notch and the home bar. */
  resize(width, height, above, below) {
    this.width = width;
    this.height = height;
    this.above = above;
    this.below = below;
    this.unit = Math.max(0.8, Math.min(1.28, width / 390, height / 700));
  }

  aim(world) {
    const p = world.player;
    const nearest = (list, ok, reach = Infinity) => {
      let best = null;
      let least = reach;
      for (const e of list) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < least && ok(e)) {
          best = e;
          least = d;
        }
      }
      return best;
    };
    const fight = world.bossActive;
    const gate = this.mission.shut;
    const [prison, power, pad, boss] = this.items;
    const done = world.bossDefeated;
    prison.target = fight || done || p.cargo.length >= p.maxCargo ? null : nearest(this.prisons, e => !e.dead, PRISON_REACH);
    power.target = fight || !gate ? null : nearest(this.mission.powers, e => !e.dead && gate.powerIds?.includes(e.id));
    pad.target = p.cargo.length && !fight ? nearest(world.helipads, () => true) : null;
    boss.target = !done && (fight || !gate) ? world.boss : null;
  }

  update(world, view, dt) {
    if ((this.next -= dt) <= 0) {
      this.next = LOOK;
      this.aim(world);
    }
    const cx = (view.x0 + view.x1) / 2;
    const cz = (view.z0 + view.z1) / 2;
    const { width: w, height: hgt, unit } = this;
    const left = EDGE.side * unit;
    const top = EDGE.top * unit + this.above;
    const bottom = hgt - EDGE.bottom * unit - this.below;
    const cornerX = w - CORNER.width * unit;
    const cornerY = (CORNER.bottom + (world.bossActive ? CORNER.lower : 0)) * unit + this.above;
    for (const a of this.items) {
      const t = a.target;
      const sx = t ? (t.x - cx) / ((view.x1 - view.x0) / 2) : 0;
      const sy = t ? (t.y - cz) / ((view.z1 - view.z0) / 2) : 0;
      const on = !!t && Math.max(Math.abs(sx), Math.abs(sy)) > SEEN;
      if (on !== a.on) {
        a.on = on;
        a.node.classList.toggle('on', on);
      }
      if (!on) continue;
      // From the middle of the free area towards the target, until the first edge
      const mx = w / 2;
      const my = (top + bottom) / 2;
      const dx = sx * (w / 2);
      const dy = sy * (hgt / 2);
      const k = Math.min((mx - left) / Math.max(1e-3, Math.abs(dx)), (my - top) / Math.max(1e-3, Math.abs(dy)));
      let x = Math.round((mx + dx * k) * 2) / 2;
      let y = Math.round((my + dy * k) * 2) / 2;
      if (this.combo.shown && x > cornerX && y < cornerY) {
        if (y < top + 1) x = cornerX;
        else y = cornerY;
      }
      if (x === a.x && y === a.y) continue;
      a.x = x;
      a.y = y;
      a.node.style.transform = `translate3d(${x}px,${y}px,0)`;
      a.point.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(2)}rad)`;
    }
  }
}
