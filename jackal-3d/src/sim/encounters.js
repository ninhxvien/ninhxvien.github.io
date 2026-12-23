// What the 3D version adds to the stages of the 2D game (levels.js stays as it is): its own boss for every stage,
// officers and engineers among the troops, elites, ambushes that start when the jeep passes a line, and what comes from
// the sky.
//
// officers / engineers: heights (y); the rifleman with the most company near that height gets the job.
// elites: height and type; the unit of that type closest to the height becomes one.
// ambush: y = line that sets it off, of = unit, n = how many.
// siege (director.js): frames until the first one and between two, most per run, and the waves in turn. A unit is
// type/variant, with * an elite; when there is not enough room to land, the first ones of the list come.

import { dist } from './rng.js';

export const ENCOUNTERS = [
  {
    officers: [5300],
    engineers: [],
    elites: [{ y: 6100, of: 'bazooka_soldier/shield' }, { y: 2900, of: 'tank' }],
    ambush: [{ y: 3300, of: 'raider', n: 1 }],
    siege: { first: 1500, gap: 1700, max: 2, waves: [
      { kind: 'troops', units: ['soldier', 'soldier', 'soldier'] },
      { kind: 'troops', units: ['bazooka_soldier', 'soldier', 'soldier', 'soldier'] },
    ] },
  },
  {
    officers: [6300, 3300],
    engineers: [5400],
    elites: [{ y: 6260, of: 'bazooka_soldier/shotgun' }, { y: 5540, of: 'tank' }, { y: 2980, of: 'rocket_tank' }],
    ambush: [{ y: 6900, of: 'raider', n: 1 }, { y: 3900, of: 'raider', n: 2 }],
    siege: { first: 1400, gap: 1600, max: 3, waves: [
      { kind: 'troops', units: ['bazooka_soldier/shotgun', 'soldier', 'soldier', 'soldier'] },
      { kind: 'barrage', n: 8 },
      { kind: 'armor', units: ['tank', 'soldier', 'soldier'] },
    ] },
  },
  {
    boss: 'boss_gunship',
    officers: [5900, 2800],
    engineers: [6700, 3500],
    elites: [{ y: 6720, of: 'bazooka_soldier/shotgun' }, { y: 5000, of: 'tank' }, { y: 3790, of: 'rocket_tank' }],
    ambush: [{ y: 5400, of: 'hunter', n: 2 }, { y: 3900, of: 'raider', n: 2 }, { y: 2300, of: 'hunter', n: 3 }],
    siege: { first: 1300, gap: 1500, max: 4, waves: [
      { kind: 'troops', units: ['bazooka_soldier/shotgun', 'soldier', 'bazooka_soldier', 'soldier'] },
      { kind: 'armor', units: ['tank', 'soldier', 'soldier'] },
      { kind: 'barrage', n: 10 },
      { kind: 'troops', units: ['bazooka_soldier/shotgun*', 'soldier', 'bazooka_soldier/bomb', 'soldier'] },
    ] },
  },
  {
    boss: 'boss_spider',
    officers: [6500, 3000],
    engineers: [5000],
    elites: [{ y: 6260, of: 'rocket_tank' }, { y: 4900, of: 'bazooka_soldier/shield' }, { y: 2630, of: 'tank' }],
    ambush: [{ y: 7000, of: 'crawler', n: 3 }, { y: 5300, of: 'hunter', n: 3 }, { y: 3500, of: 'crawler', n: 5 }, { y: 2200, of: 'crawler', n: 4 }],
    siege: { first: 1300, gap: 1500, max: 4, waves: [
      { kind: 'barrage', n: 10 },
      { kind: 'troops', units: ['bazooka_soldier/shield*', 'soldier', 'bazooka_soldier/bomb', 'soldier'] },
      { kind: 'armor', units: ['tank', 'tank'] },
      { kind: 'troops', units: ['bazooka_soldier/shotgun', 'bazooka_soldier', 'soldier', 'soldier', 'soldier'] },
    ] },
  },
  {
    boss: 'boss_flame',
    partner: 'boss_storm',
    officers: [6800, 4100, 2400],
    engineers: [6000, 3200],
    elites: [{ y: 6840, of: 'tank' }, { y: 5680, of: 'bazooka_soldier/shield' }, { y: 4090, of: 'rocket_tank' }, { y: 2690, of: 'bazooka_soldier/shotgun' }],
    ambush: [{ y: 7200, of: 'raider', n: 2 }, { y: 5300, of: 'raider', n: 2 }, { y: 3700, of: 'hunter', n: 3 }, { y: 2100, of: 'raider', n: 2 }],
    siege: { first: 1200, gap: 1400, max: 5, waves: [
      { kind: 'armor', units: ['tank', 'soldier', 'soldier'] },
      { kind: 'troops', units: ['bazooka_soldier/shotgun*', 'bazooka_soldier/shield', 'soldier', 'soldier'] },
      { kind: 'barrage', n: 12 },
      { kind: 'armor', units: ['rocket_tank', 'tank'] },
      { kind: 'troops', units: ['bazooka_soldier/bomb', 'bazooka_soldier/shotgun', 'soldier', 'soldier', 'soldier'] },
    ] },
  },
  {
    officers: [6900, 4700, 2700],
    engineers: [6200, 4100, 2300],
    elites: [{ y: 6990, of: 'rocket_tank' }, { y: 5800, of: 'tank' }, { y: 4500, of: 'bazooka_soldier/shotgun' }, { y: 3550, of: 'tank' }, { y: 2630, of: 'rocket_tank' }],
    ambush: [{ y: 7100, of: 'hunter', n: 3 }, { y: 5900, of: 'crawler', n: 5 }, { y: 4400, of: 'raider', n: 3 }, { y: 3300, of: 'hunter', n: 4 }, { y: 2100, of: 'crawler', n: 5 }],
    siege: { first: 1200, gap: 1300, max: 5, waves: [
      { kind: 'troops', units: ['bazooka_soldier/shotgun*', 'bazooka_soldier/bomb', 'soldier', 'soldier', 'soldier'] },
      { kind: 'armor', units: ['tank*'] },
      { kind: 'barrage', n: 14 },
      { kind: 'armor', units: ['rocket_tank', 'tank', 'soldier'] },
      { kind: 'troops', units: ['bazooka_soldier/shield*', 'bazooka_soldier/shotgun', 'bazooka_soldier', 'soldier', 'soldier'] },
    ] },
  },
];

