// Plays the game by itself for captures, measurements and the attract mode behind the title.
// Same route planning as test/bot.js, but step by step: sample(world) returns one frame of input.

import { clamp, dist } from '../sim/rng.js';

const CELL = 24;
const NEIGHBOURS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

export class Autopilot {
  constructor(world) {
    this.world = world;
    this.gates = '';
    this.frame = 0;
    this.way = { x: world.player.x, y: world.player.y };
    this.stuck = 0;
    this.last = { x: world.player.x, y: world.player.y };
    this.drafts = 0;
  }

  draft() {
    return this.drafts++ % 3;
  }

  buildGrid() {
    const w = this.world;
    this.cols = Math.ceil(w.width / CELL);
    this.rows = Math.ceil(w.height / CELL);
    this.blocked = new Uint8Array(this.cols * this.rows);
    const pad = w.player.r + 3;
    const mark = r => {
      for (let y = Math.max(0, Math.floor((r.y - pad) / CELL)); y <= Math.min(this.rows - 1, Math.floor((r.y + r.h + pad) / CELL)); y++) {
        for (let x = Math.max(0, Math.floor((r.x - pad) / CELL)); x <= Math.min(this.cols - 1, Math.floor((r.x + r.w + pad) / CELL)); x++) {
          this.blocked[y * this.cols + x] = 1;
        }
      }
    };
    for (const wall of w.walls) if (wall.blockMove) mark(wall);
    for (const g of w.gates) if (!g.open) mark(g);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const cx = (x + 0.5) * CELL;
        const cy = (y + 0.5) * CELL;
        if (cx < 44 || cx > w.width - 44 || cy < 52 || cy > w.height - 52) this.blocked[y * this.cols + x] = 1;
      }
    }
  }

  cell(x, y) {
    const c = clamp(Math.floor(x / CELL), 0, this.cols - 1);
    const r = clamp(Math.floor(y / CELL), 0, this.rows - 1);
    if (!this.blocked[r * this.cols + c]) return r * this.cols + c;
    for (let rad = 1; rad < 7; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const cc = c + dx;
          const rr = r + dy;
          if (cc >= 0 && rr >= 0 && cc < this.cols && rr < this.rows && !this.blocked[rr * this.cols + cc]) return rr * this.cols + cc;
        }
      }
    }
    return r * this.cols + c;
  }

  /** Next point on the shortest path from the jeep to the goal. */
  route(gx, gy) {
    const { cols, rows, blocked, world } = this;
    const from = this.cell(world.player.x, world.player.y);
    const goal = this.cell(gx, gy);
    const far = new Int32Array(cols * rows).fill(-1);
    const queue = [goal];
    far[goal] = 0;
    for (let i = 0; i < queue.length && far[from] < 0; i++) {
      const cur = queue[i];
      const cx = cur % cols;
      const cy = (cur / cols) | 0;
      for (const [dx, dy] of NEIGHBOURS) {
        const x = cx + dx;
        const y = cy + dy;
        const n = y * cols + x;
        if (x < 0 || y < 0 || x >= cols || y >= rows || blocked[n] || far[n] >= 0) continue;
        far[n] = far[cur] + 1;
        queue.push(n);
      }
    }
    if (far[from] < 0) return { x: gx, y: gy };
    let at = from;
    for (let s = 0; s < 3; s++) {
      let best = at;
      const cx = at % cols;
      const cy = (at / cols) | 0;
      for (const [dx, dy] of NEIGHBOURS) {
        const n = (cy + dy) * cols + cx + dx;
        if (far[n] >= 0 && far[n] < far[best]) best = n;
      }
      at = best;
    }
    return { x: ((at % cols) + 0.5) * CELL, y: (((at / cols) | 0) + 0.5) * CELL };
  }

  goal() {
    const w = this.world;
    const p = w.player;
    const f = this.frame;
    if (w.bossActive && !w.boss.dead) {
      const a = w.stage.bossArena;
      return {
        x: clamp(w.boss.x + Math.sin(f * 0.032) * 150, a.x + 80, a.x + a.w - 80),
        y: clamp(w.boss.y + 165 + Math.cos(f * 0.025) * 45, a.y + 90, (w.stage.sealY || 600) - 50),
      };
    }
    const shut = w.gates.filter(g => !g.open).sort((a, b) => b.y - a.y)[0];
    const minY = shut ? shut.y + shut.h : 0;
    const here = o => o.y >= minY;
    const near = list => list.sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y))[0];
    const pad = near(w.helipads.filter(here));
    const free = near(w.prisoners.filter(q => !q.rescued && !q.extracted && here(q)));
    const bunker = w.enemies.filter(e => e.type === 'prison_bunker' && !e.dead && here(e)).sort((a, b) => b.y - a.y)[0];
    const power = shut && w.enemies.find(e => !e.dead && shut.powerIds.includes(e.id));
    const onPad = pad && dist(p.x, p.y, pad.x, pad.y) < pad.r - 6;
    if (pad && p.cargo.length && (p.cargo.length >= p.maxCargo - 1 || (!free && (!bunker || bunker.y < pad.y - 300)))) return { ...pad, hold: onPad };
    if (free && p.cargo.length < p.maxCargo) return free;
    const target = bunker && (!power || bunker.y > power.y - 200) ? bunker : power ?? bunker;
    if (target) return { x: target.x, y: target.y + 120, hold: dist(p.x, p.y, target.x, target.y) < p.range - 20 };
    return { x: w.width / 2, y: w.stage.bossTriggerY - 60 };
  }

  sample() {
    const w = this.world;
    const p = w.player;
    const gates = w.gates.map(g => (g.open ? 1 : 0)).join('');
    if (!this.blocked || gates !== this.gates) {
      this.gates = gates;
      this.buildGrid();
    }
    const goal = this.goal();
    if (this.frame % 14 === 0 || dist(p.x, p.y, this.way.x, this.way.y) < 22) this.way = this.route(goal.x, goal.y);
    if (this.frame % 60 === 0) {
      this.stuck = dist(p.x, p.y, this.last.x, this.last.y) < 20 ? this.stuck + 1 : 0;
      this.last = { x: p.x, y: p.y };
    }
    this.frame++;
    const shaking = this.stuck > 2 ? 2.2 * Math.sin(this.frame * 0.05) : Math.sin(this.frame * 0.09) * 0.06;
    const a = Math.atan2(this.way.y - p.y, this.way.x - p.x) + shaking;
    const still = goal.hold && this.stuck < 6;
    const fighting = !!p.targetId || (w.bossActive && !w.boss.dead);
    return {
      moveX: still ? 0 : Math.cos(a),
      moveY: still ? 0 : Math.sin(a),
      heavy: fighting && p.heavyCd <= 0,
      skill: fighting && p.captainCd <= 0 && this.frame > 240,
      dash: fighting && this.frame % 420 === 200,
    };
  }
}
