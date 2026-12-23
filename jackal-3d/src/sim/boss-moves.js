// Attacks of the bosses that only exist in 3D: the gunship, the spider and the twins. Same rules as bosses.js:
// boss.attack carries the geometry, the view draws the warning from it, and what is drawn is what hurts.

import { damagePlayer } from './damage.js';
import { dropReticle, fireEnemyBullet, makeEnemy } from './enemies.js';
import { ATTACKS, addBeam, aimAt, arenaBox, begin, cos, dropBeams, fired, mortar, note, readAhead, sin } from './boss-kit.js';
import { angleDiff, clamp, dist, hyp, moveAngleTowards, rayToBox } from './rng.js';

const RUN_LEAD = 100; // the gun run hits the ground this far ahead of the gunship
const LINK_R = 175;

const minions = (world, type) => world.enemies.reduce((n, e) => n + (e.minion && e.type === type && !e.dead ? 1 : 0), 0);

function throwJeep(world, x, y, force) {
  const p = world.player;
  const a = Math.atan2(p.y - y, p.x - x);
  p.knockX = cos(a) * force;
  p.knockY = sin(a) * force;
  p.dashTimer = 0;
}

function release(world, b, type, x, y, kx, ky, cool) {
  const box = arenaBox(world);
  const e = makeEnemy(world, { type, x: clamp(x, box.x0, box.x1), y: clamp(y, box.y0, box.y1), minion: true });
  e.knockX = kx;
  e.knockY = ky;
  e.cool = cool;
  world.enemies.push(e);
  return e;
}

/** A lane from the gunship through the jeep and on. */
function runLane(world, b, a) {
  const box = arenaBox(world);
  a.angle = aimAt(b, world.player);
  const end = rayToBox(clamp(b.x, box.x0 - 59, box.x1 + 59), clamp(b.y, box.y0 - 59, box.y1 + 59), a.angle, { x0: box.x0 - 60, y0: box.y0 - 60, x1: box.x1 + 60, y1: box.y1 + 60 });
  a.long = Math.min(end.len, 720);
  a.x0 = b.x;
  a.y0 = b.y;
  a.x1 = b.x + cos(a.angle) * a.long;
  a.y1 = b.y + sin(a.angle) * a.long;
}

