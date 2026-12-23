// Good news and numbers: damage dealt and taken, coins, healing, weapon upgrades, rescues, open
// gates. Numbers on one target are added up for a moment, so a fast gun shows one growing hit
// instead of a cloud of digits. Nothing here is wider than 90 units.

import { OVER, S } from '../sprites.js';
import { CARD, GROUND, rand } from './engine.js';
import { clamp, INK, TAU } from './shot/tools.js';

const HOLD = 0.2; // seconds of hits on one target that become one number
const BOSS_HOLD = 0.4;
const BIG = 60; // from here on a hit is shown at once
const LIFE = 0.5;
const CROWD = 14; // numbers on screen at a time
const SIDES = [-14, 0, 14];
const COLUMN = { high: 120, wide: 34, life: 0.35 };
const LIFT = { grav: -30 };
const SPARK = { grav: 420 };

const LOOK = {
  small: { size: 14, color: INK.white, life: LIFE, rise: 20, punch: 0.35, dx: 0 },
  medium: { size: 18, color: INK.paper, life: LIFE, rise: 24, punch: 0.55, dx: 0 },
  large: { size: 24, color: INK.hot, life: LIFE + 0.1, rise: 28, punch: 0.8, dx: 0 },
  crit: { size: 22, color: INK.gold, life: LIFE + 0.1, rise: 30, punch: 0.95, dx: 0 },
  boss: { size: 21, color: INK.paper, life: 0.6, rise: 26, punch: 0.5, dx: 0 },
  hurt: { size: 24, color: INK.redHot, life: 0.75, rise: 26, punch: 0.9, dx: 0 },
  coin: { size: 14, color: INK.gold, life: 0.55, rise: 24, punch: 0.4, dx: 0 },
  heal: { size: 18, color: INK.green, life: 0.85, rise: 32, punch: 0.6, dx: 0 },
  up: { size: 19, color: INK.gold, life: 1, rise: 36, punch: 0.9, dx: 0 },
  saved: { size: 19, color: INK.green, life: 0.8, rise: 34, punch: 0.8, dx: 0 },
};

export class Signals {
  constructor(fx) {
    this.fx = fx;
    this.sums = new Map(); // target -> { sum, from, x, y, z }
    this.born = new Float64Array(CROWD);
    this.columns = Array.from({ length: 4 }, () => ({ x: 0, z: 0, color: INK.gold, born: -9 }));
    this.reset();
  }

  reset() {
    this.sums.clear();
    this.born.fill(-9);
    this.nextNumber = this.nextColumn = this.side = 0;
    this.coins = 0;
    this.coinsFrom = 0;
    for (const c of this.columns) c.born = -9;
  }

  hear(e, world) {
    switch (e.type) {
      case 'damageText':
        this.number(e, world);
        break;
      case 'kill':
        this.flush(e.enemy);
        break;
      case 'pickup':
        this.pickup(e);
        break;
      case 'weaponUp':
        this.weaponUp(e);
        break;
      case 'secondWind':
        this.column(e.x, e.y, INK.cyan);
        this.pluses(e.x, e.y, 8);
        break;
      case 'revive':
        this.column(world.player.x, world.player.y, INK.green);
        this.pluses(world.player.x, world.player.y, 8);
        break;
      case 'rescue':
        this.ring(world.player.x, world.player.y, 24, 80, INK.green, INK.greenDark, 0.3);
        this.say('+1', world.player.x, 56, world.player.y, LOOK.saved);
        break;
      case 'extract':
        this.extract(e);
        break;
      case 'gateOpen':
        this.gate(e.gate);
        break;
    }
  }

  say(text, x, y, z, look) {
    this.fx.text.say(text, x, y, z, this.fx.now, look);
  }

  // ---------- numbers ----------

  number(e, world) {
    if (e.playerHit) {
      this.say(`-${Math.max(1, Math.round(e.value))}`, e.x, 48, e.y, LOOK.hurt);
    } else if (e.kind === 'coin') {
      if (!this.coins) this.coinsFrom = this.fx.now;
      this.coins += Number(e.value) || 0;
    } else if (e.kind === 'heal') {
      const heal = /^\+(\d+)/.exec(e.value);
      if (heal) this.say(`+${heal[1]} HP`, e.x, 50, e.y, LOOK.heal);
      else this.say('UPGRADE!', e.x, 58, e.y, LOOK.up); // the banner names the weapon
    } else {
      this.damage(e, world);
    }
  }

  damage(e, world) {
    const target = this.whose(e, world);
    const key = target ?? this;
    let s = this.sums.get(key);
    if (!s) this.sums.set(key, s = { sum: 0, from: this.fx.now, x: e.x, y: 46, z: e.y, boss: !!target?.isBoss });
    s.sum += e.value;
    s.x = target ? target.x : e.x;
    s.z = e.y;
    s.y = 46 + (target?.air > 0 ? this.fx.units.heightOf(target) : 0);
    if (e.crit) this.print(key, s, true);
    else if (!s.boss && s.sum >= BIG) this.print(key, s, false);
  }

