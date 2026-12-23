// Stage 6, CITADEL AIRBASE: cold blue steel. A dark runway with white markings runs between hangars
// and armoured fortress wings straight to the citadel, where amber light burns behind the slits.

import { MESA_Y } from '../../config.js';
import { rgb, shade } from '../bake.js';
import { line, mirrored } from './helpers.js';

const WHITE = 0xe9edf0;
const AMBER = 0xe0a040;
const [LEFT, RIGHT] = [740, 1180]; // edges of the runway
const HANGAR = { half: 146, z0: 6764, z1: 7430 };

const dashes = (x, z0, z1) => line('line', [x, z0], [x, z1], 170, -90).map(([n, px, pz, a]) => [n, px, pz, 84, { h: 9, angle: a, tint: WHITE, strength: 0.62 }]);
/** Piano keys at the end of a runway. */
const threshold = z => Array.from({ length: 10 }, (_, i) => ['line', LEFT + 40 + i * 40, z, 96, { h: 17, angle: 90, tint: WHITE, strength: 0.6 }]);
const edge = (x, z0, z1) => ['line', [[x, z0], [x, z1]], 5, 80, { tint: WHITE, strength: 0.5 }];
const taxi = points => ['line', points, 5, 60, { tint: AMBER, strength: 0.55 }];
const barrier = (x0, x1, z) => line('hazard', [x0, z], [x1, z], 64).map(([n, x]) => [n, x, z, 64, { h: 12, tint: AMBER, strength: 0.6 }]);

