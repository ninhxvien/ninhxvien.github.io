// Surprise attacks from the sky: paratroopers, tanks under parachutes, and a barrage that walks after the jeep.
// Which ones a stage sends, and in what order, is its `siege` list in encounters.js. A cargo plane crosses the view and
// its load jumps where it passes; a unit in the air (e.air > 0, frames until it lands) neither moves, shoots nor
// blocks, but the jeep can shoot it down. Beating a whole squad gives firepower and health, never coins.

import { damagePlayer, healPlayer } from './damage.js';
import { clearRun } from './elites.js';
import { dropReticle, makeEnemy } from './enemies.js';
import { clamp, dist } from './rng.js';
import { isPointBlocked, pushOutOfWalls } from './solids.js';

const WARN = 90; // frames between the siren and the first unit or shell
const PLANE = { start: 560, speed: 7.4, side: -50, drop: 190 };
const GLIDE = { light: 132, heavy: 112 };
const OPEN = 0.8; // share of the way down still to go when the guns can reach a unit
const DROP_HEIGHT = 210;
const FREE_FALL = 0.12; // share of the time before the parachute is open..
const FALLEN = 0.2; // ..and of the height lost in it
const RADIUS = 46; // of a tank coming down
const LOST = 640; // a squad further away than this has been outrun
const GIVE_UP = 1500;
const CLEAR_OF_BOSS = 650;
const BUSY = 5; // more fighters than this near the jeep: no need for a surprise
const PATIENCE = 420; // frames the director waits for a quiet moment

const isHeavy = e => !e.infantry;

/** Height over the ground, for the picture and for shots that fly up to it. t = frames into the current one, 0..1. */
export function airHeight(e, t = 0) {
  if (!(e.air > 0)) return 0;
  const k = clamp(1 - (e.air - t) / e.airMax, 0, 1);
  if (k < FREE_FALL) return DROP_HEIGHT * (1 - FALLEN * (k / FREE_FALL) ** 2);
  return DROP_HEIGHT * (1 - FALLEN) * (1 - (k - FREE_FALL) / (1 - FREE_FALL));
}

/** Called by stepUnit() as long as a unit is in the air. */
export function stepAir(world, e) {
  e.air--;
  const k = 1 - e.air / e.airMax;
  const slow = k * (2 - k);
  e.x = e.fromX + (e.toX - e.fromX) * slow;
  e.y = e.fromY + (e.toY - e.fromY) * slow;
  e.emerge = e.air > e.airMax * OPEN ? 0.3 : 0.6;
  const p = world.player;
  e.angle = e.turretAngle = Math.atan2(p.y - e.y, p.x - e.x);
  if (e.air > 0) return;
  e.emerge = 1;
  if (isHeavy(e)) touchDown(world, e);
  pushOutOfWalls(world, e, e.r);
  world.events.push({ type: 'touchdown', enemy: e, x: e.x, y: e.y, heavy: isHeavy(e) });
}

/** A tank slams down: it hurts a jeep that stands under it and never lands on top of it. */
function touchDown(world, e) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  if (d >= RADIUS + p.r * 0.4) return;
  const a = d > 1 ? Math.atan2(e.y - p.y, e.x - p.x) : -Math.PI / 2;
  damagePlayer(world, 18 * world.tune.dmg, 'airdrop', a + Math.PI);
  for (let i = 0; i < 6; i++) {
    const at = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.6;
    const x = p.x + Math.cos(at) * (e.solidR + p.r + 2);
    const y = p.y + Math.sin(at) * (e.solidR + p.r + 2);
    if (isPointBlocked(world, x, y, e.r)) continue;
    e.x = x;
    e.y = y;
    return;
  }
}

/** Free places round where the jeep is going to be, ordered the way the plane passes over them. */
function landingSpots(world, count, dir) {
  const p = world.player;
  const cx = clamp(p.x + p.vx * 34, 80, world.width - 80);
  const cy = clamp(p.y + p.vy * 34, 90, world.height - 90);
  const spots = [];
  for (let i = 0; i < count; i++) {
    const base = -Math.PI / 2 + (count > 1 ? (i / (count - 1) - 0.5) * Math.min(3.4, 0.9 * count) : 0);
    for (let k = 0; k < 14; k++) {
      const a = base + (k % 2 ? 1 : -1) * k * 0.16;
      const r = 165 + ((i + k) % 3) * 30;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (isPointBlocked(world, x, y, 28) || y < world.stage.sealY + 60 || spots.some(s => dist(s.x, s.y, x, y) < 58)) continue;
      if (world.helipads.some(h => dist(h.x, h.y, x, y) < h.r + 24) || !clearRun(world, x, y)) continue;
      spots.push({ x, y });
      break;
    }
  }
  return spots.sort((a, b) => (a.x - b.x) * dir);
}

function jump(world, s, spec, at) {
  const [name, elite] = spec.split('*');
  const [type, visual] = name.split('/');
  const e = makeEnemy(world, { type, visual, x: s.plane.x, y: s.plane.y, elite: elite !== undefined, squad: true });
  e.airMax = isHeavy(e) ? GLIDE.heavy : GLIDE.light;
  e.air = e.airMax;
  e.fromX = s.plane.x;
  e.fromY = s.plane.y;
  e.toX = at.x;
  e.toY = at.y;
  e.emerge = 0.3;
  e.cool = 24 + s.units.length * 16;
  world.enemies.push(e);
  s.units.push(e);
  world.events.push({ type: 'jump', enemy: e, x: e.x, y: e.y });
}

