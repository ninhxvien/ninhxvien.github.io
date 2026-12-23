// What the menus know about the game: the three garage slots with stat bars worked out from the
// sim's own numbers, and the campaign. Prices, names and descriptions stay in sim/data.js.

import { ENEMY_TYPES, HEAVY_WEAPON_ORDER, HEAVY_WEAPONS, MAIN_GUN_ORDER, MAIN_GUNS, PLAYER_BASE, STAGE_TUNING, UPGRADE_COSTS, VEHICLE_ORDER, VEHICLES } from '../sim/data.js';
import { ENCOUNTERS } from '../sim/encounters.js';
import { STAGES } from '../sim/levels.js';
import { createPlayer } from '../sim/player.js';
import { clock } from './dom.js';

export const MAX_LEVEL = 5;

const one = v => v.toFixed(1);
const whole = v => String(Math.round(v));
const seconds = v => `${one(v)} s`;
const player = loadout => createPlayer({ x: 0, y: 0 }, loadout);

function vehicleStats(id, loadout) {
  const p = player({ ...loadout, vehicle: id });
  return [
    { label: 'Health', value: p.maxHp, text: whole(p.maxHp) },
    { label: 'Shield', value: p.maxShield, text: whole(p.maxShield) },
    { label: 'Speed', value: p.speed, text: whole(p.speed * 20), floor: 3 },
    { label: 'Firepower', value: p.atkMult, text: `${whole(p.atkMult * 100)}%`, floor: 0.8 },
    { label: 'Dash recharge', value: 1 / p.dashCdMax, text: seconds(p.dashCdMax / 60) },
    { label: 'Prisoner seats', value: p.maxCargo, text: whole(p.maxCargo) },
  ];
}

function gunStats(id, loadout) {
  const p = player({ ...loadout, mainGun: id });
  const t = MAIN_GUNS[id].tiers[1];
  const power = (t.damage * t.pellets * 60 * p.gunLvMult) / t.cd;
  const crowd = Math.max(t.splash / 54, t.pierce / 5);
  return [
    { label: 'Damage/sec', value: power, text: whole(power) },
    { label: 'Range', value: PLAYER_BASE.range + MAIN_GUNS[id].rangeBonus, text: whole(PLAYER_BASE.range + MAIN_GUNS[id].rangeBonus), floor: 120 },
    { label: 'Fire rate', value: 60 / t.cd, text: `${one(60 / t.cd)}/s` },
    { label: 'Crowd control', value: crowd, text: t.splash ? `Blast ${t.splash}` : t.pierce ? `Pierce ${t.pierce}` : 'None' },
  ];
}

function heavyStats(id, loadout) {
  const p = player({ ...loadout, heavyWeapon: id });
  const w = HEAVY_WEAPONS[id];
  const reload = (w.cdMax * p.heavyCdMult) / 60;
  return [
    { label: 'Damage', value: w.baseDmg[1] * w.count[1] * p.heavyLvMult, text: whole(w.baseDmg[1] * w.count[1] * p.heavyLvMult) },
    { label: 'Blast radius', value: w.splash[1], text: whole(w.splash[1]) },
    { label: 'Reload', value: 1 / reload, text: seconds(reload) },
    { label: 'Rockets', value: w.count[1], text: whole(w.count[1]) },
  ];
}

/** Keys are the ones the save and the sim use for a loadout. */
export const SLOTS = {
  vehicle: { tab: 'Vehicles', icon: 'jeep', items: VEHICLES, order: VEHICLE_ORDER, level: 'hullLv', part: 'Hull', use: 'Use this one', stats: vehicleStats },
  mainGun: { tab: 'Guns', icon: 'gun', items: MAIN_GUNS, order: MAIN_GUN_ORDER, level: 'gunLv', part: 'Main gun', use: 'Equip gun', stats: gunStats },
  heavyWeapon: { tab: 'Rockets', icon: 'he_rocket', items: HEAVY_WEAPONS, order: HEAVY_WEAPON_ORDER, level: 'heavyLv', part: 'Launcher', use: 'Equip launcher', stats: heavyStats },
};

/** What each upgrade level bolts on, level 2 first. The models are in art/models/kits.py. */
const HULL_PARTS = {
  jeep: ['Bull Bar', 'Bolt-on Armor', 'Flame Pipes', 'War Bull'],
  humvee: ['Winch Bumper', 'Slat Cage', 'Big Blower', 'Iron Rhino'],
  striker: ['Front Wing', 'Blade Fenders', 'Twin Turbos', 'Shark Mode'],
  protector: ['Dozer Teeth', 'Armor Bricks', 'Quad Stacks', 'Spike Roller'],
  thor: ['Storm Jaw', 'Shock Blades', 'Tesla Coils', 'Thunder God'],
};
const GUN_PARTS = ['Gun Shield', 'Ammo Drums', 'Autocannons', 'Overcharge Core'];
const RACK_PARTS = ['Rocket Tubes', 'Twin Racks', 'Quad Racks', 'Missile Battery'];

