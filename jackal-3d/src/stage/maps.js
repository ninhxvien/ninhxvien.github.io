// The two maps painted once per stage from its plan and colliders.
//   control  which material lies where: R paving, G grass, B cracked earth, A brightness
//            (dirt, shade at the foot of walls and under trees)
//   shore    signed distance to the waterline in units, + in the water, stored as value + 64

import * as THREE from 'three';
import { shared } from '../shade.js';
import { NORTH, SIDE, SOUTH } from './layout.js';
import { sampler, smooth } from './noisemap.js';
import { distance, rect } from './rects.js';

const TEXEL = 6;
const SHORE_TEXEL = 8;
const FAR = 1e4;

/** A grid of texels over the map; x wraps like a mirror past the sides, z runs past both ends. */
function grid(x0, x1, z0, z1, texel) {
  const w = Math.ceil((x1 - x0) / texel);
  const h = Math.ceil((z1 - z0) / texel);
  return { x0, z0, w, h, texel, map: new THREE.Vector4(x0, z0, 1 / (w * texel), 1 / (h * texel)) };
}

/** Lowers `field` to the distance from a shape, looking only at texels within `reach` of its box. */
function stamp(field, g, box, reach, distanceTo) {
  const i0 = Math.max(0, Math.floor((box.x0 - reach - g.x0) / g.texel));
  const i1 = Math.min(g.w - 1, Math.ceil((box.x1 + reach - g.x0) / g.texel));
  const j0 = Math.max(0, Math.floor((box.z0 - reach - g.z0) / g.texel));
  const j1 = Math.min(g.h - 1, Math.ceil((box.z1 + reach - g.z0) / g.texel));
  for (let j = j0; j <= j1; j++) {
    const z = g.z0 + (j + 0.5) * g.texel;
    for (let i = i0; i <= i1; i++) {
      const d = distanceTo(g.x0 + (i + 0.5) * g.texel, z);
      const k = j * g.w + i;
      if (d < field[k]) field[k] = d;
    }
  }
}

function segmentDistance(ax, az, bx, bz, half) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  return (x, z) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) - half;
  };
}

/**
 * Shapes of a plan: [x, z, w, h] = rectangle, { oval: [cx, cz, rx, rz] } = ellipse,
 * { path: [[x, z], ...], width } = trail.
 */
