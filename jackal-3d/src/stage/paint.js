// Marks that belong to the place: craters, ruts, oil, stencils, road lines, mosaics. They darken or
// brighten the ground under them (blend = 2 x source x ground), so sun, shadows and explosion light
// come for free. One draw call; quads are sorted from north to south and drawn as one range.

import * as THREE from 'three';
import { shared } from '../shade.js';
import { rgb } from './bake.js';
import { sampler, smooth } from './noisemap.js';

const CELL = 128;
const GRID = 4;
const SIZE = CELL * GRID;
const LIFT = 0.3;
const PAD = 190; // no mark reaches further than this from its middle
const CELLS = [
  'crater.a', 'crater.b', 'crater.c', 'scorch',
  'oil', 'viper', 'arrow', 'mosaic',
  'ruts', 'line', 'hazard', 'patch',
  'shade', 'cracks', 'sign', 'ring',
];

const TAU = Math.PI * 2;
const NEUTRAL = 0.5;

/**
 * An old version of the craters that shells make in the fight (src/fx/blast/decals.js): dark bowl,
 * darker middle, a thin lip that catches the sun in the lower right, flat rays of ash. Worn by wind,
 * so with less contrast than a fresh one.
 */
function crater(noise, seed) {
  const SHARDS = 13;
  const REACH = 1.5; // the cell is this much larger than the pit, for the ash
  const dice = (n, k) => noise((n + 0.5) / SHARDS + seed, 0.13 + k * 0.37 + seed);
  return (x, y, out) => {
    const r = Math.hypot(x, y) * REACH;
    const dx = x * REACH / (r || 1);
    const dy = y * REACH / (r || 1);
    const wobble = 1 + (noise(x * 0.24 + seed * 3, y * 0.24 + seed * 5) - 0.5) * 0.55;
    const d = r / wobble;
    const toSun = -0.77 * dx - 0.64 * dy;
    const pit = Math.hypot(x * REACH + 0.07, y * REACH + 0.06) / wobble;
    const turn = (Math.atan2(y, x) / TAU + 0.5) * SHARDS;
    const shard = Math.floor(turn) % SHARDS;
    const tip = 1.12 + 0.55 * smooth(0.35, 0.7, dice(shard, 0));
    const wide = 0.34 * (1 - (d - 0.8) / (tip - 0.8));
    const ash = smooth(0.05, -0.05, Math.abs(turn % 1 - 0.5) - wide) * smooth(REACH, REACH * 0.86, r);
    let k = 1 - 0.18 * ash;
    const lip = smooth(1.0, 0.94, d);
    k += ((toSun < 0 ? 1 + 0.30 * smooth(0.05, 0.4, -toSun) : 1 - 0.20 * smooth(0, 0.5, toSun)) - k) * lip;
    k += (0.62 - k) * smooth(0.82, 0.77, pit);
    k += (0.42 - k) * smooth(0.52, 0.47, pit + (noise(x * 0.5 + seed, y * 0.5) - 0.5) * 0.2);
    out[0] = NEUTRAL * k * 1.01;
    out[1] = NEUTRAL * k;
    out[2] = NEUTRAL * k * 0.97;
    out[3] = 1;
  };
}

const dark = (out, k, r = 1, g = 1, b = 1) => {
  out[0] = NEUTRAL * (1 - k) * r;
  out[1] = NEUTRAL * (1 - k) * g;
  out[2] = NEUTRAL * (1 - k) * b;
  out[3] = 1;
};
/** White paint, alpha = how much of it is left. The quad's tint gives the colour. */
const paint = (out, a) => {
  out[0] = out[1] = out[2] = 1;
  out[3] = a;
};

