// The bosses: plans, choice of attack, driving, phases, and the attacks of the three oldest. The attacks of the gunship,
// the spider and the twins are in boss-moves.js.
//
// Each boss has a plan (attacks with rests), changes phase at 50% hp and has a weak moment. A clever boss (tune.iq) leaves
// its plan for the attack that suits what the player is doing. The twins share one life bar and take turns; when one falls
// the other goes into phase 2.
// The running attack is boss.attack = { kind, t, dur, ...geometry }; the view draws telegraphs from it.

import { BULLET_CAP_PHASE2, bossToughness } from './data.js';
import { damageEnemy, damagePlayer, spawnPickup } from './damage.js';
import { fireEnemyBullet, makeEnemy, pushEnemyMuzzle } from './enemies.js';
import { ATTACKS, addBeam, aimAt, arenaBox, begin, cos, dropBeams, fired, mortar, note, readAhead, screenBox, sin } from './boss-kit.js';
import './boss-moves.js';
import { angleDiff, clamp, dist, hyp, moveAngleTowards, rayToBox, segDist } from './rng.js';
import { firepower } from './weapons.js';

const ENTER = 90;
const PHASE = 50;
const RAIL_LOCK = 0.7;
const RAM_MAX = 620;

// What each boss does, in order. Phase 2 opens with its new attack.
const PLANS = {
  boss_bulldozer: { 1: ['fan', 'missiles', 'charge'], 2: ['charge', 'fan', 'missiles', 'charge', 'fan'] },
  boss_railtank: { 1: ['rail', 'spiral', 'ring', 'fan'], 2: ['rail', 'spiral', 'ring'] },
  boss_citadel: { 1: ['carpet', 'wall', 'drop'], 2: ['cross', 'wall', 'carpet', 'drop'] },
  boss_gunship: { 1: ['sweep', 'strafe', 'salvo'], 2: ['strafe', 'drones', 'salvo', 'sweep'] },
  boss_spider: { 1: ['needles', 'leap', 'brood'], 2: ['leap', 'web', 'needles', 'brood'] },
  boss_flame: { 1: ['flame', 'firebombs', 'charge'], 2: ['charge', 'flame', 'firebombs'] },
  boss_storm: { 1: ['bolts', 'rail', 'fan'], 2: ['rail', 'bolts', 'fan'] },
};
const JOINT_EVERY = 4; // every fourth attack of the twins is one they do together

// How much an attack is worth against what the player is doing now (1 = as good as any). s: d = distance,
// still = stays in one place, circling = drives round the boss.
const WORTH = {
  fan: s => (s.circling ? 1.5 : 1),
  missiles: s => (s.still ? 1.4 : 1),
  charge: s => (s.still ? 1.7 : s.d > 170 ? 1.2 : 0.8),
  rail: s => (s.still ? 1.7 : s.circling ? 0.8 : 1.2),
  spiral: s => (s.d < 170 ? 1.6 : 0.9),
  ring: s => (s.d < 170 ? 1.4 : 1),
  carpet: s => (s.still ? 1.6 : 1),
  wall: s => (s.circling ? 1.4 : 1),
  cross: s => (s.d < 190 ? 1.5 : 1),
  strafe: s => (s.still ? 1.6 : 1.1),
  sweep: s => (s.circling ? 0.8 : 1.3),
  salvo: s => (s.circling ? 1.5 : 1),
  needles: s => (s.d > 180 ? 1.3 : 1),
  leap: s => (s.still || s.d > 210 ? 1.6 : 1),
  web: s => (s.circling ? 1.7 : 1),
  flame: s => (s.d < 230 ? 1.6 : 0.6),
  firebombs: s => (s.still ? 1.6 : 1),
  bolts: s => (s.circling ? 0.9 : 1.3),
};
const REST = { 1: 46, 2: 32 };
const AIMS = new Set(['rail', 'sweep', 'flame', 'link', 'linked']); // attacks that turn the turret themselves
// Attacks that leave the boss open afterwards: kind -> stun frames
const TIRED = { boss_railtank: { ring: 70 }, boss_citadel: { cross: 85, drop: 60 }, boss_gunship: { salvo: 78 } };

