// Everything that takes hp away: hits on enemies, kills with their drops and chain reactions, blasts, hits on the jeep

import { GLORIFY_TIERS, HARD_TUNING, PLAYER_BASE, comboMultiplier } from './data.js';
import { hurtMissile } from './bullets.js';
import { officerDown } from './elites.js';
import { angleDiff, clamp, dist } from './rng.js';

const DROP_POOL = [
  { slot: 'gun', itemId: 'gatling' },
  { slot: 'gun', itemId: 'cannon' },
  { slot: 'gun', itemId: 'flamer' },
  { slot: 'gun', itemId: 'plasma' },
  { slot: 'heavy', itemId: 'swarm_missile' },
  { slot: 'heavy', itemId: 'napalm_mortar' },
  { slot: 'heavy', itemId: 'pierce_torpedo' },
  { slot: 'drone', itemId: 'gun' },
  { slot: 'drone', itemId: 'laser' },
];
const COIN_VALUE = 6;
const SHIELD_ARC = Math.PI / 3; // half angle of the shield trooper's front
const TANK_WRECK = new Set(['tank', 'rocket_tank']);
const TOWER_WRECK = new Set(['turret', 'circle_tower', 'wall_cannon', 'hidden_turret']);
const BLAST_WRECK = new Set(['red_barrel', 'exp_crate', 'landmine', 'supply_warehouse', 'raider', 'crawler']);

function wreckOf(e) {
  if (TANK_WRECK.has(e.type) || e.isBoss) return 'tank';
  if (TOWER_WRECK.has(e.type) || (e.type === 'sniper' && e.visual === 'tower')) return 'tower';
  return BLAST_WRECK.has(e.type) ? 'blast' : null;
}

export function spawnPickup(world, kind, x, y, extra) {
  const a = world.rng.range(0, Math.PI * 2);
  const v = world.rng.range(1.2, 3.4);
  const pk = { id: ++world.nextId, kind, slot: null, itemId: null, value: 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 600, pulled: 0, ...extra };
  world.pickups.push(pk);
  return pk;
}

function dropCapsule(world, e, slot, itemId) {
  spawnPickup(world, 'weapon_drop', e.x, e.y, { slot, itemId, vx: 0, vy: 0, life: 1400 });
}

function dropCoins(world, e, count) {
  for (let i = 0; i < count; i++) spawnPickup(world, 'coin', e.x, e.y, { value: COIN_VALUE });
}

/** Live capsules, coins and heals. */
function spawnDrops(world, e) {
  const { rng } = world;
  if (e.minion || e.noDrop) return;
  let capsule = true;
  if (e.dropWeapon) dropCapsule(world, e, 'gun', e.dropWeapon);
  else if (e.dropHeavy) dropCapsule(world, e, 'heavy', e.dropHeavy);
  else if (e.dropDrone) dropCapsule(world, e, 'drone', e.dropDrone);
  else if (e.elite) {
    const pick = DROP_POOL[rng.int(0, DROP_POOL.length - 1)];
    dropCapsule(world, e, pick.slot, pick.itemId);
  } else if (!e.squad) {
    const elite = e.type === 'rocket_tank' || e.type === 'circle_tower' || e.type === 'wall_cannon' || e.type === 'officer';
    const chance = e.type === 'supply_warehouse' ? 1 : e.type === 'crate' ? 0.12 : e.type === 'officer' ? 0.35 : elite ? 0.12 : 0;
    capsule = chance > 0 && rng.next() < chance;
    if (capsule) {
      const pick = DROP_POOL[rng.int(0, DROP_POOL.length - 1)];
      dropCapsule(world, e, pick.slot, pick.itemId);
    }
  }
  if (e.squad) return;
  if (e.type === 'supply_warehouse') {
    spawnPickup(world, 'heal', e.x, e.y, { value: 38, life: 900 });
    if (e.dropSkill) world.skillBeacons.push({ id: `sb_drop_${++world.nextId}`, x: e.x, y: e.y, used: false });
  }
  if (e.type === 'crate') {
    if (rng.next() < 0.3) spawnPickup(world, 'heal', e.x, e.y, { value: 30, life: 900 });
    else dropCoins(world, e, 3);
  } else if (e.coins > 1 || (e.coins === 1 && rng.next() < 0.75)) {
    dropCoins(world, e, e.coins);
  }
}

