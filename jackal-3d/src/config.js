// Shared constants of the 3D view. World space uses sim units 1:1: X = sim x, Z = sim y, Y = height.

const query = new URLSearchParams(globalThis.location?.search ?? '');

export const CAMERA = {
  pitch: Number(query.get('pitch')) || 56, // degrees below the horizon; steep and narrow keeps the near-flat look of the 2D game
  viewWidth: 560, // ground units across the screen at the look target (2D shows 540)
  halfFovX: 6.8, // degrees, horizontal half angle, so tall phones see further instead of narrower
  bossWidth: 660, // boss fights pull back
  ahead: 0.15, // the jeep sits this share of the ground depth below the look target
  margin: 40, // how far past the map edge the frame may reach
  north: 330, // smallest z of the look target
};

// The sim is flat, so everything that can collide is drawn on one combat plane.
export const COMBAT_Y = 18; // bullets, muzzles and mouse aim
export const LOW_WALL_Y = 15; // thin blockers stay under the bullets that fly over them
export const MESA_Y = 34;
export const WATER_Y = -13;
export const BANK_Y = -26;
export const DRIVE_OVER_Y = 6; // tallest decoration allowed where the sim has no collider

export const SUN = [-0.5, 1, -0.42]; // from the upper left of the screen, so shadows fall to the lower right
export const LIGHT = {
  sun: 0xfff0d6, sunPower: 1.12,
  sky: 0xc8d6f4, skyPower: 0.42,
  bounce: 0xc08a52, bouncePower: 0.36,
};
export const INK = 0x17110f;

/** Draw order. Opaque things first (units, then puffs), then blended layers in this order. */
export const ORDER = {
  GROUND: -20, // terrain, before anything that stands on it
  UNITS: 0,
  HERO: 5, // the player's vehicle; writes stencil 1, which smoke and fire never cover
  PUFFS: 10, // opaque smoke and fire
  WATER: 0, // blended from here on
  DECALS: 1, // tracks, craters, contact shadows
  MARKERS: 2, // range ring, pads, beacons
  GLOW: 10, // additive and blended quads
  SHOTS: 14, // player shots
  HOSTILE: 15, // enemy shots, always above the player's
  WARNING: 16, // artillery rings, lock, danger lanes
  BARS: 20,
  TEXT: 30,
};

export const PAL = {
  sand: 0xdcae6b, sandDark: 0xb98a4c, road: 0xcdb596, roadEdge: 0x8f7657, grass: 0x7d9a41, grassDark: 0x56722f,
  rock: 0xc9a673, rockDark: 0x8a6a48, concrete: 0xa9aaa0, concreteDark: 0x6d7069, wood: 0x8a5a32, woodDark: 0x5b3a22,
  leaf: 0x3f8f3a, leafDark: 0x24602f, leafLight: 0x74b843, trunk: 0x7a5433,
  steel: 0x6a8199, steelDark: 0x384656, steelLight: 0x9db2c4, crimson: 0xb3202e, crimsonDark: 0x6d1220,
  brass: 0xe0a93b, black: 0x23262b, rubber: 0x2c2b2e, skin: 0xe2a878,
  olive: 0x6f9438, oliveDark: 0x456127, oliveLight: 0x9dc04f, cream: 0xf1e6c4, cyan: 0x46e6ff, white: 0xf5f3ea,
  char: 0x2d2826, charLight: 0x4d423b, ember: 0xff6a1f,
};

const touch = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
const flag = (name, fallback) => (query.has(name) ? query.get(name) !== '0' : fallback);

export const OPTIONS = {
  touch,
  lite: flag('lite', touch), // lighter model files for phones
  shadows: flag('shadow', true),
  outline: flag('outline', true),
  antialias: flag('aa', true),
  adaptive: flag('adaptive', true),
  lean: flag('lean', false), // start without the shadows of small things, see Game.thinShadows
  fixedScale: Number(query.get('scale')) || 0, // pins the render scale and turns adaptation off
  auto: flag('auto', false), // self-driving demo, used for captures and measurements
  god: flag('god', false),
  seed: Number(query.get('seed')) || 1,
  stats: flag('stats', false),
  stage: Number(query.get('stage')) || 0, // jumps straight into a stage
  hard: flag('hard', false),
  loadout: { ...pick({ vehicle: 'car', mainGun: 'gun', heavyWeapon: 'heavy' }), ...levels() }, // test a weapon: ?gun=plasma&heavy=napalm_mortar&car=thor&lv=5,4,3
};

/** ?lv=hull,gun,launcher: upgrade levels 1 to 5. */
function levels() {
  const list = (query.get('lv') ?? '').split(',').map(Number);
  return list.length === 3 && list.every(v => v >= 1 && v <= 5) ? { hullLv: list[0], gunLv: list[1], heavyLv: list[2] } : {};
}

/** { sim name: query name } to the ones the address bar really gives. */
function pick(names) {
  return Object.fromEntries(Object.entries(names).filter(([, q]) => query.has(q)).map(([name, q]) => [name, query.get(q)]));
}
