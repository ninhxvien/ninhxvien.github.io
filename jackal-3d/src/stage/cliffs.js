// Natural rims of the tall blocks: rock columns with ledges and strata, generated along the outline
// of the colliders and always a little inside them, so the jeep never stops at thin air.

import { BANK_Y, MESA_Y } from '../config.js';
import { blend, rgb, shade } from './bake.js';
import { RIM } from './ground.js';
import { outline } from './rects.js';

/** Rings from foot to lip: height 0..1, how far the rock steps back, light that reaches it. */
const RINGS = [
  { y: 0, back: 0, ao: 0.42 },
  { y: 0.36, back: 1.5, ao: 0.78 },
  { y: 0.42, back: 4.5, ao: 0.86 },
  { y: 0.76, back: 6, ao: 0.95 },
  { y: 0.82, back: 8.5, ao: 1 },
  { y: 1, back: 10, ao: 1 },
];
const LIP = { from: RIM + 6, to: RIM + 20 }; // where the rock top disappears under the grass
const DEEPEST = RIM - 11; // most a column may sit back from the collider

/** Points along one straight edge: every rock column has two, with a groove between columns. */
function columns(edge, convexStart, convexEnd, rng, column) {
  const dx = edge.x1 - edge.x0;
  const dz = edge.z1 - edge.z0;
  const length = Math.hypot(dx, dz);
  const from = convexStart ? 11 : 5;
  const to = length - (convexEnd ? 11 : 5);
  const points = [];
  const point = (t, back, tone, top, groove) => points.push({
    x: edge.x0 + (dx / length) * t, z: edge.z0 + (dz / length) * t, ix: -edge.nx, iz: -edge.nz, back, tone, top, groove,
  });
  for (let t = from; t < to - 1;) {
    let width = rng.range(column * 0.7, column * 1.35);
    if (to - t - width < column * 0.6) width = to - t;
    const back = rng.next() ** 1.5 * (DEEPEST - 1);
    const tone = rng.range(0.80, 1.18);
    const top = rng.range(-7, 1.5);
    point(t + 1.2, back, tone, top, false);
    if (width > column * 0.8) point(t + width * rng.range(0.4, 0.6), Math.max(0, back - rng.range(0.5, 2)), tone, top + rng.range(0, 1.5), false);
    point(t + width - 1.2, back + rng.range(0, 1.2), tone * 0.97, top - rng.range(0, 1.5), false);
    t += width;
    if (t < to - 1) point(t, Math.min(DEEPEST, back + 4), tone * 0.6, top - 5, true);
  }
  return points;
}

function ribbon(loop, rng, column) {
  const points = [];
  const turn = (a, b) => (a.x1 - a.x0) * (b.z1 - b.z0) - (a.z1 - a.z0) * (b.x1 - b.x0) > 0;
  loop.forEach((edge, i) => {
    const before = loop[(i + loop.length - 1) % loop.length];
    const after = loop[(i + 1) % loop.length];
    const convex = turn(before, edge);
    points.push({ edge, x: edge.x0, z: edge.z0, ix: -edge.nx - before.nx, iz: -edge.nz - before.nz, back: convex ? 5 : 1, tone: 0.95, top: -2, groove: false });
    for (const p of columns(edge, convex, turn(edge, after), rng, column)) points.push({ edge, ...p });
  });
  return points;
}

export function buildCliffs(bake, layout, style, rng) {
  const layers = style.layers.map(rgb);
  const crown = rgb(style.crown);
  const lip = shade(layers.at(-1), 1.08);
  bake.setFinish({ gloss: 0.06 });
  for (const loop of outline(layout.mesas, layout.water)) {
    const points = ribbon(loop, rng, style.column ?? 30);
    const base = loop.map(e => {
      const x = (e.x0 + e.x1) / 2 + e.nx * 8;
      const z = (e.z0 + e.z1) / 2 + e.nz * 8;
      return layout.onWater(x, z) ? BANK_Y : 0;
    });
    const rings = points.map(p => {
      const foot = base[loop.indexOf(p.edge)];
      const height = MESA_Y + p.top - foot;
      const at = (back, y) => [p.x + p.ix * back, y, p.z + p.iz * back];
      const ring = RINGS.map((r, k) => at(p.back + r.back + (k && k < 5 ? rng.range(-0.7, 0.7) : 0), foot + height * r.y));
      ring.push(at(rng.range(LIP.from, LIP.to), MESA_Y + 0.7));
      return ring;
    });
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      const p = points[i];
      const a = rings[i];
      const b = rings[j];
      bake.begin(p.x, p.z);
      const tone = Math.min(p.tone, points[j].tone);
      const dim = p.groove || points[j].groove ? 0.72 : 1;
      if (p.edge.nz > -0.5) { // the camera never sees a face that looks north
        for (let k = 0; k < RINGS.length - 1; k++) {
          const ledge = k % 2 === 1;
          const color = shade(layers[Math.min(layers.length - 1, k)], tone * (ledge ? 1.16 : 1));
          const lo = RINGS[k].ao * dim;
          const hi = RINGS[k + 1].ao * dim;
          bake.face([b[k], a[k], a[k + 1], b[k + 1]], color, [lo, lo, hi, hi]);
        }
      }
      const top = RINGS.length - 1;
      bake.face([b[top], a[top], a[top + 1], b[top + 1]], blend(shade(lip, tone), crown, 0.35 + 0.5 * rng.next()), [1, 1, 0.92, 0.92]);
    }
  }
}
