// Shared by all boss files: the attack registry and the helpers every attack needs.
// ATTACKS[kind] = { start, step (every frame, a.t from 1 to a.dur), end (may begin the next attack) }.

import { dropReticle, pushEnemyMuzzle } from './enemies.js';
import { clamp } from './rng.js';

export const ATTACKS = {};

export const cos = Math.cos;
export const sin = Math.sin;
export const aimAt = (b, p) => Math.atan2(p.y - b.y, p.x - b.x);

/** Where the player will be seen from the boss a moment from now: how far a clever boss aims ahead of a circling jeep. */
export const readAhead = (world, b, frames) => clamp(b.orbit * frames, -0.4, 0.4) * world.tune.iq;

export function arenaBox(world) {
  const a = world.stage.bossArena;
  return { x0: a.x + 60, y0: a.y + 60, x1: a.x + a.w - 60, y1: Math.min(a.y + a.h, world.stage.sealY) - 55 };
}

export function note(world, b, kind, phase) {
  world.events.push({ type: 'bossAttack', boss: b, kind, phase });
}

export function begin(world, b, kind, dur, extra) {
  b.attack = { kind, t: 0, dur, ...extra };
  note(world, b, kind, 'start');
  ATTACKS[kind].start?.(world, b, b.attack);
}

/** A shot from the boss: muzzle flash, animation, 'fire' note. */
export function fired(world, b, angle, kind, sfx = 'enemyShot') {
  b.fireAnim = 16;
  pushEnemyMuzzle(world, b, b.x + cos(angle) * 34, b.y + sin(angle) * 34, angle, kind, true);
  note(world, b, b.attack.kind, 'fire');
  world.events.push({ type: 'sfx', name: sfx });
}

export function mortar(world, b, x, y, r, timer, damage = 23) {
  const box = arenaBox(world);
  return dropReticle(world, clamp(x, box.x0 - 40, box.x1 + 40), clamp(y, box.y0 - 30, box.y1 + 40), r, timer, damage, 'artillery', b);
}

/** Everything on screen and a bit more: where a rail beam ends. */
export function screenBox(world) {
  return { x0: Math.max(0, world.camX - 400), y0: Math.max(0, world.camY - 400), x1: Math.min(world.width, world.camX + 940), y1: Math.min(world.height, world.camY + 1360) };
}

export function addBeam(world, b, extra) {
  const beam = { id: ++world.nextId, x0: b.x, y0: b.y, x1: b.x, y1: b.y, width: 22, warn: false, t: 0, life: 16, hot: Infinity, damage: 20, owner: b.id, ...extra };
  beam.damage *= world.tune.dmg;
  world.beams.push(beam);
  return beam;
}

export function dropBeams(world, b) {
  world.beams = world.beams.filter(beam => beam.owner !== b.id);
}
