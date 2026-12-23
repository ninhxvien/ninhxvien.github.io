// Player Jeep: driving, reverse gear, dash, ramming infantry, aiming. Weapons live in weapons.js, damage in damage.js.

import { HEAVY_WEAPON_ORDER, HEAVY_WEAPONS, MAIN_GUN_ORDER, MAIN_GUNS, PLAYER_BASE, VEHICLES } from './data.js';
import { damageEnemy, damagePlayer, endCombo } from './damage.js';
import { angleDiff, circleHitsRect, clamp, dist, hyp, moveAngleTowards } from './rng.js';
import { isPointBlocked, resolveJeep, solidRadius } from './solids.js';
import { selectTarget } from './targeting.js';
import { callAirstrike, fireHeavy, stepDrones, stepMainGun } from './weapons.js';

export { damagePlayer };

const SUBSTEP = 6; // the jeep never moves further than this between two collision checks

export function createPlayer(spawn, loadout = {}) {
  const vehicleId = VEHICLES[loadout.vehicle] ? loadout.vehicle : 'jeep';
  const mainGun = MAIN_GUNS[loadout.mainGun] ? loadout.mainGun : 'vulcan';
  const heavyWeapon = HEAVY_WEAPONS[loadout.heavyWeapon] ? loadout.heavyWeapon : 'he_rocket';
  const hullLv = clamp(loadout.hullLv || 1, 1, 5);
  const gunLv = clamp(loadout.gunLv || 1, 1, 5);
  const heavyLv = clamp(loadout.heavyLv || 1, 1, 5);
  const veh = VEHICLES[vehicleId];
  const gun = MAIN_GUNS[mainGun];
  const hullMult = 1 + (hullLv - 1) * 0.14;
  const maxHp = Math.round(veh.hp * hullMult);
  const maxShield = Math.round(veh.shield * hullMult);

  return {
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    r: PLAYER_BASE.r,
    bodyAngle: -Math.PI / 2,
    driveAngle: -Math.PI / 2,
    turretAngle: -Math.PI / 2,
    vehicle: vehicleId,
    mainGun,
    heavyWeapon,
    hullLv,
    gunLv,
    heavyLv,
    maxCargo: veh.maxCargo || PLAYER_BASE.maxCargo,
    dmgTakenMult: veh.dmgTakenMult || 1.0,
    hp: maxHp,
    maxHp,
    shield: maxShield,
    maxShield,
    shieldRegenDelay: 0,
    lowHpArmed: true,
    stars: 1,
    speed: veh.speed,
    baseRange: PLAYER_BASE.range + (veh.rangeBonus || 0),
    range: PLAYER_BASE.range + (veh.rangeBonus || 0) + (gun.rangeBonus || 0),
    atkMult: 1 + (veh.atkBonus || 0),
    fireRateMult: 1 + (veh.fireRateBonus || 0),
    critChance: 0.12 + (veh.critBonus || 0),
    critMult: 1.8,
    gunLvMult: 1 + (gunLv - 1) * 0.14,
    heavyLvMult: 1 + (heavyLv - 1) * 0.15,
    heavyCdMult: 1 - (heavyLv - 1) * 0.05,
    // Skill cards
    splitShot: 0,
    drones: [],
    sideCannons: 0,
    sideCd: 0,
    dualRockets: 0,
    ricochet: 0,
    burnDps: 0,
    chainCrit: 0,
    killBlast: 0,
    secondWind: 0,
    dashFire: 0,
    // Secret cards
    scrap: 0, // health per kill
    nova: 0,
    novaCd: 0,
    novaDue: false, // hit in this step: the blast comes at its end
    lastStand: 0,
    furious: false, // "Last Stand" is at work
    ram: 0,
    magnetMult: 1,
    coinMult: 1,
    overdriveTimer: 0,
    heavyFireAnim: 0,
    cargo: [],
    rescuedCount: 0,
    extractedCount: 0,
    kills: 0,
    score: 0,
    coins: 0,
    targetId: null,
    fireCd: 0,
    heavyCd: 0,
    heavyCdMax: HEAVY_WEAPONS[heavyWeapon].cdMax,
    captainCd: 0,
    captainCdMax: PLAYER_BASE.captainCdMax,
    dashCd: 0,
    dashCdMax: veh.dashCd || PLAYER_BASE.dashCdMax,
    dashTimer: 0, // frames left of the current dash
    dashInv: 0, // frames left of its invulnerability
    dashAngle: 0,
    dashSpeedMult: 1,
    knockX: 0, // thrown aside by a boss ram
    knockY: 0,
    inv: 0,
    hitFlash: 0,
    recoil: 0,
    inWater: false,
    onSpikes: false,
    webbed: false, // in a spider web
    reversing: false,
    reverseFrames: 0,
    combo: 0,
    comboTimer: 0,
    comboMult: 1,
    revivesLeft: 1,
    deaths: 0,
    skillsPicked: [],
    trackDist: 0,
    dead: false,
  };
}

