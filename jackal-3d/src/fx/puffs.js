// Solid balls of fire, smoke, dust, earth, water: the body of every blast. Opaque with hard colour
// steps; they never fade, they are eaten away by holes. Nothing of them ever covers the player's vehicle.

import * as THREE from 'three';
import { OPTIONS, ORDER } from '../config.js';
import { BEHIND_HERO } from '../materials.js';
import { SHADE, shared } from '../shade.js';
import { FIRE_RAMP, FLIGHT, instanced, Layer, NONE, PLASMA_RAMP, put, rgb } from './blast/layer.js';

/** FIRE burns down the fire ramp and ends as dark smoke, PLASMA the same in cyan and ash. */
export const PUFF = { FIRE: 0, SMOKE: 1, PALE: 2, DUST: 3, SOIL: 4, WATER: 5, STONE: 6, PLASMA: 7, GRASS: 8 };

const RAMPS = [ // lit, mid, shade
  [0x72675f, 0x4b4243, 0x2e282b], // FIRE, once it has burnt out
  [0x72675f, 0x4b4243, 0x2e282b], // SMOKE
  [0xf0ece2, 0xc4c0b8, 0x96928e], // PALE
  [0xf0d3a0, 0xcfa066, 0x9a7040], // DUST, replaced per stage by setSoil
  [0x8f6a38, 0x6b4a26, 0x46301a], // SOIL, same
  [0xffffff, 0xbfe9f5, 0x6fb9d8], // WATER
  [0xcfcabb, 0xaaa496, 0x787368], // STONE
  [0xb9b4ae, 0x7d7a7c, 0x4c4a50], // PLASMA, burnt out
  [0x9dc04f, 0x6f9438, 0x456127], // GRASS
];

/** Every ball is a heap of six spheres; worked out per pixel, so its billows are round at any mesh size. */
const BILLOW = /* glsl */`
  const vec3 LOBES[6] = vec3[6](
    vec3(0.40, 0.17, 0.29), vec3(-0.36, 0.29, 0.24), vec3(0.05, 0.44, -0.27), vec3(-0.19, -0.28, 0.39), vec3(0.30, -0.21, -0.37), vec3(-0.42, -0.10, -0.29));
  /** Which way the heap faces where a ray from its middle leaves it, and how far out that is. */
  vec3 billow(vec3 d, float seed, float age, out float reach) {
    reach = 0.0;
    vec3 heart = vec3(0.0);
    for (int k = 0; k < 6; k++) {
      float size = 0.60 + 0.07 * sin(seed * (37.0 + float(k) * 11.0) + age * 2.6);
      float b = dot(d, LOBES[k]);
      float t = b + sqrt(max(0.0, b * b - 0.27 + size * size));
      if (t > reach) {
        reach = t;
        heart = LOBES[k];
      }
    }
    return normalize(d * reach - heart);
  }`;

