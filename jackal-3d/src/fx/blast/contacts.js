// The dark patch under everything that stands on the ground, so nothing floats. Also tells smoke
// where it must not hide something: the jeep, the target, the nearest pickups.

const HALF = {
  tank: [40, 31], rocket_tank: [41, 29], wood_fence: [34, 17], boss: [98, 82],
  boss_spider: [84, 62], boss_flame: [78, 62], boss_storm: [78, 62], raider: [38, 25],
};
const AIR = 0.3; // strength of the patch under something that flies: the sun already draws its shadow
const JEEP = [38, 27];
const FAR = -1e5;

/** They leave no hull where they died. */
const FLEW = new Set(['raider', 'hunter', 'crawler']);

export class Contacts {
  constructor(fx) {
    this.fx = fx;
  }

  draw(world, rig, alpha) {
    const { fx } = this;
    const { decals, units } = fx;
    const p = world.player;
    const jeep = units.track.pos(p, alpha);
    decals.contact(jeep.x, jeep.y, p.bodyAngle, JEEP[0], JEEP[1], 0.6);
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (!fx.sees(e.x, e.y, e.isBoss ? 110 : 40) || (e.emerge ?? 1) < 0.5 || e.gone) continue;
      if (e.dead && !this.leavesHull(e)) continue;
      const was = units.rec[i]; // where the model is drawn: between the last two steps
      const x = was ? was.x + (e.x - was.x) * alpha : e.x;
      const z = was ? was.y + (e.y - was.y) * alpha : e.y;
      if (e.fly && !e.dead) {
        decals.contact(x, z, 0, e.r * 1.6, e.r * 1.6, AIR);
        continue;
      }
      const half = HALF[e.type] ?? (e.isBoss ? HALF.boss : null);
      const lift = e.lift > 0 ? 1 - 0.55 * e.lift : 1; // the spider in mid jump
      if (half && lift < 1) decals.contact(x, z, e.angle, half[0] * lift, half[1] * lift, 0.55 * lift);
      else if (half) decals.contact(x, z, e.type === 'wood_fence' ? 0 : e.angle, half[0], half[1]);
      else {
        const r = 1.5 * Math.max(e.r, e.halfW, e.halfH);
        decals.contact(x, z, 0, r, r);
      }
    }
    for (const q of world.prisoners) if (!q.rescued && !q.extracted && fx.sees(q.x, q.y, 20)) decals.contact(q.x, q.y, 0, 14, 14, 0.4);
    this.holes(world, jeep);
  }

  leavesHull(e) {
    return e.tier < 3 && !e.infantry && e.type !== 'sniper' && !FLEW.has(e.type);
  }

  holes(world, jeep) {
    const { puffs } = this.fx.engine;
    puffs.keepClear(0, jeep.x, jeep.y, 62);
    const target = world.player.targetId ? world.near.find(e => e.id === world.player.targetId) : null;
    if (target) puffs.keepClear(1, target.x, target.y, 40 + target.r);
    else puffs.keepClear(1, FAR, FAR, 1);
    // The two nearest pickups that are more than a coin
    let a = null;
    let b = null;
    let da = 320;
    let db = 320;
    for (const k of world.pickups) {
      if (k.kind === 'coin') continue;
      const d = Math.hypot(k.x - jeep.x, k.y - jeep.y);
      if (d < da) {
        b = a;
        db = da;
        a = k;
        da = d;
      } else if (d < db) {
        b = k;
        db = d;
      }
    }
    puffs.keepClear(2, a ? a.x : FAR, a ? a.y : FAR, 46);
    puffs.keepClear(3, b ? b.x : FAR, b ? b.y : FAR, 46);
  }
}