/** partner: the twin that is already there. */
export function spawnBoss(world, def, partner = null) {
  const variant = world.stageIndex >= 3 ? 2 : 1;
  const e = makeEnemy(world, { id: partner ? 'boss2' : 'boss', type: def.type, x: def.x, y: def.y, arenaOnly: true });
  if (partner) {
    partner.partner = e;
    partner.x -= 110;
    e.x += 110;
  }
  const arena = world.stage.bossArena;
  return Object.assign(e, {
    variant,
    dense: (variant === 2 ? 1 : 0) + (world.hard ? 1 : 0), // 0-2: more bullets, more shells, shorter rests
    invul: true, // until it has driven in
    vuln: 1, // damage multiplier, above 1 while stunned
    attack: null,
    patternIdx: 0,
    rest: 0,
    combo: 0, // charges still to come in a row
    side: -1, // -1 stays above the jeep, 1 below
    partner,
    lift: 0, // 0-1: how high a jump has taken it
    orbit: 0, // how fast the jeep drives round it, radians per frame, smoothed
    bearing: null,
    last: null, // the attack before this one
    scored: null, // the attack that hit the jeep last
    usedAt: {}, // attack -> count of attacks at its last use
    attacks: 0,
    solo: 0, // attacks of the twins since the last one they did together
    joint: false, // which of the two joint attacks was the last
    avenge: false,
    y: arena ? arena.y + 60 : def.y,
  });
}

// ---------- attacks: start / step (every frame, a.t from 1 to a.dur) / end (may begin the next attack) ----------

