// Enemy roles: how each unit moves, telegraphs and shoots. Bosses live in bosses.js, damage in damage.js.
//
// One attack machine for everybody: cool (waiting) -> windup (telegraph) -> burst (shots) -> cool.
// A unit may only start an attack on screen, and world.fireGate spaces the attacks of the whole group.

import { ELITE, ENEMY_TYPES, ENEMY_VARIANTS, ORB_SPEED_MAX } from './data.js';
import { damageEnemy, explode, markDead } from './damage.js';
import { stepAir } from './director.js';
import { stepBoss } from './bosses.js';
import { isClever, steerByWits, thinkTank } from './brain.js';
import { steerCrawler, steerEngineer, steerRaider, stepHunter, stepOfficer, stepPack } from './elites.js';
import { angleDiff, clamp, dist, hyp, moveAngleTowards } from './rng.js';
import { resolveEnemy } from './solids.js';

export { damageEnemy };

const AIM_LOCK = 7; // frames before a shot during which the barrel no longer follows the jeep
const SNIPER_LOCK = 0.78;

export function makeEnemy(world, def) {
  const cfg = { ...ENEMY_TYPES[def.type], ...ENEMY_VARIANTS[`${def.type}/${def.visual}`] };
  const tune = world.tune;
  const isBoss = def.type.startsWith('boss_');
  const scale = cfg.tier === 1 ? tune.hp : cfg.tier === 2 ? 1 + (tune.hp - 1) * 0.5 : 1;
  const elite = !!def.elite;
  const hp = Math.round(cfg.hp * (isBoss ? tune.bossHp : scale) * (elite ? ELITE.hp : 1));
  const hidden = def.type === 'tunnel_soldier' || def.type === 'hidden_turret' || !!def.hatch;
  const thinks = isBoss || cfg.tier !== 1 ? 0 : world.rng.next();
  return {
    id: def.id || `e_${++world.nextId}`,
    type: def.type,
    role: cfg.role || null,
    cfg,
    x: def.x,
    y: def.y,
    vx: 0, // real movement of the last frame, for leading shots
    vy: 0,
    r: elite ? cfg.r * ELITE.r : cfg.r,
    solidR: cfg.solidR || 0,
    infantry: !!cfg.infantry,
    surface: cfg.surface || 'metal',
    hp,
    maxHp: hp,
    speed: cfg.speed || 0,
    tier: cfg.tier,
    score: elite ? cfg.score * ELITE.score : cfg.score,
    coins: cfg.coins || 0,
    range: cfg.range || 0,
    fireCdBase: (cfg.fireCd || 90) * (elite ? ELITE.cd : 1),
    cool: world.rng.int(10, Math.min(48, cfg.fireCd || 45)),
    windup: 0, // frames until the telegraphed shot leaves
    windupMax: cfg.windup || 0,
    lead: 0, // share of the jeep's movement the next shot is aimed ahead
    burst: 0, // shots left in the current burst
    burstT: 0,
    aimDur: cfg.aimDur || 60,
    aimProgress: 0,
    aimX: def.x,
    aimY: def.y,
    angle: Math.PI / 2,
    turretAngle: Math.PI / 2,
    emerge: hidden ? 0 : 1,
    hatchX: def.hatchX ?? def.x,
    hatchY: def.hatchY ?? def.y,
    arenaOnly: !!def.arenaOnly,
    minion: !!def.minion, // dropped by a boss: no coins
    squad: !!def.squad, // sent by the director or a vault: no coins either
    noDrop: !!def.noDrop,
    elite,
    air: 0, // frames until it lands, see director.js
    airMax: 0,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    stun: 0, // rammed by a jeep with the card "Battering Ram"
    visual: def.visual || null,
    solid: !!cfg.solid,
    halfW: cfg.halfW || 0,
    halfH: cfg.halfH || 0,
    dropSkill: !!def.dropSkill,
    dropWeapon: def.dropWeapon || null,
    dropHeavy: def.dropHeavy || null,
    dropDrone: def.dropDrone || null,
    explosiveRadius: cfg.explosiveRadius || 0,
    explosiveDmg: cfg.explosiveDmg || 0,
    fuse: -1,
    fireAnim: 0,
    walkPhase: 0,
    moving: false,
    strafe: world.rng.next() < 0.5 ? -1 : 1,
    strafeT: world.rng.int(40, 130),
    knockX: 0,
    knockY: 0,
    // Wits (brain.js, elites.js)
    wits: elite || (thinks > 0 && thinks < tune.iq),
    turn: ++world.turns, // spreads the thinking over the frames
    thinkT: Math.floor(thinks * 20),
    busy: false, // moving for a reason of its own: no attack this frame
    rally: 0, // an officer is near until this frame
    panic: 0,
    roll: 0,
    rollX: 0,
    rollY: 0,
    dodgeCd: 20,
    fleeT: 0,
    fleeA: 0,
    cover: null, // the unit it hides behind
    coverUntil: 0,
    hides: null, // who hides behind this one
    hidesUntil: 0,
    flank: false,
    flankOff: 0,
    slotA: 0,
    slotUntil: 0,
    rushUntil: 0,
    act: null, // attack to use once instead of the role's own
    grenades: 1,
    retreated: false,
    retreatUntil: 0,
    fly: !!cfg.fly,
    light: !!cfg.light,
    age: 0,
    gone: false, // left the map: no wreck
    order: null,
    orderCd: 90,
    lastOrder: null,
    patient: null,
    mending: null,
    mendT: 0,
    build: null,
    buildCd: 60,
    kits: def.type === 'engineer' ? 1 : 0,
    run: 'in',
    runT: 0,
    pace: 0,
    heading: Math.PI / 2,
    mined: false,
    dive: null,
    sx: 0,
    sy: 0,
    burn: 0, // frames left on fire (card "Incendiary Rounds")
    burnDps: 0,
    phase: 1,
    hitFlash: 0,
    hitFlashCd: 0,
    dead: false,
    deadFrame: 0,
    deathAngle: 0,
    isBoss,
    title: cfg.title || '',
  };
}

