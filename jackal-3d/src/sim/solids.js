// What blocks movement. Walls, closed gates and the map edge always win; vehicles and buildings push softly.

import { circleHitsRect, clamp, hyp, pushOutOfRect } from './rng.js';

const MAX_PUSH = 7; // per pass: a solid that lands on the jeep slides it out instead of teleporting it

/** Radius that blocks the jeep right now, 0 when it can be driven over. */
export function solidRadius(e) {
  if (e.dead || !e.solidR || e.air > 0) return 0;
  if (e.type === 'hidden_turret' && e.emerge < 0.45) return 0;
  if (e.isBoss && e.attack && (e.attack.kind === 'ram' || e.attack.kind === 'pounce')) return 0; // the ram hits and throws, it does not plough; a jump goes over
  return e.solidR;
}

/**
 * Walls, gates and the map edge. Mutates c = {x, y}. Being pushed out of one wall can end inside its neighbour, so it
 * goes round again until nothing touches (an inside corner needs two rounds).
 */
export function pushOutOfWalls(world, c, r) {
  for (let round = 0; round < 4; round++) {
    let pushed = false;
    for (let i = 0; i < world.walls.length; i++) {
      const w = world.walls[i];
      if (w.blockMove && pushOutOfRect(c, r, w.x, w.y, w.w, w.h)) pushed = true;
    }
    for (let i = 0; i < world.gates.length; i++) {
      const g = world.gates[i];
      if (!g.open && pushOutOfRect(c, r, g.x, g.y, g.w, g.h)) pushed = true;
    }
    if (!pushed) break;
  }
  c.x = clamp(c.x, 30 + r, world.width - 30 - r);
  c.y = clamp(c.y, 38 + r, world.height - 38 - r);
}

/** Pushes the jeep out of everything solid; ends with the walls, so it can never finish inside one. */
export function resolveJeep(world, p) {
  const r = p.r;
  for (let pass = 0; pass < 3; pass++) {
    let touched = false;
    for (let i = 0; i < world.near.length; i++) {
      const e = world.near[i];
      if (e.dead) continue;
      if (e.halfW) {
        if (pushOutOfRect(p, r, e.x - e.halfW, e.y - e.halfH, e.halfW * 2, e.halfH * 2)) touched = true;
        continue;
      }
      const sr = solidRadius(e);
      if (!sr) continue;
      const minD = r + sr;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) continue;
      const d = Math.sqrt(d2);
      const push = Math.min(minD - d, MAX_PUSH);
      p.x += d > 0.001 ? (dx / d) * push : 0;
      p.y += d > 0.001 ? (dy / d) * push : push;
      touched = true;
    }
    pushOutOfWalls(world, p, r);
    if (world.bossActive && world.stage.sealY && !world.bossDefeated) p.y = Math.min(p.y, world.stage.sealY - r);
    if (!touched) break;
  }
}

export function isPointBlocked(world, x, y, r) {
  if (x < 30 + r || x > world.width - 30 - r || y < 38 + r || y > world.height - 38 - r) return true;
  if (world.bossActive && world.stage.sealY && y > world.stage.sealY - r) return true;
  for (let i = 0; i < world.walls.length; i++) {
    const w = world.walls[i];
    if (w.blockMove && circleHitsRect(x, y, r, w.x, w.y, w.w, w.h)) return true;
  }
  for (let i = 0; i < world.gates.length; i++) {
    const g = world.gates[i];
    if (!g.open && circleHitsRect(x, y, r, g.x, g.y, g.w, g.h)) return true;
  }
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.dead) continue;
    if (e.halfW) {
      if (circleHitsRect(x, y, r, e.x - e.halfW, e.y - e.halfH, e.halfW * 2, e.halfH * 2)) return true;
      continue;
    }
    const sr = solidRadius(e);
    if (sr && (x - e.x) ** 2 + (y - e.y) ** 2 < (r + sr) ** 2) return true;
  }
  return false;
}

/** Enemy against walls, buildings and each other. Vehicles stop at the jeep instead of shoving it into a wall. */
export function resolveEnemy(world, e, prevX, prevY) {
  for (let i = 0; i < world.near.length; i++) {
    const o = world.near[i];
    if (o === e || o.dead || o.fly || o.air > 0) continue;
    const heavy = o.solidR && (!e.solidR || o.tier === 2 || o.speed === 0);
    const minD = heavy ? o.solidR + e.r * 0.8 : (o.infantry && e.infantry) || (o.solidR && e.solidR) || (e.light && o.type === e.type) ? (o.r + e.r) * 0.82 : 0;
    if (!minD) continue;
    const dx = e.x - o.x;
    const dy = e.y - o.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD || d2 < 1e-6) continue;
    const d = Math.sqrt(d2);
    const push = (minD - d) * (heavy ? 1 : 0.35);
    e.x += (dx / d) * push;
    e.y += (dy / d) * push;
  }
  if (e.solidR && !world.player.dead) {
    const p = world.player;
    const minD = e.solidR + p.r;
    const now = hyp(e.x - p.x, e.y - p.y);
    if (now < minD && now < hyp(prevX - p.x, prevY - p.y)) {
      e.x = prevX;
      e.y = prevY;
    }
  }
  pushOutOfWalls(world, e, e.r);
}