Object.assign(ATTACKS, {
  enter: {
    start(world, b, a) {
      const box = arenaBox(world);
      a.toY = clamp(world.player.y - 390, box.y0 + 90, box.y1);
      a.fromY = Math.min(b.y, Math.max(box.y0 - 40, a.toY - 430));
      b.y = a.fromY;
      b.angle = Math.PI / 2;
      const box2 = b.partner ? 110 : 0;
      b.x = clamp(world.player.x + (b.id === 'boss2' ? box2 : -box2), box.x0, box.x1);
    },
    step(world, b, a) {
      const k = a.t / a.dur;
      b.y = a.fromY + (a.toY - a.fromY) * (1 - (1 - k) * (1 - k));
      b.moving = true;
    },
    end(world, b) {
      b.invul = false;
      b.rest = 24;
    },
  },

  phase: {
    end(world, b) {
      b.invul = false;
      b.rest = 14;
    },
  },

  /** Two guns take turns: each volley fills the gaps of the one before. */
  fan: {
    start(world, b, a) {
      a.volleys = b.phase === 2 ? 5 : 4;
      a.count = (b.type === 'boss_railtank' || b.partner ? 4 : 5) + b.dense; // the twins are two
      a.dur = 28 + a.volleys * 20;
    },
    step(world, b, a) {
      const k = (a.t - 28) / 20;
      if (k < 0 || k % 1 || k >= a.volleys) return;
      const side = k % 2 ? 1 : -1;
      const aim = aimAt(b, world.player) + readAhead(world, b, 16);
      const gap = 1.15 / a.count;
      const x = b.x + cos(aim) * 30 - sin(aim) * 17 * side;
      const y = b.y + sin(aim) * 30 + cos(aim) * 17 * side;
      for (let i = 0; i < a.count; i++) {
        const off = (i - (a.count - 1) / 2 + side * 0.25) * gap;
        fireEnemyBullet(world, x, y, aim + off, b.phase === 2 ? 3.7 : 3.2, 15, 'enemy_orb', { source: 'boss_fan' });
      }
      fired(world, b, aim, 'enemy_orb');
    },
  },

  /** Two homing missiles, then shells that walk after the jeep. */
  missiles: {
    start(world, b, a) {
      a.shells = 3 + (b.phase === 2 ? 1 : 0) + b.dense;
      a.dur = 52 + a.shells * 14;
    },
    step(world, b, a) {
      const p = world.player;
      if (a.t === 28) {
        const aim = aimAt(b, p);
        const n = b.phase === 2 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          fireEnemyBullet(world, b.x, b.y, aim + (i - (n - 1) / 2) * 1.1, 3.0, 20, 'missile', { source: 'boss_missile' });
        }
        fired(world, b, aim, 'missile', 'rocket');
      }
      const k = (a.t - 38) / 14;
      if (k >= 0 && k % 1 === 0 && k < a.shells) {
        const lead = k % 2 ? 26 : 0;
        mortar(world, b, p.x + p.vx * lead + world.rng.range(-30, 30), p.y + p.vy * lead + world.rng.range(-30, 30), 46, 58);
        fired(world, b, -Math.PI / 2, 'shell');
      }
    },
  },

  /** Wind-up: the lane follows the jeep for the first half, then it is fixed. */
  charge: {
    start(world, b, a) {
      a.width = 100;
      a.lock = Math.round(a.dur * 0.5);
      a.x0 = b.x;
      a.y0 = b.y;
      aimLane(world, b, a);
    },
    step(world, b, a) {
      if (a.t <= a.lock) aimLane(world, b, a);
      b.angle = moveAngleTowards(b.angle, a.angle, 0.14);
      if (a.t === a.lock) note(world, b, 'charge', 'fire');
    },
    end(world, b, a) {
      const speed = b.phase === 2 ? 10 : 9;
      const { angle, x0, y0, x1, y1, width } = a;
      begin(world, b, 'ram', Math.max(1, Math.ceil(dist(x0, y0, x1, y1) / speed)), { angle, x0, y0, x1, y1, width });
    },
  },

  ram: {
    start(world, b, a) {
      b.angle = a.angle;
      world.events.push({ type: 'sfx', name: 'bossCharge' });
    },
    step(world, b, a) {
      const k = a.t / a.dur;
      b.x = a.x0 + (a.x1 - a.x0) * k;
      b.y = a.y0 + (a.y1 - a.y0) * k;
      b.moving = true;
      ramJeep(world, b, a);
      if (b.type === 'boss_flame') {
        if (a.t % 9 === 4) world.addEmber(b.x - cos(a.angle) * 30, b.y - sin(a.angle) * 30, 28, 170, 9 * world.tune.dmg);
      } else if (b.phase === 2 && a.t % 11 === 5 && minesAlive(world) < 8) {
        world.enemies.push(makeEnemy(world, { type: 'landmine', x: b.x - cos(a.angle) * 40, y: b.y - sin(a.angle) * 40, minion: true }));
      }
    },
    end(world, b) {
      if (b.combo > 0) {
        b.combo--;
        begin(world, b, 'charge', 32);
      } else {
        begin(world, b, 'stun', 85);
      }
    },
  },

  /** The weak moment: stands still and takes more damage. */
  stun: {
    start(world, b) {
      b.vuln = 1.4;
      b.aimProgress = 0;
      world.events.push({ type: 'stun', boss: b, x: b.x, y: b.y });
    },
    end(world, b) {
      b.vuln = 1;
      b.rest = 20;
    },
  },

  /** The aim line follows, locks at 70%, then the beam is there at once. */
  rail: {
    start(world, b, a) {
      a.shots = b.phase === 2 ? 3 : 1;
      a.each = b.phase === 2 ? 62 : 90; // from the lock to the beam: 27 frames, 18 for the quick ones
      a.dur = a.shots * a.each + 16;
      a.shot = 0;
      a.width = 26;
      a.lead = 0;
      world.events.push({ type: 'sfx', name: 'sniperLock' });
    },
    step(world, b, a) {
      if (a.shot >= a.shots) return;
      const p = world.player;
      const k = (a.t - a.shot * a.each) / a.each;
      b.aimProgress = Math.min(1, Math.max(0.01, k));
      if (k < RAIL_LOCK) {
        // Follow-up shots cut off the way the jeep is running
        b.aimX = p.x + p.vx * a.lead;
        b.aimY = p.y + p.vy * a.lead;
      }
      const aim = Math.atan2(b.aimY - b.y, b.aimX - b.x);
      b.turretAngle = moveAngleTowards(b.turretAngle, aim, 0.2);
      a.x0 = b.x + cos(aim) * 40;
      a.y0 = b.y + sin(aim) * 40;
      const end = rayToBox(clamp(b.x, 1, world.width - 1), b.y, aim, screenBox(world));
      a.x1 = end.x;
      a.y1 = end.y;
      if (k < 1) return;
      b.turretAngle = aim;
      railShot(world, b, a, aim);
      b.aimProgress = 0;
      a.shot++;
      a.lead = a.shot % 2 ? 16 : 6;
      if (a.shot < a.shots) world.events.push({ type: 'sfx', name: 'sniperLock' });
    },
    end(world, b) {
      b.aimProgress = 0;
    },
  },

  /** Two rotating arms with regular holes; phase 2 turns both ways. */
  spiral: {
    start(world, b, a) {
      a.dur = b.phase === 2 ? 200 : 170;
      a.angle = world.rng.range(0, Math.PI * 2);
      a.dir = world.rng.next() < 0.5 ? 1 : -1;
      a.every = 6 - b.dense;
    },
    step(world, b, a) {
      const k = (a.t - 30) / a.every;
      if (k < 0 || k % 1) return;
      a.angle += 0.22 * a.dir;
      if (k % 9 >= 6) return;
      const back = b.phase === 2 && k % 2 === 1;
      const base = back ? -a.angle : a.angle;
      for (let arm = 0; arm < 2; arm++) {
        const ang = base + arm * Math.PI;
        fireEnemyBullet(world, b.x + cos(ang) * 36, b.y + sin(ang) * 36, ang, 2.8, 14, 'enemy_orb', { life: 150, source: 'boss_spiral' });
      }
      if (k % 3 === 0) fired(world, b, base, 'enemy_orb');
    },
  },

  /** Missiles in all directions. They turn in slowly and can be shot down. */
  ring: {
    start(world, b, a) {
      a.count = (b.phase === 2 ? 6 : 5) + b.dense;
      a.angle = world.rng.range(0, Math.PI * 2);
      a.dur = 70;
    },
    step(world, b, a) {
      if (a.t !== 36) return;
      for (let i = 0; i < a.count; i++) {
        const ang = a.angle + (i / a.count) * Math.PI * 2;
        fireEnemyBullet(world, b.x + cos(ang) * 36, b.y + sin(ang) * 36, ang, 2.8, 20, 'missile', { life: 190, turnRate: 0.021, source: 'boss_missile' });
      }
      fired(world, b, a.angle, 'missile', 'rocket');
    },
  },

  /** Rows of shells across the screen with one safe lane. */
  carpet: {
    start(world, b, a) {
      a.rows = 3;
      a.gap = 86;
      a.step = b.phase === 2 ? 26 : 32;
      a.dur = 24 + a.rows * a.step + 40;
      // Lane next to the jeep, never on it: standing still is always wrong
      a.lane = (world.rng.next() < 0.5 ? -1 : 1) * (b.dense && world.rng.next() < 0.5 ? 2 : 1);
      const box = arenaBox(world);
      a.x = world.player.x;
      if (a.x + a.lane * a.gap < box.x0 || a.x + a.lane * a.gap > box.x1) a.lane = -a.lane;
      a.y = world.player.y;
    },
    step(world, b, a) {
      const k = (a.t - 24) / a.step;
      if (k < 0 || k % 1 || k >= a.rows) return;
      const box = arenaBox(world);
      let shift = b.phase === 2 && k === 2 ? Math.sign(a.lane) : 0; // the last row moves the lane on
      const laneX = a.x + (a.lane + shift) * a.gap;
      if (laneX < box.x0 || laneX > box.x1) shift = 0;
      const y = a.y + [-88, 0, 88][k];
      for (let c = -3; c <= 3; c++) {
        // Shells past the edge would be clamped back onto a lane next to it
        const inside = a.x + c * a.gap > box.x0 - 40 && a.x + c * a.gap < box.x1 + 40;
        if (inside && c !== a.lane + shift) mortar(world, b, a.x + c * a.gap, y, 45, 64);
      }
      fired(world, b, -Math.PI / 2, 'shell');
    },
  },

  /** Walls of orbs across the screen; the hole moves from wall to wall. */
  wall: {
    start(world, b, a) {
      a.walls = (b.phase === 2 ? 4 : 3);
      a.step = b.phase === 2 ? 54 : 64;
      a.dur = 30 + a.walls * a.step;
      a.x = world.player.x;
      a.hole = world.rng.int(-2, 2);
      a.dir = Math.sign(world.player.y - b.y) || 1;
    },
    step(world, b, a) {
      const k = (a.t - 30) / a.step;
      if (k < 0 || k % 1 || k >= a.walls) return;
      const down = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const holeW = b.dense ? 1.5 : 2; // the view draws the coming wall with the same rule
      for (let i = -7; i <= 7; i++) {
        if (Math.abs(i - a.hole) <= holeW) continue;
        fireEnemyBullet(world, a.x + i * 40, b.y + a.dir * 34, down, 2.9, 12, 'enemy_orb', { life: 220, source: 'boss_wall' });
      }
      fired(world, b, down, 'enemy_orb');
      const next = a.hole + (world.rng.next() < 0.5 ? -1 : 1) * (b.dense ? 2 : world.rng.int(2, 3));
      a.hole = Math.abs(next) > 5 ? a.hole - Math.sign(next) * 3 : next;
      a.x += clamp(world.player.x - a.x, -80, 80);
    },
  },

  /** Soldiers jump out of the pods, five alive at most. */
  drop: {
    start(world, b, a) {
      a.dur = 56;
      a.left = Math.min(b.dense ? 4 : 3, 5 - world.enemies.reduce((n, e) => n + (e.minion && e.infantry && !e.dead ? 1 : 0), 0));
    },
    step(world, b, a) {
      if (a.t < 20 || a.t % 9 || a.left <= 0) return;
      const side = a.left % 2 ? 1 : -1;
      const box = arenaBox(world);
      const kind = [null, 'shotgun', 'shield'][world.rng.int(0, b.phase)] ?? null;
      const e = makeEnemy(world, {
        type: kind ? 'bazooka_soldier' : 'soldier',
        visual: kind,
        x: clamp(b.x + side * 62, box.x0, box.x1),
        y: clamp(b.y + 20 + a.left * 8, box.y0, box.y1),
        minion: true,
      });
      e.knockX = side * 5; // the jump
      e.cool = 50;
      world.enemies.push(e);
      a.left--;
      note(world, b, 'drop', 'fire');
    },
  },

  /** Four beams turning slowly: thin warning lines first, then the jeep has to circle with them. */
  cross: {
    start(world, b, a) {
      a.warn = 45;
      a.dur = a.warn + 150;
      a.angle = aimAt(b, world.player) + Math.PI / 4;
      a.spin = (world.rng.next() < 0.5 ? -1 : 1) * (b.dense ? 0.0125 : 0.0105);
      a.width = 22;
      a.beams = [];
      for (let i = 0; i < 4; i++) {
        const beam = addBeam(world, b, { width: a.width, warn: true, life: a.dur + 1, damage: 20, source: 'boss_beam' });
        a.beams.push(beam);
      }
      turnCross(b, a);
    },
    step(world, b, a) {
      if (a.t === a.warn) {
        for (const beam of a.beams) beam.warn = false;
        fired(world, b, a.angle, 'beam', 'bossBeam');
      }
      if (a.t > a.warn) a.angle += a.spin * Math.min(1, (a.t - a.warn) / 30);
      turnCross(b, a);
    },
    end(world, b) {
      dropBeams(world, b);
    },
  },
});