// ---------- shots ----------

const HIT_NAMES = { enemy_orb: 'rifle', enemy_rocket: 'rocket', sniper_bolt: 'sniper', missile: 'missile' };

export function fireEnemyBullet(world, x, y, angle, speed, dmg, kind = 'enemy_orb', extra = null) {
  if (world.enemyBulletCount >= world.bulletCap) return null;
  world.enemyBulletCount++;
  const missile = kind === 'missile';
  const b = {
    id: ++world.nextId,
    fromPlayer: false,
    kind,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: missile ? 7 : kind === 'sniper_bolt' ? 4 : 5.5,
    damage: dmg * world.tune.dmg,
    source: HIT_NAMES[kind],
    life: missile ? 170 : 170,
    homing: missile,
    hp: missile ? 14 * world.tune.hp : 0,
    turnRate: missile ? 0.024 : 0,
    angle,
    ...extra,
  };
  world.bullets.push(b);
  if (missile) world.missiles.push(b);
  return b;
}

/** A shell that lands on a marked spot after `timer` frames. */
export function dropReticle(world, x, y, r, timer, damage, cause, from) {
  const mark = {
    id: ++world.nextId,
    x: clamp(x, 50, world.width - 50),
    y: clamp(y, 60, world.height - 60),
    r,
    timer,
    maxTimer: timer,
    damage: damage * world.tune.dmg,
    cause,
    fromX: from.x,
    fromY: from.y,
  };
  world.reticles.push(mark);
  return mark;
}

export function pushEnemyMuzzle(world, e, x, y, angle, kind, big = e.r >= 18) {
  world.events.push({ type: 'enemyMuzzle', x, y, angle, big, enemy: e, kind });
}

const SHOT_SFX = { missile: 'rocket', enemy_rocket: 'rocket', sniper_bolt: 'sniperFire' };

/** Orbs get faster from stage to stage, never faster than the eye; rockets, missiles and bolts keep their speed. */
function shotSpeed(world, e, kind) {
  const v = e.cfg.bulletSpeed;
  return kind === 'enemy_orb' ? Math.min(ORB_SPEED_MAX, v * world.tune.shot) : v;
}

