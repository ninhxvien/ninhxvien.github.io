// Stage 1, COASTAL LANDING: a golden beach at mid-morning. Sea and landing craft in the south, a
// lagoon crossing, the river with its twin bridges, an outpost, a palm grove and the boss beach
// between two jungle bluffs.

import { boards, foundation } from '../groundworks.js';
import { buildSandbags } from '../masonry.js';
import { line } from './helpers.js';

export const COAST = {
  light: { sun: 0xfff0d6, sunPower: 1.12, sky: 0xc8d6f4, skyPower: 0.42, bounce: 0xc08a52, bouncePower: 0.34 },
  backdrop: 0xcfa468,
  south: 'water',
  sign: '17',
  colors: {
    base: [0xa88250, 0xdfbe8a],
    earth: [0x936a42, 0xd3a56c],
    grass: [0x4e6027, 0x9fb254],
    paving: [0x8f7558, 0xd9c7b2],
    wet: 0x8a6a42,
  },
  shore: { kind: 'natural', slope: 0.5, waterline: 26, wobble: 24 },
  water: { shallow: 0x55b9b4, middle: 0x2b86b4, deep: 0x23609c, foam: 0xeef8f4, flow: [1, 0.5] },
  ground: {
    roads: [
      [512, 1440, 192, 6688], [1216, 1440, 192, 6688], [512, 320, 192, 1100], [1216, 320, 192, 1100],
      [224, 6496, 1472, 128], [224, 5536, 1472, 128], [224, 3488, 1248, 150], [224, 2272, 1472, 160],
    ],
    grass: [
      [64, 1856, 352, 704], [64, 3456, 416, 640], [1408, 5248, 384, 512], [96, 5600, 384, 544], [1632, 6848, 260, 1400],
      { oval: [960, 2900, 230, 120] }, { oval: [860, 7560, 170, 90] }, { oval: [1560, 1960, 240, 130] }, { oval: [960, 5950, 150, 210] },
      { oval: [1160, 760, 120, 260] }, { oval: [700, 420, 220, 110] },
    ],
    bare: [{ oval: [960, 900, 300, 240] }, { oval: [960, 4500, 190, 110] }, { oval: [420, 6900, 150, 200] }],
    crack: 0.42,
    top: { grass: 0.66, tone: 0.60 },
  },
  cliffs: { layers: [0x6b5038, 0x8a6b4a, 0xa88862, 0xb99a70, 0xc9ab80], crown: 0x7d8f45 },
  walls: {
    module: 58, courses: 2, block: 30, broken: 0.14, joint: 0x57544a, inset: 2,
    stones: [0x9c9c8c, 0xa7a695, 0x8e8e80], finish: { gloss: 0.08 },
    foot: { h: 4, color: 0x7c7c70 }, cap: { h: 3.4, out: 1, color: 0xb9b7a7 },
    rib: { every: 2, w: 7, out: 1.6, color: 0x86867a }, slit: { every: 3, w: 17, h: 2.6, color: 0x2a2c2e },
  },
  bridges: [{ at: [474, 4774, 268, 372], kind: 'planks' }, { at: [1178, 4774, 268, 372], kind: 'planks' }],
  bridge: { planks: [0x8fa5a8, 0x82999f, 0x748d94, 0x9a9f95], fresh: 0xa87a48, runner: 0xb3bdb8, rail: 0x6a5138, beam: 0x57432f, post: 0x5c4631, cap: 0x8b9a9c, foam: 0xdff0ec },
  kerbs: [0xd0c2a4, 0xb9a688, 0x8f7c60],
  forest: { step: 104, scale: [1, 1.32], trees: { 'palm.a': 4, 'jungletree.a': 3, 'jungletree.b': 3 }, under: { 'bush.a': 3, 'bush.b': 2 } },
  brink: { every: 70, models: { 'bush.a': 3, 'bush.b': 2 } },
  talus: [0x9a7c56, 0x7d6244, 0xb39468],
  banks: { rocks: { 'rock.a': 2, 'rock.b': 1, 'rock.c': 3 }, plants: { reeds: 1 }, plantsPer: 3 },
  small: {
    'grass.clump': { per: 84, on: 'grass', scale: [1, 1.6] },
    'weed.flower': { per: 20, on: 'any' },
    fern: { per: 12, on: 'grass', scale: [0.7, 1] },
    pebbles: { per: 28, on: 'dry', scale: [0.8, 1.5] },
    slab: { per: 7, on: 'dry', scale: [0.7, 1.1], solid: true },
    driftwood: { per: 1.4, on: 'dry', solid: true },
    bones: { per: 0.8, on: 'dry', solid: true },
  },
  craters: { per: 3.2 },
  fill: r => r.z0 > 7000 && r.x0 < 1000 && ((bake, area, rng) => buildSandbags(bake, area, rng, { gear: ['tyres', 'cratepile', 'barrels.idle', 'wire'] })),
  props: [
    // the beachhead
    ['landingcraft', 800, 8380, -90], ['landingcraft', 1180, 8388, -87], ['landingcraft', 1560, 8500, -96], ['boat', 400, 8480, -20],
    ...line('tanktrap', [900, 8322], [1090, 8322], 62, 20, { y: -17 }),
    // things the sea and the lagoon kept
    ['heli.wreck', 118, 7240, 70, { y: -15 }], ['boat', 96, 6760, 82, { tilt: 0.08, y: -17 }],
    ['truck.wreck', 1762, 6120, 200, { y: -15 }], ['boat', 1838, 6350, 96],
    ['truck.wreck', 930, 4990, 24, { y: -14 }], ['tanktrap', 850, 4900, 0, { y: -16 }], ['tanktrap', 1050, 5030, 40, { y: -16 }],
    ['boat', 1700, 4960, 8], ['tanktrap', 250, 4930, 12, { y: -16 }], ['tanktrap', 330, 5000, 50, { y: -16 }],
    // command post on the grove's rock
    ['tent.a', 1586, 3760, 0], ['tent.b', 1716, 3680, 90], ['watchtable', 1650, 3700, 20], ['antenna', 1800, 3560, 0], ['generator', 1600, 3600, 0],
    ['cratepile', 1530, 3680, 80], ['flag.viper', 1506, 3850, 0], ['flag.viper', 1506, 3480, 0],
    // batteries above the boss beach
    ['fort.block', 760, 120, 0], ['fort.block', 960, 104, 0], ['fort.block', 1160, 120, 0], ['flag.viper', 860, 176, 0], ['flag.viper', 1060, 176, 0],
    ['tent.b', 350, 820, 90], ['tent.a', 360, 960, 0], ['generator', 280, 700, 90], ['antenna', 390, 640, 0], ['cratepile', 410, 1050, 60],
    ['tent.b', 1570, 560, 90], ['tent.a', 1580, 700, 0], ['watchtable', 1530, 810, 0], ['barrels.idle', 1620, 860, 0],
    ...line('flag.viper', [436, 500], [436, 1300], 270), ...line('flag.viper', [1482, 420], [1482, 1300], 290),
  ],
  marks: [
    ['sign', 960, 7880, 92, { tint: 0xe8dcc0, strength: 0.7 }],
    ['arrow', 608, 6560, 74, { angle: -90, tint: 0xf0e6cc, strength: 0.6 }], ['arrow', 1312, 6560, 74, { angle: -90, tint: 0xf0e6cc, strength: 0.6 }],
    ['arrow', 608, 5600, 74, { angle: -90, tint: 0xf0e6cc, strength: 0.6 }], ['arrow', 1312, 5600, 74, { angle: -90, tint: 0xf0e6cc, strength: 0.6 }],
    ['viper', 960, 4350, 110, { tint: 0x5a2a28, strength: 0.6 }], ['viper', 960, 1580, 130, { tint: 0x5a2a28, strength: 0.6 }],
    ['oil', 760, 4460, 90], ['oil', 1190, 4540, 70], ['oil', 420, 2200, 84], ['oil', 1500, 1700, 96], ['scorch', 700, 7900, 150], ['scorch', 1330, 7700, 130], ['scorch', 1240, 3100, 140],
  ],
  trails: [
    ['ruts', [[800, 8270], [760, 8080], [610, 7820], [608, 7300]], 40, 30, { strength: 0.55 }],
    ['ruts', [[1180, 8270], [1230, 8080], [1312, 7800]], 40, 30, { strength: 0.55 }],
    ['ruts', [[700, 1330], [760, 1000], [960, 760], [1180, 640], [1200, 420]], 54, 36, { strength: 0.5 }],
    ['ruts', [[1220, 1330], [1130, 1080], [820, 900], [700, 640], [730, 380]], 54, 36, { strength: 0.5 }],
  ],
  build({ bake, rng }) {
    foundation(bake, { x: 1560, z: 2920, w: 210, h: 140, rooms: 2 }, rng);
    foundation(bake, { x: 250, z: 2640, w: 150, h: 120 }, rng);
    boards(bake, { x: 150, z: 2010, length: 250, width: 40, along: 0, colors: [0xa58a62, 0x8f7650, 0xb39a72] }, rng);
    boards(bake, { x: 400, z: 7180, length: 230, width: 34, along: Math.PI / 2, colors: [0xa58a62, 0x8f7650, 0xb39a72] }, rng);
  },
};