function aimLane(world, b, a) {
  a.angle = aimAt(b, world.player);
  const end = rayToBox(b.x, b.y, a.angle, arenaBox(world));
  const len = Math.min(end.len, RAM_MAX);
  a.x1 = b.x + cos(a.angle) * len;
  a.y1 = b.y + sin(a.angle) * len;
}

/** Contact during a ram: one hit, and the jeep is thrown clear to the side it is on. */
function ramJeep(world, b, a) {
  const p = world.player;
  const reach = b.solidR + p.r;
  if (a.hit || p.dashInv > 0 || dist(b.x, b.y, p.x, p.y) > reach + 2) return;
  a.hit = true;
  damagePlayer(world, 32 * world.tune.dmg, 'boss_ram', a.angle);
  const box = arenaBox(world);
  let side = Math.sign((p.x - b.x) * -sin(a.angle) + (p.y - b.y) * cos(a.angle)) || 1;
  const outX = p.x - sin(a.angle) * side * 90;
  const outY = p.y + cos(a.angle) * side * 90;
  if (outX < box.x0 - 20 || outX > box.x1 + 20 || outY < box.y0 - 20 || outY > box.y1 + 20) side = -side;
  p.knockX = -sin(a.angle) * side * 14 + cos(a.angle) * 4;
  p.knockY = cos(a.angle) * side * 14 + sin(a.angle) * 4;
  p.dashTimer = 0;
}

