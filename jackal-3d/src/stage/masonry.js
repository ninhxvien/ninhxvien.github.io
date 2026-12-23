// Everything that was built, block by block: low walls, ramparts of the tall blocks, quay edges.
// The sim gives rectangles of any length, so modules are generated to fit instead of stretched.

import { BANK_Y, LOW_WALL_Y, MESA_Y } from '../config.js';
import { model } from '../library.js';
import { rgb, shade } from './bake.js';
import { RIM } from './ground.js';
import { outline } from './rects.js';

/** Runs fn(left end x, z, heading of the wall) for each module of an edge; the outside is at +z of the heading. */
function modules(edge, size, fn) {
  const length = Math.hypot(edge.x1 - edge.x0, edge.z1 - edge.z0);
  const n = Math.max(1, Math.round(length / size));
  const angle = Math.atan2(-edge.nx, edge.nz);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    fn(edge.x0 + (edge.x1 - edge.x0) * t, edge.z0 + (edge.z1 - edge.z0) * t, angle, length / n, i, n);
  }
}

/** Point at (along, out) from the middle of a module. */
const offset = (x, z, angle, along, out) => [x + along * Math.cos(angle) - out * Math.sin(angle), z + along * Math.sin(angle) + out * Math.cos(angle)];

const vary = (rng, c, amount = 0.12) => shade(c, 1 + rng.range(-amount, amount));

/**
 * One face of a built wall: foot, courses of blocks with dark joints, ribs, an optional firing slit
 * with a lamp behind it, and the overhanging cap. `depth` is how far the cap reaches inwards.
 */
function wallFace(bake, x, z, angle, width, y0, y1, s, rng, index, depth) {
  const box = (along, out, y, w, h, d, color, opt) => {
    const [bx, bz] = offset(x, z, angle, along, out - d / 2);
    bake.box(bx, y, bz, w, h, d, color, { angle, ...opt });
  };
  const capY = y1 - s.cap.h;
  box(0, 0, y0, width, s.foot.h, 6, vary(rng, rgb(s.foot.color), 0.06), { base: 0.5 });
  const bottom = y0 + s.foot.h;
  const height = capY - bottom;
  const inset = s.inset ?? 2;
  box(0, -inset - 1.2, bottom, width, height, 4, rgb(s.joint), { base: 0.7 });
  const rows = s.courses;
  for (let r = 0; r < rows; r++) {
    const n = Math.max(1, Math.round(width / s.block) + (r % 2 && s.block < width * 0.6 ? 1 : 0));
    const cuts = [-width / 2];
    for (let k = 1; k < n; k++) cuts.push(-width / 2 + (width * (k - (r % 2 ? 0.5 : 0) + rng.range(-0.12, 0.12))) / (n - (r % 2 && n > 1 ? 1 : 0) || 1));
    cuts.push(width / 2);
    const yb = bottom + (height * r) / rows;
    for (let k = 0; k < cuts.length - 1; k++) {
      const w = cuts[k + 1] - cuts[k] - 1;
      if (w < 2) continue;
      box((cuts[k] + cuts[k + 1]) / 2, -inset + rng.range(-0.5, 0.5), yb + 0.4, w, height / rows - 0.8, 5, vary(rng, rgb(s.stones[rng.int(0, s.stones.length - 1)])), { base: 0.78, north: false });
    }
  }
  if (s.rib && index % s.rib.every === 0) box(-width / 2 + s.rib.w / 2, s.rib.out, y0, s.rib.w, capY - y0, 6 + s.rib.out, vary(rng, rgb(s.rib.color), 0.05), { base: 0.55 });
  if (s.slit && index % s.slit.every === 1) {
    box(0, -inset + 1, bottom + height * 0.40, s.slit.w + 4, s.slit.h + 3, 3, rgb(s.cap.color));
    bake.setFinish({ gloss: 0.1, glow: s.slit.glow ?? 0 });
    box(0, -inset + 1.4, bottom + height * 0.40 + 1.5, s.slit.w, s.slit.h, 3, rgb(s.slit.color), { base: 1 });
    bake.setFinish(s.finish);
  }
  box(0, s.cap.out, capY + 0.3, width - 0.6, s.cap.h - 0.3, depth, vary(rng, rgb(s.cap.color), 0.07), { taper: 0.985, base: 0.8 });
  if (s.crenel && index % 2 === 0) box(0, s.cap.out - 1, y1, width * 0.62, s.crenel, 9, vary(rng, rgb(s.cap.color), 0.05), { taper: 0.92, base: 0.85 });
}