function shoot(world, e, offset, kind = 'enemy_orb', extra = null, side = 0) {
  const a = e.turretAngle + offset;
  const reach = e.r + 5;
  const x = e.x + Math.cos(e.turretAngle) * reach - Math.sin(e.turretAngle) * side;
  const y = e.y + Math.sin(e.turretAngle) * reach + Math.cos(e.turretAngle) * side;
  fireEnemyBullet(world, x, y, a, shotSpeed(world, e, kind), e.cfg.bulletDmg, kind, extra);
}

function shotDone(world, e, kind) {
  const reach = e.r + 6;
  e.fireAnim = 16;
  pushEnemyMuzzle(world, e, e.x + Math.cos(e.turretAngle) * reach, e.y + Math.sin(e.turretAngle) * reach, e.turretAngle, kind);
  world.events.push({ type: 'sfx', name: SHOT_SFX[kind] ?? 'enemyShot' });
}

/** Lobs at where the jeep is heading, a little off, so standing still and driving straight are both punished. */
function lob(world, e, r, timer, cause) {
  const p = world.player;
  const lead = world.rng.range(0.1, 0.55) * timer;
  dropReticle(world, p.x + p.vx * lead + world.rng.range(-18, 18), p.y + p.vy * lead + world.rng.range(-18, 18), r, timer, e.cfg.bulletDmg, cause, e);
  shotDone(world, e, 'shell');
}

// Only names for the statistics
const FROM_TUNNEL = { source: 'tunnel' };
const FROM_SHIELD = { source: 'shield' };

const FIRE = {
  rifle(world, e) {
    shoot(world, e, world.rng.range(-0.05, 0.05), 'enemy_orb', e.type === 'tunnel_soldier' ? FROM_TUNNEL : null);
    shotDone(world, e, 'enemy_orb');
  },
  shotgun(world, e) {
    for (let i = -1; i <= 1; i++) shoot(world, e, i * 0.24, 'enemy_orb', { life: 66, source: 'shotgun' });
    shotDone(world, e, 'enemy_orb');
  },
  bazooka(world, e) {
    shoot(world, e, 0, 'enemy_rocket');
    shotDone(world, e, 'enemy_rocket');
  },
  bomb(world, e) {
    lob(world, e, 36, 56, 'grenade');
  },
  siege(world, e) {
    lob(world, e, 46, 64, 'artillery');
  },
  shield(world, e) {
    shoot(world, e, 0, 'enemy_orb', FROM_SHIELD);
    shotDone(world, e, 'enemy_orb');
  },
  tank(world, e) {
    shoot(world, e, 0, 'enemy_orb', { r: 8, heavy: true, source: 'tank' });
    shotDone(world, e, 'enemy_orb');
  },
  wall(world, e) {
    shoot(world, e, 0, 'enemy_orb', { r: 8, heavy: true, source: 'tank', life: 200 });
    shotDone(world, e, 'enemy_orb');
  },
  missile(world, e) {
    shoot(world, e, 0, 'missile');
    shotDone(world, e, 'missile');
  },
  hidden(world, e) {
    shoot(world, e, -0.12, 'enemy_rocket', null, -6);
    shoot(world, e, 0.12, 'enemy_rocket', null, 6);
    shotDone(world, e, 'enemy_rocket');
  },
  flak(world, e) {
    shoot(world, e, 0, 'enemy_orb', { source: 'turret' });
    shotDone(world, e, 'enemy_orb');
  },
  quad(world, e) {
    shoot(world, e, 0, 'enemy_orb', { source: 'turret' }, -11);
    shoot(world, e, 0, 'enemy_orb', { source: 'turret' }, 11);
    shotDone(world, e, 'enemy_orb');
  },
  officer(world, e) {
    shoot(world, e, world.rng.range(-0.06, 0.06));
    shotDone(world, e, 'enemy_orb');
  },
  engineer(world, e) {
    shoot(world, e, world.rng.range(-0.08, 0.08));
    shotDone(world, e, 'enemy_orb');
  },
  raider(world, e) {
    shoot(world, e, world.rng.range(-0.07, 0.07), 'enemy_orb', { life: 90, source: 'raider' });
    shotDone(world, e, 'enemy_orb');
  },
  /** For a jeep that stays in one place (brain.js). */
  grenade(world, e) {
    dropReticle(world, world.player.x + world.rng.range(-10, 10), world.player.y + world.rng.range(-10, 10), 38, 58, 18, 'grenade', e);
    shotDone(world, e, 'shell');
  },
  /** Five spokes, the ring turns 24 degrees per volley: the gaps are 72 degrees wide and walk round slowly. */
  circle(world, e) {
    for (let i = 0; i < 5; i++) shoot(world, e, (i / 5) * Math.PI * 2, 'enemy_orb', { life: 150, source: 'tower' });
    shotDone(world, e, 'enemy_orb');
    e.turretAngle += 0.42;
  },
};

