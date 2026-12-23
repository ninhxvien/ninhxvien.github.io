// How a clever soldier or tank thinks. Everything here only steers: shots, telegraphs and spacing stay in enemies.js, so
// a clever unit is harder to pin down but never less readable.
//
//   roll      sideways out of the way of a shot, or of the jeep, then no second roll for a while
//   flee      away from a bomb marker, a falling shell or burning ground
//   cover     keeps a building, a tank or a shield trooper between itself and the jeep and shoots over it
//   flank     spreads out along the circle round the jeep instead of queueing up in front of it
//   grenade   at a jeep that stays in one place

import { angleDiff, dist, hyp, moveAngleTowards } from './rng.js';

const ROLL_FRAMES = 12;
const ROLL_SPEED = 3.3;
const COVER_REACH = 150;
const COVER_STAY = 260;
const CAMPING = 130; // frames in one place before grenades come

const HIDES = new Set(['rifle', 'bazooka', 'bomb', 'officer', 'engineer']);
const NO_COVER = new Set(['red_barrel', 'exp_crate', 'landmine', 'crawler', 'raider', 'hunter']);
const BEAMLIKE = new Set(['flame', 'lightning']); // too fast or too wide to dodge

/** Thinks by itself, or because an officer is near. */
export const isClever = (world, e) => e.wits || e.rally > world.frame;

/** Everybody a unit must not hurt itself on is in here: called every third frame per unit. */
function lookOut(world, e, d) {
  const p = world.player;
  if (e.role !== 'shield') {
    for (let i = 0; i < world.airstrikes.length; i++) {
      const s = world.airstrikes[i];
      if (dist(s.x, s.y, e.x, e.y) < s.r + e.r) return fleeFrom(e, s.x, s.y);
    }
    for (let i = 0; i < world.fires.length; i++) {
      const f = world.fires[i];
      if (!f.hostile && dist(f.x, f.y, e.x, e.y) < f.r + e.r + 4) return fleeFrom(e, f.x, f.y);
    }
  }
  if (e.dodgeCd > 0 || e.burst > 0 || e.role === 'shield') return;
  const speed = hyp(p.vx, p.vy);
  if (speed > 1.6 && d < 125) { // about to be run over
    const ahead = ((e.x - p.x) * p.vx + (e.y - p.y) * p.vy) / speed;
    const aside = ((e.x - p.x) * -p.vy + (e.y - p.y) * p.vx) / speed;
    if (ahead > 0 && Math.abs(aside) < p.r + e.r + 4) return rollAside(world, e, p.vx, p.vy, aside);
  }
  for (let i = 0; i < world.bullets.length; i++) {
    const b = world.bullets[i];
    if (!b.fromPlayer || b.gone || BEAMLIKE.has(b.kind)) continue;
    if (b.arc) {
      if (b.t > 0.25 && dist(b.endX, b.endY, e.x, e.y) < (b.splash || 40) + e.r) return fleeFrom(e, b.endX, b.endY);
      continue;
    }
    const v2 = b.vx * b.vx + b.vy * b.vy;
    if (v2 < 1) continue;
    const dx = e.x - b.x;
    const dy = e.y - b.y;
    const t = (dx * b.vx + dy * b.vy) / v2;
    if (t < 3 || t > 15) continue; // passed, too close to react, or too far to care
    const aside = (dx * -b.vy + dy * b.vx) / Math.sqrt(v2);
    if (Math.abs(aside) < e.r + b.r + 3) return rollAside(world, e, b.vx, b.vy, aside);
  }
}

function fleeFrom(e, x, y) {
  e.fleeT = 12;
  e.fleeA = Math.atan2(e.y - y, e.x - x) + (e.x === x && e.y === y ? 1 : 0);
}

/** (vx, vy) = what is coming, aside = on which side of its line the unit stands. */
function rollAside(world, e, vx, vy, aside) {
  const v = hyp(vx, vy);
  const side = aside >= 0 ? 1 : -1;
  e.roll = ROLL_FRAMES;
  e.rollX = (-vy / v) * side * ROLL_SPEED;
  e.rollY = (vx / v) * side * ROLL_SPEED;
  e.dodgeCd = world.rng.int(150, 270);
  e.windup = 0;
  e.cool = Math.max(e.cool, 14);
  world.events.push({ type: 'dodge', enemy: e, x: e.x, y: e.y, angle: Math.atan2(e.rollY, e.rollX) });
}

function run(e, a, k) {
  e.angle = moveAngleTowards(e.angle, a, 0.25);
  e.x += Math.cos(a) * e.speed * k;
  e.y += Math.sin(a) * e.speed * k;
}

/** Runs to a point; true when there. */
export function runTo(e, x, y, k) {
  const d = dist(e.x, e.y, x, y);
  if (d < 5) return true;
  const a = Math.atan2(y - e.y, x - e.x);
  const step = Math.min(d, e.speed * k);
  e.angle = moveAngleTowards(e.angle, a, 0.25);
  e.x += Math.cos(a) * step;
  e.y += Math.sin(a) * step;
  return false;
}

/** The spot behind o as seen from the jeep. */
export function behind(world, o, gap) {
  const p = world.player;
  const d = dist(o.x, o.y, p.x, p.y) || 1;
  const reach = (o.halfW ? Math.max(o.halfH, 12) : o.solidR || o.r) + gap;
  return { x: o.x + ((o.x - p.x) / d) * reach, y: o.y + ((o.y - p.y) / d) * reach };
}

