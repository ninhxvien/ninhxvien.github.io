// Projectiles, burning ground, falling shells and beams

import { damageEnemy, damagePlayer, explode } from './damage.js';
import { angleDiff, clamp, dist, hyp, pointInRect, segDist } from './rng.js';
import { isTargetable } from './targeting.js';
import { spawnShot } from './weapons.js';

const HURT_R = 11; // the jeep's hit circle against shots is smaller than its body: near misses miss
const HIT_CAUSE = { flame: 'flame', lightning: 'lightning', player_torpedo: 'blast' };
const BLAST_CAUSE = {
  player_rocket: 'rocket', player_swarm: 'swarm', player_napalm: 'napalm', player_napalm_sub: 'napalm', player_torpedo: 'torpedo', cannon_shell: 'shell',
};
const SMOKE_EVERY = { player_rocket: 3, player_torpedo: 3, player_swarm: 3, missile: 3, enemy_rocket: 5 };

/** Steps every projectile; survivors keep their order. */
export function stepBullets(world) {
  const list = world.bullets;
  const n = list.length;
  let keep = 0;
  for (let i = 0; i < n; i++) {
    const b = list[i];
    if (world.player.dead || (!b.gone && stepBullet(world, b))) list[keep++] = b;
    else b.gone = true;
  }
  for (let i = n; i < list.length; i++) list[keep++] = list[i]; // spawned while stepping
  list.length = keep;
  if (world.missileShot) {
    world.missileShot = false;
    world.bullets = list.filter(b => !b.gone);
  }
}

function stepBullet(world, b) {
  if (b.arc) return stepArc(world, b);
  if (b.playerHoming) homeOnEnemy(world, b);
  else if (b.homing) turnShot(b, Math.atan2(world.player.y - b.y, world.player.x - b.x));
  const smoke = SMOKE_EVERY[b.kind];
  if (smoke && b.life % smoke === 0) world.events.push({ type: 'smoke', x: b.x, y: b.y });

  b.x += b.vx;
  b.y += b.vy;
  b.life--;
  if (b.life <= 0 || b.x < 0 || b.x > world.width || b.y < 0 || b.y > world.height) return expire(world, b);
  if (!b.fromPlayer && !world.onScreen(b.x, b.y, b.homing ? 260 : 150)) return false;
  if (hitsWall(world, b)) return hitWall(world, b);
  return b.fromPlayer ? stepPlayerShot(world, b) : stepEnemyShot(world, b);
}

function turnShot(b, want) {
  const cur = Math.atan2(b.vy, b.vx);
  const speed = hyp(b.vx, b.vy);
  const a = cur + clamp(angleDiff(cur, want), -b.turnRate, b.turnRate);
  b.vx = Math.cos(a) * speed;
  b.vy = Math.sin(a) * speed;
  b.angle = a;
}

function redirect(b, x, y) {
  const speed = hyp(b.vx, b.vy);
  b.angle = Math.atan2(y - b.y, x - b.x);
  b.vx = Math.cos(b.angle) * speed;
  b.vy = Math.sin(b.angle) * speed;
}