// ---------- attack machine ----------

function mayAttack(world, e, d) {
  return world.fireGate <= 0 && !world.bossDefeated && d <= Math.max(e.range, world.player.range + e.r + 30) && world.onScreen(e.x, e.y, 6);
}

function rest(world, e) {
  e.cool = Math.round(e.fireCdBase * world.tune.cd * world.rng.range(0.85, 1.2));
}

function stepAttack(world, e, d) {
  const cfg = e.cfg;
  if (!FIRE[e.role]) return;
  if (e.burst > 0) {
    if (--e.burstT > 0) return;
    FIRE[e.act ?? e.role](world, e);
    e.burstT = cfg.burstGap || 9;
    if (--e.burst > 0) return;
    rest(world, e);
    if (e.act) {
      e.act = null;
      e.windupMax = cfg.windup || 0;
    }
    return;
  }
  if (e.windup > 0) {
    if (--e.windup > 0) return;
    e.burst = e.act ? 1 : (cfg.burst || 1) + (e.role === 'rifle' ? world.tune.salvo : 0) + (e.elite && ELITE.volley.has(e.role) ? 1 : 0);
    e.burstT = 1;
    stepAttack(world, e, d);
    return;
  }
  if (e.cool > 0) {
    e.cool -= e.rally > world.frame && world.frame % 2 ? 2 : 1; // under an officer everybody shoots more often
    return;
  }
  if (!mayAttack(world, e, d)) return;
  world.fireGate = world.tune.fireGap;
  e.windup = cfg.windup || 1;
  e.lead = e.role !== 'shotgun' && world.rng.next() < world.tune.lead ? world.rng.range(0.5, 1) : 0;
  world.events.push({ type: 'windup', enemy: e, frames: e.windup });
}

function stepSniper(world, e, d) {
  const p = world.player;
  if (e.aimProgress > 0) {
    if (d > e.range + 90) {
      e.aimProgress = 0;
      e.cool = 40;
      return;
    }
    e.aimProgress += 1 / e.aimDur;
    if (e.aimProgress < SNIPER_LOCK) {
      e.aimX = p.x;
      e.aimY = p.y;
    }
    if (e.aimProgress < 1) return;
    e.aimProgress = 0;
    e.turretAngle = Math.atan2(e.aimY - e.y, e.aimX - e.x);
    shoot(world, e, 0, 'sniper_bolt');
    shotDone(world, e, 'sniper_bolt');
    rest(world, e);
    return;
  }
  if (e.cool > 0) {
    e.cool--;
    return;
  }
  if (!mayAttack(world, e, d) || d > e.range) return;
  world.fireGate = world.tune.fireGap * 2;
  e.aimProgress = 0.01;
  e.aimX = p.x;
  e.aimY = p.y;
  world.events.push({ type: 'sfx', name: 'sniperLock' });
}

// ---------- movement ----------

function flipStrafe(world, e) {
  e.strafe = -e.strafe;
  e.strafeT = world.rng.int(60, 150);
}

