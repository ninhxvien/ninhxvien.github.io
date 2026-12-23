// The close-up texture every ground shares: one 512 px tile over 256 units with four materials in
// its channels. It stores brightness only (light from the upper left painted in); the stage's
// colour ramps turn it into sand, moss, basalt or steel.
//   R wind ripples   G stone slabs   B cracked earth   A grass strokes

import * as THREE from 'three';
import { shared } from '../shade.js';
import { createRng } from '../sim/rng.js';
import { sampler, smooth } from './noisemap.js';

const SIZE = 512;
const UNIT = 0.5; // world units per pixel
const SPAN = SIZE * UNIT;
const SLAB = 32;
const JOINTS = SPAN / SLAB;

/** Slab layout: mostly squares, some joined into long ones. Per cell [x0, y0, x1, y1, tone, lean, crack]. */
function slabs(rng) {
  const cells = new Array(JOINTS * JOINTS).fill(null);
  for (let j = 0; j < JOINTS; j++) {
    for (let i = 0; i < JOINTS; i++) {
      if (cells[j * JOINTS + i]) continue;
      const roll = rng.next();
      const wide = roll < 0.26 && i + 1 < JOINTS && !cells[j * JOINTS + i + 1];
      const tall = !wide && roll > 0.8 && j + 1 < JOINTS;
      const slab = [i * SLAB, j * SLAB, (i + (wide ? 2 : 1)) * SLAB, (j + (tall ? 2 : 1)) * SLAB, rng.next(), rng.next() - 0.5, rng.next()];
      cells[j * JOINTS + i] = slab;
      if (wide) cells[j * JOINTS + i + 1] = slab;
      if (tall) cells[(j + 1) * JOINTS + i] = slab;
    }
  }
  return cells;
}

/** Distance to the nearest and second nearest of `n` x `n` jittered points, wrapping. Returns [near, next, id]. */
function voronoi(n, rng) {
  const p = Float32Array.from({ length: n * n * 3 }, () => rng.next());
  const out = [0, 0, 0];
  return (x, y) => {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let near = 9;
    let next = 9;
    let id = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = ((((cy + j) % n) + n) % n * n + (((cx + i) % n) + n) % n) * 3;
        const dx = cx + i + p[k] - x;
        const dy = cy + j + p[k + 1] - y;
        const d = dx * dx + dy * dy;
        if (d < near) {
          next = near;
          near = d;
          id = p[k + 2];
        } else if (d < next) {
          next = d;
        }
      }
    }
    out[0] = Math.sqrt(near);
    out[1] = Math.sqrt(next);
    out[2] = id;
    return out;
  };
}

