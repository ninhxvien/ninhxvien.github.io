// Stage 2, ANCIENT RUINS: a drowned temple town in late golden light. A processional avenue runs
// between colonnades, over a jade canal, up to a stepped temple that closes the boss's sanctum.

import { MESA_Y } from '../../config.js';
import { rgb, shade } from '../bake.js';
import { colonnade, fallenColumn, foundation, lilies, stoneRing } from '../groundworks.js';
import { line, mirrored } from './helpers.js';

const STONE = 0xc2b48c;
const PALE = 0xd3c8a4;
const MOSS = 0x8d9160;

export const RUINS = {
  light: { sun: 0xffe0a6, sunPower: 1.18, sky: 0xb6c9ee, skyPower: 0.42, bounce: 0x96824a, bouncePower: 0.34 },
  backdrop: 0x8f8a58,
  south: 'wall',
  sign: 'II',
  colors: {
    base: [0x7c7448, 0xb7ab72],
    earth: [0x7a6340, 0xb3996a],
    grass: [0x46602c, 0x86a352],
    paving: [0x857d60, 0xcfc6a4],
  },
  shore: { kind: 'quay', waterline: 0 },
  water: { shallow: 0x74b096, middle: 0x3d8277, deep: 0x2c625f, foam: 0xdcebdc, flow: [0.5, 0.2], chop: 0.3 },
  ground: {
    roads: [
      [848, 1400, 224, 6880], [140, 6680, 1640, 120], [140, 5010, 1640, 110], [140, 3270, 1640, 120], [140, 1990, 1640, 110],
      { oval: [960, 4960, 330, 200] }, { oval: [960, 1760, 300, 170] }, { oval: [960, 780, 640, 440] }, { oval: [960, 6000, 230, 170] }, { oval: [960, 7940, 260, 190] },
    ],
    grass: [
      { oval: [400, 7300, 260, 320] }, { oval: [1500, 7700, 280, 260] }, { oval: [1540, 6240, 240, 230] }, { oval: [420, 5700, 270, 220] },
      { oval: [1480, 5300, 230, 160] }, { oval: [330, 3700, 240, 260] }, { oval: [1560, 3000, 260, 270] }, { oval: [480, 2420, 260, 230] }, { oval: [1560, 1760, 220, 170] },
      { oval: [250, 420, 170, 220] }, { oval: [1680, 1050, 150, 240] },
    ],
    bare: [{ oval: [560, 6300, 180, 120] }, { oval: [1340, 3900, 200, 130] }, { oval: [700, 2700, 170, 110] }],
    wild: 0.47,
    decay: 1.35,
    crack: 0.40,
    earthMix: 0.5,
    top: { grass: 0.78, tone: 0.62 },
  },
  rampart: {
    module: 66, courses: 3, block: 34, joint: 0x4c4a34, inset: 2, finish: { gloss: 0.07 },
    stones: [0xb9ab84, 0xa89d79, MOSS], foot: { h: 5, color: 0x7e7a5a }, cap: { h: 5, out: 2, color: 0xc9bd96 },
    rib: { every: 3, w: 10, out: 2.4, color: 0x9d9573 },
  },
  walls: {
    module: 62, courses: 2, block: 28, broken: 0.34, joint: 0x4c4a34, inset: 2, finish: { gloss: 0.07 },
    stones: [0xbcae87, 0xa99e7a, 0x959468], foot: { h: 4, color: 0x807b5c }, cap: { h: 3.6, out: 1.4, color: PALE },
    rib: { every: 2, w: 10, out: 1.8, color: 0xa39a77 },
  },
  quay: { module: 58, lip: PALE, wall: 0xa39a77, joint: 0x3c3d2e, finish: { gloss: 0.08 } },
  forest: { step: 92, scale: [0.95, 1.25], trees: { 'jungletree.a': 1, 'jungletree.b': 1 }, under: { 'bush.a': 2, 'bush.b': 3 } },
  brink: { every: 90, models: { 'bush.a': 1, 'bush.b': 3 } },
  talus: [0xb0a480, 0x968c6a, 0x85835a],
  small: {
    'grass.clump': { per: 84, on: 'grass', scale: [1, 1.6] },
    'weed.flower': { per: 22, on: 'any' },
    fern: { per: 16, on: 'grass', scale: [0.8, 1.1] },
    pebbles: { per: 20, on: 'dry', scale: [0.8, 1.4] },
    'slabs.rubble': { per: 5, on: 'any', scale: [0.7, 1], solid: true },
  },
  craters: { per: 1.6 },
  clear: [[960, 90, 420]],
  props: [
    ...mirrored([
      ['banner', 84, 4770, 0], ['banner', 84, 1600, 0], ['banner', 84, 3560, 0], ['banner', 84, 2900, 0], ['banner', 84, 6640, 0], ['banner', 84, 5360, 0],
      // guardians of the causeway stand in the canal
      ['pillar', 770, 4552, 0, { y: -16, scale: 1.35 }], ['pillar', 770, 4152, 0, { y: -16, scale: 1.35 }], ['pillar.broken', 640, 4330, 40, { y: -16, scale: 1.2 }],
      ['ruin.wall.a', 420, 4250, 12, { y: -16 }], ['pillar', 300, 4420, 0, { y: -24 }],
      ['banner', 540, 160, 0, { scale: 1.2 }],
    ]),
  ],
  marks: [
    ['mosaic', 960, 7930, 210, { tint: 0xb9ad86, strength: 0.8 }], ['mosaic', 960, 6000, 190, { tint: 0xb9ad86, strength: 0.75 }], ['mosaic', 960, 780, 270, { tint: 0xb9ad86, strength: 0.85 }],
    ['cracks', 700, 780, 150], ['cracks', 1250, 520, 170], ['cracks', 960, 3560, 130], ['cracks', 940, 5480, 140], ['cracks', 980, 2560, 130],
    ['scorch', 1150, 5150, 130], ['scorch', 620, 3420, 130], ['viper', 960, 3880, 120, { tint: 0x5a2a28, strength: 0.6 }], ['viper', 960, 2200, 120, { tint: 0x5a2a28, strength: 0.6 }],
  ],
  build({ bake, layout, shore, rng }) {
    for (const x of [86, 1834]) {
      colonnade(bake, { x, z0: 4790, z1: 7940, step: 105, y: MESA_Y, stone: PALE }, rng);
      colonnade(bake, { x, z0: 1650, z1: 4010, step: 105, y: MESA_Y, stone: PALE }, rng);
    }
    lilies(bake, layout, shore, { per: 60, colors: [0x5f8f45, 0x7aa552, 0x4b7a40], blossom: 0xf2e3e6 }, rng);
    for (const [x, z, w, h, rooms] of [[260, 7560, 230, 170, 2], [1420, 7120, 260, 180, 3], [560, 5830, 180, 130, 2], [1500, 4760, 200, 120, 1], [300, 3420, 220, 150, 2], [1330, 2700, 210, 140, 2], [620, 2120, 170, 110, 1]]) {
      foundation(bake, { x, z, w, h, rooms, stone: STONE, floor: 0xa89c78 }, rng);
    }
    for (const [x, z, angle, drums] of [[720, 7700, 0.3, 6], [1180, 7420, 2.4, 5], [690, 6120, 1.1, 5], [1230, 5820, -0.4, 6], [640, 4900, 0.1, 4], [1240, 3700, 2.8, 6], [700, 3050, 0.7, 5], [1210, 2380, 0.2, 5], [420, 980, 0.5, 6], [1420, 430, 2.2, 6]]) {
      fallenColumn(bake, { x, z, angle, drums, stone: PALE }, rng);
    }
    const ring = [PALE, 0xb5a981];
    stoneRing(bake, { x: 960, z: 780, r: 330, stones: 46, width: 34, colors: ring }, rng);
    stoneRing(bake, { x: 960, z: 780, r: 210, stones: 32, width: 22, colors: [0x9b9471, PALE] }, rng);
    stoneRing(bake, { x: 960, z: 6000, r: 150, stones: 24, width: 26, colors: ring }, rng);
    stoneRing(bake, { x: 960, z: 4960, r: 120, stones: 20, width: 26, colors: ring }, rng);
    causeway(bake, layout.water, rng);
    temple(bake, rng);
  },
};

