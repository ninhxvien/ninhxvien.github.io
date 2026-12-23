// What every blast is made of. Pure data, read by pyro.js: this is the one place to tune how
// explosions look. Sizes are world units, speeds units per second, times seconds, colours display rgb.
//
//   flash   white-hot disc and rays, the first three frames
//   balls   groups of fire, smoke, earth... (skirt and cap are dropped first when the screen is full)
//   chips   solid pieces      sparks  streaks      rings  shock waves
//   light   what it does to the ground and the units around      crater / scorch  what stays

import { PUFF } from '../puffs.js';
import { rgb } from './layer.js';

const CREAM = rgb(0xfffcea);
const HOT = rgb(0xffe87a);
const AMBER = rgb(0xffb834);
const ORANGE = rgb(0xfa7c1e);
const RED = rgb(0xe24618);
const SHOCK = rgb(0xfff1cf);
const CYAN = rgb(0x70f0ff);
const CYAN_DEEP = rgb(0x229ed6);
const VOLT = rgb(0xc79bff);
const VOLT_DEEP = rgb(0x6a35c8);
const ICE = rgb(0xfffcec);
const FOAM = rgb(0xffffff);
const SEA = rgb(0x6fb9d8);

const STEEL = [rgb(0x66737c), rgb(0x394248), rgb(0x4c5860)];
const PLATE = [rgb(0x66737c), rgb(0x394248), rgb(0xa92a2c)];
const CRIMSON = [rgb(0xb3202e), rgb(0x7e1a22)];
const CONCRETE = [rgb(0xa9aaa0), rgb(0x8b8c83), rgb(0x6d7069)];
const WOOD = [rgb(0x8a5a32), rgb(0x5b3a22), rgb(0xa8743f)];
const BRASS = [rgb(0xe0a93b), rgb(0xb98a34)];
const OLIVE = [rgb(0x6f9438), rgb(0x456127), rgb(0x2c2b2e)];
const RUBBER = [rgb(0x2c2b2e)];
const EARTH = [rgb(0x7a5a34), rgb(0x5a4024)];
const TILE = [rgb(0xc4b28e), rgb(0xa08a68)];

const FIRELIGHT = [1, 0.44, 0.12];
const FIRE_TINT = rgb(0xff9a40);
const light = (power, radius, life, glow) => ({ color: FIRELIGHT, tint: FIRE_TINT, power, radius, life, glow });

const { FIRE, SMOKE, PALE, DUST, SOIL, WATER, STONE, PLASMA } = PUFF;

const flash = (r0, r1, rays, len, life = 0.05) => ({ r: [r0, r1], life, rays, len, width: 9, color: CREAM, edge: HOT });
const sparks = (n, speed = [300, 520], life = [0.26, 0.48], extra) => ({ n, speed, up: [60, 280], len: [14, 22], wide: 4, life, delay: 0.03, color: HOT, edge: RED, ...extra });
const shock = (from, to, life = 0.24, alpha = 0.6) => ({ r: [from, to], life, alpha, color: SHOCK, edge: ORANGE });
const cap = (n, r, life, extra) => ({ look: SMOKE, tag: 'cap', n, r, speed: [16, 60], rise: [80, 150], drag: 1.1, life, delay: 0.14, stagger: 0.14, off: [4, 26], y: [22, 46], wind: [14, -10], ...extra });
const skirt = (n, r, speed = 240, extra) => ({ look: DUST, tag: 'skirt', n, r, speed: [speed * 0.85, speed * 1.1], rise: [6, 26], drag: 6, life: [0.36, 0.5], y: 4, ...extra });