Object.assign(ATTACKS, {
  // ---------- gunship ----------

  /** Lines up for a gun run; the lane follows the jeep, then locks. */
  strafe: {
    start(world, b, a) {
      a.width = 86;
      a.lock = Math.round(a.dur * 0.56);
      runLane(world, b, a);
    },
    step(world, b, a) {
      if (a.t <= a.lock) runLane(world, b, a);
      b.angle = moveAngleTowards(b.angle, a.angle, 0.16);
      if (a.t === a.lock) note(world, b, 'strafe', 'fire');
    },
    end(world, b, a) {
      const { angle, x0, y0, x1, y1, width, long } = a;
      begin(world, b, 'gunrun', Math.ceil(long / (b.phase === 2 ? 9.4 : 8.4)), { angle, x0, y0, x1, y1, width, long, front: 0 });
    },
  },

  gunrun: {
    start(world) {
      world.events.push({ type: 'sfx', name: 'bossCharge' });
    },
    step(world, b, a) {
      const p = world.player;
      const k = a.t / a.dur;
      b.x = a.x0 + (a.x1 - a.x0) * k;
      b.y = a.y0 + (a.y1 - a.y0) * k;
      b.angle = moveAngleTowards(b.angle, a.angle, 0.2);
      b.moving = true;
      a.front = Math.min(a.long, a.long * k + RUN_LEAD);
      const dx = p.x - a.x0;
      const dy = p.y - a.y0;
      const along = dx * cos(a.angle) + dy * sin(a.angle);
      const aside = Math.abs(dy * cos(a.angle) - dx * sin(a.angle));
      if (aside < a.width / 2 + 3 && Math.abs(along - a.front) < 26) damagePlayer(world, 21 * world.tune.dmg, 'boss_strafe', a.angle);
      if (a.t % 3 === 0) {
        world.events.push({ type: 'strafeHit', x: a.x0 + cos(a.angle) * a.front, y: a.y0 + sin(a.angle) * a.front, angle: a.angle, width: a.width });
        b.fireAnim = 16;
      }
      if (a.t % 6 === 0) world.events.push({ type: 'sfx', name: 'gunrun' });
    },
    end(world, b) {
      if (b.combo <= 0) return;
      b.combo--;
      begin(world, b, 'strafe', 40);
    },
  },

  /** One stream of rounds that sweeps across the jeep, with holes to slip through. */
  sweep: {
    start(world, b, a) {
      a.warn = 32;
      a.passes = b.phase === 2 ? 2 : 1;
      a.pass = 84;
      a.dur = a.warn + a.passes * a.pass + 8;
      a.dir = world.rng.next() < 0.5 ? -1 : 1;
      a.mid = aimAt(b, world.player);
      a.half = 0.95;
      a.angle = a.mid - a.dir * a.half;
    },
    step(world, b, a) {
      if (a.t <= a.warn) {
        a.mid = aimAt(b, world.player) + readAhead(world, b, 14);
        a.angle = a.mid - a.dir * a.half;
      } else {
        const t = a.t - a.warn;
        const n = Math.min(a.passes - 1, Math.floor(t / a.pass));
        const k = clamp((t - n * a.pass) / a.pass, 0, 1);
        const dir = n % 2 ? -a.dir : a.dir;
        a.angle = a.mid + dir * a.half * (2 * k - 1);
        if (a.t % 3 === 0 && (a.t / 3) % 7 < (b.dense ? 5 : 4)) {
          fireEnemyBullet(world, b.x + cos(a.angle) * 50, b.y + sin(a.angle) * 50, a.angle, 4, 13, 'enemy_orb', { source: 'boss_sweep', life: 130 });
          if ((a.t / 3) % 7 < 1) fired(world, b, a.angle, 'enemy_orb');
          else b.fireAnim = 16;
        }
      }
      b.turretAngle = a.angle;
    },
  },

  /** Two rows of rockets across the way the jeep is going, each row with a hole. */
  salvo: {
    start(world, b, a) {
      a.warn = 26;
      a.cols = 5;
      a.gap = 80;
      a.dur = a.warn + 2 * a.cols * 4 + 24;
      a.holes = [world.rng.int(1, 3), world.rng.int(1, 3)];
    },
    step(world, b, a) {
      const p = world.player;
      if (a.t === a.warn) {
        const moving = hyp(p.vx, p.vy) > 1;
        a.angle = moving ? Math.atan2(p.vy, p.vx) : aimAt(b, p) + Math.PI;
        a.x = p.x;
        a.y = p.y;
      }
      const k = (a.t - a.warn) / 4;
      if (k < 0 || k % 1 || k >= 2 * a.cols) return;
      const row = Math.floor(k / a.cols);
      const col = k % a.cols;
      if (col !== a.holes[row]) {
        const ahead = row ? 165 : 30;
        const aside = (col - (a.cols - 1) / 2) * a.gap;
        mortar(world, b, a.x + cos(a.angle) * ahead - sin(a.angle) * aside, a.y + sin(a.angle) * ahead + cos(a.angle) * aside, 44, 58, 22);
      }
      if (k % 2 === 0) fired(world, b, b.angle, 'shell', 'rocket');
    },
  },

  /** Lets hunter drones out of the side doors, four at most. */
  drones: {
    start(world, b, a) {
      a.dur = 56;
      a.left = Math.min(2 + (b.phase === 2 ? 1 : 0), 4 - minions(world, 'hunter'));
    },
    step(world, b, a) {
      if (a.t < 18 || (a.t - 18) % 10 || a.left <= 0) return;
      const side = a.left % 2 ? 1 : -1;
      const e = release(world, b, 'hunter', b.x - sin(b.angle) * side * 40, b.y + cos(b.angle) * side * 40, -sin(b.angle) * side * 6, cos(b.angle) * side * 6, 70 + a.left * 30);
      e.sx = 0;
      a.left--;
      note(world, b, 'drones', 'fire');
    },
  },

  // ---------- spider ----------

  /** Bursts of needles, fast and narrow, aimed where the jeep is circling to. */
  needles: {
    start(world, b, a) {
      a.warn = 26;
      a.bursts = b.phase === 2 ? 4 : 3;
      a.step = 28;
      a.count = 3 + b.dense;
      a.dur = a.warn + a.bursts * a.step;
    },
    step(world, b, a) {
      const k = a.t - a.warn;
      if (k < 0 || k >= a.bursts * a.step) return;
      const at = k % a.step;
      if (at === 0) a.aim = aimAt(b, world.player) + readAhead(world, b, 20);
      if (at % 4 || at > 8) return; // three quick ones in a row
      const side = at === 4 ? 1 : -1;
      for (let i = 0; i < a.count; i++) {
        const ang = a.aim + (i - (a.count - 1) / 2) * 0.3;
        fireEnemyBullet(world, b.x + cos(ang) * 44 - sin(ang) * side * 8, b.y + sin(ang) * 44 + cos(ang) * side * 8, ang, 4.2, 9, 'enemy_orb', { r: 4.5, source: 'boss_needle' });
      }
      if (at === 0) fired(world, b, a.aim, 'enemy_orb');
    },
  },

  /** Crouches; the landing ring follows the jeep, then locks. */
  leap: {
    start(world, b, a) {
      a.r = 92;
      a.lock = Math.round(a.dur * 0.66);
      a.x0 = b.x;
      a.y0 = b.y;
      a.x1 = b.x;
      a.y1 = b.y;
    },
    step(world, b, a) {
      const p = world.player;
      if (a.t <= a.lock) {
        const box = arenaBox(world);
        const lead = 16 * world.tune.iq;
        const x = clamp(p.x + p.vx * lead, box.x0, box.x1);
        const y = clamp(p.y + p.vy * lead, box.y0, box.y1);
        const d = dist(b.x, b.y, x, y) || 1;
        const k = Math.min(1, 520 / d);
        a.x1 = b.x + (x - b.x) * k;
        a.y1 = b.y + (y - b.y) * k;
      }
      if (a.t === a.lock) note(world, b, 'leap', 'fire');
      b.angle = moveAngleTowards(b.angle, Math.atan2(a.y1 - b.y, a.x1 - b.x), 0.12);
    },
    end(world, b, a) {
      begin(world, b, 'pounce', 32, { x0: b.x, y0: b.y, x1: a.x1, y1: a.y1, r: a.r });
    },
  },

  /** In the air, then down: the ring hurts, and a ring of needles flies out. */
  pounce: {
    start(world) {
      world.events.push({ type: 'sfx', name: 'spiderJump' });
    },
    step(world, b, a) {
      const k = a.t / a.dur;
      b.x = a.x0 + (a.x1 - a.x0) * k;
      b.y = a.y0 + (a.y1 - a.y0) * k;
      b.lift = Math.sin(Math.PI * k);
      b.moving = true;
    },
    end(world, b, a) {
      const p = world.player;
      b.lift = 0;
      const angle = Math.atan2(p.y - b.y, p.x - b.x);
      if (dist(p.x, p.y, b.x, b.y) < a.r + p.r * 0.4 && damagePlayer(world, 25 * world.tune.dmg, 'boss_leap', angle)) throwJeep(world, b.x, b.y, 10);
      const n = 10 + b.dense * 2;
      const turn = world.rng.range(0, 1);
      for (let i = 0; i < n; i++) {
        const ang = turn + (i / n) * Math.PI * 2;
        fireEnemyBullet(world, b.x + cos(ang) * 60, b.y + sin(ang) * 60, ang, 2.6, 9, 'enemy_orb', { life: 120, source: 'boss_needle' });
      }
      world.events.push({ type: 'slam', x: b.x, y: b.y, r: a.r, boss: b });
      if (p.dead) return;
      if (b.combo > 0) {
        b.combo--;
        begin(world, b, 'leap', 38);
      } else begin(world, b, 'stun', 62);
    },
  },

  /** For a jeep that sits right in front of it: rears up and comes down with the front legs. */
  stomp: {
    start(world, b, a) {
      a.r = 138;
      a.hit = 36;
      a.dur = 54;
    },
    step(world, b, a) {
      if (a.t !== a.hit) return;
      const p = world.player;
      if (dist(p.x, p.y, b.x, b.y) < a.r + p.r * 0.4 && damagePlayer(world, 25 * world.tune.dmg, 'boss_stomp', Math.atan2(p.y - b.y, p.x - b.x))) throwJeep(world, b.x, b.y, 13);
      world.events.push({ type: 'slam', x: b.x, y: b.y, r: a.r, boss: b });
      note(world, b, 'stomp', 'fire');
    },
  },

  /** The hatch on its back opens: crawlers, six at most. */
  brood: {
    start(world, b, a) {
      a.dur = 66;
      a.left = Math.min(3 + b.dense, 6 - minions(world, 'crawler'));
    },
    step(world, b, a) {
      if (a.t < 24 || a.t % 7 || a.left <= 0) return;
      const ang = b.angle + Math.PI + (a.left - 2) * 0.55;
      const e = release(world, b, 'crawler', b.x + cos(ang) * 46, b.y + sin(ang) * 46, cos(ang) * 7, sin(ang) * 7, 0);
      e.angle = ang;
      a.left--;
      note(world, b, 'brood', 'fire');
    },
  },

  /** Webs on and around the way the jeep is going. */
  web: {
    start(world, b, a) {
      a.warn = 24;
      a.count = 3 + (b.phase === 2 ? 1 : 0);
      a.dur = a.warn + a.count * 9 + 20;
    },
    step(world, b, a) {
      const k = (a.t - a.warn) / 9;
      if (k < 0 || k % 1 || k >= a.count) return;
      const p = world.player;
      const box = arenaBox(world);
      const side = k % 2 ? 1 : -1;
      const lead = k === 0 ? 8 : 42;
      const off = k === 0 ? 0 : side * (50 + 20 * k);
      const r = dropReticle(world, clamp(p.x + p.vx * lead + (k ? off : 0), box.x0, box.x1), clamp(p.y + p.vy * lead - (k > 1 ? 55 : 0), box.y0, box.y1), 60, 48, 0, 'web', b);
      r.web = true;
      fired(world, b, aimAt(b, p), 'web', 'webSpit');
    },
  },

  // ---------- twins ----------

  /** A cone of fire that turns after the jeep, slower than the jeep can circle. */
  flame: {
    start(world, b, a) {
      a.warn = 38;
      a.dur = a.warn + 96;
      a.angle = aimAt(b, world.player);
      a.half = 0.36;
      a.long = 205;
      a.reach = 0;
    },
    step(world, b, a) {
      const p = world.player;
      const turn = a.t < a.warn - 10 ? 0.09 : b.phase === 2 ? 0.0165 : 0.0125;
      a.angle = moveAngleTowards(a.angle, aimAt(b, p), turn);
      b.turretAngle = a.angle;
      const d = dist(b.x, b.y, p.x, p.y);
      if (d > 125) {
        const box = arenaBox(world);
        b.angle = moveAngleTowards(b.angle, a.angle, 0.03);
        b.x = clamp(b.x + cos(b.angle) * 0.95, box.x0, box.x1);
        b.y = clamp(b.y + sin(b.angle) * 0.95, box.y0, box.y1);
        b.moving = true;
      }
      if (a.t < a.warn) return;
      if (a.t === a.warn) fired(world, b, a.angle, 'flame', 'bossFlame');
      a.reach = Math.min(a.long, (a.t - a.warn) * 10);
      b.fireAnim = 16;
      if (d < a.reach + 6 && Math.abs(angleDiff(a.angle, aimAt(b, p))) < a.half) damagePlayer(world, 11 * world.tune.dmg, 'boss_flame', a.angle);
      if ((a.t - a.warn) % 26 === 25) {
        const ang = a.angle + world.rng.range(-0.25, 0.25);
        world.addEmber(b.x + cos(ang) * a.long * 0.85, b.y + sin(ang) * a.long * 0.85, 30, 150, 9 * world.tune.dmg);
      }
    },
  },

  /** Fire bombs: the ground goes on burning where they land. */
  firebombs: {
    start(world, b, a) {
      a.warn = 24;
      a.count = 3 + b.dense + (b.phase === 2 ? 1 : 0);
      a.dur = a.warn + a.count * 13 + 14;
    },
    step(world, b, a) {
      const k = (a.t - a.warn) / 13;
      if (k < 0 || k % 1 || k >= a.count) return;
      const p = world.player;
      const lead = [4, 34, 18, 48, 28][k % 5];
      mortar(world, b, p.x + p.vx * lead + world.rng.range(-24, 24), p.y + p.vy * lead + world.rng.range(-24, 24), 42, 56, 19).ember = true;
      fired(world, b, -Math.PI / 2, 'shell');
    },
  },

  /** Lightning walks away from the tank along a line through the jeep: step out of the line. */
  bolts: {
    start(world, b, a) {
      a.warn = 20;
      a.lines = b.phase === 2 ? 3 : 1 + (b.dense ? 1 : 0);
      a.count = 6;
      a.dur = a.warn + a.lines * 22 + 40;
    },
    step(world, b, a) {
      const k = (a.t - a.warn) / 22;
      if (k < 0 || k % 1 || k >= a.lines) return;
      const p = world.player;
      const aim = aimAt(b, p) + (k ? readAhead(world, b, 26) + (k % 2 ? 0.12 : -0.12) : 0);
      for (let i = 0; i < a.count; i++) {
        const r = 82 + i * 72;
        dropReticle(world, b.x + cos(aim) * r, b.y + sin(aim) * r, 39, 34 + i * 6, 20, 'bolt', b);
      }
      fired(world, b, aim, 'beam', 'zap');
    },
  },

  /** Both twins: a beam between them turns round the place where the jeep was. */
  link: {
    start(world, b, a) {
      const mate = b.partner;
      const p = world.player;
      const box = arenaBox(world);
      a.warn = 64;
      a.dur = a.warn + 170;
      a.cx = clamp(p.x, box.x0 + LINK_R, box.x1 - LINK_R);
      a.cy = clamp(p.y, box.y0 + LINK_R, box.y1 - LINK_R);
      a.angle = Math.atan2(b.y - mate.y, b.x - mate.x);
      a.spin = (world.rng.next() < 0.5 ? -1 : 1) * (0.0118 + 0.0012 * b.dense);
      a.from = [b.x, b.y, mate.x, mate.y];
      a.width = 20;
      a.beam = addBeam(world, b, { width: a.width, warn: true, life: a.dur + 1, damage: 20, source: 'boss_beam' });
      stretch(b, a);
      begin(world, mate, 'linked', a.dur, {});
    },
    step(world, b, a) {
      const mate = b.partner;
      const k = Math.min(1, a.t / (a.warn - 8));
      const ease = k * k * (3 - 2 * k);
      if (a.t > a.warn) a.angle += a.spin * Math.min(1, (a.t - a.warn) / 30);
      const c = cos(a.angle) * LINK_R;
      const s = sin(a.angle) * LINK_R;
      place(b, a.from[0] + (a.cx + c - a.from[0]) * ease, a.from[1] + (a.cy + s - a.from[1]) * ease);
      place(mate, a.from[2] + (a.cx - c - a.from[2]) * ease, a.from[3] + (a.cy - s - a.from[3]) * ease);
      b.turretAngle = moveAngleTowards(b.turretAngle, a.angle + Math.PI, 0.2);
      mate.turretAngle = moveAngleTowards(mate.turretAngle, a.angle, 0.2);
      if (a.t === a.warn) {
        a.beam.warn = false;
        fired(world, b, a.angle + Math.PI, 'beam', 'bossBeam');
      }
      stretch(b, a);
    },
    end(world, b) {
      dropBeams(world, b);
      const mate = b.partner;
      if (mate.attack) {
        note(world, mate, mate.attack.kind, 'end');
        mate.attack = null;
      }
      begin(world, b, 'stun', 70);
      begin(world, mate, 'stun', 70);
    },
  },

  linked: {},
});

function place(b, x, y) {
  const dx = x - b.x;
  const dy = y - b.y;
  const v = hyp(dx, dy);
  b.x = x;
  b.y = y;
  if (v < 0.2) return;
  b.moving = true;
  b.angle = moveAngleTowards(b.angle, Math.atan2(dy, dx), 0.12);
}

function stretch(b, a) {
  const mate = b.partner;
  const ang = Math.atan2(mate.y - b.y, mate.x - b.x);
  a.beam.x0 = b.x + cos(ang) * 34;
  a.beam.y0 = b.y + sin(ang) * 34;
  a.beam.x1 = mate.x - cos(ang) * 34;
  a.beam.y1 = mate.y - sin(ang) * 34;
}