  /** The event carries no target, only a place made from it: x within 8, y = top edge - 4. */
  whose(e, world) {
    let best = 7;
    let found = null;
    for (const t of world.near) {
      const dx = Math.max(0, Math.abs(t.x - e.x) - 8);
      const off = dx + Math.abs(t.y - t.r - 4 - e.y);
      if (off < best) {
        best = off;
        found = t;
      }
    }
    return found;
  }

  print(key, s, crit) {
    const { now } = this.fx;
    const value = Math.round(s.sum);
    const look = crit ? LOOK.crit : s.boss ? LOOK.boss : value >= 100 ? LOOK.large : value >= 30 ? LOOK.medium : LOOK.small;
    const slot = this.nextNumber % CROWD;
    if (now - this.born[slot] < LIFE && look === LOOK.small) return; // crowded: keep adding up
    this.born[slot] = now;
    this.nextNumber++;
    look.dx = SIDES[this.side++ % 3];
    this.say(crit ? `${value}!` : value, s.x, s.y, s.z, look);
    this.sums.delete(key);
  }

  flush(enemy) {
    const s = this.sums.get(enemy);
    if (!s) return;
    this.print(enemy, s, false);
    this.sums.delete(enemy);
  }

  after(world) {
    const { now } = this.fx;
    for (const [key, s] of this.sums) if (now - s.from >= (s.boss ? BOSS_HOLD : HOLD)) this.print(key, s, false);
    if (this.coins && now - this.coinsFrom >= HOLD) {
      this.say(`+${this.coins}`, world.player.x, 46, world.player.y, LOOK.coin);
      this.coins = 0;
    }
  }

  // ---------- rewards ----------

  ring(x, z, from, to, color, edge, life) {
    this.fx.engine.ground.add(GROUND.RING, x, 3, z, from, to, life, color, edge, 0.9);
  }

  sparks(x, y, z, n, color, edge, up = 220) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.4, 0.4);
      const v = rand(70, 170);
      this.fx.engine.cards.add(CARD.STREAK, x, y, z, Math.cos(a) * v, up * rand(0.7, 1.2), Math.sin(a) * v, 14, 4, rand(0.26, 0.4), color, edge, SPARK);
    }
  }

  column(x, z, color) {
    const c = this.columns[this.nextColumn++ % this.columns.length];
    c.x = x;
    c.z = z;
    c.color = color;
    c.born = this.fx.now;
  }

  weaponUp({ x, y }) {
    this.column(x, y, INK.gold);
    this.ring(x, y, 22, 84, INK.gold, INK.goldDark, 0.32);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      this.fx.engine.cards.add(CARD.CHEVRON, x + Math.cos(a) * 26, 12, y + Math.sin(a) * 26, 0, rand(110, 170), 0, 17, 13, rand(0.45, 0.6), INK.hot, INK.goldDark, { delay: i * 0.03 });
    }
  }

  pluses(x, z, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.3, 0.3);
      const out = rand(14, 30);
      this.fx.engine.cards.add(CARD.PLUS, x + Math.cos(a) * out, rand(14, 26), z + Math.sin(a) * out, 0, rand(56, 90), 0, 13, 9, rand(0.45, 0.65), INK.green, INK.greenDark, LIFT);
    }
  }

  pickup(e) {
    if (e.kind === 'coin') {
      this.sparks(e.x, 16, e.y, 5, INK.gold, INK.goldDark, 170);
    } else if (e.kind === 'heal') {
      this.pluses(e.x, e.y, 7);
      this.ring(e.x, e.y, 18, 62, INK.green, INK.greenDark, 0.3);
    } else {
      this.ring(e.x, e.y, 16, 70, INK.gold, INK.goldDark, 0.3);
      this.sparks(e.x, 18, e.y, 8, INK.hot, INK.goldDark);
    }
  }

  extract({ x, y, total }) {
    this.ring(x, y, 20, 70, INK.green, INK.greenDark, 0.32);
    this.sparks(x, 14, y, 6, INK.mint, INK.green, 300);
    if (total) this.say(`+${total}`, x, 70, y, LOOK.saved);
  }

  /** Two bars of light sweep along the gap and the posts spark. */
  gate(g) {
    const { cards } = this.fx.engine;
    const z = g.y + g.h / 2;
    for (const side of [-1, 1]) {
      cards.add(CARD.RAY, g.x + g.w / 2 - side * g.w * 0.45, 16, z, side, 0, 0, g.w * 0.9, 12, 0.4, INK.ice, INK.cyan);
      this.sparks(g.x + g.w / 2 + side * g.w * 0.5, 30, z, 8, INK.ice, INK.cyanDeep, 260);
    }
  }

  draw(world, rig, alpha, time) {
    for (const c of this.columns) {
      const u = (time - c.born) / COLUMN.life;
      if (u < 0 || u >= 1) continue;
      const wide = COLUMN.wide * clamp((1 - u) * 1.6, 0, 1);
      this.fx.sprites.along(OVER.MINE, S.TRAIL, c.x, COLUMN.high * 0.5, c.z, 0, -Math.PI / 2, COLUMN.high, wide, c.color, 0.75 * (1 - u), 1);
    }
  }
}