/** Holds a distance band, circling slowly inside it. Stands still while aiming. */
function moveInfantry(world, e, d, angToP) {
  if (e.windup > 0 || e.burst > 0) return;
  if (--e.strafeT <= 0) {
    flipStrafe(world, e);
    e.flankOff = world.frame + 110; // no way through on that side
    e.flank = false;
  }
  const rushing = e.rushUntil > world.frame;
  const near = rushing ? 40 : e.cfg.keep[0];
  const far = rushing ? 85 : e.cfg.keep[1];
  let a = angToP;
  let speed = e.speed * (rushing ? 1.5 : 1);
  if (d < near) {
    a += Math.PI + e.strafe * 0.5;
    speed *= 0.9;
  } else if (d <= far) {
    a += e.strafe * Math.PI * 0.5;
    speed *= e.flank ? 1.15 : 0.5;
  } else if (e.role !== 'shield') {
    a += e.strafe * 0.25;
  }
  e.angle = moveAngleTowards(e.angle, a, 0.15);
  e.x += Math.cos(a) * speed;
  e.y += Math.sin(a) * speed;
}

/** Tracks only roll along the hull: turn first, then drive. */
function moveTank(world, e, d, angToP) {
  if (e.windup > 0 && e.windup < 16) return;
  if (isClever(world, e)) thinkTank(world, e);
  if (--e.strafeT <= 0) flipStrafe(world, e);
  const [near, far] = e.cfg.keep;
  if (e.retreatUntil > world.frame) { // backs off with its front to the jeep
    e.angle = moveAngleTowards(e.angle, angToP, 0.04);
    if (d < far + 90) {
      e.x -= Math.cos(e.angle) * e.speed * 1.25;
      e.y -= Math.sin(e.angle) * e.speed * 1.25;
    }
    return;
  }
  const bend = d < near ? 0.75 : d > far ? 0.22 : 0.5; // 0 = at the jeep, 0.5 = across, 1 = away
  const want = angToP + e.strafe * Math.PI * bend;
  e.angle = moveAngleTowards(e.angle, want, 0.035);
  const grip = Math.cos(angleDiff(e.angle, want));
  if (grip < 0.3) return;
  e.x += Math.cos(e.angle) * e.speed * grip;
  e.y += Math.sin(e.angle) * e.speed * grip;
}

function stepMove(world, e, d, angToP) {
  const px = e.x;
  const py = e.y;
  if (e.knockX || e.knockY) {
    e.x += e.knockX;
    e.y += e.knockY;
    e.knockX = Math.abs(e.knockX) < 0.3 ? 0 : e.knockX * 0.84;
    e.knockY = Math.abs(e.knockY) < 0.3 ? 0 : e.knockY * 0.84;
  } else if (e.role === 'raider') {
    steerRaider(world, e, d, angToP);
  } else if (e.role === 'crawler') {
    steerCrawler(world, e, d, angToP);
  } else if (e.speed > 0 && d < 420) {
    if (!e.infantry) moveTank(world, e, d, angToP);
    else if (!(e.role === 'engineer' && e.panic <= 0 && e.roll <= 0 && steerEngineer(world, e, d, angToP)) && !steerByWits(world, e, d, angToP)) {
      moveInfantry(world, e, d, angToP);
    }
  } else {
    e.vx = 0;
    e.vy = 0;
    return;
  }
  if (e.dead) return;
  resolveEnemy(world, e, px, py);
  e.vx = e.x - px;
  e.vy = e.y - py;
  const moved = hyp(e.vx, e.vy);
  if (moved > 0.06) {
    e.moving = true;
    e.walkPhase += 0.1 + moved * 0.12;
  } else if (e.speed > 0 && e.windup <= 0) {
    e.strafeT -= 6; // blocked: look for another way soon
  }
}

// ---------- one frame ----------

/** Armed by proximity, blows after its fuse: driving on or dashing gets the jeep clear. */
function stepMine(world, e) {
  const p = world.player;
  if (e.fuse > 0) {
    if (--e.fuse > 0) return;
    markDead(world, e, Math.PI / -2, 'fuse');
    explode(world, e.x, e.y, 52, e.cfg.bulletDmg * world.tune.dmg, false, 'mine');
  } else if (dist(e.x, e.y, p.x, p.y) <= 58) {
    e.fuse = 30;
    world.events.push({ type: 'sfx', name: 'warning' });
  }
}