/** Nearest living unit to a point, buildings included, obstacles not. */
function nearestEnemy(world, x, y, reach, skip) {
  let best = null;
  let bestD = reach;
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.tier >= 3 || !isTargetable(e) || (skip && skip.includes(e.id))) continue;
    const d = dist(x, y, e.x, e.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

function homeOnEnemy(world, b) {
  const e = nearestEnemy(world, b.x, b.y, 320, null);
  if (e) turnShot(b, Math.atan2(e.y - b.y, e.x - b.x));
}

function blast(world, b) {
  explode(world, b.x, b.y, b.splash || 42, b.damage, true, BLAST_CAUSE[b.kind] ?? 'rocket');
}

function expire(world, b) {
  if (b.kind === 'player_rocket' || b.kind === 'player_swarm' || b.detonateOnEnd) blast(world, b);
  else if (b.homing) popMissile(world, b);
  return false;
}

function hitsWall(world, b) {
  for (let i = 0; i < world.walls.length; i++) {
    const w = world.walls[i];
    if (w.blockBullet && pointInRect(b.x, b.y, w.x, w.y, w.w, w.h)) return true;
  }
  return false;
}

function hitWall(world, b) {
  if (b.fromPlayer && b.splash > 0) blast(world, b);
  else if (b.homing) popMissile(world, b);
  else pushSpark(world, b, 'stone', null);
  return false;
}

function pushSpark(world, b, surface, enemy) {
  const color = b.fromPlayer ? (b.kind === 'lightning' ? '#48eaff' : b.color || '#ffe26a') : '#ff5252';
  world.events.push({ type: 'hitSpark', x: b.x, y: b.y, color, angle: b.angle, surface, kind: b.kind, crit: !!b.crit, enemy });
}

/** Mortar shells fly over everything and may only burst on a unit on the way down. */
function stepArc(world, b) {
  b.t += b.dt;
  b.x = b.startX + (b.endX - b.startX) * b.t;
  b.y = b.startY + (b.endY - b.startY) * b.t;
  let hit = b.t >= 1;
  if (!hit && b.t >= 0.48) {
    for (let i = 0; i < world.near.length && !hit; i++) {
      const e = world.near[i];
      hit = isTargetable(e) && dist(b.x, b.y, e.x, e.y) <= e.r + 8;
    }
  }
  if (!hit) return true;
  blast(world, b);
  if (b.clusterCount > 0) {
    world.addFire(b.x, b.y, 48, 130, 30 * world.player.atkMult);
    for (let k = 0; k < b.clusterCount; k++) {
      const a = (k / b.clusterCount) * Math.PI * 2 + 0.4;
      spawnShot(world, 'player_napalm_sub', b.x, b.y, a, 0, {
        arc: true,
        startX: b.x,
        startY: b.y,
        endX: clamp(b.x + Math.cos(a) * 48, 44, world.width - 44),
        endY: clamp(b.y + Math.sin(a) * 48, 44, world.height - 44),
        t: 0,
        dt: 1 / 14,
        r: 6,
        damage: b.damage * 0.4,
        splash: 38,
        clusterCount: 0,
        life: 30,
      });
    }
  }
  return false;
}

function stepPlayerShot(world, b) {
  for (let i = 0; i < world.missiles.length; i++) {
    const m = world.missiles[i];
    if (m.gone || dist(b.x, b.y, m.x, m.y) > b.r + m.r + 4) continue;
    if (b.splash > 0 && b.kind !== 'player_torpedo') {
      blast(world, b);
      return false;
    }
    hurtMissile(world, m, b.damage);
    pushSpark(world, b, 'metal', null);
    if (b.pierce-- <= 0) return false;
  }
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.dead || (e.emerge ?? 1) < 0.45) continue;
    if (dist(b.x, b.y, e.x, e.y) > e.r + b.r || (b.hitIds && b.hitIds.includes(e.id))) continue;
    if (!hitEnemy(world, b, e)) return false;
    if (b.redirected) {
      b.redirected = false;
      return true;
    }
  }
  return true;
}

/** Returns true while the shot flies on. */
function hitEnemy(world, b, e) {
  const p = world.player;
  const shell = b.splash > 0 && b.kind !== 'player_torpedo';
  if (shell) blast(world, b);
  else {
    damageEnemy(world, e, b.damage, b.crit, { cause: HIT_CAUSE[b.kind] ?? 'bullet', angle: b.angle, quiet: b.kind === 'flame' });
    pushSpark(world, b, e.blockFrame === world.frame ? 'shield' : e.surface || 'metal', e);
    if (b.kind === 'player_torpedo') {
      world.events.push({ type: 'explosion', cause: 'torpedo', enemy: null, x: b.x, y: b.y, r: 0, size: 42, big: false });
    }
  }
  world.events.push({ type: 'sfx', name: 'hit' });
  if (b.gun) {
    if (p.burnDps > 0 && !e.dead) {
      e.burn = 180;
      e.burnDps = p.burnDps * p.atkMult;
    }
    if (b.crit && p.chainCrit > 0) chainLightning(world, e, b.damage * 0.5, p.chainCrit);
  }
  if (!b.hitIds) b.hitIds = [];
  b.hitIds.push(e.id);
  if (b.ricochet > 0) {
    const next = nearestEnemy(world, b.x, b.y, 165, b.hitIds);
    if (next) {
      redirect(b, next.x, next.y);
      b.ricochet--;
      b.life = Math.max(b.life, 18);
      b.redirected = true;
      return true;
    }
  }
  if (b.pierce > 0) {
    b.pierce--;
    return true;
  }
  return false;
}