const covers = o => !o.dead && !(o.air > 0) && !NO_COVER.has(o.type) && (o.emerge ?? 1) >= 0.45 && (o.role === 'shield' || (!o.infantry && !o.isBoss && !o.fly && o.r >= 15));

function findCover(world, e) {
  const p = world.player;
  let best = null;
  let bestD = COVER_REACH;
  for (let i = 0; i < world.near.length; i++) {
    const o = world.near[i];
    if (o === e || !covers(o)) continue;
    if (o.hides && o.hides !== e && !o.hides.dead && o.hidesUntil > world.frame) continue; // taken
    const toP = dist(o.x, o.y, p.x, p.y);
    if (toP < 95 || toP > 270) continue;
    const at = behind(world, o, e.r + 5);
    const d = dist(at.x, at.y, e.x, e.y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/** Side to strafe to so that the group spreads out round the jeep; 0 when there is room already. */
function roomSide(world, e) {
  const p = world.player;
  const mine = Math.atan2(e.y - p.y, e.x - p.x);
  let tight = 0.55;
  let side = 0;
  for (let i = 0; i < world.near.length; i++) {
    const o = world.near[i];
    if (o === e || o.dead || o.tier !== 1 || !o.speed || o.fly || dist(o.x, o.y, p.x, p.y) > 330) continue;
    const off = angleDiff(mine, Math.atan2(o.y - p.y, o.x - p.x));
    if (Math.abs(off) >= tight) continue;
    tight = Math.abs(off);
    side = off >= 0 ? 1 : -1; // strafe 1 walks towards smaller bearings
  }
  return side;
}

function spread(world, e) {
  if (e.slotUntil > world.frame) { // an officer has given everybody a place on the circle
    const p = world.player;
    const off = angleDiff(Math.atan2(e.y - p.y, e.x - p.x), e.slotA);
    e.flank = Math.abs(off) > 0.12;
    e.strafe = off > 0 ? -1 : 1;
    e.strafeT = 40;
    return;
  }
  const side = e.flankOff > world.frame ? 0 : roomSide(world, e);
  e.flank = side !== 0;
  if (!side) return;
  e.strafe = side;
  e.strafeT = 40;
}

function decide(world, e, d) {
  e.thinkT = world.rng.int(13, 24);
  const p = world.player;
  if (e.role === 'rifle' && e.grenades > 0 && world.campT > CAMPING && world.frame >= world.nadeFrame && e.windup <= 0 && e.burst <= 0
    && d > 105 && d < 300 && world.onScreen(e.x, e.y, 0)) {
    e.grenades--;
    world.nadeFrame = world.frame + 100;
    e.act = 'grenade';
    e.windup = 22;
    e.windupMax = 22;
    world.events.push({ type: 'windup', enemy: e, frames: 22 });
    return;
  }
  const rushing = e.rushUntil > world.frame;
  if (e.cover) {
    const lost = !covers(e.cover) || dist(e.cover.x, e.cover.y, p.x, p.y) < 80 || world.frame > e.coverUntil || rushing;
    if (lost) {
      e.cover = null;
      e.coverUntil = world.frame + world.rng.int(120, 260); // no new cover before this
    }
  } else if (HIDES.has(e.role) && !rushing && world.frame > e.coverUntil && d < 330) {
    e.cover = findCover(world, e);
    e.coverUntil = world.frame + (e.cover ? COVER_STAY : 40);
  }
  if (!e.cover) spread(world, e);
}

/**
 * Moves an infantry unit when it has a reason of its own. Returns true when it did; false leaves it to the ordinary
 * distance band. Sets e.busy when the unit cannot attack meanwhile.
 */
export function steerByWits(world, e, d, angToP) {
  if (e.panic > 0) {
    e.panic--;
    e.busy = true;
    run(e, angToP + Math.PI + e.strafe * 0.35, 1.55);
    return true;
  }
  if (e.roll > 0) {
    e.roll--;
    e.busy = true;
    e.x += e.rollX;
    e.y += e.rollY;
    return true;
  }
  if (!isClever(world, e)) return false;
  if (e.dodgeCd > 0) e.dodgeCd--;
  if ((world.frame + e.turn) % 3 === 0) lookOut(world, e, d);
  if (e.fleeT > 0) {
    e.fleeT--;
    e.busy = true;
    run(e, e.fleeA, 1.6);
    return true;
  }
  if (--e.thinkT <= 0) decide(world, e, d);
  if (!e.cover || e.windup > 0 || e.burst > 0) return false;
  e.cover.hides = e;
  e.cover.hidesUntil = world.frame + 30;
  const at = behind(world, e.cover, e.r + 5);
  if (runTo(e, at.x, at.y, 1.3)) e.angle = moveAngleTowards(e.angle, angToP, 0.15);
  return true;
}

/** Tanks: take the free side, and pull back while still shooting when badly hit. */
export function thinkTank(world, e) {
  if (--e.thinkT > 0) return;
  e.thinkT = world.rng.int(20, 32);
  if (!e.retreated && e.hp < e.maxHp * 0.4) {
    e.retreated = true;
    e.retreatUntil = world.frame + 240;
  }
  spread(world, e);
}