const minesAlive = world => world.enemies.reduce((n, e) => n + (e.type === 'landmine' && e.minion && !e.dead ? 1 : 0), 0);

function railShot(world, b, a, aim) {
  addBeam(world, b, { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1, width: a.width, life: 16, hot: 3, damage: 26, source: 'boss_rail' });
  // It cuts through the boss's own infantry and mines too
  for (const e of world.near) {
    if (e.dead || e === b || (!e.infantry && e.tier < 3)) continue;
    if (segDist(e.x, e.y, a.x0, a.y0, a.x1, a.y1) <= a.width / 2 + e.r) damageEnemy(world, e, 200, false, { cause: 'lightning', angle: aim });
  }
  b.fireAnim = 16;
  b.x -= cos(aim) * 5;
  b.y -= sin(aim) * 5;
  pushEnemyMuzzle(world, b, a.x0, a.y0, aim, 'beam', true);
  note(world, b, 'rail', 'fire');
  world.events.push({ type: 'sfx', name: 'sniperFire' });
}

function turnCross(b, a) {
  for (let i = 0; i < 4; i++) {
    const ang = a.angle + i * Math.PI * 0.5;
    const beam = a.beams[i];
    beam.x0 = b.x + cos(ang) * 30;
    beam.y0 = b.y + sin(ang) * 30;
    beam.x1 = b.x + cos(ang) * 470;
    beam.y1 = b.y + sin(ang) * 470;
  }
}

