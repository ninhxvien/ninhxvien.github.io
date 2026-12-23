// Core gameplay constants: vehicles, guns, heavy weapons, enemies, stage tuning and economy.
// All balance numbers live here; tools/balance.mjs measures them.

export { CARD_RARITY, SKILL_CARDS } from './cards.js';

export const VIEW_W = 540;
export const VIEW_H = 960;
export const WORLD_W = VIEW_W; // Legacy alias for viewport width (stages may set wider stage.width!)
export const TILE_SIZE = 36;
export const DT = 1 / 60;

export const PLAYER_BASE = {
  r: 15,
  maxHp: 220,
  maxShield: 40,
  speed: 4.0,
  range: 224,
  maxCargo: 8,
  captainCdMax: 900, // 15s cooldown for Captain Airstrike
  dashCdMax: 130,
  dashFrames: 13,
  dashInvFrames: 11,
  dashMult: 2.7,
  crushSpeed: 1.6, // infantry dies under the wheels above this speed
  shieldRegen: 0.1, // per frame, after shieldDelay frames without a hit
  shieldDelay: 270,
  coinRange: 95,
  comboWindow: 150, // 2.5s
};

/** Share of the damage taken after losing the same stage 0, 1, 2.. times in a row. A win clears it. */
export const SUPPORT = [1, 0.8, 0.65, 0.52, 0.42];

// Garage: UPGRADE_COSTS[lv] is the price of going from lv to lv + 1 (hull, gun and heavy each have 5 levels)
export const UPGRADE_COSTS = [0, 400, 900, 1700, 2800];

// 5 Equipable Vehicle Chassis (price 0 = owned from the start)
export const VEHICLES = {
  jeep: {
    id: 'jeep',
    name: 'Scout Jeep',
    badge: 'FAST DASH',
    desc: 'Light and easy to drive. The quickest dash of all.',
    price: 0,
    bodyKey: 'jeep_body',
    bodyLv4Key: 'jeep_body_lv4',
    hp: 220,
    shield: 40,
    speed: 4.0,
    dashCd: 108,
    rangeBonus: 0,
    atkBonus: 0,
    critBonus: 0,
    fireRateBonus: 0,
    dmgTakenMult: 1.0,
    maxCargo: 8,
  },
  humvee: {
    id: 'humvee',
    name: 'Desert Humvee',
    badge: 'THICK ARMOR',
    desc: 'More health and shield, room for 10 prisoners.',
    price: 1800,
    bodyKey: 'veh_humvee',
    bodyLv4Key: 'veh_humvee',
    hp: 290,
    shield: 65,
    speed: 3.85,
    dashCd: 130,
    rangeBonus: 12,
    atkBonus: 0.05,
    critBonus: 0,
    fireRateBonus: 0,
    dmgTakenMult: 0.95,
    maxCargo: 10,
  },
  striker: {
    id: 'striker',
    name: 'Red Striker',
    badge: 'FAST & CRITICAL',
    desc: 'Drives fast, fires fast, crits often, but the hull is thin.',
    price: 3200,
    bodyKey: 'veh_striker',
    bodyLv4Key: 'veh_striker',
    hp: 225,
    shield: 50,
    speed: 4.4,
    dashCd: 120,
    rangeBonus: 18,
    atkBonus: 0.12,
    critBonus: 0.1,
    fireRateBonus: 0.12,
    dmgTakenMult: 1.0,
    maxCargo: 8,
  },
  protector: {
    id: 'protector',
    name: 'Protector APC',
    badge: 'HEAVY ARMOR',
    desc: 'Slow but solid: takes 10% less damage, big rescue bay.',
    price: 4500,
    bodyKey: 'veh_protector',
    bodyLv4Key: 'veh_protector',
    hp: 340,
    shield: 85,
    speed: 3.65,
    dashCd: 145,
    rangeBonus: 0,
    atkBonus: 0.04,
    critBonus: 0,
    fireRateBonus: 0,
    dmgTakenMult: 0.9,
    maxCargo: 12,
  },
  thor: {
    id: 'thor',
    name: 'Thor War Rig',
    badge: 'FIREPOWER +20%',
    desc: 'Elite vehicle: thick armor, long range, heavy firepower.',
    price: 9000,
    bodyKey: 'veh_thor',
    bodyLv4Key: 'veh_thor',
    hp: 310,
    shield: 90,
    speed: 4.15,
    dashCd: 122,
    rangeBonus: 26,
    atkBonus: 0.2,
    critBonus: 0.08,
    fireRateBonus: 0.08,
    dmgTakenMult: 0.86,
    maxCargo: 10,
  },
};

