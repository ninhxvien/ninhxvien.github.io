// Stage 4, JUNGLE SWAMP: green light under a closed canopy. A muddy log road squeezes between mossy
// bluffs and black pools with lilies; log palisades guard it, a crashed helicopter sinks beside it.

import { boards, lilies } from '../groundworks.js';
import { buildSandbags } from '../masonry.js';
import { mirrored } from './helpers.js';

const LOGS = [0x6f5a3c, 0x7d6746, 0x5f4d34];

export const SWAMP = {
  light: { sun: 0xf6f0c4, sunPower: 1.12, sky: 0xb4dcc8, skyPower: 0.46, bounce: 0x66783c, bouncePower: 0.36 },
  backdrop: 0x3f4a2a,
  south: 'wall',
  sign: 'IV',
  colors: {
    base: [0x57462e, 0x94794f], // trodden mud
    earth: [0x40382a, 0x74664a],
    grass: [0x344f2c, 0x6d8a48],
    paving: [0x5a472e, 0x9b8058],
    wet: 0x3b3a22,
  },
  shore: { kind: 'natural', slope: 0.42, waterline: 20, wobble: 26 },
  water: { shallow: 0x6f8a4e, middle: 0x3f6548, deep: 0x294a3e, foam: 0xaebf8e, flow: [0.25, 0.1], chop: 0.25 },
  ground: {
    kinds: { paving: 'earth', base: 'earth' },
    roads: [
      { path: [[960, 8300], [930, 7900], [1010, 7480], [900, 7050], [980, 6600], [960, 6100], [900, 5700], [980, 5350], [960, 4900], [960, 4000]], width: 210 },
      { path: [[960, 4000], [1010, 3650], [930, 3300], [980, 2900], [940, 2500], [990, 2100], [960, 1440]], width: 220 },
      { path: [[960, 7300], [620, 7340], [430, 7300]], width: 120 }, { path: [[960, 6700], [1300, 6660], [1480, 6700]], width: 120 },
      { path: [[960, 4650], [1300, 4640], [1460, 4600]], width: 110 }, { path: [[380, 2380], [960, 2420], [1560, 2380]], width: 120 },
      { oval: [960, 1000, 470, 300] }, { oval: [960, 4880, 170, 130] }, { oval: [960, 1820, 190, 130] },
    ],
    grass: [
      { oval: [420, 7800, 230, 330] }, { oval: [1500, 7300, 220, 400] }, { oval: [420, 6600, 200, 260] }, { oval: [640, 5000, 170, 260] }, { oval: [1330, 5250, 190, 330] },
      { oval: [330, 3700, 300, 170] }, { oval: [1600, 3720, 290, 180] }, { oval: [420, 1800, 330, 240] }, { oval: [1560, 2050, 270, 260] },
      { oval: [300, 700, 230, 420] }, { oval: [1640, 560, 230, 330] }, { oval: [1300, 1250, 240, 120] },
    ],
    bare: [{ oval: [700, 6250, 170, 120] }, { oval: [1240, 6060, 170, 130] }, { oval: [960, 3700, 260, 110] }, { oval: [700, 2550, 240, 90] }],
    trodden: true,
    wild: 0.66,
    decay: 0.7,
    crack: 0.30,
    earthMix: 0.8,
    shoreGrass: 0.62,
    top: { grass: 0.9, tone: 0.56 },
  },
  cliffs: { layers: [0x4a4232, 0x5f5640, 0x716848, 0x7f7a50, 0x8a8a58], crown: 0x5c7c38, column: 36 },
  walls: { // palisade of upright logs
    module: 66, courses: 1, block: 13, broken: 0.1, joint: 0x2b2418, inset: 1.4, finish: { gloss: 0.06 },
    stones: LOGS, foot: { h: 3, color: 0x4a4128 }, cap: { h: 2.6, out: 0.6, color: 0x8a734e },
    rib: { every: 2, w: 9, out: 2.2, color: 0x57462e },
  },
  fill: r => r.z0 < 2000 && r.x0 > 1000 && ((bake, area, rng) => buildSandbags(bake, area, rng, { bags: 0xcfc79a, earth: 0x5e5236, gear: ['cratepile', 'tyres', 'wire'] })),
  forest: { step: 92, scale: [1.02, 1.4], tint: [0.62, 0.9], trees: { 'jungletree.a': 4, 'jungletree.b': 4, 'palm.b': 1 }, under: { 'bush.a': 3, 'bush.b': 1 } },
  brink: { every: 58, tint: [0.62, 0.9], models: { 'bush.a': 3, 'bush.b': 1 } },
  talus: [0x6a6246, 0x57513a, 0x7a7650],
  banks: { rocks: { 'rock.a': 1, 'rock.c': 2 }, rocksPer: 3, plants: { reeds: 1 }, plantsPer: 5 },
  small: {
    'grass.clump': { per: 78, on: 'grass', scale: [1, 1.7], tint: [0.7, 1] },
    fern: { per: 46, on: 'any', scale: [0.9, 1.3], tint: [0.75, 1.05] },
    'weed.flower': { per: 9, on: 'any' },
    log: { per: 3, on: 'any', scale: [0.8, 1.1], solid: true, tint: [0.7, 0.95] },
    slab: { per: 3, on: 'any', scale: [0.6, 0.9], solid: true, tint: [0.55, 0.75] },
  },
  craters: { per: 1.4 },
  props: [
    // what the swamp swallowed
    ['heli.wreck', 1500, 3110, 205, { y: -6, scale: 1.25 }], ['truck.wreck', 470, 3260, 20, { y: -17 }], ['wreck.tank.old', 300, 2930, 130, { y: -20 }],
    ['truck.wreck', 1660, 4960, 250, { y: -17 }], ['boat', 230, 4880, 70, { y: -18, tilt: 0.06 }], ['deadtree', 520, 3010, 0, { y: -20, scale: 1.4 }],
    ['deadtree', 1720, 3300, 80, { y: -20, scale: 1.5 }], ['deadtree', 250, 5150, 200, { y: -20, scale: 1.4 }], ['deadtree', 1700, 4660, 20, { y: -20, scale: 1.3 }], ['deadtree', 180, 3360, 120, { y: -20, scale: 1.5 }],
    ...[[520, 2860, 40], [1400, 3330, 130], [1620, 2860, 10], [320, 5260, 60], [1620, 5210, 160]].map(([x, z, a]) => ['log', x, z, a, { y: -12.5, scale: 1.3 }]),
    // watch camps on the bluffs
    ['tent.b', 330, 5860, 90], ['watchtable', 260, 5960, 0], ['antenna', 200, 5760, 0], ['flag.viper', 408, 6080, 0], ['flag.viper', 408, 5520, 0], ['cratepile', 330, 5690, 80],
    ['tent.b', 1590, 5700, 90], ['generator', 1670, 5830, 0], ['flag.viper', 1512, 6080, 0], ['flag.viper', 1512, 5520, 0], ['barrels.idle', 1580, 5890, 0], ['tent.a', 1690, 5600, 0],
    ...mirrored([['flag.viper', 210, 7900, 0], ['flag.viper', 210, 7200, 0], ['flag.viper', 210, 6500, 0]]),
    // the highland fort above the arena
    ['fort.block', 660, 128, 0], ['fort.block', 1260, 128, 0], ['tent.a', 860, 90, 0], ['tent.a', 1060, 90, 0], ['antenna', 960, 60, 0], ['flag.viper', 760, 180, 0], ['flag.viper', 1160, 180, 0],
    ['generator', 440, 120, 0], ['cratepile', 1450, 130, 0],
  ],
  marks: [
    ['viper', 960, 4180, 120, { tint: 0x2a2018, strength: 0.6 }], ['viper', 960, 1600, 120, { tint: 0x2a2018, strength: 0.6 }],
    ['oil', 1100, 4960, 90], ['oil', 820, 1900, 80], ['scorch', 1240, 3040, 170], ['scorch', 760, 6900, 140], ['scorch', 1200, 900, 150], ['scorch', 640, 1150, 130],
    ...[[700, 7600], [1240, 6900], [700, 6420], [1180, 5560], [760, 4300], [1200, 3860], [800, 2240], [1180, 2620], [520, 1240], [1420, 760]].map(([x, z], i) => ['patch', x, z, 110 + (i * 53) % 70, { h: 74 + (i * 31) % 40, angle: i * 40, tint: 0x3a4a44, strength: 0.55 }]),
  ],
  trails: [
    ['ruts', [[930, 8240], [915, 7900], [990, 7480], [885, 7050], [965, 6600], [945, 6100], [890, 5700], [965, 5350], [945, 4700], [950, 4060]], 40, 40, { strength: 0.75 }],
    ['ruts', [[960, 3960], [1005, 3650], [925, 3300], [980, 2900], [935, 2500], [985, 2100], [950, 1500], [820, 1200], [760, 800], [960, 560]], 40, 42, { strength: 0.75 }],
  ],
  build({ bake, layout, shore, rng }) {
    lilies(bake, layout, shore, { per: 95, colors: [0x5c8a3c, 0x7aa04a, 0x476f36], blossom: 0xe8c8d4 }, rng);
    // log road where the pools come close on both sides, and duckboards into the camps
    boards(bake, { x: 960, z: 2740, length: 700, width: 200, colors: LOGS, plank: 14, height: 2.6, loose: 0.1 }, rng);
    boards(bake, { x: 960, z: 5470, length: 620, width: 170, colors: LOGS, plank: 14, height: 2.6, loose: 0.14 }, rng);
    boards(bake, { x: 470, z: 7330, length: 260, width: 46, along: 0, colors: LOGS }, rng);
    boards(bake, { x: 1220, z: 6690, length: 200, width: 46, along: 0, colors: LOGS }, rng);
    boards(bake, { x: 1200, z: 4630, length: 200, width: 46, along: 0, colors: LOGS }, rng);
    boards(bake, { x: 760, z: 640, length: 400, width: 380, along: 0, colors: LOGS, plank: 15, height: 2.4, loose: 0.16 }, rng);
    boards(bake, { x: 700, z: 5000, length: 180, width: 40, colors: LOGS }, rng);
  },
};