// ---------- driving ----------

const HOLD = { boss_bulldozer: 205, boss_railtank: 200, boss_citadel: 200, boss_spider: 185 }; // distance kept above or below the jeep
const STILL = new Set(['charge', 'stun', 'phase', 'cross', 'wall', 'enter', 'ram', 'strafe', 'gunrun', 'leap', 'pounce', 'stomp', 'brood', 'flame', 'link', 'linked']);

/** Keeps the fight on screen: hangs above (or below) the jeep and sways; slower than the jeep, so the player sets the distance. */
function driveBoss(world, b) {
  if (b.attack && STILL.has(b.attack.kind)) {
    b.vx = 0;
    b.vy = 0;
    return;
  }
  if (b.fly) return flyBoss(world, b);
  if (b.partner) return driveTwin(world, b);
  const p = world.player;
  const box = arenaBox(world);
  const hold = HOLD[b.type];
  if (p.y + b.side * hold < box.y0) b.side = 1;
  else if (p.y + b.side * hold > box.y1) b.side = -1;

  const spider = b.type === 'boss_spider';
  const rail = b.type === 'boss_railtank' || spider; // these run from side to side
  if (rail && --b.strafeT <= 0) {
    b.strafe = -b.strafe;
    b.strafeT = world.rng.int(70, 120);
  }
  const sway = rail ? b.strafe * 170 : sin(world.frame * 0.013) * 90;
  const tx = clamp(p.x + sway, box.x0, box.x1);
  const ty = clamp(p.y + b.side * hold, box.y0, box.y1);
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = hyp(dx, dy);
  const far = d > 420 ? 1.8 : 1; // catches up when the jeep runs away
  const speed = Math.min(d * 0.05, b.speed * far * (b.phase === 2 ? 1.25 : 1) * (b.attack?.kind === 'rail' ? 0.4 : 1));
  b.vx += ((d > 1 ? (dx / d) * speed : 0) - b.vx) * 0.08;
  b.vy += ((d > 1 ? (dy / d) * speed : 0) - b.vy) * 0.08;
  // Stops at the jeep instead of shoving it
  const reach = b.solidR + p.r + 2;
  if (dist(b.x + b.vx, b.y + b.vy, p.x, p.y) < reach) {
    const n = Math.atan2(p.y - b.y, p.x - b.x);
    const toward = b.vx * cos(n) + b.vy * sin(n);
    if (toward > 0) {
      // What is left slides it round the jeep
      b.vx -= cos(n) * toward;
      b.vy -= sin(n) * toward;
    }
  }
  b.x = clamp(b.x + b.vx, box.x0, box.x1);
  b.y = clamp(b.y + b.vy, box.y0, box.y1);
  const v = hyp(b.vx, b.vy);
  if (v < 0.15) return;
  b.moving = true;
  b.walkPhase += v * 0.12;
  // The rail-tank shows its side while it strafes, the others face where they drive
  const heading = spider ? aimAt(b, p) : rail ? (b.vx >= 0 ? 0 : Math.PI) : Math.atan2(b.vy, b.vx);
  if (Math.abs(angleDiff(b.angle, heading)) > 0.05) b.angle = moveAngleTowards(b.angle, heading, 0.045);
}

