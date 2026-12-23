// Low man-made things on open ground: kerbs, rails, floors of ruined houses, walkways. All of them
// stay under DRIVE_OVER_Y, because the sim lets the jeep drive across.

import { WATER_Y } from '../config.js';
import { rgb, shade } from './bake.js';
import { anyInside, rect } from './rects.js';

const vary = (rng, c, amount = 0.12) => shade(c, 1 + rng.range(-amount, amount));

/** Loose kerb stones along rectangular roads; missing where roads cross and where sand won. */
export function kerbs(bake, layout, roads, colors, rng, { every = 30, keep = 0.72 } = {}) {
  const lanes = roads.filter(Array.isArray).map(r => rect(...r));
  const tones = colors.map(rgb);
  bake.setFinish({ gloss: 0.06 });
  const stone = (x, z, angle, self) => {
    if (rng.next() > keep || !layout.isOpen(x, z, 8) || lanes.some(l => l !== self && anyInside([l], x, z, 3))) return;
    bake.begin(x, z, false);
    const tilted = rng.next() < 0.16;
    bake.box(x + rng.range(-1.2, 1.2), 0, z + rng.range(-1.2, 1.2), rng.range(17, 25), rng.range(2.4, 4.2), 7.5, vary(rng, tones[rng.int(0, tones.length - 1)]),
      { angle: angle + (tilted ? rng.range(-0.4, 0.4) : rng.range(-0.04, 0.04)), taper: 0.86, tilt: tilted ? 0.08 : 0, base: 0.5 });
  };
  for (const l of lanes) {
    for (let x = l.x0 + every / 2; x < l.x1; x += every) for (const z of [l.z0, l.z1]) stone(x, z, 0, l);
    for (let z = l.z0 + every / 2; z < l.z1; z += every) for (const x of [l.x0, l.x1]) stone(x, z, Math.PI / 2, l);
  }
}

/** Railway along z (or x with `across`). */
export function rails(bake, { x, z, length, across = false, gauge = 30, steel = 0x7c8488, wood = 0x5a4632 }, rng) {
  const angle = across ? 0 : Math.PI / 2;
  const at = t => (across ? [x + t, z] : [x, z + t]);
  for (let t = 9; t < length; t += 18) {
    const [cx, cz] = at(t);
    if (rng.next() < 0.05) continue;
    bake.begin(cx, cz, false).setFinish({ gloss: 0.05 });
    bake.box(cx, 0, cz, 8, 1.4, gauge + 18, vary(rng, rgb(wood), 0.16), { angle: angle + rng.range(-0.03, 0.03), base: 0.5 });
  }
  bake.setFinish({ gloss: 0.55, metal: 0.8 });
  const step = 72;
  for (let t = 0; t < length; t += step) {
    const len = Math.min(step, length - t);
    for (const side of [-1, 1]) {
      const [cx, cz] = at(t + len / 2);
      const [rx, rz] = across ? [cx, cz + (side * gauge) / 2] : [cx + (side * gauge) / 2, cz];
      bake.begin(rx, rz, false).box(rx, 1.2, rz, len, 2.4, 3, rgb(steel), { angle, taper: 1, base: 0.45 });
    }
  }
  bake.setFinish();
}

/** Floor plan of a house that is gone: wall stubs, gaps, broken floor slabs, rubble. */
export function foundation(bake, { x, z, w, h, stone = 0xb9a582, floor = 0x9a8668, rooms = 1 }, rng) {
  const wall = rgb(stone);
  bake.setFinish({ gloss: 0.06 });
  const stub = (cx, cz, len, angle) => {
    if (rng.next() < 0.2) return;
    bake.begin(cx, cz, true);
    bake.box(cx, 0, cz, len * rng.range(0.82, 0.98), rng.range(3.2, 5.8), 9, vary(rng, wall), { angle, taper: 0.93, base: 0.5 });
  };
  const line = (x0, z0, x1, z1) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(length / 26));
    for (let i = 0; i < n; i++) stub(x0 + ((x1 - x0) * (i + 0.5)) / n, z0 + ((z1 - z0) * (i + 0.5)) / n, length / n, Math.atan2(z1 - z0, x1 - x0));
  };
  line(x, z, x + w, z);
  line(x, z + h, x + w, z + h);
  line(x, z, x, z + h);
  line(x + w, z, x + w, z + h);
  for (let i = 1; i < rooms; i++) line(x + (w * i) / rooms, z, x + (w * i) / rooms, z + h * 0.6);
  for (let i = 0; i < (w * h) / 1500; i++) {
    const cx = x + rng.range(16, w - 16);
    const cz = z + rng.range(16, h - 16);
    bake.begin(cx, cz, false);
    bake.box(cx, 0, cz, rng.range(16, 26), rng.range(0.6, 1.6), rng.range(16, 26), vary(rng, rgb(floor)), { angle: rng.range(-0.12, 0.12), base: 0.6 });
  }
}