/** Card "Chain Lightning": a crit jumps to the nearest enemies. The arc event is for the view. */
function chainLightning(world, from, damage, jumps) {
  const seen = [from.id];
  for (let k = 0; k < jumps; k++) {
    const e = nearestEnemy(world, from.x, from.y, 150, seen);
    if (!e) return;
    seen.push(e.id);
    const angle = Math.atan2(e.y - from.y, e.x - from.x);
    world.events.push({ type: 'chain', x0: from.x, y0: from.y, x1: e.x, y1: e.y });
    world.events.push({ type: 'hitSpark', x: e.x, y: e.y, color: '#48eaff', angle, surface: e.surface || 'metal', kind: 'lightning', crit: false, enemy: e });
    damageEnemy(world, e, damage, false, { cause: 'lightning', angle });
  }
}

export function hurtMissile(world, m, damage) {
  m.hp -= damage;
  if (m.hp > 0 || m.gone) return;
  m.gone = true;
  world.missileShot = true;
  world.player.score += 25;
  popMissile(world, m);
}

function popMissile(world, m) {
  world.events.push({ type: 'explosion', cause: 'missile', enemy: null, x: m.x, y: m.y, r: 0, size: 40, big: false });
  world.events.push({ type: 'sfx', name: 'explosion' });
}

function stepEnemyShot(world, b) {
  const p = world.player;
  if (p.dashInv > 0 || dist(b.x, b.y, p.x, p.y) > HURT_R + b.r) return true;
  damagePlayer(world, b.damage, b.source, b.angle);
  if (b.homing || b.kind === 'enemy_rocket') popMissile(world, b);
  return false;
}

// ---------- shells falling on a marked spot ----------

export function stepReticles(world) {
  const p = world.player;
  let keep = 0;
  const list = world.reticles;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (p.dead || --r.timer > 0) list[keep++] = r;
    else if (r.web) world.addWeb(r.x, r.y, r.r);
    else {
      const hit = explode(world, r.x, r.y, r.r, r.damage, false, r.cause);
      if (hit && r.siege && world.siege) world.siege.hits++;
      if (r.ember) world.addEmber(r.x, r.y, r.r * 0.8, 200, r.damage * 0.45);
    }
  }
  if (world.reticles === list) list.length = keep;
  if (p.dead) return; // no bomb may finish the boss behind the revive prompt

  keep = 0;
  for (let i = 0; i < world.airstrikes.length; i++) {
    const s = world.airstrikes[i];
    if (--s.timer > 0) world.airstrikes[keep++] = s;
    else explode(world, s.x, s.y, s.r, s.damage, true, 'airstrike');
  }
  world.airstrikes.length = keep;
}

// ---------- burning ground ----------

export function stepFires(world) {
  let keep = 0;
  for (let i = 0; i < world.fires.length; i++) {
    const f = world.fires[i];
    if (--f.life <= 0) continue;
    world.fires[keep++] = f;
    if (f.hostile) {
      const p = world.player;
      if (f.life > 14 && dist(f.x, f.y, p.x, p.y) < f.r + 3) damagePlayer(world, f.damage, 'boss_fire');
      continue;
    }
    if (f.life % 10) continue;
    for (let j = 0; j < world.near.length; j++) {
      const e = world.near[j];
      if (e.dead || e.fly || e.air > 0 || (e.emerge ?? 1) < 0.45 || dist(f.x, f.y, e.x, e.y) > f.r + e.r * 0.6) continue;
      damageEnemy(world, e, f.dps / 6, false, { cause: 'flame', angle: Math.atan2(e.y - f.y, e.x - f.x), quiet: true });
    }
  }
  world.fires.length = keep;
}

// ---------- beams ----------

export function stepBeams(world) {
  const p = world.player;
  let keep = 0;
  for (let i = 0; i < world.beams.length; i++) {
    const b = world.beams[i];
    if (++b.t >= b.life) continue;
    world.beams[keep++] = b;
    if (b.warn || b.t > b.hot || p.dashInv > 0) continue;
    if (segDist(p.x, p.y, b.x0, b.y0, b.x1, b.y1) <= b.width * 0.5 + HURT_R * 0.7) {
      damagePlayer(world, b.damage, b.source, Math.atan2(b.y1 - b.y0, b.x1 - b.x0));
    }
  }
  world.beams.length = keep;
}