export const AIRBASE = {
  light: { sun: 0xfff2e2, sunPower: 1.08, sky: 0xb4caf0, skyPower: 0.54, bounce: 0x78808c, bouncePower: 0.36 },
  backdrop: 0x3f474f,
  south: 'wall',
  sign: '09',
  colors: {
    base: [0x444c54, 0x68727a], // runway
    earth: [0x3a4047, 0x5c656c],
    grass: [0x55604f, 0x808a70],
    paving: [0x65717a, 0x96a3aa], // apron plates
  },
  ground: {
    kinds: { paving: 'concrete', base: 'concrete' },
    roads: [
      [0, 5480, LEFT, 3500], [RIGHT, 5480, 1920 - RIGHT, 3500], [0, 1480, LEFT, 3990], [RIGHT, 1480, 1920 - RIGHT, 3990],
      { oval: [960, 5920, 150, 120] }, { oval: [960, 1820, 170, 130] }, [0, 200, 1920, 1240],
    ],
    grass: [{ oval: [560, 8000, 110, 160] }, { oval: [1420, 6620, 120, 70] }, { oval: [470, 6560, 110, 80] }, { oval: [660, 2300, 80, 160] }, { oval: [1420, 5080, 100, 140] }],
    bare: [{ oval: [960, 7000, 160, 300] }, { oval: [900, 4300, 150, 260] }, { oval: [1000, 2500, 160, 220] }],
    decay: 0.16,
    crack: 0.34,
    earthMix: 0.7,
    top: { paving: 1, grass: 0, tone: 0.62 },
  },
  rampart: {
    module: 74, courses: 2, block: 38, joint: 0x1f242a, inset: 2, crenel: 7, finish: { gloss: 0.3, metal: 0.25 },
    stones: [0x4b565f, 0x434d56, 0x55616a], foot: { h: 5, color: 0x333b43 }, cap: { h: 4.4, out: 1.6, color: 0x6c7982 },
    rib: { every: 2, w: 12, out: 2, color: 0x39424a }, slit: { every: 4, w: 26, h: 3, color: 0xf0a030, glow: 0.55 },
  },
  walls: {
    module: 64, courses: 1, block: 66, broken: 0.05, joint: 0x23282e, inset: 2, crenel: 1, finish: { gloss: 0.3, metal: 0.25 },
    stones: [0x55616a, 0x4d5861], foot: { h: 4, color: 0x353d45 }, cap: { h: 3.6, out: 1.2, color: 0x7a8890 },
    rib: { every: 2, w: 12, out: 2.4, color: 0x3d464e }, slit: { every: 2, w: 24, h: 2.6, color: 0xf0a030, glow: 0.5 },
  },
  small: {
    'grass.clump': { per: 46, on: 'grass', scale: [0.8, 1.3], tint: [0.7, 0.95] },
    pebbles: { per: 9, on: 'any', scale: [0.7, 1.1], tint: [0.55, 0.75] },
  },
  craters: { per: 1.6, strength: 0.75 },
  props: [
    // fortress wings on both sides of the runway
    ...mirrored([
      ...line('fort.block', [110, 3650], [540, 3650], 108), ...line('fort.block', [552, 2790], [552, 3570], 98, 90), ['fort.corner', 552, 3646, 0], ['fort.corner', 552, 2746, 0],
      ['antenna', 180, 3420, 0], ['antenna', 440, 2880, 0], ['generator', 300, 3480, 0], ['generator', 300, 3380, 0], ['container.c', 430, 3300, 90], ['container.c', 384, 3300, 90], ['container.b', 430, 3190, 90],
      ...line('solar', [90, 3000], [330, 3000], 70), ...line('solar', [90, 3080], [330, 3080], 70), ...line('solar', [90, 3160], [330, 3160], 70), ...line('pipe.straight', [480, 2820], [480, 3560], 64, 90),
      ['banner', 480, 3690, 0], ['banner', 250, 3690, 0],
      // long side terraces: power, fuel, radar
      ...line('solar', [60, 6080], [260, 6080], 66), ...line('solar', [60, 6160], [260, 6160], 66), ...line('solar', [60, 6240], [260, 6240], 66), ['antenna', 230, 5900, 0], ['generator', 150, 5780, 0], ['container.c', 120, 5640, 0],
      ...line('pipe.straight', [262, 5500], [262, 5840], 64, 90), ['fort.block', 200, 6400, 0], ['fort.corner', 250, 5380, 0], ['flag.viper', 280, 5560, 0], ['flag.viper', 280, 6300, 0],
      ...line('pipe.straight', [262, 4180], [262, 5120], 64, 90), ['generator', 140, 5060, 0], ['generator', 140, 4960, 0], ['barrels.idle', 200, 4860, 0], ['container.a', 130, 4720, 90], ['container.b', 172, 4720, 90],
      ['antenna', 200, 4560, 0], ...line('solar', [60, 4330], [220, 4330], 66), ...line('solar', [60, 4410], [220, 4410], 66), ['fort.block', 190, 4180, 0],
      // the citadel: outer towers
      ['fort.corner', 200, 168, 0], ['fort.block', 330, 176, 0], ['fort.block', 440, 176, 0], ['antenna', 390, 60, 0], ['flag.viper', 270, 200, 0], ['generator', 280, 70, 0],
      ...line('lamp', [20, 6560], [20, 8240], 420), ...line('lamp', [20, 1560], [20, 2660], 370),
    ]),
  ],
  marks: [
    ...dashes(960, 5560, 8240), ...dashes(960, 8400, 8900), ...dashes(960, 1500, 5400), ...threshold(8190), ...threshold(5560), ...threshold(5370), ...threshold(1560),
    ['sign', 960, 7900, 150, { tint: WHITE, strength: 0.62 }], ['sign', 960, 5160, 150, { tint: WHITE, strength: 0.6 }], ['sign', 560, 7700, 90, { tint: AMBER, strength: 0.5 }], ['sign', 1360, 7700, 90, { tint: AMBER, strength: 0.5 }],
    ...[7760, 7560, 4960, 4760].flatMap(z => [820, 1100].map(x => ['line', x, z, 110, { h: 24, angle: 90, tint: WHITE, strength: 0.5 }])),
    ...barrier(60, 380, 7520), ...barrier(1540, 1860, 7520), ...barrier(640, 1280, 1330),
    ['viper', 960, 860, 180, { tint: AMBER, strength: 0.45 }], ['ring', 960, 860, 350, { tint: AMBER, strength: 0.4 }], ['ring', 960, 860, 270, { tint: WHITE, strength: 0.35 }],
    ...[[500, 7600], [1420, 7560], [640, 6100], [1300, 5700], [460, 5120], [1460, 4460], [700, 3900], [1240, 2400], [420, 1900], [1540, 700], [420, 560]].map(([x, z], i) => ['oil', x, z, 74 + (i * 41) % 50]),
    ['scorch', 1090, 6800, 170], ['scorch', 840, 4260, 170], ['scorch', 1060, 2560, 160], ['scorch', 640, 1080, 150], ['cracks', 1260, 1100, 150], ['cracks', 700, 520, 150],
  ],
  trails: [
    edge(LEFT + 14, 5510, 8250), edge(RIGHT - 14, 5510, 8250), edge(LEFT + 14, 8330, 8920), edge(RIGHT - 14, 8330, 8920), edge(LEFT + 14, 1500, 5410), edge(RIGHT - 14, 1500, 5410),
    taxi([[216, 7540], [240, 7720], [420, 7840], [740, 7860]]), taxi([[1704, 7540], [1680, 7720], [1500, 7840], [1180, 7860]]),
    taxi([[520, 5560], [520, 6500], [600, 6640], [740, 6660]]), taxi([[1400, 5560], [1400, 6500], [1320, 6640], [1180, 6660]]),
    taxi([[500, 3780], [500, 5380]]), taxi([[1420, 3780], [1420, 5380]]), taxi([[660, 1540], [660, 3760]]), taxi([[1260, 1540], [1260, 3760]]),
    ['ruts', [[900, 8200], [930, 7400], [880, 6700], [980, 6000], [940, 5520]], 40, 44, { strength: 0.45 }], ['ruts', [[1010, 5360], [990, 4600], [1050, 3800], [960, 3000], [980, 1600]], 40, 44, { strength: 0.45 }],
  ],
  build({ bake, rng }) {
    lights(bake);
    for (const x of [216, 1704]) hangar(bake, x, rng);
    citadel(bake, rng);
  },
};