/** Hangs in the air above the jeep, swinging from side to side, nose always towards it. */
function flyBoss(world, b) {
  const p = world.player;
  const box = arenaBox(world);
  if (p.y + b.side * 215 < box.y0 - 50) b.side = 1;
  else if (p.y + b.side * 215 > box.y1) b.side = -1;
  const gx = clamp(p.x + sin(world.frame * 0.012) * 175, box.x0 - 20, box.x1 + 20);
  const gy = clamp(p.y + b.side * (215 + cos(world.frame * 0.017) * 40), box.y0 - 50, box.y1);
  const d = dist(gx, gy, b.x, b.y) || 1;
  const speed = Math.min(d * 0.04, b.speed * (d > 400 ? 1.7 : 1) * (b.phase === 2 ? 1.2 : 1));
  b.vx += (((gx - b.x) / d) * speed - b.vx) * 0.05; // heavy: it swings out and leans back
  b.vy += (((gy - b.y) / d) * speed - b.vy) * 0.05;
  b.x += b.vx;
  b.y += b.vy;
  b.moving = true;
  b.angle = moveAngleTowards(b.angle, aimAt(b, p), 0.05);
}

/** The twins keep the jeep between them: one close, the other far on the opposite side. Alone it circles. */
function driveTwin(world, b) {
  const p = world.player;
  const box = arenaBox(world);
  const mate = b.partner.dead ? null : b.partner;
  const flame = b.type === 'boss_flame';
  world.packA += mate ? 0.0025 : 0.005;
  const bearing = -Math.PI / 2 + sin(world.packA) * 1.3 + (flame || !mate ? 0 : 2.5);
  const hold = flame ? 165 : mate ? 235 : 205;
  const gx = clamp(p.x + cos(bearing) * hold, box.x0, box.x1);
  const gy = clamp(p.y + sin(bearing) * hold, box.y0, box.y1);
  const d = dist(gx, gy, b.x, b.y) || 1;
  const speed = Math.min(d * 0.05, b.speed * (d > 380 ? 1.7 : 1) * (b.phase === 2 ? 1.3 : 1) * (b.attack?.kind === 'rail' ? 0.4 : 1));
  b.vx += (((gx - b.x) / d) * speed - b.vx) * 0.08;
  b.vy += (((gy - b.y) / d) * speed - b.vy) * 0.08;
  // Round the jeep and round each other, never through
  for (const [o, reach] of [[p, b.solidR + p.r + 6], [mate, 104]]) {
    if (!o) continue;
    const od = dist(b.x + b.vx, b.y + b.vy, o.x, o.y) || 1;
    if (od >= reach) continue;
    const nx = (b.x - o.x) / od;
    const ny = (b.y - o.y) / od;
    const toward = b.vx * nx + b.vy * ny;
    if (toward < 0) {
      b.vx -= nx * toward + ny * speed * 0.7;
      b.vy -= ny * toward - nx * speed * 0.7;
    }
  }
  b.x = clamp(b.x + b.vx, box.x0, box.x1);
  b.y = clamp(b.y + b.vy, box.y0, box.y1);
  if (hyp(b.vx, b.vy) < 0.15) return;
  b.moving = true;
  b.angle = moveAngleTowards(b.angle, Math.atan2(b.vy, b.vx), 0.06);
}

// ---------- one frame ----------

/** One twin is down: the other breaks off, and goes wild on its next step. Called from the middle of a frame. */
export function partnerLost(world, dead) {
  const b = dead.partner;
  if (dead.attack) finishEarly(world, dead);
  if (b.attack?.kind === 'linked' || b.attack?.kind === 'link') finishEarly(world, b);
  world.clearEnemyBulletsPending = true;
  world.boss = b;
  b.avenge = true;
  world.events.push({ type: 'twinDown', boss: dead, left: b, x: dead.x, y: dead.y });
}

function enterPhase2(world, b) {
  if (b.attack) finishEarly(world, b);
  b.phase = 2;
  b.invul = true;
  b.vuln = 1;
  b.aimProgress = 0;
  b.combo = 0;
  b.lift = 0;
  b.patternIdx = 0;
  if (b.partner) b.hp = Math.max(b.hp, Math.round(b.maxHp * 0.6));
  world.bulletCap = BULLET_CAP_PHASE2;
  world.clearDanger();
  const p = world.player;
  spawnPickup(world, 'heal', (b.x + p.x) / 2, (b.y + p.y) / 2, { value: 55, life: 1200, vx: 0, vy: 0 });
  world.events.push({ type: 'bossPhase', x: b.x, y: b.y, phase: 2, title: b.title, boss: b });
  world.events.push({ type: 'sfx', name: 'warning' });
  begin(world, b, 'phase', PHASE);
}

function finishEarly(world, b) {
  note(world, b, b.attack.kind, 'end');
  dropBeams(world, b);
  b.attack = null;
}

