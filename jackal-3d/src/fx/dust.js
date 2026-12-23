// What moving things do to the ground: wheel dust and prints, skids, dashes, rotor wash, wreckage
// landing, gates grinding down. The look follows what the ground is there (stage.groundAt).

import { angleDiff } from '../sim/rng.js';
import { CARD, GROUND, PUFF, rand, rgb } from './engine.js';
import { RECIPES } from './blast/recipes.js';

const TAU = Math.PI * 2;
const PALE = rgb(0xfff1cf);
const DUSTY = rgb(0xcfa066);
const LEAF = [0.44, 0.58, 0.22];
const GRIT = [0.42, 0.31, 0.18];
const PRINT_EVERY = 13; // units between two pieces of a trail
const TELEPORT = 60; // a jump longer than this leaves no print
const FULL_SPEED = 3.4; // units per step at which wheels throw the most

/** How each ground answers: which balls, how many, how deep prints are, whether grass flies. */
const GROUNDS = {
  sand: { look: PUFF.DUST, dust: 1, print: 0.42 },
  earth: { look: PUFF.DUST, dust: 0.8, print: 0.46 },
  grass: { look: PUFF.DUST, dust: 0.6, print: 0.36, leaves: true },
  road: { look: PUFF.STONE, dust: 0.45, print: 0.18 },
  concrete: { look: PUFF.STONE, dust: 0.35, print: 0.14 },
  bridge: { look: PUFF.STONE, dust: 0.25, print: 0 },
  water: { look: PUFF.WATER, dust: 0, print: 0 },
};

/** Tracks of the enemy's vehicles: distance from the centre line, width of one print, half length, dust size. */
const TRACKED = {
  tank: { gauge: 17, width: 6, back: 26, size: 9 },
  rocket_tank: { gauge: 15, width: 5, back: 28, size: 8 },
  boss_bulldozer: { gauge: 48, width: 11, back: 56, size: 17 },
  boss_railtank: { gauge: 40, width: 11, back: 62, size: 16 },
  boss_citadel: { gauge: 58, width: 12, back: 52, size: 17 },
  boss_flame: { gauge: 29, width: 9, back: 46, size: 13 },
  boss_storm: { gauge: 29, width: 9, back: 46, size: 13 },
  raider: { gauge: 8, width: 3, back: 26, size: 8, tired: 4 },
};
const JEEP = { gauge: 15, width: 5, back: 17 };

const drift = { drag: 3, delay: 0 }; // reused by every wheel puff
const print = { length: 0, gauge: 0, width: 0, alpha: 0, skid: false, tail: 0, front: 0 };

/** Turn of the axle against the way driven; forwards and backwards are the same to a wheel. */
function axleTurn(heading, way) {
  const turn = angleDiff(way, heading);
  return Math.max(-1.1, Math.min(1.1, turn > Math.PI / 2 ? turn - Math.PI : turn < -Math.PI / 2 ? turn + Math.PI : turn));
}

export class Dust {
  constructor(fx) {
    this.fx = fx;
    this.movers = [];
  }

  reset(world) {
    const p = world.player;
    this.tick = 0;
    this.movers.length = 0; // enemy vehicles with the place of their last print
    this.scanned = 0;
    this.jeep = { x: p.x, z: p.y, heading: p.bodyAngle, load: 0, slow: 0, turn: p.bodyAngle };
  }

  after(world) {
    this.tick++;
    this.stepJeep(world.player);
    this.findMovers(world);
    for (const m of this.movers) this.stepTracked(m);
    if (this.tick % 9 === 0 && world.bossActive && world.boss?.type === 'boss_gunship' && !world.boss.dead) this.downwash(world.boss);
    if (this.tick % 4 === 0) for (const g of world.gates) if (g.openAnim > 0 && g.openAnim < 1) this.grind(g);
  }

  // ---------- the player ----------