/** Name of the part a level adds, or null for level 1 and past the last one. */
export const partOf = (slot, vehicle, level) => ({ vehicle: HULL_PARTS[vehicle], mainGun: GUN_PARTS, heavyWeapon: RACK_PARTS })[slot]?.[level - 2] ?? null;

const best = {};
/** The longest bar of each stat: the best item of the slot at the highest level. */
function bestOf(slot) {
  if (!best[slot]) {
    const { order, stats, level } = SLOTS[slot];
    const all = order.map(id => stats(id, { [level]: MAX_LEVEL }));
    best[slot] = all[0].map((_, i) => Math.max(...all.map(list => list[i].value)));
  }
  return best[slot];
}

/** [{ label, text, share 0..1 }] of one item at the upgrade level of the given loadout. */
export function statsOf(slot, id, loadout) {
  const top = bestOf(slot);
  return SLOTS[slot].stats(id, loadout).map(({ label, value, text, floor = 0 }, i) => ({
    label, text, share: Math.max(0.03, Math.min(1, (value - floor) / Math.max(1e-6, top[i] - floor))),
  }));
}

export const priceOf = (slot, id) => SLOTS[slot].items[id]?.price ?? 0;
export const upgradeCost = level => (level < MAX_LEVEL ? UPGRADE_COSTS[level] : null);

/** Is there anything in the garage this save can pay for? */
export function canAfford(save) {
  const { coins, loadout } = save.data;
  return Object.entries(SLOTS).some(([slot, s]) =>
    s.order.some(id => !save.owns(slot, id) && priceOf(slot, id) <= coins) || (upgradeCost(loadout[s.level]) ?? Infinity) <= coins);
}

// ---------- campaign ----------

/** at = place on the map in percent, from the top left corner. */
export const CAMPAIGN = [
  { name: 'Coastal Landing', icon: 'beach', color: '#f0b95c', at: [20, 88], brief: 'Land on the beach, cross two bridges and take the shore.' },
  { name: 'Ancient Ruins', icon: 'ruins', color: '#b9c96a', at: [62, 78], brief: 'Weave between fallen columns. Enemies hide on both sides.' },
  { name: 'Naval Shipyard', icon: 'harbor', color: '#57b6de', at: [82, 56], brief: 'Three narrow piers under fire from the warships offshore.' },
  { name: 'Jungle Swamp', icon: 'jungle', color: '#6fc25a', at: [40, 46], brief: 'Thick jungle and muddy water. Enemies climb out of tunnels.' },
  { name: 'Burning Highlands', icon: 'volcano', color: '#f2703f', at: [18, 25], brief: 'Scorched red ground, with enemy armor lined up and waiting.' },
  { name: 'Citadel Airbase', icon: 'citadel', color: '#d85560', at: [64, 13], brief: 'Their last stronghold. Bring it down and the war is over.' },
];

export const bossName = i => ENEMY_TYPES[ENCOUNTERS[i]?.boss ?? STAGES[i].boss.type]?.title ?? 'STAGE BOSS';

/** The three mission stars of a stage, before it starts. */
export function missionsOf(stageIndex) {
  const t = STAGE_TUNING[stageIndex];
  return ['Defeat the boss', `Rescue ${t.powNeed} prisoners`, t.third === 'time' ? `Finish within ${clock(t.timeSec)}` : 'Never go down'];
}

export const TIPS = [
  'The gun aims at the nearest target by itself. Your job is to drive.',
  'Nothing can hurt you during a dash. You can even dash through bullets.',
  'Run foot soldiers over at full speed and save the bullets.',
  'The steel gate opens once every power station is destroyed.',
  'Take prisoners to the helipad. Each one who boards repairs the jeep a little.',
  'Prisoners in yellow carry gun parts: rescue one to gain a gun star.',
  'Chain kills to multiply score and coins, up to double.',
  'Shield troopers fear fire, lightning and explosions. Do not waste bullets on the shield.',
  'A red ring on the ground means a shell is coming. Get out of it.',
  'A boss that misses its charge is stunned for a moment. Give it everything.',
  'Homing missiles can be shot down.',
  'Red barrels make a big blast. Wait until enemies stand next to one.',
];