/** Planks side by side: duckboards, jetty floors, log roads. `along` is the walking direction (radians). */
export function boards(bake, { x, z, length, width, along = Math.PI / 2, colors, plank = 11, height = 2.4, loose = 0.08 }, rng) {
  const tones = colors.map(rgb);
  const c = Math.cos(along);
  const s = Math.sin(along);
  bake.setFinish({ gloss: 0.06 });
  for (let t = plank / 2; t < length; t += plank) {
    if (rng.next() < loose) continue;
    const cx = x + c * t;
    const cz = z + s * t;
    bake.begin(cx, cz, false);
    bake.box(cx, 0, cz, plank - 1.6, height + rng.range(-0.4, 0.6), width * rng.range(0.92, 1.05), vary(rng, tones[rng.int(0, tones.length - 1)]), { angle: along + rng.range(-0.05, 0.05), taper: 0.94, base: 0.45 });
  }
}

/** Free-standing flat slabs in a grid, for plazas and landing pads. */
export function plates(bake, { x, z, w, h, size = 44, colors, height = 1.6, missing = 0.06 }, rng) {
  const tones = colors.map(rgb);
  const nx = Math.round(w / size);
  const nz = Math.round(h / size);
  bake.setFinish({ gloss: 0.1 });
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (rng.next() < missing) continue;
      const cx = x + ((i + 0.5) * w) / nx;
      const cz = z + ((j + 0.5) * h) / nz;
      bake.begin(cx, cz, false);
      bake.box(cx, 0, cz, w / nx - 1.6, height + rng.range(-0.3, 0.5), h / nz - 1.6, vary(rng, tones[(i + j) % tones.length], 0.07), { taper: 0.97, base: 0.5 });
    }
  }
}

/** Column that fell over long ago: a row of drums, more than half sunk into the ground. */
export function fallenColumn(bake, { x, z, angle = 0, drums = 5, stone = 0xb9a582 }, rng) {
  bake.setFinish({ gloss: 0.06 });
  let t = 0;
  for (let i = 0; i < drums; i++) {
    const long = rng.range(13, 19);
    const turn = angle + rng.range(-0.12, 0.12) * i * 0.5;
    const cx = x + Math.cos(angle) * t;
    const cz = z + Math.sin(angle) * t + rng.range(-1.5, 1.5);
    const color = vary(rng, rgb(stone));
    bake.begin(cx, cz, true);
    bake.box(cx, 0, cz, long, 3, 17, color, { angle: turn, base: 0.45 });
    bake.box(cx, 3, cz, long, 2.6, 16, shade(color, 1.1), { angle: turn, taper: 0.8, base: 0.9 });
    t += long + rng.range(0.5, 4 + i);
  }
}

/** Flat stones laid in a circle; two or three of them make a place that was once important. */
export function stoneRing(bake, { x, z, r, stones, width = 26, height = 1.8, colors, missing = 0.08 }, rng) {
  const tones = colors.map(rgb);
  bake.setFinish({ gloss: 0.08 });
  for (let i = 0; i < stones; i++) {
    if (rng.next() < missing) continue;
    const a = ((i + 0.5) / stones) * Math.PI * 2;
    const cx = x + Math.cos(a) * r;
    const cz = z + Math.sin(a) * r;
    bake.begin(cx, cz, false);
    bake.box(cx, 0, cz, width, height + rng.range(-0.3, 0.5), (Math.PI * 2 * r) / stones - 2.4, vary(rng, tones[i % tones.length], 0.08), { angle: a, taper: 0.96, base: 0.5 });
  }
}