  stepJeep(p) {
    const j = this.jeep;
    if (p.dead) return;
    const speed = Math.hypot(p.vx, p.vy);
    const way = p.reversing ? -1 : 1;
    const c = Math.cos(p.bodyAngle);
    const s = Math.sin(p.bodyAngle);
    const ground = GROUNDS[this.fx.groundAt(p.x, p.y)] ?? GROUNDS.sand;
    const turned = Math.abs(angleDiff(j.turn, p.bodyAngle));
    j.turn = p.bodyAngle;
    const dashing = p.dashTimer > 0;
    const sliding = turned > 0.09 && speed > 2;

    const x = p.x - c * JEEP.back * way;
    const z = p.y - s * JEEP.back * way;
    this.leaveTrail(j, x, z, JEEP, sliding || dashing ? Math.min(0.62, ground.print * 1.5) : ground.print, sliding || dashing, p.bodyAngle);

    if (dashing) this.dashTrail(p, x, z, ground);
    else if (ground.dust) {
      j.load += (speed / FULL_SPEED) * ground.dust * (sliding ? 2.6 : 1);
      if (j.load >= 4) {
        j.load = 0;
        const size = Math.min(1.15, 0.45 + (speed / FULL_SPEED) * 0.6) * (sliding ? 1.35 : 1);
        for (const side of [-1, 1]) this.wheel(ground, x - s * side * JEEP.gauge, z + c * side * JEEP.gauge, p.vx, p.vy, size);
      }
      // Pulling away and hard braking
      if (speed > 1.5 && j.slow < 0.5) this.kickUp(ground, x, z, -p.vx, -p.vy, 4);
      else if (speed < 1 && j.slow > 2.3) this.kickUp(ground, p.x + (p.vx + c * way) * 14, p.y + (p.vy + s * way) * 14, c * way * 2, s * way * 2, 4);
    }
    j.slow += (speed - j.slow) * (Math.abs(speed - j.slow) > 1 ? 0.2 : 0.35);
  }

  wheel(ground, x, z, vx, vy, size) {
    const { puffs, chips } = this.fx.engine;
    drift.delay = rand(0, 0.03);
    puffs.add(ground.look, x + rand(-2, 2), 3, z + rand(-2, 2), vx * 12 + rand(-16, 16), rand(18, 34), vy * 12 + rand(-16, 16), 3.6 * size, 10.5 * size, rand(0.32, 0.46), drift);
    if (ground.leaves && Math.random() < 0.7) chips.add(x, 3, z, vx * -14 + rand(-40, 40), rand(70, 130), vy * -14 + rand(-40, 40), 3.6, 0.8, 2, LEAF, 0.7);
  }

  kickUp(ground, x, z, vx, vy, n) {
    for (let i = 0; i < n; i++) {
      drift.delay = i * 0.02;
      this.fx.engine.puffs.add(ground.look, x + rand(-14, 14), 3, z + rand(-8, 8), vx * 26 + rand(-40, 40), rand(20, 40), vy * 26 + rand(-40, 40), 5, 14, rand(0.36, 0.5), drift);
    }
  }

  /** The jeep outruns its own dust: a wall of it behind, and streaks along the way. */
  dashTrail(p, x, z, ground) {
    const { puffs, cards } = this.fx.engine;
    const c = Math.cos(p.dashAngle);
    const s = Math.sin(p.dashAngle);
    if (ground.dust) {
      for (const side of [-1, 1]) {
        drift.delay = 0;
        puffs.add(ground.look, x - s * side * 13, 4, z + c * side * 13, -s * side * 60 - c * 40, rand(24, 50), c * side * 60 - s * 40, 5, rand(12, 17), rand(0.36, 0.5), drift);
      }
    }
    if (p.dashTimer % 2 === 0) {
      const side = rand(-20, 20);
      cards.add(CARD.STREAK, x - s * side, rand(10, 30), z + c * side, c * 260, 0, s * 260, 46, 4, 0.16, PALE, DUSTY);
    }
  }

  // ---------- the enemy's vehicles ----------

  /** Units pushed into the world during a fight are found here too. */
  findMovers(world) {
    for (; this.scanned < world.enemies.length; this.scanned++) {
      const e = world.enemies[this.scanned];
      const spec = TRACKED[e.type];
      if (spec) this.movers.push({ e, spec, x: e.x, z: e.y, heading: e.angle, wait: 0, tired: spec.tired ?? (e.isBoss ? 5 : 10) });
    }
  }

