// The ground: flat where the jeep drives, sloping under natural water, cut away under quays, and
// lifted to MESA_Y on top of the tall blocks. One mesh, sorted from north to south so the visible
// part is one range; one material that mixes four painted materials by the control map (maps.js).

import * as THREE from 'three';
import { MESA_Y, ORDER } from '../config.js';
import { SHADE, SHADOW_FRAGMENT, SHADOW_VERTEX, surfaceMaterial } from '../shade.js';
import { rgb } from './bake.js';
import { detailTexture } from './detail.js';
import { NORTH, SIDE, SOUTH } from './layout.js';
import { SHORE_ZERO } from './maps.js';
import { anyInside } from './rects.js';

const CELL = 24;
const SLICE = 480; // the range is cut in steps of this depth
/** Tops of the tall blocks start this far in; the rock rim (cliffs.js) covers the gap. */
export const RIM = 20;
const LEAN = MESA_Y; // tops of blocks just south of the screen still reach into it
const DEEPEST = -26;
const HIDDEN = -19; // ground below this is always under water

/** Bank profile: height of the ground at distance d into natural water. */
const slopeAt = (d, slope) => (d <= 0 ? 0 : Math.max(DEEPEST, -d * slope));

function gridLines(from, to, hard) {
  const stops = [...new Set([from, to, ...hard.filter(v => v > from && v < to)])].sort((a, b) => a - b);
  const lines = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const n = Math.ceil((stops[i + 1] - stops[i]) / CELL);
    for (let k = 0; k < n; k++) lines.push(stops[i] + ((stops[i + 1] - stops[i]) * k) / n);
  }
  lines.push(to);
  return lines;
}