/** Low lamps along the runway: white-blue on the edges, amber where it ends. Flat enough to drive over. */
function lights(bake) {
  for (const x of [LEFT - 8, RIGHT + 8]) {
    for (let z = 1540; z < 8900; z += 120) {
      if (Math.abs(z - 5460) < 40 || Math.abs(z - 8300) < 40) continue;
      bake.begin(x, z, false).setFinish({ gloss: 0.3, metal: 0.4 }).box(x, 0, z, 11, 2, 11, rgb(0x2b3137), { taper: 0.8 });
      bake.setFinish({ glow: 0.45 }).box(x, 2, z, 5, 1.6, 5, rgb(z % 480 === 100 ? 0xffb347 : 0xcfe4f4), { taper: 0.7, base: 1 });
    }
  }
  bake.setFinish();
}

/** Vaulted steel roof over the whole block, with ribs, skylights and an amber gate in the south. */
function hangar(bake, cx, rng) {
  const { half, z0, z1 } = HANGAR;
  const RISE = 62;
  const FACETS = 8;
  const profile = Array.from({ length: FACETS + 1 }, (_, i) => {
    const a = Math.PI * (i / FACETS);
    return [cx - Math.cos(a) * half, MESA_Y + Math.sin(a) * RISE];
  });
  const bays = 9;
  const long = (z1 - z0) / bays;
  for (let k = 0; k < bays; k++) {
    const a = z0 + k * long;
    const b = a + long;
    for (let i = 0; i < FACETS; i++) {
      const [x0, y0] = profile[i];
      const [x1, y1] = profile[i + 1];
      const skylight = k % 2 === 1 && (i === 3 || i === 4);
      bake.begin((x0 + x1) / 2, (a + b) / 2).setFinish({ gloss: skylight ? 0.7 : 0.35, metal: skylight ? 0 : 0.35 });
      const color = skylight ? rgb(0x9fb9c6) : shade(rgb(0x5d6a74), rng.range(0.9, 1.08));
      bake.face([[x0, y0, b - 5], [x1, y1, b - 5], [x1, y1, a + 5], [x0, y0, a + 5]], color);
      const up = 3; // ribs stand a little higher
      bake.face([[x0, y0 + up, b + 5], [x1, y1 + up, b + 5], [x1, y1 + up, b - 5], [x0, y0 + up, b - 5]], rgb(0x7f8e98));
      bake.face([[x0, y0, b + 5], [x1, y1, b + 5], [x1, y1 + up, b + 5], [x0, y0 + up, b + 5]], rgb(0x39424a));
    }
  }
  bake.begin(cx, z1).setFinish({ gloss: 0.3, metal: 0.3 });
  const south = z1 + 5;
  for (let i = 0; i < FACETS; i++) { // gable
    const [x0, y0] = profile[i];
    const [x1, y1] = profile[i + 1];
    bake.face([[x0, MESA_Y, south], [x1, MESA_Y, south], [x1, y1, south], [x0, y0, south]], rgb(i % 2 ? 0x46515a : 0x4e5a63), [0.7, 0.7, 1, 1]);
  }
  bake.setFinish({ glow: 0.4 }).box(cx, MESA_Y, south + 1, 150, 26, 2, rgb(0xd98f34));
  bake.setFinish({ gloss: 0.3, metal: 0.3 });
  for (let i = -2; i <= 2; i++) bake.box(cx + i * 32, MESA_Y, south + 3, 5, 28, 3, rgb(0x2b3238));
  bake.box(cx, MESA_Y + 26, south + 3, 164, 5, 5, rgb(0x7f8e98)).setFinish();
}