function openBunker(world, e) {
  e.openAnim = 0.02;
  const count = e.prisonCount || 2;
  for (let i = 0; i < count; i++) {
    const spreadX = (i - (count - 1) / 2) * 26;
    world.prisoners.push({
      id: `pow_${++world.nextId}`,
      x: e.x + spreadX,
      y: e.y + 18,
      vx: spreadX * 0.04,
      vy: 0.7,
      gold: !!e.prisonGold && i === 0,
      rescued: false,
      extracted: false,
      wavePhase: world.rng.range(0, 6),
      bubble: 'Help!',
      bubbleTimer: 160,
    });
  }
  world.events.push({ type: 'sfx', name: 'doorOpen' }, { type: 'sfx', name: 'help' });
}

/** A gate opens once every power station wired to it is gone. */
function openGates(world) {
  world.events.push({ type: 'sfx', name: 'powerDown' });
  for (const g of world.gates) {
    if (g.open) continue;
    const alive = g.powerIds.some(id => world.enemies.some(e => e.id === id && !e.dead));
    if (alive) continue;
    g.open = true;
    g.openAnim = 0.02;
    world.events.push({ type: 'gateOpen', gate: g }, { type: 'sfx', name: 'gateOpen' });
  }
}

function countKill(world, e) {
  const p = world.player;
  if (e.tier === 1) {
    p.combo++;
    p.comboTimer = PLAYER_BASE.comboWindow;
    p.comboMult = comboMultiplier(p.combo);
    p.kills++;
    if (p.scrap && p.hp < p.maxHp) {
      healPlayer(p, p.scrap);
      world.events.push({ type: 'scrap', x: e.x, y: e.y });
    }
    const glorify = GLORIFY_TIERS.find(t => p.combo === t.min);
    if (glorify) world.events.push({ type: 'glorify', text: glorify.text, color: glorify.color, combo: p.combo });
  } else if (p.combo > 0) {
    p.comboTimer = PLAYER_BASE.comboWindow; // props keep a chain alive but do not feed it
  }
  p.score += Math.round((e.score || 0) * p.comboMult);
}

/** Marks an enemy dead and tells the view. No score, drops or side effects. */
export function markDead(world, e, angle, cause) {
  e.hp = 0;
  e.dead = true;
  e.hitFlash = 0;
  e.aimProgress = 0;
  e.windup = 0;
  e.burst = 0;
  e.burn = 0;
  e.deadFrame = world.frame;
  e.deathAngle = angle;
  world.events.push({ type: 'kill', enemy: e, x: e.x, y: e.y, angle, cause });
}

function killEnemy(world, e, angle, cause) {
  markDead(world, e, angle, cause);
  countKill(world, e);
  const wreckKind = wreckOf(e);
  world.events.push({
    type: 'explosion',
    cause: 'death',
    enemy: e,
    x: e.x,
    y: e.y,
    r: e.explosiveRadius || 0,
    size: e.isBoss ? 148 : e.tier === 2 ? 96 : wreckKind ? 84 : 62,
    big: e.isBoss || e.tier === 2 || wreckKind === 'tank' || wreckKind === 'tower',
    wreckKind,
  });
  // Barrels, ammo crates and mines set off their neighbours
  if (e.explosiveRadius > 0) explode(world, e.x, e.y, e.explosiveRadius, e.explosiveDmg, true, e.type === 'landmine' || e.type === 'crawler' ? 'mine' : 'barrel');
  else if (world.player.killBlast && e.tier === 1 && !e.isBoss && world.blastDepth < 4) {
    explode(world, e.x, e.y, 60, 42 * world.player.atkMult, true, 'barrel');
  }
  spawnDrops(world, e);
  if (e.type === 'officer') officerDown(world, e);
  if (e.type === 'prison_bunker') openBunker(world, e);
  else if (e.type === 'power_station') openGates(world);
  if (e.isBoss) world._onBossDead(e);
}