export const VEHICLE_ORDER = ['jeep', 'humvee', 'striker', 'protector', 'thor'];

// 5 Equipable Primary Turret Guns (hotkey 1..5 or Q). tag = ASCII label for floating text.
export const MAIN_GUNS = {
  vulcan: {
    id: 'vulcan',
    name: 'Vulcan Gun',
    short: 'VULCAN',
    tag: 'VULCAN',
    icon: 'eq_gun_vulcan',
    turretKey: 'jeep_gun_mg',
    turretLv4Key: 'jeep_gun_aagun',
    bulletKind: 'bullet',
    desc: 'Two steady barrels, tight shots. Good at everything.',
    price: 0,
    color: '#ffe26a',
    rangeBonus: 0,
    tiers: [
      null,
      { cd: 11, damage: 16, speed: 9.2, pellets: 2, spread: 0.06, bulletR: 4, life: 38, pierce: 0, splash: 0 },
      { cd: 10, damage: 18, speed: 9.8, pellets: 2, spread: 0.08, bulletR: 4.5, life: 38, pierce: 0, splash: 0 },
      { cd: 10, damage: 15, speed: 10.2, pellets: 3, spread: 0.16, bulletR: 5, life: 38, pierce: 0, splash: 0 },
      { cd: 9, damage: 13, speed: 11.0, pellets: 4, spread: 0.22, bulletR: 5.5, life: 38, pierce: 0, splash: 0 },
    ],
  },
  gatling: {
    id: 'gatling',
    name: 'Gatling Gun',
    short: 'GATLING',
    tag: 'GATLING',
    icon: 'eq_gun_gatling',
    turretKey: 'turret_gatling',
    turretLv4Key: 'turret_gatling',
    bulletKind: 'bullet',
    desc: 'Pours bullets into one target. Made for bosses.',
    price: 1800,
    color: '#ffdd57',
    rangeBonus: 8,
    tiers: [
      null,
      { cd: 4, damage: 13, speed: 10.6, pellets: 1, spread: 0.09, bulletR: 3.8, life: 36, pierce: 0, splash: 0 },
      { cd: 4, damage: 15, speed: 11.0, pellets: 1, spread: 0.10, bulletR: 4.0, life: 36, pierce: 0, splash: 0 },
      { cd: 4, damage: 10.5, speed: 11.4, pellets: 2, spread: 0.12, bulletR: 4.2, life: 36, pierce: 0, splash: 0 },
      { cd: 4, damage: 12.5, speed: 11.8, pellets: 2, spread: 0.14, bulletR: 4.5, life: 36, pierce: 0, splash: 0 },
    ],
  },
  cannon: {
    id: 'cannon',
    name: 'Blast Cannon',
    short: 'CANNON',
    tag: 'CANNON',
    icon: 'eq_gun_cannon',
    turretKey: 'turret_cannon2',
    turretLv4Key: 'turret_cannon2',
    bulletKind: 'cannon_shell',
    desc: 'Shells explode and clear enemies that stand together.',
    price: 3000,
    color: '#ff944d',
    rangeBonus: 18,
    tiers: [
      null,
      { cd: 24, damage: 50, speed: 8.8, pellets: 1, spread: 0.04, bulletR: 6.5, life: 44, pierce: 0, splash: 44 },
      { cd: 22, damage: 56, speed: 9.2, pellets: 1, spread: 0.04, bulletR: 6.5, life: 44, pierce: 0, splash: 48 },
      { cd: 22, damage: 35, speed: 9.5, pellets: 2, spread: 0.15, bulletR: 6.8, life: 44, pierce: 0, splash: 50 },
      { cd: 20, damage: 37, speed: 9.8, pellets: 2, spread: 0.17, bulletR: 7.0, life: 44, pierce: 0, splash: 54 },
    ],
  },
  flamer: {
    id: 'flamer',
    name: 'Flamethrower',
    short: 'FLAME',
    tag: 'FLAMER',
    icon: 'eq_gun_flamer',
    turretKey: 'turret_flamer',
    turretLv4Key: 'turret_flamer',
    bulletKind: 'flame',
    desc: 'Short range, but burns through whole lines, shields included.',
    price: 2400,
    color: '#ff6d2e',
    rangeBonus: -30,
    tiers: [
      null,
      { cd: 4, damage: 7.5, speed: 6.8, pellets: 2, spread: 0.18, bulletR: 9, life: 27, pierce: 4, splash: 0 },
      { cd: 4, damage: 8.5, speed: 7.0, pellets: 2, spread: 0.22, bulletR: 9.5, life: 28, pierce: 4, splash: 0 },
      { cd: 4, damage: 6.5, speed: 7.3, pellets: 3, spread: 0.25, bulletR: 10, life: 29, pierce: 5, splash: 0 },
      { cd: 4, damage: 7.4, speed: 7.6, pellets: 3, spread: 0.28, bulletR: 10.5, life: 30, pierce: 5, splash: 0 },
    ],
  },
  plasma: {
    id: 'plasma',
    name: 'Tesla Gun',
    short: 'TESLA',
    tag: 'LASER',
    icon: 'eq_gun_plasma',
    turretKey: 'turret_laser',
    turretLv4Key: 'turret_laser',
    bulletKind: 'lightning',
    desc: 'The longest range. Lightning goes through a whole column.',
    price: 4000,
    color: '#48eaff',
    rangeBonus: 46,
    tiers: [
      null,
      { cd: 15, damage: 34, speed: 13.5, pellets: 1, spread: 0.03, bulletR: 5.5, life: 42, pierce: 2, splash: 0 },
      { cd: 14, damage: 37, speed: 14.0, pellets: 1, spread: 0.04, bulletR: 5.5, life: 42, pierce: 3, splash: 0 },
      { cd: 14, damage: 22, speed: 14.5, pellets: 2, spread: 0.09, bulletR: 5.8, life: 42, pierce: 3, splash: 0 },
      { cd: 13, damage: 24, speed: 15.0, pellets: 2, spread: 0.11, bulletR: 6.0, life: 42, pierce: 4, splash: 0 },
    ],
  },
};