export function buildGround(group, layout, plan, shore, material) {
  const { mesas, water, W, H } = layout;
  const natural = plan.shore?.kind === 'natural';
  const slices = Math.ceil((H + SOUTH + NORTH) / SLICE);
  const xs = gridLines(-SIDE, W + SIDE, [
    ...mesas.flatMap(r => [r.x0, r.x0 + RIM, r.x1 - RIM, r.x1]), ...(natural ? [] : water.flatMap(r => [r.x0, r.x1])),
  ]);
  const zs = gridLines(-NORTH, H + SOUTH, [
    ...Array.from({ length: slices }, (_, i) => i * SLICE - NORTH),
    ...mesas.flatMap(r => [r.z0, r.z0 + RIM, r.z1 - RIM, r.z1]), ...(natural ? [] : water.flatMap(r => [r.z0, r.z1])),
  ]);
  const nx = xs.length;
  const depth = new Float32Array(nx * zs.length).fill(-SHORE_ZERO);
  if (natural && layout.wet.length) {
    for (let j = 0; j < zs.length; j++) for (let i = 0; i < nx; i++) depth[j * nx + i] = shore.level(xs[i], zs[j]);
  }

  const pos = [];
  const nor = [];
  const shared = new Map(); // grid corner -> vertex, for the sloping parts
  const corner = (i, j) => {
    const k = j * nx + i;
    let v = shared.get(k);
    if (v === undefined) {
      v = pos.length / 3;
      const { slope } = plan.shore;
      const x = xs[i];
      const z = zs[j];
      pos.push(x, slopeAt(depth[k], slope), z);
      const gx = slopeAt(shore.level(x + 7, z), slope) - slopeAt(shore.level(x - 7, z), slope);
      const gz = slopeAt(shore.level(x, z + 7), slope) - slopeAt(shore.level(x, z - 7), slope);
      const len = Math.hypot(gx, 14, gz);
      nor.push((-gx / len) * 127, (14 / len) * 127, (-gz / len) * 127, 0);
      shared.set(k, v);
    }
    return v;
  };
  const flat = (x0, z0, x1, z1, y) => {
    const v = pos.length / 3;
    pos.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0);
    for (let i = 0; i < 4; i++) nor.push(0, 127, 0, 0);
    return [v, v + 1, v + 2, v, v + 2, v + 3];
  };

  /** 'slope' | 'floor' | 'top' | null for the cell between lines i, i+1 and j, j+1. */
  const kindOf = (i, j) => {
    const x = (xs[i] + xs[i + 1]) / 2;
    const z = (zs[j] + zs[j + 1]) / 2;
    if (natural) {
      const k = j * nx + i;
      const most = Math.max(depth[k], depth[k + 1], depth[k + nx], depth[k + nx + 1]);
      const least = Math.min(depth[k], depth[k + 1], depth[k + nx], depth[k + nx + 1]);
      if (slopeAt(least, plan.shore.slope) < HIDDEN) return null;
      if (most > 0) return 'slope';
    }
    if (anyInside(water, x, z)) return natural ? 'floor' : null;
    if (!anyInside(mesas, x, z)) return 'floor';
    const full = [[-RIM, -RIM], [RIM, -RIM], [-RIM, RIM], [RIM, RIM]].every(([dx, dz]) => layout.onMesa(x + dx, z + dz));
    if (full) return 'top';
    return anyInside(water, x, z, RIM + 2) ? null : 'floor';
  };

  const order = [];
  const offsets = [0]; // index start per slice
  for (let j0 = 0; j0 < zs.length - 1;) {
    const end = offsets.length * SLICE - NORTH;
    let j1 = j0;
    while (j1 < zs.length - 1 && zs[j1] < end) j1++;
    fillSlice(j0, j1);
    offsets.push(order.length);
    j0 = j1;
  }

  /** Sloping cells keep their corners; flat ones are joined into the largest rectangles. */
  function fillSlice(j0, j1) {
    const w = nx - 1;
    const kinds = [];
    for (let j = j0; j < j1; j++) for (let i = 0; i < w; i++) kinds.push(kindOf(i, j));
    for (let j = j0; j < j1; j++) {
      for (let i = 0; i < w; i++) {
        const kind = kinds[(j - j0) * w + i];
        if (!kind) continue;
        if (kind === 'slope') {
          const [a, b, c, d] = [corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j), corner(i, j)];
          order.push(a, b, c, a, c, d);
          continue;
        }
        let right = i;
        while (right + 1 < w && kinds[(j - j0) * w + right + 1] === kind) right++;
        let below = j;
        const same = jj => {
          for (let ii = i; ii <= right; ii++) if (kinds[(jj - j0) * w + ii] !== kind) return false;
          return true;
        };
        while (below + 1 < j1 && same(below + 1)) below++;
        for (let jj = j; jj <= below; jj++) for (let ii = i; ii <= right; ii++) kinds[(jj - j0) * w + ii] = null;
        order.push(...flat(xs[i], zs[j], xs[right + 1], zs[below + 1], kind === 'top' ? MESA_Y : 0));
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(Int8Array.from(nor, Math.round), 4), 3, 0, true));
  geometry.setIndex(new THREE.BufferAttribute(new (pos.length / 3 > 65535 ? Uint32Array : Uint16Array)(order), 1));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'ground';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = ORDER.GROUND;
  group.add(mesh);
  const slice = z => Math.max(0, Math.min(offsets.length - 1, Math.floor((z + NORTH) / SLICE)));
  return {
    triangles: order.length / 3,
    cull(view) {
      const from = offsets[slice(view.z0 - LEAN)];
      geometry.setDrawRange(from, offsets[Math.min(offsets.length - 1, slice(view.z1 + LEAN) + 1)] - from);
    },
    dispose: () => geometry.dispose(),
  };
}

const vertex = /* glsl */`
  ${SHADOW_VERTEX}
  ${SHADE}
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec4 vClip;
  void main() {
    vec4 world = vec4(position, 1.0);
    vWorld = position;
    vNormalW = normal;
    projectShadow(world, normalize(normal));
    gl_Position = vClip = projectionMatrix * viewMatrix * world;
  }`;

/** Daylight on a surface that faces n, plus explosions capped at half of full daylight. */
export const GROUND_LIGHT = /* glsl */`
  vec3 groundLight(vec3 p, vec3 n, float shadow) {
    vec3 day = uSunColor * max(0.0, dot(n, uSunDir)) * shadow * cloudShade(p.xz) + ambient(n);
    vec3 glow = poolLight(p, n);
    float cap = 0.55 * dot(uSunColor + uSky, vec3(0.333));
    return day + glow * cap / (glow + cap);
  }
`;

