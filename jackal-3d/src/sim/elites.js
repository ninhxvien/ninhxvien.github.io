// Units with a mind of their own:
//   officer   commands the troops around him: they think faster and follow his orders. Without him they run.
//   engineer  repairs tanks and guns from behind them, or puts up a gun of his own
//   raider    motorbike: rides past the jeep shooting, drops a mine, turns round for the next pass
//   hunter    drone: a pack circles the jeep, one after the other dives through it
//   crawler   runs at the jeep and blows up

import { explode, damagePlayer, markDead } from './damage.js';
import { dropReticle, makeEnemy } from './enemies.js';
import { behind, runTo } from './brain.js';
import { angleDiff, clamp, dist, hyp, moveAngleTowards } from './rng.js';
import { isPointBlocked } from './solids.js';

const TAU = Math.PI * 2;

// ---------- officer ----------

const AURA = 250;
export const ORDER_CALL = 40; // frames between raising the arm and the order
const PANIC_REACH = 330;

const obeys = (e, o) => o !== e && !o.dead && o.infantry && (o.emerge ?? 1) >= 1 && o.role !== 'officer' && o.role !== 'engineer' && o.role !== 'sniper';

function troops(world, e, reach) {
  return world.near.filter(o => obeys(e, o) && dist(o.x, o.y, e.x, e.y) < reach);
}

const ORDERS = {
  /** Close combat troops and riflemen storm the jeep. */
  charge: {
    worth: (world, e, men) => (men.length >= 2 ? 0.8 + men.filter(o => o.role === 'shotgun' || o.role === 'shield').length * 0.3 + (world.player.hp < world.player.maxHp * 0.45 ? 1 : 0) : 0),
    go(world, e, men) {
      for (const o of men) o.rushUntil = world.frame + 200;
    },
  },
  /** Everybody gets a place on the circle round the jeep. */
  surround: {
    worth: (world, e, men) => (men.length >= 3 ? 1.4 : 0),
    go(world, e, men) {
      const p = world.player;
      const bearing = o => Math.atan2(o.y - p.y, o.x - p.x);
      const mid = bearing(e);
      const gap = Math.min(0.8, 4.4 / men.length);
      men.sort((a, b) => angleDiff(mid, bearing(a)) - angleDiff(mid, bearing(b)));
      men.forEach((o, i) => {
        o.slotA = mid + (i - (men.length - 1) / 2) * gap;
        o.slotUntil = world.frame + 260;
        o.cover = null;
      });
    },
  },
  /** Shells on the jeep and on the way it is going. */
  mortar: {
    worth: world => 0.9 + (world.campT > 90 ? 1.2 : 0),
    go(world, e) {
      const p = world.player;
      const n = 3 + (world.tune.iq > 0.6 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const lead = i * 20;
        dropReticle(world, p.x + p.vx * lead + world.rng.range(-22, 22), p.y + p.vy * lead + world.rng.range(-22, 22), 44, 60 + i * 11, 22, 'artillery', { x: e.x, y: e.y - 500 });
      }
    },
  },
};

/** Returns true while he is giving an order and does nothing else. */
export function stepOfficer(world, e, d) {
  if ((world.frame + e.turn) % 10 === 0) {
    for (const o of world.near) if (!o.dead && o.tier === 1 && o !== e && !o.isBoss && dist(o.x, o.y, e.x, e.y) < AURA) o.rally = world.frame + 14;
  }
  const a = e.order;
  if (a) {
    a.t++;
    if (a.t < ORDER_CALL && a.hp - e.hp > e.maxHp * 0.3) return endOrder(world, e, 'cut', 130); // hit hard: he ducks
    if (a.t === ORDER_CALL) {
      const men = troops(world, e, 310);
      ORDERS[a.kind].go(world, e, men);
      world.events.push({ type: 'order', phase: 'go', kind: a.kind, enemy: e, x: e.x, y: e.y, men: men.length });
    }
    if (a.t >= ORDER_CALL + 16) return endOrder(world, e, 'end', Math.round(world.rng.range(280, 380) * world.tune.cd));
    return true;
  }
  if (e.orderCd > 0) {
    e.orderCd--;
    return false;
  }
  if (d > 420 || e.windup > 0 || e.burst > 0 || world.bossDefeated || !world.onScreen(e.x, e.y, -8)) return false;
  const men = troops(world, e, 310);
  let total = 0;
  const worth = Object.entries(ORDERS).map(([kind, o]) => [kind, kind === e.lastOrder ? 0 : o.worth(world, e, men)]);
  for (const w of worth) total += w[1];
  if (!total) {
    e.lastOrder = null;
    return false;
  }
  let r = world.rng.next() * total;
  const kind = (worth.find(w => (r -= w[1]) <= 0) ?? worth.find(w => w[1] > 0))[0];
  e.lastOrder = kind;
  e.order = { kind, t: 0, hp: e.hp };
  world.events.push({ type: 'order', phase: 'call', kind, enemy: e, x: e.x, y: e.y });
  return true;
}

