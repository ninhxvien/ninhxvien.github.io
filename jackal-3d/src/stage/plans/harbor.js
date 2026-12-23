// Stage 3, NAVAL SHIPYARD: a grey working day. Concrete piers with ships between them, gantry cranes,
// stacked containers, pipelines and rails; the boss waits on the quay in front of the fleet.

import { rails } from '../groundworks.js';
import { buildPipes } from '../masonry.js';
import { line, mirrored } from './helpers.js';

const YELLOW = 0xd9a93a;
const WHITE = 0xe6e6de;
const BOXES = ['container.a', 'container.b', 'container.c'];
const CARGO = [0xd8c4bc, 0xc4d0d8, 0xd6d6cc, 0xe2d2b0]; // weathered, so they do not outshine the units

/** Yellow lane marking along a polyline. */
const lane = (points, tint = YELLOW, width = 5) => ['line', points, width, 60, { tint, strength: 0.55 }];
/** White outline of a storage bay. */
const bay = (x, z, w, h) => [
  ['line', x + w / 2, z, w, { h: 4, tint: WHITE, strength: 0.45 }], ['line', x + w / 2, z + h, w, { h: 4, tint: WHITE, strength: 0.45 }],
  ['line', x, z + h / 2, h, { h: 4, angle: 90, tint: WHITE, strength: 0.45 }], ['line', x + w, z + h / 2, h, { h: 4, angle: 90, tint: WHITE, strength: 0.45 }],
];

export const HARBOR = {
  light: { sun: 0xf4f1e8, sunPower: 1.0, sky: 0xc2d6e8, skyPower: 0.54, bounce: 0x8a8c88, bouncePower: 0.42 },
  backdrop: 0x7b7e7c,
  south: 'water',
  sign: 'B3',
  colors: {
    base: [0x565a5c, 0x80827f], // tarmac
    earth: [0x5a544c, 0x857c70],
    grass: [0x55603f, 0x87905f],
    paving: [0x797c78, 0xb3b2a8], // concrete apron
  },
  shore: { kind: 'quay', waterline: 0 },
  water: { shallow: 0x5c8d92, middle: 0x2f6074, deep: 0x23475c, foam: 0xdfe8e8, flow: [0.7, 0.4], chop: 0.6 },
  ground: {
    kinds: { paving: 'concrete', base: 'concrete' },
    slabs: 460,
    roads: [
      [0, 6170, 500, 2160], [716, 6170, 488, 2160], [1420, 6170, 500, 2160],
      [218, 4760, 364, 1440], [762, 4760, 396, 1440], [1338, 4760, 364, 1440],
      [0, 1530, 500, 2980], [716, 1530, 488, 2980], [1420, 1530, 500, 2980], [0, 300, 1920, 1170],
    ],
    grass: [{ oval: [130, 7700, 90, 170] }, { oval: [1800, 6700, 90, 190] }, { oval: [120, 3700, 80, 170] }, { oval: [1790, 2500, 90, 150] }, { oval: [960, 4250, 130, 50] }],
    bare: [{ oval: [610, 7000, 120, 260] }, { oval: [1310, 3600, 110, 240] }, { oval: [600, 2300, 110, 240] }],
    decay: 0.3,
    crack: 0.36,
    earthMix: 0.75,
  },
  blocks: w => w.w < 1920,
  walls: {
    module: 64, courses: 1, block: 70, broken: 0.08, joint: 0x4d5050, inset: 2, finish: { gloss: 0.12 },
    stones: [0x94968f, 0x9d9f98, 0x8b8e89], foot: { h: 4, color: 0x6e716e }, cap: { h: 3.4, out: 1, color: 0xb3b3aa },
    rib: { every: 3, w: 12, out: 1.8, color: 0xb98d2f }, slit: { every: 3, w: 20, h: 2.8, color: 0x23272a },
  },
  quay: { module: 60, lip: 0xa7a79e, wall: 0x7e817d, joint: 0x2d3233, stripe: 0xcf9f30, fender: 2, bollard: 3, finish: { gloss: 0.12 } },
  fill: r => r.z1 - r.z0 > 60 && ((bake, area, rng) => buildPipes(bake, area, rng, { tints: [0xe8dcc8, 0xc9d6dc, 0xe6c9a4] })),
  small: {
    'grass.clump': { per: 60, on: 'grass', scale: [0.8, 1.3] },
    'weed.flower': { per: 7, on: 'any' },
    pebbles: { per: 12, on: 'any', scale: [0.7, 1.2], tint: [0.7, 0.9] },
  },
  craters: { per: 1.1, strength: 0.75 },
  props: [
    // ships and what sank between the piers
    ['boat', 672, 5010, -90], ['landingcraft', 672, 5350, 90], ['boat', 672, 5840, 90, { tilt: 0.05 }],
    ['boat', 1248, 4960, 90], ['boat', 1248, 5420, -90], ['truck.wreck', 1262, 5700, 60, { y: -15 }], ['landingcraft', 1248, 5960, -90],
    ...mirrored([['crane', 66, 5020, 0], ['crane', 66, 5760, 0]]), ['boat', 110, 5400, 88], ['boat', 1812, 5420, -92],
    // the fleet behind the boss
    ['boat', 470, 214, 3, { scale: 1.7 }], ['boat', 960, 178, 0, { scale: 2.1 }], ['boat', 1460, 216, 177, { scale: 1.7 }],
    ['boat', 260, 40, 0, { scale: 1.5 }], ['boat', 1240, 0, 180, { scale: 1.6 }], ['crane', 90, 226, 0], ['crane', 1830, 226, 180],
    // the ferry that brought the jeep
    ['landingcraft', 960, 8384, -90], ['boat', 620, 8470, 10], ['boat', 1400, 8500, 172],
    ...mirrored(line('lamp', [26, 6300], [26, 8200], 380)), ...mirrored(line('lamp', [26, 1600], [26, 4400], 400)),
  ],
  marks: [
    ['sign', 960, 7760, 110, { tint: WHITE, strength: 0.55 }], ['sign', 400, 5920, 96, { tint: YELLOW, strength: 0.6 }], ['sign', 1520, 5920, 96, { tint: YELLOW, strength: 0.6 }], ['sign', 960, 1200, 130, { tint: WHITE, strength: 0.5 }],
    ...[608, 1312].flatMap(x => [7900, 6900, 4300, 2500].map(z => ['arrow', x, z, 70, { angle: -90, tint: WHITE, strength: 0.5 }])),
    ...bay(90, 7420, 200, 330), ...bay(1600, 7380, 210, 340), ...bay(800, 6700, 320, 200), ...bay(110, 1760, 260, 300), ...bay(1560, 3560, 240, 280), ...bay(800, 3560, 320, 230), ...bay(1540, 1780, 260, 300),
    ...line('hazard', [218, 4790], [582, 4790], 62).map(([n, x, z]) => [n, x, z, 62, { h: 11, tint: YELLOW, strength: 0.6 }]),
    ...line('hazard', [762, 4790], [1158, 4790], 62).map(([n, x, z]) => [n, x, z, 62, { h: 11, tint: YELLOW, strength: 0.6 }]),
    ...line('hazard', [1338, 4790], [1702, 4790], 62).map(([n, x, z]) => [n, x, z, 62, { h: 11, tint: YELLOW, strength: 0.6 }]),
    ...line('hazard', [140, 350], [1780, 350], 62).map(([n, x, z]) => [n, x, z, 62, { h: 12, tint: YELLOW, strength: 0.6 }]),
    ...[[420, 7100], [1240, 7500], [980, 6900], [300, 5200], [1480, 5100], [960, 5750], [700, 3800], [1500, 3000], [400, 2500], [1100, 2150], [760, 900], [1300, 640]].map(([x, z], i) => ['oil', x, z, 70 + (i * 37) % 60]),
    ['ring', 960, 860, 330, { tint: YELLOW, strength: 0.5 }], ['viper', 960, 860, 170, { tint: 0x3c4246, strength: 0.6 }],
    ['cracks', 340, 860, 150], ['cracks', 1560, 1130, 150], ['scorch', 1180, 7000, 130], ['scorch', 700, 2950, 130],
  ],
  trails: [
    lane([[508, 6190], [508, 8240]]), lane([[708, 6190], [708, 8240]]), lane([[1212, 6190], [1212, 8240]]), lane([[1412, 6190], [1412, 8240]]),
    lane([[508, 1560], [508, 3940]]), lane([[708, 1560], [708, 2740]]), lane([[1212, 2860], [1212, 3940]]), lane([[1412, 1560], [1412, 3940]]),
    ['ruts', [[608, 8100], [640, 7600], [560, 7100], [620, 6600]], 34, 46, { strength: 0.35 }], ['ruts', [[1312, 3900], [1340, 3400], [1290, 2700], [1320, 2000]], 34, 46, { strength: 0.35 }],
  ],
  build({ bake, layout, rng }) {
    rails(bake, { x: 0, z: 6244, length: 1920, across: true }, rng);
    rails(bake, { x: 0, z: 2060, length: 1920, across: true }, rng);
    for (const x of [262, 1658]) rails(bake, { x, z: 4830, length: 1300, gauge: 26 }, rng);
    rails(bake, { x: 120, z: 410, length: 1680, across: true, gauge: 34 }, rng);
    for (const b of layout.blocks) {
      if (b.x1 - b.x0 > 100) stack(bake, b, rng);
      else containerWall(bake, b, rng);
    }
  },
};

