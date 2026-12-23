// One tiling noise texture shared by every shader.
//   R  soft cloud (fbm)   G  fine grain   B  puffy cells (inverted Worley)   A  cracks (cell borders)

import * as THREE from 'three';

function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function gradientNoise(size, period, seed, out, gain) {
  const cell = size / period;
  const gx = new Float32Array(period * period);
  const gy = new Float32Array(period * period);
  for (let i = 0; i < gx.length; i++) {
    const a = hash(i % period, Math.floor(i / period), seed) * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  for (let y = 0; y < size; y++) {
    const fy = y / cell;
    const iy = Math.floor(fy);
    const ty = fy - iy;
    const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const r0 = (iy % period) * period;
    const r1 = ((iy + 1) % period) * period;
    for (let x = 0; x < size; x++) {
      const fx = x / cell;
      const ix = Math.floor(fx);
      const tx = fx - ix;
      const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
      const c0 = ix % period;
      const c1 = (ix + 1) % period;
      const a = gx[r0 + c0] * tx + gy[r0 + c0] * ty;
      const b = gx[r0 + c1] * (tx - 1) + gy[r0 + c1] * ty;
      const c = gx[r1 + c0] * tx + gy[r1 + c0] * (ty - 1);
      const d = gx[r1 + c1] * (tx - 1) + gy[r1 + c1] * (ty - 1);
      out[y * size + x] += gain * (a + (b - a) * sx + (c + (d - c) * sx - a - (b - a) * sx) * sy);
    }
  }
}

function cells(size, period, seed, out, border) {
  const cell = size / period;
  for (let y = 0; y < size; y++) {
    const fy = y / cell;
    const iy = Math.floor(fy);
    for (let x = 0; x < size; x++) {
      const fx = x / cell;
      const ix = Math.floor(fx);
      let near = 9;
      let next = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = (ix + i + period) % period;
          const cy = (iy + j + period) % period;
          const dx = ix + i + hash(cx, cy, seed) - fx;
          const dy = iy + j + hash(cx, cy, seed + 1) - fy;
          const d = dx * dx + dy * dy;
          if (d < near) {
            next = near;
            near = d;
          } else if (d < next) {
            next = d;
          }
        }
      }
      out[y * size + x] = border ? Math.sqrt(next) - Math.sqrt(near) : -Math.sqrt(near);
    }
  }
}

function write(src, data, channel) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of src) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < src.length; i++) data[i * 4 + channel] = Math.round(((src[i] - lo) / (hi - lo)) * 255);
}

export function noiseTexture(size = 256, seed = 7) {
  const data = new Uint8Array(size * size * 4);
  const layer = () => new Float32Array(size * size);
  const cloud = layer();
  [4, 8, 16, 32, 64].forEach((p, i) => gradientNoise(size, p, seed + i, cloud, 0.55 ** i));
  write(cloud, data, 0);
  const grain = layer();
  gradientNoise(size, 32, seed + 11, grain, 0.7);
  gradientNoise(size, 64, seed + 12, grain, 0.8);
  gradientNoise(size, 128, seed + 13, grain, 1);
  write(grain, data, 1);
  const puffs = layer();
  cells(size, 8, seed + 21, puffs, false);
  write(puffs, data, 2);
  const cracks = layer();
  cells(size, 7, seed + 31, cracks, true);
  write(cracks, data, 3);

  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