const fragment = /* glsl */`
  ${SHADOW_FRAGMENT}
  ${SHADE}
  ${GROUND_LIGHT}
  uniform sampler2D uControl;
  uniform sampler2D uDetail;
  uniform vec4 uControlMap;
  uniform vec3 uRamp[8]; // dark and light end of: base, earth, grass, paving
  uniform float uEarthMix;
  #ifdef SHORE
    uniform sampler2D uShore;
    uniform vec4 uShoreMap;
    uniform vec3 uWet;
    uniform vec3 uFoam;
    uniform float uWaterline;
  #endif
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec4 vClip;

  void main() {
    vec2 p = vWorld.xz;
    vec4 c = texture2D(uControl, (p - uControlMap.xy) * uControlMap.zw);
    vec4 d = texture2D(uDetail, p / 256.0);
    float far = texture2D(uDetail, p.yx / 611.0).r; // breaks up the repeat of the tile
    #ifdef BIG_SLABS
      d.g = texture2D(uDetail, p / BIG_SLABS).g;
    #endif

    vec3 col = mix(uRamp[0], uRamp[1], d.r) * mix(0.90, 1.10, far);
    float earth = smoothstep(0.42, 0.58, c.b + (d.b - 0.55) * 0.9);
    col = mix(col, mix(uRamp[2], uRamp[3], d.b), earth * uEarthMix);
    // Each layer lies on the one before it: a dark line where it ends, then a hard edge.
    float g = c.g + (d.a - 0.5) * 0.7;
    float green = smoothstep(0.45, 0.53, g);
    col *= 1.0 - 0.30 * smoothstep(0.30, 0.45, g) * (1.0 - green);
    col = mix(col, mix(uRamp[4], uRamp[5], d.a) * mix(0.84, 1.14, far), green);
    float s = c.r + (d.g - 0.45) * 0.55;
    float paved = smoothstep(0.46, 0.54, s);
    col *= 1.0 - 0.22 * smoothstep(0.34, 0.46, s) * (1.0 - paved);
    col = mix(col, mix(uRamp[6], uRamp[7], d.g) * mix(0.94, 1.05, far), paved);
    col *= mix(0.40, 1.18, c.a);

    #ifdef SHORE
      float shore = texture2D(uShore, (p - uShoreMap.xy) * uShoreMap.zw).r * 255.0 - ${SHORE_ZERO.toFixed(1)};
      float line = shore + (d.r - 0.5) * 7.0;
      float wet = smoothstep(uWaterline - 30.0, uWaterline - 20.0, line);
      col = mix(col, uWet * (0.55 + 0.9 * d.r), wet * 0.85);
      // Swash: a thin film runs up the bank and leaves a foam line where it turns.
      float run = uWaterline - 5.0 - 11.0 * (0.5 + 0.5 * sin(uTime * 0.9 + far * 9.0 + p.x * 0.006));
      float film = smoothstep(run - 1.0, run + 1.5, line);
      col = mix(col, uWet * 1.25 + uFoam * 0.10, film * 0.55);
      col = mix(col, uFoam, smoothstep(3.2, 1.0, abs(line - run - 1.5)) * 0.75);
    #endif

    vec3 lit = col * groundLight(vWorld, normalize(vNormalW), sunShadow());
    vec2 screen = vClip.xy / vClip.w * 0.5;
    lit *= 1.0 - 0.22 * smoothstep(0.12, 0.5, dot(screen, screen));
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const vector = c => new THREE.Vector3(...rgb(c));

export function createGroundMaterial(plan, control, shore) {
  const { base, earth, grass, paving } = plan.colors;
  const natural = plan.shore?.kind === 'natural';
  const uniforms = {
    uControl: { value: control.texture },
    uControlMap: { value: control.map },
    uDetail: { value: detailTexture() },
    uRamp: { value: [...base, ...earth, ...grass, ...paving].map(vector) },
    uEarthMix: { value: plan.ground.earthMix ?? 0.62 },
  };
  const defines = {};
  if (plan.ground.slabs) defines.BIG_SLABS = plan.ground.slabs.toFixed(1);
  if (natural) {
    defines.SHORE = 1;
    Object.assign(uniforms, {
      uShore: { value: shore.texture }, uShoreMap: { value: shore.map },
      uWet: { value: vector(plan.colors.wet) }, uFoam: { value: vector(plan.water.foam) },
      uWaterline: { value: plan.shore.waterline },
    });
  }
  return surfaceMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, defines });
}