export const RECIPES = {
  // ---------- vehicles and guns ----------
  tank: {
    size: 84, crater: 92,
    flash: flash(24, 38, 7, [30, 64]),
    balls: [
      { look: FIRE, n: 3, r: [15, 31], speed: [10, 50], rise: [90, 150], drag: 3.5, life: [0.46, 0.64], y: 16 },
      { look: FIRE, n: 9, r: [9, 25], speed: [230, 440], rise: [40, 130], drag: 7.5, life: [0.34, 0.56], stagger: 0.04, y: 13 },
      skirt(8, [4, 12], 300),
      { look: FIRE, n: 4, r: [7, 18], speed: [40, 100], rise: [60, 110], drag: 5, life: [0.36, 0.5], delay: 0.11, cluster: 34, y: 14 },
      cap(7, [10, 24], [0.55, 0.85], { off: [6, 32] }),
    ],
    chips: [
      { n: 6, size: [7, 11], speed: [70, 190], up: [200, 340], colors: PLATE, heat: 1 },
      { n: 5, size: [3, 5], thick: 0.7, speed: [90, 260], up: [140, 320], colors: STEEL, heat: 1 },
      { n: 2, size: [10, 13], thick: 0.3, wide: 0.55, speed: [70, 130], up: [180, 260], colors: RUBBER, heat: 0.4 },
    ],
    sparks: [sparks(14)],
    rings: [shock(34, 113)],
    light: light(2.5, 270, 0.35),
  },
  gun: { // a jet straight up out of the mounting
    size: 84, crater: 70,
    flash: flash(20, 32, 6, [26, 52]),
    balls: [
      { look: FIRE, n: 6, r: [9, 21], speed: [10, 46], rise: [130, 210], drag: 2.4, life: [0.36, 0.52], stagger: 0.09, y: 14, stretch: 1.4 },
      { look: FIRE, n: 4, r: [8, 18], speed: [90, 130], rise: [20, 40], drag: 5, life: [0.3, 0.4], y: 10 },
      { look: STONE, tag: 'skirt', n: 6, r: [5, 14], speed: [170, 220], rise: [8, 20], drag: 6, life: [0.4, 0.5], y: 4 },
      cap(5, [12, 27], [0.68, 0.88], { rise: [100, 135], y: [40, 60] }),
    ],
    chips: [
      { n: 7, size: [5, 9], thick: 0.7, speed: [80, 190], up: [180, 330], colors: CONCRETE },
      { n: 5, size: [5, 9], speed: [60, 170], up: [200, 340], colors: PLATE, heat: 1 },
    ],
    sparks: [sparks(12)],
    rings: [shock(28, 96)],
    light: light(2.2, 240, 0.33),
  },
  dome: { // fire shoots out of every gun port first, then the roof goes (see deaths.js)
    size: 84, crater: 96,
    flash: flash(18, 26, 0, [20, 30]),
    balls: [
      { look: FIRE, n: 3, r: [14, 32], speed: [0, 20], rise: [90, 150], drag: 2.5, life: [0.44, 0.56], delay: 0.18, y: 18 },
      { look: FIRE, n: 6, r: [9, 22], speed: [110, 170], rise: [30, 60], drag: 5, life: [0.34, 0.46], delay: 0.18, y: 12 },
      skirt(8, [5, 14], 240, { delay: 0.18 }),
      cap(6, [14, 31], [0.7, 0.9], { delay: 0.32 }),
    ],
    chips: [
      { n: 1, size: 24, thick: 0.34, wide: 1, speed: [16, 40], up: 330, colors: CRIMSON, heat: 0.7, delay: 0.18, life: 2.4 },
      { n: 8, size: [6, 10], speed: [80, 200], up: [180, 340], colors: PLATE, heat: 1, delay: 0.18 },
    ],
    sparks: [sparks(14, [300, 520], [0.26, 0.48], { delay: 0.18 })],
    rings: [{ ...shock(30, 108), delay: 0.18 }],
    light: light(2.4, 260, 0.45),
  },
  sniperTower: { // it folds up instead of blowing up
    size: 60, scorch: 44,
    balls: [
      { look: DUST, n: 8, r: [6, 17], speed: [70, 130], rise: [10, 30], drag: 4, life: [0.45, 0.62], delay: 0.23, y: 4 },
      { look: FIRE, n: 2, r: [6, 13], speed: [0, 20], rise: [50, 80], drag: 2, life: [0.3, 0.4], y: 46 },
    ],
    chips: [
      { n: 5, size: [11, 17], thick: 0.16, wide: 0.24, speed: [40, 110], up: [60, 200], colors: WOOD, y: [30, 60] },
      { n: 5, size: [6, 10], thick: 0.16, wide: 0.3, speed: [70, 150], up: [120, 220], colors: WOOD, delay: 0.23 },
    ],
    sparks: [sparks(5)],
  },
  jeep: { // the player's own vehicle
    size: 88, crater: 88,
    flash: flash(26, 42, 8, [34, 70]),
    balls: [
      { look: FIRE, n: 4, r: [16, 34], speed: [0, 30], rise: [70, 110], drag: 3, life: [0.5, 0.64], y: 14 },
      { look: FIRE, n: 8, r: [11, 25], speed: [130, 200], rise: [36, 70], drag: 5, life: [0.38, 0.52], stagger: 0.05, y: 12 },
      skirt(8, [5, 14]),
    ],
    chips: [
      { n: 9, size: [6, 11], speed: [70, 200], up: [200, 360], colors: OLIVE, heat: 1 },
      { n: 2, size: [11, 11], thick: 0.4, wide: 1, speed: [90, 150], up: [220, 300], colors: RUBBER },
    ],
    sparks: [sparks(18)],
    rings: [shock(34, 118)],
    light: light(2.8, 290, 0.4),
  },

  // ---------- soldiers ----------
  soldier: {
    size: 24,
    balls: [
      { look: FIRE, n: 3, r: [4, 9], speed: [30, 60], rise: [20, 50], drag: 4, life: 0.17, y: 18 },
      { look: DUST, n: 3, r: [4, 9], speed: [40, 80], rise: [14, 26], drag: 5, life: [0.3, 0.4], y: 3, cone: 1.8 },
    ],
    chips: [
      { n: 1, size: 7, thick: 0.75, wide: 0.9, speed: [40, 90], up: 230, colors: CRIMSON, y: 34, cone: 1 },
      { n: 1, size: 12, thick: 0.22, wide: 0.24, speed: [60, 120], up: 190, colors: STEEL, y: 22, cone: 1.6 },
      { n: 2, size: 4, thick: 0.6, speed: [50, 120], up: [120, 200], colors: BRASS, y: 16, cone: 2 },
    ],
    sparks: [sparks(5, [160, 300], [0.14, 0.24], { len: [9, 14], wide: 3, cone: 1.5 })],
  },
  crushed: { // under the wheels: dust and kit, no fire
    size: 24,
    balls: [{ look: DUST, n: 5, r: [5, 13], speed: [70, 120], rise: [20, 40], drag: 5, life: [0.34, 0.46], y: 4, cone: 2.4 }],
    chips: [
      { n: 1, size: 7, thick: 0.75, wide: 0.9, speed: [90, 170], up: 270, colors: CRIMSON, y: 28, cone: 0.9 },
      { n: 3, size: [4, 11], thick: 0.3, wide: 0.35, speed: [80, 180], up: [150, 260], colors: STEEL, y: 18, cone: 1.6 },
    ],
    sparks: [sparks(4, [160, 280], [0.14, 0.22], { len: [9, 14], wide: 3, cone: 1.2 })],
  },
  shocked: { // plasma: gone in cyan ash
    size: 24,
    balls: [{ look: PLASMA, n: 7, r: [3, 8], speed: [14, 44], rise: [30, 90], drag: 2, life: [0.26, 0.42], y: [8, 32], stagger: 0.08 }],
    sparks: [{ n: 5, speed: [140, 260], up: [60, 160], len: [9, 14], wide: 3, life: [0.14, 0.24], color: CYAN, edge: CYAN_DEEP }],
  },

  // ---------- props and buildings ----------
  boulder: { // the cracked rock over a chest: stone everywhere, gold light from inside
    size: 70, crater: 70,
    flash: flash(18, 34, 7, [30, 60]),
    balls: [
      { look: STONE, n: 9, r: [8, 20], speed: [80, 150], rise: [40, 120], drag: 4.5, life: [0.45, 0.65], y: 14 },
      skirt(8, [7, 18], 260, { look: STONE }),
    ],
    chips: [
      { n: 7, size: [9, 17], thick: 0.8, speed: [110, 240], up: [220, 380], colors: CONCRETE, y: 16, life: 1.8 },
      { n: 5, size: [4, 8], thick: 0.8, speed: [160, 300], up: [160, 340], colors: CONCRETE, y: 12 },
    ],
    sparks: [sparks(9)],
    rings: [shock(24, 92, 0.24, 0.6)],
    light: { color: [1, 0.72, 0.2], tint: AMBER, power: 1.8, radius: 200, life: 0.35, glow: 0.4 },
  },
  wood: {
    size: 26,
    balls: [{ look: DUST, n: 4, r: [5, 13], speed: [50, 90], rise: [16, 34], drag: 5, life: [0.36, 0.48], y: 6 }],
    chips: [{ n: 9, size: [7, 15], thick: 0.16, wide: 0.26, speed: [70, 190], up: [130, 280], colors: WOOD, y: 12, cone: 3.6 }],
  },
  barrel: {
    size: 100, crater: 120,
    flash: flash(24, 40, 8, [30, 70]),
    balls: [
      { look: FIRE, n: 4, r: [14, 36], speed: [6, 34], rise: [110, 160], drag: 2.4, life: [0.46, 0.62], y: 14 },
      { look: FIRE, n: 7, r: [11, 27], speed: [130, 200], rise: [30, 80], drag: 5, life: [0.36, 0.5], stagger: 0.04, y: 12 },
      { look: SOIL, tag: 'skirt', n: 6, r: [5, 13], speed: [210, 260], rise: [10, 40], drag: 6, life: [0.4, 0.5], y: 4 },
      cap(6, [17, 38], [0.74, 0.9], { delay: 0.17, rise: [110, 140], y: [44, 66], off: [6, 20] }), // a mushroom
    ],
    chips: [
      { n: 1, size: 15, thick: 0.12, wide: 1, speed: [10, 40], up: 400, colors: STEEL, heat: 1, life: 2.6 },
      { n: 5, size: [8, 13], thick: 0.14, speed: [90, 210], up: [180, 300], colors: CRIMSON, heat: 1 },
    ],
    sparks: [sparks(14)],
    rings: [shock(26, 88, 0.2, 0.75), { ...shock(88, 88, 0.12, 0.5), delay: 0.2 }],
    light: light(2.2, 260, 0.36),
  },
  ammo: { // one push, then it keeps cracking (see deaths.js)
    size: 80, crater: 78,
    flash: flash(20, 32, 6, [26, 54]),
    balls: [
      { look: FIRE, n: 6, r: [10, 25], speed: [70, 150], rise: [40, 90], drag: 4.5, life: [0.34, 0.5], y: 12 },
      { look: PALE, tag: 'skirt', n: 5, r: [7, 18], speed: [60, 120], rise: [30, 60], drag: 3, life: [0.5, 0.68], delay: 0.08, y: 12 },
    ],
    chips: [
      { n: 6, size: [6, 12], thick: 0.18, wide: 0.4, speed: [80, 200], up: [160, 300], colors: WOOD },
      { n: 8, size: [4, 6], thick: 0.4, wide: 0.4, speed: [60, 210], up: [180, 340], colors: BRASS },
    ],
    sparks: [sparks(8)],
    rings: [shock(24, 88, 0.22, 0.6)],
    light: light(2, 230, 0.34),
  },
  power: {
    size: 90, crater: 84,
    flash: { ...flash(22, 34, 7, [30, 60]), edge: CYAN },
    balls: [
      { look: PLASMA, n: 4, r: [8, 20], speed: [40, 90], rise: [50, 90], drag: 4, life: [0.3, 0.42], y: 22 },
      { look: FIRE, n: 6, r: [10, 25], speed: [50, 120], rise: [50, 90], drag: 4, life: [0.38, 0.52], delay: 0.13, y: 18 },
      cap(6, [14, 32], [0.75, 0.9], { delay: 0.2 }),
    ],
    chips: [{ n: 9, size: [5, 11], speed: [80, 200], up: [180, 340], colors: STEEL, heat: 0.6, y: 26 }],
    sparks: [{ n: 14, speed: [280, 480], up: [80, 300], len: [14, 22], wide: 4, life: [0.26, 0.5], color: ICE, edge: CYAN_DEEP }],
    rings: [{ r: [30, 120], life: 0.28, alpha: 0.7, color: CYAN, edge: CYAN_DEEP }],
    light: { color: [0.3, 0.9, 1], tint: CYAN, power: 2.4, radius: 270, life: 0.4, glow: 0.4 },
  },
  bunker: { // the door flies out to the south; nobody inside may get hurt, so no fire
    size: 60,
    balls: [{ look: STONE, n: 8, r: [6, 17], speed: [60, 120], rise: [14, 36], drag: 4, life: [0.45, 0.62], y: 5 }],
    chips: [
      { n: 1, size: 24, thick: 0.14, wide: 0.9, speed: 150, up: 150, colors: STEEL, y: 18, cone: 0.3, life: 2.6 },
      { n: 6, size: [4, 8], thick: 0.7, speed: [70, 160], up: [120, 240], colors: CONCRETE, y: 26 },
    ],
    sparks: [sparks(6, [200, 340], [0.2, 0.3])],
  },
  warehouse: {
    size: 130, crater: 130,
    flash: flash(34, 52, 9, [44, 90]),
    balls: [
      { look: FIRE, n: 5, r: [18, 40], speed: [10, 40], rise: [100, 160], drag: 2.4, life: [0.5, 0.66], y: 26 },
      { look: FIRE, n: 9, r: [13, 29], speed: [140, 220], rise: [30, 70], drag: 5, life: [0.4, 0.54], stagger: 0.06, y: 16 },
      skirt(8, [6, 17], 280),
      cap(8, [18, 40], [0.78, 0.9], { off: [4, 30] }),
    ],
    chips: [
      { n: 4, size: [20, 25], thick: 0.1, wide: 0.7, speed: [60, 150], up: [240, 330], colors: STEEL, heat: 0.8, y: 44, life: 2.4 },
      { n: 10, size: [6, 13], thick: 0.2, wide: 0.4, speed: [90, 230], up: [180, 340], colors: WOOD },
    ],
    sparks: [sparks(16)],
    rings: [shock(40, 150, 0.28)],
    light: light(3, 330, 0.42),
  },
  pop: { // a smaller charge going off next to a big one
    size: 40,
    flash: flash(10, 17, 4, [14, 28]),
    balls: [{ look: FIRE, n: 4, r: [7, 17], speed: [40, 90], rise: [30, 70], drag: 4.5, life: [0.26, 0.38], y: 14 }],
    chips: [{ n: 3, size: [4, 7], speed: [70, 160], up: [140, 260], colors: STEEL, heat: 1 }],
    sparks: [sparks(5, [200, 360], [0.18, 0.3])],
    light: light(1.1, 130, 0.22, 0.25),
  },

  // ---------- the player's weapons ----------
  rocket: {
    size: 75, crater: 60,
    flash: flash(20, 32, 6, [26, 54]),
    balls: [
      { look: FIRE, n: 3, r: [13, 29], speed: [0, 20], rise: [40, 80], drag: 3.5, life: [0.36, 0.48], y: 14, push: 70, stretch: 1.4 },
      { look: FIRE, n: 5, r: [10, 23], speed: [110, 170], rise: [30, 60], drag: 5, life: [0.32, 0.44], y: 12, push: 60 },
      { look: SOIL, tag: 'skirt', n: 5, r: [5, 12], speed: [190, 240], rise: [10, 50], drag: 6, life: [0.36, 0.46], y: 4 },
      cap(4, [12, 26], [0.62, 0.82]),
    ],
    chips: [{ n: 6, size: [4, 7], thick: 0.7, speed: [80, 190], up: [160, 300], colors: EARTH }],
    sparks: [sparks(12)],
    rings: [shock(28, 90)],
    light: light(2, 230, 0.32),
  },
  shell: { // cannon: sharp, flat and quick; the ring ends where the splash ends
    size: 50, crater: 34,
    flash: flash(14, 23, 5, [18, 36]),
    balls: [
      { look: FIRE, n: 6, r: [7, 18], speed: [70, 130], rise: [24, 60], drag: 5, life: [0.26, 0.36], y: 12, push: 40 },
      { look: SOIL, tag: 'skirt', n: 4, r: [4, 10], speed: [150, 190], rise: [10, 40], drag: 6, life: [0.3, 0.4], y: 4 },
    ],
    chips: [{ n: 5, size: [3, 6], thick: 0.7, speed: [80, 180], up: [130, 250], colors: EARTH }],
    sparks: [sparks(7, [240, 420], [0.18, 0.32])],
    rings: [shock(14, 50, 0.18, 0.6)],
    light: light(1.4, 160, 0.26),
  },
  swarm: { // many small ones: no smoke, no crater
    size: 36, scorch: 30,
    flash: flash(9, 15, 4, [12, 26], 0.04),
    balls: [{ look: FIRE, n: 4, r: [6, 15], speed: [40, 90], rise: [24, 60], drag: 5, life: [0.2, 0.3], y: 12 }],
    sparks: [{ n: 7, speed: [220, 380], up: [60, 220], len: [10, 16], wide: 3, life: [0.16, 0.28], color: AMBER, edge: RED }],
    light: light(0.9, 120, 0.2, 0.25),
  },
  napalm: { // a wave of fire that stays low; the burning ground is fires.js
    size: 70, scorch: 104,
    flash: flash(18, 28, 5, [22, 44]),
    balls: [
      { look: FIRE, n: 10, r: [8, 21], speed: [230, 290], rise: [8, 26], drag: 5.5, life: [0.42, 0.6], y: 8 },
      { look: FIRE, n: 4, r: [10, 24], speed: [40, 90], rise: [30, 60], drag: 4, life: [0.4, 0.55], y: 10 },
      cap(3, [12, 26], [0.6, 0.8]),
    ],
    sparks: [sparks(10, [240, 400], [0.24, 0.4], { up: [40, 160] })],
    rings: [shock(22, 80, 0.26, 0.5)],
    light: light(2, 230, 0.45),
  },
  torpedo: { // each thing it goes through: a cyan-white crack, no fireball
    size: 42,
    flash: { r: [12, 20], life: 0.05, rays: 4, len: [20, 40], width: 6, color: ICE, edge: CYAN },
    balls: [{ look: PLASMA, n: 3, r: [5, 13], speed: [30, 80], rise: [20, 50], drag: 5, life: [0.18, 0.28], y: 16, push: 90 }],
    sparks: [{ n: 6, speed: [260, 420], up: [30, 160], len: [14, 22], wide: 4, life: [0.18, 0.3], color: ICE, edge: CYAN_DEEP, cone: 2 }],
    rings: [{ r: [10, 44], life: 0.18, alpha: 0.7, color: CYAN, edge: CYAN_DEEP }],
    light: { color: [0.3, 0.9, 1], tint: CYAN, power: 1.2, radius: 130, life: 0.25, glow: 0.3 },
  },
  torpedoEnd: {
    size: 90, crater: 70,
    flash: { r: [24, 40], life: 0.066, rays: 8, len: [34, 70], width: 9, color: ICE, edge: CYAN },
    balls: [
      { look: PLASMA, n: 6, r: [10, 25], speed: [90, 160], rise: [30, 70], drag: 5, life: [0.3, 0.4], y: 14 },
      { look: FIRE, n: 6, r: [11, 26], speed: [30, 110], rise: [50, 90], drag: 4, life: [0.4, 0.55], delay: 0.07, y: 14 },
      skirt(6, [5, 14]),
      cap(4, [13, 28], [0.65, 0.85]),
    ],
    sparks: [{ n: 14, speed: [300, 500], up: [60, 260], len: [16, 24], wide: 4, life: [0.26, 0.45], color: ICE, edge: CYAN_DEEP }],
    rings: [{ r: [30, 110], life: 0.24, alpha: 0.75, color: CYAN, edge: CYAN_DEEP }, { ...shock(20, 84, 0.26, 0.6), delay: 0.07 }],
    light: { color: [0.4, 0.85, 1], tint: CYAN, power: 2.4, radius: 260, life: 0.36, glow: 0.4 },
  },
  airstrike: {
    size: 106, crater: 116,
    flash: flash(30, 46, 8, [38, 80]),
    balls: [
      { look: FIRE, n: 4, r: [15, 34], speed: [6, 30], rise: [90, 140], drag: 2.6, life: [0.46, 0.6], y: 14 },
      { look: FIRE, n: 6, r: [11, 26], speed: [130, 200], rise: [30, 70], drag: 5, life: [0.36, 0.48], y: 12, stretch: 1.3 },
      { look: SOIL, n: 5, r: [6, 14], speed: [90, 160], rise: [260, 380], drag: 0, grav: 700, life: [0.6, 0.75], y: 4 },
      cap(5, [16, 35], [0.72, 0.9]),
    ],
    chips: [{ n: 5, size: [6, 10], thick: 0.7, speed: [90, 220], up: [220, 380], colors: EARTH }],
    sparks: [sparks(12)],
    rings: [shock(28, 76, 0.2, 0.75)],
    light: light(2.6, 280, 0.34),
  },

  // ---------- the enemy's ----------
  artillery: { // a fountain of earth: hostile, but it cannot be mistaken for a kill
    size: 56, crater: 62,
    flash: flash(12, 20, 5, [16, 34]),
    balls: [
      { look: FIRE, n: 3, r: [6, 14], speed: [20, 60], rise: [40, 80], drag: 4, life: [0.18, 0.26], y: 8 },
      { look: SOIL, n: 5, r: [5, 12], speed: [16, 50], rise: [330, 430], drag: 0, grav: 720, life: [0.62, 0.78], y: 4 },
      { look: SOIL, n: 6, r: [4, 10], speed: [80, 130], rise: [200, 300], drag: 0, grav: 720, life: [0.5, 0.64], y: 4 },
      skirt(6, [5, 13], 190),
    ],
    chips: [{ n: 6, size: [4, 8], thick: 0.7, speed: [60, 160], up: [220, 380], colors: EARTH }],
    sparks: [sparks(5, [200, 340], [0.16, 0.26])],
    rings: [shock(14, 42, 0.18, 0.6)],
    light: light(1.5, 170, 0.26),
  },
  missile: { // shot down in the air
    size: 40,
    flash: flash(10, 17, 5, [16, 32]),
    balls: [
      { look: FIRE, n: 4, r: [6, 16], speed: [50, 100], rise: [10, 50], drag: 5, life: [0.24, 0.34], y: 18 },
      { look: SMOKE, tag: 'cap', n: 2, r: [8, 17], speed: [10, 24], rise: [50, 80], drag: 1, life: [0.45, 0.6], delay: 0.1, y: 22 },
    ],
    chips: [{ n: 4, size: [4, 7], speed: [80, 180], up: [120, 240], colors: PLATE, heat: 1 }],
    sparks: [sparks(7, [220, 380], [0.18, 0.3])],
    light: light(1.2, 140, 0.24, 0.3),
  },

  bike: { // a raider: fuel and wheels, over quickly
    size: 60, scorch: 58,
    flash: flash(16, 27, 6, [24, 50]),
    balls: [
      { look: FIRE, n: 6, r: [8, 21], speed: [50, 130], rise: [50, 120], drag: 4.5, life: [0.32, 0.46], y: 12 },
      skirt(5, [5, 13], 200),
      cap(2, [9, 20], [0.5, 0.7]),
    ],
    chips: [
      { n: 4, size: [5, 9], speed: [90, 210], up: [180, 320], colors: CRIMSON, heat: 1, y: 12 },
      { n: 3, size: [9, 11], thick: 0.35, speed: [120, 230], up: [200, 330], colors: RUBBER, heat: 0.4, y: 8, life: 1.6 },
    ],
    sparks: [sparks(9)],
    rings: [shock(18, 58, 0.2, 0.5)],
    light: light(1.7, 190, 0.3),
  },
  slam: { // tons of steel landing: only earth and air, the ring stops where it hurts
    size: 138, crater: 118,
    balls: [
      { look: SOIL, n: 9, r: [7, 17], speed: [60, 130], rise: [260, 380], drag: 0, grav: 720, life: [0.6, 0.85], y: 4, off: [34, 60] },
      skirt(13, [9, 25], 400, { off: 56 }),
    ],
    chips: [{ n: 9, size: [5, 11], thick: 0.7, speed: [120, 260], up: [240, 420], colors: EARTH, off: 50 }],
    rings: [{ ...shock(40, 138, 0.26, 0.9), edge: RED }, { ...shock(30, 118, 0.3, 0.5), delay: 0.07 }],
    light: { color: [1, 0.8, 0.6], tint: SHOCK, power: 1.1, radius: 240, life: 0.2, glow: 0 },
  },
  bolt: { // lightning of the storm twin where it strikes
    size: 48, scorch: 54,
    flash: { r: [15, 26], life: 0.06, rays: 7, len: [26, 56], width: 7, color: ICE, edge: VOLT },
    balls: [skirt(4, [4, 10], 170)],
    sparks: [{ n: 9, speed: [180, 360], up: [80, 300], len: [13, 20], wide: 4, life: [0.2, 0.36], color: ICE, edge: VOLT, grav: 420 }],
    rings: [{ r: [10, 39], life: 0.2, alpha: 0.9, color: VOLT, edge: VOLT_DEEP }],
    light: { color: [0.52, 0.3, 1], tint: VOLT, power: 1.8, radius: 190, life: 0.2, glow: 0.4 },
  },

  // ---------- bosses ----------
  hullPop: {
    size: 64,
    flash: flash(16, 26, 5, [22, 46]),
    balls: [
      { look: FIRE, n: 6, r: [8, 20], speed: [50, 120], rise: [50, 110], drag: 4, life: [0.34, 0.48], y: 30 },
      { look: SMOKE, tag: 'cap', n: 3, r: [11, 26], speed: [10, 30], rise: [80, 110], drag: 0.6, life: [0.6, 0.8], delay: 0.12, y: 42, wind: [14, -10] },
    ],
    chips: [{ n: 4, size: [6, 11], speed: [90, 210], up: [180, 320], colors: PLATE, heat: 1, y: 34 }],
    sparks: [sparks(9)],
    light: light(1.4, 200, 0.3),
  },
  bossBreak: { // the killing blow: covers the change to the burnt hull, so it starts above the hull
    size: 160,
    flash: flash(50, 78, 10, [80, 150], 0.066),
    balls: [
      { look: FIRE, n: 6, r: [20, 42], speed: [40, 110], rise: [60, 130], drag: 3, life: [0.5, 0.68], y: [52, 70], off: [8, 34] },
      { look: FIRE, n: 10, r: [13, 31], speed: [230, 400], rise: [30, 100], drag: 5.5, life: [0.42, 0.6], stagger: 0.06, y: [20, 46], off: [34, 58] },
      skirt(8, [8, 20], 380, { off: 50 }),
    ],
    chips: [{ n: 14, size: [7, 14], speed: [110, 300], up: [200, 420], colors: PLATE, heat: 1, y: 40, life: 2.4 }],
    sparks: [sparks(22, [360, 620], [0.34, 0.6], { len: [20, 32], wide: 5, y: 50 })],
    rings: [shock(60, 210, 0.32, 0.7)],
    light: light(4, 420, 0.5),
  },
  twinEnd: { // the first of the twins: a big one, but the fight goes on
    size: 170, crater: 130,
    flash: flash(50, 80, 11, [90, 170], 0.066),
    balls: [
      { look: FIRE, n: 7, r: [17, 42], speed: [30, 110], rise: [90, 190], drag: 2.8, life: [0.55, 0.8], y: [30, 52], off: [4, 26] },
      { look: FIRE, n: 9, r: [11, 29], speed: [230, 400], rise: [30, 100], drag: 5, life: [0.42, 0.62], stagger: 0.05, y: [14, 36], off: [28, 46] },
      skirt(9, [8, 21], 370, { off: 44 }),
      cap(6, [15, 40], [0.9, 1.5]),
    ],
    chips: [{ n: 11, size: [7, 14], speed: [110, 280], up: [220, 420], colors: PLATE, heat: 1, y: 30, life: 2.4 }],
    sparks: [sparks(18, [340, 600], [0.32, 0.56], { len: [18, 32], wide: 5, y: 36 })],
    rings: [shock(50, 200, 0.32, 0.7)],
    light: light(3.6, 400, 0.5),
  },
  bossEnd: { // everything it carried goes up at once
    size: 240, crater: 200,
    flash: flash(74, 116, 14, [120, 230], 0.083),
    balls: [
      { look: FIRE, n: 9, r: [24, 60], speed: [40, 140], rise: [110, 230], drag: 2.6, life: [0.7, 1.0], y: [48, 76], off: [6, 40] },
      { look: FIRE, n: 15, r: [15, 42], speed: [340, 580], rise: [30, 120], drag: 5, life: [0.55, 0.85], stagger: 0.07, y: [16, 44], off: [40, 64] },
      { look: SOIL, n: 9, r: [10, 26], speed: [400, 560], rise: [20, 110], drag: 5, life: [0.55, 0.75], y: 6, off: 60 },
      { look: SMOKE, n: 13, r: [18, 52], speed: [20, 90], rise: [90, 210], drag: 0.7, life: [1.3, 2.1], delay: 0.3, stagger: 0.8, y: [44, 90], off: [4, 56], wind: [16, -14] }, // the column
    ],
    chips: [
      { n: 16, size: [8, 17], speed: [120, 330], up: [260, 480], colors: PLATE, heat: 1, y: 40, life: 3 },
      { n: 4, size: [14, 18], thick: 0.3, wide: 0.55, speed: [100, 200], up: [240, 340], colors: RUBBER, heat: 0.5, y: 30, life: 3 },
    ],
    sparks: [sparks(30, [420, 780], [0.4, 0.7], { len: [22, 40], wide: 6, y: 50 })],
    rings: [shock(70, 300, 0.38, 0.8), { ...shock(60, 260, 0.38, 0.5), delay: 0.12 }],
    light: light(6, 520, 0.7),
  },

  // ---------- on water ----------
  water: {
    size: 84,
    flash: { r: [14, 24], life: 0.04, rays: 0, color: FOAM, edge: SEA },
    balls: [
      { look: FIRE, n: 3, r: [7, 16], speed: [20, 50], rise: [40, 80], drag: 4, life: [0.18, 0.26], y: 2 },
      { look: WATER, n: 6, r: [6, 16], speed: [10, 40], rise: [290, 380], drag: 0, grav: 620, life: [0.64, 0.8], y: -8 },
      { look: WATER, n: 6, r: [5, 12], speed: [80, 130], rise: [160, 240], drag: 0, grav: 620, life: [0.5, 0.62], y: -8 },
    ],
    sparks: [{ n: 12, speed: [90, 220], up: [200, 360], len: [8, 13], wide: 4, life: [0.4, 0.6], color: FOAM, edge: SEA, grav: 620, y: 0 }],
    rings: [
      { r: [20, 90], life: 0.7, alpha: 0.9, color: FOAM, edge: SEA, ripple: true },
      { r: [14, 70], life: 0.7, alpha: 0.7, color: FOAM, edge: SEA, ripple: true, delay: 0.14 },
    ],
    light: { color: [0.7, 0.9, 1], tint: SEA, power: 1.2, radius: 180, life: 0.25, glow: 0 },
  },
  planks: { // extra for blasts on a bridge
    size: 60,
    chips: [{ n: 6, size: [10, 18], thick: 0.16, wide: 0.28, speed: [80, 190], up: [180, 320], colors: WOOD }],
  },
  slabs: { // extra for blasts on a road or on concrete
    size: 60,
    chips: [{ n: 4, size: [6, 10], thick: 0.4, wide: 0.8, speed: [70, 160], up: [150, 260], colors: TILE }],
  },
};
