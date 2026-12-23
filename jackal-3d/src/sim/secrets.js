// Four hidden places per stage, each found in its own way. The way there is never marked; the radar only says how near.
//   net    a camouflage net: drive into it
//   rock   a cracked boulder: only a blast breaks it (it is a unit of type 'cracked_rock', so shots and wheels meet it)
//   mound  freshly dug earth: stay on it until the wheels have dug the chest out
//   vault  a steel hatch: driving on it raises the alarm, two waves come out of the ground, then it opens
// No coins in any of them. Places are checked against walls, troops and scenery by tools/secret-spots.mjs.

import { MAIN_GUN_ORDER } from './data.js';
import { healPlayer, spawnPickup } from './damage.js';
import { clearRun } from './elites.js';
import { makeEnemy } from './enemies.js';
import { dist } from './rng.js';
import { isPointBlocked } from './solids.js';

const spot = (kind, x, y) => ({ kind, x, y });

/** Per stage, in the order the jeep comes past them. */
export const SECRETS = [
  [spot('net', 1780, 7300), spot('mound', 110, 6160), spot('vault', 1780, 4640), spot('rock', 110, 2900)],
  [spot('net', 1740, 7360), spot('vault', 1720, 5460), spot('rock', 180, 4060), spot('mound', 1740, 2860)],
  [spot('net', 120, 7360), spot('mound', 1800, 6470), spot('vault', 120, 4260), spot('rock', 120, 2580)],
  [spot('mound', 1620, 7360), spot('net', 320, 6640), spot('vault', 120, 4120), spot('rock', 1770, 2640)],
  [spot('rock', 120, 7360), spot('net', 1800, 6140), spot('mound', 1800, 4420), spot('vault', 120, 3400)],
  [spot('net', 1620, 6680), spot('vault', 400, 5240), spot('rock', 120, 3780), spot('mound', 1800, 2640)],
];

export const RADAR_REACH = 700;
export const DIG_FRAMES = 50;
const REACH = { net: 30, rock: 0, mound: 38, vault: 34 };
const LID = 34; // frames from finding a chest until its loot is out
const WAVES = 2;
const LEFT = 640; // the alarm goes off again when the jeep has run away this far..
const LEFT_FOR = 90; // ..for this long

export function placeSecrets(world) {
  return SECRETS[world.stageIndex].map((s, index) => {
    const q = { ...s, index, found: false, state: 'hidden', t: 0, wave: 0, units: [], away: 0, loot: 0, rock: null };
    if (s.kind === 'rock') {
      q.rock = makeEnemy(world, { id: `rock_${index}`, type: 'cracked_rock', x: s.x, y: s.y });
      world.enemies.push(q.rock);
    }
    return q;
  });
}

/** The nearest one still hidden: { secret, d } or null when none is within reach of the radar. */
export function radar(world) {
  const p = world.player;
  let best = null;
  let bestD = RADAR_REACH;
  for (const q of world.secrets) {
    if (q.found) continue;
    const d = dist(q.x, q.y, p.x, p.y);
    if (d >= bestD) continue;
    best = q;
    bestD = d;
  }
  return best && { secret: best, d: bestD };
}

export const secretsFound = world => world.secrets.reduce((n, q) => n + (q.found ? 1 : 0), 0);

function reveal(world, q) {
  q.found = true;
  q.state = 'open';
  q.loot = LID;
  world.events.push({ type: 'secret', index: q.index, kind: q.kind, x: q.x, y: q.y, found: secretsFound(world), total: world.secrets.length });
}

function giveLoot(world, q) {
  const p = world.player;
  const { rng } = world;
  const heal = () => spawnPickup(world, 'heal', q.x, q.y, { value: 38, life: 1400 });
  const capsule = (slot, itemId) => spawnPickup(world, 'weapon_drop', q.x, q.y, { slot, itemId, life: 1800 });
  const cards = secret => world.skillBeacons.push({ id: `sb_drop_${++world.nextId}`, x: q.x, y: q.y, used: false, secret });
  if (q.kind === 'net') {
    const others = MAIN_GUN_ORDER.filter(id => id !== p.mainGun && id !== 'vulcan');
    capsule('gun', others[rng.int(0, others.length - 1)]);
    heal();
  } else if (q.kind === 'rock') {
    p.maxHp += 25;
    healPlayer(p, 25);
    p.shield = p.maxShield;
    world.events.push({ type: 'damageText', x: p.x, y: p.y - 24, value: 'ARMOR UP', kind: 'heal' });
    capsule('drone', rng.next() < 0.5 ? 'laser' : 'gun');
  } else if (q.kind === 'mound') {
    cards(1);
  } else {
    cards(3);
    heal();
  }
  world.events.push({ type: 'secretLoot', kind: q.kind, x: q.x, y: q.y });
}

/** Tunnel troops in a ring round the hatch. Elites lead the second wave; nobody here drops anything. */
function sendWave(world, q) {
  const n = 3 + Math.min(2, Math.floor(world.stageIndex / 2));
  q.units = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 8; k++) {
      const a = (i / n) * Math.PI * 2 + q.wave * 0.5 + k * 0.4;
      const r = 118 + (k % 3) * 24;
      const x = q.x + Math.cos(a) * r;
      const y = q.y + Math.sin(a) * r;
      if (isPointBlocked(world, x, y, 16) || !clearRun(world, x, y)) continue;
      const e = makeEnemy(world, { type: 'tunnel_soldier', x, y, hatchX: x, hatchY: y, squad: true, noDrop: true, elite: q.wave === 1 && i < 1 + Math.floor(world.stageIndex / 3) });
      e.cool = 20 + i * 14;
      world.enemies.push(e);
      q.units.push(e);
      break;
    }
  }
  q.wave++;
  world.events.push({ type: 'vault', phase: 'wave', n: q.wave, x: q.x, y: q.y });
}

function stepVault(world, q, d) {
  if (q.state === 'hidden') {
    if (d > REACH.vault || world.bossActive) return;
    q.state = 'alarm'; // a second time it goes on where it was left
    q.t = 0;
    q.away = 0;
    world.events.push({ type: 'vault', phase: 'alarm', x: q.x, y: q.y });
    return;
  }
  q.t++;
  q.away = d > LEFT ? q.away + 1 : 0;
  if (q.away > LEFT_FOR || world.bossActive) {
    q.state = 'hidden';
    world.events.push({ type: 'vault', phase: 'off', x: q.x, y: q.y });
    return;
  }
  if (q.t < 45 || q.units.some(e => !e.dead)) return;
  if (q.wave >= WAVES) reveal(world, q);
  else {
    sendWave(world, q);
    q.t = 0; // a breath before the next one
  }
}

export function stepSecrets(world) {
  const p = world.player;
  for (const q of world.secrets) {
    if (q.loot > 0 && --q.loot === 0) giveLoot(world, q);
    if (q.found) continue;
    if (q.kind === 'rock') {
      if (q.rock.dead) reveal(world, q);
      continue;
    }
    const d = dist(q.x, q.y, p.x, p.y);
    if (q.kind === 'net') {
      if (d < REACH.net) reveal(world, q);
    } else if (q.kind === 'mound') {
      if (d < REACH.mound) {
        if (q.t % 6 === 0) world.events.push({ type: 'dig', x: q.x, y: q.y, k: q.t / DIG_FRAMES });
        if (++q.t >= DIG_FRAMES) reveal(world, q);
      } else if (q.t > 0) q.t = Math.max(0, q.t - 2);
    } else {
      stepVault(world, q, d);
    }
  }
}