const FOOT = new Set(['soldier', 'bazooka_soldier', 'tunnel_soldier']);

/** The stage's enemy list with some riflemen promoted. The input is not changed. */
export function promote(defs, plan) {
  const list = defs.map(d => ({ ...d }));
  const near = (d, reach) => list.reduce((n, o) => n + (o !== d && FOOT.has(o.type) && dist(o.x, o.y, d.x, d.y) < reach ? 1 : 0), 0);
  const give = (y, type) => {
    let best = null;
    let bestScore = -Infinity;
    for (const d of list) {
      if (d.type !== 'soldier' || d.dropWeapon || d.dropHeavy || d.dropDrone || Math.abs(d.y - y) > 520) continue;
      const score = near(d, 240) * 60 - Math.abs(d.y - y) * 0.5;
      if (score <= bestScore) continue;
      bestScore = score;
      best = d;
    }
    if (best) {
      best.type = type;
      delete best.visual;
    }
  };
  for (const y of plan.officers) give(y, 'officer');
  for (const y of plan.engineers) give(y, 'engineer');
  for (const { y, of } of plan.elites) {
    const same = list.filter(d => (d.visual ? `${d.type}/${d.visual}` : d.type) === of && !d.elite && !d.dropWeapon && !d.dropHeavy && !d.dropDrone);
    const best = same.sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    if (best) best.elite = true;
  }
  return list;
}