/** Rampart around the tall blocks. */
export function buildRampart(bake, layout, style, rng) {
  bake.setFinish(style.finish);
  for (const loop of outline(layout.mesas, layout.water)) {
    for (const edge of loop) {
      const wet = layout.onWater((edge.x0 + edge.x1) / 2 + edge.nx * 8, (edge.z0 + edge.z1) / 2 + edge.nz * 8);
      modules(edge, style.module, (x, z, angle, width, i) => {
        bake.begin(x, z);
        if (edge.nz < -0.5) { // only the cap of a north side can be seen
          const [bx, bz] = offset(x, z, angle, 0, style.cap.out - (RIM + 4) / 2);
          bake.box(bx, MESA_Y + 0.6 - style.cap.h, bz, width - 0.6, style.cap.h, RIM + 4, vary(rng, rgb(style.cap.color), 0.07), { angle, taper: 0.985 });
          return;
        }
        wallFace(bake, x, z, angle, width, wet ? BANK_Y : 0, MESA_Y + 1.5, style, rng, i, RIM + 4);
      });
    }
  }
}

/**
 * Low wall that fills a thin collider: a face on every side that can be seen, a cap across the top,
 * and now and then a module that was shot to pieces.
 */
export function buildLowWall(bake, r, style, rng) {
  const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
  const deep = alongX ? r.z1 - r.z0 : r.x1 - r.x0;
  const edge = alongX
    ? { x0: r.x0, z0: r.z1, x1: r.x1, z1: r.z1, nx: 0, nz: 1 }
    : { x0: r.x1, z0: r.z1, x1: r.x1, z1: r.z0, nx: 1, nz: 0 };
  bake.setFinish(style.finish);
  modules(edge, style.module, (x, z, angle, width, i, n) => {
    bake.begin(x, z);
    const end = i === 0 || i === n - 1;
    if (!end && rng.next() < style.broken) return ruin(bake, x, z, angle, width, deep, style, rng);
    wallFace(bake, x, z, angle, width, 0, LOW_WALL_Y - 0.5, { ...style, crenel: 0 }, rng, i, deep + style.cap.out * 2);
    if (!alongX) { // its south end
      if (i === 0) wallFace(bake, (r.x0 + r.x1) / 2, r.z1, 0, deep, 0, LOW_WALL_Y - 1, { ...style, crenel: 0 }, rng, 0, 12);
    } else if (end) { // corner blocks close the row
      const [bx, bz] = offset(x, z, angle, (i === 0 ? -1 : 1) * (width / 2 - 7), 1 - (deep + 2) / 2);
      bake.box(bx, 0, bz, 16, LOW_WALL_Y, deep + 3, rgb(style.rib?.color ?? style.foot.color), { angle, taper: 0.95, base: 0.55 });
    }
    if (style.crenel && i % 2 === 0) {
      const [bx, bz] = offset(x, z, angle, 0, -deep / 2);
      bake.box(bx, LOW_WALL_Y - 0.5, bz, width * 0.5, 0.5, deep * 0.4, rgb(style.joint), { angle });
    }
  });
}

/** Strongpoint in a thin collider: sandbags all around, packed earth and gear between them. */
export function buildSandbags(bake, r, rng, { bags = 0xf2e3c4, earth = 0x9a7a50, gear = [] } = {}) {
  const deep = 7; // half depth of the sandbag model
  const row = (x0, z0, x1, z1) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(length / 62));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const [x, z] = [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
      bake.begin(x, z).model('sandbags', x, 0, z, { angle: Math.atan2(z1 - z0, x1 - x0) + rng.range(-0.02, 0.02), size: [length / n / 63, 1, 1], tint: rgb(bags) });
    }
  };
  row(r.x0, r.z1 - deep, r.x1, r.z1 - deep);
  row(r.x0, r.z0 + deep, r.x1, r.z0 + deep);
  row(r.x0 + deep, r.z0 + 14, r.x0 + deep, r.z1 - 14);
  row(r.x1 - deep, r.z0 + 14, r.x1 - deep, r.z1 - 14);
  const alongX = r.x1 - r.x0 >= r.z1 - r.z0;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  const length = Math.max(r.x1 - r.x0, r.z1 - r.z0) - 28;
  bake.begin(cx, cz, false).setFinish({ gloss: 0.05 });
  bake.box(cx, 0, cz, r.x1 - r.x0 - 20, 7, r.z1 - r.z0 - 20, rgb(earth));
  for (let t = rng.range(24, 60); t < length - 20 && gear.length; t += rng.range(60, 110)) {
    const [x, z] = alongX ? [r.x0 + 14 + t, cz] : [cx, r.z0 + 14 + t];
    const name = gear[rng.int(0, gear.length - 1)];
    const g = model(name);
    g.computeBoundingBox();
    const low = Math.min(0.8, (LOW_WALL_Y - 6) / g.boundingBox.max.y); // shots fly over it
    bake.begin(x, z).model(name, x, 6, z, { angle: (alongX ? 0 : Math.PI / 2) + rng.range(-0.2, 0.2), size: [0.72, low, 0.72] });
  }
}