/** The attack that suits the moment: what the player does now, what worked, and what has not been seen for a while. */
function chooseAttack(world, b, plan) {
  const s = { d: dist(b.x, b.y, world.player.x, world.player.y), still: world.campT > 70, circling: Math.abs(b.orbit) > 0.009 };
  let total = 0;
  const list = [...new Set(plan)].filter(k => k !== b.last).map(k => {
    const waited = Math.min(4, b.attacks - (b.usedAt[k] ?? 0));
    const w = (0.4 + 0.3 * waited) * (WORTH[k]?.(s) ?? 1) * (b.scored === k ? 1.35 : 1);
    total += w;
    return [k, w];
  });
  let r = world.rng.next() * total;
  return (list.find(x => (r -= x[1]) <= 0) ?? list[0])[0];
}

function nextAttack(world, b) {
  const mate = b.partner && !b.partner.dead ? b.partner : null;
  const lead = b.id === 'boss' || !mate ? b : mate;
  if (mate && lead.solo + 1 >= JOINT_EVERY) {
    if (mate.attack) return; // still stunned: wait for it
    lead.solo = 0;
    lead.joint = !lead.joint;
    if (lead.joint) begin(world, lead, 'link', 234);
    else { // from two sides, one after the other
      lead.combo = lead.partner.combo = 0;
      begin(world, lead, 'charge', 44);
      begin(world, lead.partner, 'charge', 66);
    }
    return;
  }
  lead.solo++;
  b.attacks++;
  const plan = PLANS[b.type][b.phase];
  let kind;
  if (b.type === 'boss_spider' && b.last !== 'stomp' && dist(b.x, b.y, world.player.x, world.player.y) < 128) kind = 'stomp';
  // The first attack of a phase is always the same one: it shows the player what is new
  else if (b.patternIdx === 0 || world.rng.next() >= world.tune.iq) kind = plan[b.patternIdx++ % plan.length];
  else kind = chooseAttack(world, b, plan);
  b.last = kind;
  b.usedAt[kind] = b.attacks;
  if (kind === 'charge' || kind === 'strafe' || kind === 'leap') {
    b.combo = b.phase === 2 ? 1 + (b.dense || world.rng.next() < 0.5 ? 1 : 0) : 0;
    begin(world, b, kind, kind === 'charge' ? 42 : kind === 'leap' ? 46 : 50);
  } else {
    begin(world, b, kind, 60);
  }
}

/** Follows the jeep round the boss, to know which way it circles. */
function readPlayer(b, p) {
  const at = Math.atan2(p.y - b.y, p.x - b.x);
  if (b.bearing !== null) b.orbit += (clamp(angleDiff(b.bearing, at), -0.05, 0.05) - b.orbit) * 0.035;
  b.bearing = at;
}

export function stepBoss(world, b) {
  const p = world.player;
  if (!b.entered) {
    b.entered = true;
    b.maxHp = Math.round(b.maxHp * bossToughness(firepower(p)));
    b.hp = b.maxHp;
    begin(world, b, 'enter', ENTER);
  }
  if (b.avenge || (b.phase === 1 && !b.partner && !b.invul && b.hp <= b.maxHp * 0.5)) {
    b.avenge = false;
    enterPhase2(world, b);
  }
  readPlayer(b, p);

  if (!AIMS.has(b.attack?.kind)) b.turretAngle = moveAngleTowards(b.turretAngle, aimAt(b, p), 0.08);
  driveBoss(world, b);

  const a = b.attack;
  if (a) {
    a.t++;
    ATTACKS[a.kind].step?.(world, b, a);
    if (a.t < a.dur || b.dead || p.dead) return;
    b.attack = null;
    note(world, b, a.kind, 'end');
    b.rest = Math.round(REST[b.phase] * (1 - 0.18 * b.dense));
    if (b.partner && !b.partner.dead) { // the other one is next
      b.partner.rest = Math.max(b.partner.rest, b.rest);
      b.rest = b.rest * 2 + 20;
    }
    ATTACKS[a.kind].end?.(world, b, a);
    const tired = TIRED[b.type]?.[a.kind];
    if (tired && !b.attack) begin(world, b, 'stun', tired);
    return;
  }
  if (b.rest > 0) {
    b.rest--;
    return;
  }
  const mate = b.partner;
  if (mate && !mate.dead && ((mate.attack && mate.attack.kind !== 'stun') || mate.invul)) return; // one at a time
  if (world.onScreen(b.x, b.y, b.fly ? 30 : -10)) nextAttack(world, b);
}