const vertexShader = /* glsl */`
  attribute vec4 aA; // birth place, birth time
  attribute vec4 aB; // velocity, life
  attribute vec4 aC; // radius from, to, colour family, seed
  attribute vec4 aD; // drag, gravity, stretch along the flight, start heat
  ${SHADE}
  varying vec3 vDir;
  varying vec2 vPlace;
  varying float vU;
  varying float vAge;
  varying float vGlow;
  flat varying float vHeat;
  flat varying float vSeed;
  flat varying vec3 vSun;
  flat varying vec3 vEye;
  flat varying int vLook;
  ${FLIGHT}
  ${BILLOW}
  void main() {
    float age = uTime - aA.w;
    float u = age / aB.w;
    if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float seed = aC.w;
    int look = int(aC.z + 0.5);
    bool burning = look == 0 || look == 7;
    vec3 center = flight(aA.xyz, aB.xyz, aD.x, aD.y, age);
    if (look < 3) center.xz += smoothstep(0.15, 1.0, u) * aC.y * 0.3 * vec2(sin(age * 3.1 + seed * 40.0), cos(age * 2.3 + seed * 70.0)); // smoke wanders
    float left = (1.0 - u) * (1.0 - u);
    float radius = mix(aC.x, aC.y, 1.0 - left * left) * (1.0 - 0.3 * smoothstep(0.7, 1.0, u));

    // No two balls alike: own proportions, own turn, and the billows keep swelling.
    float reach;
    vec3 n = billow(position, seed, age, reach);
    vec3 q = position * reach * (1.0 + 0.14 * sin(vec3(51.0, 83.0, 119.0) * seed));
    float a = seed * 6.283 + age * (0.4 + seed) * (fract(seed * 7.0) > 0.5 ? 1.0 : -1.0);
    float b = seed * 43.0;
    mat3 turn = mat3(cos(a), 0.0, sin(a), 0.0, 1.0, 0.0, -sin(a), 0.0, cos(a)) * mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
    q = turn * q;
    if (burning) { // flames lick upwards: a teardrop that grows with time
      float lick = smoothstep(0.06, 0.5, u) * max(0.0, q.y);
      q.y *= 1.0 + 0.5 * lick;
      q.xz *= 1.0 - 0.30 * lick;
    }
    if (aD.z > 1.0) {
      vec3 dir = normalize(aB.xyz + vec3(1e-4));
      q += dir * dot(q, dir) * (aD.z - 1.0) * exp(-age * 5.0);
    }
    vec3 world = center + q * radius;
    world.y = max(world.y, 0.4);
    vDir = position;
    vPlace = center.xz;
    vU = u;
    vAge = age;
    vHeat = aD.w;
    vSeed = seed;
    vLook = look;
    vSun = uSunDir * turn; // into the ball's own axes
    vEye = normalize(cameraPosition - center) * turn;
    vGlow = dot(poolLight(world, turn * n), vec3(0.5, 0.4, 0.1));
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }`;

const fragmentShader = /* glsl */`
  uniform sampler2D uNoise;
  uniform vec3 uKeep[4];
  uniform vec3 uRamp[${RAMPS.length * 3}];
  varying vec3 vDir;
  varying vec2 vPlace;
  varying float vU;
  varying float vAge;
  varying float vGlow;
  flat varying float vHeat;
  flat varying float vSeed;
  flat varying vec3 vSun;
  flat varying vec3 vEye;
  flat varying int vLook;
  ${FIRE_RAMP}
  ${PLASMA_RAMP}
  ${BILLOW}
  float cooling(float u) {
    float h = mix(1.0, 0.86, smoothstep(0.0, 0.12, u));
    h = mix(h, 0.56, smoothstep(0.12, 0.38, u));
    h = mix(h, 0.32, smoothstep(0.38, 0.58, u));
    h = mix(h, 0.10, smoothstep(0.58, 0.76, u));
    return mix(h, -0.1, smoothstep(0.76, 0.9, u));
  }
  void main() {
    float reach;
    vec3 d = normalize(vDir);
    vec3 n = billow(d, vSeed, vAge, reach);
    float crease = 1.0 - smoothstep(0.74, 0.96, reach); // where two billows meet
    float facing = max(0.0, dot(n, vEye));
    float rim = 1.0 - facing;
    bool burning = vLook == 0 || vLook == 7;
    vec4 tex = texture2D(uNoise, d.xy * 0.13 + d.zx * 0.10 + vSeed * 9.0 - vec2(0.0, vAge * (burning ? 0.22 : 0.05)));
    float grain = tex.r;
    float heat = burning ? vHeat * cooling(vU) - 0.42 * pow(rim, 1.5) - 0.20 * crease + 0.62 * (grain - 0.5) : 0.0;

    // Eaten away from the edges and creases inwards; thinner still around the jeep, its target and pickups.
    float gone = smoothstep(vLook < 3 ? 0.36 : 0.5, 1.0, vU);
    float eaten = gone * (1.0 + 0.4 * rim * rim + 0.3 * crease);
    for (int i = 0; i < 4; i++) {
      float dist = distance(uKeep[i].xy, vPlace);
      float wide = uKeep[i].z;
      eaten += heat < 0.12 ? 0.75 * (1.0 - smoothstep(wide * 0.58, wide, dist)) : 0.5 * (1.0 - smoothstep(wide * 0.3, wide * 0.55, dist));
    }
    if (grain * 0.55 + tex.b * 0.45 + 0.06 < eaten) discard;

    vec3 col;
    if (burning && heat > 0.03) {
      col = vLook == 7 ? plasmaRamp(heat) : fireRamp(heat);
    } else {
      // Small lumps on the big ones: what the noise does towards the sun, as a slope
      float bump = texture2D(uNoise, d.xy * 0.31 + d.zx * 0.23 + vSeed * 5.0).r;
      vec3 up = d + vSun * 0.16;
      float slope = bump - texture2D(uNoise, up.xy * 0.31 + up.zx * 0.23 + vSeed * 5.0).r;
      float lit = dot(n, vSun) - crease * 0.45 + (grain - 0.5) * 0.4 + slope * 2.2;
      int k = vLook * 3;
      col = lit > 0.42 ? uRamp[k] : lit > -0.05 ? uRamp[k + 1] : uRamp[k + 2];
      if (lit > 0.86) col = min(vec3(1.0), col * 1.14);
      if (vLook < 2 && facing < 0.2) col = uRamp[k + 2] * 0.8; // dark edge, like the ink around the models
      col *= 1.0 + vec3(0.95, 0.42, 0.12) * min(1.0, floor(vGlow * 3.0 + 0.4) / 3.0); // lit by the fire next to it, in steps
      if (vLook < 2) col = mix(col, vec3(0.60, 0.53, 0.47), 0.42 * smoothstep(0.35, 0.95, vU)); // soot thins out to the colour of dust
      if (vLook == 0) col += vec3(0.5, 0.14, 0.03) * max(0.0, heat + 0.10) * 2.0;
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

/** Unit ball with shared vertices, so its billows have no cracks. 80 or 180 triangles. */
function ball(detail) {
  const flat = new THREE.IcosahedronGeometry(1, detail).attributes.position;
  const seen = new Map();
  const points = [];
  const index = [];
  for (let i = 0; i < flat.count; i++) {
    const key = `${flat.getX(i).toFixed(3)},${flat.getY(i).toFixed(3)},${flat.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) {
      seen.set(key, points.length / 3);
      points.push(flat.getX(i), flat.getY(i), flat.getZ(i));
    }
    index.push(seen.get(key));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(index);
  return g;
}