function heights(rng) {
  const cloud = sampler(shared.uNoise.value, 0);
  const grain = sampler(shared.uNoise.value, 1);
  const layers = [0, 1, 2, 3].map(() => new Float32Array(SIZE * SIZE));
  const [sand, stone, crack, grass] = layers;
  const cells = slabs(rng);
  const plates = voronoi(20, rng);
  for (let py = 0; py < SIZE; py++) {
    const v = py / SIZE;
    for (let px = 0; px < SIZE; px++) {
      const u = px / SIZE;
      const i = py * SIZE + px;
      const soft = cloud(u, v);
      const fine = grain(u * 2, v * 2);
      const mid = cloud(u * 3 + 0.37, v * 3 + 0.11);

      const wave = Math.sin((v * 17 + u * 5 + (cloud(u * 2 + 0.6, v * 2) - 0.5) * 3.4) * Math.PI * 2);
      const calm = smooth(0.40, 0.60, cloud(u + 0.21, v + 0.73));
      sand[i] = 0.48 + (wave + 0.35 * wave * wave) * 0.15 * calm + (mid - 0.5) * 0.30 + (fine - 0.5) * 0.26;

      const x = u * SPAN;
      const y = v * SPAN;
      const s = cells[Math.floor(y / SLAB) * JOINTS + Math.floor(x / SLAB)];
      const lx = Math.min(x - s[0], s[2] - x);
      const ly = Math.min(y - s[1], s[3] - y);
      const chipped = s[6] < 0.22 && Math.hypot(lx, ly) < 7 ? 5 : 0;
      const edge = Math.min(lx, ly) + (mid - 0.5) * 3.2 - chipped;
      let top = 0.60 + s[4] * 0.22 + s[5] * ((x - s[0]) / (s[2] - s[0]) - 0.5) * 0.3 + (soft - 0.5) * 0.2 + (fine - 0.5) * 0.14;
      if (s[6] > 0.72) {
        const line = Math.abs((x - s[0] - 16) * 0.8 + (y - s[1] - 16) * s[5] * 2.4 + (mid - 0.5) * 26);
        top *= 0.55 + 0.45 * smooth(0.4, 1.7, line);
      }
      stone[i] = smooth(0.5, 2.3, edge) * top;

      const [near, next, id] = plates(u * 20, v * 20);
      crack[i] = smooth(0.03, 0.20, next - near + (fine - 0.5) * 0.08) * (0.52 + 0.30 * id + 0.18 * (1 - near) + (fine - 0.5) * 0.14);

      grass[i] = 0.30 + (soft - 0.5) * 0.3 + (fine - 0.5) * 0.2;
    }
  }
  strokes(grass, rng);
  pebbles(sand, rng);
  return layers;
}

const wrap = v => ((v % SIZE) + SIZE) % SIZE;

/** Short leaning blades, painted from dark to light so the light ones end up on top. */
function strokes(grass, rng) {
  const count = 5200;
  for (let n = 0; n < count; n++) {
    let x = rng.next() * SIZE;
    let y = rng.next() * SIZE;
    const length = rng.int(7, 15);
    const lean = rng.range(-0.55, 0.55);
    const tone = 0.22 + 0.62 * (n / count) * rng.range(0.7, 1.15);
    for (let k = 0; k < length; k++) {
      const v = tone * (0.72 + 0.40 * (k / length)); // tips catch the light
      grass[wrap(Math.floor(y)) * SIZE + wrap(Math.floor(x))] = v;
      if (k < length * 0.6) grass[wrap(Math.floor(y)) * SIZE + wrap(Math.floor(x) + 1)] = v * 0.86;
      x += lean;
      y -= 1;
    }
  }
}

function pebbles(sand, rng) {
  for (let n = 0; n < 150; n++) {
    const cx = rng.int(0, SIZE - 1);
    const cy = rng.int(0, SIZE - 1);
    const r = rng.range(1.6, 4.4);
    const tone = rng.range(0.25, 0.75);
    const reach = Math.ceil(r + 2);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        const d = Math.hypot(x, y);
        const i = wrap(cy + y) * SIZE + wrap(cx + x);
        if (d < r) sand[i] = tone + 0.28 * Math.sqrt(1 - (d / r) ** 2);
        else if (x + y > 0 && Math.hypot(x - 1.5, y - 1.5) < r) sand[i] *= 0.55; // its shadow
      }
    }
  }
}

/** Slope towards the light, per channel: ripples need the most, slabs only an edge. */
const RELIEF = [0.75, 0.30, 0.36, 0.12];

let texture = null;

export function detailTexture() {
  if (texture) return texture;
  const layers = heights(createRng(4711));
  const data = new Uint8Array(SIZE * SIZE * 4);
  layers.forEach((a, c) => {
    for (let y = 0; y < SIZE; y++) {
      const up = wrap(y - 2) * SIZE;
      for (let x = 0; x < SIZE; x++) {
        const h = a[y * SIZE + x];
        const lit = h * 0.85 + 0.07 + (h - a[up + wrap(x - 2)]) * RELIEF[c];
        data[(y * SIZE + x) * 4 + c] = Math.max(0, Math.min(255, lit * 255));
      }
    }
  });
  texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