/** Round leaves on still water, in loose groups, away from the banks. */
export function lilies(bake, layout, shore, { per = 26, colors, blossom = 0 }, rng) {
  const tones = colors.map(rgb);
  bake.setFinish({ gloss: 0.3 });
  for (const w of layout.water) {
    const n = Math.round(((w.x1 - w.x0) * (w.z1 - w.z0) * per) / 1e6);
    for (let i = 0; i < n; i++) {
      const cx = rng.range(w.x0 + 20, w.x1 - 20);
      const cz = rng.range(w.z0 + 20, w.z1 - 20);
      if (cx < -60 || cx > layout.W + 60 || layout.onMesa(cx, cz, 30)) continue;
      for (let k = rng.int(3, 6); k > 0; k--) {
        const x = cx + rng.range(-34, 34);
        const z = cz + rng.range(-26, 26);
        const r = rng.range(5, 10);
        if (shore.level(x, z) < 38 || layout.bridges.some(b => x > b.x0 - 14 && x < b.x1 + 14 && z > b.z0 - 8 && z < b.z1 + 8)) continue;
        const cut = rng.next() * 6;
        const y = WATER_Y + 0.6 + ((i * 7 + k) % 23) * 0.04; // pads that overlap never share a plane
        const rim = Array.from({ length: 7 }, (_, j) => [x + Math.cos(cut - j * 0.95) * r, y, z + Math.sin(cut - j * 0.95) * r]);
        bake.begin(x, z, false).face([[x, y, z], ...rim], vary(rng, tones[rng.int(0, tones.length - 1)]), 0.95);
        if (blossom && rng.next() < 0.16) bake.box(x + r * 0.3, y, z, 5, 4, 5, rgb(blossom), { taper: 1.5, angle: cut });
      }
    }
  }
}

/** Pillars every `step` along z; some broke, and where two neighbours stand a lintel joins them. */
export function colonnade(bake, { x, z0, z1, step, y, stone }, rng) {
  const color = rgb(stone);
  const TOP = 34; // height of the pillar model
  let before = false;
  for (let z = z0; z <= z1; z += step) {
    const stands = rng.next() > 0.22;
    bake.begin(x, z).model(stands ? 'pillar' : 'pillar.broken', x, y, z, { angle: rng.next() * 6 });
    if (stands && before && rng.next() < 0.8) {
      bake.setFinish({ gloss: 0.06 });
      bake.begin(x, z - step / 2).box(x, y + TOP - 0.5, z - step / 2, 20, 8, step + 12, vary(rng, color, 0.06), { taper: 0.95, base: 0.8 });
    }
    before = stands;
  }
}

/** Fire trench: a dark duckboarded ditch between low heaps of earth. Painted depth, the ground stays flat. */
export function trench(bake, { points, width = 30, pit, lip, boards: planks }, rng) {
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const length = Math.hypot(bx - ax, bz - az);
    const angle = Math.atan2(bz - az, bx - ax);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const n = Math.max(1, Math.round(length / 30));
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) * length) / n;
      const [x, z] = [ax + c * t, az + s * t];
      bake.setFinish({ gloss: 0.04 });
      bake.begin(x, z, false).box(x, 0, z, length / n + width * 0.3, 0.5 + ((i + k) % 3) * 0.13, width, shade(rgb(pit), rng.range(0.9, 1.1)), { angle, base: 1 });
      for (let b = 0; b < 2; b++) {
        if (rng.next() < 0.15) continue;
        const along = (b - 0.5) * (length / n) * 0.5;
        bake.box(x + c * along, 0.7, z + s * along, 9, 0.9, width * 0.62, vary(rng, rgb(planks)), { angle: angle + rng.range(-0.08, 0.08), base: 0.7 });
      }
      for (const side of [-1, 1]) {
        const out = side * (width / 2 + 5);
        bake.box(x - s * out, 0, z + c * out, length / n + 5, rng.range(3, 5.2), rng.range(12, 17), vary(rng, rgb(lip)), { angle: angle + rng.range(-0.06, 0.06), taper: 0.62, base: 0.62 });
      }
    }
  }
}