export class Puffs extends Layer {
  constructor(scene) {
    const uniforms = {
      ...shared,
      uKeep: { value: Array.from({ length: 4 }, () => new THREE.Vector3(-1e5, -1e5, 1)) },
      uRamp: { value: RAMPS.flat().map(h => new THREE.Vector3(...rgb(h))) },
    };
    super(scene, instanced(ball(OPTIONS.touch ? 1 : 2)), new THREE.ShaderMaterial({ ...BEHIND_HERO, uniforms, vertexShader, fragmentShader }), {
      cap: OPTIONS.touch ? 200 : 260, attrs: ['aA', 'aB', 'aC', 'aD'], order: ORDER.PUFFS,
    });
    this.uniforms = uniforms;
  }

  /** drag 1/s, grav units/s2, stretch >= 1 along the flight, heat 1 = full fire (FIRE and PLASMA only). */
  add(look, x, y, z, vx, vy, vz, from, to, life, { delay = 0, drag = 0, grav = 0, stretch = 1, heat = 1 } = NONE) {
    const born = this.now + delay;
    const o = this.slot(born + life);
    const a = this.data;
    put(a, o, x, y, z, born);
    put(a, o + 4, vx, vy, vz, life);
    put(a, o + 8, from, to, look, Math.random());
    put(a, o + 12, drag, grav, stretch, heat);
  }

  /** Up to four places that smoke stays away from: the jeep, its target, pickups. */
  keepClear(i, x, z, radius = 62) {
    this.uniforms.uKeep.value[i].set(x, z, radius);
  }

  /** Colours of the ground this stage is made of: [lit, mid, shade] as [r, g, b] each. */
  setSoil(dust, soil) {
    for (let i = 0; i < 3; i++) {
      this.uniforms.uRamp.value[PUFF.DUST * 3 + i].set(...dust[i]);
      this.uniforms.uRamp.value[PUFF.SOIL * 3 + i].set(...soil[i]);
    }
  }
}