/** The only way to change guns in a run: keeps the range bonus of the gun in hand and of the cards. */
export function equipLoadout(p, partial = {}) {
  if (partial.mainGun && MAIN_GUNS[partial.mainGun]) {
    const prevBonus = MAIN_GUNS[p.mainGun]?.rangeBonus || 0;
    p.mainGun = partial.mainGun;
    p.range += (MAIN_GUNS[p.mainGun].rangeBonus || 0) - prevBonus;
    p.fireCd = Math.min(p.fireCd, 4);
  }
  if (partial.heavyWeapon && HEAVY_WEAPONS[partial.heavyWeapon]) {
    p.heavyWeapon = partial.heavyWeapon;
    p.heavyCd = Math.min(p.heavyCd, 12);
  }
}

function stepTimers(world, p) {
  if (p.inv > 0) p.inv--;
  if (p.dashInv > 0) p.dashInv--;
  if (p.dashCd > 0) p.dashCd--;
  if (p.hitFlash > 0) p.hitFlash--;
  if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - 0.18);
  if (p.fireCd > -1) p.fireCd--; // may end between -1 and 0: the next shot takes the fraction back
  if (p.heavyCd > 0) p.heavyCd--;
  if (p.captainCd > 0) p.captainCd--;
  if (p.overdriveTimer > 0) p.overdriveTimer--;
  if (p.heavyFireAnim > 0) p.heavyFireAnim--;
  if (p.novaCd > 0) p.novaCd--;
  p.furious = p.lastStand > 0 && p.hp < p.maxHp * 0.4;
  if (p.comboTimer > 0 && --p.comboTimer === 0) endCombo(world);
  if (p.hp > p.maxHp * 0.45) p.lowHpArmed = true;

  // Recharge shield smoothly out of combat damage
  if (p.shieldRegenDelay > 0) p.shieldRegenDelay--;
  else if (p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + PLAYER_BASE.shieldRegen);
}

/** Stick to velocity and body angle, with a reverse gear and 1-2 frame coasting. */
function steer(p, input, mx, my, mag, moveSpd) {
  if (mag <= 0.08) {
    p.vx *= 0.72;
    p.vy *= 0.72;
    const v = hyp(p.vx, p.vy);
    if (v < 0.05) {
      p.vx = 0;
      p.vy = 0;
    }
    if (v < 0.35) {
      p.reversing = false;
      p.reverseFrames = 0;
    }
    return;
  }
  const tvx = mx * moveSpd;
  const tvy = my * moveSpd;
  const opposing = p.vx * tvx + p.vy * tvy < -0.1;
  const resp = opposing ? 0.68 : 0.48;
  p.vx += (tvx - p.vx) * resp;
  p.vy += (tvy - p.vy) * resp;

  const moveAng = Math.atan2(my, mx);
  const angFromFront = Math.abs(angleDiff(p.bodyAngle, moveAng));
  // Angular hysteresis prevents 45-frame reset twitch & diagonal reverse oscillation
  const enterRev = angFromFront > Math.PI * 0.66 || (!!input.reverseLock && angFromFront > Math.PI * 0.45);
  const stayRev = p.reversing && angFromFront > Math.PI * 0.48;
  if (enterRev || stayRev) {
    p.reversing = true;
    p.reverseFrames++;
    p.bodyAngle = moveAngleTowards(p.bodyAngle, moveAng + Math.PI, 0.14);
  } else {
    p.reversing = false;
    p.reverseFrames = 0;
    p.bodyAngle = moveAngleTowards(p.bodyAngle, moveAng, 0.22);
  }
}

