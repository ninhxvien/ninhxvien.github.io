// Plank bridges over natural water. The deck top is y = 0, because the sim drives on a flat map;
// rails and posts stand just outside the deck, over the water.

import { BANK_Y, WATER_Y } from '../config.js';
import { rgb, shade } from './bake.js';

const PLANK = [10, 17]; // width range
const GAP = 1.4;
const POST_EVERY = 62;

export function buildBridge(bake, r, style, rng) {
  const width = r.x1 - r.x0;
  const cx = (r.x0 + r.x1) / 2;
  const planks = style.planks.map(rgb);
  bake.setFinish({ gloss: 0.08 });
  for (let z = r.z0 - 8; z < r.z1 + 8;) {
    const w = rng.range(...PLANK);
    bake.begin(cx, z);
    const fresh = rng.next() < 0.08;
    const color = shade(fresh ? rgb(style.fresh) : planks[rng.int(0, planks.length - 1)], rng.range(0.86, 1.12));
    const yaw = rng.range(-0.012, 0.012);
    const y = -4 + rng.range(-0.5, 0);
    if (rng.next() < 0.10) { // split plank: a hole beside one rail
      const side = rng.next() < 0.5 ? -1 : 1;
      const hole = rng.range(18, 44);
      const at = side * (width / 2 - 34 - hole / 2);
      const left = at - hole / 2 + width / 2;
      const right = width - left - hole;
      bake.box(r.x0 + left / 2, y, z + w / 2, left, 4, w - GAP, color, { angle: yaw, base: 0.4 });
      bake.box(r.x1 - right / 2, y, z + w / 2, right, 4, w - GAP, shade(color, 0.93), { angle: -yaw, base: 0.4 });
    } else {
      bake.box(cx, y, z + w / 2, width + rng.range(-3, 5), 4, w - GAP, color, { angle: yaw, base: 0.4 });
    }
    z += w;
  }

  // Runners the wheels follow, worn bright.
  const strip = (x, z0, z1, y, w, h, color, opt) => {
    const n = Math.ceil((z1 - z0) / 90);
    for (let i = 0; i < n; i++) {
      const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
      bake.begin(x, z);
      bake.box(x, y, z, w, h, (z1 - z0) / n - 0.8, shade(rgb(color), rng.range(0.9, 1.08)), opt);
    }
  };
  for (const side of [-1, 1]) {
    for (const x of [cx + side * width * 0.16, cx + side * width * 0.34]) strip(x, r.z0, r.z1, -0.4, 13, 1.5, style.runner, { taper: 0.96 });
    const railX = side < 0 ? r.x0 - 5 : r.x1 + 5;
    strip(railX, r.z0 + 4, r.z1 - 4, 9.4, 4, 3, style.rail);
    strip(railX - side * 7, r.z0 - 2, r.z1 + 2, -9, 9, 8, style.beam, { base: 0.4 });
    const posts = Math.round((r.z1 - r.z0) / POST_EVERY);
    for (let i = 0; i <= posts; i++) {
      const z = r.z0 + 9 + ((r.z1 - r.z0 - 18) * i) / posts;
      bake.begin(railX, z);
      const thick = i === 0 || i === posts ? 11 : 7.5;
      bake.box(railX, BANK_Y, z, thick, 15 - BANK_Y - (thick > 8 ? 0 : 2), thick, rgb(style.post), { taper: 0.9, base: 0.35 });
      bake.box(railX, thick > 8 ? 15 : 13, z, thick + 2, 2.2, thick + 2, rgb(style.cap), { taper: 0.75 });
      bake.box(railX, WATER_Y - 0.4, z + 1, thick + 7, 0.9, thick + 7, rgb(style.foam), { taper: 0.9 });
    }
  }
}