function endOrder(world, e, phase, cd) {
  if (phase === 'cut') world.events.push({ type: 'order', phase, kind: e.order.kind, enemy: e, x: e.x, y: e.y });
  e.order = null;
  e.orderCd = cd;
  return false;
}

/** His men lose their heads. */
export function officerDown(world, e) {
  let n = 0;
  for (const o of world.near) {
    if (!obeys(e, o) || dist(o.x, o.y, e.x, e.y) > PANIC_REACH) continue;
    o.panic = world.rng.int(90, 150);
    o.windup = 0;
    o.burst = 0;
    o.rushUntil = 0;
    o.slotUntil = 0;
    o.rally = 0;
    o.cover = null;
    n++;
  }
  world.events.push({ type: 'panic', x: e.x, y: e.y, men: n });
}

// ---------- engineer ----------

const REPAIR = 0.0024; // share of the full hp per frame: 14% a second
const REPAIR_REACH = 300;
const BUILD = 84;
const REPAIRS = new Set(['tank', 'rocket_tank', 'turret', 'circle_tower', 'wall_cannon', 'hidden_turret', 'raider']);

function findPatient(world, e) {
  let best = null;
  let bestD = REPAIR_REACH;
  for (const o of world.near) {
    if (o.dead || o.hp >= o.maxHp * 0.97 || !REPAIRS.has(o.type) || (o.emerge ?? 1) < 1) continue;
    const d = dist(o.x, o.y, e.x, e.y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/** Called instead of the ordinary infantry movement. Returns true when he is at work. */
export function steerEngineer(world, e, d, angToP) {
  e.mending = null;
  if (e.build) {
    e.busy = true;
    if (++e.build.t < BUILD) return true;
    const gun = makeEnemy(world, { type: 'turret', visual: 'flak', x: e.build.x, y: e.build.y, minion: true });
    gun.hp = gun.maxHp = Math.round(gun.maxHp * 0.6);
    gun.built = true;
    world.enemies.push(gun);
    world.events.push({ type: 'gunBuilt', enemy: gun, x: gun.x, y: gun.y });
    e.build = null;
    return true;
  }
  if ((world.frame + e.turn) % 20 === 0) e.patient = findPatient(world, e);
  const o = e.patient;
  if (o && !o.dead && o.hp < o.maxHp) {
    e.busy = true;
    const at = behind(world, o, e.r + 5);
    runTo(e, at.x, at.y, 1.45);
    if (dist(e.x, e.y, o.x, o.y) < o.r + e.r + 20) {
      o.hp = Math.min(o.maxHp, o.hp + o.maxHp * REPAIR);
      e.mending = o;
      e.turretAngle = moveAngleTowards(e.turretAngle, Math.atan2(o.y - e.y, o.x - e.x), 0.3);
      if (e.mendT++ % 6 === 0) world.events.push({ type: 'mend', enemy: e, patient: o, x: (e.x + o.x) / 2, y: (e.y + o.y) / 2 });
    }
    return true;
  }
  if (e.kits > 0 && d > 150 && d < 320 && !world.bossActive && world.onScreen(e.x, e.y, -10) && --e.buildCd <= 0) {
    const x = e.x + Math.cos(angToP) * 36;
    const y = e.y + Math.sin(angToP) * 36;
    if (isPointBlocked(world, x, y, 18)) e.buildCd = 30;
    else {
      e.kits--;
      e.build = { t: 0, x, y };
      e.busy = true;
      world.events.push({ type: 'building', enemy: e, x, y, frames: BUILD });
      return true;
    }
  }
  return false;
}
export { BUILD as BUILD_FRAMES };

// ---------- leaving ----------

/** Off the map without a wreck. Only ever called off screen. */
function vanish(e) {
  e.dead = true;
  e.gone = true;
  e.hp = 0;
}

/** Rides or flies away from the jeep; gone as soon as nobody sees it. */
function mustLeave(world, e, d) {
  if (e.minion && world.bossActive) return false;
  return world.bossActive || world.bossDefeated || e.age > 2400 || d > 1000;
}

// ---------- raider ----------

const FEELERS = [0, 0.4, -0.4, 0.85, -0.85, 1.4, -1.4, 2.1, -2.1];

/** Nearest free heading to the wanted one. */
function openHeading(world, e, want) {
  for (const off of FEELERS) {
    const a = want + off;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (!isPointBlocked(world, e.x + c * 34, e.y + s * 34, 15) && !isPointBlocked(world, e.x + c * 78, e.y + s * 78, 15)) return a;
  }
  return want + Math.PI;
}

function ride(world, e, want) {
  if ((world.frame + e.turn) % 3 === 0) e.heading = openHeading(world, e, want);
  const off = angleDiff(e.angle, e.heading);
  e.angle = moveAngleTowards(e.angle, e.heading, 0.075);
  const speed = e.speed * (1 - 0.45 * Math.min(1, Math.abs(off)));
  e.pace += (speed - e.pace) * 0.12;
  e.x += Math.cos(e.angle) * e.pace;
  e.y += Math.sin(e.angle) * e.pace;
}

function dropMine(world, e) {
  const x = e.x - Math.cos(e.angle) * 26;
  const y = e.y - Math.sin(e.angle) * 26;
  if (isPointBlocked(world, x, y, 12)) return;
  world.enemies.push(makeEnemy(world, { type: 'landmine', x, y, minion: true }));
  world.events.push({ type: 'mineDropped', enemy: e, x, y });
}

/** in: comes up beside the jeep. past: straight on. out: gets clear and turns. */
export function steerRaider(world, e, d, angToP) {
  const p = world.player;
  e.age++;
  if (mustLeave(world, e, d)) {
    ride(world, e, angToP + Math.PI);
    if (!world.onScreen(e.x, e.y, 60)) vanish(e);
    else if (++e.runT > 400) markDead(world, e, angToP + Math.PI, 'blast'); // walled in: better a wreck than a bike that rides on the spot
    return;
  }
  let want = e.angle;
  if (e.run === 'in') {
    const lead = Math.min(45, d / 3.6);
    const x = p.x + p.vx * lead - Math.sin(angToP) * e.strafe * 88;
    const y = p.y + p.vy * lead + Math.cos(angToP) * e.strafe * 88;
    want = Math.atan2(y - e.y, x - e.x);
    if (d < 125 || ++e.runT > 260) {
      e.run = 'past';
      e.runT = 44;
      e.mined = world.rng.next() > 0.35 + world.tune.iq * 0.4;
    }
  } else if (e.run === 'past') {
    // Only where the jeep may still run over it
    if (!e.mined && e.runT < 34 && d < 190) {
      e.mined = true;
      dropMine(world, e);
    }
    if (--e.runT <= 0) {
      e.run = 'out';
      e.runT = world.rng.int(60, 110);
    }
  } else {
    want = angToP + Math.PI + e.strafe * 0.7;
    if (--e.runT <= 0 || d > 330) {
      e.run = 'in';
      e.runT = 0;
      e.strafe = -e.strafe;
    }
  }
  ride(world, e, want);
}

// ---------- hunter ----------

const RING = 165;
const DIVE_WARN = 38;
const DIVE_LOCK = 24;
const DIVE_SPEED = 9;
const DIVE_LONG = 340;
export { DIVE_LOCK, DIVE_LONG, DIVE_WARN };

/** Called once a frame before the units: who is where on the circle. */
export function stepPack(world) {
  const pack = world.pack;
  pack.length = 0;
  for (const e of world.enemies) if (e.role === 'hunter' && !e.dead) pack.push(e);
  world.packA += 0.012;
  if (world.diveGate > 0) world.diveGate--;
}

export function stepHunter(world, e, d) {
  const p = world.player;
  const px = e.x;
  const py = e.y;
  e.age++;
  const a = e.dive;
  if (a) stepDive(world, e, a);
  else {
    let gx;
    let gy;
    if (mustLeave(world, e, d)) {
      gx = e.x + (e.x - p.x);
      gy = e.y + (e.y - p.y) - 200;
      if (!world.onScreen(e.x, e.y, 50)) return vanish(e);
    } else {
      const n = world.pack.length;
      const at = world.packA + (world.pack.indexOf(e) / Math.max(1, n)) * TAU;
      gx = p.x + Math.cos(at) * RING;
      gy = p.y + Math.sin(at) * RING;
      if (e.cool > 0) e.cool--;
      else if (d < 270 && world.diveGate <= 0 && !world.bossDefeated && world.onScreen(e.x, e.y, 0)) {
        world.diveGate = Math.round(78 * world.tune.cd);
        e.dive = { t: 0, x0: e.x, y0: e.y, x1: e.x, y1: e.y, angle: 0, hit: false };
        world.events.push({ type: 'diveWarn', enemy: e, x: e.x, y: e.y });
      }
      jink(world, e);
    }
    const gd = dist(gx, gy, e.x, e.y) || 1;
    const v = Math.min(e.speed * (gd > 260 ? 1.7 : 1), gd * 0.07);
    e.sx += (((gx - e.x) / gd) * v - e.sx) * 0.09;
    e.sy += (((gy - e.y) / gd) * v - e.sy) * 0.09;
    e.x += e.sx + e.knockX;
    e.y += e.sy + e.knockY;
    e.turretAngle = moveAngleTowards(e.turretAngle, Math.atan2(p.y - e.y, p.x - e.x), 0.12);
  }
  e.knockX *= 0.86;
  e.knockY *= 0.86;
  for (const o of world.pack) { // never two in one place
    if (o === e) continue;
    const od = dist(o.x, o.y, e.x, e.y);
    if (od >= 34 || od < 0.01 || a) continue;
    e.x += ((e.x - o.x) / od) * 1.2;
    e.y += ((e.y - o.y) / od) * 1.2;
  }
  e.x = clamp(e.x, 20, world.width - 20);
  e.y = clamp(e.y, 20, world.height - 20);
  e.angle = e.turretAngle;
  e.vx = e.x - px;
  e.vy = e.y - py;
  e.moving = true;
}

function stepDive(world, e, a) {
  const p = world.player;
  a.t++;
  if (a.t <= DIVE_LOCK) {
    const lead = 10 * world.tune.iq;
    a.angle = Math.atan2(p.y + p.vy * lead - e.y, p.x + p.vx * lead - e.x);
    a.x0 = e.x;
    a.y0 = e.y;
    a.x1 = e.x + Math.cos(a.angle) * DIVE_LONG;
    a.y1 = e.y + Math.sin(a.angle) * DIVE_LONG;
    e.turretAngle = moveAngleTowards(e.turretAngle, a.angle, 0.3);
  }
  if (a.t < DIVE_WARN) return;
  if (a.t === DIVE_WARN) world.events.push({ type: 'dive', enemy: e, x: e.x, y: e.y, angle: a.angle });
  e.turretAngle = a.angle;
  e.x += Math.cos(a.angle) * DIVE_SPEED;
  e.y += Math.sin(a.angle) * DIVE_SPEED;
  if (!a.hit && p.dashInv <= 0 && dist(e.x, e.y, p.x, p.y) < e.r + p.r - 2) {
    a.hit = true;
    damagePlayer(world, e.cfg.bulletDmg * world.tune.dmg, 'hunter', a.angle);
  }
  if ((a.t - DIVE_WARN + 1) * DIVE_SPEED < DIVE_LONG) return;
  e.sx = Math.cos(a.angle) * 4;
  e.sy = Math.sin(a.angle) * 4;
  e.dive = null;
  e.cool = Math.round(e.fireCdBase * world.tune.cd * world.rng.range(0.8, 1.3));
}

/** Slips sideways when a shot is on its way, now and then. */
function jink(world, e) {
  if (e.dodgeCd > 0) {
    e.dodgeCd--;
    return;
  }
  for (const b of world.bullets) {
    if (!b.fromPlayer || b.gone || b.arc) continue;
    const dx = e.x - b.x;
    const dy = e.y - b.y;
    const v2 = b.vx * b.vx + b.vy * b.vy;
    const t = (dx * b.vx + dy * b.vy) / (v2 || 1);
    if (t < 2 || t > 13) continue;
    const v = Math.sqrt(v2);
    const aside = (dx * -b.vy + dy * b.vx) / v;
    if (Math.abs(aside) > e.r + b.r) continue;
    const side = aside >= 0 ? 1 : -1;
    e.knockX = (-b.vy / v) * side * 6;
    e.knockY = (b.vx / v) * side * 6;
    e.dodgeCd = Math.round(world.rng.range(130, 220) * (1.6 - world.tune.iq * 0.6));
    world.events.push({ type: 'dodge', enemy: e, x: e.x, y: e.y, angle: Math.atan2(e.knockY, e.knockX) });
    return;
  }
}

// ---------- crawler ----------

export function steerCrawler(world, e, d, angToP) {
  e.age++;
  if (e.fuse > 0) {
    if (--e.fuse > 0) {
      e.x += Math.cos(angToP) * e.speed * 0.3;
      e.y += Math.sin(angToP) * e.speed * 0.3;
      return;
    }
    markDead(world, e, angToP, 'fuse');
    explode(world, e.x, e.y, 50, e.cfg.bulletDmg * world.tune.dmg, false, 'mine');
    return;
  }
  if (d < 56) {
    e.fuse = 24;
    world.events.push({ type: 'fuse', enemy: e, x: e.x, y: e.y });
    return;
  }
  const weave = d > 90 ? Math.sin(world.frame * 0.13 + e.turn) * 0.75 : 0;
  e.angle = moveAngleTowards(e.angle, angToP + weave, 0.18);
  e.x += Math.cos(e.angle) * e.speed;
  e.y += Math.sin(e.angle) * e.speed;
}

// ---------- ambushes ----------

/** Nothing solid on the straight way to the jeep: a unit that starts here can get to it. */
export function clearRun(world, x, y) {
  const p = world.player;
  const d = dist(x, y, p.x, p.y);
  const n = Math.ceil(d / 28);
  for (let i = 0; i < n; i++) if (isPointBlocked(world, x + ((p.x - x) * i) / n, y + ((p.y - y) * i) / n, 16)) return false;
  return true;
}

/** Off-screen places behind, beside and in front of the jeep, those behind first. */
function rideIn(world, i) {
  const p = world.player;
  const v = world.camX;
  const spots = [
    [p.x - 110, world.camY + 1030], [p.x + 110, world.camY + 1030], [v - 70, p.y + 120], [v + 610, p.y + 120],
    [v - 70, p.y - 120], [v + 610, p.y - 120], [p.x - 120, world.camY - 70], [p.x + 120, world.camY - 70],
  ];
  for (let k = 0; k < spots.length; k++) {
    const [x, y] = spots[(k + i * 3) % spots.length];
    if (clearRun(world, x, y)) return { x, y };
  }
  return null;
}

const SPAWN = {
  raider: rideIn,
  hunter(world, i) {
    return { x: clamp(world.camX + 270 + (i - 1) * 90, 40, world.width - 40), y: Math.max(30, world.camY - 60 - i * 26) };
  },
  /** Out of holes in the ground, in a half circle ahead of the jeep. */
  crawler(world, i) {
    const p = world.player;
    for (let k = 0; k < 12; k++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55 + (k % 2 ? 1 : -1) * k * 0.2;
      const r = 215 + (k % 3) * 22;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (world.onScreen(x, y, -12) && clearRun(world, x, y)) return { x, y, hatch: true };
    }
    return null;
  },
};

/** One unit of an ambush; false when there is no place for it right now. */
export function spawnAmbusher(world, type, i) {
  const at = SPAWN[type](world, i);
  if (!at) return false;
  const e = makeEnemy(world, { type, ...at });
  const p = world.player;
  e.angle = e.turretAngle = Math.atan2(p.y - e.y, p.x - e.x);
  e.strafe = i % 2 ? 1 : -1;
  e.cool = 40 + i * 30;
  world.enemies.push(e);
  return true;
}