export const MAIN_GUN_ORDER = ['vulcan', 'gatling', 'cannon', 'flamer', 'plasma'];

// 4 Equipable Secondary Heavy Missile/Rocket Systems (hotkey R or Tab)
export const HEAVY_WEAPONS = {
  he_rocket: {
    id: 'he_rocket',
    name: 'Heavy Rocket',
    short: 'ROCKET',
    tag: 'ROCKET',
    icon: 'eq_hvy_rocket',
    kind: 'player_rocket',
    price: 0,
    cdMax: 52,
    baseDmg: [0, 58, 74, 88, 110],
    splash: [0, 54, 64, 74, 86],
    count: [0, 1, 1, 1, 1],
    desc: 'Flies straight ahead of the jeep. Quick reload, big blast.',
  },
  swarm_missile: {
    id: 'swarm_missile',
    name: 'Missile Swarm',
    short: 'SWARM',
    tag: 'SWARM',
    icon: 'eq_hvy_swarm',
    kind: 'player_swarm',
    price: 2000,
    cdMax: 62,
    baseDmg: [0, 30, 36, 34, 41],
    splash: [0, 42, 42, 44, 46],
    count: [0, 3, 3, 4, 5],
    desc: 'Launches a swarm of small homing missiles.',
  },
  napalm_mortar: {
    id: 'napalm_mortar',
    name: 'Napalm Mortar',
    short: 'NAPALM',
    tag: 'NAPALM',
    icon: 'eq_hvy_napalm',
    kind: 'player_napalm',
    price: 2600,
    cdMax: 74,
    baseDmg: [0, 60, 74, 88, 106],
    splash: [0, 70, 74, 78, 82],
    count: [0, 1, 1, 1, 1],
    desc: 'Arcs over cover, splits into 3 and leaves burning ground.',
  },
  pierce_torpedo: {
    id: 'pierce_torpedo',
    name: 'Piercing Torpedo',
    short: 'TORPEDO',
    tag: 'TORPEDO',
    icon: 'eq_hvy_torpedo',
    kind: 'player_torpedo',
    price: 3400,
    cdMax: 58,
    baseDmg: [0, 62, 78, 94, 116],
    splash: [0, 56, 60, 66, 72],
    count: [0, 1, 1, 1, 1],
    desc: 'Very fast. Goes through a whole convoy, then explodes.',
  },
};

