// In-run Skill Draft pool: 3 cards per beacon, rarity rolled per slot.
// apply(p) changes the player; can(p) hides a card that would do nothing; weight(p) biases the roll.

export const CARD_RARITY = {
  common: { weight: 62, label: 'COMMON', color: '#b0bec5' },
  rare: { weight: 28, label: 'RARE', color: '#42a5f5' },
  epic: { weight: 10, label: 'EPIC', color: '#ba68c8' },
  secret: { weight: 0, label: 'SECRET', color: '#ffd23f' }, // only out of a secret chest, see draftCards()
};

export const MAX_DRONES = 3;
const addDrone = (p, kind) => p.drones.push({ kind, phase: p.drones.length * 2.1, fireCd: 10 });

export const SKILL_CARDS = [
  {
    id: 'atk_up', rarity: 'common', title: 'Power Rounds', badge: 'DAMAGE +20%', shortPct: '+20%', icon: 'skill_atk',
    desc: 'All weapons deal 20% more damage.', color: '#ff7043',
    apply(p) { p.atkMult += 0.2; },
  },
  {
    id: 'fire_rate', rarity: 'common', title: 'Rapid Fire', badge: 'FIRE RATE +18%', shortPct: '+18%', icon: 'skill_spd',
    desc: 'The gun fires faster and heavy weapons reload faster.', color: '#ffca28',
    apply(p) { p.fireRateMult += 0.18; },
  },
  {
    id: 'crit_master', rarity: 'common', title: 'Precision Scope', badge: 'CRIT CHANCE +18%', shortPct: '+18%', icon: 'skill_crit',
    desc: 'More critical hits, and each one hits twice as hard.', color: '#ab47bc',
    can: p => p.critChance < 0.8,
    apply(p) { p.critChance = Math.min(0.85, p.critChance + 0.18); p.critMult += 0.2; },
  },
  {
    id: 'hp_recover', rarity: 'common', title: 'Field Repair', badge: 'HEALTH +100', shortPct: '+100 HP', icon: 'skill_hp',
    desc: 'Restores 100 health, +30 max health, drive 5% faster.', color: '#66bb6a',
    weight: p => (p.hp < p.maxHp * 0.5 ? 2.2 : 0.8),
    apply(p) {
      p.maxHp += 30;
      p.hp = Math.min(p.maxHp, p.hp + 100);
      p.speed *= 1.05;
    },
  },
  {
    id: 'shield_boost', rarity: 'common', title: 'Reactive Armor', badge: 'SHIELD +45', shortPct: '+45', icon: 'skill_shield',
    desc: 'Adds 45 recharging shield and 26 range.', color: '#26c6da',
    apply(p) {
      p.maxShield += 45;
      p.shield = Math.min(p.maxShield, p.shield + 45);
      p.range += 26;
    },
  },
  {
    id: 'magnet', rarity: 'common', title: 'Magnet', badge: 'COINS +30%', shortPct: '+30%', icon: 'skill_magnet',
    desc: 'Pulls in coins and drops from far away. 30% more coins.', color: '#ffd54f',
    can: p => p.magnetMult < 2,
    apply(p) { p.magnetMult = 2.4; p.coinMult += 0.3; },
  },
  {
    id: 'quick_dash', rarity: 'common', title: 'Booster Engine', badge: 'DASH RECHARGE +35%', shortPct: '+35%', icon: 'skill_dash',
    desc: 'Dash recharges 35% faster and goes a little further.', color: '#80deea',
    can: p => p.dashCdMax > 60,
    apply(p) { p.dashCdMax = Math.round(p.dashCdMax * 0.65); p.dashSpeedMult += 0.12; },
  },
  {
    id: 'split_shot', rarity: 'rare', title: 'Split Shot', badge: '+1 BULLET', shortPct: '+1', icon: 'skill_split',
    desc: 'Every shot fires one more bullet.', color: '#29b6f6',
    can: p => p.splitShot < 3,
    apply(p) { p.splitShot += 1; },
  },
  {
    id: 'drone_gun', rarity: 'rare', title: 'Gun Drone', badge: '+1 DRONE', shortPct: 'DRONE', icon: 'skill_drone_blaze',
    desc: 'A drone circles the jeep and shoots nearby enemies.', color: '#ffb74d',
    can: p => p.drones.length < MAX_DRONES,
    apply(p) { if (p.drones.length < MAX_DRONES) addDrone(p, 'gun'); },
  },
  {
    id: 'drone_laser', rarity: 'rare', title: 'Laser Drone', badge: '+1 DRONE', shortPct: 'DRONE', icon: 'skill_drone_thunder',
    desc: 'Its beam cuts through several enemies at once.', color: '#48eaff',
    can: p => p.drones.length < MAX_DRONES,
    apply(p) { if (p.drones.length < MAX_DRONES) addDrone(p, 'laser'); },
  },
  {
    id: 'diag_cannon', rarity: 'rare', title: 'Side Guns', badge: '+2 BARRELS', shortPct: '+2', icon: 'skill_diag_cannon',
    desc: 'Two more barrels fire diagonally from the turret.', color: '#ffd54f',
    can: p => p.sideCannons < 2,
    apply(p) { p.sideCannons += 1; },
  },
  {
    id: 'ricochet', rarity: 'rare', title: 'Ricochet', badge: 'BOUNCE +1', shortPct: 'BOUNCE', icon: 'skill_ricochet',
    desc: 'Bullets that hit bounce to another enemy nearby.', color: '#69f0ae',
    can: p => p.ricochet < 3,
    apply(p) { p.ricochet = Math.min(3, p.ricochet + 1); },
  },
  {
    id: 'burn_rounds', rarity: 'rare', title: 'Incendiary Rounds', badge: 'BURN', shortPct: 'BURN', icon: 'skill_burn',
    desc: 'Bullets set enemies on fire for 3 seconds.', color: '#ff7043',
    can: p => p.burnDps < 40,
    apply(p) { p.burnDps += 18; },
  },
  {
    id: 'dash_fire', rarity: 'rare', title: 'Fire Trail', badge: 'BURNING DASH', shortPct: 'FIRE', icon: 'skill_dash_fire',
    desc: 'Dashing leaves a trail of fire behind you.', color: '#ff8a65',
    can: p => !p.dashFire,
    apply(p) { p.dashFire = 1; },
  },
  {
    id: 'dual_rockets', rarity: 'epic', title: 'Twin Launcher', badge: 'DOUBLE', shortPct: 'x2', icon: 'skill_dual_rockets',
    desc: 'Heavy weapons launch two at a time.', color: '#ff7043',
    can: p => !p.dualRockets,
    apply(p) { p.dualRockets = 1; },
  },
  {
    id: 'chain_crit', rarity: 'epic', title: 'Chain Lightning', badge: 'CRIT = LIGHTNING', shortPct: 'CHAIN', icon: 'skill_chain',
    desc: 'Critical hits send lightning to the two nearest enemies.', color: '#7c4dff',
    can: p => p.chainCrit < 4,
    apply(p) { p.chainCrit += 2; p.critChance = Math.min(0.85, p.critChance + 0.08); },
  },
  {
    id: 'kill_blast', rarity: 'epic', title: 'Corpse Blast', badge: 'KILLS EXPLODE', shortPct: 'BLAST', icon: 'skill_kill_blast',
    desc: 'Enemies blow up when they die and hurt those around them.', color: '#ff5252',
    can: p => !p.killBlast,
    apply(p) { p.killBlast = 1; },
  },
  {
    id: 'second_wind', rarity: 'epic', title: 'Second Wind', badge: 'REVIVE ONCE', shortPct: '+1', icon: 'skill_second_wind',
    desc: 'When the jeep is about to blow, it comes back with 45% health.', color: '#81c784',
    can: p => !p.secondWind,
    apply(p) { p.secondWind = 1; },
  },
  {
    id: 'scrap_repair', rarity: 'secret', title: 'Scrap Repair', badge: 'KILLS HEAL', shortPct: '+3 HP', icon: 'skill_scrap',
    desc: 'Every enemy you take down repairs 3 health.', color: '#9ccc65',
    can: p => !p.scrap,
    apply(p) { p.scrap = 3; },
  },
  {
    id: 'shock_nova', rarity: 'secret', title: 'Shock Nova', badge: 'HIT = SHOCKWAVE', shortPct: 'NOVA', icon: 'skill_nova',
    desc: 'When you are hit, a blast clears bullets and hurts everyone close. Recharges in 4 seconds.', color: '#4dd0e1',
    can: p => !p.nova,
    apply(p) { p.nova = 1; },
  },
  {
    id: 'last_stand', rarity: 'secret', title: 'Last Stand', badge: 'LOW HP: DAMAGE +60%', shortPct: '+60%', icon: 'skill_last_stand',
    desc: 'Below 40% health everything you fire hits 60% harder.', color: '#ff5252',
    can: p => !p.lastStand,
    apply(p) { p.lastStand = 1; },
  },
  {
    id: 'air_support', rarity: 'secret', title: 'Air Support', badge: 'AIRSTRIKE x2', shortPct: 'x2', icon: 'skill_air_support',
    desc: 'The airstrike recharges twice as fast.', color: '#ffb300',
    can: p => p.captainCdMax > 500,
    apply(p) { p.captainCdMax = Math.round(p.captainCdMax / 2); p.captainCd = Math.min(p.captainCd, 60); },
  },
  {
    id: 'battering_ram', rarity: 'secret', title: 'Battering Ram', badge: 'DASH BREAKS TANKS', shortPct: 'RAM', icon: 'skill_ram',
    desc: 'Dashing into a tank or a gun tears it open and stuns it.', color: '#ff8f00',
    can: p => !p.ram,
    apply(p) { p.ram = 1; },
  },
];

