// Auto-aim: enemies before buildings before obstacles, threats first, and no flicker between two targets

import { angleDiff, dist, segIntersectsRect } from './rng.js';

const STICK = 34; // a new target has to be this much better than the current one
const MISSILE_REACH = 150;

/** Check if line of sight between (x1,y1) and (x2,y2) is blocked by a solid tall wall or closed gate. */
export function hasLineOfSight(world, x1, y1, x2, y2) {
  for (let i = 0; i < world.walls.length; i++) {
    const w = world.walls[i];
    if (!w.blockVision) continue;
    if (segIntersectsRect(x1, y1, x2, y2, w.x, w.y, w.w, w.h)) return false;
  }
  for (let i = 0; i < world.gates.length; i++) {
    const g = world.gates[i];
    if (g.open) continue;
    if (segIntersectsRect(x1, y1, x2, y2, g.x, g.y, g.w, g.h)) return false;
  }
  return true;
}

/** False for the dead, for units still under their hatch and for a boss that is driving in. */
export function isTargetable(e) {
  if (e.dead || e.hp <= 0) return false;
  if ((e.emerge ?? 1) < 0.45 || e.type === 'cracked_rock') return false; // the gun may not give a secret away
  return !(e.isBoss && e.invul && e.phase === 1);
}

/** Distance in "threat units": what is about to hurt the jeep counts as closer than it is. */
function threatDistance(e, d, player) {
  let score = d;
  if (e.aimProgress > 0) score -= 70; // a sniper with its laser on the jeep
  else if (e.windup > 0) score -= 26;
  if (e.role === 'shotgun') score -= 20;
  if (e.role === 'crawler') score -= 60; // it is running at the jeep to blow up
  if (e.dive) score -= 40;
  if (e.air > 0) score += 30; // whoever can shoot already goes first
  if (e.order) score -= 45; // stop him before he has given it
  if (e.role === 'shield') {
    const front = Math.abs(angleDiff(e.turretAngle, Math.atan2(player.y - e.y, player.x - e.x))) < Math.PI / 3;
    score += front ? 90 : -10; // do not waste the gun on a raised shield while others shoot
  }
  if (e.isBoss) score += 25; // minions between the jeep and the boss go first
  return score;
}

/**
 * Best target inside player.range by tier (1 enemy, 2 building, 3 obstacle), then by threat.
 * A homing missile about to hit beats everything: it can be shot down.
 */
export function selectTarget(world, player, requireLos = true) {
  let best = null;
  let bestTier = 99;
  let bestScore = Infinity;

  const missiles = world.missiles || [];
  for (let i = 0; i < missiles.length; i++) {
    const m = missiles[i];
    if (m.gone) continue;
    const d = dist(player.x, player.y, m.x, m.y);
    const score = m.id === player.targetId ? d - STICK : d;
    if (score < MISSILE_REACH && score < bestScore) {
      best = m;
      bestTier = 0;
      bestScore = score;
    }
  }

  const list = world.near && world.near.length ? world.near : world.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const tier = e.tier ?? 1;
    if (tier > bestTier || !isTargetable(e)) continue;
    const d = dist(player.x, player.y, e.x, e.y);
    if (d > player.range + e.r * 0.6) continue;
    const score = threatDistance(e, d, player) - (e.id === player.targetId ? STICK : 0);
    if (tier === bestTier && score >= bestScore) continue;
    if (requireLos && !hasLineOfSight(world, player.x, player.y, e.x, e.y)) continue;
    bestTier = tier;
    bestScore = score;
    best = e;
  }
  return best;
}