/** A breached module: stump, rubble and bent bars. Stays inside the collider. */
function ruin(bake, x, z, angle, width, deep, s, rng) {
  const [cx, cz] = offset(x, z, angle, 0, -deep / 2);
  bake.box(cx, 0, cz, width, 4, deep, rgb(s.foot.color), { angle, base: 0.5 });
  for (let k = 0; k < 9; k++) {
    const [bx, bz] = offset(cx, cz, angle, rng.range(-0.42, 0.42) * width, rng.range(-0.38, 0.38) * deep);
    const size = rng.range(6, 14);
    bake.box(bx, 2, bz, size, rng.range(3, 9), size * rng.range(0.6, 1), vary(rng, rgb(s.stones[k % s.stones.length]), 0.2), { angle: rng.range(0, 3), taper: 0.8, tilt: rng.range(-0.3, 0.3) });
  }
  for (const side of [-1, 1]) {
    const [bx, bz] = offset(cx, cz, angle, side * (width / 2 - 5), 0);
    bake.box(bx, 0, bz, 10, rng.range(9, 13), deep * 0.94, vary(rng, rgb(s.stones[0])), { angle, taper: 0.82, tilt: side * 0.12, base: 0.6 });
  }
  for (let k = 0; k < 2; k++) {
    const [bx, bz] = offset(cx, cz, angle, rng.range(-0.3, 0.3) * width, rng.range(-0.2, 0.3) * deep);
    bake.box(bx, 3, bz, 1.2, 9, 1.2, rgb(0x7a4a2c), { angle, tilt: 0.5 });
  }
}

/** Bundle of pipes on concrete sleepers in a thin collider that runs along x. */
export function buildPipes(bake, r, rng, { tints, sleeper = 0x8a8c86 }) {
  const lanes = Math.max(1, Math.floor((r.z1 - r.z0) / 27));
  const n = Math.round((r.x1 - r.x0) / 64);
  const step = (r.x1 - r.x0) / n;
  for (let i = 0; i < n; i++) {
    const x = r.x0 + (i + 0.5) * step;
    bake.setFinish({ gloss: 0.08 });
    bake.begin(r.x0 + i * step + 8, r.z0, false).box(r.x0 + i * step + 8, 0, (r.z0 + r.z1) / 2, 13, 4.5, r.z1 - r.z0, shade(rgb(sleeper), rng.range(0.9, 1.08)));
    for (let k = 0; k < lanes; k++) {
      const z = r.z0 + ((k + 0.5) * (r.z1 - r.z0)) / lanes;
      bake.begin(x, z, k === lanes - 1).model('pipe.straight', x, 0, z, { angle: rng.next() < 0.5 ? 0 : Math.PI, size: [step / 64, 1, 1], tint: rgb(tints[k % tints.length]) });
    }
  }
}

/** Stone or concrete edge along quay water. Its lip lies over the water, so the drivable ground stays free. */
export function buildQuay(bake, layout, style, rng) {
  bake.setFinish(style.finish);
  const { W, H } = layout;
  for (const loop of outline(layout.water)) {
    for (const land of loop) {
      if (land.x0 === land.x1 && (land.x0 <= 0 || land.x0 >= W)) continue; // runs on past the map
      if (land.z0 === land.z1 && (land.z0 < 0 || land.z0 > H)) continue;
      const edge = { ...land, nx: -land.nx, nz: -land.nz }; // seen from the water
      modules(edge, style.module, (x, z, angle, width, i) => {
        if (layout.onMesa(x - edge.nx * 8, z - edge.nz * 8)) return; // the cliff goes straight into the water
        bake.begin(x, z);
        const put = (along, out, y, w, h, d, color, opt) => {
          const [bx, bz] = offset(x, z, angle, along, out);
          bake.box(bx, y, bz, w, h, d, color, { angle, ...opt });
        };
        put(0, 5, -3, width - 0.8, 6, 10, vary(rng, rgb(style.lip), 0.08), { base: 0.6, taper: 0.97 });
        if (edge.nz > -0.5) {
          for (let k = 0; k < 2; k++) put(0, 2, -3 - (k + 1) * 9, width - 0.6, 8.4, 6, vary(rng, rgb(style.wall), 0.12), { base: 0.6 });
          put(0, 0, BANK_Y, width, 23, 4, rgb(style.joint));
        }
        if (style.stripe && i % 2 === 0) put(0, 5, 3, width * 0.5, 0.4, 9, rgb(style.stripe));
        if (style.fender && i % style.fender === 0) put(0, 11, -11, 9, 13, 5, rgb(0x1e1e20), { taper: 0.9 });
        if (style.bollard && i % style.bollard === 1) {
          put(0, 5, 3, 7, 6, 7, rgb(0x3a3f44), { taper: 1.25 });
        }
      });
    }
  }
}