export const HEAVY_WEAPON_ORDER = ['he_rocket', 'swarm_missile', 'napalm_mortar', 'pierce_torpedo'];

// tier: 1 enemy, 2 building, 3 obstacle (auto-aim priority).
// solidR > 0 blocks the jeep. windup = telegraph frames before the shot leaves. keep = [near, far] distance band.
// surface feeds the hit sparks: flesh | metal | wood | stone.
export const ENEMY_TYPES = {
  soldier: {
    role: 'rifle', hp: 32, r: 12, speed: 1.05, tier: 1, score: 60, range: 330, keep: [130, 185], coins: 1,
    fireCd: 78, windup: 10, bulletSpeed: 3.2, bulletDmg: 12, color: '#8bc34a', infantry: true, surface: 'flesh',
  },
  bazooka_soldier: {
    role: 'bazooka', hp: 48, r: 13, speed: 0.85, tier: 1, score: 110, range: 360, keep: [170, 235], coins: 2,
    fireCd: 130, windup: 30, bulletSpeed: 2.9, bulletDmg: 22, color: '#558b2f', infantry: true, surface: 'flesh',
  },
  tunnel_soldier: {
    role: 'rifle', hp: 34, r: 12, speed: 1.15, tier: 1, score: 80, range: 320, keep: [120, 175], coins: 1,
    fireCd: 76, windup: 10, bulletSpeed: 3.4, bulletDmg: 12, color: '#7cb342', infantry: true, surface: 'flesh',
  },
  hidden_turret: {
    role: 'hidden', hp: 170, r: 19, speed: 0, tier: 1, score: 150, range: 330, coins: 3, solidR: 16,
    fireCd: 100, windup: 28, bulletSpeed: 3.4, bulletDmg: 18, color: '#607d8b', surface: 'metal',
  },
  circle_tower: {
    role: 'circle', hp: 230, r: 22, speed: 0, tier: 1, score: 200, range: 370, coins: 4, solidR: 19,
    fireCd: 105, windup: 27, burst: 3, burstGap: 24, bulletSpeed: 2.7, bulletDmg: 14, color: '#5c6bc0', surface: 'metal',
  },
  turret: { // no visual = siege mortar
    role: 'siege', hp: 160, r: 18, speed: 0, tier: 1, score: 140, range: 420, coins: 3, solidR: 16,
    fireCd: 135, windup: 14, bulletSpeed: 0, bulletDmg: 24, color: '#78909c', surface: 'metal',
  },
  sniper: {
    role: 'sniper', hp: 80, r: 14, speed: 0, tier: 1, score: 160, range: 400, coins: 2, solidR: 14,
    fireCd: 125, aimDur: 66, bulletSpeed: 7.4, bulletDmg: 24, color: '#ef5350', surface: 'wood',
  },
  tank: {
    role: 'tank', hp: 240, r: 20, speed: 0.8, tier: 1, score: 220, range: 380, keep: [170, 230], coins: 4, solidR: 21,
    fireCd: 105, windup: 30, bulletSpeed: 4.1, bulletDmg: 22, color: '#546e7a', surface: 'metal',
  },
  rocket_tank: {
    role: 'missile', hp: 250, r: 21, speed: 0.65, tier: 1, score: 240, range: 400, keep: [210, 280], coins: 5, solidR: 21,
    fireCd: 140, windup: 34, bulletSpeed: 2.9, bulletDmg: 22, color: '#455a64', surface: 'metal',
  },
  wall_cannon: {
    role: 'wall', hp: 280, r: 20, speed: 0, tier: 1, score: 260, range: 520, coins: 5, solidR: 20,
    fireCd: 140, windup: 34, bulletSpeed: 3.8, bulletDmg: 20, color: '#8d6e63', surface: 'stone',
  },
  power_station: {
    hp: 210, r: 24, speed: 0, tier: 2, score: 300, range: 0, coins: 5, solidR: 19,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#29b6f6', solid: true, surface: 'metal',
  },
  prison_bunker: {
    hp: 120, r: 24, speed: 0, tier: 2, score: 180, range: 0, solidR: 19,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#a1887f', solid: true, surface: 'stone',
  },
  supply_warehouse: {
    hp: 130, r: 24, speed: 0, tier: 2, score: 200, range: 0, coins: 5, solidR: 19,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#ffb74d', solid: true, surface: 'wood',
  },
  wood_fence: {
    hp: 42, r: 16, speed: 0, tier: 3, score: 25, range: 0,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#8d6e63', solid: true, halfW: 26, halfH: 11, surface: 'wood',
  },
  red_barrel: {
    hp: 28, r: 14, speed: 0, tier: 3, score: 50, range: 0,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#e53935', explosiveRadius: 88, explosiveDmg: 110, surface: 'metal',
  },
  exp_crate: {
    hp: 30, r: 16, speed: 0, tier: 3, score: 50, range: 0,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#ff7043', explosiveRadius: 88, explosiveDmg: 110, surface: 'wood',
  },
  landmine: {
    hp: 18, r: 12, speed: 0, tier: 3, score: 35, range: 0,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 26, color: '#ef5350', explosiveRadius: 52, explosiveDmg: 60, surface: 'metal',
  },
  crate: {
    hp: 45, r: 15, speed: 0, tier: 3, score: 30, range: 0,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#d7ccc8', surface: 'wood',
  },
  cracked_rock: { // hides a secret (secrets.js); only blasts hurt it
    hp: 150, r: 24, speed: 0, tier: 3, score: 100, range: 0, solidR: 22,
    fireCd: 9999, bulletSpeed: 0, bulletDmg: 0, color: '#9e9e9e', surface: 'stone',
  },
  // The clever ones. Their own behaviour is in elites.js.
  officer: {
    role: 'officer', hp: 130, r: 13, speed: 1.15, tier: 1, score: 300, range: 330, keep: [205, 262], coins: 8,
    fireCd: 115, windup: 14, burst: 2, burstGap: 9, bulletSpeed: 3.6, bulletDmg: 11, color: '#b0302b', infantry: true, surface: 'flesh',
  },
  engineer: {
    role: 'engineer', hp: 70, r: 12, speed: 1.3, tier: 1, score: 200, range: 250, keep: [195, 250], coins: 4,
    fireCd: 130, windup: 14, bulletSpeed: 3.2, bulletDmg: 9, color: '#bd9048', infantry: true, surface: 'flesh',
  },
  raider: { // light: the jeep can ram it
    role: 'raider', hp: 150, r: 17, speed: 3.5, tier: 1, score: 260, range: 250, coins: 5, light: true,
    fireCd: 85, windup: 12, burst: 5, burstGap: 5, bulletSpeed: 4.2, bulletDmg: 9, color: '#7a3030', surface: 'metal',
  },
  hunter: {
    role: 'hunter', hp: 46, r: 13, speed: 3.2, tier: 1, score: 130, range: 400, coins: 2, fly: true,
    fireCd: 150, bulletSpeed: 0, bulletDmg: 15, color: '#ff3a2a', surface: 'metal',
  },
  crawler: {
    role: 'crawler', hp: 24, r: 11, speed: 3.0, tier: 1, score: 70, range: 0, coins: 1, light: true,
    fireCd: 60, bulletSpeed: 0, bulletDmg: 22, color: '#ff7043', explosiveRadius: 52, explosiveDmg: 70, surface: 'metal',
  },
  boss_bulldozer: {
    hp: 15000, r: 42, speed: 1.25, tier: 1, score: 1500, range: 540, coins: 16, solidR: 38, surface: 'metal',
    title: 'SANDSTORM DOZER',
  },
  boss_railtank: {
    hp: 15500, r: 44, speed: 1.6, tier: 1, score: 2200, range: 540, coins: 18, solidR: 40, surface: 'metal',
    title: 'RAILGUN TITAN',
  },
  boss_citadel: {
    hp: 17500, r: 48, speed: 1.0, tier: 1, score: 3200, range: 560, coins: 22, solidR: 44, surface: 'metal',
    title: 'CRIMSON TYRANT',
  },
  boss_gunship: {
    hp: 14500, r: 46, speed: 3.1, tier: 1, score: 2400, range: 560, coins: 18, fly: true, surface: 'metal',
    title: 'IRON HAWK',
  },
  boss_spider: {
    hp: 15200, r: 44, speed: 1.7, tier: 1, score: 2600, range: 540, coins: 20, solidR: 34, surface: 'metal',
    title: 'SPIDER QUEEN',
  },
  boss_flame: { // hunts together with boss_storm
    hp: 8000, r: 38, speed: 2.1, tier: 1, score: 1500, range: 540, coins: 12, solidR: 32, surface: 'metal',
    title: 'HELLSTORM TWINS',
  },
  boss_storm: {
    hp: 8000, r: 38, speed: 2.0, tier: 1, score: 1500, range: 540, coins: 12, solidR: 32, surface: 'metal',
    title: 'HELLSTORM TWINS',
  },
};

