// The jeep's firepower: main gun, side cannons, heavy launcher, drones and the captain's airstrike

import { HEAVY_WEAPONS, MAIN_GUNS, PLAYER_BASE } from './data.js';
import { angleDiff, clamp, dist } from './rng.js';
import { isTargetable } from './targeting.js';

const HEAVY_REACH = 340; // aim assist only looks this far
const HEAVY_CONE = 0.3; // and this many radians off the travel direction

export function spawnShot(world, kind, x, y, angle, speed, extra) {
  const b = {
    id: ++world.nextId,
    fromPlayer: true,
    kind,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    angle,
    r: 4,
    damage: 10,
    crit: false,
    pierce: 0,
    splash: 0,
    ricochet: 0,
    hitIds: null,
    life: 38,
    maxLife: 38,
    ...extra,
  };
  b.maxLife = b.life;
  world.bullets.push(b);
  return b;
}

const overdrive = p => (p.overdriveTimer > 0 ? 1.35 : 1);

export function stepMainGun(world, p, wantsFire) {
  if (p.sideCd > 0) p.sideCd--;
  if (!wantsFire) return;
  if (p.sideCannons > 0 && p.sideCd <= 0) fireSideCannons(world, p);
  if (p.fireCd > 0) return;

  const gun = MAIN_GUNS[p.mainGun] || MAIN_GUNS.vulcan;
  const weapon = gun.tiers[p.stars] || gun.tiers[1];
  const crit = world.rng.next() < p.critChance;
  const damage = weapon.damage * p.atkMult * p.gunLvMult * (crit ? p.critMult : 1);
  const kind = p.mainGun === 'vulcan' && p.stars >= 4 ? 'plasma' : gun.bulletKind;
  const shot = {
    r: weapon.bulletR, damage, crit, color: gun.color, pierce: weapon.pierce, splash: weapon.splash, ricochet: p.ricochet, life: weapon.life, gun: true,
  };
  const n = weapon.pellets;
  for (let i = 0; i < n; i++) {
    const jitter = p.mainGun === 'gatling' ? world.rng.range(-0.035, 0.035) : 0;
    const a = p.turretAngle + (n === 1 ? 0 : (-0.5 + i / (n - 1)) * weapon.spread) + jitter;
    spawnShot(world, kind, p.x + Math.cos(a) * 18, p.y + Math.sin(a) * 18, a, weapon.speed, shot);
  }
  // Extra rounds are worth 35% of the volley each, so the card is equally good on every gun
  for (let i = 0; i < p.splitShot; i++) {
    const side = i % 2 ? -1 : 1;
    const a = p.turretAngle + side * (weapon.spread * 0.5 + 0.07 + 0.05 * (i >> 1));
    spawnShot(world, kind, p.x + Math.cos(a) * 18, p.y + Math.sin(a) * 18, a, weapon.speed, { ...shot, damage: damage * n * 0.35 });
  }
  // Fractions count: +10% fire rate is +10% on a gatling too, not 'nothing until it rounds down'
  p.fireCd = clamp(p.fireCd, -1, 0) + Math.max(2.4, weapon.cd / (p.fireRateMult * overdrive(p)));
  p.recoil = p.mainGun === 'cannon' ? 1.4 : 0.9;
  world.events.push({
    type: 'muzzle',
    x: p.x + Math.cos(p.turretAngle) * 20,
    y: p.y + Math.sin(p.turretAngle) * 20,
    angle: p.turretAngle,
    color: gun.color,
    gun: p.mainGun,
    stars: p.stars,
    crit,
  });
  world.events.push({ type: 'sfx', name: kind === 'plasma' || kind === 'lightning' ? 'plasmaShot' : 'mgShot' });
}

function fireSideCannons(world, p) {
  for (let k = 0; k < p.sideCannons; k++) {
    for (const side of [-1, 1]) {
      const a = p.turretAngle + side * (0.36 + k * 0.16);
      spawnShot(world, 'bullet', p.x + Math.cos(a) * 17, p.y + Math.sin(a) * 17, a, 10.2, {
        damage: 13 * p.atkMult * p.gunLvMult, color: '#ffd54f', ricochet: p.ricochet, life: 34, gun: true,
      });
    }
  }
  p.sideCd = Math.max(5, Math.round(12 / (p.fireRateMult * overdrive(p))));
}

/** Damage per second compared with a one-star level 1 gun of the same kind: levels, stars, vehicle and skill cards. */
export function firepower(p) {
  const { tiers } = MAIN_GUNS[p.mainGun];
  const worth = t => (t.damage * t.pellets) / t.cd;
  const crit = (1 + p.critChance * (p.critMult - 1)) / 1.096;
  const extras = 1 + p.splitShot * 0.35 + p.sideCannons * 0.25 + p.drones.length * 0.15 + p.dualRockets * 0.15 + p.burnDps / 180;
  return (worth(tiers[p.stars]) / worth(tiers[1])) * p.atkMult * p.gunLvMult * p.fireRateMult * crit * extras;
}

/** Fires along the travel direction, bent a little towards an enemy that is nearly ahead. */
function heavyAngle(world, p, base) {
  let best = base;
  let bestOff = HEAVY_CONE;
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.dead || e.tier > 2 || !isTargetable(e) || dist(p.x, p.y, e.x, e.y) > HEAVY_REACH) continue;
    const a = Math.atan2(e.y - p.y, e.x - p.x);
    const off = Math.abs(angleDiff(base, a)) + (e.tier === 2 ? 0.1 : 0);
    if (off < bestOff) {
      bestOff = off;
      best = a;
    }
  }
  return best;
}