function painters() {
  const cloud = sampler(shared.uNoise.value, 0);
  const grain = sampler(shared.uNoise.value, 1);
  const wear = (x, y) => smooth(0.30, 0.46, cloud(x * 0.3 + 0.2, y * 0.3) * 0.5 + grain(x * 0.5, y * 0.5) * 0.5);
  const blob = (x, y, rough, seed) => smooth(1, 0.55, Math.hypot(x, y) + (cloud(x * 0.22 + seed, y * 0.22) - 0.5) * rough);
  return {
    'crater.a': crater(cloud, 0.13),
    'crater.b': crater(cloud, 0.47),
    'crater.c': crater(cloud, 0.81),
    scorch: (x, y, out) => {
      const rays = smooth(0.3, 0.8, cloud(x * 0.5 + 0.3, y * 0.5)) * 0.5;
      dark(out, blob(x, y, 0.7, 0.1) * (0.34 + rays * 0.6) * (0.7 + 0.6 * (grain(x, y) - 0.5)), 1, 0.96, 0.92);
    },
    oil: (x, y, out) => {
      const d = blob(x, y, 0.9, 0.6);
      dark(out, smooth(0.25, 0.36, d) * 0.34 + smooth(0.55, 0.66, d) * 0.12, 1.02, 1, 0.98);
    },
    mosaic: (x, y, out) => {
      const r = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      const ray = Math.abs(((a / TAU) * 12 + 100) % 1 - 0.5);
      let v = 0;
      if (r < 0.98) v = 0.62;
      if (r < 0.90) v = 0.30;
      if (r < 0.84) v = ray < 0.24 * (1.1 - r) + 0.06 ? 0.88 : 0.48;
      if (r < 0.36) v = 0.30;
      if (r < 0.30) v = 0.92;
      if (r < 0.14) v = 0.42;
      const tile = Math.min(((r * 26) % 1 + 1) % 1, ((a * r * 26) % 1 + 1) % 1) < 0.16 ? 0.72 : 1;
      out[0] = v * 1.05;
      out[1] = v * tile;
      out[2] = v * 0.86 * tile;
      out[3] = v ? wear(x + 3, y) * 0.95 : 0;
    },
    ruts: (x, y, out) => { // runs along x; two tracks with a tread
      const d = Math.abs(Math.abs(y) - 0.62) / 0.26;
      const tread = 0.65 + 0.35 * smooth(0.2, 0.5, Math.abs(((x * 8 + Math.abs(y) * 3 + 100) % 1) - 0.5) * 2);
      const edge = smooth(1, 0.72, d);
      const light = smooth(0.5, 1, d) * smooth(1.5, 1.05, d) * (y > 0 ? 1 : 0.6);
      const v = NEUTRAL * (1 - 0.34 * edge * tread * (0.6 + 0.6 * cloud(0.5, y * 0.4)) + 0.16 * light);
      out[0] = out[1] = out[2] = v;
      out[3] = 1;
    },
    line: (x, y, out) => paint(out, smooth(1, 0.92, Math.abs(y)) * wear(x * 1.4, y * 0.3)),
    hazard: (x, y, out) => {
      const band = ((x * 3 + y * 0.8 + 100) % 1) < 0.5;
      out[0] = out[1] = out[2] = band ? 1 : 0.12;
      out[3] = smooth(1, 0.94, Math.abs(y)) * wear(x * 1.2 + 1, y * 0.4);
    },
    patch: (x, y, out) => paint(out, smooth(0.2, 0.7, blob(x, y, 1.6, 0.35))),
    shade: (x, y, out) => dark(out, smooth(1, 0.1, Math.hypot(x, y)) * 0.55, 0.95, 1, 1.02),
    cracks: (x, y, out) => { // a slab that took a hit: a few bent arms of different length
      const r = Math.hypot(x, y);
      const turn = (Math.atan2(y, x) / TAU) * 5 + (cloud(x * 0.4 + 0.2, y * 0.4) - 0.5) * 2.4 + 50;
      const arm = Math.floor(turn) % 5;
      const reach = 0.45 + 0.5 * smooth(0.35, 0.65, cloud(arm * 0.21 + 0.1, 0.4));
      dark(out, smooth(0.024, 0.006, Math.abs(turn % 1 - 0.5) * r) * smooth(reach, reach * 0.5, r) * 0.42 + smooth(0.16, 0.05, r) * 0.2);
    },
    ring: (x, y, out) => paint(out, smooth(0.09, 0.06, Math.abs(Math.hypot(x, y) - 0.88)) * wear(x + 2, y)),
  };
}