const RARITY_ORDER = ['common', 'rare', 'epic'];

function rollRarity(rng) {
  const r = rng.next() * 100;
  return r < CARD_RARITY.epic.weight ? 'epic' : r < CARD_RARITY.epic.weight + CARD_RARITY.rare.weight ? 'rare' : 'common';
}

/**
 * Picks n different useful cards. A rarity with nothing left falls back to a more common one, then to anything.
 * secret: how many of them come from the secret set, as long as there are any left.
 */
export function draftCards(rng, p, n = 3, secret = 0) {
  const useful = SKILL_CARDS.filter(c => !c.can || c.can(p));
  const pool = useful.filter(c => c.rarity !== 'secret');
  const hidden = useful.filter(c => c.rarity === 'secret');
  const picked = [];
  while (picked.length < secret && hidden.length) picked.push(...hidden.splice(rng.int(0, hidden.length - 1), 1));
  while (picked.length < n && pool.length) {
    let list = [];
    for (let r = RARITY_ORDER.indexOf(rollRarity(rng)); r >= 0 && !list.length; r--) {
      list = pool.filter(c => c.rarity === RARITY_ORDER[r]);
    }
    if (!list.length) list = pool;
    let left = rng.next() * list.reduce((sum, c) => sum + (c.weight ? c.weight(p) : 1), 0);
    const card = list.find(c => (left -= c.weight ? c.weight(p) : 1) < 0) ?? list[list.length - 1];
    picked.push(card);
    pool.splice(pool.indexOf(card), 1);
  }
  return picked;
}