export function fireHeavy(world, p, driveAngle) {
  const cfg = HEAVY_WEAPONS[p.heavyWeapon] || HEAVY_WEAPONS.he_rocket;
  const a = heavyAngle(world, p, driveAngle);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const x = p.x + cos * 20;
  const y = p.y + sin * 20;
  const damage = cfg.baseDmg[p.stars] * p.atkMult * p.heavyLvMult;
  const splash = cfg.splash[p.stars];
  const dual = p.dualRockets > 0;
  const lanes = dual ? [-10, 10] : [0];
  const shot = { damage, splash, stars: p.stars };

  if (cfg.id === 'swarm_missile') {
    const n = cfg.count[p.stars] * (dual ? 2 : 1);
    const spread = dual ? 0.95 : 0.56;
    for (let i = 0; i < n; i++) {
      spawnShot(world, 'player_swarm', x, y, a + (-0.5 + i / (n - 1)) * spread, 6.8, { ...shot, r: 6, playerHoming: true, turnRate: 0.068, life: 62 });
    }
  } else if (cfg.id === 'napalm_mortar') {
    for (const lat of lanes) {
      const sx = x - sin * lat;
      const sy = y + cos * lat;
      const endX = clamp(p.x + cos * 205 - sin * lat * 4, 48, world.width - 48);
      const endY = clamp(p.y + sin * 205 + cos * lat * 4, 48, world.height - 48);
      spawnShot(world, 'player_napalm', sx, sy, a, 0, { ...shot, arc: true, startX: sx, startY: sy, endX, endY, t: 0, dt: 1 / 28, r: 8, clusterCount: 3, life: 60 });
    }
  } else if (cfg.id === 'pierce_torpedo') {
    for (const lat of lanes) {
      spawnShot(world, 'player_torpedo', x - sin * lat, y + cos * lat, a, 11.2, { ...shot, r: 9, pierce: 99, detonateOnEnd: true, life: 44 });
    }
  } else {
    for (const lat of lanes) spawnShot(world, 'player_rocket', x - sin * lat, y + cos * lat, a, 8.4, { ...shot, r: 7, life: 42 });
  }
  p.heavyCdMax = Math.max(18, Math.round((cfg.cdMax * p.heavyCdMult) / (p.fireRateMult * overdrive(p))));
  p.heavyCd = p.heavyCdMax;
  p.heavyFireAnim = 14;
  p.recoil = 1.25;
  world.events.push({ type: 'heavyFire', x, y, angle: a, weapon: cfg.id, stars: p.stars });
  world.events.push({ type: 'sfx', name: 'rocket' });
}

/** Drones shoot down missiles first, then the nearest enemy. */
function droneTarget(world, x, y, range) {
  let best = null;
  let bestD = range;
  for (let i = 0; i < world.missiles.length; i++) {
    const m = world.missiles[i];
    const d = dist(x, y, m.x, m.y) - 60;
    if (!m.gone && d < bestD) {
      bestD = d;
      best = m;
    }
  }
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.tier >= 3 || !isTargetable(e)) continue;
    const d = dist(x, y, e.x, e.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

export function stepDrones(world, p) {
  for (let i = 0; i < p.drones.length; i++) {
    const dr = p.drones[i];
    dr.phase += 0.048;
    if (dr.fireCd > 0) dr.fireCd--;
    if (dr.fireCd > 0) continue;
    const x = p.x + Math.cos(dr.phase) * 38;
    const y = p.y + Math.sin(dr.phase) * 34;
    const target = droneTarget(world, x, y, p.range + 45);
    if (!target) continue;
    const laser = dr.kind === 'laser';
    const a = Math.atan2(target.y - y, target.x - x);
    spawnShot(world, laser ? 'lightning' : 'bullet', x, y, a, laser ? 13 : 10.2, {
      r: laser ? 5 : 3.8,
      damage: (laser ? 22 : 12) * p.atkMult * p.gunLvMult,
      color: laser ? '#48eaff' : '#ffdd57',
      pierce: laser ? 2 : 0,
      life: 36,
    });
    dr.fireCd = laser ? 30 : 17;
    world.events.push({ type: 'droneFire', x, y, angle: a, kind: dr.kind });
  }
}

/** Five bombs: all around the boss, or on the nearest enemies in view, or ahead of the jeep when nothing is there. */
export function callAirstrike(world, p) {
  p.captainCd = p.captainCdMax;
  const boss = world.bossActive && isTargetable(world.boss) ? world.boss : null;
  const targets = boss && dist(boss.x, boss.y, p.x, p.y) < 560
    ? [boss]
    : world.near
      .filter(e => e.tier <= 2 && isTargetable(e) && world.onScreen(e.x, e.y, 0))
      .sort((a, b) => a.tier - b.tier || dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
  for (let i = 0; i < 5; i++) {
    const e = targets.length ? targets[i % targets.length] : null;
    const timer = 20 + i * 9;
    world.airstrikes.push({
      id: ++world.nextId,
      x: e ? e.x + world.rng.range(-28, 28) : clamp(p.x + (i - 2) * 58, 56, world.width - 56),
      y: e ? e.y + world.rng.range(-24, 24) : clamp(p.y - 160 + (i % 2) * 45, 64, world.height - 64),
      r: 76,
      timer,
      maxTimer: timer,
      damage: Math.round(120 * p.atkMult * p.heavyLvMult),
    });
  }
  world.events.push({ type: 'airstrike', x: p.x, y: p.y });
  world.events.push({ type: 'sfx', name: 'airstrike' });
}
