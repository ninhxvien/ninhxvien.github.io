// What every sim entity looks like: model names, sizes, how it dies. Pure data.

/** Height of the gun ring on each player vehicle; the ring sits at x = -3. */
export const RING_X = -3;
export const VEHICLE = {
  jeep: { ring: 19, wheel: 7, seats: [[-15, 5], [-15, -5], [-22, 5], [-22, -5]], seatY: 12, sway: 1.25, gunner: true },
  humvee: { ring: 27, wheel: 7.5, seats: [], sway: 1 },
  striker: { ring: 20, wheel: 7, seats: [], sway: 1.1 },
  protector: { ring: 29, wheel: 7.5, seats: [], sway: 0.65 },
  thor: { ring: 24, wheel: 8, seats: [], sway: 0.75 },
};

const SOLDIER = { kind: 'soldier', bar: 46 };
const soldier = model => ({ ...SOLDIER, model });

/** paint = drawing code in bosses.js; pivot = where the turret sits on the hull; hover = height of the hull; more = other models it needs. */
const boss = (family, extra) => ({ kind: 'boss', paint: 'tank', family, turret: `${family}.turret`, pivot: [0, 0, 0], hover: 0, bar: 0, roof: 60, turretRest: 2, more: [], ...extra });

/** kind decides the drawing code; body turns with `angle`, top with `turretAngle`. */
export function specOf(e) {
  switch (e.type) {
    case 'soldier': return soldier('rifle');
    case 'tunnel_soldier': return soldier('miner');
    case 'bazooka_soldier': return soldier({ shotgun: 'shotgun', bomb: 'bomb', shield: 'shieldman' }[e.visual] ?? 'bazooka');
    case 'sniper': return { kind: 'tower', body: 'tower', rider: 'sniper', riderY: 50, wreck: 'tower.wreck', bar: 104 };
    case 'tank': return { kind: 'vehicle', body: 'tank.body', top: 'tank.turret', topY: 0, tracks: true, bar: 50, roof: 40 };
    case 'rocket_tank': return { kind: 'vehicle', body: 'carrier.body', top: 'carrier.pod', topX: -13, topY: 0, wheels: true, bar: 54, roof: 40 };
    case 'turret': return { kind: 'fort', body: 'turret.base', top: { flak: 'flak.gun', tower4: 'quad.gun' }[e.visual] ?? 'siege.gun', bar: 46, roof: 34 };
    case 'hidden_turret': return { kind: 'fort', body: 'hatch', top: 'hidden.gun', bar: 46, roof: 34 };
    case 'wall_cannon': return { kind: 'fort', body: 'wall.base', top: 'wall.gun', bar: 50, roof: 36 };
    case 'circle_tower': return { kind: 'dome', body: 'dome', bar: 54 };
    case 'power_station': return { kind: 'building', body: 'power', wreck: 'power.wreck', bar: 78 };
    case 'supply_warehouse': return { kind: 'building', body: 'warehouse', wreck: 'warehouse.wreck', bar: 72 };
    case 'prison_bunker': return { kind: 'building', body: 'bunker', wreck: 'bunker.open', bar: 62, prison: true };
    case 'wood_fence': return { kind: 'prop', body: 'fence', debris: 'wood' };
    case 'red_barrel': return { kind: 'prop', body: 'barrel', debris: 'metal' };
    case 'exp_crate': return { kind: 'prop', body: 'ammo', debris: 'wood' };
    case 'crate': return { kind: 'prop', body: 'crate', debris: 'wood' };
    case 'cracked_rock': return { kind: 'prop', body: 'secret.rock', debris: 'stone' };
    case 'landmine': return { kind: 'prop', body: 'mine', debris: 'metal' };
    case 'officer': return { ...soldier('officer'), bar: 66 };
    case 'engineer': return { ...soldier('engineer'), bar: 50, more: ['turret.base', 'flak.gun'] };
    case 'raider': return { kind: 'bike', body: 'raider.bike', top: 'raider.gun', topX: -2, topY: 14, topZ: 15, bar: 48, more: ['mine'] };
    case 'hunter': return { kind: 'flyer', body: 'drone.hunter', hover: 30, bar: 52 };
    case 'crawler': return { kind: 'crawler', body: 'crawler', bar: 0 };
    case 'boss_bulldozer': return boss('boss1', { more: ['mine'] });
    case 'boss_railtank': return boss('boss2');
    case 'boss_citadel': return boss('boss3', { more: ['rifle', 'shotgun', 'shieldman', 'mine'] });
    case 'boss_gunship': return boss('boss4', { paint: 'gunship', hover: 34, pivot: [46, 4, 0], roof: 8, turretRest: 11, more: ['boss4.rotor', 'boss4.tail', 'drone.hunter'] });
    case 'boss_spider': return boss('boss5', { paint: 'spider', hover: 26, pivot: [18, 26, 0], roof: 14, more: ['boss5.thigh', 'boss5.shin', 'crawler'] });
    case 'boss_flame': return boss('boss6', { turret: 'boss6.flame', turretRest: -20, roof: 46 });
    case 'boss_storm': return boss('boss6', { turret: 'boss6.storm', turretRest: -20, roof: 56 });
    default: return { kind: 'prop', body: 'crate', debris: 'wood' };
  }
}

/** Everything a unit of this type can put on screen: its own models and what it brings along. */
export function modelsOf(s) {
  const own = [s.model, s.body, s.top, s.rider, s.wreck];
  if (s.kind === 'boss') own.push(`${s.family}.hull`, `${s.family}.armor`, s.turret);
  return [...own, ...(s.more ?? [])].filter(Boolean);
}

export const WRECK_COOL = 520; // frames until a wreck stops glowing and burning