  stepTracked(m) {
    const { e, spec } = m;
    if (e.dead || !e.moving || !this.fx.sees(e.x, e.y, 80)) return;
    const c = Math.cos(e.angle);
    const s = Math.sin(e.angle);
    const x = e.x - c * spec.back * 0.6;
    const z = e.y - s * spec.back * 0.6;
    const ground = GROUNDS[this.fx.groundAt(e.x, e.y)] ?? GROUNDS.sand;
    this.leaveTrail(m, x, z, spec, ground.print, false, e.angle);
    const ramming = e.attack?.kind === 'ram';
    if (--m.wait > 0 || !ground.dust) return;
    m.wait = ramming ? 3 : m.tired;
    if (this.fx.blasts.pyro.crowd() > (ramming ? 2 : 0)) return;
    const size = spec.size * (ramming ? 1.4 : 1);
    for (const side of [-1, 1]) {
      drift.delay = 0;
      this.fx.engine.puffs.add(ground.look, e.x - c * spec.back - s * side * spec.gauge, 4, e.y - s * spec.back + c * side * spec.gauge, -c * 30 + rand(-14, 14), rand(20, 44), -s * 30 + rand(-14, 14), size * 0.4, size * rand(0.9, 1.2), rand(0.4, 0.56), drift);
      if (ramming) { // the blade ploughs
        this.fx.engine.chips.add(e.x + c * 62 - s * side * rand(10, 46), 4, e.y + s * 62 + c * side * rand(10, 46), -s * side * rand(60, 160), rand(120, 260), c * side * rand(60, 160), 6, 4, 5, GRIT, 1);
      }
    }
  }

  /** One print per PRINT_EVERY units, laid along the way really driven. */
  leaveTrail(last, x, z, { gauge, width }, alpha, skid, heading) {
    const dx = x - last.x;
    const dz = z - last.z;
    const d = Math.hypot(dx, dz);
    if (d < PRINT_EVERY) return;
    if (alpha && d < TELEPORT) {
      print.length = d;
      print.gauge = gauge;
      print.width = width;
      print.alpha = alpha;
      print.skid = skid;
      const way = Math.atan2(dz, dx);
      print.tail = axleTurn(last.heading, way);
      print.front = axleTurn(heading, way);
      this.fx.decals.track(x - dx / 2, z - dz / 2, way, print);
    }
    last.x = x;
    last.z = z;
    last.heading = heading;
  }

  // ---------- single events ----------

  hear(e, world) {
    if (e.type === 'chopperDust') this.rotorWash(e.x, e.y);
    else if (e.type === 'dash') this.launch(e, world.player);
    else if (e.type === 'hatch') this.ring(e.x, e.y, 7, 13, 90, [4, 10]);
  }

  launch({ x, y, angle }) {
    const ground = GROUNDS[this.fx.groundAt(x, y)] ?? GROUNDS.sand;
    const { puffs, ground: cards } = this.fx.engine;
    for (let i = 0; i < 8; i++) { // a fan straight back
      const a = angle + Math.PI + (i / 7 - 0.5) * 1.7;
      const v = rand(150, 260);
      drift.delay = 0;
      puffs.add(ground.dust ? ground.look : PUFF.WATER, x + Math.cos(a) * 14, 4, y + Math.sin(a) * 14, Math.cos(a) * v, rand(16, 46), Math.sin(a) * v, 6, rand(13, 19), rand(0.38, 0.54), drift);
    }
    cards.add(GROUND.RING, x, 3, y, 14, 58, 0.22, PALE, DUSTY, 0.6);
  }