/** Balustrade on both sides of the causeway, standing in the canal. */
function causeway(bake, water, rng) {
  bake.setFinish({ gloss: 0.08 });
  for (const [x, z0, z1] of [[784, water[0].z0 + 30, water[0].z1 - 30], [1136, water[0].z0 + 30, water[0].z1 - 30]]) {
    const n = Math.round((z1 - z0) / 34);
    for (let i = 0; i < n; i++) {
      const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
      if (rng.next() < 0.12) continue;
      const tone = shade(rgb(STONE), rng.range(0.9, 1.08));
      bake.begin(x, z);
      bake.box(x, 2, z, 8, 7, 13, tone, { taper: 0.8 });
      bake.box(x, 9, z, 11, 4, (z1 - z0) / n - 1, shade(tone, 1.12));
    }
  }
}

/** Stepped temple on the northern terrace: five tiers, a stair in the middle, a shrine on top. */
function temple(bake, rng) {
  const TIER = 24;
  const SOUTH = 172;
  const TREAD = 30;
  const stone = [0x9c9068, 0xa79b72, 0xb2a67c, 0xbdb188, 0xc8bc94];
  bake.setFinish({ gloss: 0.06 });
  for (let i = 0; i < 5; i++) {
    const w = 780 - i * 124;
    const front = SOUTH - i * TREAD;
    const y = MESA_Y + i * TIER;
    const n = Math.round(w / 46);
    for (let k = 0; k < n; k++) {
      const x = 960 - w / 2 + ((k + 0.5) * w) / n;
      if (Math.abs(x - 960) < 56) continue; // behind the stair
      bake.begin(x, front - 20);
      const tone = shade(rgb(k % 4 === 1 ? 0x868658 : stone[i]), rng.range(0.84, 1.06));
      for (let c = 0; c < 2; c++) bake.box(x + (c ? 3 : -2), y + c * 9.6, front - 20, w / n - 1.4, 9, 40, shade(tone, 0.86 + c * 0.08), { base: 0.7 });
      bake.box(x, y + 19.4, front - 19, w / n - 0.8, TIER - 19.4, 46, tone, { taper: 0.98, base: 0.7 });
    }
    bake.begin(960, front - 60).box(960, y, front - 125, w - 60, TIER - 2, 180, shade(rgb(0x7f8052), 0.9 + i * 0.04));
    // the ends of the tier, running north
    for (const side of [-1, 1]) for (let k = 1; k < 5; k++) bake.begin(960 + side * (w / 2 - 20), front - 40 * k).box(960 + side * (w / 2 - 20), y, front - 20 - 40 * k, 40, TIER - 0.5, 39, shade(rgb(stone[i]), rng.range(0.84, 1.04)), { base: 0.6 });
    for (let k = 0; k < 4; k++) {
      const z = front + 6 - k * 7;
      bake.begin(960, z).box(960, y, z, 104, ((k + 1) * TIER) / 4 + 0.4, 8, shade(rgb(PALE), 0.9 + 0.1 * (k % 2)), { base: 0.6 });
    }
    for (const side of [-1, 1]) bake.begin(960, front).box(960 + side * 60, y, front - 6, 15, TIER + 7, 34, rgb(PALE), { taper: 0.94, base: 0.6 });
  }
  const top = MESA_Y + 5 * TIER;
  const back = SOUTH - 5 * TREAD - 10;
  bake.begin(960, back);
  for (const x of [908, 1012]) bake.box(x, top, back, 26, 40, 30, rgb(stone[3]), { taper: 0.92 });
  bake.box(960, top, back - 8, 84, 40, 12, rgb(0x231f1a));
  bake.setFinish({ glow: 0.5 }).box(960, top + 2, back - 1, 30, 18, 3, rgb(0xd98a34), { taper: 0.6 }).setFinish({ gloss: 0.06 });
  bake.box(960, top + 40, back, 156, 10, 44, rgb(PALE), { taper: 0.95 });
  bake.box(960, top + 50, back, 108, 10, 34, rgb(stone[3]), { taper: 0.9 });
}