/**
 * info: { cause: 'bullet'|'flame'|'lightning'|'blast'|'crush'|'dash', angle: travel direction of the hit, quiet: merge the numbers }.
 * Returns the damage dealt.
 */
export function damageEnemy(world, e, dmg, isCrit = false, info = null) {
  if (e.dead) return 0;
  const p = world.player;
  const cause = info?.cause ?? 'bullet';
  const angle = info?.angle ?? Math.atan2(e.y - p.y, e.x - p.x);
  if (e.invul || (e.type === 'cracked_rock' && cause !== 'blast')) return 0;
  let amount = dmg * (e.vuln || 1) * (p.furious ? 1.6 : 1);
  if (e.role === 'shield' && cause === 'bullet' && Math.abs(angleDiff(e.turretAngle, angle + Math.PI)) <= SHIELD_ARC) {
    amount *= 0.25;
    e.blockFrame = world.frame;
    world.events.push({ type: 'shieldBlock', x: e.x + Math.cos(e.turretAngle) * e.r, y: e.y + Math.sin(e.turretAngle) * e.r, angle, enemy: e });
  }
  amount = Math.max(1, Math.round(amount));
  e.hp -= amount;
  // Phase 2 cannot be skipped by one lucky burst
  if (e.isBoss && !e.partner && e.phase === 1 && amount < e.maxHp) e.hp = Math.max(e.hp, Math.floor(e.maxHp * 0.5));
  if (!(e.hitFlashCd > 0)) {
    e.hitFlash = 2;
    e.hitFlashCd = 11;
  }
  // Flames and burning tick many times a second: show one growing number instead of a swarm of tiny ones
  e.pendingText = (e.pendingText || 0) + amount;
  if (!info?.quiet || e.hp <= 0 || world.frame >= (e.textFrame || 0)) {
    world.events.push({ type: 'damageText', x: e.x + world.rng.range(-8, 8), y: e.y - e.r - 4, value: e.pendingText, crit: isCrit });
    e.pendingText = 0;
    e.textFrame = world.frame + 9;
  }
  if (e.hp <= 0) killEnemy(world, e, angle, cause);
  return amount;
}

/** Blast at (x, y). Player blasts hurt enemies, enemy blasts hurt the jeep: then the answer is whether it was hit. */
export function explode(world, x, y, radius, damage, fromPlayer = true, cause = 'rocket') {
  world.events.push({ type: 'explosion', cause, x, y, r: radius, size: radius * 1.4, big: radius >= 70, enemy: null });
  world.events.push({ type: 'sfx', name: 'explosion' });
  if (!fromPlayer) {
    const p = world.player;
    return dist(x, y, p.x, p.y) <= radius + p.r * 0.4 && damagePlayer(world, damage, cause, Math.atan2(p.y - y, p.x - x));
  }
  world.blastDepth++;
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.dead || Math.abs(e.x - x) > radius + e.r || Math.abs(e.y - y) > radius + e.r) continue;
    if ((e.emerge ?? 1) < 0.45) continue; // still under its hatch
    if (dist(x, y, e.x, e.y) > radius + e.r) continue;
    damageEnemy(world, e, damage * (e.tier >= 2 ? 1.35 : 1), false, { cause: 'blast', angle: Math.atan2(e.y - y, e.x - x) });
  }
  world.blastDepth--;
  for (let i = 0; i < world.missiles.length; i++) {
    const m = world.missiles[i];
    if (!m.gone && dist(x, y, m.x, m.y) <= radius + m.r) hurtMissile(world, m, damage);
  }
  return true;
}