function startDash(world, p, angle) {
  p.dashTimer = PLAYER_BASE.dashFrames;
  p.dashInv = PLAYER_BASE.dashInvFrames;
  p.dashCd = p.dashCdMax;
  p.dashAngle = angle;
  p.knockX = 0;
  p.knockY = 0;
  world.events.push({ type: 'dash', x: p.x, y: p.y, angle });
}

/** Holds dash speed along the dash line, then hands over at normal driving speed. */
function stepDash(world, p, moveSpd) {
  const speed = moveSpd * PLAYER_BASE.dashMult * p.dashSpeedMult;
  p.vx = Math.cos(p.dashAngle) * speed;
  p.vy = Math.sin(p.dashAngle) * speed;
  const nose = p.reversing ? p.dashAngle + Math.PI : p.dashAngle;
  p.bodyAngle = moveAngleTowards(p.bodyAngle, nose, 0.3);
  if (p.dashFire && p.dashTimer % 3 === 0) world.addFire(p.x, p.y, 30, 130, 55 * p.atkMult);
}

/** Wheels against everything soft. Returns after changing p.vx/vy; positions are resolved by the caller. */
function ramThings(world, p, speed) {
  const dashing = p.dashTimer > 0;
  const angle = p.dashTimer > 0 ? p.dashAngle : Math.atan2(p.vy, p.vx);
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.dead || e.air > 0) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    if (Math.abs(dx) > 60 || Math.abs(dy) > 60) continue;

    if (e.type === 'wood_fence' || e.type === 'crate') {
      const hw = e.halfW || e.r;
      const hh = e.halfH || e.r;
      if (speed < 0.5 || !circleHitsRect(p.x, p.y, p.r + 2, e.x - hw, e.y - hh, hw * 2, hh * 2)) continue;
      damageEnemy(world, e, Math.ceil(e.hp), false, { cause: dashing ? 'dash' : 'crush', angle });
      spark(world, e, angle, 'wood');
      if (!dashing) {
        p.vx *= 0.86;
        p.vy *= 0.86;
      }
    } else if ((e.type === 'red_barrel' || e.type === 'exp_crate') && speed > PLAYER_BASE.crushSpeed) {
      if (dx * dx + dy * dy < (p.r + e.r) ** 2) damageEnemy(world, e, Math.ceil(e.hp), false, { cause: dashing ? 'dash' : 'crush', angle });
    } else if (e.infantry && speed > PLAYER_BASE.crushSpeed && (e.emerge ?? 1) >= 0.45) {
      if (dx * dx + dy * dy < (p.r + e.r - 4) ** 2) runOver(world, p, e, dashing, angle);
    } else if (e.light && speed > PLAYER_BASE.crushSpeed && (e.emerge ?? 1) >= 0.45) {
      if (dx * dx + dy * dy < (p.r + e.r) ** 2) bump(world, e, dashing, Math.atan2(dy, dx));
    } else if (dashing && p.ram && e.solidR && e.tier <= 2 && !e.isBoss && solidRadius(e)) {
      if (dx * dx + dy * dy < (p.r + e.solidR + 5) ** 2) batter(world, e, Math.atan2(dy, dx));
    }
  }
}

function spark(world, e, angle, surface) {
  world.events.push({ type: 'hitSpark', x: e.x, y: e.y, color: '#d7ccc8', angle, surface, kind: 'crush', crit: false, enemy: e });
}

function runOver(world, p, e, dashing, driveAngle) {
  const angle = Math.atan2(e.y - p.y, e.x - p.x);
  if ((e.role === 'shield' || e.elite) && !dashing) {
    // The shield holds, its owner does not; an elite jumps clear
    e.knockX = Math.cos(angle) * 6;
    e.knockY = Math.sin(angle) * 6;
    e.x = p.x + Math.cos(angle) * (p.r + e.r);
    e.y = p.y + Math.sin(angle) * (p.r + e.r);
    p.vx *= 0.6;
    p.vy *= 0.6;
    world.events.push({ type: 'shieldBlock', x: (p.x + e.x) / 2, y: (p.y + e.y) / 2, angle: driveAngle, enemy: e });
    return;
  }
  damageEnemy(world, e, Math.ceil(e.hp), false, { cause: dashing ? 'dash' : 'crush', angle });
  world.events.push({ type: 'crush', enemy: e, x: e.x, y: e.y, angle });
  if (!dashing) {
    p.vx *= 0.9;
    p.vy *= 0.9;
  }
}