// Same sim type, different picture = different role. Overrides ENEMY_TYPES.
export const ENEMY_VARIANTS = {
  'bazooka_soldier/shotgun': {
    role: 'shotgun', hp: 68, speed: 1.4, range: 190, keep: [85, 118], fireCd: 90, windup: 27, bulletSpeed: 3.7, bulletDmg: 15, coins: 1,
  },
  'bazooka_soldier/bomb': {
    role: 'bomb', hp: 44, speed: 0.95, range: 330, keep: [190, 250], fireCd: 130, windup: 12, bulletDmg: 20, coins: 1,
  },
  'bazooka_soldier/shield': {
    role: 'shield', hp: 90, speed: 0.72, range: 260, keep: [0, 46], fireCd: 105, windup: 12, bulletSpeed: 3.0, bulletDmg: 11, coins: 2,
  },
  'turret/flak': {
    role: 'flak', hp: 150, range: 370, fireCd: 95, windup: 20, burst: 3, burstGap: 9, bulletSpeed: 3.9, bulletDmg: 12,
  },
  'turret/tower4': {
    role: 'quad', hp: 180, range: 370, fireCd: 100, windup: 27, burst: 2, burstGap: 16, bulletSpeed: 3.5, bulletDmg: 15,
  },
};

/** What makes an elite: `volley` = one more shot per burst for the roles that fire one by one. */
export const ELITE = { hp: 2.3, cd: 0.8, score: 2, r: 1.15, volley: new Set(['rifle', 'bazooka', 'tank']) };