/** source names the attack for the statistics; angle is the direction the hit travelled. */
export function damagePlayer(world, rawDmg, source = 'other', angle = null) {
  const p = world.player;
  if (p.dead || p.inv > 0 || p.dashInv > 0 || world.god || world.bossDefeated) return false;

  const total = Math.max(1, Math.round(rawDmg * (p.dmgTakenMult || 1)));
  const absorbed = Math.min(p.shield, total);
  const rem = total - absorbed;
  p.shield -= absorbed;
  if (absorbed > 0 && p.shield <= 0) {
    p.shield = 0;
    world.events.push({ type: 'shieldBreak', x: p.x, y: p.y });
  }
  if (rem > 0) {
    p.hp = Math.max(0, p.hp - rem);
    world.events.push({ type: 'damageText', x: p.x, y: p.y - 22, value: rem, playerHit: true });
  }

  if (world.bossActive && world.boss.attack) world.boss.scored = world.boss.attack.kind;
  p.inv = 32;
  p.hitFlash = 3;
  p.shieldRegenDelay = PLAYER_BASE.shieldDelay;
  world.events.push({ type: 'playerHit', dmg: rawDmg, hp: rem, shield: absorbed, source, angle, x: p.x, y: p.y });
  world.events.push({ type: 'sfx', name: 'hurt' });

  if (p.nova && p.novaCd <= 0) p.novaDue = true;
  if (p.hp <= 0) killPlayer(world);
  else if (p.lowHpArmed && p.hp < p.maxHp * 0.28) {
    p.lowHpArmed = false;
    world.events.push({ type: 'lowHp' });
  }
  return true;
}

const NOVA = { r: 160, damage: 70, cd: 240 };

/** Card "Shock Nova". Runs between the steps of a frame, because it empties lists that are being walked when the hit lands. */
export function stepNova(world) {
  const p = world.player;
  if (!p.novaDue) return;
  p.novaDue = false;
  p.novaCd = NOVA.cd;
  world.events.push({ type: 'nova', x: p.x, y: p.y, r: NOVA.r });
  world.bullets = world.bullets.filter(b => b.fromPlayer || dist(b.x, b.y, p.x, p.y) > NOVA.r);
  for (let i = 0; i < world.near.length; i++) {
    const e = world.near[i];
    if (e.dead || (e.emerge ?? 1) < 0.45 || dist(e.x, e.y, p.x, p.y) > NOVA.r + e.r) continue;
    const angle = Math.atan2(e.y - p.y, e.x - p.x);
    if (e.tier === 1 && !e.isBoss) {
      e.knockX = Math.cos(angle) * 8;
      e.knockY = Math.sin(angle) * 8;
    }
    damageEnemy(world, e, NOVA.damage * p.atkMult, false, { cause: 'lightning', angle });
  }
}

function killPlayer(world) {
  const p = world.player;
  if (p.secondWind > 0) {
    p.secondWind--;
    p.hp = Math.round(p.maxHp * 0.45);
    p.shield = p.maxShield;
    p.inv = 120;
    p.lowHpArmed = true;
    world.events.push({ type: 'secondWind', x: p.x, y: p.y }, { type: 'sfx', name: 'upgrade' });
    return;
  }
  p.dead = true;
  p.deaths++;
  p.dashTimer = 0;
  endCombo(world);
  world.events.push({ type: 'explosion', cause: 'death', enemy: null, player: true, x: p.x, y: p.y, r: 0, size: 88, big: true });
  world.events.push({ type: 'sfx', name: 'die' });
  world.state = p.revivesLeft > 0 && !world.noRevivePrompt ? 'revive' : 'over';
}

export function endCombo(world) {
  const p = world.player;
  if (p.combo > 1) world.events.push({ type: 'comboEnd', combo: p.combo });
  p.combo = 0;
  p.comboTimer = 0;
  p.comboMult = 1;
}

export function healPlayer(p, amount) {
  p.hp = clamp(p.hp + amount, 0, p.maxHp);
}

/** Coins after combo, magnet card and hard mode. */
export function coinWorth(world, value) {
  const p = world.player;
  return Math.max(1, Math.round(value * p.comboMult * p.coinMult * (world.hard ? HARD_TUNING.coins : 1)));
}