/** A dash wrecks a motorbike or a crawler; at normal speed the bike is only knocked about and the crawler is not hurt. */
function bump(world, e, dashing, angle) {
  if (e.bumped > world.frame) return;
  e.bumped = world.frame + 30;
  if (!dashing && e.type === 'crawler') return;
  damageEnemy(world, e, dashing ? Math.max(120, Math.ceil(e.hp * 0.8)) : 40 * world.tune.hp, false, { cause: dashing ? 'dash' : 'crush', angle });
  spark(world, e, angle, 'metal');
  e.knockX = Math.cos(angle) * 6;
  e.knockY = Math.sin(angle) * 6;
}

/** Card "Battering Ram": a dash tears vehicles and guns open and leaves them stunned. */
function batter(world, e, angle) {
  if (e.bumped > world.frame) return;
  e.bumped = world.frame + 30;
  if (e.tier === 1) {
    e.stun = 100;
    e.knockX = Math.cos(angle) * 7;
    e.knockY = Math.sin(angle) * 7;
  }
  world.events.push({ type: 'batter', enemy: e, x: e.x - Math.cos(angle) * e.solidR, y: e.y - Math.sin(angle) * e.solidR, angle });
  damageEnemy(world, e, Math.max(170 * world.player.atkMult, Math.ceil(e.maxHp * 0.45)), false, { cause: 'blast', angle });
}

/** Slides past a corner when the stick pushes into its edge. */
function cornerSlide(world, p, mx, my, mag, moveSpd, prevX, prevY) {
  const ux = mx / mag;
  const uy = my / mag;
  const movedAlong = (p.x - prevX) * ux + (p.y - prevY) * uy;
  if (movedAlong >= moveSpd * mag * 0.48) return;
  let leftFree = false;
  let rightFree = false;
  for (let probe = 12; probe <= 34; probe += 11) {
    if (!leftFree) leftFree = !isPointBlocked(world, p.x - uy * probe + ux * moveSpd, p.y + ux * probe + uy * moveSpd, p.r - 1);
    if (!rightFree) rightFree = !isPointBlocked(world, p.x + uy * probe + ux * moveSpd, p.y - ux * probe + uy * moveSpd, p.r - 1);
  }
  if (leftFree === rightFree) return;
  const step = (leftFree ? 1 : -1) * moveSpd * 0.82;
  p.x -= uy * step;
  p.y += ux * step;
  resolveJeep(world, p);
}

function stepGround(world, p) {
  p.inWater = false;
  p.onSpikes = false;
  p.webbed = false;
  for (let i = 0; i < world.webs.length; i++) {
    const w = world.webs[i];
    if (dist(p.x, p.y, w.x, w.y) < w.r) p.webbed = true;
  }
  for (let i = 0; i < world.walls.length; i++) {
    const w = world.walls[i];
    if (w.blockMove || (w.kind !== 'shallow' && w.kind !== 'spikes')) continue;
    if (p.x < w.x || p.x > w.x + w.w || p.y < w.y || p.y > w.y + w.h) continue;
    if (w.kind === 'shallow') p.inWater = true;
    else {
      p.onSpikes = true;
      damagePlayer(world, 12, 'trap');
    }
  }
}