/** Nothing else that needs the player's eyes is going on. */
function isQuiet(world) {
  const p = world.player;
  if (p.y < world.stage.bossTriggerY + CLEAR_OF_BOSS || world.helicopter.state !== 'idle') return false;
  if (world.secrets.some(q => q.state === 'alarm')) return false;
  if (world.ambushes.some(a => a.sent < a.n && p.y - a.y < 380)) return false;
  if (world.siegeWait < -PATIENCE) return true;
  let busy = 0;
  for (const e of world.near) {
    if (!e.dead && e.tier === 1 && e.speed > 0 && Math.abs(e.x - p.x) < 300 && Math.abs(e.y - p.y) < 340) busy++;
  }
  return busy <= BUSY;
}

function begin(world) {
  const plan = world.plan.siege;
  const wave = plan.waves[world.siegeNo++ % plan.waves.length];
  world.siege = {
    kind: wave.kind,
    wave,
    t: 0,
    dir: world.rng.next() < 0.5 ? 1 : -1,
    plane: null,
    spots: null,
    units: [],
    sent: 0,
    hits: 0,
  };
  world.events.push({ type: 'siege', phase: 'warn', kind: wave.kind, frames: WARN });
}

function end(world, won) {
  const { siege } = world;
  const plan = world.plan.siege;
  world.siege = null;
  world.siegeWait = Math.round(plan.gap * (world.hard ? 0.8 : 1) * world.rng.range(0.9, 1.15));
  const p = world.player;
  world.events.push({ type: 'siege', phase: won ? 'won' : 'end', kind: siege.kind, x: p.x, y: p.y });
  if (!won) return;
  const heal = Math.round(p.maxHp * 0.12);
  p.overdriveTimer = Math.max(p.overdriveTimer, 300);
  p.score += 500;
  healPlayer(p, heal);
  world.events.push({ type: 'damageText', x: p.x, y: p.y - 24, value: `+${heal} HP`, kind: 'heal' });
}

function stepPlane(world) {
  const { plane } = world;
  if (!plane) return;
  plane.x += plane.dir * PLANE.speed;
  if (Math.abs(plane.x - world.player.x) > PLANE.start + 260 && (plane.x - world.player.x) * plane.dir > 0) world.plane = null;
}

function stepDrop(world, s) {
  const p = world.player;
  const { units } = s.wave;
  const heavy = units.some(u => u.startsWith('tank') || u.startsWith('rocket_tank'));
  if (s.t === WARN - 60) {
    // Ahead of a jeep on the move: up there it would hide the jeep, not pass in front of it.
    const lead = Math.max(-190, Math.min(60, p.vy * 48));
    world.plane = s.plane = { x: p.x - s.dir * PLANE.start, y: Math.max(60, p.y + PLANE.side + lead), dir: s.dir, heavy };
    world.events.push({ type: 'plane', x: s.plane.x, y: s.plane.y, dir: s.dir });
  }
  if (!s.plane || s.t < WARN - 60) return;
  const along = (s.plane.x - p.x) * s.dir;
  if (!s.spots) {
    if (along < -PLANE.drop) return;
    const spots = landingSpots(world, units.length, s.dir);
    if (spots.length) s.spots = spots;
    else if (along > PLANE.drop) end(world, false); // nowhere to land: it flies on
    return;
  }
  if (s.sent < s.spots.length) {
    if (along >= -PLANE.drop + (s.sent * PLANE.drop * 2) / s.spots.length) {
      jump(world, s, units[s.sent], s.spots[s.sent]);
      s.sent++;
    }
    return;
  }
  let least = Infinity;
  for (const e of s.units) if (!e.dead) least = Math.min(least, e.air > 0 ? 0 : dist(e.x, e.y, p.x, p.y));
  if (least === Infinity) end(world, true);
  else if (least > LOST || s.t > GIVE_UP) end(world, false);
}

/** Shells fall ahead of the jeep, every third one where it is now: neither driving straight on nor stopping helps. */
function stepBarrage(world, s) {
  const p = world.player;
  const { n } = s.wave;
  if (s.t < WARN) return;
  const k = s.t - WARN;
  if (s.sent < n) {
    if (k % 17) return;
    const lead = s.sent % 3 === 2 ? 0 : 46 + world.rng.range(-8, 14);
    const mark = dropReticle(world, p.x + p.vx * lead + world.rng.range(-34, 34), p.y + p.vy * lead + world.rng.range(-34, 34), 48, 62, 20, 'artillery', { x: p.x, y: p.y - 900 });
    mark.siege = true;
    s.sent++;
    s.last = s.t;
  } else if (s.t > s.last + 70) {
    end(world, s.hits === 0);
  }
}

export function stepDirector(world) {
  stepPlane(world);
  const s = world.siege;
  if (world.bossActive || world.bossDefeated) {
    if (s) end(world, false);
    return;
  }
  if (!s) {
    const { siege } = world.plan;
    if (!siege || world.siegeNo >= siege.max) return;
    world.siegeWait--;
    if (world.siegeWait <= 0 && isQuiet(world)) begin(world);
    return;
  }
  s.t++;
  if (s.kind === 'barrage') stepBarrage(world, s);
  else stepDrop(world, s);
}