// Per stage difficulty and mission. fireGap = frames between two enemy attacks starting anywhere on screen.
// salvo = extra rounds per rifle burst, shot = speed of enemy orbs, lead = chance that a gunner aims where the jeep is going instead of where it is.
// bossHp is for a starter gun; a stronger gun meets a tougher boss, see bossToughness().
// iq = share of the soldiers and tanks that think (dodge, take cover, spread out) and how often a boss picks its attack
// to suit what the player is doing instead of following its plan.
// third = the third mission star: 'time' (timeSec) or 'nodeath'.
export const STAGE_TUNING = [
  { hp: 1.0, dmg: 1.3, cd: 1.0, fireGap: 11, salvo: 0, shot: 1.0, lead: 0, iq: 0.2, bossHp: 1.0, powNeed: 6, third: 'time', timeSec: 200, clear: 320, firstClear: 300 },
  { hp: 1.18, dmg: 1.8, cd: 0.9, fireGap: 9, salvo: 1, shot: 1.05, lead: 0.15, iq: 0.4, bossHp: 1.05, powNeed: 8, third: 'nodeath', timeSec: 0, clear: 400, firstClear: 400 },
  { hp: 1.5, dmg: 2.9, cd: 0.76, fireGap: 6, salvo: 1, shot: 1.09, lead: 0.3, iq: 0.55, bossHp: 1.15, powNeed: 8, third: 'time', timeSec: 190, clear: 480, firstClear: 500 },
  { hp: 1.5, dmg: 2.25, cd: 0.84, fireGap: 6, salvo: 1, shot: 1.13, lead: 0.4, iq: 0.65, bossHp: 1.2, powNeed: 10, third: 'nodeath', timeSec: 0, clear: 560, firstClear: 650 },
  { hp: 1.75, dmg: 3.4, cd: 0.76, fireGap: 5, salvo: 2, shot: 1.17, lead: 0.5, iq: 0.8, bossHp: 1.25, powNeed: 10, third: 'time', timeSec: 210, clear: 640, firstClear: 800 },
  { hp: 1.95, dmg: 4.2, cd: 0.74, fireGap: 4, salvo: 2, shot: 1.2, lead: 0.55, iq: 0.9, bossHp: 1.3, powNeed: 12, third: 'nodeath', timeSec: 0, clear: 750, firstClear: 1200 },
];