function drive(world, p, input) {
  let mx = Number(input.moveX) || 0;
  let my = Number(input.moveY) || 0;
  let mag = hyp(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
    mag = 1;
  }
  const free = p.dashTimer > 0 || (input.dash && p.dashCd <= 0); // a dash tears out of a web
  const moveSpd = p.speed * (p.inWater ? 0.78 : p.onSpikes ? 0.65 : 1) * (p.webbed && !free ? 0.45 : 1);
  if (input.dash && p.dashCd <= 0 && p.dashTimer <= 0) {
    startDash(world, p, mag > 0.15 ? Math.atan2(my, mx) : p.driveAngle);
  }
  const dashing = p.dashTimer > 0;
  if (dashing) stepDash(world, p, moveSpd);
  else steer(p, input, mx, my, mag, moveSpd);

  const speed = hyp(p.vx, p.vy);
  if (speed > 0.45) p.driveAngle = Math.atan2(p.vy, p.vx);
  else if (mag > 0.15) p.driveAngle = Math.atan2(my, mx);

  const prevX = p.x;
  const prevY = p.y;
  const total = speed + hyp(p.knockX, p.knockY);
  const steps = Math.max(1, Math.ceil(total / SUBSTEP));
  for (let s = 0; s < steps; s++) {
    p.x += (p.vx + p.knockX) / steps;
    p.y += (p.vy + p.knockY) / steps;
    ramThings(world, p, speed);
    resolveJeep(world, p);
  }
  p.knockX = Math.abs(p.knockX) < 0.3 ? 0 : p.knockX * 0.86;
  p.knockY = Math.abs(p.knockY) < 0.3 ? 0 : p.knockY * 0.86;
  if (mag > 0.15 && !dashing) cornerSlide(world, p, mx, my, mag, moveSpd, prevX, prevY);

  if (dashing && --p.dashTimer === 0) {
    p.vx = Math.cos(p.dashAngle) * moveSpd;
    p.vy = Math.sin(p.dashAngle) * moveSpd;
  }
  stepGround(world, p);

  // Tire track & water wake emission counter
  p.trackDist += dist(prevX, prevY, p.x, p.y);
  if (p.trackDist >= 7) {
    p.trackDist %= 7;
    world.events.push({ type: p.inWater ? 'wake' : 'track', x: p.x, y: p.y, angle: p.bodyAngle });
  }
  return { mx, my, mag };
}

/** Turns the turret; returns true when the gun may fire this frame. */
function aim(world, p, input, mag) {
  if (input.manualAim && Number.isFinite(input.aimX) && Number.isFinite(input.aimY)) {
    p.turretAngle = moveAngleTowards(p.turretAngle, Math.atan2(input.aimY - p.y, input.aimX - p.x), 0.25);
    p.targetId = null;
    return !!input.shoot;
  }
  const target = selectTarget(world, p, true);
  p.targetId = target ? target.id : null;
  if (!target) {
    if (mag > 0.15) p.turretAngle = moveAngleTowards(p.turretAngle, p.bodyAngle, 0.12);
    return false;
  }
  // Lead a walking target a little so strafing soldiers are actually hit
  const speed = MAIN_GUNS[p.mainGun].tiers[p.stars].speed;
  const t = (dist(p.x, p.y, target.x, target.y) / speed) * 0.85;
  const want = Math.atan2(target.y + (target.vy || 0) * t - p.y, target.x + (target.vx || 0) * t - p.x);
  p.turretAngle = moveAngleTowards(p.turretAngle, want, 0.28);
  return Math.abs(angleDiff(p.turretAngle, want)) < 0.3; // no spraying while the turret is still swinging round
}

function swapWeapons(world, p, input) {
  const next = (order, id) => order[(order.indexOf(id) + 1) % order.length];
  let gun = null;
  if (input.selectGun && MAIN_GUNS[input.selectGun] && input.selectGun !== p.mainGun) gun = input.selectGun;
  else if (input.cycleGun) gun = next(MAIN_GUN_ORDER, p.mainGun);
  if (gun) {
    equipLoadout(p, { mainGun: gun });
    world.events.push({ type: 'equipChanged', label: `GUN: ${MAIN_GUNS[gun].name.toUpperCase()}` }, { type: 'sfx', name: 'powerUp' });
  }
  if (input.cycleHeavy) {
    equipLoadout(p, { heavyWeapon: next(HEAVY_WEAPON_ORDER, p.heavyWeapon) });
    world.events.push({ type: 'equipChanged', label: `HEAVY: ${HEAVY_WEAPONS[p.heavyWeapon].name.toUpperCase()}` }, { type: 'sfx', name: 'powerUp' });
  }
}

export function stepPlayer(world, input = {}) {
  const p = world.player;
  if (p.dead) return;
  stepTimers(world, p);
  const { mx, my, mag } = drive(world, p, input);
  if (p.dead) return; // spikes
  const mayFire = aim(world, p, input, mag);
  swapWeapons(world, p, input);
  stepMainGun(world, p, mayFire);
  if (input.heavy && p.heavyCd <= 0) {
    const moving = hyp(p.vx, p.vy) > 0.6;
    fireHeavy(world, p, mag > 0.15 && !moving ? Math.atan2(my, mx) : moving ? Math.atan2(p.vy, p.vx) : p.driveAngle);
  }
  stepDrones(world, p);
  if (input.skill && p.captainCd <= 0) callAirstrike(world, p);
}