  rotorWash(x, z) {
    if (!this.fx.sees(x, z, 80)) return;
    const { puffs, chips, ground } = this.fx.engine;
    this.ring(x, z, 7, 45, 260, [7, 19]);
    ground.add(GROUND.RING, x, 3, z, 50, 122, 0.4, PALE, DUSTY, 0.35);
    if (puffs.alive() < 120) for (let i = 0; i < 2; i++) {
      const a = rand(0, TAU);
      chips.add(x + Math.cos(a) * 50, 4, z + Math.sin(a) * 50, Math.cos(a) * 220, rand(60, 140), Math.sin(a) * 220, 3, 2, 3, GRIT, 0.6);
    }
  }

  /** The gunship hovers low: its rotor blows the dust out in a ring. */
  downwash({ x, y }) {
    if (!this.fx.sees(x, y, 60) || this.fx.engine.puffs.alive() > 150) return;
    this.ring(x, y, 5, 58, 250, [6, 16]);
    this.fx.engine.ground.add(GROUND.RING, x, 3, y, 60, 128, 0.42, PALE, DUSTY, 0.3);
  }

  /** One foot of the spider comes down. */
  footfall(x, z, k) {
    if (!this.fx.sees(x, z, 20)) return;
    if (this.fx.groundAt(x, z) === 'water') {
      this.fx.engine.ground.add(GROUND.RIPPLE, x, 3, z, 6, 30 * k, 0.5, PALE, DUSTY, 0.6);
      return;
    }
    this.ring(x, z, k > 1 ? 6 : 2, 5, 70 * k, [3, 8 * k]);
    if (k > 1) this.fx.engine.ground.add(GROUND.RING, x, 3, z, 8, 44, 0.24, PALE, DUSTY, 0.6);
  }

  ring(x, z, n, radius, speed, [r0, r1], look = null) {
    const ground = GROUNDS[this.fx.groundAt(x, z)] ?? GROUNDS.sand;
    const turn = rand(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + rand(-0.2, 0.2);
      drift.delay = rand(0, 0.04);
      this.fx.engine.puffs.add(look ?? ground.look, x + Math.cos(a) * radius, 4, z + Math.sin(a) * radius, Math.cos(a) * speed, rand(10, 34), Math.sin(a) * speed, r0, r1 * rand(0.85, 1.15), rand(0.42, 0.56), drift);
    }
  }

  /** A gate sinks into the ground: dust along its foot. */
  grind(g) {
    if (!this.fx.sees(g.x + g.w / 2, g.y + g.h / 2, 120)) return;
    const long = g.w >= g.h;
    const n = Math.max(3, Math.round((long ? g.w : g.h) / 34));
    for (let i = 0; i < n; i++) {
      const t = (i + Math.random()) / n;
      const side = i % 2 ? 1 : -1;
      drift.delay = rand(0, 0.05);
      const x = long ? g.x + t * g.w : g.x + g.w / 2 + side * g.w * 0.5;
      const z = long ? g.y + g.h / 2 + side * g.h * 0.5 : g.y + t * g.h;
      this.fx.engine.puffs.add(PUFF.STONE, x, 4, z, long ? rand(-20, 20) : side * 70, rand(16, 40), long ? side * 70 : rand(-20, 20), 5, rand(11, 16), rand(0.4, 0.56), drift);
    }
  }

  /** A turret, a plate or a body comes down. speed in units per step. */
  landed(f, speed) {
    if (speed < 1.6 || !this.fx.sees(f.x, f.z, 40)) return;
    if (this.fx.groundAt(f.x, f.z) === 'water') {
      this.fx.blasts.pyro.play(RECIPES.water, f.x, f.z, { scale: f.heavy ? 0.5 : 0.3, mark: false, light: false });
      return;
    }
    const hard = Math.min(1, speed / 6);
    if (f.heavy || f.roof >= 60) {
      this.ring(f.x, f.z, 7, 12, 110 + 70 * hard, [5, 13]);
      this.fx.engine.ground.add(GROUND.RING, f.x, 3, f.z, 12, 46, 0.2, PALE, DUSTY, 0.4 * hard);
    } else if (f.lie === 'side') {
      this.ring(f.x, f.z, 4, 5, 90 * hard + 20, [4, 10]);
    } else {
      this.ring(f.x, f.z, 3, 4, 70, [3, 7]);
    }
  }
}