/** Keep of the citadel: three armoured storeys with lit slits, buttresses and a beacon tower. */
function citadel(bake, rng) {
  const storeys = [{ w: 760, z: 176, h: 40, d: 150 }, { w: 560, z: 134, h: 40, d: 120 }, { w: 330, z: 92, h: 44, d: 90 }];
  let y = MESA_Y;
  for (const { w, z, h, d } of storeys) {
    const n = Math.round(w / 56);
    for (let i = 0; i < n; i++) {
      const x = 960 - w / 2 + ((i + 0.5) * w) / n;
      bake.begin(x, z - 30).setFinish({ gloss: 0.32, metal: 0.3 });
      bake.box(x, y, z - d / 2, w / n - 0.8, h - 5, d, shade(rgb(0x4a555f), rng.range(0.9, 1.08)), { base: 0.55 });
      bake.box(x, y + h - 5, z - d / 2 + 2, w / n - 0.5, 5, d + 4, shade(rgb(0x74828c), rng.range(0.94, 1.05)), { taper: 0.98 });
      if (i % 2) {
        bake.box(x, y, z + 3, 14, h + 4, 12, rgb(0x353e46), { taper: 0.86, base: 0.5 });
      } else {
        bake.box(x, y + 13, z + 1.4, 38, 9, 3, rgb(0x23292f));
        bake.setFinish({ glow: 0.6 }).box(x, y + 15.5, z + 2, 31, 4, 3, rgb(0xf0a030), { base: 1 });
      }
    }
    y += h;
  }
  bake.setFinish({ gloss: 0.35, metal: 0.35 });
  for (const x of [832, 1088]) bake.begin(x, 60).box(x, y, 50, 52, 46, 52, rgb(0x55616b), { taper: 0.9 }).box(x, y + 46, 50, 56, 6, 56, rgb(0x7d8b95), { taper: 0.94 });
  bake.begin(960, 40).box(960, y, 40, 90, 30, 60, rgb(0x4a555f), { taper: 0.92 });
  bake.setFinish({ glow: 0.7 }).box(960, y + 6, 71, 52, 12, 3, rgb(0xf0a030)).setFinish();
}
