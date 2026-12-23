// Fills a stage with everything that has no fixed place: forest on the tall blocks, grass and
// stones on open ground, rocks and reeds in the shallows, rubble at the foot of cliffs. All random
// numbers come from the stage's own generator, so a stage always looks the same.

import { DRIVE_OVER_Y, MESA_Y } from '../config.js';
import { hasModel, model } from '../library.js';
import { rgb, shade } from './bake.js';
import { outline } from './rects.js';
import { NORTH } from './layout.js';

const FAR_NORTH = -240; // only seen in boss fights, at the top of tall phones: fewer, larger trees

const TAU = Math.PI * 2;
/** Buildings and guns bring their own ground; keep plants out from under them. */
const FIXED = { prison_bunker: 74, power_station: 70, supply_warehouse: 90, turret: 44, wall_cannon: 40, circle_tower: 60, sniper: 40, hidden_turret: 40, tunnel_soldier: 30 };

const boxOf = name => {
  const g = model(name);
  g.computeBoundingBox();
  return g.boundingBox;
};
const topOf = name => boxOf(name).max.y;
/** Radius of the ground a model covers. */
const footprint = name => {
  const { min, max } = boxOf(name);
  return Math.max(-min.x, max.x, -min.z, max.z);
};

export function createScatter({ stage, secrets, plan, layout, control, shore, bake, flora, paint, rng }) {
  const busy = [
    [stage.spawn.x, stage.spawn.y, 60],
    ...stage.helipads.map(h => [h.x, h.y, h.r + 26]),
    ...stage.bunkers.map(b => [b.x, b.y, FIXED.prison_bunker]),
    ...stage.enemies.filter(e => FIXED[e.type]).map(e => [e.x, e.y, FIXED[e.type]]),
    ...plan.props.filter(([name]) => hasModel(name)).map(([name, x, z, , options]) => [x, z, footprint(name) * (options?.scale ?? 1) + 6]),
    ...plan.clear ?? [],
    ...secrets.map(s => [s.x, s.y, 56]),
  ];
  const isFree = (x, z, pad = 0) => busy.every(([bx, bz, r]) => (x - bx) ** 2 + (z - bz) ** 2 > (r + pad) ** 2);

  /** Weighted choice from { name: weight }. */
  const picker = weights => {
    const names = Object.keys(weights).filter(hasModel);
    const total = names.reduce((n, k) => n + weights[k], 0);
    return () => {
      let roll = rng.next() * total;
      for (const k of names) if ((roll -= weights[k]) <= 0) return k;
      return names[0];
    };
  };

  /** Runs fn(x, z) on a jittered lattice over a rectangle. */
  const lattice = (r, step, fn) => {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / step));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / (step * 0.88)));
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const shift = j % 2 ? 0.25 : -0.25;
        fn(r.x0 + ((i + 0.5 + shift + rng.range(-0.22, 0.22)) * (r.x1 - r.x0)) / nx, r.z0 + ((j + 0.5 + rng.range(-0.24, 0.24)) * (r.z1 - r.z0)) / nz);
      }
    }
  };

  const seen = (x, z) => x > -90 && x < layout.W + 90 && z > 30 - NORTH && z < layout.H + 600;

  /**
   * Forest on the tall blocks. Trees near a north edge would hide what stands behind the cliff, so
   * only bushes grow there. Only plants whose shadow can reach open ground cast one. Where the map
   * ends at a wall, the forest goes on behind it.
   */
  function forest({ step, trees, under, scale = [0.82, 1.18], tint = [0.86, 1.14], shade: dim = true }) {
    const tree = picker(trees);
    const bush = picker(under);
    if (!tree() || !bush()) return;
    const planted = [];
    const crowded = (x, z, gap) => planted.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - z) < step * gap);
    const plant = (name, x, y, z, s, cast) => flora.add(name, x, y, z, { angle: rng.next() * TAU, scale: s, tint: rng.range(...tint), cast });
    for (const r of layout.mesas) {
      lattice(r, step, (x, z) => {
        if (!seen(x, z) || !layout.onMesa(x, z, -16) || !isFree(x, z, 26)) return;
        const far = z < FAR_NORTH;
        if (crowded(x, z, far ? 1.5 : 0.55)) return;
        planted.push([x, z]);
        const north = !layout.onMesa(x, z - 74);
        const rim = !layout.onMesa(x + 62, z) || !layout.onMesa(x, z + 56) || !layout.onMesa(x + 44, z + 40);
        const small = north || rng.next() < 0.2 || !layout.onMesa(x, z, -34);
        const s = rng.range(...scale) * (small || far ? 1.25 : 1);
        plant(small ? bush() : tree(), x, MESA_Y - 1, z, s, rim && !small);
        if (small) return;
        if (dim && !rim) paint.add('shade', x + 12, z + 10, layout.onMesa(x, z, -66) ? 112 * s : 72, { y: MESA_Y });
        if (!far && rng.next() < 0.55) {
          const a = rng.next() * TAU;
          const bx = x + Math.cos(a) * step * 0.55;
          const bz = z + Math.sin(a) * step * 0.5;
          if (layout.onMesa(bx, bz, -18) && isFree(bx, bz, 8)) plant(bush(), bx, MESA_Y - 1, bz, rng.range(0.8, 1.3), false);
        }
      });
    }
    if (plan.south !== 'wall') return;
    lattice({ x0: -80, z0: layout.H + 54, x1: layout.W + 80, z1: layout.H + 420 }, step, (x, z) => {
      const s = rng.range(...scale);
      const small = z < layout.H + 80 || rng.next() < 0.3; // a tree here would lean over the wall
      plant(small ? bush() : tree(), x, 0, z, s, false);
      if (dim && !small) paint.add('shade', x + 12, z + 10, 112 * s);
    });
  }

  /** Bushes and loose rocks along the edge of the tall blocks, leaning over the drop. */
  function brink({ every, models, tint = [0.85, 1.15] }) {
    const pick = picker(models);
    if (!pick()) return;
    for (const loop of outline(layout.mesas, layout.water)) {
      for (const e of loop) {
        const length = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
        for (let t = rng.range(10, every); t < length - 10; t += every * rng.range(0.5, 1.6)) {
          const back = rng.range(13, 24);
          const x = e.x0 + ((e.x1 - e.x0) * t) / length - e.nx * back;
          const z = e.z0 + ((e.z1 - e.z0) * t) / length - e.nz * back;
          if (seen(x, z) && isFree(x, z, 8)) flora.add(pick(), x, MESA_Y - 2, z, { angle: rng.next() * TAU, scale: rng.range(0.7, 1.1), tint: rng.range(...tint), cast: false });
        }
      }
    }
  }

  /** Low plants and stones. Each entry: { model: { per: count per 1000 x 1000, on: 'grass' | 'dry' | 'any', scale, solid } }. */
  function ground(entries) {
    const area = (layout.W * layout.H) / 1e6;
    for (const [name, { per, on = 'any', scale = [0.8, 1.2], solid = false, tint = [0.85, 1.12] }] of Object.entries(entries)) {
      if (!hasModel(name)) continue;
      const top = topOf(name);
      const wanted = Math.round(per * area);
      for (let made = 0, tries = 0; made < wanted && tries < wanted * 12; tries++) {
        const x = rng.range(44, layout.W - 44);
        const z = rng.range(60, layout.H - 60);
        if (!layout.isOpen(x, z, 9) || !isFree(x, z)) continue;
        const at = control.at(x, z);
        const green = at.grass > 0.5 && at.paving < 0.5;
        if (on === 'grass' ? !green : on === 'dry' ? at.grass > 0.4 || at.paving > 0.5 : at.paving > 0.6 && rng.next() < 0.8) continue;
        // Things gather at edges: walls, banks, borders between two grounds.
        const edge = Math.min(layout.toSolid(x, z), layout.toWater(x, z));
        if (edge > 90 && !green && rng.next() < 0.45) continue;
        made++;
        const angle = rng.next() * TAU;
        const size = rng.range(...scale);
        const tone = rng.range(...tint);
        const flat = Math.min(1, DRIVE_OVER_Y / (top * size)); // wheels go over it
        if (solid) bake.begin(x, z, false).model(name, x, 0, z, { angle, size: [size, size * flat, size], tint: [tone, tone, tone] });
        else flora.add(name, x, 0, z, { angle, scale: size, tall: flat, tint: tone });
      }
    }
  }

  /** Rocks and reeds along natural banks, all of it inside the water collider. */
  function banks({ rocks, plants, rocksPer = 7, plantsPer = 4 }) {
    const rock = picker(rocks);
    const plant = picker(plants);
    for (const loop of outline(layout.wet)) {
      for (const e of loop) {
        const length = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
        const walk = (per, from, to, fn) => {
          const n = Math.round((length * per) / 100);
          for (let i = 0; i < n; i++) {
            const t = rng.next() * length;
            const x0 = e.x0 + ((e.x1 - e.x0) * t) / length;
            const z0 = e.z0 + ((e.z1 - e.z0) * t) / length;
            if (Math.sin(t / 47 + e.x0) < -0.5 || !seen(x0, z0)) continue; // bare stretches
            const goal = rng.range(from, to);
            for (let d = 2; d < 60; d += 4) { // walk out until the water is deep enough
              const x = x0 - e.nx * d;
              const z = z0 - e.nz * d;
              const level = shore.level(x, z);
              if (level < goal) continue;
              if (isFree(x, z, 4) && !layout.bridges.some(b => x > b.x0 - 22 && x < b.x1 + 22 && z > b.z0 - 20 && z < b.z1 + 20)) fn(x, z, Math.max(-24, -level * plan.shore.slope), d);
              break;
            }
          }
        };
        if (rock()) {
          walk(rocksPer, 2, 34, (x, z, y, d) => {
            let scale = rng.range(0.45, 1.05);
            const k = rng.range(0.8, 1.1);
            const name = rock();
            const { max } = boxOf(name);
            if (Math.max(max.x, max.z) * scale > d) scale = Math.min(scale, (DRIVE_OVER_Y - y) / max.y); // reaches the road
            bake.begin(x, z, scale > 0.75).model(name, x, y, z, { angle: rng.next() * TAU, scale, tint: [k, k, k], sink: 3 });
          });
        }
        if (plant()) {
          walk(plantsPer, 8, 26, (x, z, y) => {
            for (let k = rng.int(2, 4); k > 0; k--) {
              flora.add(plant(), x + rng.range(-9, 9), y + 1, z + rng.range(-7, 7), { angle: rng.next() * TAU, scale: rng.range(0.9, 1.4), tint: rng.range(0.85, 1.15) });
            }
          });
        }
      }
    }
  }

  /** Fallen stones at the foot of tall blocks: small ones the jeep can roll over. */
  function talus(colors, per = 4) {
    const tones = colors.map(rgb);
    bake.setFinish({ gloss: 0.06 });
    for (const loop of outline(layout.mesas, layout.water)) {
      for (const e of loop) {
        if (e.nz < -0.5) continue;
        const length = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
        for (let n = Math.round((length * per) / 100); n > 0; n--) {
          const t = rng.next() * length;
          const out = rng.range(-5, 13);
          const x = e.x0 + ((e.x1 - e.x0) * t) / length + e.nx * out;
          const z = e.z0 + ((e.z1 - e.z0) * t) / length + e.nz * out;
          if (!seen(x, z) || layout.onWater(x, z) || !isFree(x, z)) continue;
          bake.begin(x, z, false).stone(x, z, rng.range(2.6, 6.2), shade(tones[rng.int(0, tones.length - 1)], rng.range(0.85, 1.1)), rng);
        }
      }
    }
  }

  /** Craters, more of them where the fighting is. */
  function craters({ per, size = [78, 136], strength = 0.9 }) {
    const n = Math.round((per * layout.W * layout.H) / 1e6);
    for (let i = 0; i < n; i++) {
      const x = rng.range(70, layout.W - 70);
      const z = rng.range(120, layout.H - 260);
      const w = rng.range(...size);
      if (!layout.isOpen(x, z, w * 0.4) || !isFree(x, z, w * 0.2)) continue;
      paint.add(['crater.a', 'crater.b', 'crater.c'][i % 3], x, z, w, { angle: 0, strength });
    }
  }

  return { forest, brink, ground, banks, talus, craters, isFree, picker };
}