/**
 * A boss fight should last: without this a maxed gun ends it in five seconds, with full scaling upgrades would be
 * worthless. power = damage per second compared with a starter gun; twice the power still kills 1.3 times as fast.
 */
export const bossToughness = power => Math.max(1, power) ** 0.6;
export const ORB_SPEED_MAX = 4.4;

// Second difficulty (opts.hard), for a player who has finished the game: every stage is first pulled `pull` of the way to
// the last one, then multiplied (hp, dmg, cd, fireGap, shot, coins) or raised (salvo, lead). Everybody thinks (iq 1).
export const HARD_TUNING = { pull: 0.8, hp: 1.45, dmg: 2.75, cd: 0.56, fireGap: 0.5, salvo: 1, shot: 1.1, lead: 0.3, coins: 1.6 };

export function stageTuning(stageIndex, hard) {
  const t = { ...STAGE_TUNING[stageIndex] };
  if (!hard) return t;
  const h = HARD_TUNING;
  const last = STAGE_TUNING[STAGE_TUNING.length - 1];
  const pulled = k => t[k] + (last[k] - t[k]) * h.pull;
  for (const k of ['hp', 'dmg', 'cd', 'shot']) t[k] = pulled(k) * h[k];
  t.fireGap = Math.max(2, Math.round(pulled('fireGap') * h.fireGap));
  t.salvo = Math.round(pulled('salvo')) + h.salvo;
  t.lead = pulled('lead') + h.lead;
  t.iq = 1;
  t.bossHp *= h.hp;
  return t;
}

export const BULLET_CAP = 45; // enemy bullets on screen
export const BULLET_CAP_PHASE2 = 60;

export const GLORIFY_TIERS = [
  { min: 30, text: 'LEGENDARY!', color: '#ff1744' },
  { min: 20, text: 'GODLIKE!', color: '#ff3d00' },
  { min: 12, text: 'UNSTOPPABLE!', color: '#ff6d00' },
  { min: 8, text: 'RAMPAGE!', color: '#ff9100' },
  { min: 5, text: 'KILLING SPREE!', color: '#ffc400' },
  { min: 3, text: 'TRIPLE KILL!', color: '#e040fb' },
  { min: 2, text: 'DOUBLE KILL!', color: '#29b6f6' },
];

/** Combo multiplier for score and coins: every 5 chained kills add x0.1, up to x2. */
export const comboMultiplier = combo => Math.min(2, 1 + Math.floor(combo / 5) * 0.1);

/** Coins paid after a run. world.player.coins already carries the combo and hard multipliers. */
export function stageReward(world, { firstClear = world.firstClear } = {}) {
  const p = world.player;
  const tune = STAGE_TUNING[world.stageIndex];
  const scale = world.hard ? HARD_TUNING.coins : 1;
  const breakdown = [{ label: 'Coins collected', coins: p.coins }];
  const add = (label, coins) => {
    if (coins > 0) breakdown.push({ label, coins: Math.round(coins) });
  };
  if (world.bossDefeated) {
    add('Stage cleared', tune.clear * scale);
    add(`Mission stars ×${world.missionStars}`, world.missionStars * 60 * scale);
  }
  add(`Prisoners rescued ×${p.extractedCount}`, p.extractedCount * 12 * scale);
  if (world.bossDefeated && firstClear) add('First clear bonus', tune.firstClear * scale);
  return { coins: breakdown.reduce((sum, b) => sum + b.coins, 0), breakdown };
}