/** Hatch units rise when the jeep comes close. Returns true while they are not up yet. */
function stepHatch(world, e, d) {
  if (e.emerge >= 1) return false;
  if (e.emerge === 0 && (d > 295 || !world.onScreen(e.x, e.y, 0))) return true;
  if (e.emerge === 0) world.events.push({ type: 'sfx', name: 'doorOpen' }, { type: 'hatch', enemy: e, x: e.hatchX, y: e.hatchY });
  e.emerge = Math.min(1, e.emerge + 0.045);
  e.y = e.hatchY + (1 - e.emerge) * 8;
  if (e.emerge >= 1) e.cool = Math.min(e.cool, 16);
  return true;
}

function stepBurn(world, e) {
  if (!(e.burn > 0)) return;
  e.burn--;
  if (e.burn % 12 === 0) damageEnemy(world, e, e.burnDps / 5, false, { cause: 'flame', quiet: true });
}

/** The first officer, engineer, elite.. a player meets is worth a word. */
function introduce(world, e, kind) {
  if (world.met.has(kind) || !world.onScreen(e.x, e.y, -30)) return;
  world.met.add(kind);
  world.events.push({ type: 'spotted', kind, enemy: e, x: e.x, y: e.y });
}

const NEWCOMERS = new Set(['officer', 'engineer', 'raider', 'hunter', 'crawler']);

function stepUnit(world, e) {
  const p = world.player;
  const d = dist(e.x, e.y, p.x, p.y);
  e.busy = false;
  if (e.air > 0) {
    stepAir(world, e);
    return;
  }
  if (NEWCOMERS.has(e.role)) introduce(world, e, e.type);
  if (e.elite) introduce(world, e, 'elite');
  if (e.stun > 0) {
    e.stun--;
    e.windup = e.burst = 0;
    e.vx = e.vy = 0;
    return;
  }
  if (e.fly) {
    stepHunter(world, e, d);
    return;
  }
  if (d > 560 && e.type !== 'wall_cannon' && e.role !== 'raider' && e.role !== 'crawler') {
    e.aimProgress = 0;
    e.windup = 0;
    e.burst = 0;
    return;
  }
  if (stepHatch(world, e, d)) return;
  const angToP = Math.atan2(p.y - e.y, p.x - e.x);
  if (e.role === 'circle') {
    if (e.burst <= 0) e.turretAngle += 0.006;
  } else if (e.role === 'sniper' && e.aimProgress > 0) {
    e.turretAngle = moveAngleTowards(e.turretAngle, Math.atan2(e.aimY - e.y, e.aimX - e.x), 0.2);
  } else if (!(e.windup > 0 && e.windup <= AIM_LOCK)) {
    // The barrel shows where the shot will go, also when it is aimed ahead of the jeep
    const t = e.windup > 0 && e.lead > 0 ? (e.lead * d) / shotSpeed(world, e, 'enemy_orb') : 0;
    const want = t > 0 ? Math.atan2(p.y + p.vy * t - e.y, p.x + p.vx * t - e.x) : angToP;
    e.turretAngle = moveAngleTowards(e.turretAngle, want, e.role === 'shield' ? 0.022 : 0.08);
  }
  if (e.role === 'officer' && e.panic <= 0 && e.roll <= 0 && stepOfficer(world, e, d)) {
    e.vx = 0;
    e.vy = 0;
    return;
  }
  stepMove(world, e, d, angToP);
  if (e.dead || e.busy) return;
  if (e.role === 'sniper') stepSniper(world, e, d);
  else stepAttack(world, e, d);
}

export function stepEnemies(world) {
  if (world.fireGate > 0) world.fireGate--;
  stepPack(world);
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.hitFlash > 0) e.hitFlash--;
    if (e.hitFlashCd > 0) e.hitFlashCd--;
    if (e.fireAnim > 0) e.fireAnim--;
    e.moving = false;
    if (e.dead) continue;
    stepBurn(world, e);
    if (e.dead) continue;

    if (e.isBoss) {
      if (world.bossActive) stepBoss(world, e);
    } else if (e.type === 'landmine') {
      stepMine(world, e);
    } else if (e.tier === 1 && (!e.arenaOnly || world.bossActive)) {
      stepUnit(world, e);
    }
    if (world.player.dead) return;
  }
}
