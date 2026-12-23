// Stage 5, HIGHLAND BATTLEFIELD: dark red volcanic rock in the last hour of light. Trenches, craters
// and burnt trees between basalt ridges; a fort on the plateau, a bunker line behind the boss.

import { foundation, trench } from '../groundworks.js';
import { line, mirrored } from './helpers.js';

const EARTH = { pit: 0x2a1c1a, lip: 0x7f5e50, boards: 0x6a5242 };
const RIDGES = [[166, 6854], [1062, 5894], [166, 4998], [1062, 4038]];

export const HIGHLAND = {
  light: { sun: 0xffc48e, sunPower: 1.2, sky: 0xaab2e2, skyPower: 0.5, bounce: 0x8c4c3a, bouncePower: 0.38 },
  backdrop: 0x5a3a32,
  south: 'wall',
  sign: 'V',
  colors: {
    base: [0x59463e, 0x8d7165],
    earth: [0x43342f, 0x745a50],
    grass: [0x5a5238, 0x91825a], // dry lichen
    paving: [0x4f4a4b, 0x8c8380], // basalt
  },
  ground: {
    kinds: { base: 'earth' },
    roads: [
      { path: [[960, 8300], [960, 7100], [1040, 6700], [960, 6300], [820, 5900], [900, 5400], [980, 5000], [960, 4620], [900, 4200], [860, 3900], [1040, 3500], [1200, 3200], [1220, 2700], [1040, 2300], [960, 1900], [960, 1440]], width: 170 },
      { oval: [960, 5440, 210, 150] }, { oval: [1340, 1820, 220, 150] }, { oval: [960, 820, 520, 340] }, [200, 1540, 1520, 100],
    ],
    grass: [
      { oval: [1500, 7700, 260, 240] }, { oval: [420, 6200, 240, 200] }, { oval: [1540, 5200, 240, 240] }, { oval: [400, 4300, 230, 180] }, { oval: [1600, 3300, 200, 330] },
      { oval: [380, 2100, 270, 230] }, { oval: [1600, 700, 190, 340] }, { oval: [280, 900, 170, 260] },
    ],
    bare: [{ oval: [560, 7500, 260, 240] }, { oval: [1340, 6500, 260, 220] }, { oval: [560, 5500, 250, 220] }, { oval: [1280, 4500, 240, 150] }, { oval: [1300, 2500, 260, 200] }, { oval: [960, 1200, 300, 130] }],
    decay: 1.5,
    crack: 0.46,
    earthMix: 0.8,
    top: { grass: 0.40, tone: 0.72, crack: 0.7 },
  },
  cliffs: { layers: [0x3a2422, 0x54332d, 0x6e4438, 0x855344, 0x9a6452], crown: 0x7a6a4c, column: 34 },
  walls: {
    module: 62, courses: 2, block: 26, broken: 0.22, joint: 0x2a2224, inset: 2, finish: { gloss: 0.12 },
    stones: [0x5e5251, 0x6a5c59, 0x534847], foot: { h: 4, color: 0x443a3a }, cap: { h: 3.4, out: 1.2, color: 0x857571 },
    rib: { every: 2, w: 9, out: 2, color: 0x4c4243 }, slit: { every: 3, w: 18, h: 2.6, color: 0xe08a2c, glow: 0.4 },
  },
  forest: { step: 104, scale: [0.9, 1.3], trees: { deadtree: 3, 'rock.red.b': 2 }, under: { 'rock.red.a': 3, 'bush.b': 2 }, tint: [0.75, 1.05], shade: false },
  brink: { every: 74, models: { 'rock.red.a': 2, 'bush.b': 2 }, tint: [0.75, 1.05] },
  talus: [0x6e463a, 0x553630, 0x86584a],
  small: {
    'grass.clump': { per: 60, on: 'grass', scale: [0.9, 1.5], tint: [0.8, 1] },
    pebbles: { per: 36, on: 'any', scale: [0.8, 1.6], tint: [0.5, 0.72] },
    'slabs.rubble': { per: 7, on: 'any', scale: [0.6, 1], solid: true, tint: [0.45, 0.62] },
    slab: { per: 6, on: 'dry', scale: [0.7, 1.1], solid: true, tint: [0.4, 0.52] },
    bones: { per: 0.7, on: 'dry', solid: true },
  },
  craters: { per: 7, size: [84, 156], strength: 1 },
  clear: [[384, 2944, 330]],
  props: [
    // wrecks and wire on the ridges
    ...RIDGES.flatMap(([x, z], i) => [
      ...line('wire', [x + 40, z + 92], [x + 652, z + 92], 68), ['wreck.tank.old', x + 200 + i * 60, z + 52, 160 + i * 50, { scale: 0.8 }],
      ['flag.viper', x + 40, z + 40, 0], ['flag.viper', x + 640, z + 40, 0], ['tanktrap', x + 470, z + 50, 20], ['tanktrap', x + 90, z + 54, 70], ['deadtree', x + 560, z + 44, i * 70],
    ]),
    // the fort on the plateau
    ...line('fort.block', [130, 3258], [650, 3258], 104), ...line('fort.block', [714, 2702], [714, 3192], 98, 90),
    ['fort.corner', 712, 3256, 0], ['fort.corner', 712, 2632, 0], ['banner', 330, 3306, 0], ['banner', 540, 3306, 0],
    ['tent.a', 300, 3120, 0], ['tent.a', 440, 3120, 0], ['tent.b', 580, 3060, 90], ['watchtable', 370, 3020, 0], ['antenna', 600, 2900, 0], ['generator', 470, 2920, 0],
    ['cratepile', 240, 2960, 30], ['barrels.idle', 560, 2790, 0], ['heli.wreck', 280, 2780, 40], ['flag.viper', 660, 3180, 0], ['flag.viper', 660, 2720, 0],
    // bunker line behind the boss
    ...line('fort.block', [280, 180], [1640, 180], 124), ...line('banner', [342, 226], [1702, 226], 372), ['antenna', 700, 90, 0], ['antenna', 1240, 90, 0], ['generator', 960, 90, 0],
    ...mirrored([['fort.corner', 150, 176, 0]]),
  ],
  marks: [
    ['viper', 960, 4760, 120, { tint: 0x241a1a, strength: 0.6 }], ['viper', 960, 820, 170, { tint: 0x2a2020, strength: 0.6 }], ['ring', 960, 820, 340, { tint: 0xa08f86, strength: 0.4 }],
    ...[[620, 7650, 190], [1360, 7250, 160], [1340, 6460, 200], [700, 6450, 150], [500, 5520, 200], [1240, 5250, 160], [700, 4350, 170], [1500, 3700, 180], [1000, 3150, 170], [1450, 2450, 190], [640, 1850, 160], [420, 1250, 170], [1450, 1000, 190], [760, 480, 160]].map(([x, z, s]) => ['scorch', x, z, s, { strength: 0.7 }]),
    ['cracks', 1100, 960, 160], ['cracks', 780, 700, 150], ['oil', 1180, 1840, 90], ['oil', 860, 5300, 80],
  ],
  trails: [
    ['ruts', [[930, 8240], [940, 7200], [1020, 6720], [930, 6300], [800, 5900], [880, 5400], [950, 4700]], 40, 44, { strength: 0.7 }],
    ['ruts', [[1300, 8000], [1420, 7500], [1200, 7050], [1050, 6650]], 34, 42, { strength: 0.7 }],
    ['ruts', [[930, 4560], [860, 4000], [1030, 3500], [1190, 3180], [1200, 2700], [1020, 2300], [950, 1500], [700, 1150], [640, 760], [960, 500]], 44, 44, { strength: 0.7 }],
    ['ruts', [[1000, 1380], [1260, 1140], [1330, 800], [1100, 520]], 54, 40, { strength: 0.6 }],
  ],
  build({ bake, rng }) {
    for (const points of [
      [[1060, 7480], [1200, 7440], [1290, 7530], [1440, 7500], [1540, 7580], [1700, 7540]], [[190, 7180], [330, 7230], [430, 7160], [600, 7210], [720, 7150]],
      [[1080, 6260], [1230, 6300], [1330, 6220], [1500, 6270], [1640, 6200]], [[180, 5400], [330, 5340], [430, 5420], [600, 5370]],
      [[1120, 4400], [1270, 4440], [1370, 4360], [1540, 4420], [1700, 4370]], [[1420, 2700], [1530, 2620], [1510, 2480], [1640, 2380], [1700, 2250]],
      [[240, 1240], [380, 1190], [470, 1270], [640, 1230]], [[1290, 430], [1430, 380], [1540, 450], [1690, 410]],
    ]) trench(bake, { points, ...EARTH }, rng);
    foundation(bake, { x: 1420, z: 3420, w: 200, h: 150, rooms: 2, stone: 0x74605a, floor: 0x5c4b47 }, rng);
    foundation(bake, { x: 230, z: 5800, w: 220, h: 150, rooms: 2, stone: 0x74605a, floor: 0x5c4b47 }, rng);
    foundation(bake, { x: 560, z: 2140, w: 170, h: 120, stone: 0x74605a, floor: 0x5c4b47 }, rng);
  },
};