const crate = (bake, rng, x, y, z, angle, size, cast) => {
  const t = CARGO[rng.int(0, CARGO.length - 1)];
  bake.begin(x, z, cast).model(BOXES[rng.int(0, 2)], x, y, z, { angle: angle + rng.range(-0.02, 0.02), size, tint: [((t >> 16) & 255) / 255, ((t >> 8) & 255) / 255, (t & 255) / 255] });
};

/** Containers that fill a big collider, two of them on a second layer. */
function stack(bake, b, rng) {
  const cols = 2;
  const rows = 4;
  const w = (b.x1 - b.x0) / cols;
  const d = (b.z1 - b.z0) / rows;
  const size = [w / 86, 1, d / 38];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, z] = [b.x0 + (i + 0.5) * w, b.z0 + (j + 0.5) * d];
      crate(bake, rng, x, 0, z, 0, size, i === cols - 1 || j === rows - 1);
      if (j === 2 || (j === 3 && i === 0)) crate(bake, rng, x, 34, z, 0, size, true);
    }
  }
}

/** The long sides of the yard: containers end to end, with a gap now and then where a lamp stands. */
function containerWall(bake, b, rng) {
  const west = b.x0 < 100;
  const inner = west ? 16 : 1904;
  const outer = west ? -26 : 1946;
  for (let z = -40; z < 8290; z += 89) {
    if (z > 4780 && z < 6160) continue; // the harbour basin
    if (z < 330) continue;
    if (rng.next() < 0.86) crate(bake, rng, inner, 0, z + 44, Math.PI / 2, [1, 1, 1], west);
    crate(bake, rng, outer, 0, z + 44, Math.PI / 2, [1, 1, 1], false);
    if (rng.next() < 0.4) crate(bake, rng, outer, 34, z + 44, Math.PI / 2, [1, 1, 1], west);
  }
}