/** Shapes that are easier to draw than to compute: a coiled viper head, an arrow, the stage's sign. */
const STENCILS = {
  viper(g) {
    g.lineWidth = 13;
    g.beginPath(); // body in an S
    g.moveTo(34, 104);
    g.bezierCurveTo(104, 116, 112, 82, 66, 74);
    g.bezierCurveTo(30, 66, 34, 44, 60, 42);
    g.stroke();
    g.beginPath(); // arrow-shaped head
    g.moveTo(52, 50);
    g.lineTo(58, 20);
    g.lineTo(78, 12);
    g.lineTo(102, 30);
    g.lineTo(94, 46);
    g.lineTo(74, 54);
    g.fill();
    g.lineWidth = 3;
    g.beginPath(); // tongue
    g.moveTo(98, 38);
    g.lineTo(112, 42);
    g.lineTo(120, 36);
    g.moveTo(112, 42);
    g.lineTo(120, 48);
    g.stroke();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); // eye
    g.moveTo(70, 26);
    g.lineTo(84, 30);
    g.lineTo(74, 34);
    g.fill();
  },
  arrow(g) {
    g.beginPath();
    for (const [x, y] of [[120, 64], [74, 22], [74, 47], [10, 47], [10, 81], [74, 81], [74, 106]]) g.lineTo(x, y);
    g.fill();
  },
  sign(g, text) {
    g.font = `900 ${text.length > 2 ? 52 : 86}px "Arial Black", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 70);
    g.fillRect(8, 112, 112, 6);
    g.fillRect(8, 12, 112, 6);
  },
};

function atlas(sign) {
  const data = new Uint8Array(SIZE * SIZE * 4).fill(128);
  const list = painters();
  const wear = sampler(shared.uNoise.value, 1);
  const out = [0, 0, 0, 0];
  const put = (cell, px, py) => {
    const i = ((Math.floor(cell / GRID) * CELL + py) * SIZE + (cell % GRID) * CELL + px) * 4;
    for (let k = 0; k < 4; k++) data[i + k] = Math.max(0, Math.min(255, out[k] * 255));
  };
  CELLS.forEach((name, cell) => {
    const fn = list[name];
    if (fn) {
      for (let py = 0; py < CELL; py++) {
        for (let px = 0; px < CELL; px++) {
          fn((px + 0.5) / CELL * 2 - 1, (py + 0.5) / CELL * 2 - 1, out);
          put(cell, px, py);
        }
      }
      return;
    }
    if (typeof document === 'undefined') return; // the map tool runs without a browser
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CELL;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.lineCap = 'round';
    STENCILS[name](g, sign);
    const drawn = g.getImageData(0, 0, CELL, CELL).data;
    for (let py = 0; py < CELL; py++) {
      for (let px = 0; px < CELL; px++) {
        paint(out, (drawn[(py * CELL + px) * 4 + 3] / 255) * smooth(0.28, 0.44, wear(px / 200, py / 200)));
        put(cell, px, py);
      }
    }
  });
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export class Paint {
  constructor() {
    this.marks = [];
  }

  /** w runs along the heading, h across it. tint colours the painted ones, strength 0..1 fades it. */
  add(name, x, z, w, { h = w, angle = 0, tint = 0xffffff, strength = 1, y = 0 } = {}) {
    this.marks.push({ cell: CELLS.indexOf(name), x, z, w, h, angle, tint, strength, y: y + LIFT });
  }

  /** Lays a mark along a smooth curve through the points, in steps of about `step`. */
  trail(name, points, width, step, options) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const n = Math.max(1, Math.round(curve.getLength() / step));
    const spots = curve.getSpacedPoints(n);
    for (let i = 0; i < n; i++) {
      const [a, b] = [spots[i], spots[i + 1]];
      this.add(name, (a.x + b.x) / 2, (a.z + b.z) / 2, a.distanceTo(b) + 1, { h: width, angle: Math.atan2(b.z - a.z, b.x - a.x), ...options });
    }
  }

  build(group, sign) {
    const { marks } = this;
    marks.sort((a, b) => a.z - b.z);
    const pos = new Float32Array(marks.length * 12);
    const uv = new Float32Array(marks.length * 8);
    const color = new Uint8Array(marks.length * 16);
    const index = new Uint16Array(marks.length * 6);
    marks.forEach((m, n) => {
      const c = Math.cos(m.angle);
      const s = Math.sin(m.angle);
      const [r, g, b] = rgb(m.tint).map(Math.sqrt);
      const inset = 0.6 / SIZE;
      const u0 = (m.cell % GRID) / GRID;
      const v0 = Math.floor(m.cell / GRID) / GRID;
      [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([sx, sy], k) => {
        const lx = (sx * m.w) / 2;
        const lz = (sy * m.h) / 2;
        pos.set([m.x + lx * c - lz * s, m.y, m.z + lx * s + lz * c], (n * 4 + k) * 3);
        uv.set([u0 + (sx > 0 ? 1 / GRID - inset : inset), v0 + (sy > 0 ? 1 / GRID - inset : inset)], (n * 4 + k) * 2);
        color.set([r * 255, g * 255, b * 255, m.strength * 255], (n * 4 + k) * 4);
      });
      index.set([0, 1, 2, 0, 2, 3].map(k => k + n * 4), n * 6);
    });
    this.z = Float32Array.from(marks, m => m.z);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('aTint', new THREE.BufferAttribute(color, 4, true));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    this.texture = atlas(sign);
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcColorFactor,
      uniforms: { uAtlas: { value: this.texture } },
      vertexShader: /* glsl */`
        attribute vec4 aTint;
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          vUv = uv;
          vTint = aTint;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying vec4 vTint;
        void main() {
          vec4 t = texture2D(uAtlas, vUv);
          gl_FragColor = vec4(mix(vec3(0.5), t.rgb * vTint.rgb, t.a * vTint.a), 1.0);
        }`,
    }));
    this.mesh.name = 'paint';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5; // first of all blended layers
    group.add(this.mesh);
  }

  cull(view) {
    const from = this.after(view.z0 - PAD);
    const count = this.after(view.z1 + PAD) - from;
    this.mesh.visible = count > 0;
    this.mesh.geometry.setDrawRange(from * 6, count * 6);
  }

  /** Index of the first mark south of z. */
  after(z) {
    let lo = 0;
    let hi = this.z.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.z[mid] < z) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