function drawShapes(field, g, shapes, reach) {
  for (const s of shapes ?? []) {
    if (Array.isArray(s)) {
      const r = rect(...s);
      stamp(field, g, r, reach, (x, z) => distance(r, x, z));
    } else if (s.oval) {
      const [cx, cz, rx, rz] = s.oval;
      const size = Math.min(rx, rz);
      stamp(field, g, rect(cx - rx, cz - rz, rx * 2, rz * 2), reach, (x, z) => (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * size);
    } else {
      for (let i = 1; i < s.path.length; i++) {
        const [ax, az] = s.path[i - 1];
        const [bx, bz] = s.path[i];
        const box = { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
        stamp(field, g, box, reach + s.width / 2, segmentDistance(ax, az, bx, bz, s.width / 2));
      }
    }
  }
}

const drawRects = (field, g, rects, reach) => {
  for (const r of rects) stamp(field, g, r, reach, (x, z) => distance(r, x, z));
};

function texture(data, g, format) {
  const t = new THREE.DataTexture(data, g.w, g.h, format);
  t.wrapS = THREE.MirroredRepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** ground = the plan's `ground` section: roads, grass, bare and how ragged their edges are. */
export function paintControl(layout, ground) {
  const g = grid(0, layout.W, -NORTH, layout.H + SOUTH, TEXEL);
  const size = g.w * g.h;
  const field = () => new Float32Array(size).fill(FAR);
  const [road, grass, bare, solid, wet, top] = [field(), field(), field(), field(), field(), field()];
  drawShapes(road, g, ground.roads, 90);
  drawShapes(grass, g, ground.grass, 90);
  drawShapes(bare, g, ground.bare, 90);
  drawRects(solid, g, layout.solids, 34);
  drawRects(wet, g, layout.wet, 90);
  drawRects(top, g, layout.mesas, 0);

  const cloud = sampler(shared.uNoise.value, 0);
  const { decay = 1, wild = 0, crack = 0.5, shoreGrass = 0, trodden = false, top: crown = {}, base = [0, 0] } = ground;
  const data = new Uint8Array(size * 4);
  for (let j = 0, k = 0; j < g.h; j++) {
    const z = g.z0 + (j + 0.5) * TEXEL;
    for (let i = 0; i < g.w; i++, k++) {
      const x = (i + 0.5) * TEXEL;
      const near = cloud(x / 260, z / 260) - 0.5;
      const wide = cloud(x / 760 + 0.31, z / 760 + 0.17) - 0.5;
      const huge = cloud(x / 1700 + 0.63, z / 1700 + 0.41) - 0.5;
      const isTop = top[k] < 0;
      let paving = smooth(9, -9, road[k] + near * 34 * decay + Math.max(0, wide - 0.05) * 420 * decay);
      let green = smooth(24, -24, grass[k] + near * 120);
      let earth = smooth(26, -26, bare[k] + near * 90);
      if (isTop) {
        paving = crown.paving ?? 0;
        green = crown.grass === undefined ? 1 : smooth(0.5, 0.62, crown.grass + near * 1.2);
        earth = crown.crack ?? 0;
      } else {
        green = Math.max(green, wild ? smooth(0.52, 0.62, wild + near * 0.7 + wide * 0.8) : 0);
        if (shoreGrass) green = Math.max(green, smooth(58, 20, Math.abs(wet[k] - 34) + near * 90) * shoreGrass);
        if (trodden) { // no slabs: roads are where nothing grows any more
          green *= 1 - paving;
          paving = 0;
        } else if (road[k] < 0) {
          green *= 0.42;
        }
        earth = Math.max(earth, smooth(0.50, 0.64, crack + cloud(x / 330 + 0.5, z / 330) - 0.5));
        paving = Math.max(paving, base[0]);
        earth = Math.max(earth, base[1]);
      }
      let tone = 0.70 + huge * 0.55 + near * 0.18;
      if (isTop) tone *= crown.tone ?? 0.8;
      else tone *= 0.42 + 0.58 * smooth(-6, 24, solid[k]);
      data[k * 4] = paving * 255;
      data[k * 4 + 1] = green * 255;
      data[k * 4 + 2] = earth * 255;
      data[k * 4 + 3] = Math.max(0, Math.min(1, tone)) * 255;
    }
  }
  const found = { paving: 0, grass: 0, earth: 0 };
  /** Shares of the materials at (x, z). The returned object is reused. */
  const at = (x, z) => {
    const i = Math.max(0, Math.min(g.w - 1, Math.floor((x - g.x0) / TEXEL)));
    const j = Math.max(0, Math.min(g.h - 1, Math.floor((z - g.z0) / TEXEL)));
    const k = (j * g.w + i) * 4;
    found.paving = data[k] / 255;
    found.grass = data[k + 1] / 255;
    found.earth = data[k + 2] / 255;
    return found;
  };
  return { ...g, data, at, texture: texture(data, g, THREE.RGBAFormat) };
}

export const SHORE_ZERO = 64;

/** wobble = how far a natural bank may wander into the water collider, in units. */
export function paintShore(layout, wobble) {
  const g = grid(-SIDE, layout.W + SIDE, -NORTH, layout.H + SOUTH, SHORE_TEXEL);
  const field = new Float32Array(g.w * g.h).fill(FAR);
  drawRects(field, g, layout.wet, SHORE_ZERO + 20);
  const cloud = sampler(shared.uNoise.value, 0);
  const data = new Uint8Array(field.length);
  for (let j = 0, k = 0; j < g.h; j++) {
    const z = g.z0 + (j + 0.5) * SHORE_TEXEL;
    for (let i = 0; i < g.w; i++, k++) {
      const x = g.x0 + (i + 0.5) * SHORE_TEXEL;
      let d = -field[k];
      if (wobble && d > -FAR / 2) d -= bank(cloud, x, z) * wobble;
      data[k] = Math.max(0, Math.min(255, d + SHORE_ZERO));
    }
  }
  /** The same value the shaders read at (x, z). */
  const level = (x, z) => {
    const u = Math.max(0, Math.min(g.w - 1.001, (x - g.x0) / SHORE_TEXEL - 0.5));
    const v = Math.max(0, Math.min(g.h - 1.001, (z - g.z0) / SHORE_TEXEL - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const k = j * g.w + i;
    const north = data[k] + (data[k + 1] - data[k]) * (u - i);
    const south = data[k + g.w] + (data[k + g.w + 1] - data[k + g.w]) * (u - i);
    return north + (south - north) * (v - j) - SHORE_ZERO;
  };
  return { ...g, data, level, texture: texture(data, g, THREE.RedFormat) };
}

const bank = (cloud, x, z) => smooth(0.28, 0.72, cloud(x / 520 + 0.13, z / 520 + 0.77)) * 0.75 + cloud(x / 170, z / 170) * 0.25;
